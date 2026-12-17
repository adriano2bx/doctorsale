/**
 * LST/DSP · Listas Inteligentes e Central de Disparos (fatia local, sem provedor).
 * Fontes: docs/product/recursos-e-configuracoes.md (LST-01..15, DSP-01..12),
 * docs/architecture/DECISIONS-DELEGATED-2026-12-08.md e docs/contracts/LOCAL-DSP-LST.md.
 *
 * Regras centrais:
 * - Nenhuma rota envia mensagem. No modo evaluation, execução local grava somente o fato `simulated` e responde "não enviado";
 *   no modo customer, simulação e leitura de campanhas simuladas ficam desativadas.
 * - Métricas de entrega, leitura, clique, resposta, conversão e custo não têm evento persistido: ficam nulas.
 * - Público é calculado por consulta agregada; nenhum telefone, e-mail, nome ou ID de contato sai da API.
 * - Lançamento local (POST /api/dsp/launch) só é permitido no modo evaluation para o canal simulável e grava somente a simulação. Não há
 *   prova de consentimento para o canal de destino nem janela real de 7 dias: esses bloqueios são de envio real
 *   (realSendBlockedBy) e não impedem a simulação local, que nunca é contada como mensagem enviada.
 * - Lançamento é idempotente por clientRequestId (UUID do cliente, escopo usuário + organização).
 * - Publicação grava snapshot imutável; a emissão pública exige ação separada e devolve token uma única vez.
 */
import { createHash, randomBytes } from 'node:crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type pg from 'pg';
import { HttpError, withTenant } from './db.js';
import { contactVisibilitySql, loadUserAccess, lockUserAccessForWrite } from './access-scope.js';
import { audit } from './audit.js';
import { escapeLike, maskPhone } from './security.js';
import type { ContactView, Permission } from './permissions.js';
import type { Principal } from './app.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export const LST_CHANNELS = ['whatsapp', 'telegram', 'email'] as const;
export const CONTACT_STATUSES = ['Ativo', 'Inativo', 'Perdido', 'Encerrado', 'Cancelado'] as const;
const MAX_ITEMS = 50;
const NOT_SENT_MESSAGE = 'Simulação local registrada. Nenhuma mensagem foi enviada.';
// LST-05: valores espelham o schema de public.companies (migração 0021). Não são categorias novas.
export const COMPANY_RELATIONSHIPS = ['Cliente potencial', 'Cliente', 'Parceiro', 'Prestador', 'Fornecedor'] as const;
export const COMPANY_SIZES = [
  '0 a 10 funcionários', '10 a 20 funcionários', '20 a 50 funcionários', '50 a 100 funcionários',
  '100 a 200 funcionários', 'Acima de 200 funcionários', 'Acima de 1000 funcionários',
] as const;
const MAX_COMPANY_MANAGERS = 50;

interface Deps {
  pool: pg.Pool;
  requireAuth: (req: FastifyRequest) => Promise<Principal>;
  need: (p: Principal, perm: Permission) => void;
  allowLocalSimulation: boolean;
}

type Client = pg.PoolClient;

// ---------- Validação de entrada ----------

function invalid(field: string): never {
  throw new HttpError(400, 'validation_error', `Campo inválido: ${field}`);
}

function requiredText(v: unknown, field: string, min: number, max: number): string {
  if (typeof v !== 'string') invalid(field);
  const s = v.trim();
  if ([...s].length < min || [...s].length > max) invalid(field);
  return s;
}

function optionalText(v: unknown, field: string, max: number): string | null {
  if (v === undefined || v === null || v === '') return null;
  if (typeof v !== 'string') invalid(field);
  const s = v.trim();
  if ([...s].length > max) invalid(field);
  return s === '' ? null : s;
}

function isoDate(v: unknown, field: string): string | null {
  if (v === undefined || v === null || v === '') return null;
  if (typeof v !== 'string' || !ISO_DATE.test(v)) invalid(field);
  const d = new Date(`${v}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v) invalid(field);
  return v;
}

function channelValue(v: unknown, field: string, nullable: boolean): string | null {
  if (v === undefined || v === null || v === '') return nullable ? null : invalid(field);
  if (typeof v !== 'string' || !(LST_CHANNELS as readonly string[]).includes(v)) invalid(field);
  return v;
}

function uuidParam(v: unknown): string {
  if (typeof v !== 'string' || !UUID.test(v)) throw new HttpError(404, 'not_found', 'Registro não encontrado');
  return v;
}

function parsePaging(query: Record<string, unknown>): { limit: number; offset: number } {
  const limitRaw = query.limit ?? '50';
  const offsetRaw = query.offset ?? '0';
  if (typeof limitRaw !== 'string' || !/^\d+$/.test(limitRaw)) invalid('limit');
  if (typeof offsetRaw !== 'string' || !/^\d+$/.test(offsetRaw)) invalid('offset');
  const limit = Number(limitRaw);
  const offset = Number(offsetRaw);
  if (limit < 1 || limit > 100) invalid('limit');
  if (offset > 1_000_000) invalid('offset');
  return { limit, offset };
}

function optionalQuery(query: Record<string, unknown>, field: string, allowed?: readonly string[]): string | null {
  const v = query[field];
  if (v === undefined || v === '') return null;
  if (typeof v !== 'string') invalid(field);
  if (allowed && !allowed.includes(v)) invalid(field);
  return v;
}

// Busca por nome de campanha: texto literal (sem curingas), trim, limite explícito de caracteres.
export const CAMPAIGN_NAME_SEARCH_MAX = 80;
function campaignNameSearch(query: Record<string, unknown>): string | null {
  const v = query.q;
  if (v === undefined) return null;
  if (typeof v !== 'string') invalid('q');
  const t = v.trim();
  if (t === '') return null;
  if (t.length > CAMPAIGN_NAME_SEARCH_MAX) invalid('q');
  return t;
}

// Grupos de situação da lista de campanhas (DSP-03). Os valores são sempre bindados como array.
export const CAMPAIGN_BUCKETS = {
  active: ['draft', 'scheduled', 'simulated', 'paused'],
  ended: ['ended', 'cancelled', 'failed'],
} as const;

interface ItemInput { productId: string; discountPercent: number; specialCondition: string | null }

/** Filtros de empresa do público. Listas vazias = sem filtro naquela dimensão. OR dentro da dimensão, AND entre dimensões. */
export interface CompanyFilter { relationships: string[]; accountManagerIds: string[]; sizes: string[] }

/** Público completo usado por prévia, simulação e lançamento (mesma regra nos três caminhos). */
export interface AudienceFilter { statuses: string[]; companies: CompanyFilter }

interface ListInput {
  name: string;
  title: string | null;
  presentation: string | null;
  validUntil: string | null;
  channel: string | null;
  audienceStatuses: string[];
  companies: CompanyFilter;
  items: ItemInput[];
}

const NO_COMPANY_FILTER: CompanyFilter = { relationships: [], accountManagerIds: [], sizes: [] };

/** Lista opcional: omitida ou nula equivale a vazia; qualquer outro formato, excesso de tamanho ou valor fora do permitido é 400. */
function optionalList(v: unknown, field: string, max: number): unknown[] {
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v) || v.length > max) invalid(field);
  return v;
}

function enumList(v: unknown, field: string, allowed: readonly string[]): string[] {
  const out = new Set<string>();
  for (const x of optionalList(v, field, allowed.length)) {
    if (typeof x !== 'string' || !allowed.includes(x)) invalid(field);
    out.add(x);
  }
  return [...out];
}

function uuidList(v: unknown, field: string, max: number): string[] {
  const out = new Set<string>();
  for (const x of optionalList(v, field, max)) {
    if (typeof x !== 'string' || !UUID.test(x)) invalid(field);
    out.add(x.toLowerCase());
  }
  return [...out];
}

function parseCompanyFilter(raw: unknown): CompanyFilter {
  if (raw === undefined || raw === null) return { ...NO_COMPANY_FILTER };
  if (typeof raw !== 'object' || Array.isArray(raw)) invalid('audience.companies');
  const c = raw as Record<string, unknown>;
  return {
    relationships: enumList(c.relationships, 'audience.companies.relationships', COMPANY_RELATIONSHIPS),
    sizes: enumList(c.sizes, 'audience.companies.sizes', COMPANY_SIZES),
    accountManagerIds: uuidList(c.accountManagerIds, 'audience.companies.accountManagerIds', MAX_COMPANY_MANAGERS),
  };
}

/**
 * Gerentes do filtro: devem ser usuários ativos da própria organização. ID inexistente, de outro tenant ou inativo
 * recebe a mesma resposta 400, sem revelar existência em outra organização (RLS + filtro explícito).
 */
async function assertFilterManagers(c: Client, orgId: string, ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const found = (await c.query<{ id: string }>(
    `SELECT id FROM public.users WHERE organization_id = $1 AND status = 'ativo' AND id = ANY($2::uuid[])`,
    [orgId, ids],
  )).rows;
  if (found.length !== ids.length) invalid('audience.companies.accountManagerIds');
}

function parseListBody(raw: unknown): ListInput {
  const b = (raw ?? {}) as Record<string, unknown>;
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) invalid('body');
  const name = requiredText(b.name, 'name', 2, 120);
  const title = optionalText(b.title, 'title', 120);
  const presentation = optionalText(b.presentation, 'presentation', 500);
  const validUntil = isoDate(b.validUntil, 'validUntil');
  const channel = channelValue(b.channel, 'channel', true);

  let audienceStatuses: string[] = ['Ativo'];
  let companies: CompanyFilter = { ...NO_COMPANY_FILTER };
  if (b.audience !== undefined && b.audience !== null) {
    const audience = b.audience as Record<string, unknown>;
    if (typeof audience !== 'object' || Array.isArray(audience)) invalid('audience');
    if (audience.statuses !== undefined) {
      if (!Array.isArray(audience.statuses) || audience.statuses.length < 1 || audience.statuses.length > CONTACT_STATUSES.length) invalid('audience.statuses');
      const unique = new Set<string>();
      for (const s of audience.statuses) {
        if (typeof s !== 'string' || !(CONTACT_STATUSES as readonly string[]).includes(s)) invalid('audience.statuses');
        unique.add(s);
      }
      audienceStatuses = [...unique];
    }
    companies = parseCompanyFilter(audience.companies);
  }

  let items: ItemInput[] = [];
  if (b.items !== undefined && b.items !== null) {
    if (!Array.isArray(b.items) || b.items.length > MAX_ITEMS) invalid('items');
    const seen = new Set<string>();
    items = b.items.map((raw) => {
      const it = raw as Record<string, unknown>;
      if (typeof it !== 'object' || it === null || Array.isArray(it)) invalid('items');
      if (typeof it.productId !== 'string' || !UUID.test(it.productId)) invalid('items.productId');
      if (seen.has(it.productId)) invalid('items.productId');
      seen.add(it.productId);
      const discount = it.discountPercent ?? 0;
      if (typeof discount !== 'number' || !Number.isInteger(discount) || discount < 0 || discount > 90) invalid('items.discountPercent');
      const specialCondition = optionalText(it.specialCondition, 'items.specialCondition', 200);
      return { productId: it.productId, discountPercent: discount, specialCondition };
    });
  }

  return { name, title, presentation, validUntil, channel, audienceStatuses, companies, items };
}

/** Chave de idempotência do lançamento: UUID informado pelo cliente. O valor nunca entra em log ou mensagem de erro. */
function parseClientRequestId(v: unknown): string {
  if (typeof v !== 'string' || !UUID.test(v)) invalid('clientRequestId');
  return v.toLowerCase();
}

/** Hash canônico do payload de lançamento (chaves em ordem fixa). Mesma entrada lógica, mesmo hash. */
function launchPayloadHash(canonical: { listId: string; channel: string; name: string | null }): string {
  const json = JSON.stringify({
    channel: canonical.channel,
    confirmNotSent: true,
    listId: canonical.listId,
    name: canonical.name,
  });
  return createHash('sha256').update(json).digest('hex');
}

function parseRevision(raw: unknown): number {
  const b = (raw ?? {}) as Record<string, unknown>;
  const rev = b.expectedRevision;
  if (typeof rev !== 'number' || !Number.isInteger(rev) || rev < 1) invalid('expectedRevision');
  return rev;
}

// ---------- Mapeamento e preço ----------

function offerPrice(defaultCents: number, discountPercent: number): number {
  return Math.round((defaultCents * (100 - discountPercent)) / 100);
}

function mapListSummary(r: any): Record<string, unknown> {
  return {
    id: r.id,
    name: r.name,
    status: displayStatus(r),
    channel: r.channel,
    validUntil: r.valid_until,
    itemCount: Number(r.item_count ?? 0),
    revision: r.revision,
    updatedAt: r.updated_at,
    publishedAt: r.published_at,
    endedAt: r.ended_at,
  };
}

/** Status exibido: "expired" é derivado (publicada com validade vencida), não gravado. */
function displayStatus(r: any): string {
  if (r.status === 'published' && r.expired) return 'expired';
  return r.status;
}

function mapItem(r: any): Record<string, unknown> {
  const def = Number(r.default_value_cents);
  return {
    id: r.id,
    productId: r.product_id,
    name: r.name,
    type: r.type,
    active: r.active,
    position: Number(r.position),
    priceCents: def,
    discountPercent: Number(r.discount_percent),
    offerPriceCents: offerPrice(def, Number(r.discount_percent)),
    specialCondition: r.special_condition,
  };
}

// ---------- Consultas base ----------

const LIST_COLUMNS = `l.id, l.name, l.title, l.presentation, to_char(l.valid_until, 'YYYY-MM-DD') AS valid_until,
  (l.valid_until < CURRENT_DATE) AS expired, l.channel, l.audience_statuses, l.status, l.revision,
  l.audience_company_relationships, l.audience_company_sizes, l.audience_company_manager_ids,
  l.created_at, l.updated_at, l.published_at, l.ended_at`;

/** Público da lista (fonte única para prévia, simulação e lançamento). */
function audienceOf(list: any): AudienceFilter {
  return {
    statuses: list.audience_statuses,
    companies: {
      relationships: list.audience_company_relationships ?? [],
      accountManagerIds: list.audience_company_manager_ids ?? [],
      sizes: list.audience_company_sizes ?? [],
    },
  };
}

async function loadList(c: Client, orgId: string, id: string, forUpdate = false): Promise<any | null> {
  const r = (await c.query<any>(
    `SELECT ${LIST_COLUMNS} FROM public.lst_lists l WHERE l.organization_id = $1 AND l.id = $2${forUpdate ? ' FOR UPDATE' : ''}`,
    [orgId, id],
  )).rows[0];
  return r ?? null;
}

async function loadItems(c: Client, orgId: string, listId: string): Promise<any[]> {
  return (await c.query<any>(
    `SELECT i.id, i.product_id, i.position, i.discount_percent, i.special_condition,
            p.name, p.type, p.active, p.default_value_cents
       FROM public.lst_list_items i
       JOIN public.products p ON p.organization_id = i.organization_id AND p.id = i.product_id
      WHERE i.organization_id = $1 AND i.list_id = $2
      ORDER BY i.position`,
    [orgId, listId],
  )).rows;
}

async function listDetail(c: Client, orgId: string, id: string): Promise<Record<string, unknown> | null> {
  const r = await loadList(c, orgId, id);
  if (!r) return null;
  const items = (await loadItems(c, orgId, id)).map(mapItem);
  const totalCents = items.reduce((sum, it) => sum + Number(it.offerPriceCents), 0);
  return {
    id: r.id,
    name: r.name,
    title: r.title,
    presentation: r.presentation,
    validUntil: r.valid_until,
    channel: r.channel,
    audience: {
      statuses: r.audience_statuses,
      companies: {
        relationships: r.audience_company_relationships,
        accountManagerIds: r.audience_company_manager_ids,
        sizes: r.audience_company_sizes,
      },
    },
    status: displayStatus(r),
    revision: r.revision,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    publishedAt: r.published_at,
    endedAt: r.ended_at,
    items,
    totalOfferCents: totalCents,
    metrics: null,
  };
}

async function replaceItems(c: Client, orgId: string, listId: string, items: ItemInput[]): Promise<void> {
  if (items.length === 0) return;
  // Produto de outro tenant ou inexistente: a FK composta falha; checamos antes para responder 400.
  const ids = items.map((i) => i.productId);
  const found = (await c.query<{ id: string; active: boolean }>(
    'SELECT id, active FROM public.products WHERE organization_id = $1 AND id = ANY($2::uuid[])',
    [orgId, ids],
  )).rows;
  if (found.length !== ids.length) invalid('items.productId');
  if (found.some((f) => !f.active)) throw new HttpError(409, 'product_inactive', 'Item inativo não pode compor a lista');
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    await c.query(
      `INSERT INTO public.lst_list_items (organization_id, list_id, product_id, position, discount_percent, special_condition)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [orgId, listId, it.productId, i + 1, it.discountPercent, it.specialCondition],
    );
  }
}

// ---------- Público e candidatos locais (agregado, sem PII) ----------

/**
 * Provas do schema. Consentimento por canal de destino e janela de 7 dias reais não são comprováveis;
 * a janela local de 7 dias existe só entre simulações deste módulo (contrato §5).
 */
export const PROOF = {
  consentForDestinationChannel: 'unproven',
  realSevenDayWindow: 'unavailable',
  realVolumeApproval: 'not_configured',
  externalDispatch: 'not_configured',
  localCandidateRule: 'local_only',
} as const;

/** Bloqueios de envio real. Nunca afirmados como elegibilidade para envio. */
export const REAL_SEND_BLOCKERS = [
  'consentimento_canal_destino_nao_comprovado',
  'janela_7_dias_real_nao_comprovavel',
  'aprovacao_volume_nao_configurada',
  'envio_externo_nao_configurado',
] as const;

export function realSendBlockers(): string[] {
  return [...REAL_SEND_BLOCKERS];
}

const LOCAL_COOLDOWN_DAYS = 7;
const SIMULABLE_CHANNEL = 'whatsapp';

/** Motivo de bloqueio de simulação por canal; null quando o canal pode ser simulado. */
function channelBlockReason(channel: string): string | null {
  if (channel === 'email') return 'email_em_massa_fase_2';
  if (channel === 'telegram') return 'telegram_conversa_com_bot_nao_comprovavel';
  return null;
}

// Parâmetros: $1 organização, $2 canal, $3 status, $4 relacionamento da empresa,
// $5 gerente da empresa, $6 porte, $7 lista (para contatos adicionados manualmente).
// Filtro de empresa: o contato precisa estar vinculado a uma empresa da organização que satisfaça TODOS os critérios
// preenchidos (AND entre dimensões, OR dentro de cada dimensão). Sem critério de empresa, contato sem empresa segue incluído.
// Candidato local: contato Ativo, último evento promocional `granted`, fora da janela local de 7 dias no mesmo canal.
const CANDIDATE_CTE = `
WITH latest AS (
  SELECT DISTINCT ON (e.contact_id) e.contact_id, e.event_type
    FROM public.contact_marketing_consent_events e
   WHERE e.organization_id = $1::uuid
   ORDER BY e.contact_id, e.revision DESC
),
company_match AS (
  SELECT cp.contact_id
    FROM public.contact_professional cp
    JOIN public.companies co ON co.organization_id = cp.organization_id AND co.id = cp.company_id
   WHERE cp.organization_id = $1::uuid
     AND (cardinality($4::text[]) = 0 OR co.relationship = ANY($4::text[]))
     AND (cardinality($5::uuid[]) = 0 OR co.account_manager_id = ANY($5::uuid[]))
     AND (cardinality($6::text[]) = 0 OR co.company_size = ANY($6::text[]))
),
manual_members AS (
  SELECT contact_id FROM public.lst_list_contacts
   WHERE organization_id=$1::uuid AND list_id=$7::uuid
),
base AS (
  SELECT c.id, c.status, COALESCE(l.event_type = 'granted', false) AS has_consent
    FROM public.contacts c
    LEFT JOIN latest l ON l.contact_id = c.id
   WHERE c.organization_id = $1::uuid AND (
     c.id IN (SELECT contact_id FROM manual_members)
     OR (c.status = ANY($3::text[]) AND (
       (cardinality($4::text[]) = 0 AND cardinality($5::uuid[]) = 0 AND cardinality($6::text[]) = 0)
       OR c.id IN (SELECT contact_id FROM company_match)
     ))
   )
),
cooldown AS (
  SELECT DISTINCT cand.contact_id
    FROM public.dsp_campaign_candidates cand
    JOIN public.dsp_campaigns d ON d.organization_id = cand.organization_id AND d.id = cand.campaign_id
   WHERE cand.organization_id = $1::uuid AND cand.channel = $2::text
     AND ($9::boolean OR d.status <> 'simulated')
     AND d.simulated_at > now() - make_interval(days => ${LOCAL_COOLDOWN_DAYS})
)`;

interface CandidateCounts {
  matched: number;
  excluded: { withoutPromotionalConsent: number; inactiveOrLostStatus: number; localCooldown7d: number };
  candidates: number;
}

/** Parâmetros posicionais compartilhados pela contagem e pela fotografia (mesma ordem de CANDIDATE_CTE). */
type CandidateScope = Pick<Principal, 'orgId' | 'userId' | 'contactView'>;

function candidateParams(scope: CandidateScope, channel: string, f: AudienceFilter, listId:string, allowLocalSimulation = true): unknown[] {
  return [scope.orgId, channel, f.statuses, f.companies.relationships, f.companies.accountManagerIds, f.companies.sizes, listId, scope.userId, allowLocalSimulation];
}

function candidateVisibility(view: ContactView): string {
  return contactVisibilitySql('c', view, 1, 8);
}

function candidateCte(view: ContactView): string {
  const marker = 'WHERE c.organization_id = $1::uuid AND (';
  if (!CANDIDATE_CTE.includes(marker)) throw new Error('Marcador de escopo da audiência ausente');
  return CANDIDATE_CTE.replace(
    marker,
    `WHERE c.organization_id = $1::uuid AND ${candidateVisibility(view)} AND (`,
  );
}

async function candidateCounts(c: Client, scope: CandidateScope, channel: string, f: AudienceFilter, listId:string, allowLocalSimulation = true): Promise<CandidateCounts> {
  const r = (await c.query<any>(
    `${candidateCte(scope.contactView)}
     SELECT count(*)::int AS matched,
            count(*) FILTER (WHERE NOT b.has_consent)::int AS without_consent,
            count(*) FILTER (WHERE b.has_consent AND b.status <> 'Ativo')::int AS inactive,
            count(*) FILTER (WHERE b.has_consent AND b.status = 'Ativo' AND b.id IN (SELECT contact_id FROM cooldown))::int AS cooldown,
            count(*) FILTER (WHERE b.has_consent AND b.status = 'Ativo' AND b.id NOT IN (SELECT contact_id FROM cooldown))::int AS candidates
       FROM base b`,
    candidateParams(scope, channel, f, listId, allowLocalSimulation),
  )).rows[0];
  return {
    matched: Number(r.matched),
    excluded: {
      withoutPromotionalConsent: Number(r.without_consent),
      inactiveOrLostStatus: Number(r.inactive),
      localCooldown7d: Number(r.cooldown),
    },
    candidates: Number(r.candidates),
  };
}

/** Insere a fotografia de candidatos (somente referências) usando a mesma regra da contagem. */
async function snapshotCandidates(c: Client, scope: CandidateScope, campaignId: string, channel: string, f: AudienceFilter, listId:string): Promise<void> {
  await c.query(
    `${candidateCte(scope.contactView)}
     INSERT INTO public.dsp_campaign_candidates (organization_id, campaign_id, contact_id, channel, state)
     SELECT $1::uuid, $10::uuid, b.id, $2::text, 'simulated_not_sent'
       FROM base b
      WHERE b.has_consent AND b.status = 'Ativo' AND b.id NOT IN (SELECT contact_id FROM cooldown)`,
    [...candidateParams(scope, channel, f, listId), campaignId],
  );
}

/** Prévia agregada: candidatos locais separados dos bloqueios de envio real. Sem IDs, nomes ou contagens por empresa. */
async function audiencePreview(c: Client, scope: CandidateScope, list: any, allowLocalSimulation: boolean): Promise<Record<string, unknown>> {
  const filter = audienceOf(list);
  const counts = await candidateCounts(c, scope, list.channel ?? SIMULABLE_CHANNEL, filter, list.id, allowLocalSimulation);
  const simulable = list.channel === SIMULABLE_CHANNEL;
  const companyFilterActive = filter.companies.relationships.length + filter.companies.sizes.length + filter.companies.accountManagerIds.length > 0;
  const excluded = allowLocalSimulation
    ? counts.excluded
    : { withoutPromotionalConsent: counts.excluded.withoutPromotionalConsent, inactiveOrLostStatus: counts.excluded.inactiveOrLostStatus };
  return {
    listId: list.id,
    channel: list.channel,
    matched: counts.matched,
    excluded,
    companyFilterActive,
    localCandidates: allowLocalSimulation && simulable ? counts.candidates : null,
    simulationBlockedBy: allowLocalSimulation ? (list.channel ? channelBlockReason(list.channel) : 'canal_nao_definido') : null,
    realSendBlockedBy: realSendBlockers(),
    proofs: PROOF,
    note: allowLocalSimulation
      ? 'Contatos adicionados manualmente complementam os filtros da lista. A simulação ainda exige contato ativo, consentimento promocional registrado e fora da janela local de 7 dias. Candidatos são fotografia local; nenhuma mensagem é enviada.'
      : 'Contatos adicionados manualmente complementam os filtros da lista. A contagem é agregada; não há provedor conectado nem envio nesta instalação.',
  };
}

// ---------- Rotas ----------

export function registerDspLstRoutes(app: FastifyInstance, { pool, requireAuth, need, allowLocalSimulation }: Deps): void {
  const hideSimulatedCampaign = (row: any | null): boolean => Boolean(row && !allowLocalSimulation && row.status === 'simulated');
  const rejectCustomerSimulation = (): void => {
    if (!allowLocalSimulation) {
      throw new HttpError(409, 'simulation_unavailable', 'Simulação local desativada no modo cliente; nenhum provedor de envio está conectado.');
    }
  };
  const rejectCustomerMetrics = (): void => {
    if (!allowLocalSimulation) {
      throw new HttpError(409, 'provider_metrics_unavailable', 'Métricas só estarão disponíveis após conectar um provedor de envio.');
    }
  };
  const lockAndReloadAccess = async (c: Client, principal: Principal, permissions: Permission[]): Promise<Principal> => {
    await lockUserAccessForWrite(c, principal.orgId);
    const access = await loadUserAccess(c, principal.userId);
    if (!access?.userActive) throw new HttpError(401, 'unauthenticated', 'Sessão inválida');
    if (!access.profileActive || permissions.some((permission) => !access.permissions.has(permission))) {
      throw new HttpError(403, 'forbidden', 'Permissão insuficiente');
    }
    return { ...principal, profile: { ...principal.profile, isMaster: access.isMaster }, permissions: access.permissions, contactView: access.contactView };
  };
  // Listas: listar
  app.get<{ Querystring: Record<string, unknown> }>('/api/lst/lists', async (req) => {
    const p = await requireAuth(req);
    need(p, 'lst.view');
    const status = optionalQuery(req.query, 'status', ['draft', 'published', 'ended', 'expired']);
    const channel = optionalQuery(req.query, 'channel', LST_CHANNELS);
    const q = optionalQuery(req.query, 'q');
    if (q !== null && ([...q.trim()].length < 2 || [...q.trim()].length > 100)) invalid('q');
    const { limit, offset } = parsePaging(req.query);

    return withTenant(pool, p.orgId, async (c) => {
      const params: unknown[] = [p.orgId];
      let where = 'WHERE l.organization_id = $1';
      if (q) {
        params.push(`%${escapeLike(q.trim())}%`);
        where += ` AND l.name ILIKE $${params.length} ESCAPE '\\'`;
      }
      if (channel) {
        params.push(channel);
        where += ` AND l.channel = $${params.length}`;
      }
      if (status === 'expired') where += ' AND l.status = \'published\' AND l.valid_until < CURRENT_DATE';
      else if (status === 'published') where += ' AND l.status = \'published\' AND NOT (l.valid_until < CURRENT_DATE)';
      else if (status) { params.push(status); where += ` AND l.status = $${params.length}`; }
      // Busca uma linha a mais para informar hasMore sem contagem total.
      params.push(limit + 1, offset);
      const rows = (await c.query<any>(
        `SELECT ${LIST_COLUMNS},
                (SELECT count(*)::int FROM public.lst_list_items i WHERE i.organization_id = l.organization_id AND i.list_id = l.id) AS item_count
           FROM public.lst_lists l ${where}
          ORDER BY l.updated_at DESC, l.id
          LIMIT $${params.length - 1} OFFSET $${params.length}`,
        params,
      )).rows;
      const hasMore = rows.length > limit;
      return { items: rows.slice(0, limit).map(mapListSummary), limit, offset, hasMore };
    });
  });

  // Listas: criar rascunho (aprovado em PROP §3.5)
  app.post<{ Body: unknown }>('/api/lst/lists', async (req, reply) => {
    const p = await requireAuth(req);
    need(p, 'lst.manage');
    const input = parseListBody(req.body);

    reply.code(201);
    return withTenant(pool, p.orgId, async (c) => {
      await assertFilterManagers(c, p.orgId, input.companies.accountManagerIds);
      const row = (await c.query<{ id: string }>(
        `INSERT INTO public.lst_lists (organization_id, name, title, presentation, valid_until, channel, audience_statuses,
                                       audience_company_relationships, audience_company_sizes, audience_company_manager_ids, created_by_user_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id`,
        [p.orgId, input.name, input.title, input.presentation, input.validUntil, input.channel, input.audienceStatuses,
          input.companies.relationships, input.companies.sizes, input.companies.accountManagerIds, p.userId],
      )).rows[0];
      await replaceItems(c, p.orgId, row.id, input.items);
      await audit(c, { orgId: p.orgId, actorId: p.userId, action: 'lst_list_created', objectType: 'lst_list', objectId: row.id, detail: { itemCount: input.items.length, version: 1 } });
      return (await listDetail(c, p.orgId, row.id));
    });
  });

  // Listas: consultar
  app.get<{ Params: { id: string } }>('/api/lst/lists/:id', async (req) => {
    const p = await requireAuth(req);
    need(p, 'lst.view');
    const id = uuidParam(req.params.id);
    return withTenant(pool, p.orgId, async (c) => {
      const detail = await listDetail(c, p.orgId, id);
      if (!detail) throw new HttpError(404, 'not_found', 'Lista não encontrada');
      return detail;
    });
  });

  // Listas: editar rascunho (publicada não é editada; LST-08)
  app.put<{ Params: { id: string }; Body: unknown }>('/api/lst/lists/:id', async (req, reply) => {
    const p = await requireAuth(req);
    need(p, 'lst.edit');
    const id = uuidParam(req.params.id);
    const expectedRevision = parseRevision(req.body);
    const input = parseListBody(req.body);

    return withTenant(pool, p.orgId, async (c) => {
      const current = await loadList(c, p.orgId, id, true);
      if (!current) throw new HttpError(404, 'not_found', 'Lista não encontrada');
      if (current.status !== 'draft') throw new HttpError(409, 'list_not_draft', 'Lista enviada não pode ser editada; duplique para criar nova versão');
      if (current.revision !== expectedRevision) throw new HttpError(409, 'version_conflict', 'A lista foi alterada por outra pessoa');
      await assertFilterManagers(c, p.orgId, input.companies.accountManagerIds);

      await c.query('DELETE FROM public.lst_list_items WHERE organization_id = $1 AND list_id = $2', [p.orgId, id]);
      await replaceItems(c, p.orgId, id, input.items);
      await c.query(
        `UPDATE public.lst_lists
            SET name = $3, title = $4, presentation = $5, valid_until = $6, channel = $7,
                audience_statuses = $8, audience_company_relationships = $9, audience_company_sizes = $10,
                audience_company_manager_ids = $11, revision = revision + 1, updated_at = now()
          WHERE organization_id = $1 AND id = $2`,
        [p.orgId, id, input.name, input.title, input.presentation, input.validUntil, input.channel, input.audienceStatuses,
          input.companies.relationships, input.companies.sizes, input.companies.accountManagerIds],
      );
      await audit(c, { orgId: p.orgId, actorId: p.userId, action: 'lst_list_updated', objectType: 'lst_list', objectId: id, detail: { itemCount: input.items.length, version: expectedRevision + 1 } });
      return (await listDetail(c, p.orgId, id));
    });
  });

  // Público: prévia agregada (sem PII)
  app.get<{ Params: { id: string } }>('/api/lst/lists/:id/audience', async (req) => {
    const p = await requireAuth(req);
    need(p, 'lst.view');
    need(p, 'contact.read');
    const id = uuidParam(req.params.id);
    return withTenant(pool, p.orgId, async (c) => {
      const current = await lockAndReloadAccess(c, p, ['lst.view', 'contact.read']);
      const list = await loadList(c, p.orgId, id);
      if (!list) throw new HttpError(404, 'not_found', 'Lista não encontrada');
      return audiencePreview(c, current, list, allowLocalSimulation);
    });
  });

  // Listas: duplicar (cria rascunho; a original não muda)
  app.post<{ Params: { id: string } }>('/api/lst/lists/:id/duplicate', async (req, reply) => {
    const p = await requireAuth(req);
    need(p, 'lst.edit');
    const id = uuidParam(req.params.id);
    reply.code(201);
    return withTenant(pool, p.orgId, async (c) => {
      const src = await loadList(c, p.orgId, id);
      if (!src) throw new HttpError(404, 'not_found', 'Lista não encontrada');
      const name = `${src.name} (cópia)`.slice(0, 120);
      // Duplicar copia o público inteiro (status e filtros de empresa) do rascunho ou da publicação de origem.
      // Gerente desativado depois da origem falha aqui com 400, e não no trigger de banco.
      await assertFilterManagers(c, p.orgId, src.audience_company_manager_ids ?? []);
      const row = (await c.query<{ id: string }>(
        `INSERT INTO public.lst_lists (organization_id, name, title, presentation, valid_until, channel, audience_statuses,
                                       audience_company_relationships, audience_company_sizes, audience_company_manager_ids, created_by_user_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id`,
        [p.orgId, name, src.title, src.presentation, src.valid_until, src.channel, src.audience_statuses,
          src.audience_company_relationships, src.audience_company_sizes, src.audience_company_manager_ids, p.userId],
      )).rows[0];
      const items = await loadItems(c, p.orgId, id);
      if (items.length > 0) {
        await c.query(
          `INSERT INTO public.lst_list_items (organization_id, list_id, product_id, position, discount_percent, special_condition)
           SELECT organization_id, $2, product_id, position, discount_percent, special_condition
             FROM public.lst_list_items WHERE organization_id = $1 AND list_id = $3`,
          [p.orgId, row.id, id],
        );
      }
      await c.query(`INSERT INTO public.lst_list_contacts(organization_id,list_id,contact_id,added_by_user_id)
        SELECT organization_id,$2,contact_id,added_by_user_id FROM public.lst_list_contacts WHERE organization_id=$1 AND list_id=$3`,[p.orgId,row.id,id]);
      await audit(c, { orgId: p.orgId, actorId: p.userId, action: 'lst_list_duplicated', objectType: 'lst_list', objectId: row.id, detail: { itemCount: items.length, version: 1 } });
      return (await listDetail(c, p.orgId, row.id));
    });
  });

  // Listas: publicar (snapshot imutável; token exibido uma vez, guardado só como hash)
  app.post<{ Params: { id: string } }>('/api/lst/lists/:id/publish', async (req, reply) => {
    const p = await requireAuth(req);
    need(p, 'lst.publish');
    const id = uuidParam(req.params.id);
    reply.code(201);
    return withTenant(pool, p.orgId, async (c) => {
      const list = await loadList(c, p.orgId, id, true);
      if (!list) throw new HttpError(404, 'not_found', 'Lista não encontrada');
      if (list.status !== 'draft') throw new HttpError(409, 'list_not_draft', 'Somente rascunho pode ser publicado');

      const items = await loadItems(c, p.orgId, id);
      const missing: string[] = [];
      if (!list.title) missing.push('title');
      if (!list.valid_until || list.expired) missing.push('validUntil');
      if (!list.channel) missing.push('channel');
      if (items.length === 0) missing.push('items');
      if (missing.length > 0) throw new HttpError(409, 'list_incomplete', 'Lista incompleta para publicação', { missing });
      if (items.some((i) => !i.active)) throw new HttpError(409, 'item_inactive', 'Há item inativo na lista', { missing: ['activeItems'] });

      // Snapshot público: só campos explicitamente públicos. Nome interno não entra.
      const publicItems = items.map((i) => {
        const def = Number(i.default_value_cents);
        const discount = Number(i.discount_percent);
        return { name: i.name, priceCents: def, discountPercent: discount, offerPriceCents: offerPrice(def, discount), specialCondition: i.special_condition };
      });
      const payload = {
        title: list.title,
        presentation: list.presentation,
        validUntil: list.valid_until,
        channel: list.channel,
        items: publicItems,
        totalOfferCents: publicItems.reduce((s, i) => s + i.offerPriceCents, 0),
      };
      // Não há rota pública nem página nesta fatia: o token gerado não é devolvido ao cliente. Só o hash é
      // gravado, por exigência da tabela; uma futura rota pública emitirá token próprio com validade.
      const token = randomBytes(32).toString('base64url');
      const tokenHash = createHash('sha256').update(token).digest('hex');

      const snap = (await c.query<{ id: string }>(
        `INSERT INTO public.lst_list_snapshots (organization_id, list_id, revision, payload, public_token_hash, published_by_user_id)
         VALUES ($1, $2, $3, $4::jsonb, $5, $6) RETURNING id`,
        [p.orgId, id, list.revision, JSON.stringify(payload), tokenHash, p.userId],
      )).rows[0];
      await c.query(
        `UPDATE public.lst_lists SET status = 'published', published_at = now(), updated_at = now()
          WHERE organization_id = $1 AND id = $2`,
        [p.orgId, id],
      );
      await audit(c, { orgId: p.orgId, actorId: p.userId, action: 'lst_list_published', objectType: 'lst_list', objectId: id, detail: { itemCount: items.length, version: list.revision } });
      return ({
        list: await listDetail(c, p.orgId, id),
        publication: {
          snapshotId: snap.id,
          revision: list.revision,
          note: 'Snapshot imutável registrado; nenhum link público foi emitido. A validade é aplicada à simulação e à página pública.',
        },
      });
    });
  });

  // Emissão explícita de link. Apenas o hash persiste; uma nova emissão revoga a anterior.
  app.post<{ Params: { id: string } }>('/api/lst/lists/:id/public-link', async (req, reply) => {
    const p = await requireAuth(req);
    need(p, 'lst.publish');
    const id = uuidParam(req.params.id);
    const token = randomBytes(32).toString('base64url');
    const tokenHash = createHash('sha256').update(token).digest('hex');
    await withTenant(pool, p.orgId, async (c) => {
      const list = await loadList(c, p.orgId, id, true);
      if (!list) throw new HttpError(404, 'not_found', 'Lista não encontrada');
      if (list.status !== 'published') throw new HttpError(409, 'list_not_published', 'Somente lista publicada pode receber link');
      if (list.expired) throw new HttpError(409, 'list_expired', 'A validade da oferta terminou');
      const snap = (await c.query<{ id: string }>(
        'SELECT id FROM public.lst_list_snapshots WHERE organization_id = $1 AND list_id = $2 AND revision = $3',
        [p.orgId, id, list.revision],
      )).rows[0];
      if (!snap) throw new HttpError(409, 'list_not_published', 'Snapshot da oferta indisponível');
      await c.query(
        'UPDATE public.lst_list_public_links SET revoked_at = now() WHERE organization_id = $1 AND list_id = $2 AND revoked_at IS NULL',
        [p.orgId, id],
      );
      await c.query(
        "INSERT INTO public.lst_list_public_links (organization_id, list_id, snapshot_id, token_hash, created_by_user_id) VALUES ($1, $2, $3, $4, $5)",
        [p.orgId, id, snap.id, tokenHash, p.userId],
      );
      await audit(c, { orgId: p.orgId, actorId: p.userId, action: 'lst_public_link_issued', objectType: 'lst_list', objectId: id, detail: { version: list.revision } });
    });
    reply.code(201).header('Cache-Control', 'no-store');
    return { publicToken: token };
  });

  // A URL nunca carrega o bearer: o fragmento fica no navegador e é enviado só neste cabeçalho.
  app.get('/api/public/lst/offer', async (req, reply) => {
    reply.header('Cache-Control', 'no-store, private')
      .header('Referrer-Policy', 'no-referrer')
      .header('X-Robots-Tag', 'noindex, nofollow');
    const authorization = req.headers.authorization;
    const match = typeof authorization === 'string' ? /^Bearer ([A-Za-z0-9_-]{43})$/.exec(authorization) : null;
    if (!match) throw new HttpError(404, 'not_found', 'Oferta indisponível');
    const tokenHash = createHash('sha256').update(match[1]).digest('hex');
    const result = await pool.query<{ payload: unknown }>(
      'SELECT public.lst_public_offer_lookup($1) AS payload',
      [tokenHash],
    );
    const payload = result.rows[0]?.payload;
    if (!payload) throw new HttpError(404, 'not_found', 'Oferta indisponível');
    return { offer: payload };
  });

  // Listas: encerrar oferta (idempotente)
  app.post<{ Params: { id: string } }>('/api/lst/lists/:id/end', async (req) => {
    const p = await requireAuth(req);
    need(p, 'lst.publish');
    const id = uuidParam(req.params.id);
    return withTenant(pool, p.orgId, async (c) => {
      const list = await loadList(c, p.orgId, id, true);
      if (!list) throw new HttpError(404, 'not_found', 'Lista não encontrada');
      if (list.status === 'draft') throw new HttpError(409, 'list_not_published', 'Somente lista publicada pode ser encerrada');
      if (list.status === 'ended') return listDetail(c, p.orgId, id);
      await c.query(
        `UPDATE public.lst_lists SET status = 'ended', ended_at = now(), updated_at = now() WHERE organization_id = $1 AND id = $2`,
        [p.orgId, id],
      );
      await audit(c, { orgId: p.orgId, actorId: p.userId, action: 'lst_list_ended', objectType: 'lst_list', objectId: id, detail: { version: list.revision } });
      return listDetail(c, p.orgId, id);
    });
  });

  // ---------- Campanhas: rascunho, agendamento, simulação local ----------

  // Campanhas: listar
  app.get<{ Querystring: Record<string, unknown> }>('/api/dsp/campaigns', async (req) => {
    const p = await requireAuth(req);
    need(p, 'dsp.view');
    const status = optionalQuery(req.query, 'status', ['draft', 'scheduled', 'simulated', 'paused', 'ended', 'cancelled', 'failed']);
    const channel = optionalQuery(req.query, 'channel', LST_CHANNELS);
    const bucket = optionalQuery(req.query, 'bucket', ['active', 'ended']) as keyof typeof CAMPAIGN_BUCKETS | null;
    const nameSearch = campaignNameSearch(req.query);
    const { limit, offset } = parsePaging(req.query);
    return withTenant(pool, p.orgId, async (c) => {
      // Isolamento: o filtro de organização vem primeiro; todos os demais valores entram como parâmetros.
      const params: unknown[] = [p.orgId];
      let where = 'WHERE d.organization_id = $1';
      if (!allowLocalSimulation) where += " AND d.status <> 'simulated'";
      if (status) { params.push(status); where += ` AND d.status = $${params.length}`; }
      if (channel) { params.push(channel); where += ` AND d.channel = $${params.length}`; }
      if (bucket) { params.push([...CAMPAIGN_BUCKETS[bucket]]); where += ` AND d.status = ANY($${params.length}::text[])`; }
      // Busca literal (strpos, não LIKE): curingas % e _ não têm significado; antes de LIMIT/OFFSET.
      if (nameSearch) { params.push(nameSearch); where += ` AND strpos(lower(d.name), lower($${params.length})) > 0`; }
      // Busca uma linha a mais para informar hasMore sem contagem total.
      params.push(limit + 1, offset);
      const rows = (await c.query<any>(
        `SELECT ${CAMPAIGN_COLUMNS} FROM public.dsp_campaigns d ${where}
          ORDER BY d.created_at DESC, d.id
          LIMIT $${params.length - 1} OFFSET $${params.length}`,
        params,
      )).rows;
      const hasMore = rows.length > limit;
      return { items: rows.slice(0, limit).map(mapCampaign), limit, offset, hasMore };
    });
  });

  // DSP-02: agregados organizacionais por canal. Não interpreta simulações como envios reais.
  app.get('/api/dsp/metrics/by-channel', async (req) => {
    const p = await requireAuth(req);
    need(p, 'dsp.report');
    rejectCustomerMetrics();
    return withTenant(pool, p.orgId, async (c) => {
      const current = await lockAndReloadAccess(c, p, ['dsp.report']);
      const rows = (await c.query<{
        channel: string; campaigns: number; simulated_campaigns: number; simulated_runs: number; simulated_audience: number;
      }>(
        `WITH channels(channel) AS (VALUES ('whatsapp'::text), ('telegram'::text), ('email'::text))
         SELECT ch.channel,
                count(d.id)::int AS campaigns,
                count(d.id) FILTER (WHERE d.status = 'simulated')::int AS simulated_campaigns,
                count(ev.id)::int AS simulated_runs,
                coalesce(sum(d.audience_size) FILTER (WHERE d.status = 'simulated'), 0)::int AS simulated_audience
           FROM channels ch
           LEFT JOIN public.dsp_campaigns d
             ON d.organization_id = $1 AND d.channel = ch.channel
            AND ($2::boolean OR d.status <> 'simulated')
           LEFT JOIN public.dsp_campaign_events ev
             ON ev.organization_id = d.organization_id AND ev.campaign_id = d.id AND ev.event_type = 'simulated'
          GROUP BY ch.channel
          ORDER BY CASE ch.channel WHEN 'whatsapp' THEN 1 WHEN 'telegram' THEN 2 ELSE 3 END`,
        [current.orgId, allowLocalSimulation],
      )).rows;
      return {
        scope: 'organization_all_time',
        notSent: true,
        items: rows.map((r) => ({
          channel: r.channel,
          campaigns: Number(r.campaigns),
          simulatedCampaigns: Number(r.simulated_campaigns),
          simulatedRuns: Number(r.simulated_runs),
          simulatedAudienceNotSent: Number(r.simulated_audience),
          delivered: null, read: null, clicks: null, responses: null, conversions: null, failures: null, costCents: null,
        })),
        unavailableReason: 'sem eventos reais de provedor persistidos',
      };
    });
  });

  // Campanhas: criar rascunho vinculado a uma lista (dsp.manage)
  app.post<{ Body: unknown }>('/api/dsp/campaigns', async (req, reply) => {
    const p = await requireAuth(req);
    need(p, 'dsp.manage');
    const input = parseCampaignBody(req.body, true);
    need(p, 'lst.view'); // a criação lê a lista (canal e nome)
    reply.code(201);
    return withTenant(pool, p.orgId, async (c) => {
      const list = await loadList(c, p.orgId, input.listId as string);
      if (!list) throw new HttpError(404, 'not_found', 'Lista não encontrada');
      if (list.channel !== input.channel) throw new HttpError(409, 'channel_mismatch', 'Canal diferente do canal da lista');
      const schedule = resolveSchedule(input, null);
      const row = await insertDraft(c, p, { listId: list.id, channel: input.channel as string, name: input.name ?? list.name, sourceCampaignId: null, ...schedule });
      await audit(c, { orgId: p.orgId, actorId: p.userId, action: 'dsp_campaign_created', objectType: 'dsp_campaign', objectId: row.id, detail: { channel: input.channel as string, scheduleType: schedule.scheduleType, version: 1 } });
      return (campaignDetail(row));
    });
  });

  // Campanhas: consultar
  app.get<{ Params: { id: string } }>('/api/dsp/campaigns/:id', async (req) => {
    const p = await requireAuth(req);
    need(p, 'dsp.view');
    const id = uuidParam(req.params.id);
    return withTenant(pool, p.orgId, async (c) => {
      const row = await loadCampaign(c, p.orgId, id);
      if (!row || hideSimulatedCampaign(row)) throw new HttpError(404, 'not_found', 'Campanha não encontrada');
      return campaignDetail(row);
    });
  });

  // Campanhas: editar rascunho (somente draft; versionada)
  app.put<{ Params: { id: string }; Body: unknown }>('/api/dsp/campaigns/:id', async (req, reply) => {
    const p = await requireAuth(req);
    need(p, 'dsp.manage');
    const id = uuidParam(req.params.id);
    const expectedRevision = parseRevision(req.body);
    const input = parseCampaignBody(req.body, false);
    // Trocar a lista ou o canal lê a lista: exige lst.view antes de qualquer leitura de negócio.
    const touchesList = input.listId !== undefined || input.channel !== undefined;
    if (touchesList) need(p, 'lst.view');
    return withTenant(pool, p.orgId, async (c) => {
      const row = await loadCampaign(c, p.orgId, id, true);
      if (!row || hideSimulatedCampaign(row)) throw new HttpError(404, 'not_found', 'Campanha não encontrada');
      if (row.status !== 'draft') throw new HttpError(409, 'campaign_not_draft', 'Somente rascunho pode ser editado; duplique para criar nova campanha');
      if (row.revision !== expectedRevision) throw new HttpError(409, 'version_conflict', 'A campanha foi alterada por outra pessoa');
      const schedule = resolveSchedule(input, row);
      let nextListId: string = row.list_id;
      let nextChannel: string = row.channel;
      if (touchesList) {
        nextListId = (input.listId as string | undefined) ?? row.list_id;
        nextChannel = (input.channel as string | undefined) ?? row.channel;
        const list = nextListId ? await loadList(c, p.orgId, nextListId) : null;
        if (!list) throw new HttpError(404, 'not_found', 'Lista não encontrada');
        if (list.channel !== nextChannel) throw new HttpError(409, 'channel_mismatch', 'Canal diferente do canal da lista');
      }
      const updated = (await c.query<any>(
        `UPDATE public.dsp_campaigns
            SET name = $3, channel = $4, list_id = $5, schedule_type = $6, recurrence_frequency = $7, revision = revision + 1, updated_at = now()
          WHERE organization_id = $1 AND id = $2
        RETURNING ${CAMPAIGN_COLUMNS_RETURN}`,
        [p.orgId, id, (input.name as string | undefined) ?? row.name, nextChannel, nextListId, schedule.scheduleType, schedule.recurrenceFrequency],
      )).rows[0];
      await audit(c, { orgId: p.orgId, actorId: p.userId, action: 'dsp_campaign_updated', objectType: 'dsp_campaign', objectId: id, detail: { channel: nextChannel, scheduleType: schedule.scheduleType, version: expectedRevision + 1 } });
      return (campaignDetail(updated));
    });
  });

  // Campanhas: duplicar (cria rascunho; original e candidatos não são copiados)
  app.post<{ Params: { id: string } }>('/api/dsp/campaigns/:id/duplicate', async (req, reply) => {
    const p = await requireAuth(req);
    need(p, 'dsp.manage');
    const id = uuidParam(req.params.id);
    reply.code(201);
    return withTenant(pool, p.orgId, async (c) => {
      const src = await loadCampaign(c, p.orgId, id);
      if (!src || hideSimulatedCampaign(src)) throw new HttpError(404, 'not_found', 'Campanha não encontrada');
      const row = await insertDraft(c, p, {
        listId: src.list_id, channel: src.channel, name: `${src.name} (cópia)`.slice(0, 120), sourceCampaignId: id,
        scheduleType: src.schedule_type, recurrenceFrequency: src.recurrence_frequency,
      });
      await audit(c, { orgId: p.orgId, actorId: p.userId, action: 'dsp_campaign_duplicated', objectType: 'dsp_campaign', objectId: row.id, detail: { channel: src.channel, version: 1 } });
      return (campaignDetail(row));
    });
  });

  // Campanhas: agendar (metadado; não dispara automaticamente)
  app.post<{ Params: { id: string }; Body: unknown }>('/api/dsp/campaigns/:id/schedule', async (req, reply) => {
    const p = await requireAuth(req);
    need(p, 'dsp.manage');
    const id = uuidParam(req.params.id);
    const b = (typeof req.body === 'object' && req.body !== null ? req.body : {}) as Record<string, unknown>;
    const scheduledAt = parseScheduledAt(b.scheduledAt);
    const expectedRevision = b.expectedRevision === undefined ? null : parseRevision(b);
    return withTenant(pool, p.orgId, async (c) => {
      const row = await loadCampaign(c, p.orgId, id, true);
      if (!row || hideSimulatedCampaign(row)) throw new HttpError(404, 'not_found', 'Campanha não encontrada');
      if (row.status !== 'draft' && row.status !== 'scheduled') throw new HttpError(409, 'campaign_state_invalid', 'Só rascunho ou campanha agendada pode ser agendada');
      if (expectedRevision !== null && row.revision !== expectedRevision) throw new HttpError(409, 'version_conflict', 'A campanha foi alterada por outra pessoa');
      if (row.status === 'scheduled' && new Date(row.scheduled_at).toISOString() === scheduledAt) {
        return ({ ...campaignDetail(row), automaticDispatch: false, message: AGENDA_MESSAGE });
      }
      const updated = (await c.query<any>(
        `UPDATE public.dsp_campaigns
            SET status = 'scheduled', scheduled_at = $3, revision = revision + 1, updated_at = now()
          WHERE organization_id = $1 AND id = $2
        RETURNING ${CAMPAIGN_COLUMNS_RETURN}`,
        [p.orgId, id, scheduledAt],
      )).rows[0];
      await audit(c, { orgId: p.orgId, actorId: p.userId, action: 'dsp_campaign_scheduled', objectType: 'dsp_campaign', objectId: id, detail: { status: 'scheduled', version: updated.revision } });
      return ({ ...campaignDetail(updated), automaticDispatch: false, message: AGENDA_MESSAGE });
    });
  });

  // Campanhas: simular disparo — não enviado (dsp.launch). Grava candidatos locais e o fato simulated.
  app.post<{ Params: { id: string }; Body: unknown }>('/api/dsp/campaigns/:id/simulate', async (req, reply) => {
    const p = await requireAuth(req);
    need(p, 'dsp.launch');
    need(p, 'lst.view'); // a simulação lê a lista publicada
    rejectCustomerSimulation();
    const id = uuidParam(req.params.id);
    requireNotSentConfirmation(req.body);
    return withTenant(pool, p.orgId, async (c) => {
      const current = await lockAndReloadAccess(c, p, ['dsp.launch', 'lst.view']);
      const row = await loadCampaign(c, p.orgId, id, true);
      if (!row) throw new HttpError(404, 'not_found', 'Campanha não encontrada');
      const result = await simulateCampaign(c, current, row);
      return ({ ...campaignDetail(result.row), notSent: true, message: NOT_SENT_MESSAGE });
    });
  });

  // Lançamento local a partir de uma lista (atalho: cria rascunho e simula na mesma transação; falha desfaz tudo).
  // Idempotente por clientRequestId: repetição com o mesmo payload devolve a campanha já simulada (200) sem escrita;
  // a mesma chave com outro payload responde 409. Repetições simultâneas são serializadas pelo advisory lock da chave.
  app.post<{ Body: unknown }>('/api/dsp/launch', async (req, reply) => {
    const p = await requireAuth(req);
    need(p, 'dsp.launch');
    need(p, 'lst.view');
    rejectCustomerSimulation();
    if (typeof req.body !== 'object' || req.body === null || Array.isArray(req.body)) invalid('body');
    const b = req.body as Record<string, unknown>;
    if (typeof b.listId !== 'string' || !UUID.test(b.listId)) invalid('listId');
    const listId = b.listId.toLowerCase();
    const channel = channelValue(b.channel, 'channel', false) as string;
    requireNotSentConfirmation(b);
    const nameOverride = b.name === undefined || b.name === null ? null : requiredText(b.name, 'name', 2, 120);
    const clientRequestId = parseClientRequestId(b.clientRequestId);
    const payloadHash = launchPayloadHash({ listId, channel, name: nameOverride });
    const lockKey = `dsp-launch:${p.orgId}:${p.userId}:${clientRequestId}`;

    return withTenant(pool, p.orgId, async (c) => {
      const current = await lockAndReloadAccess(c, p, ['dsp.launch', 'lst.view']);
      await c.query('SELECT pg_advisory_xact_lock(hashtext($1))', [lockKey]);
      const prior = (await c.query<{ campaign_id: string; payload_hash: string }>(
        `SELECT campaign_id, payload_hash FROM public.dsp_launch_requests
          WHERE organization_id = $1 AND actor_user_id = $2 AND client_request_id = $3`,
        [p.orgId, p.userId, clientRequestId],
      )).rows[0];
      if (prior) {
        if (prior.payload_hash !== payloadHash) {
          throw new HttpError(409, 'idempotency_conflict', 'Chave de requisição já usada com outro conteúdo');
        }
        const existing = await loadCampaign(c, p.orgId, prior.campaign_id);
        if (!existing || hideSimulatedCampaign(existing)) throw new HttpError(404, 'not_found', 'Campanha não encontrada');
        reply.code(200);
        return ({ ...campaignDetail(existing), notSent: true, message: NOT_SENT_MESSAGE });
      }

      const list = await loadList(c, p.orgId, listId, true);
      if (!list) throw new HttpError(404, 'not_found', 'Lista não encontrada');
      if (list.status !== 'published') throw new HttpError(409, 'list_not_published', 'Somente lista publicada pode ser lançada');
      if (list.channel !== channel) throw new HttpError(409, 'channel_mismatch', 'Canal diferente do canal da lista');
      const draft = await insertDraft(c, current, { listId: list.id, channel, name: nameOverride ?? list.name, sourceCampaignId: null, scheduleType: 'pontual', recurrenceFrequency: null });
      const result = await simulateCampaign(c, current, draft);
      await c.query(
        `INSERT INTO public.dsp_launch_requests (organization_id, actor_user_id, client_request_id, payload_hash, campaign_id)
         VALUES ($1, $2, $3, $4, $5)`,
        [p.orgId, p.userId, clientRequestId, payloadHash, result.row.id],
      );
      reply.code(201);
      return ({ ...campaignDetail(result.row), notSent: true, message: NOT_SENT_MESSAGE });
    });
  });

  // Campanhas: métricas. Somente snapshot e evento simulated; o restante é nulo.
  app.get<{ Params: { id: string } }>('/api/dsp/campaigns/:id/metrics', async (req) => {
    const p = await requireAuth(req);
    need(p, 'dsp.report');
    rejectCustomerMetrics();
    const id = uuidParam(req.params.id);
    return withTenant(pool, p.orgId, async (c) => {
      const row = await loadCampaign(c, p.orgId, id);
      if (!row || hideSimulatedCampaign(row)) throw new HttpError(404, 'not_found', 'Campanha não encontrada');
      const ev = (await c.query<{ n: number }>(
        `SELECT count(*)::int AS n FROM public.dsp_campaign_events WHERE organization_id = $1 AND campaign_id = $2 AND event_type = 'simulated'`,
        [p.orgId, id],
      )).rows[0];
      const cand = (await c.query<{ n: number }>(
        `SELECT count(*)::int AS n FROM public.dsp_campaign_candidates WHERE organization_id = $1 AND campaign_id = $2 AND state = 'simulated_not_sent'`,
        [p.orgId, id],
      )).rows[0];
      return {
        campaignId: id,
        channel: row.channel,
        notSent: true,
        simulatedRuns: ev.n,
        audienceSize: Number(row.audience_size),
        candidateStates: { simulated_not_sent: cand.n },
        delivered: null,
        read: null,
        clicks: null,
        responses: null,
        conversions: null,
        failures: null,
        costCents: null,
        unavailableReason: 'sem evento de provedor persistido',
      };
    });
  });

  // Campanhas: candidatos locais paginados (dsp.recipients.view + contact.read). Sem e-mail, sem telefone completo, sem IDs.
  app.get<{ Params: { id: string }; Querystring: Record<string, unknown> }>('/api/dsp/campaigns/:id/recipients', async (req) => {
    const p = await requireAuth(req);
    need(p, 'dsp.recipients.view');
    need(p, 'contact.read');
    const id = uuidParam(req.params.id);
    const state = optionalQuery(req.query, 'state', ['simulated_not_sent']);
    const { limit, offset } = parsePaging(req.query);
    return withTenant(pool, p.orgId, async (c) => {
      const current = await lockAndReloadAccess(c, p, ['dsp.recipients.view', 'contact.read']);
      const row = await loadCampaign(c, p.orgId, id);
      if (!row || hideSimulatedCampaign(row)) throw new HttpError(404, 'not_found', 'Campanha não encontrada');
      // $4/$5 are LIMIT/OFFSET; keep visibility parameters after them.
      const countVisible = contactVisibilitySql('ct',current.contactView,4,5);
      const visible = contactVisibilitySql('ct',current.contactView,6,7);
      const count = (await c.query<{ n: number }>(
        `SELECT count(*)::int AS n FROM public.dsp_campaign_candidates cand
          JOIN public.contacts ct ON ct.id=cand.contact_id AND ct.organization_id=cand.organization_id
          WHERE cand.organization_id = $1 AND cand.campaign_id = $2 AND ($3::text IS NULL OR cand.state = $3::text) AND ${countVisible}`,
        [current.orgId, id, state,current.orgId,current.userId],
      )).rows[0].n;
      const rows = (await c.query<any>(
        `SELECT ct.full_name, ct.phone_digits, ct.category, cand.channel, cand.state
           FROM public.dsp_campaign_candidates cand
           JOIN public.contacts ct ON ct.id = cand.contact_id AND ct.organization_id = cand.organization_id
          WHERE cand.organization_id = $1 AND cand.campaign_id = $2 AND ($3::text IS NULL OR cand.state = $3::text) AND ${visible}
          ORDER BY ct.full_name, cand.id
          LIMIT $4 OFFSET $5`,
        [current.orgId, id, state, limit, offset,current.orgId,current.userId],
      )).rows;
      return {
        items: rows.map((r) => ({
          name: r.full_name,
          phoneMasked: maskPhone(r.phone_digits),
          category: r.category,
          channel: r.channel,
          state: r.state,
        })),
        count,
        limit,
        offset,
        notSent: true,
      };
    });
  });

  registerCampaignTransition(app, pool, requireAuth, need, 'pause', 'dsp.pause', hideSimulatedCampaign);
  registerCampaignTransition(app, pool, requireAuth, need, 'resume', 'dsp.pause', hideSimulatedCampaign);
  registerCampaignTransition(app, pool, requireAuth, need, 'end', 'dsp.end', hideSimulatedCampaign);
}

const TRANSITIONS: Record<string, { from: string[]; to: string; idempotentFrom: string; action: string }> = {
  pause: { from: ['scheduled'], to: 'paused', idempotentFrom: 'paused', action: 'dsp_campaign_paused' },
  resume: { from: ['paused'], to: 'scheduled', idempotentFrom: 'scheduled', action: 'dsp_campaign_resumed' },
  end: { from: ['scheduled', 'paused'], to: 'ended', idempotentFrom: 'ended', action: 'dsp_campaign_ended' },
};

function registerCampaignTransition(
  app: FastifyInstance,
  pool: pg.Pool,
  requireAuth: Deps['requireAuth'],
  need: Deps['need'],
  op: keyof typeof TRANSITIONS,
  perm: Permission,
  hideSimulatedCampaign: (row: any | null) => boolean,
): void {
  const t = TRANSITIONS[op];
  app.post<{ Params: { id: string } }>(`/api/dsp/campaigns/:id/${op}`, async (req) => {
    const p = await requireAuth(req);
    need(p, perm);
    const id = uuidParam(req.params.id);
    return withTenant(pool, p.orgId, async (c) => {
      const row = await loadCampaign(c, p.orgId, id, true);
      if (!row || hideSimulatedCampaign(row)) throw new HttpError(404, 'not_found', 'Campanha não encontrada');
      if (row.status === t.idempotentFrom) return campaignDetail(row);
      if (!t.from.includes(row.status)) throw new HttpError(409, 'campaign_state_invalid', 'Transição não permitida para o estado atual da campanha');
      const updated = (await c.query<any>(
        `UPDATE public.dsp_campaigns
            SET status = $3, revision = revision + 1, updated_at = now(),
                ended_at = CASE WHEN $3 = 'ended' THEN now() ELSE ended_at END
          WHERE organization_id = $1 AND id = $2
        RETURNING ${CAMPAIGN_COLUMNS_RETURN}`,
        [p.orgId, id, t.to],
      )).rows[0];
      await audit(c, { orgId: p.orgId, actorId: p.userId, action: t.action, objectType: 'dsp_campaign', objectId: id, detail: { status: t.to, version: row.revision + 1 } });
      return campaignDetail(updated);
    });
  });
}

const AGENDA_MESSAGE = 'Agendamento é metadado local: não dispara automaticamente. A execução local só ocorre pelo botão "Simular disparo — não enviado".';

function requireNotSentConfirmation(raw: unknown): void {
  const b = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  if (b.confirmNotSent !== true) invalid('confirmNotSent');
}

const SCHEDULE_TYPES = ['pontual', 'recorrente', 'permanente'] as const;
const RECURRENCE_FREQUENCIES = ['semanal', 'quinzenal', 'mensal'] as const;

interface ScheduleInput { scheduleType?: string; recurrenceFrequency?: string | null }

function parseCampaignBody(raw: unknown, create: boolean): { listId?: string; channel?: string; name?: string } & ScheduleInput {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) invalid('body');
  const b = raw as Record<string, unknown>;
  const out: { listId?: string; channel?: string; name?: string } & ScheduleInput = {};
  if (create || b.listId !== undefined) {
    if (typeof b.listId !== 'string' || !UUID.test(b.listId)) invalid('listId');
    out.listId = b.listId;
  }
  if (create || b.channel !== undefined) out.channel = channelValue(b.channel, 'channel', false) as string;
  if (b.name !== undefined && b.name !== null) out.name = requiredText(b.name, 'name', 2, 120);
  if (b.scheduleType !== undefined) {
    if (typeof b.scheduleType !== 'string' || !(SCHEDULE_TYPES as readonly string[]).includes(b.scheduleType)) invalid('scheduleType');
    out.scheduleType = b.scheduleType;
  }
  if (b.recurrenceFrequency === null) {
    out.recurrenceFrequency = null;
  } else if (b.recurrenceFrequency !== undefined) {
    if (typeof b.recurrenceFrequency !== 'string' || !(RECURRENCE_FREQUENCIES as readonly string[]).includes(b.recurrenceFrequency)) invalid('recurrenceFrequency');
    out.recurrenceFrequency = b.recurrenceFrequency;
  }
  return out;
}

/**
 * DSP-07 (metadados locais): tipo pontual, recorrente (semanal, quinzenal ou mensal) ou permanente.
 * Recorrente exige frequência; os demais tipos não têm frequência. Permanente só existe para cobrança por
 * integração, origem ausente no ambiente local: recusado com 409, sem efeito.
 * É apenas metadado do rascunho: não agenda, não cria worker, cron ou execução.
 */
function resolveSchedule(input: ScheduleInput, current: { schedule_type: string; recurrence_frequency: string | null } | null): { scheduleType: string; recurrenceFrequency: string | null } {
  const scheduleType = input.scheduleType ?? current?.schedule_type ?? 'pontual';
  if (scheduleType === 'permanente') throw new HttpError(409, 'schedule_type_unavailable', 'Tipo permanente só existe para cobrança por integração, indisponível neste ambiente');
  if (scheduleType === 'recorrente') {
    const frequency = input.recurrenceFrequency !== undefined ? input.recurrenceFrequency : (current?.recurrence_frequency ?? null);
    if (!frequency) invalid('recurrenceFrequency');
    return { scheduleType, recurrenceFrequency: frequency };
  }
  if (input.recurrenceFrequency) invalid('recurrenceFrequency');
  return { scheduleType, recurrenceFrequency: null };
}

/** Data de agendamento: ISO 8601 com fuso explícito (Z ou ±hh:mm), futura. Retorna UTC ISO. */
function parseScheduledAt(v: unknown): string {
  const ISO_TZ = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/;
  if (typeof v !== 'string' || !ISO_TZ.test(v)) invalid('scheduledAt');
  const ms = Date.parse(v);
  if (Number.isNaN(ms)) invalid('scheduledAt');
  if (ms <= Date.now()) invalid('scheduledAt');
  return new Date(ms).toISOString();
}

interface DraftInput {
  listId: string; channel: string; name: string | null; sourceCampaignId: string | null;
  scheduleType: string; recurrenceFrequency: string | null;
}

async function insertDraft(c: Client, p: Principal, input: DraftInput): Promise<any> {
  const name = input.name ?? 'Campanha';
  return (await c.query<any>(
    `INSERT INTO public.dsp_campaigns (organization_id, list_id, name, channel, status, audience_size, created_by_user_id, source_campaign_id, schedule_type, recurrence_frequency)
     VALUES ($1, $2, $3, $4, 'draft', 0, $5, $6, $7, $8)
     RETURNING ${CAMPAIGN_COLUMNS_RETURN}`,
    [p.orgId, input.listId, name, input.channel, p.userId, input.sourceCampaignId, input.scheduleType, input.recurrenceFrequency],
  )).rows[0];
}

/**
 * Simulação local: candidatos Ativo com último evento granted, fora da janela local de 7 dias no mesmo canal.
 * Nenhuma chamada externa. Idempotente: campanha já simulada é devolvida sem novos registros.
 */
async function simulateCampaign(c: Client, p: Principal, row: any): Promise<{ row: any; created: boolean }> {
  if (row.status === 'simulated') return { row, created: false };
  if (row.status !== 'draft' && row.status !== 'scheduled') {
    throw new HttpError(409, 'campaign_state_invalid', 'Somente rascunho ou campanha agendada pode ser simulada');
  }
  const reason = channelBlockReason(row.channel);
  if (reason === 'email_em_massa_fase_2') throw new HttpError(409, 'channel_not_available', 'E-mail em massa fica para a fase 2');
  if (reason) throw new HttpError(409, 'channel_blocked', 'Canal indisponível para simulação local', { reason });
  if (!row.list_id) throw new HttpError(409, 'campaign_without_list', 'Campanha sem lista vinculada');
  const list = await loadList(c, p.orgId, row.list_id, true);
  if (!list) throw new HttpError(404, 'not_found', 'Lista não encontrada');
  if (list.status !== 'published') throw new HttpError(409, 'list_not_published', 'Somente lista publicada pode ser simulada');
  if (list.expired) throw new HttpError(409, 'list_expired', 'Oferta vencida não pode ser simulada');
  if (list.channel !== row.channel) throw new HttpError(409, 'channel_mismatch', 'Canal diferente do canal da lista');

  // Serializa simulações da organização para que a janela de 7 dias seja aplicada sem corrida.
  await c.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`dsp-sim:${p.orgId}`]);
  const filter = audienceOf(list);
  const counts = await candidateCounts(c, p, row.channel, filter, list.id);
  if (counts.candidates === 0) {
    throw new HttpError(409, 'audience_empty', 'Nenhum candidato local após exclusões', { excluded: counts.excluded, matched: counts.matched });
  }
  await snapshotCandidates(c, p, row.id, row.channel, filter, list.id);
  const snap = (await c.query<{ id: string }>(
    'SELECT id FROM public.lst_list_snapshots WHERE organization_id = $1 AND list_id = $2 ORDER BY published_at DESC LIMIT 1',
    [p.orgId, list.id],
  )).rows[0];
  const updated = (await c.query<any>(
    `UPDATE public.dsp_campaigns
        SET status = 'simulated', simulated_at = now(), audience_size = $3, snapshot_id = $4,
            revision = revision + 1, updated_at = now()
      WHERE organization_id = $1 AND id = $2
    RETURNING ${CAMPAIGN_COLUMNS_RETURN}`,
    [p.orgId, row.id, counts.candidates, snap?.id ?? null],
  )).rows[0];
  await c.query(
    `INSERT INTO public.dsp_campaign_events (organization_id, campaign_id, event_type, actor_user_id) VALUES ($1, $2, 'simulated', $3)`,
    [p.orgId, row.id, p.userId],
  );
  await audit(c, { orgId: p.orgId, actorId: p.userId, action: 'dsp_campaign_simulated', objectType: 'dsp_campaign', objectId: row.id, detail: { channel: row.channel, count: counts.candidates, status: 'simulated', version: updated.revision } });
  return { row: updated, created: true };
}

const CAMPAIGN_COLUMNS = `d.id, d.name, d.channel, d.kind, d.source, d.status, d.audience_size, d.list_id, d.source_campaign_id,
  d.schedule_type, d.recurrence_frequency, d.revision, d.scheduled_at, d.created_at, d.simulated_at, d.ended_at`;
const CAMPAIGN_COLUMNS_RETURN = `id, name, channel, kind, source, status, audience_size, list_id, source_campaign_id,
  schedule_type, recurrence_frequency, revision, scheduled_at, created_at, simulated_at, ended_at`;

async function loadCampaign(c: Client, orgId: string, id: string, forUpdate = false): Promise<any | null> {
  return (await c.query<any>(
    `SELECT ${CAMPAIGN_COLUMNS_RETURN} FROM public.dsp_campaigns WHERE organization_id = $1 AND id = $2${forUpdate ? ' FOR UPDATE' : ''}`,
    [orgId, id],
  )).rows[0] ?? null;
}

function campaignDetail(r: any): Record<string, unknown> {
  return { ...mapCampaign(r), notSent: true, automaticDispatch: false };
}

function mapCampaign(r: any): Record<string, unknown> {
  return {
    id: r.id,
    name: r.name,
    channel: r.channel,
    kind: r.kind === 'promotion' ? 'Promoção' : r.kind,
    source: r.source === 'lista_inteligente' ? 'Lista inteligente' : r.source,
    status: r.status,
    audienceSize: Number(r.audience_size),
    listId: r.list_id,
    sourceCampaignId: r.source_campaign_id,
    scheduleType: r.schedule_type,
    recurrenceFrequency: r.recurrence_frequency ?? null,
    scheduledAt: r.scheduled_at,
    revision: Number(r.revision),
    createdAt: r.created_at,
    simulatedAt: r.simulated_at,
    endedAt: r.ended_at,
  };
}
