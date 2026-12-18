/**
 * Flows e tarefas · núcleo backend local (FLW-01 a FLW-08, 11, 13 a 19, 21, 23, 26 e 27).
 * Decisões: docs/architecture/DECISIONS-DELEGATED-2026-12-08.md (aditivo "Flows e tarefas · 2026-12-09").
 * Contrato: docs/contracts/LOCAL-FLOWS.md.
 *
 * Ordem em toda rota: requireAuth (401) → permissão (403) → validação de corpo e parâmetros (400)
 * → tenant e visibilidade (404, sem distinguir inexistente de fora do escopo) → regra de negócio (409).
 * Logs, auditoria e linha do tempo nunca recebem título, observação, nota, valor ou nome de contato.
 */
import { createHash } from 'node:crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type pg from 'pg';
import { audit } from './audit.js';
import { HttpError, withTenant } from './db.js';
import { PERMISSION_CATALOG, type Permission } from './permissions.js';
import type { AppConfig } from './config.js';
import type { Principal } from './app.js';
import { contactVisibilitySql, loadUserAccess, lockUserAccessForWrite } from './access-scope.js';

interface Deps {
  pool: pg.Pool;
  requireAuth: (req: FastifyRequest) => Promise<Principal>;
  need: (p: Principal, perm: Permission) => void;
  /** Visibilidade de conversas do app (fonte única, usada também pela FLW-12). */
  visibility: (p: Principal, alias: string, start: number, opts?: { closedByActor?: boolean }) => { sql: string; params: unknown[] };
}

type Client = pg.PoolClient;
type Kind = 'opportunity' | 'process';
type Role = 'open' | 'won' | 'lost' | 'finished' | 'cancelled';
type Status = 'open' | 'won' | 'lost' | 'finished' | 'finished_pending' | 'cancelled';
type Scope = 'mine' | 'group' | 'global';
type AutomationReason = 'no_contact' | 'target_inactive' | 'no_open_stage';
type Row = Record<string, any>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const KINDS = ['opportunity', 'process'] as const;
const ROLES: readonly Role[] = ['open', 'won', 'lost', 'finished', 'cancelled'];
const STATUSES: readonly Status[] = ['open', 'won', 'lost', 'finished', 'finished_pending', 'cancelled'];
const ROLES_BY_KIND: Record<Kind, readonly Role[]> = {
  opportunity: ['open', 'won', 'lost', 'cancelled'],
  process: ['open', 'finished', 'lost', 'cancelled'],
};
// Estados obrigatórios (aditivo 2026-12-09; FLW-19). Processo: Finalizado, Perdido e Cancelado.
const REQUIRED_ROLES: Record<Kind, readonly Role[]> = {
  opportunity: ['won', 'lost', 'cancelled'],
  process: ['finished', 'lost', 'cancelled'],
};
const ACTIVITY_TYPES = [
  'WhatsApp', 'Telegram', 'Direct', 'Facebook', 'Ligação', 'E-mail', 'Conference call',
  'Video conference', 'Reunião presencial', 'Evento', 'Envio de proposta',
] as const;
const BUCKETS = ['all', 'overdue', 'today', 'week', 'next_week', 'month', 'later'] as const;
const TASK_STATUSES = ['open', 'done', 'all'] as const;
const LIMIT_DEFAULT = 50;
const LIMIT_MAX = 100;
const MAX_ASSIGNEES = 50;
const MAX_TAGS = 20;

// ---------- Validação ----------

function invalid(field: string): never {
  throw new HttpError(400, 'validation_error', `Campo inválido: ${field}`);
}
function notFound(): never {
  throw new HttpError(404, 'not_found', 'Recurso não encontrado');
}
function conflict(code: string, message: string): never {
  throw new HttpError(409, code, message);
}
function forbidden(): never {
  throw new HttpError(403, 'forbidden', 'Permissão insuficiente');
}

/** Corpo: objeto JSON com somente as chaves permitidas. Chave desconhecida é 400. */
function bodyOf(raw: unknown, allowed: readonly string[]): Record<string, unknown> {
  if (raw === undefined || raw === null) return {};
  if (typeof raw !== 'object' || Array.isArray(raw)) invalid('corpo');
  const b = raw as Record<string, unknown>;
  for (const k of Object.keys(b)) if (!allowed.includes(k)) invalid(k);
  return b;
}

/** Identificador de caminho inválido é 404 (mesma resposta de inexistente). */
function uuidParam(v: unknown): string {
  if (typeof v !== 'string' || !UUID.test(v)) notFound();
  return v.toLowerCase();
}

function uuidValue(v: unknown, field: string): string {
  if (typeof v !== 'string' || !UUID.test(v)) invalid(field);
  return v.toLowerCase();
}

/** Texto opcional: vazio vira null; tamanho medido após trim, em caracteres. */
function optText(v: unknown, field: string, min: number, max: number): string | null {
  if (v === undefined || v === null) return null;
  if (typeof v !== 'string') invalid(field);
  const t = v.trim();
  if (t.length === 0) return null;
  const len = [...t].length;
  if (len < min || len > max) invalid(field);
  return t;
}

function reqText(v: unknown, field: string, min: number, max: number): string {
  const t = optText(v, field, min, max);
  if (t === null) invalid(field);
  return t;
}

function intValue(v: unknown, field: string, min: number, max: number): number {
  if (typeof v !== 'number' || !Number.isInteger(v) || v < min || v > max) invalid(field);
  return v;
}

function dateValue(v: unknown, field: string): string | null {
  if (v === undefined || v === null) return null;
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) invalid(field);
  const d = new Date(`${v}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v) invalid(field);
  return v;
}

/** Data e hora obrigatoriamente com fuso (Z ou ±hh:mm). Armazenada em UTC. */
function dateTimeValue(v: unknown, field: string): Date {
  if (typeof v !== 'string' || !/(Z|[+-]\d{2}:\d{2})$/.test(v)) invalid(field);
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) invalid(field);
  return d;
}

function idList(v: unknown, field: string, max: number): string[] {
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v) || v.length > max) invalid(field);
  const ids = (v as unknown[]).map((x) => uuidValue(x, field));
  if (new Set(ids).size !== ids.length) invalid(field);
  return ids;
}

function single(qs: Record<string, unknown>, key: string): string | undefined {
  const v = qs[key];
  if (v === undefined) return undefined;
  if (typeof v !== 'string') invalid(key);
  return v;
}

function enumValue<T extends string>(raw: string | undefined, allowed: readonly T[], field: string): T | undefined {
  if (raw === undefined || raw === '') return undefined;
  if (!(allowed as readonly string[]).includes(raw)) invalid(field);
  return raw as T;
}

function limitValue(raw: string | undefined): number {
  if (raw === undefined) return LIMIT_DEFAULT;
  if (!/^\d{1,3}$/.test(raw)) invalid('limit');
  const n = Number(raw);
  if (n < 1 || n > LIMIT_MAX) invalid('limit');
  return n;
}

// ---------- Escopo e visibilidade ----------

/** Parâmetros posicionais: cada valor recebe um placeholder único. */
class Params {
  readonly values: unknown[] = [];
  add(v: unknown): string {
    this.values.push(v);
    return `$${this.values.length}`;
  }
}

function has(p: Principal, perm: Permission): boolean {
  return PERMISSION_CATALOG[perm].grantable !== false && p.permissions.has(perm);
}

/** Maior visão que o perfil permite. Visão Global exige flow.view_global; Do grupo exige flow.view_group. */
function widestScope(p: Principal): Scope {
  if (has(p, 'flow.view_global')) return 'global';
  if (has(p, 'flow.view_group')) return 'group';
  return 'mine';
}

/** Escopo pedido na consulta: o padrão é Minhas; pedir mais exige a permissão correspondente (403). */
function requestedScope(p: Principal, raw: string | undefined): Scope {
  const s = enumValue(raw, ['mine', 'group', 'global'] as const, 'scope') ?? 'mine';
  if (s === 'global' && !has(p, 'flow.view_global')) forbidden();
  if (s === 'group' && !has(p, 'flow.view_group') && !has(p, 'flow.view_global')) forbidden();
  return s;
}

/**
 * Filtro de visibilidade de flows (fonte única).
 * mine: responsável ou atribuído diretamente ao ator.
 * group: mine, ou atribuído a grupo ativo do qual o ator participa, ou responsável que compartilha grupo ativo com o ator.
 * global: sem filtro além do tenant (flow.view_global).
 */
function visibleSql(scope: Scope, a: string, actorId: string, P: Params): string {
  // Global não usa o ator: o parâmetro não é adicionado (um parâmetro sem placeholder quebra a consulta).
  if (scope === 'global') return 'TRUE';
  const u = `${P.add(actorId)}::uuid`;
  const mine = `(${a}.responsible_user_id = ${u} OR EXISTS (
      SELECT 1 FROM public.flow_assignments fa
      WHERE fa.organization_id = ${a}.organization_id AND fa.flow_id = ${a}.id AND fa.user_id = ${u}))`;
  if (scope === 'mine') return mine;
  // C-14: só grupo ativo marcado como Equipe amplia a visão 'group' (não-Equipe e Equipe inativa não contam).
  const group = `(EXISTS (
      SELECT 1 FROM public.flow_assignments fa
      JOIN public.group_members gm ON gm.group_id = fa.group_id AND gm.organization_id = fa.organization_id AND gm.user_id = ${u}
      JOIN public.access_groups g ON g.id = fa.group_id AND g.organization_id = fa.organization_id AND g.active AND g.is_equipe
      WHERE fa.organization_id = ${a}.organization_id AND fa.flow_id = ${a}.id)
    OR EXISTS (
      SELECT 1 FROM public.group_members m1
      JOIN public.group_members m2 ON m2.group_id = m1.group_id AND m2.organization_id = m1.organization_id AND m2.user_id = ${u}
      JOIN public.access_groups g ON g.id = m1.group_id AND g.organization_id = m1.organization_id AND g.active AND g.is_equipe
      WHERE m1.organization_id = ${a}.organization_id AND m1.user_id = ${a}.responsible_user_id))`;
  return `(${mine} OR ${group})`;
}

/** Tarefa visível ao ator: criada por ele ou atribuída a ele; tarefa de flow exige o flow visível na maior visão do perfil. */
function taskVisibleSql(p: Principal, a: string, P: Params): string {
  const u = `${P.add(p.userId)}::uuid`;
  const flowVis = visibleSql(widestScope(p), 'vf', p.userId, P);
  return `((${a}.created_by_user_id = ${u} OR ${a}.assignee_user_id = ${u})
    AND (${a}.flow_id IS NULL OR EXISTS (
      SELECT 1 FROM public.flows vf WHERE vf.id = ${a}.flow_id AND vf.organization_id = ${a}.organization_id AND ${flowVis})))`;
}

/** Trava o flow visível (FOR UPDATE). Não visível ou inexistente: 404. */
async function lockFlow(c: Client, p: Principal, id: string): Promise<Row> {
  const P = new Params();
  const orgRef = P.add(p.orgId);
  const idRef = P.add(id);
  const vis = visibleSql(widestScope(p), 'f', p.userId, P);
  // expected_close_on é lido como texto YYYY-MM-DD para não passar por Date (fuso do processo).
  const row = (await c.query(
    `SELECT f.*, to_char(f.expected_close_on, 'YYYY-MM-DD') AS expected_close_on_text
     FROM public.flows f WHERE f.organization_id = ${orgRef} AND f.id = ${idRef}::uuid AND ${vis} FOR UPDATE OF f`,
    P.values,
  )).rows[0];
  if (!row) notFound();
  return row;
}

/** D-02 task access: a currently assigned recipient may update only that checklist item. */
async function lockAssignedChecklistFlow(c: Client, p: Principal, id: string, itemId: string): Promise<Row> {
  const row = (await c.query(
    `SELECT f.* FROM public.flows f
     JOIN public.flow_checklist_assignments ca ON ca.flow_id = f.id AND ca.organization_id = f.organization_id
     WHERE f.organization_id = $1 AND f.id = $2 AND ca.item_id = $3 AND ca.user_id = $4
       AND ca.stage_id = f.stage_id AND f.status = 'open'
     FOR UPDATE OF f`, [p.orgId, id, itemId, p.userId])).rows[0];
  if (!row) notFound();
  return row;
}

// ---------- Transações e erros de banco ----------

function mapDbError(err: unknown): never {
  const code = (err as { code?: string }).code;
  if (code === '23505') throw new HttpError(409, 'duplicate', 'Registro duplicado para este modelo');
  if (code === '42501') throw new HttpError(409, 'flow_closed', 'Flow encerrado não pode ser alterado');
  if (code === '23514') throw new HttpError(409, 'invalid_state', 'Estado inválido para esta operação');
  throw err;
}

async function tx<T>(pool: pg.Pool, orgId: string, fn: (c: Client) => Promise<T>): Promise<T> {
  try {
    return await withTenant(pool, orgId, fn);
  } catch (err) {
    return mapDbError(err);
  }
}

async function audited(c: Client, p: Principal, action: string, objectType: string, objectId: string, detail: Record<string, string | number | boolean> = {}): Promise<void> {
  await audit(c, { orgId: p.orgId, actorId: p.userId, action, objectType, objectId, detail });
}

// ---------- Linha do tempo ----------

interface TimelineEvent {
  type: string;
  flow: string;
  from?: string | null;
  to?: string | null;
  item?: string | null;
  reason?: string | null;
  status?: string | null;
  fields?: string[] | null;
  task?: string | null;
  /** FLW-18: regra que originou o evento (origem "automação"). Somente identificador interno. */
  rule?: string | null;
  outcome?: 'created' | 'skipped' | null;
  automationReason?: AutomationReason | null;
  /** FLW-12: conversa criada a partir do flow (somente tipo conversation_started). Identificador, nunca conteúdo. */
  conversation?: string | null;
  /** CONV-32: automação disparada por tag de conversão explícita. */
  conversionTagRule?: string | null;
}

async function timeline(c: Client, p: Principal, e: TimelineEvent): Promise<void> {
  await c.query(
    `INSERT INTO public.flow_timeline_events
       (organization_id, flow_id, actor_user_id, event_type, origin, from_stage_id, to_stage_id, checklist_item_id,
        close_reason_id, task_id, status, changed_fields, automation_rule_id, automation_outcome, automation_reason, conversation_id,
        close_reason_flow_rule_id, conversion_tag_flow_rule_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18)`,
    [p.orgId, e.flow, p.userId, e.type, e.rule || e.conversionTagRule ? 'automation' : 'manual', e.from ?? null, e.to ?? null, e.item ?? null,
      e.reason ?? null, e.task ?? null, e.status ?? null, e.fields && e.fields.length ? e.fields : null,
      e.rule ?? null, e.outcome ?? null, e.automationReason ?? null, e.conversation ?? null, null, e.conversionTagRule ?? null],
  );
}

// ---------- Apresentação ----------

function cardSelect(p: Principal, detail: boolean, P: Params): { sql: string; } {
  const cols = [
    'f.id', 'f.kind', 'f.title', 'f.status', 'f.version', 'f.stage_id', 'f.definition_id', 'f.responsible_user_id',
    `to_char(f.expected_close_on, 'YYYY-MM-DD') AS expected_close_on`,
    'f.close_reason_id', 'f.created_at', 'f.updated_at', 'f.closed_at', 'f.contact_id', 'f.company_id',
    'd.name AS definition_name', 's.name AS stage_name', 's.percent AS stage_percent', 's.position AS stage_position',
    's.role AS stage_role', 'u.full_name AS responsible_name',
    `(f.status = 'open' AND f.expected_close_on < (now() AT TIME ZONE 'UTC')::date) AS late`,
    `(SELECT count(*)::int FROM public.flow_stage_checklist_items i
        LEFT JOIN public.flow_checklist_states cs ON cs.item_id = i.id AND cs.flow_id = f.id AND cs.organization_id = f.organization_id
       WHERE i.organization_id = f.organization_id AND i.stage_id = f.stage_id AND i.active AND NOT COALESCE(cs.done, false)) AS pending_items`,
  ];
  const joins = [
    'JOIN public.flow_definitions d ON d.id = f.definition_id AND d.organization_id = f.organization_id',
    'JOIN public.flow_stages s ON s.id = f.stage_id AND s.organization_id = f.organization_id',
    'JOIN public.users u ON u.id = f.responsible_user_id AND u.organization_id = f.organization_id',
  ];
  // Nome de contato e de empresa só são lidos com contact.read; sem a permissão a coluna nem é consultada.
  if (has(p, 'contact.read')) {
    const orgRef=P.add(p.orgId),userRef=P.add(p.userId);
    const orgParam=Number(orgRef.slice(1)),userParam=Number(userRef.slice(1));
    cols.push('ct.full_name AS contact_name', 'co.name AS company_name');
    joins.push(`LEFT JOIN public.contacts ct ON ct.id = f.contact_id AND ct.organization_id = f.organization_id AND ${contactVisibilitySql('ct',p.contactView,orgParam,userParam)}`);
    joins.push(`LEFT JOIN public.companies co ON co.id = f.company_id AND co.organization_id = f.organization_id AND ${contactVisibilitySql('co',p.contactView,orgParam,userParam)}`);
  }
  // Valor só é lido com flow.value.view.
  if (has(p, 'flow.value.view')) cols.push('f.value_cents');
  if (detail) cols.push('f.observations');
  return { sql: `SELECT ${cols.join(', ')} FROM public.flows f ${joins.join(' ')}` };
}

function presentCard(r: Row, p: Principal, detail: boolean, tags: Row[]): Record<string, unknown> {
  const out: Record<string, unknown> = {
    id: r.id,
    kind: r.kind,
    title: r.title,
    status: r.status,
    version: r.version,
    definition: { id: r.definition_id, name: r.definition_name },
    stage: { id: r.stage_id, name: r.stage_name, percent: r.stage_percent, position: r.stage_position, role: r.stage_role },
    responsible: { userId: r.responsible_user_id, name: r.responsible_name },
    expectedCloseOn: r.expected_close_on ?? null,
    late: r.late === true,
    pendingChecklistItems: r.pending_items,
    tags: tags.map((t) => ({ id: t.id, name: t.name, color: t.color })),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    closedAt: r.closed_at ?? null,
  };
  if (r.contact_id && r.contact_name && has(p, 'contact.read')) out.contact = { id: r.contact_id, fullName: r.contact_name };
  if (r.company_id && r.company_name && has(p, 'contact.read')) out.company = { id: r.company_id, name: r.company_name };
  if (has(p, 'flow.value.view')) out.valueCents = r.value_cents === null || r.value_cents === undefined ? null : Number(r.value_cents);
  if (detail) {
    out.observations = r.observations ?? null;
    out.closeReasonId = r.close_reason_id ?? null;
  }
  return out;
}

async function loadTags(c: Client, orgId: string, flowIds: string[]): Promise<Map<string, Row[]>> {
  const map = new Map<string, Row[]>();
  if (flowIds.length === 0) return map;
  const rows = (await c.query(
    `SELECT ft.flow_id, t.id, t.name, t.color FROM public.flow_tags ft
     JOIN public.tags t ON t.id = ft.tag_id AND t.organization_id = ft.organization_id
     WHERE ft.organization_id = $1 AND ft.flow_id = ANY($2::uuid[]) ORDER BY lower(t.name), t.id`,
    [orgId, flowIds],
  )).rows;
  for (const r of rows) {
    const list = map.get(r.flow_id) ?? [];
    list.push(r);
    map.set(r.flow_id, list);
  }
  return map;
}

async function flowDetail(c: Client, p: Principal, id: string): Promise<Record<string, unknown>> {
  const P = new Params();
  const idRef = P.add(id);
  const orgRef = P.add(p.orgId);
  const vis = visibleSql(widestScope(p), 'f', p.userId, P);
  const { sql } = cardSelect(p, true, P);
  const r = (await c.query(`${sql} WHERE f.organization_id = ${orgRef} AND f.id = ${idRef}::uuid AND ${vis}`, P.values)).rows[0];
  if (!r) notFound();
  const tags = (await loadTags(c, p.orgId, [id])).get(id) ?? [];
  const items = (await c.query(
    `SELECT i.id, i.label, i.position, COALESCE(cs.done, false) AS done, cs.note, cs.done_at, cs.done_by_user_id
     FROM public.flow_stage_checklist_items i
     LEFT JOIN public.flow_checklist_states cs ON cs.item_id = i.id AND cs.flow_id = $1 AND cs.organization_id = i.organization_id
     WHERE i.organization_id = $2 AND i.stage_id = $3 AND i.active ORDER BY i.position, i.id`,
    [id, p.orgId, r.stage_id],
  )).rows;
  const assignments = (await c.query(
    'SELECT user_id, group_id FROM public.flow_assignments WHERE organization_id = $1 AND flow_id = $2 ORDER BY user_id NULLS LAST, group_id NULLS LAST',
    [p.orgId, id],
  )).rows;
  const card = presentCard(r, p, true, tags);
  card.checklist = items.map((i) => ({
    id: i.id,
    label: i.label,
    position: i.position,
    done: i.done === true,
    note: i.note ?? null,
    doneAt: i.done_at ?? null,
    doneByUserId: i.done_by_user_id ?? null,
  }));
  card.assignments = {
    userIds: assignments.filter((a) => a.user_id).map((a) => a.user_id),
    groupIds: assignments.filter((a) => a.group_id).map((a) => a.group_id),
  };
  return card;
}

// ---------- Configuração (FLW-19) ----------

async function configSnapshot(c: Client, p: Principal): Promise<Record<string, unknown>> {
  const orgId = p.orgId;
  const defs = (await c.query(
    `SELECT d.id, d.kind, d.name, d.active, d.default_responsible_user_id,
            u.full_name AS default_responsible_name, u.status AS default_responsible_status
       FROM public.flow_definitions d
       LEFT JOIN public.users u ON u.id = d.default_responsible_user_id AND u.organization_id = d.organization_id
      WHERE d.organization_id = $1 ORDER BY d.kind, lower(d.name), d.id`, [orgId])).rows;
  const stages = (await c.query(
    `SELECT id, definition_id, name, position, percent, role, active FROM public.flow_stages
     WHERE organization_id = $1 ORDER BY position, id`, [orgId])).rows;
  const items = (await c.query(
    `SELECT id, stage_id, label, position, active FROM public.flow_stage_checklist_items
     WHERE organization_id = $1 ORDER BY position, id`, [orgId])).rows;
  const assignments = (await c.query(
    `SELECT stage_id, user_id, group_id FROM public.flow_stage_assignments WHERE organization_id = $1`, [orgId])).rows;
  const reasons = (await c.query(
    `SELECT id, kind, name, active FROM public.flow_close_reasons WHERE organization_id = $1 ORDER BY kind, lower(name), id`, [orgId])).rows;
  return {
    definitions: defs.map((d) => ({
      id: d.id,
      kind: d.kind,
      name: d.name,
      active: d.active,
      defaultResponsibleUserId: d.default_responsible_user_id ?? null,
      defaultResponsibleName: d.default_responsible_name ?? null,
      defaultResponsibleActive: d.default_responsible_user_id ? d.default_responsible_status === 'ativo' : null,
      stages: stages.filter((s) => s.definition_id === d.id).map((s) => ({
        id: s.id,
        name: s.name,
        position: s.position,
        percent: s.percent,
        role: s.role,
        active: s.active,
        checklist: items.filter((i) => i.stage_id === s.id).map((i) => ({ id: i.id, label: i.label, position: i.position, active: i.active })),
        assignments: {
          userIds: assignments.filter((a) => a.stage_id === s.id && a.user_id).map((a) => a.user_id),
          groupIds: assignments.filter((a) => a.stage_id === s.id && a.group_id).map((a) => a.group_id),
        },
      })),
    })),
    closeReasons: reasons.map((r) => ({ id: r.id, kind: r.kind, name: r.name, active: r.active })),
  };
}

interface StageRow { id: string; name: string; position: number; percent: number; role: Role; active: boolean }

/**
 * Invariantes da configuração: percentuais inteiros não decrescentes pela ordem das etapas ativas;
 * e, em modelo ativo, uma etapa aberta e um estado obrigatório de cada papel.
 */
function validateStages(kind: Kind, active: boolean, stages: StageRow[]): void {
  const live = stages.filter((s) => s.active).sort((a, b) => a.position - b.position);
  for (let i = 1; i < live.length; i += 1) {
    if (live[i].percent < live[i - 1].percent) {
      conflict('invalid_stage_config', 'Percentuais devem ser não decrescentes pela ordem das etapas');
    }
  }
  if (!active) return;
  if (!live.some((s) => s.role === 'open')) conflict('required_stage_missing', 'Ao menos uma etapa aberta é obrigatória');
  for (const role of REQUIRED_ROLES[kind]) {
    if (!live.some((s) => s.role === role)) conflict('required_stage_missing', `Estado obrigatório ausente: ${role}`);
  }
}

async function stagesOf(c: Client, orgId: string, definitionId: string): Promise<StageRow[]> {
  return (await c.query<StageRow>(
    `SELECT id, name, position, percent, role, active FROM public.flow_stages
     WHERE organization_id = $1 AND definition_id = $2`, [orgId, definitionId])).rows;
}

async function definitionRow(c: Client, orgId: string, id: string): Promise<Row> {
  const row = (await c.query(
    'SELECT id, kind, name, active, default_responsible_user_id FROM public.flow_definitions WHERE organization_id = $1 AND id = $2 FOR UPDATE', [orgId, id])).rows[0];
  if (!row) notFound();
  return row;
}

async function activeUserIds(c: Client, orgId: string, ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const rows = (await c.query(
    `SELECT u.id FROM public.users u
     JOIN public.access_profiles ap ON ap.id = u.profile_id AND ap.organization_id = u.organization_id
     WHERE u.organization_id = $1 AND u.id = ANY($2::uuid[]) AND u.status = 'ativo' AND ap.active`, [orgId, ids])).rows;
  if (rows.length !== ids.length) invalid('usuário');
}

async function activeGroupIds(c: Client, orgId: string, ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const rows = (await c.query(
    'SELECT id FROM public.access_groups WHERE organization_id = $1 AND id = ANY($2::uuid[]) AND active', [orgId, ids])).rows;
  if (rows.length !== ids.length) invalid('grupo');
}

// ---------- Checklist (FLW-08) ----------

/** Cria ou reinicia o estado dos itens padrão ativos da etapa, sem responsável nem prazo por item. */
async function seedChecklist(c: Client, orgId: string, flowId: string, stageId: string): Promise<void> {
  await c.query(
    `INSERT INTO public.flow_checklist_states (organization_id, flow_id, stage_id, item_id, done)
     SELECT i.organization_id, $2, i.stage_id, i.id, false FROM public.flow_stage_checklist_items i
     WHERE i.organization_id = $1 AND i.stage_id = $3 AND i.active
     ON CONFLICT (flow_id, item_id) DO UPDATE SET stage_id = EXCLUDED.stage_id, done = false, note = NULL,
       done_at = NULL, done_by_user_id = NULL, updated_at = now()`,
    [orgId, flowId, stageId],
  );
  await refreshChecklistAssignments(c, orgId, flowId, stageId);
}

/** Recalcula destinatários quando o flow entra na etapa ou muda de responsável. */
async function refreshChecklistAssignments(c: Client, orgId: string, flowId: string, stageId: string): Promise<void> {
  // D-02: itens padrão da etapa ficam atribuídos ao responsável do flow, aos usuários
  // definidos diretamente na etapa e aos membros ativos dos grupos atribuídos.
  await c.query('DELETE FROM public.flow_checklist_assignments WHERE organization_id = $1 AND flow_id = $2', [orgId, flowId]);
  await c.query(
    `WITH recipients AS (
       SELECT i.organization_id, $2::uuid AS flow_id, i.stage_id, i.id AS item_id, f.responsible_user_id AS user_id
         FROM public.flow_stage_checklist_items i
         JOIN public.flows f ON f.id = $2 AND f.organization_id = i.organization_id
         JOIN public.users ru ON ru.id = f.responsible_user_id AND ru.organization_id = f.organization_id AND ru.status = 'ativo'
         JOIN public.access_profiles rap ON rap.id = ru.profile_id AND rap.organization_id = ru.organization_id AND rap.active
        WHERE i.organization_id = $1 AND i.stage_id = $3 AND i.active
       UNION
       SELECT i.organization_id, $2::uuid, i.stage_id, i.id, sa.user_id
         FROM public.flow_stage_checklist_items i
         JOIN public.flow_stage_assignments sa ON sa.organization_id = i.organization_id AND sa.stage_id = i.stage_id
         JOIN public.users u ON u.id = sa.user_id AND u.organization_id = sa.organization_id AND u.status = 'ativo'
         JOIN public.access_profiles ap ON ap.id = u.profile_id AND ap.organization_id = u.organization_id AND ap.active
        WHERE i.organization_id = $1 AND i.stage_id = $3 AND i.active AND sa.user_id IS NOT NULL
       UNION
       SELECT i.organization_id, $2::uuid, i.stage_id, i.id, gm.user_id
         FROM public.flow_stage_checklist_items i
         JOIN public.flow_stage_assignments sa ON sa.organization_id = i.organization_id AND sa.stage_id = i.stage_id
         JOIN public.access_groups g ON g.id = sa.group_id AND g.organization_id = sa.organization_id AND g.active
         JOIN public.group_members gm ON gm.group_id = g.id AND gm.organization_id = g.organization_id
         JOIN public.users u ON u.id = gm.user_id AND u.organization_id = gm.organization_id AND u.status = 'ativo'
         JOIN public.access_profiles ap ON ap.id = u.profile_id AND ap.organization_id = u.organization_id AND ap.active
        WHERE i.organization_id = $1 AND i.stage_id = $3 AND i.active AND sa.group_id IS NOT NULL
     ), assigned AS (
       INSERT INTO public.flow_checklist_assignments (organization_id, flow_id, stage_id, item_id, user_id)
       SELECT organization_id, flow_id, stage_id, item_id, user_id FROM recipients
       ON CONFLICT (flow_id, item_id, user_id) DO NOTHING
       RETURNING organization_id, flow_id, stage_id, item_id, user_id
     )
     INSERT INTO public.flow_checklist_notifications (organization_id, flow_id, stage_id, item_id, recipient_user_id)
     SELECT organization_id, flow_id, stage_id, item_id, user_id FROM assigned
     ON CONFLICT (flow_id, item_id, stage_id, recipient_user_id) DO NOTHING`,
    [orgId, flowId, stageId],
  );
}

async function refreshOpenFlowsInStage(c: Client, orgId: string, stageId: string): Promise<void> {
  const flows = (await c.query(
    "SELECT id FROM public.flows WHERE organization_id = $1 AND stage_id = $2 AND status = 'open' ORDER BY id",
    [orgId, stageId],
  )).rows;
  for (const flow of flows) await refreshChecklistAssignments(c, orgId, flow.id, stageId);
}

/** Reconcile open-stage checklist tasks after a group's active state or membership changes. */
export async function refreshChecklistAssignmentsForGroups(c: Client, orgId: string, groupIds: string[]): Promise<void> {
  if (!groupIds.length) return;
  const stages = (await c.query(
    'SELECT DISTINCT stage_id FROM public.flow_stage_assignments WHERE organization_id = $1 AND group_id = ANY($2::uuid[])',
    [orgId, groupIds],
  )).rows;
  for (const row of stages) await refreshOpenFlowsInStage(c, orgId, row.stage_id);
}

export async function refreshChecklistAssignmentsForUsers(c: Client, orgId: string, userIds: string[]): Promise<void> {
  if (!userIds.length) return;
  const stages = (await c.query(
    'SELECT DISTINCT stage_id FROM public.flow_stage_assignments WHERE organization_id = $1 AND user_id = ANY($2::uuid[])',
    [orgId, userIds],
  )).rows;
  for (const row of stages) await refreshOpenFlowsInStage(c, orgId, row.stage_id);
}

async function pendingCount(c: Client, orgId: string, flowId: string, stageId: string): Promise<number> {
  return (await c.query(
    `SELECT count(*)::int AS n FROM public.flow_stage_checklist_items i
     LEFT JOIN public.flow_checklist_states cs ON cs.item_id = i.id AND cs.flow_id = $2 AND cs.organization_id = i.organization_id
     WHERE i.organization_id = $1 AND i.stage_id = $3 AND i.active AND NOT COALESCE(cs.done, false)`,
    [orgId, flowId, stageId])).rows[0].n as number;
}

/**
 * Exceções aprovadas à trava do checklist (aditivo 2026-12-09; FLW-04/06):
 * oportunidade pode ir a Ganho ou Perdido; processo pode cancelar ou encerrar com pendência.
 */
function checklistExempt(kind: Kind, role: Role, closeWithPending: boolean): boolean {
  if (kind === 'opportunity') return role === 'won' || role === 'lost';
  return role === 'cancelled' || closeWithPending;
}

// ---------- Tarefas (FLW-15 a 17) ----------

/** Limites de janela em UTC (organização sem fuso configurado nesta fatia). Semana começa na segunda-feira. */
function bucketBounds(now: Date): Record<string, string> {
  const y = now.getUTCFullYear();
  const m = now.getUTCMonth();
  const d = now.getUTCDate();
  const today = Date.UTC(y, m, d);
  const day = 86_400_000;
  const mondayIndex = (now.getUTCDay() + 6) % 7;
  const monday = today - mondayIndex * day;
  return {
    today: new Date(today).toISOString(),
    tomorrow: new Date(today + day).toISOString(),
    nextMonday: new Date(monday + 7 * day).toISOString(),
    monday2: new Date(monday + 14 * day).toISOString(),
    nextMonth: new Date(Date.UTC(y, m + 1, 1)).toISOString(),
  };
}

function bucketSql(a: string, b: Record<string, string>, P: Params): string {
  const t = P.add(b.today);
  const tm = P.add(b.tomorrow);
  const nm = P.add(b.nextMonday);
  const m2 = P.add(b.monday2);
  const nx = P.add(b.nextMonth);
  return `CASE
    WHEN ${a}.due_at < ${t}::timestamptz THEN 'overdue'
    WHEN ${a}.due_at < ${tm}::timestamptz THEN 'today'
    WHEN ${a}.due_at < ${nm}::timestamptz THEN 'week'
    WHEN ${a}.due_at < ${m2}::timestamptz THEN 'next_week'
    WHEN ${a}.due_at < ${nx}::timestamptz THEN 'month'
    ELSE 'later' END`;
}

function taskPresent(r: Row): Record<string, unknown> {
  return {
    id: r.id,
    title: r.title,
    activityType: r.activity_type,
    details: r.details ?? null,
    dueAt: r.due_at,
    status: r.status,
    bucket: r.bucket,
    flowId: r.flow_id ?? null,
    flowTitle: r.flow_title ?? null,
    createdByUserId: r.created_by_user_id,
    assigneeUserId: r.assignee_user_id,
    completedAt: r.completed_at ?? null,
    completionNote: r.completion_note ?? null,
    createdAt: r.created_at,
    checklistItemId: r.checklist_item_id ?? null,
  };
}

async function lockTask(c: Client, p: Principal, id: string): Promise<Row> {
  const P = new Params();
  const idRef = P.add(id);
  const orgRef = P.add(p.orgId);
  const vis = taskVisibleSql(p, 't', P);
  const row = (await c.query(
    `SELECT t.* FROM public.flow_tasks t WHERE t.organization_id = ${orgRef} AND t.id = ${idRef}::uuid AND ${vis} FOR UPDATE OF t`,
    P.values)).rows[0];
  if (!row) notFound();
  return row;
}

// ---------- Automações entre flows (FLW-18) ----------
// Escopo: somente oportunidade ganha -> processo. Regra nasce inativa; ativação exige prévia atual (token de revisão).
// Execução roda na mesma transação do fechamento. Sem contato, destino inativo ou sem etapa: resultado 'skipped'.

interface AutomationOutcome { ruleId: string; status: 'created' | 'skipped'; reasonCode: AutomationReason | null }

const RULE_SELECT = `SELECT r.id, r.trigger, r.active, r.config_revision, r.created_at, r.updated_at,
    r.source_definition_id, sd.name AS source_name, sd.active AS source_active,
    r.target_definition_id, td.name AS target_name, td.active AS target_active
  FROM public.flow_automation_rules r
  JOIN public.flow_definitions sd ON sd.id = r.source_definition_id AND sd.organization_id = r.organization_id
  JOIN public.flow_definitions td ON td.id = r.target_definition_id AND td.organization_id = r.organization_id`;

function presentRule(r: Row): Record<string, unknown> {
  return {
    id: r.id,
    trigger: r.trigger,
    active: r.active === true,
    configRevision: r.config_revision,
    source: { definitionId: r.source_definition_id, name: r.source_name, kind: 'opportunity', active: r.source_active === true },
    target: { definitionId: r.target_definition_id, name: r.target_name, kind: 'process', active: r.target_active === true },
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

async function ruleRow(c: Client, orgId: string, id: string, lock: boolean): Promise<Row> {
  const row = (await c.query(
    `${RULE_SELECT} WHERE r.organization_id = $1 AND r.id = $2${lock ? ' FOR UPDATE OF r' : ''}`, [orgId, id])).rows[0];
  if (!row) notFound();
  return row;
}

/** Primeira etapa aberta e ativa do modelo, na ordem de posição (mesma regra da criação manual de flows). */
async function firstOpenStage(c: Client, orgId: string, definitionId: string): Promise<{ id: string; name: string } | null> {
  return (await c.query(
    `SELECT s.id, s.name FROM public.flow_stages s
     WHERE s.organization_id = $1 AND s.definition_id = $2 AND s.active AND s.role = 'open'
     ORDER BY s.position, s.id LIMIT 1`, [orgId, definitionId])).rows[0] ?? null;
}

/**
 * Token de revisão da prévia: hash de identificadores internos, revisão da configuração e prontidão do destino.
 * Não contém dados de pessoas. A ativação recalcula e exige igualdade (regra ou destino mudou = prévia antiga).
 */
function reviewTokenOf(rule: Row, stageId: string | null): string {
  return createHash('sha256').update(JSON.stringify([
    rule.id, rule.config_revision, rule.source_definition_id, rule.target_definition_id,
    rule.source_active === true, rule.target_active === true, stageId,
  ])).digest('hex');
}

/**
 * Executa as regras ativas da origem ganha, dentro da transação do fechamento. Idempotente por par regra/oportunidade:
 * se já há resultado para o par, nada é criado. Sem contato ou destino inválido, registra 'skipped' sem processo parcial.
 */
async function runWonAutomations(c: Client, p: Principal, src: Row, flowId: string): Promise<AutomationOutcome[]> {
  const rules = (await c.query(
    `SELECT r.id, r.target_definition_id FROM public.flow_automation_rules r
     WHERE r.organization_id = $1 AND r.source_definition_id = $2 AND r.active
     ORDER BY r.created_at, r.id FOR SHARE`, [p.orgId, src.definition_id])).rows;
  const out: AutomationOutcome[] = [];
  for (const rule of rules) {
    const done = (await c.query(
      'SELECT 1 FROM public.flow_automation_executions WHERE organization_id = $1 AND rule_id = $2 AND source_flow_id = $3',
      [p.orgId, rule.id, flowId])).rowCount;
    if (done) continue;
    const target = (await c.query(
      'SELECT id, name, active FROM public.flow_definitions WHERE organization_id = $1 AND id = $2', [p.orgId, rule.target_definition_id])).rows[0];
    let reason: AutomationReason | null = null;
    let stage: { id: string; name: string } | null = null;
    if (!src.contact_id) {
      reason = 'no_contact';
    } else if (!target || !target.active) {
      reason = 'target_inactive';
    } else {
      stage = await firstOpenStage(c, p.orgId, target.id);
      if (!stage) reason = 'no_open_stage';
    }
    if (!reason && stage && target) {
      // Processo: mesmo contato, empresa e responsável da origem; sem valor; aberto; primeira etapa ativa.
      const created = (await c.query(
        `INSERT INTO public.flows (organization_id, kind, definition_id, stage_id, title, responsible_user_id, created_by_user_id,
           contact_id, company_id)
         VALUES ($1, 'process', $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
        [p.orgId, target.id, stage.id, `${target.name} · ${flowId}`, src.responsible_user_id, p.userId,
          src.contact_id, src.company_id ?? null])).rows[0].id as string;
      await seedChecklist(c, p.orgId, created, stage.id);
      await c.query(
        `INSERT INTO public.flow_automation_executions (organization_id, rule_id, source_flow_id, source_kind, status, created_flow_id, actor_user_id)
         VALUES ($1, $2, $3, 'opportunity', 'created', $4, $5)`,
        [p.orgId, rule.id, flowId, created, p.userId]);
      await timeline(c, p, { type: 'created', flow: created, to: stage.id, status: 'open', rule: rule.id });
      out.push({ ruleId: rule.id, status: 'created', reasonCode: null });
    } else {
      await c.query(
        `INSERT INTO public.flow_automation_executions (organization_id, rule_id, source_flow_id, source_kind, status, reason_code, actor_user_id)
         VALUES ($1, $2, $3, 'opportunity', 'skipped', $4, $5)`,
        [p.orgId, rule.id, flowId, reason, p.userId]);
      out.push({ ruleId: rule.id, status: 'skipped', reasonCode: reason });
    }
    const outcome = out[out.length - 1];
    await timeline(c, p, { type: 'automation_run', flow: flowId, rule: rule.id, outcome: outcome.status, automationReason: outcome.reasonCode });
    await audited(c, p, 'flow_automation_executed', 'flow_automation_rule', rule.id, {
      status: outcome.status, ...(outcome.reasonCode ? { reason: outcome.reasonCode } : {}),
    });
  }
  return out;
}

/**
 * CONV-32: applies an explicitly configured conversion-tag move inside the caller's transaction.
 * Conversation-close permission authorizes this configured automation; it does not grant manual flow.move.
 */
export async function moveOpenFlowByConversionTag(
  c: pg.PoolClient, p: Principal, flowId: string, targetStageId: string, ruleId: string, expectedVersion: number,
): Promise<{ id:string; status:Status; version:number; stageId:string }> {
  const flow=(await c.query(`SELECT id,kind,definition_id,stage_id,status,version,contact_id,responsible_user_id,company_id
    FROM public.flows WHERE organization_id=$1 AND id=$2 FOR UPDATE`,[p.orgId,flowId])).rows[0];
  if(!flow) conflict('conversion_flow_changed','O Flow elegível mudou. Atualize a prévia.');
  if(flow.status!=='open') conflict('conversion_flow_changed','O Flow elegível não está mais aberto. Atualize a prévia.');
  if(flow.version!==expectedVersion) conflict('version_conflict','O Flow foi alterado. Atualize a prévia antes de encerrar.');
  const target=(await c.query(`SELECT id,role,active FROM public.flow_stages WHERE organization_id=$1 AND definition_id=$2 AND id=$3`,
    [p.orgId,flow.definition_id,targetStageId])).rows[0];
  if(!target||!target.active||!(flow.kind==='opportunity'&&['open','won'].includes(target.role)
    ||flow.kind==='process'&&['open','finished'].includes(target.role))) conflict('conversion_flow_destination_changed','A etapa configurada não está mais disponível.');
  if(flow.stage_id===targetStageId)return {id:flowId,status:'open',version:flow.version,stageId:targetStageId};
  const role=target.role as Role; const terminal=role!=='open';
  const pending=await pendingCount(c,p.orgId,flowId,flow.stage_id);
  if(pending>0&&!checklistExempt(flow.kind as Kind,role,false)) conflict('checklist_pending','O Flow tem itens pendentes e não pode avançar pela tag de conversão.');
  const status:Status=role==='open'?'open':role==='won'?'won':'finished';
  await c.query(`UPDATE public.flows SET stage_id=$3,status=$4,closed_at=CASE WHEN $4='open' THEN NULL ELSE now() END,
    close_reason_kind=NULL,close_reason_id=NULL,version=version+1,updated_at=now() WHERE organization_id=$1 AND id=$2 AND version=$5`,
    [p.orgId,flowId,targetStageId,status,expectedVersion]);
  await timeline(c,p,{type:'stage_changed',flow:flowId,from:flow.stage_id,to:targetStageId,status,conversionTagRule:ruleId});
  if(terminal) await timeline(c,p,{type:'closed',flow:flowId,to:targetStageId,status,conversionTagRule:ruleId});
  else await seedChecklist(c,p.orgId,flowId,targetStageId);
  if(status==='won'&&flow.kind==='opportunity') await runWonAutomations(c,p,flow,flowId);
  await audited(c,p,'flow_stage_changed_by_conversion_tag','flow',flowId,{status,version:flow.version+1});
  return {id:flowId,status,version:flow.version+1,stageId:targetStageId};
}

// ---------- Rotas ----------

export function registerFlowRoutes(app: FastifyInstance, { pool, requireAuth, need, visibility }: Deps): void {
  async function lockAndLoadFlowRead(c: Client, p: Principal, required: Permission | null = 'flow.view'): Promise<Principal> {
    await lockUserAccessForWrite(c, p.orgId);
    const access = await loadUserAccess(c, p.userId);
    if (!access?.userActive) throw new HttpError(401, 'unauthenticated', 'Sessão inválida');
    if (!access.profileActive || (required && !access.permissions.has(required))) forbidden();
    return {
      ...p,
      profile: { ...p.profile, isMaster: access.isMaster },
      permissions: access.permissions,
      conversationView: access.conversationView,
      contactView: access.contactView,
      channelIds: access.channels.map((x) => x.id),
      queueIds: access.queues.map((x) => x.id),
      scope: { channels: access.channels, queues: access.queues },
    };
  }

  // ----- Configuração -----

  app.get('/api/flows/config', async (req) => {
    const p = await requireAuth(req);
    need(p, 'flow.view');
    return tx(pool, p.orgId, async (c) => {
      const current = await lockAndLoadFlowRead(c, p);
      return configSnapshot(c, current);
    });
  });

  app.post('/api/flow-definitions', async (req, reply) => {
    const p = await requireAuth(req);
    need(p, 'flow.config.manage');
    const b = bodyOf(req.body, ['kind', 'name']);
    const kind = enumValue(typeof b.kind === 'string' ? b.kind : undefined, KINDS, 'kind');
    if (!kind) invalid('kind');
    const name = reqText(b.name, 'name', 3, 80);
    const id = await tx(pool, p.orgId, async (c) => {
      await lockAndLoadFlowRead(c, p, 'flow.config.manage');
      const row = (await c.query(
        'INSERT INTO public.flow_definitions (organization_id, kind, name, active) VALUES ($1, $2, $3, false) RETURNING id',
        [p.orgId, kind, name])).rows[0];
      await audited(c, p, 'flow_definition_created', 'flow_definition', row.id, { status: kind });
      return row.id as string;
    });
    return reply.code(201).send({ id, kind, name, active: false, defaultResponsibleUserId: null, defaultResponsibleName: null, defaultResponsibleActive: null, stages: [] });
  });

  app.patch('/api/flow-definitions/:id', async (req) => {
    const p = await requireAuth(req);
    need(p, 'flow.config.manage');
    const id = uuidParam((req.params as { id: string }).id);
    const b = bodyOf(req.body, ['name', 'active', 'defaultResponsibleUserId']);
    const name = b.name === undefined ? undefined : reqText(b.name, 'name', 3, 80);
    if (b.active !== undefined && typeof b.active !== 'boolean') invalid('active');
    const hasDefaultResponsible = Object.hasOwn(b, 'defaultResponsibleUserId');
    const defaultResponsibleUserId = !hasDefaultResponsible
      ? undefined
      : b.defaultResponsibleUserId === null ? null : uuidValue(b.defaultResponsibleUserId, 'defaultResponsibleUserId');
    if (name === undefined && b.active === undefined && !hasDefaultResponsible) invalid('corpo');
    return tx(pool, p.orgId, async (c) => {
      await lockAndLoadFlowRead(c, p, 'flow.config.manage');
      const def = await definitionRow(c, p.orgId, id);
      if (hasDefaultResponsible) {
        if (def.kind !== 'process') invalid('defaultResponsibleUserId');
        if (defaultResponsibleUserId) await activeUserIds(c, p.orgId, [defaultResponsibleUserId]);
      }
      if (b.active === true && !def.active) {
        validateStages(def.kind, true, await stagesOf(c, p.orgId, id));
      }
      await c.query(
        `UPDATE public.flow_definitions
            SET name = COALESCE($3, name), active = COALESCE($4, active),
                default_responsible_user_id = CASE WHEN $5::boolean THEN $6::uuid ELSE default_responsible_user_id END,
                updated_at = now()
          WHERE organization_id = $1 AND id = $2`,
        [p.orgId, id, name ?? null, typeof b.active === 'boolean' ? b.active : null,
          hasDefaultResponsible, defaultResponsibleUserId ?? null]);
      const status = typeof b.active === 'boolean'
        ? (b.active ? 'active' : 'inactive')
        : hasDefaultResponsible ? (defaultResponsibleUserId ? 'default_responsible_set' : 'default_responsible_cleared') : 'renamed';
      await audited(c, p, 'flow_definition_updated', 'flow_definition', id, { status });
      return {
        id, kind: def.kind, name: name ?? def.name,
        active: typeof b.active === 'boolean' ? b.active : def.active,
        defaultResponsibleUserId: hasDefaultResponsible ? defaultResponsibleUserId : def.default_responsible_user_id ?? null,
      };
    });
  });

  app.post('/api/flow-definitions/:id/stages', async (req, reply) => {
    const p = await requireAuth(req);
    need(p, 'flow.config.manage');
    const defId = uuidParam((req.params as { id: string }).id);
    const b = bodyOf(req.body, ['name', 'percent', 'role', 'position']);
    const name = reqText(b.name, 'name', 3, 80);
    const percent = intValue(b.percent, 'percent', 0, 100);
    const role = b.role === undefined ? 'open' : enumValue(typeof b.role === 'string' ? b.role : undefined, ROLES, 'role');
    if (!role) invalid('role');
    if (b.position !== undefined) intValue(b.position, 'position', 1, 1000);
    const created = await tx(pool, p.orgId, async (c) => {
      await lockAndLoadFlowRead(c, p, 'flow.config.manage');
      const def = await definitionRow(c, p.orgId, defId);
      if (!(ROLES_BY_KIND[def.kind as Kind] as readonly string[]).includes(role)) invalid('role');
      const existing = await stagesOf(c, p.orgId, defId);
      if (role !== 'open' && existing.some((s) => s.active && s.role === role)) {
        conflict('duplicate_role', 'Já existe etapa ativa com este estado obrigatório');
      }
      const position = b.position !== undefined
        ? (b.position as number)
        : existing.reduce((max, s) => Math.max(max, s.position), 0) + 1;
      if (existing.some((s) => s.position === position)) conflict('position_taken', 'Posição já usada neste modelo');
      const next = [...existing, { id: '', name, position, percent, role, active: true }];
      validateStages(def.kind, def.active, next);
      const row = (await c.query(
        `INSERT INTO public.flow_stages (organization_id, definition_id, definition_kind, name, position, percent, role, active)
         VALUES ($1, $2, $3, $4, $5, $6, $7, true) RETURNING id`,
        [p.orgId, defId, def.kind, name, position, percent, role])).rows[0];
      await audited(c, p, 'flow_stage_created', 'flow_stage', row.id, { count: position });
      return { id: row.id as string, name, position, percent, role, active: true };
    });
    return reply.code(201).send(created);
  });

  app.patch('/api/flow-definitions/:id/stages/:stageId', async (req) => {
    const p = await requireAuth(req);
    need(p, 'flow.config.manage');
    const params = req.params as { id: string; stageId: string };
    const defId = uuidParam(params.id);
    const stageId = uuidParam(params.stageId);
    const b = bodyOf(req.body, ['name', 'percent', 'position', 'active', 'userIds', 'groupIds']);
    const name = b.name === undefined ? undefined : reqText(b.name, 'name', 3, 80);
    const percent = b.percent === undefined ? undefined : intValue(b.percent, 'percent', 0, 100);
    const position = b.position === undefined ? undefined : intValue(b.position, 'position', 1, 1000);
    if (b.active !== undefined && typeof b.active !== 'boolean') invalid('active');
    const userIds = b.userIds === undefined ? undefined : idList(b.userIds, 'userIds', MAX_ASSIGNEES);
    const groupIds = b.groupIds === undefined ? undefined : idList(b.groupIds, 'groupIds', MAX_ASSIGNEES);
    if (name === undefined && percent === undefined && position === undefined && b.active === undefined && !userIds && !groupIds) {
      invalid('corpo');
    }
    return tx(pool, p.orgId, async (c) => {
      await lockAndLoadFlowRead(c, p, 'flow.config.manage');
      const def = await definitionRow(c, p.orgId, defId);
      const existing = await stagesOf(c, p.orgId, defId);
      const target = existing.find((s) => s.id === stageId);
      if (!target) notFound();
      if (position !== undefined && existing.some((s) => s.id !== stageId && s.position === position)) {
        conflict('position_taken', 'Posição já usada neste modelo');
      }
      if (b.active === false && target.active) {
        const inUse = (await c.query(
          `SELECT 1 FROM public.flows WHERE organization_id = $1 AND stage_id = $2 AND status = 'open' LIMIT 1`,
          [p.orgId, stageId])).rowCount;
        if (inUse) conflict('stage_in_use', 'Etapa em uso por flows abertos não pode ser inativada');
      }
      if (b.active === true && !target.active && target.role !== 'open'
        && existing.some((s) => s.active && s.role === target.role)) {
        conflict('duplicate_role', 'Já existe etapa ativa com este estado obrigatório');
      }
      const next = existing.map((s) => (s.id === stageId ? {
        ...s,
        percent: percent ?? s.percent,
        position: position ?? s.position,
        active: typeof b.active === 'boolean' ? b.active : s.active,
      } : s));
      validateStages(def.kind, def.active, next);
      await c.query(
        `UPDATE public.flow_stages SET name = COALESCE($3, name), percent = COALESCE($4, percent),
           position = COALESCE($5, position), active = COALESCE($6, active), updated_at = now()
         WHERE organization_id = $1 AND id = $2`,
        [p.orgId, stageId, name ?? null, percent ?? null, position ?? null, typeof b.active === 'boolean' ? b.active : null]);
      if (userIds !== undefined || groupIds !== undefined) {
        await activeUserIds(c, p.orgId, userIds ?? []);
        await activeGroupIds(c, p.orgId, groupIds ?? []);
        await c.query('DELETE FROM public.flow_stage_assignments WHERE organization_id = $1 AND stage_id = $2', [p.orgId, stageId]);
        for (const u of userIds ?? []) {
          await c.query('INSERT INTO public.flow_stage_assignments (organization_id, stage_id, user_id) VALUES ($1, $2, $3)', [p.orgId, stageId, u]);
        }
        for (const g of groupIds ?? []) {
          await c.query('INSERT INTO public.flow_stage_assignments (organization_id, stage_id, group_id) VALUES ($1, $2, $3)', [p.orgId, stageId, g]);
        }
        await refreshOpenFlowsInStage(c, p.orgId, stageId);
      }
      await audited(c, p, 'flow_stage_updated', 'flow_stage', stageId, { count: (userIds?.length ?? 0) + (groupIds?.length ?? 0) });
      return { id: stageId, ok: true };
    });
  });

  app.post('/api/flow-definitions/:id/stages/:stageId/checklist-items', async (req, reply) => {
    const p = await requireAuth(req);
    need(p, 'flow.config.manage');
    const params = req.params as { id: string; stageId: string };
    const defId = uuidParam(params.id);
    const stageId = uuidParam(params.stageId);
    const b = bodyOf(req.body, ['label']);
    const label = reqText(b.label, 'label', 3, 120);
    const created = await tx(pool, p.orgId, async (c) => {
      await lockAndLoadFlowRead(c, p, 'flow.config.manage');
      await definitionRow(c, p.orgId, defId);
      const stage = (await c.query(
        'SELECT role FROM public.flow_stages WHERE organization_id = $1 AND id = $2 AND definition_id = $3',
        [p.orgId, stageId, defId])).rows[0];
      if (!stage) notFound();
      if (stage.role !== 'open') conflict('not_open_stage', 'Checklist só existe em etapas abertas');
      const pos = (await c.query(
        'SELECT COALESCE(max(position), 0) + 1 AS p FROM public.flow_stage_checklist_items WHERE organization_id = $1 AND stage_id = $2',
        [p.orgId, stageId])).rows[0].p as number;
      const row = (await c.query(
        `INSERT INTO public.flow_stage_checklist_items (organization_id, stage_id, position, label, active)
         VALUES ($1, $2, $3, $4, true) RETURNING id, position`,
        [p.orgId, stageId, pos, label])).rows[0];
      await refreshOpenFlowsInStage(c, p.orgId, stageId);
      await audited(c, p, 'flow_checklist_item_created', 'flow_checklist_item', row.id, { count: pos });
      return { id: row.id as string, label, position: row.position as number, active: true };
    });
    return reply.code(201).send(created);
  });

  app.patch('/api/flow-definitions/:id/stages/:stageId/checklist-items/:itemId', async (req) => {
    const p = await requireAuth(req);
    need(p, 'flow.config.manage');
    const params = req.params as { id: string; stageId: string; itemId: string };
    const defId = uuidParam(params.id);
    const stageId = uuidParam(params.stageId);
    const itemId = uuidParam(params.itemId);
    const b = bodyOf(req.body, ['label', 'active']);
    const label = b.label === undefined ? undefined : reqText(b.label, 'label', 3, 120);
    if (b.active !== undefined && typeof b.active !== 'boolean') invalid('active');
    if (label === undefined && b.active === undefined) invalid('corpo');
    return tx(pool, p.orgId, async (c) => {
      await lockAndLoadFlowRead(c, p, 'flow.config.manage');
      await definitionRow(c, p.orgId, defId);
      const n = (await c.query(
        `UPDATE public.flow_stage_checklist_items SET label = COALESCE($4, label), active = COALESCE($5, active), updated_at = now()
         WHERE organization_id = $1 AND stage_id = $2 AND id = $3 AND stage_id IN (SELECT id FROM public.flow_stages WHERE definition_id = $6)`,
        [p.orgId, stageId, itemId, label ?? null, typeof b.active === 'boolean' ? b.active : null, defId])).rowCount;
      if (!n) notFound();
      await refreshOpenFlowsInStage(c, p.orgId, stageId);
      await audited(c, p, 'flow_checklist_item_updated', 'flow_checklist_item', itemId, { status: label === undefined ? 'toggled' : 'renamed' });
      return { id: itemId, ok: true };
    });
  });

  app.post('/api/flow-close-reasons', async (req, reply) => {
    const p = await requireAuth(req);
    need(p, 'flow.config.manage');
    const b = bodyOf(req.body, ['kind', 'name']);
    const kind = b.kind === 'loss' || b.kind === 'cancel' ? b.kind : invalid('kind');
    const name = reqText(b.name, 'name', 3, 80);
    const id = await tx(pool, p.orgId, async (c) => {
      await lockAndLoadFlowRead(c, p, 'flow.config.manage');
      const row = (await c.query(
        'INSERT INTO public.flow_close_reasons (organization_id, kind, name, active) VALUES ($1, $2, $3, true) RETURNING id',
        [p.orgId, kind, name])).rows[0];
      await audited(c, p, 'flow_close_reason_created', 'flow_close_reason', row.id, { status: kind });
      return row.id as string;
    });
    return reply.code(201).send({ id, kind, name, active: true });
  });

  app.patch('/api/flow-close-reasons/:id', async (req) => {
    const p = await requireAuth(req);
    need(p, 'flow.config.manage');
    const id = uuidParam((req.params as { id: string }).id);
    const b = bodyOf(req.body, ['name', 'active']);
    const name = b.name === undefined ? undefined : reqText(b.name, 'name', 3, 80);
    if (b.active !== undefined && typeof b.active !== 'boolean') invalid('active');
    if (name === undefined && b.active === undefined) invalid('corpo');
    return tx(pool, p.orgId, async (c) => {
      await lockAndLoadFlowRead(c, p, 'flow.config.manage');
      const n = (await c.query(
        'UPDATE public.flow_close_reasons SET name = COALESCE($3, name), active = COALESCE($4, active), updated_at = now() WHERE organization_id = $1 AND id = $2',
        [p.orgId, id, name ?? null, typeof b.active === 'boolean' ? b.active : null])).rowCount;
      if (!n) notFound();
      await audited(c, p, 'flow_close_reason_updated', 'flow_close_reason', id, { status: typeof b.active === 'boolean' ? (b.active ? 'active' : 'inactive') : 'renamed' });
      return { id, ok: true };
    });
  });

  // ----- Flows -----

  app.get('/api/flows', async (req) => {
    const p = await requireAuth(req);
    need(p, 'flow.view');
    const qs = req.query as Record<string, unknown>;
    const kind = enumValue(single(qs, 'kind'), KINDS, 'kind');
    const definitionId = single(qs, 'definitionId');
    const stageId = single(qs, 'stageId');
    const status = enumValue(single(qs, 'status'), STATUSES, 'status');
    const tagId = single(qs, 'tagId');
    const rawContactId = single(qs, 'contactId');
    const rawCompanyId = single(qs, 'companyId');
    const contactId = rawContactId ? uuidValue(rawContactId, 'contactId') : undefined;
    const companyId = rawCompanyId ? uuidValue(rawCompanyId, 'companyId') : undefined;
    if (contactId || companyId) need(p, 'contact.read');
    const limit = limitValue(single(qs, 'limit'));
    return tx(pool, p.orgId, async (c) => {
      const current = await lockAndLoadFlowRead(c, p);
      if ((contactId || companyId) && !current.permissions.has('contact.read')) forbidden();
      const scope = requestedScope(current, single(qs, 'scope'));
      const P = new Params();
      const where: string[] = [`f.organization_id = ${P.add(current.orgId)}`];
      if (kind) where.push(`f.kind = ${P.add(kind)}`);
      if (definitionId) where.push(`f.definition_id = ${P.add(uuidValue(definitionId, 'definitionId'))}::uuid`);
      if (stageId) where.push(`f.stage_id = ${P.add(uuidValue(stageId, 'stageId'))}::uuid`);
      if (status) where.push(`f.status = ${P.add(status)}`);
      if (contactId) where.push(`f.contact_id = ${P.add(uuidValue(contactId, 'contactId'))}::uuid`);
      if (companyId) where.push(`f.company_id = ${P.add(uuidValue(companyId, 'companyId'))}::uuid`);
      if (tagId) {
        where.push(`EXISTS (SELECT 1 FROM public.flow_tags ft WHERE ft.organization_id = f.organization_id
          AND ft.flow_id = f.id AND ft.tag_id = ${P.add(uuidValue(tagId, 'tagId'))}::uuid)`);
      }
      where.push(visibleSql(scope, 'f', current.userId, P));
      const { sql } = cardSelect(current, false, P);
      // A caller must be allowed to see the linked record itself; otherwise companyId/contactId
      // would act as an existence oracle for Flows attached to hidden CRM records.
      if (contactId && !(await c.query(
        `SELECT 1 FROM public.contacts ct WHERE ct.organization_id=$1 AND ct.id=$2
         AND ${contactVisibilitySql('ct',current.contactView,3,4)}`,[current.orgId,contactId,current.orgId,current.userId])).rowCount) notFound();
      if (companyId && !(await c.query(
        `SELECT 1 FROM public.companies co WHERE co.organization_id=$1 AND co.id=$2
         AND ${contactVisibilitySql('co',current.contactView,3,4)}`,[current.orgId,companyId,current.orgId,current.userId])).rowCount) notFound();
      const rows = (await c.query(
        `${sql} WHERE ${where.join(' AND ')} ORDER BY f.updated_at DESC, f.id DESC LIMIT ${limit + 1}`, P.values)).rows;
      const page = rows.slice(0, limit);
      const tags = await loadTags(c, current.orgId, page.map((r) => r.id));
      return {
        scope,
        limit,
        hasMore: rows.length > limit,
        items: page.map((r) => presentCard(r, current, false, tags.get(r.id) ?? [])),
      };
    });
  });

  app.get('/api/flows/summary', async (req) => {
    const p = await requireAuth(req);
    need(p, 'flow.view');
    const qs = req.query as Record<string, unknown>;
    const kind = enumValue(single(qs, 'kind'), KINDS, 'kind');
    const definitionId = single(qs, 'definitionId');
    return tx(pool, p.orgId, async (c) => {
      const current = await lockAndLoadFlowRead(c, p);
      const scope = requestedScope(current, single(qs, 'scope'));
      const P = new Params();
      const orgRef = P.add(current.orgId);
      const defFilter = [kind ? `AND s.definition_kind = ${P.add(kind)}` : '', definitionId ? `AND s.definition_id = ${P.add(uuidValue(definitionId, 'definitionId'))}::uuid` : ''].join(' ');
      const vis = visibleSql(scope, 'f', current.userId, P);
      const canViewValue = has(current, 'flow.value.view');
      const valueCol = canViewValue ? ', sum(f.value_cents)::text AS value_cents' : '';
      const rows = (await c.query(
      `SELECT s.definition_id, s.id AS stage_id, s.name AS stage_name, s.percent, s.position,
              count(f.id)::int AS n,
              count(f.id) FILTER (WHERE f.expected_close_on < (now() AT TIME ZONE 'UTC')::date)::int AS late${valueCol}
       FROM public.flow_stages s
       LEFT JOIN public.flows f ON f.stage_id = s.id AND f.organization_id = s.organization_id AND f.status = 'open' AND ${vis}
       WHERE s.organization_id = ${orgRef} AND s.active ${defFilter}
       GROUP BY s.definition_id, s.id, s.name, s.percent, s.position
       ORDER BY s.definition_id, s.position`, P.values)).rows;
      const byStage = rows.map((r) => ({
        definitionId: r.definition_id,
        stageId: r.stage_id,
        stageName: r.stage_name,
        percent: r.percent,
        count: r.n,
        late: r.late,
        ...(canViewValue ? { valueCents: r.value_cents === null ? '0' : r.value_cents } : {}),
      }));
      return {
        scope,
        openCount: byStage.reduce((sum, r) => sum + r.count, 0),
        lateCount: byStage.reduce((sum, r) => sum + r.late, 0),
        byStage,
      };
    });
  });

  // Catálogo mínimo para a ação aprovada Criar Flow manualmente; não expõe dados de cards e não requer flow.view.
  app.get('/api/flows/create-options', async (req) => {
    const p = await requireAuth(req);
    need(p, 'flow.create');
    return tx(pool, p.orgId, async (c) => {
      const current = await lockAndLoadFlowRead(c, p, 'flow.create');
      const definitions = (await c.query(
        `SELECT d.id, d.kind, d.name FROM public.flow_definitions d
         WHERE d.organization_id = $1 AND d.active ORDER BY d.kind, lower(d.name), d.id`, [current.orgId])).rows;
      const stages = (await c.query(
        `SELECT id, definition_id, name, position FROM public.flow_stages
         WHERE organization_id = $1 AND active AND role = 'open' ORDER BY position, id`, [current.orgId])).rows;
      return { definitions: definitions.map((d) => ({
        id: d.id, kind: d.kind, name: d.name,
        stages: stages.filter((s) => s.definition_id === d.id).map((s) => ({ id: s.id, name: s.name, position: s.position, active: true, role: 'open' })),
      })).filter((d) => d.stages.length > 0) };
    });
  });

  app.post('/api/flows', async (req, reply) => {
    const initial = await requireAuth(req);
    need(initial, 'flow.create');
    const b = bodyOf(req.body, ['kind', 'definitionId', 'stageId', 'title', 'contactId', 'companyId', 'conversationId', 'valueCents', 'expectedCloseOn',
      'observations', 'responsibleUserId', 'userIds', 'groupIds']);
    const conversationId = b.conversationId === undefined ? null : uuidValue(b.conversationId, 'conversationId');
    if (conversationId) {
      need(initial, 'conv.view');
      need(initial, 'contact.read');
    }
    if (b.valueCents !== undefined) need(initial, 'flow.value.view');
    if (b.contactId !== undefined || b.companyId !== undefined) need(initial, 'contact.read');
    const kind = typeof b.kind === 'string' ? enumValue(b.kind, KINDS, 'kind') : undefined;
    if (!kind) invalid('kind');
    const definitionId = uuidValue(b.definitionId, 'definitionId');
    const requestedStageId = b.stageId === undefined ? null : uuidValue(b.stageId, 'stageId');
    const title = reqText(b.title, 'title', 3, 120);
    let contactId = b.contactId === undefined || b.contactId === null ? null : uuidValue(b.contactId, 'contactId');
    let companyId = b.companyId === undefined || b.companyId === null ? null : uuidValue(b.companyId, 'companyId');
    let valueCents: number | null = null;
    if (b.valueCents !== undefined && b.valueCents !== null) {
      if (kind !== 'opportunity') invalid('valueCents');
      valueCents = intValue(b.valueCents, 'valueCents', 0, 100_000_000_000);
    }
    const expectedCloseOn = dateValue(b.expectedCloseOn, 'expectedCloseOn');
    const observations = optText(b.observations, 'observations', 1, 1000);
    const requestedResponsibleUserId = b.responsibleUserId === undefined ? undefined : uuidValue(b.responsibleUserId, 'responsibleUserId');
    const userIds = idList(b.userIds, 'userIds', MAX_ASSIGNEES);
    const groupIds = idList(b.groupIds, 'groupIds', MAX_ASSIGNEES);

    const id = await tx(pool, initial.orgId, async (c) => {
      const p = await lockAndLoadFlowRead(c, initial, 'flow.create');
      if (conversationId && (!has(p, 'conv.view') || !has(p, 'contact.read'))) forbidden();
      if (b.valueCents !== undefined && !has(p, 'flow.value.view')) forbidden();
      if ((contactId || companyId) && !has(p, 'contact.read')) forbidden();
      let accountManagerId: string | null = null;
      if (conversationId) {
        const vis = visibility(p, 'c', 3, { closedByActor: true });
        const conversation = (await c.query(
          `SELECT c.id, c.contact_id, ct.account_manager_id,
                  cp.company_id, co.account_manager_id AS company_account_manager_id
             FROM public.conversations c
             JOIN public.contacts ct ON ct.id = c.contact_id AND ct.organization_id = c.organization_id
             LEFT JOIN public.contact_professional cp ON cp.contact_id = ct.id AND cp.organization_id = ct.organization_id
             LEFT JOIN public.companies co ON co.id = cp.company_id AND co.organization_id = ct.organization_id
            WHERE c.organization_id = $1 AND c.id = $2 AND ${vis.sql}
            FOR UPDATE OF c`, [p.orgId, conversationId, ...vis.params])).rows[0];
        if (!conversation) notFound();
        if (!conversation.contact_id) notFound();
        contactId = conversation.contact_id;
        companyId = conversation.company_id ?? null;
        accountManagerId = conversation.account_manager_id ?? conversation.company_account_manager_id ?? null;
        // Contact visibility is independent of conversation visibility and is revalidated under this transaction.
        if (!(await c.query(`SELECT 1 FROM public.contacts ct WHERE ct.organization_id = $1 AND ct.id = $2 AND ${contactVisibilitySql('ct',p.contactView,3,4)}`,
          [p.orgId, contactId, p.orgId, p.userId])).rowCount) notFound();
        if (companyId && !(await c.query(`SELECT 1 FROM public.companies co WHERE co.organization_id = $1 AND co.id = $2 AND ${contactVisibilitySql('co',p.contactView,3,4)}`,
          [p.orgId, companyId, p.orgId, p.userId])).rowCount) notFound();
        // Serialize duplicate detection for this contact/funnel pair.
        await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [`${p.orgId}:${contactId}:${definitionId}`]);
        const P = new Params();
        const orgRef = P.add(p.orgId);
        const contactRef = P.add(contactId);
        const definitionRef = P.add(definitionId);
        const canViewFlow = P.add(has(p, 'flow.view'));
        const visFlow = visibleSql(widestScope(p), 'f', p.userId, P);
        const duplicate = (await c.query(
          `SELECT f.id, CASE WHEN ${canViewFlow} AND (${visFlow}) THEN f.id ELSE NULL::uuid END AS visible_id FROM public.flows f
            WHERE f.organization_id = ${orgRef} AND f.contact_id = ${contactRef} AND f.definition_id = ${definitionRef} AND f.status = 'open'
              ORDER BY f.created_at DESC LIMIT 1`, P.values)).rows[0];
        if (duplicate) throw new HttpError(409, 'duplicate_flow', 'Já existe um Flow aberto neste funil para o contato',
          duplicate.visible_id ? { existingFlowId: duplicate.visible_id } : undefined);
      }
      const def = (await c.query(
        `SELECT id, kind, active, default_responsible_user_id
           FROM public.flow_definitions WHERE organization_id = $1 AND id = $2`, [p.orgId, definitionId])).rows[0];
      if (!def || def.kind !== kind) invalid('definitionId');
      if (!def.active) conflict('definition_inactive', 'Modelo inativo não aceita novos flows');
      const responsibleUserId = conversationId
        ? accountManagerId ?? p.userId
        : requestedResponsibleUserId
        ?? (kind === 'process' ? def.default_responsible_user_id ?? p.userId : p.userId);
      const extraUsers = userIds.filter((u) => u !== responsibleUserId);
      const inheritedDefault = !conversationId && requestedResponsibleUserId === undefined && kind === 'process' && !!def.default_responsible_user_id;
      const assignmentToOther = responsibleUserId !== p.userId || extraUsers.length > 0 || groupIds.length > 0;
      // A configured default can still assign to another user. Check before INSERT so a hidden Flow is never
      // committed and then returned as 404 to its creator when flow.assign remains unavailable.
      if (assignmentToOther && (!conversationId || extraUsers.length > 0 || groupIds.length > 0)) need(p, 'flow.assign');
      if (inheritedDefault) {
        const active = (await c.query(
          `SELECT 1 FROM public.users u
           JOIN public.access_profiles ap ON ap.id = u.profile_id AND ap.organization_id = u.organization_id
           WHERE u.organization_id = $1 AND u.id = $2 AND u.status = 'ativo' AND ap.active`,
          [p.orgId, responsibleUserId])).rowCount;
        if (!active) conflict('default_responsible_unavailable', 'O responsável padrão do modelo está inativo; atualize a configuração antes de criar o flow');
      }
      const extraAssignment = responsibleUserId !== p.userId || extraUsers.length > 0 || groupIds.length > 0;
      const stage = requestedStageId
        ? (await c.query(`SELECT id FROM public.flow_stages WHERE organization_id = $1 AND definition_id = $2 AND id = $3 AND active AND role = 'open'`,
          [p.orgId, definitionId, requestedStageId])).rows[0]
        : (await c.query(
          `SELECT id FROM public.flow_stages WHERE organization_id = $1 AND definition_id = $2 AND active AND role = 'open'
           ORDER BY position, id LIMIT 1`, [p.orgId, definitionId])).rows[0];
      if (!stage) conflict('definition_not_ready', 'Modelo sem etapa inicial ativa');
      if (contactId && !(await c.query(`SELECT 1 FROM public.contacts ct WHERE ct.organization_id = $1 AND ct.id = $2 AND ${contactVisibilitySql('ct',p.contactView,3,4)}`, [p.orgId, contactId,p.orgId,p.userId])).rowCount) {
        notFound();
      }
      if (companyId && !(await c.query(`SELECT 1 FROM public.companies co WHERE co.organization_id = $1 AND co.id = $2 AND ${contactVisibilitySql('co',p.contactView,3,4)}`, [p.orgId, companyId,p.orgId,p.userId])).rowCount) {
        notFound();
      }
      await activeUserIds(c, p.orgId, [...new Set([responsibleUserId, ...extraUsers])]);
      await activeGroupIds(c, p.orgId, groupIds);
      const row = (await c.query(
        `INSERT INTO public.flows (organization_id, kind, definition_id, stage_id, title, responsible_user_id, created_by_user_id,
           contact_id, company_id, value_cents, expected_close_on, observations)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) RETURNING id`,
        [p.orgId, kind, definitionId, stage.id, title, responsibleUserId, p.userId, contactId, companyId, valueCents,
          expectedCloseOn, observations])).rows[0];
      for (const u of extraUsers) {
        await c.query('INSERT INTO public.flow_assignments (organization_id, flow_id, user_id) VALUES ($1, $2, $3)', [p.orgId, row.id, u]);
      }
      for (const g of groupIds) {
        await c.query('INSERT INTO public.flow_assignments (organization_id, flow_id, group_id) VALUES ($1, $2, $3)', [p.orgId, row.id, g]);
      }
      await seedChecklist(c, p.orgId, row.id, stage.id);
      await timeline(c, p, { type: 'created', flow: row.id, to: stage.id, status: 'open' });
      if (conversationId) {
        await timeline(c, p, { type: 'created_from_conversation', flow: row.id, to: stage.id, status: 'open', conversation: conversationId });
        const funnelName = (await c.query('SELECT name FROM public.flow_definitions WHERE organization_id = $1 AND id = $2', [p.orgId, definitionId])).rows[0]?.name as string;
        await c.query(
          `INSERT INTO public.conversation_events (organization_id, conversation_id, kind, actor_user_id, label, flow_id)
           VALUES ($1, $2, 'iniciada_flow', $3, $4, $5)`,
          [p.orgId, conversationId, p.userId, `Flow criado no funil ${funnelName}`, row.id]);
      }
      if (extraAssignment) await timeline(c, p, { type: 'assigned', flow: row.id, fields: ['responsible'] });
      await audited(c, p, 'flow_created', 'flow', row.id, { count: extraUsers.length + groupIds.length });
      return row.id as string;
    });
    const detail = await tx(pool, initial.orgId, async (c) => {
      const current = await lockAndLoadFlowRead(c, initial, null);
      return has(current, 'flow.view') ? flowDetail(c, current, id) : { id };
    });
    return reply.code(201).send(detail);
  });

  app.get('/api/flows/:id', async (req) => {
    const p = await requireAuth(req);
    need(p, 'flow.view');
    const id = uuidParam((req.params as { id: string }).id);
    return tx(pool, p.orgId, async (c) => {
      const current = await lockAndLoadFlowRead(c, p);
      return flowDetail(c, current, id);
    });
  });

  app.patch('/api/flows/:id', async (req) => {
    const initial = await requireAuth(req);
    need(initial, 'flow.edit');
    const id = uuidParam((req.params as { id: string }).id);
    const b = bodyOf(req.body, ['title', 'contactId', 'companyId', 'valueCents', 'expectedCloseOn', 'observations', 'expectedVersion']);
    if (b.valueCents !== undefined) need(initial, 'flow.value.view');
    if (b.contactId !== undefined || b.companyId !== undefined) need(initial, 'contact.read');
    const version = intValue(b.expectedVersion, 'expectedVersion', 1, 1_000_000);
    const title = b.title === undefined ? undefined : reqText(b.title, 'title', 3, 120);
    const contactId = b.contactId === undefined ? undefined : (b.contactId === null ? null : uuidValue(b.contactId, 'contactId'));
    const companyId = b.companyId === undefined ? undefined : (b.companyId === null ? null : uuidValue(b.companyId, 'companyId'));
    const valueCents = b.valueCents === undefined ? undefined : (b.valueCents === null ? null : intValue(b.valueCents, 'valueCents', 0, 100_000_000_000));
    const expectedCloseOn = b.expectedCloseOn === undefined ? undefined : dateValue(b.expectedCloseOn, 'expectedCloseOn');
    const observations = b.observations === undefined ? undefined : optText(b.observations, 'observations', 1, 1000);
    await tx(pool, initial.orgId, async (c) => {
      const p = await lockAndLoadFlowRead(c, initial, 'flow.edit');
      if (b.valueCents !== undefined && !has(p, 'flow.value.view')) forbidden();
      if ((b.contactId !== undefined || b.companyId !== undefined) && !has(p, 'contact.read')) forbidden();
      const f = await lockFlow(c, p, id);
      if (f.status !== 'open') conflict('flow_closed', 'Flow encerrado não pode ser editado');
      if (f.version !== version) conflict('version_conflict', 'Flow alterado por outra operação; recarregue o card');
      if (valueCents !== undefined && valueCents !== null && f.kind !== 'opportunity') invalid('valueCents');
      if (contactId) {
        if (!(await c.query(`SELECT 1 FROM public.contacts ct WHERE ct.organization_id = $1 AND ct.id = $2 AND ${contactVisibilitySql('ct',p.contactView,3,4)}`, [p.orgId, contactId,p.orgId,p.userId])).rowCount) notFound();
      }
      if (companyId) {
        if (!(await c.query(`SELECT 1 FROM public.companies co WHERE co.organization_id = $1 AND co.id = $2 AND ${contactVisibilitySql('co',p.contactView,3,4)}`, [p.orgId, companyId,p.orgId,p.userId])).rowCount) notFound();
      }
      const changed: string[] = [];
      if (title !== undefined && title !== f.title) changed.push('title');
      if (contactId !== undefined && contactId !== f.contact_id) changed.push('contact');
      if (companyId !== undefined && companyId !== f.company_id) changed.push('company');
      if (valueCents !== undefined && valueCents !== (f.value_cents === null ? null : Number(f.value_cents))) changed.push('value');
      if (expectedCloseOn !== undefined && expectedCloseOn !== (f.expected_close_on_text ?? null)) changed.push('expectedCloseOn');
      if (observations !== undefined && observations !== (f.observations ?? null)) changed.push('observations');
      if (changed.length === 0) return;
      await c.query(
        `UPDATE public.flows SET title = COALESCE($3, title),
           contact_id = CASE WHEN $4::boolean THEN $5::uuid ELSE contact_id END,
           company_id = CASE WHEN $6::boolean THEN $7::uuid ELSE company_id END,
           value_cents = CASE WHEN $8::boolean THEN $9::bigint ELSE value_cents END,
           expected_close_on = CASE WHEN $10::boolean THEN $11::date ELSE expected_close_on END,
           observations = CASE WHEN $12::boolean THEN $13::text ELSE observations END,
           version = version + 1, updated_at = now()
         WHERE organization_id = $1 AND id = $2`,
        [p.orgId, id, title ?? null,
          contactId !== undefined, contactId ?? null,
          companyId !== undefined, companyId ?? null,
          valueCents !== undefined, valueCents ?? null,
          expectedCloseOn !== undefined, expectedCloseOn ?? null,
          observations !== undefined, observations ?? null]);
      await timeline(c, p, { type: 'edited', flow: id, fields: changed });
      await audited(c, p, 'flow_edited', 'flow', id, { count: changed.length, version: version + 1 });
    });
    return tx(pool, initial.orgId, async (c) => {
      const current = await lockAndLoadFlowRead(c, initial);
      return flowDetail(c, current, id);
    });
  });

  app.put('/api/flows/:id/assignment', async (req) => {
    const initial = await requireAuth(req);
    need(initial, 'flow.assign');
    const id = uuidParam((req.params as { id: string }).id);
    const b = bodyOf(req.body, ['responsibleUserId', 'userIds', 'groupIds', 'expectedVersion']);
    const version = intValue(b.expectedVersion, 'expectedVersion', 1, 1_000_000);
    const responsible = uuidValue(b.responsibleUserId, 'responsibleUserId');
    const userIds = idList(b.userIds, 'userIds', MAX_ASSIGNEES).filter((u) => u !== responsible);
    const groupIds = idList(b.groupIds, 'groupIds', MAX_ASSIGNEES);
    await tx(pool, initial.orgId, async (c) => {
      const p = await lockAndLoadFlowRead(c, initial, 'flow.assign');
      const f = await lockFlow(c, p, id);
      if (f.status !== 'open') conflict('flow_closed', 'Flow encerrado não pode ser reatribuído');
      if (f.version !== version) conflict('version_conflict', 'Flow alterado por outra operação; recarregue o card');
      await activeUserIds(c, p.orgId, [responsible, ...userIds]);
      await activeGroupIds(c, p.orgId, groupIds);
      await c.query('DELETE FROM public.flow_assignments WHERE organization_id = $1 AND flow_id = $2', [p.orgId, id]);
      for (const u of userIds) {
        await c.query('INSERT INTO public.flow_assignments (organization_id, flow_id, user_id) VALUES ($1, $2, $3)', [p.orgId, id, u]);
      }
      for (const g of groupIds) {
        await c.query('INSERT INTO public.flow_assignments (organization_id, flow_id, group_id) VALUES ($1, $2, $3)', [p.orgId, id, g]);
      }
      await c.query(
        'UPDATE public.flows SET responsible_user_id = $3, version = version + 1, updated_at = now() WHERE organization_id = $1 AND id = $2',
        [p.orgId, id, responsible]);
      await refreshChecklistAssignments(c, p.orgId, id, f.stage_id);
      await timeline(c, p, { type: 'assigned', flow: id, fields: ['responsible'] });
      await audited(c, p, 'flow_assigned', 'flow', id, { count: userIds.length + groupIds.length, version: version + 1 });
    });
    return tx(pool, initial.orgId, async (c) => {
      const current = await lockAndLoadFlowRead(c, initial);
      return flowDetail(c, current, id);
    });
  });

  app.put('/api/flows/:id/tags', async (req) => {
    const initial = await requireAuth(req);
    need(initial, 'flow.edit');
    const id = uuidParam((req.params as { id: string }).id);
    const b = bodyOf(req.body, ['tagIds']);
    const tagIds = idList(b.tagIds, 'tagIds', MAX_TAGS);
    await tx(pool, initial.orgId, async (c) => {
      const p = await lockAndLoadFlowRead(c, initial, 'flow.edit');
      await lockFlow(c, p, id);
      if (tagIds.length) {
        const found = (await c.query(
          `SELECT id FROM public.tags WHERE organization_id = $1 AND tag_type = 'flow' AND active AND id = ANY($2::uuid[])`,
          [p.orgId, tagIds])).rows;
        if (found.length !== tagIds.length) invalid('tagIds');
      }
      const before = (await c.query('SELECT tag_id FROM public.flow_tags WHERE organization_id = $1 AND flow_id = $2', [p.orgId, id])).rows
        .map((r) => r.tag_id as string).sort();
      const after = [...tagIds].sort();
      if (before.join('|') === after.join('|')) return;
      await c.query('DELETE FROM public.flow_tags WHERE organization_id = $1 AND flow_id = $2', [p.orgId, id]);
      for (const t of tagIds) {
        await c.query('INSERT INTO public.flow_tags (organization_id, flow_id, tag_id) VALUES ($1, $2, $3)', [p.orgId, id, t]);
      }
      await timeline(c, p, { type: 'tag_changed', flow: id, fields: ['tags'] });
      await audited(c, p, 'flow_tags_updated', 'flow', id, { count: tagIds.length });
    });
    return tx(pool, initial.orgId, async (c) => {
      const current = await lockAndLoadFlowRead(c, initial);
      return flowDetail(c, current, id);
    });
  });

  app.post('/api/flows/:id/move', async (req) => {
    const initial = await requireAuth(req);
    need(initial, 'flow.move');
    const id = uuidParam((req.params as { id: string }).id);
    const b = bodyOf(req.body, ['stageId', 'closeReasonId', 'closeWithPending', 'expectedVersion']);
    const version = intValue(b.expectedVersion, 'expectedVersion', 1, 1_000_000);
    const stageId = uuidValue(b.stageId, 'stageId');
    const reasonId = b.closeReasonId === undefined || b.closeReasonId === null ? null : uuidValue(b.closeReasonId, 'closeReasonId');
    if (b.closeWithPending !== undefined && typeof b.closeWithPending !== 'boolean') invalid('closeWithPending');
    const closeWithPending = b.closeWithPending === true;
    return tx(pool, initial.orgId, async (c) => {
      const p = await lockAndLoadFlowRead(c, initial, 'flow.move');
      const f = await lockFlow(c, p, id);
      if (f.status !== 'open') conflict('flow_closed', 'Flow encerrado não muda de etapa');
      if (f.version !== version) conflict('version_conflict', 'Flow alterado por outra operação; recarregue o card');
      if (stageId === f.stage_id) invalid('stageId');
      const target = (await c.query(
        `SELECT id, role, active FROM public.flow_stages WHERE organization_id = $1 AND id = $2 AND definition_id = $3`,
        [p.orgId, stageId, f.definition_id])).rows[0];
      if (!target || !target.active) conflict('stage_unavailable', 'Etapa indisponível para este modelo');
      const kind = f.kind as Kind;
      const role = target.role as Role;
      if (closeWithPending && !(kind === 'process' && role === 'finished')) invalid('closeWithPending');
      const terminal = role !== 'open';
      if (terminal) need(p, 'flow.close');
      let status: Status = 'open';
      if (role === 'finished') status = closeWithPending ? 'finished_pending' : 'finished';
      else if (terminal) status = role as Status;
      if (role === 'lost' || role === 'cancelled') {
        if (!reasonId) invalid('closeReasonId');
        const kindNeeded = role === 'lost' ? 'loss' : 'cancel';
        const reason = (await c.query(
          'SELECT id FROM public.flow_close_reasons WHERE organization_id = $1 AND id = $2 AND kind = $3 AND active',
          [p.orgId, reasonId, kindNeeded])).rows[0];
        if (!reason) invalid('closeReasonId');
      } else if (reasonId) {
        invalid('closeReasonId');
      }
      const pending = await pendingCount(c, p.orgId, id, f.stage_id);
      const exempt = checklistExempt(kind, role, closeWithPending);
      if (pending > 0 && !exempt) conflict('checklist_pending', 'Há itens padrão pendentes na etapa atual');

      await c.query(
        `UPDATE public.flows SET stage_id = $3, status = $4, close_reason_kind = $5, close_reason_id = $6,
           closed_at = CASE WHEN $4 = 'open' THEN NULL ELSE now() END,
           version = version + 1, updated_at = now()
         WHERE organization_id = $1 AND id = $2`,
        [p.orgId, id, stageId, status, role === 'lost' ? 'loss' : role === 'cancelled' ? 'cancel' : null, reasonId]);
      await timeline(c, p, { type: 'stage_changed', flow: id, from: f.stage_id, to: stageId });
      if (pending > 0 && exempt) await timeline(c, p, { type: 'checklist_bypassed', flow: id, from: f.stage_id, to: stageId });
      if (terminal) await timeline(c, p, { type: 'closed', flow: id, to: stageId, reason: reasonId, status });
      else await seedChecklist(c, p.orgId, id, stageId);
      // FLW-18: oportunidade ganha executa as automações da origem na mesma transação (após a gravação do ganho).
      const automations = role === 'won' && kind === 'opportunity' ? await runWonAutomations(c, p, f, id) : [];
      await audited(c, p, terminal ? 'flow_closed' : 'flow_stage_changed', 'flow', id, {
        status, version: version + 1, ...(reasonId ? { reasonId } : {}),
      });
      return {
        id, status, stageId, version: version + 1,
        automations: automations.map((a) => ({ ruleId: a.ruleId, status: a.status, reasonCode: a.reasonCode })),
      };
    });
  });

  app.post('/api/flows/:id/checklist/:itemId/complete', async (req) => {
    const initial = await requireAuth(req);
    const params = req.params as { id: string; itemId: string };
    const id = uuidParam(params.id);
    const itemId = uuidParam(params.itemId);
    const b = bodyOf(req.body, ['note']);
    const note = optText(b.note, 'note', 1, 500);
    return tx(pool, initial.orgId, async (c) => {
      const p = await lockAndLoadFlowRead(c, initial, null);
      const f = await lockAssignedChecklistFlow(c, p, id, itemId);
      if (f.status !== 'open') conflict('flow_closed', 'Flow encerrado não altera checklist');
      const item = (await c.query(
        'SELECT id FROM public.flow_stage_checklist_items WHERE organization_id = $1 AND id = $2 AND stage_id = $3 AND active',
        [p.orgId, itemId, f.stage_id])).rows[0];
      if (!item) notFound();
      const current = (await c.query(
        'SELECT done FROM public.flow_checklist_states WHERE organization_id = $1 AND flow_id = $2 AND item_id = $3',
        [p.orgId, id, itemId])).rows[0];
      if (current?.done) conflict('already_done', 'Item já concluído');
      await c.query(
        `INSERT INTO public.flow_checklist_states (organization_id, flow_id, stage_id, item_id, done, note, done_at, done_by_user_id)
         VALUES ($1, $2, $3, $4, true, $5, now(), $6)
         ON CONFLICT (flow_id, item_id) DO UPDATE SET done = true, note = EXCLUDED.note, done_at = now(),
           done_by_user_id = EXCLUDED.done_by_user_id, updated_at = now()`,
        [p.orgId, id, f.stage_id, itemId, note, p.userId]);
      await c.query('UPDATE public.flows SET updated_at = now() WHERE organization_id = $1 AND id = $2', [p.orgId, id]);
      await timeline(c, p, { type: 'checklist_completed', flow: id, item: itemId });
      await audited(c, p, 'flow_checklist_completed', 'flow', id, { count: 1 });
      return { id: itemId, done: true };
    });
  });

  app.post('/api/flows/:id/checklist/:itemId/reopen', async (req) => {
    const initial = await requireAuth(req);
    const params = req.params as { id: string; itemId: string };
    const id = uuidParam(params.id);
    const itemId = uuidParam(params.itemId);
    return tx(pool, initial.orgId, async (c) => {
      const p = await lockAndLoadFlowRead(c, initial, null);
      const f = await lockAssignedChecklistFlow(c, p, id, itemId);
      if (f.status !== 'open') conflict('flow_closed', 'Flow encerrado não altera checklist');
      const current = (await c.query(
        'SELECT done FROM public.flow_checklist_states WHERE organization_id = $1 AND flow_id = $2 AND item_id = $3 AND stage_id = $4',
        [p.orgId, id, itemId, f.stage_id])).rows[0];
      if (!current) notFound();
      if (!current.done) conflict('not_done', 'Item não está concluído');
      await c.query(
        `UPDATE public.flow_checklist_states SET done = false, note = NULL, done_at = NULL, done_by_user_id = NULL, updated_at = now()
         WHERE organization_id = $1 AND flow_id = $2 AND item_id = $3`, [p.orgId, id, itemId]);
      await c.query('UPDATE public.flows SET updated_at = now() WHERE organization_id = $1 AND id = $2', [p.orgId, id]);
      await timeline(c, p, { type: 'checklist_reopened', flow: id, item: itemId });
      await audited(c, p, 'flow_checklist_reopened', 'flow', id, { count: 1 });
      return { id: itemId, done: false };
    });
  });

  app.get('/api/flows/:id/timeline', async (req) => {
    const p = await requireAuth(req);
    need(p, 'flow.view');
    const id = uuidParam((req.params as { id: string }).id);
    const limit = limitValue(single(req.query as Record<string, unknown>, 'limit'));
    return tx(pool, p.orgId, async (c) => {
      const current = await lockAndLoadFlowRead(c, p);
      const P = new Params();
      const idRef = P.add(id);
      const orgRef = P.add(current.orgId);
      const vis = visibleSql(widestScope(current), 'f', current.userId, P);
      const visible = (await c.query(
        `SELECT 1 FROM public.flows f WHERE f.organization_id = ${orgRef} AND f.id = ${idRef}::uuid AND ${vis}`, P.values)).rowCount;
      if (!visible) notFound();
      // The Flow timeline may mention a linked conversation only when the actor can
      // also open that conversation. `flow.view` alone must not reveal its identifier.
      const conversationVis = has(current, 'conv.view')
        ? visibility(current, 'c', 3, { closedByActor: true })
        : { sql: 'FALSE', params: [] as unknown[] };
      const rows = (await c.query(
        `SELECT e.id, e.event_type, e.origin, e.actor_user_id, u.full_name AS actor_name, e.created_at,
                e.from_stage_id, e.to_stage_id, e.checklist_item_id, e.close_reason_id, e.task_id, e.status, e.changed_fields,
                e.automation_rule_id, e.automation_outcome, e.automation_reason,
                CASE WHEN ${conversationVis.sql} THEN e.conversation_id ELSE NULL::uuid END AS conversation_id
         FROM public.flow_timeline_events e JOIN public.users u ON u.id = e.actor_user_id AND u.organization_id = e.organization_id
         LEFT JOIN public.conversations c ON c.id = e.conversation_id AND c.organization_id = e.organization_id
         WHERE e.organization_id = $1 AND e.flow_id = $2 ORDER BY e.created_at DESC, e.id DESC LIMIT ${limit + 1}`,
        [current.orgId, id, ...conversationVis.params])).rows;
      return {
        limit,
        hasMore: rows.length > limit,
        items: rows.slice(0, limit).map((r) => ({
          id: r.id,
          eventType: r.event_type,
          origin: r.origin,
          actorUserId: r.actor_user_id,
          actorName: r.actor_name,
          createdAt: r.created_at,
          fromStageId: r.from_stage_id ?? null,
          toStageId: r.to_stage_id ?? null,
          checklistItemId: r.checklist_item_id ?? null,
          closeReasonId: r.close_reason_id ?? null,
          taskId: r.task_id ?? null,
          status: r.status ?? null,
          changedFields: r.changed_fields ?? null,
          automationRuleId: r.automation_rule_id ?? null,
          automationOutcome: r.automation_outcome ?? null,
          automationReason: r.automation_reason ?? null,
          conversationId: r.conversation_id ?? null,
        })),
      };
    });
  });

  // ----- Iniciar conversa a partir do flow (FLW-12) -----
  app.route({
    method: ['GET', 'POST'],
    url: '/api/flows/:id/conversation-start',
    handler: async (req) => {
      await requireAuth(req);
      throw new HttpError(403, 'conversation_start_blocked', 'Iniciar conversa aguarda uma definição aprovada de permissão.');
    },
  });

  // ----- Automações entre flows (FLW-18) -----
  // Todas as rotas exigem flow.config.manage (sem permissão nova). Sem exclusão: a regra é inativada.

  app.get('/api/flow-automations', async (req) => {
    const p = await requireAuth(req);
    need(p, 'flow.config.manage');
    return tx(pool, p.orgId, async (c) => {
      const current = await lockAndLoadFlowRead(c, p, 'flow.config.manage');
      const rows = (await c.query(`${RULE_SELECT} WHERE r.organization_id = $1 ORDER BY r.created_at, r.id`, [current.orgId])).rows;
      return { items: rows.map(presentRule) };
    });
  });

  app.post('/api/flow-automations', async (req, reply) => {
    const p = await requireAuth(req);
    need(p, 'flow.config.manage');
    const b = bodyOf(req.body, ['sourceDefinitionId', 'targetDefinitionId']);
    const sourceId = uuidValue(b.sourceDefinitionId, 'sourceDefinitionId');
    const targetId = uuidValue(b.targetDefinitionId, 'targetDefinitionId');
    const id = await tx(pool, p.orgId, async (c) => {
      await lockAndLoadFlowRead(c, p, 'flow.config.manage');
      // Modelo inexistente, de outra organização ou de tipo incompatível: mesma resposta de validação (não vaza existência).
      const src = (await c.query('SELECT kind FROM public.flow_definitions WHERE organization_id = $1 AND id = $2', [p.orgId, sourceId])).rows[0];
      if (!src || src.kind !== 'opportunity') invalid('sourceDefinitionId');
      const dst = (await c.query('SELECT kind FROM public.flow_definitions WHERE organization_id = $1 AND id = $2', [p.orgId, targetId])).rows[0];
      if (!dst || dst.kind !== 'process') invalid('targetDefinitionId');
      const row = (await c.query(
        `INSERT INTO public.flow_automation_rules (organization_id, source_definition_id, target_definition_id, created_by_user_id)
         VALUES ($1, $2, $3, $4) RETURNING id`, [p.orgId, sourceId, targetId, p.userId])).rows[0];
      await audited(c, p, 'flow_automation_created', 'flow_automation_rule', row.id, { status: 'inactive' });
      return row.id as string;
    });
    return reply.code(201).send(await tx(pool, p.orgId, async (c) => presentRule(await ruleRow(c, p.orgId, id, false))));
  });

  app.patch('/api/flow-automations/:id', async (req) => {
    const p = await requireAuth(req);
    need(p, 'flow.config.manage');
    const id = uuidParam((req.params as { id: string }).id);
    const b = bodyOf(req.body, ['targetDefinitionId']);
    const targetId = uuidValue(b.targetDefinitionId, 'targetDefinitionId');
    return tx(pool, p.orgId, async (c) => {
      await lockAndLoadFlowRead(c, p, 'flow.config.manage');
      const rule = await ruleRow(c, p.orgId, id, true);
      if (rule.active) conflict('rule_active', 'Desative a regra antes de trocar o destino');
      const dst = (await c.query('SELECT kind FROM public.flow_definitions WHERE organization_id = $1 AND id = $2', [p.orgId, targetId])).rows[0];
      if (!dst || dst.kind !== 'process') invalid('targetDefinitionId');
      if (targetId !== rule.target_definition_id) {
        await c.query(
          'UPDATE public.flow_automation_rules SET target_definition_id = $3 WHERE organization_id = $1 AND id = $2',
          [p.orgId, id, targetId]);
        await audited(c, p, 'flow_automation_updated', 'flow_automation_rule', id, { status: 'target_changed' });
      }
      return presentRule(await ruleRow(c, p.orgId, id, false));
    });
  });

  // Prévia somente leitura: não escreve, não retorna pessoas; devolve contagens e o token de revisão da ativação.
  app.get('/api/flow-automations/:id/preview', async (req) => {
    const p = await requireAuth(req);
    need(p, 'flow.config.manage');
    const id = uuidParam((req.params as { id: string }).id);
    return tx(pool, p.orgId, async (c) => {
      const current = await lockAndLoadFlowRead(c, p, 'flow.config.manage');
      const rule = await ruleRow(c, current.orgId, id, false);
      const stage = await firstOpenStage(c, current.orgId, rule.target_definition_id);
      const counts = (await c.query(
        `SELECT count(*)::int AS won,
                count(*) FILTER (WHERE x.done)::int AS already_processed,
                count(*) FILTER (WHERE NOT x.done AND x.contact_id IS NULL)::int AS skipped_no_contact,
                count(*) FILTER (WHERE NOT x.done AND x.contact_id IS NOT NULL)::int AS would_create
         FROM (
           SELECT f.contact_id, EXISTS (
             SELECT 1 FROM public.flow_automation_executions e
             WHERE e.organization_id = f.organization_id AND e.rule_id = $3 AND e.source_flow_id = f.id) AS done
           FROM public.flows f
           WHERE f.organization_id = $1 AND f.definition_id = $2 AND f.kind = 'opportunity' AND f.status = 'won'
         ) x`,
        [current.orgId, rule.source_definition_id, id])).rows[0];
      const ready = rule.source_active === true && rule.target_active === true && stage !== null;
      return {
        rule: presentRule(rule),
        target: {
          definitionId: rule.target_definition_id,
          name: rule.target_name,
          active: rule.target_active === true,
          firstOpenStage: stage,
        },
        ready,
        counts: {
          wonOpportunities: counts.won,
          wouldCreate: counts.would_create,
          skippedNoContact: counts.skipped_no_contact,
          alreadyProcessed: counts.already_processed,
        },
        effect: { appliesTo: 'future_wins', retroactive: false },
        reviewToken: reviewTokenOf(rule, stage?.id ?? null),
      };
    });
  });

  app.post('/api/flow-automations/:id/activate', async (req) => {
    const p = await requireAuth(req);
    need(p, 'flow.config.manage');
    const id = uuidParam((req.params as { id: string }).id);
    const b = bodyOf(req.body, ['reviewToken']);
    if (typeof b.reviewToken !== 'string' || !/^[0-9a-f]{64}$/.test(b.reviewToken)) invalid('reviewToken');
    const token = b.reviewToken;
    return tx(pool, p.orgId, async (c) => {
      await lockAndLoadFlowRead(c, p, 'flow.config.manage');
      const rule = await ruleRow(c, p.orgId, id, true);
      if (rule.active) return presentRule(rule);
      const stage = await firstOpenStage(c, p.orgId, rule.target_definition_id);
      // A revisão precisa corresponder à configuração e ao destino atuais; qualquer mudança exige nova prévia.
      if (reviewTokenOf(rule, stage?.id ?? null) !== token) {
        conflict('review_stale', 'Configuração alterada desde a prévia: refaça a prévia antes de ativar');
      }
      if (rule.source_active !== true || rule.target_active !== true) conflict('definition_inactive', 'Origem e destino precisam estar ativos');
      if (!stage) conflict('definition_not_ready', 'Destino sem etapa aberta ativa');
      await c.query('UPDATE public.flow_automation_rules SET active = true WHERE organization_id = $1 AND id = $2', [p.orgId, id]);
      await audited(c, p, 'flow_automation_activated', 'flow_automation_rule', id, { status: 'active', version: rule.config_revision });
      return presentRule(await ruleRow(c, p.orgId, id, false));
    });
  });

  app.post('/api/flow-automations/:id/deactivate', async (req) => {
    const p = await requireAuth(req);
    need(p, 'flow.config.manage');
    const id = uuidParam((req.params as { id: string }).id);
    bodyOf(req.body, []);
    return tx(pool, p.orgId, async (c) => {
      await lockAndLoadFlowRead(c, p, 'flow.config.manage');
      const rule = await ruleRow(c, p.orgId, id, true);
      if (!rule.active) return presentRule(rule);
      await c.query('UPDATE public.flow_automation_rules SET active = false WHERE organization_id = $1 AND id = $2', [p.orgId, id]);
      await audited(c, p, 'flow_automation_deactivated', 'flow_automation_rule', id, { status: 'inactive' });
      return presentRule(await ruleRow(c, p.orgId, id, false));
    });
  });

  app.get('/api/flow-automations/:id/executions', async (req) => {
    const p = await requireAuth(req);
    need(p, 'flow.config.manage');
    const id = uuidParam((req.params as { id: string }).id);
    const limit = limitValue(single(req.query as Record<string, unknown>, 'limit'));
    return tx(pool, p.orgId, async (c) => {
      const current = await lockAndLoadFlowRead(c, p, 'flow.config.manage');
      await ruleRow(c, current.orgId, id, false);
      const rows = (await c.query(
        `SELECT e.id, e.status, e.reason_code, e.source_flow_id, e.created_flow_id, e.created_at
         FROM public.flow_automation_executions e
         WHERE e.organization_id = $1 AND e.rule_id = $2
         ORDER BY e.created_at DESC, e.id DESC LIMIT ${limit + 1}`, [current.orgId, id])).rows;
      return {
        limit,
        hasMore: rows.length > limit,
        items: rows.slice(0, limit).map((r) => ({
          id: r.id,
          status: r.status,
          reasonCode: r.reason_code ?? null,
          sourceFlowId: r.source_flow_id,
          createdFlowId: r.created_flow_id ?? null,
          createdAt: r.created_at,
        })),
      };
    });
  });

  // ----- Tarefas internas -----

  app.get('/api/flow-checklist-notifications', async (req) => {
    const p = await requireAuth(req);
    return tx(pool, p.orgId, async (c) => {
      const current = await lockAndLoadFlowRead(c, p, null);
      const P = new Params();
      const flowVis = has(current, 'flow.view') ? visibleSql(widestScope(current), 'f', current.userId, P) : 'FALSE';
      const rows = (await c.query(
        `SELECT n.id, n.flow_id, n.item_id, n.created_at, n.read_at,
                CASE WHEN ${flowVis} THEN f.title ELSE 'Flow atribuído' END AS flow_title, i.label AS item_label,
                s.name AS stage_name
           FROM public.flow_checklist_notifications n
           JOIN public.flows f ON f.id = n.flow_id AND f.organization_id = n.organization_id
           JOIN public.flow_stage_checklist_items i ON i.id = n.item_id AND i.organization_id = n.organization_id
           JOIN public.flow_stages s ON s.id = n.stage_id AND s.organization_id = n.organization_id
          WHERE n.organization_id = ${P.add(current.orgId)} AND n.recipient_user_id = ${P.add(current.userId)}
          ORDER BY (n.read_at IS NULL) DESC, n.created_at DESC, n.id DESC LIMIT 50`, P.values,
      )).rows;
      return { unreadCount: rows.filter((r) => !r.read_at).length, items: rows.map((r) => ({
        id: r.id, flowId: r.flow_id, flowTitle: r.flow_title, itemLabel: r.item_label, stageName: r.stage_name,
        createdAt: r.created_at, readAt: r.read_at ?? null,
      })) };
    });
  });

  app.post('/api/flow-checklist-notifications/:id/read', async (req) => {
    const p = await requireAuth(req);
    const id = uuidParam((req.params as { id: string }).id);
    return tx(pool, p.orgId, async (c) => {
      await lockAndLoadFlowRead(c, p, null);
      const P = new Params();
      const idRef = P.add(id);
      const orgRef = P.add(p.orgId);
      const userRef = P.add(p.userId);
      const row = (await c.query(
        `UPDATE public.flow_checklist_notifications n SET read_at = COALESCE(read_at, now())
          WHERE n.id = ${idRef}::uuid AND n.organization_id = ${orgRef} AND n.recipient_user_id = ${userRef}
          RETURNING n.id, n.read_at`, P.values,
      )).rows[0];
      if (!row) notFound();
      await audited(c, p, 'flow_checklist_notification_read', 'flow_checklist_notification', id, { count: 1 });
      return { id: row.id, readAt: row.read_at };
    });
  });

  app.get('/api/flow-tasks', async (req) => {
    const p = await requireAuth(req);
    const qs = req.query as Record<string, unknown>;
    const assignment = single(qs, 'assignment') ?? 'assigned';
    if (assignment !== 'assigned' && assignment !== 'created') invalid('assignment');
    const status = enumValue(single(qs, 'status') ?? 'open', TASK_STATUSES, 'status') ?? 'open';
    const bucket = enumValue(single(qs, 'bucket') ?? 'all', BUCKETS, 'bucket') ?? 'all';
    const limit = limitValue(single(qs, 'limit'));
    return tx(pool, p.orgId, async (c) => {
      const current = await lockAndLoadFlowRead(c, p, null);
      const canViewFlows = has(current, 'flow.view');
      const P = new Params();
      const orgRef = P.add(current.orgId);
      const me = `${P.add(current.userId)}::uuid`;
      const bucketExpr = bucketSql('t', bucketBounds(new Date()), P);
      const where = [
        `t.organization_id = ${orgRef}`,
        canViewFlows ? 'TRUE' : 'FALSE',
        assignment === 'assigned' ? `t.assignee_user_id = ${me}` : `t.created_by_user_id = ${me}`,
        taskVisibleSql(current, 't', P),
      ];
      if (status !== 'all') where.push(`t.status = ${P.add(status)}`);
      const flowVis = canViewFlows ? visibleSql(widestScope(current), 'vf', current.userId, P) : 'FALSE';
      const virtualWhere = [
        `ca.organization_id = ${orgRef}`,
        `ca.user_id = ${me}`,
        assignment === 'created' ? 'FALSE' : 'TRUE',
        `vf.status = 'open'`,
        status === 'all' ? 'TRUE' : status === 'done' ? 'COALESCE(cs.done, false)' : 'NOT COALESCE(cs.done, false)',
      ];
      // Items padrão aparecem como tarefas sem prazo individual; por isso só entram na janela "Todas".
      if (bucket !== 'all') virtualWhere.push('FALSE');
      const rows = (await c.query(
      `SELECT * FROM (
         SELECT t.id::text AS id, t.title, t.activity_type, t.details, t.due_at, t.status, t.flow_id, f.title AS flow_title,
                t.created_by_user_id, t.assignee_user_id, t.completed_at, t.completion_note, t.created_at,
                NULL::uuid AS checklist_item_id, ${bucketExpr} AS bucket
         FROM public.flow_tasks t
         LEFT JOIN public.flows f ON f.id = t.flow_id AND f.organization_id = t.organization_id
         WHERE ${where.join(' AND ')}
         UNION ALL
         SELECT ('checklist:' || vf.id::text || ':' || i.id::text) AS id, i.label AS title, 'Checklist'::text AS activity_type,
                cs.note AS details, NULL::timestamptz AS due_at, CASE WHEN COALESCE(cs.done, false) THEN 'done' ELSE 'open' END AS status,
                vf.id AS flow_id, CASE WHEN (${flowVis}) THEN vf.title ELSE 'Flow atribuído' END AS flow_title,
                vf.responsible_user_id AS created_by_user_id, ca.user_id AS assignee_user_id,
                cs.done_at AS completed_at, cs.note AS completion_note, ca.created_at, i.id AS checklist_item_id, 'all'::text AS bucket
           FROM public.flow_checklist_assignments ca
           JOIN public.flows vf ON vf.id = ca.flow_id AND vf.organization_id = ca.organization_id
           JOIN public.flow_stage_checklist_items i ON i.id = ca.item_id AND i.organization_id = ca.organization_id AND i.active
           LEFT JOIN public.flow_checklist_states cs ON cs.flow_id = ca.flow_id AND cs.item_id = ca.item_id AND cs.organization_id = ca.organization_id
          WHERE ${virtualWhere.join(' AND ')}
       ) x
       WHERE ${bucket === 'all' ? 'TRUE' : `x.bucket = ${P.add(bucket)}`}
       ORDER BY x.due_at ASC NULLS LAST, x.id ASC LIMIT ${limit + 1}`, P.values)).rows;
      // Título do flow vinculado só aparece quando o flow está visível (grants e escopo atuais).
      return {
        bucket,
        status,
        assignment,
        limit,
        hasMore: rows.length > limit,
        items: rows.slice(0, limit).map(taskPresent),
      };
    });
  });

  app.post('/api/flow-tasks', async (req, reply) => {
    const p = await requireAuth(req);
    need(p, 'flow.task.manage');
    const b = bodyOf(req.body, ['title', 'activityType', 'dueAt', 'details', 'flowId', 'assigneeUserId']);
    const assignee = b.assigneeUserId === undefined ? p.userId : uuidValue(b.assigneeUserId, 'assigneeUserId');
    if (assignee !== p.userId) need(p, 'flow.task.assign');
    const title = reqText(b.title, 'title', 3, 120);
    if (typeof b.activityType !== 'string' || !(ACTIVITY_TYPES as readonly string[]).includes(b.activityType)) invalid('activityType');
    const activityType = b.activityType as string;
    const due = dateTimeValue(b.dueAt, 'dueAt');
    const details = optText(b.details, 'details', 1, 1000);
    const flowId = b.flowId === undefined || b.flowId === null ? null : uuidValue(b.flowId, 'flowId');
    const id = await tx(pool, p.orgId, async (c) => {
      const current = await lockAndLoadFlowRead(c, p, 'flow.task.manage');
      if (assignee !== current.userId && !has(current, 'flow.task.assign')) forbidden();
      if (flowId) {
        const P = new Params();
        const idRef = P.add(flowId);
        const orgRef = P.add(p.orgId);
        const vis = visibleSql(widestScope(current), 'f', current.userId, P);
        if (!(await c.query(`SELECT 1 FROM public.flows f WHERE f.organization_id = ${orgRef} AND f.id = ${idRef}::uuid AND ${vis}`, P.values)).rowCount) {
          notFound();
        }
      }
      await activeUserIds(c, current.orgId, [assignee]);
      const row = (await c.query(
        `INSERT INTO public.flow_tasks (organization_id, created_by_user_id, assignee_user_id, flow_id, activity_type, title, details, due_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
        [current.orgId, current.userId, assignee, flowId, activityType, title, details, due.toISOString()])).rows[0];
      if (flowId) await timeline(c, current, { type: 'task_created', flow: flowId, task: row.id });
      await audited(c, current, 'flow_task_created', 'flow_task', row.id, { count: assignee === current.userId ? 0 : 1 });
      return row.id as string;
    });
    return reply.code(201).send({ id, title, activityType, dueAt: due.toISOString(), status: 'open', flowId, assigneeUserId: assignee });
  });

  app.post('/api/flow-tasks/:id/complete', async (req) => {
    const p = await requireAuth(req);
    need(p, 'flow.task.manage');
    const id = uuidParam((req.params as { id: string }).id);
    const b = bodyOf(req.body, ['note']);
    const note = optText(b.note, 'note', 1, 500);
    return tx(pool, p.orgId, async (c) => {
      const current = await lockAndLoadFlowRead(c, p, 'flow.task.manage');
      const t = await lockTask(c, current, id);
      if (t.status !== 'open') conflict('already_done', 'Tarefa já concluída');
      await c.query(
        `UPDATE public.flow_tasks SET status = 'done', completed_at = now(), completed_by_user_id = $3, completion_note = $4, updated_at = now()
         WHERE organization_id = $1 AND id = $2`, [current.orgId, id, current.userId, note]);
      if (t.flow_id) await timeline(c, current, { type: 'task_completed', flow: t.flow_id, task: id });
      await audited(c, current, 'flow_task_completed', 'flow_task', id, { count: 1 });
      return { id, status: 'done' };
    });
  });

  app.post('/api/flow-tasks/:id/reopen', async (req) => {
    const p = await requireAuth(req);
    need(p, 'flow.task.manage');
    const id = uuidParam((req.params as { id: string }).id);
    return tx(pool, p.orgId, async (c) => {
      const current = await lockAndLoadFlowRead(c, p, 'flow.task.manage');
      const t = await lockTask(c, current, id);
      if (t.status !== 'done') conflict('not_done', 'Tarefa não está concluída');
      await c.query(
        `UPDATE public.flow_tasks SET status = 'open', completed_at = NULL, completed_by_user_id = NULL, completion_note = NULL, updated_at = now()
         WHERE organization_id = $1 AND id = $2`, [current.orgId, id]);
      if (t.flow_id) await timeline(c, current, { type: 'task_reopened', flow: t.flow_id, task: id });
      await audited(c, current, 'flow_task_reopened', 'flow_task', id, { count: 1 });
      return { id, status: 'open' };
    });
  });
}

// ---------- FLW-12 · iniciar conversa a partir do flow ----------

type StartConfig = Readonly<Pick<AppConfig, 'env' | 'simulatedChannel'>>;

/**
 * Lógica interna de protocolo local, mantida fora das rotas enquanto a matriz de acesso está pendente.
 * Os testes exercitam a transação diretamente em banco descartável.
 */
export const flowConversationDraft = {
  options(pool: pg.Pool, p: Principal, id: string, visibility: Deps['visibility'], cfg: StartConfig) {
    return tx(pool, p.orgId, async (c) => {
      const flow = await visibleFlow(c, p, id, false);
      return startOptions(c, p, flow, visibility, cfg);
    });
  },

  start(pool: pg.Pool, p: Principal, id: string, input: StartInput, visibility: Deps['visibility'], cfg: StartConfig) {
    return tx(pool, p.orgId, async (c) => {
      const flow = await visibleFlow(c, p, id, true);
      return startConversation(c, p, flow, input, visibility, cfg);
    });
  },
};

/** Flow visível ao ator (mesma regra de Flows); inexistente ou fora do escopo: 404. */
async function visibleFlow(c: Client, p: Principal, id: string, lock: boolean): Promise<Row> {
  const P = new Params();
  const orgRef = P.add(p.orgId);
  const idRef = P.add(id);
  const vis = visibleSql(widestScope(p), 'f', p.userId, P);
  const contactOrg=P.add(p.orgId),contactUser=P.add(p.userId);
  const contactVisible=contactVisibilitySql('ct',p.contactView,Number(contactOrg.slice(1)),Number(contactUser.slice(1)));
  const row = (await c.query(
    `SELECT f.id, f.title, f.status, f.contact_id, f.version, ct.full_name AS contact_name
     FROM public.flows f LEFT JOIN public.contacts ct ON ct.id = f.contact_id AND ct.organization_id = f.organization_id
     WHERE f.organization_id = ${orgRef} AND f.id = ${idRef}::uuid AND ${vis}
       AND (f.contact_id IS NULL OR (${contactVisible} AND ct.id IS NOT NULL))${lock ? ' FOR UPDATE OF f' : ''}`, P.values)).rows[0];
  if (!row) notFound();
  return row;
}

/** Canal e fila visíveis ao ator (PRM-R1/R2; *.view_all dispensa a lista). */
function channelVisible(p: Principal, id: string): boolean {
  return has(p, 'channels.view_all') || p.channelIds.includes(id);
}
function queueVisible(p: Principal, id: string): boolean {
  return has(p, 'queues.view_all') || p.queueIds.includes(id);
}

/**
 * Conversa aberta do contato (CONV-05). Visível ao ator: devolve id e fila. Fora do escopo: não revela nada além da existência.
 * Retorna null se não há conversa aberta.
 */
async function openConversationOfContact(
  c: Client, p: Principal, contactId: string, visibility: Deps['visibility'],
): Promise<{ id: string; queueName: string; assignedTo: string | null; visible: boolean } | null> {
  const open = (await c.query(
    `SELECT c.id, q.name AS queue_name, u.full_name AS assigned_name
     FROM public.conversations c
     JOIN public.queues q ON q.id = c.queue_id AND q.organization_id = c.organization_id
     LEFT JOIN public.users u ON u.id = c.assigned_user_id AND u.organization_id = c.organization_id
     WHERE c.organization_id = $1 AND c.contact_id = $2 AND c.status IN ('fila', 'em_atendimento', 'pendente')
     LIMIT 1`, [p.orgId, contactId])).rows[0];
  if (!open) return null;
  const vis = visibility(p, 'c', 2, { closedByActor: true });
  const visible = (await c.query(`SELECT 1 FROM public.conversations c WHERE c.id = $1 AND ${vis.sql}`, [open.id, ...vis.params])).rowCount === 1;
  return { id: open.id, queueName: open.queue_name, assignedTo: visible ? open.assigned_name ?? null : null, visible };
}

function localChannelAvailable(ch: Row, cfg: StartConfig): boolean {
  return cfg.env === 'development' && cfg.simulatedChannel &&
    ch.provider === 'local_simulated' && ch.connection_state === 'simulated';
}

/** Lista de canais e filas disponíveis, mais o estado do contato e da conversa aberta (somente leitura). */
async function startOptions(c: Client, p: Principal, f: Row, visibility: Deps['visibility'], cfg: StartConfig) {
  const channels = (await c.query<Row>(
    'SELECT id, name, provider, connection_state FROM public.channels WHERE organization_id = $1 ORDER BY name', [p.orgId])).rows;
  const queues = (await c.query<Row>(
    'SELECT id, name, channel_id FROM public.queues WHERE organization_id = $1 AND active ORDER BY name', [p.orgId])).rows;
  const usable = channels
    .filter((ch) => channelVisible(p, ch.id))
    .map((ch) => ({
      id: ch.id,
      name: ch.name,
      availability: localChannelAvailable(ch, cfg) ? 'local_simulated' : 'unavailable',
      queues: queues.filter((q) => q.channel_id === ch.id && queueVisible(p, q.id)).map((q) => ({ id: q.id, name: q.name })),
    }))
    .filter((ch) => ch.queues.length > 0);
  const open = f.contact_id ? await openConversationOfContact(c, p, f.contact_id, visibility) : null;
  const blocked = startBlock(f, open) ??
    (usable.some((ch) => ch.availability === 'local_simulated') ? null : 'channel_unavailable');
  return {
    flow: { id: f.id, title: f.title, status: f.status, version: f.version, contact: f.contact_id ? { id: f.contact_id, name: f.contact_name } : null },
    channels: usable,
    // Template WhatsApp: não há catálogo de templates aprovados no runtime local. Nenhum template é escolhido ou enviado.
    template: { status: 'indisponivel', message: 'Nenhum template WhatsApp aprovado configurado neste ambiente.' },
    // Janela (CONV-03) e consentimento: sem fonte persistida no runtime; não são classificados.
    window: { status: 'nao_verificada' },
    consent: { status: 'nao_verificado' },
    openConversation: open ? { id: open.visible ? open.id : null, queueName: open.visible ? open.queueName : null, assignedTo: open.assignedTo, visible: open.visible } : null,
    canStart: blocked === null,
    blockedReason: blocked,
  };
}

/** Motivo de bloqueio do início (ordem fixa: flow encerrado, sem contato, conversa aberta do contato). */
function startBlock(f: Row, open: unknown): string | null {
  if (f.status !== 'open') return 'flow_closed';
  if (!f.contact_id) return 'flow_without_contact';
  if (open) return 'conversation_in_progress';
  return null;
}

interface StartInput { channelId: string; queueId: string; key: string }

async function startConversation(
  c: Client, p: Principal, f: Row, input: StartInput, visibility: Deps['visibility'], cfg: StartConfig,
) {
  // Idempotência: o bloqueio do flow (FOR UPDATE) serializa duplo clique e retry; a chave da organização confirma a repetição.
  const prior = (await c.query<Row>(
    `SELECT s.flow_id, s.conversation_id, s.actor_user_id FROM public.flow_conversation_starts s
     WHERE s.organization_id = $1 AND s.idempotency_key = $2`, [p.orgId, input.key])).rows[0];
  if (prior) {
    if (prior.flow_id !== f.id || prior.actor_user_id !== p.userId) conflict('idempotency_conflict', 'Chave de início já usada em outra operação');
    return { ...(await startView(c, p, prior.conversation_id)), replayed: true };
  }
  const blocked = startBlock(f, null);
  if (blocked === 'flow_closed') conflict('flow_closed', 'Flow encerrado não inicia conversa');
  if (blocked === 'flow_without_contact') conflict('flow_without_contact', 'Vincule um contato ao flow antes de iniciar conversa');

  const contactId = f.contact_id as string;
  const open = await openConversationOfContact(c, p, contactId, visibility);
  if (open) {
    throw new HttpError(409, 'conversation_in_progress',
      'Este contato já tem atendimento em andamento', {
        conversationId: open.visible ? open.id : null,
        queueName: open.visible ? open.queueName : null,
        assignedTo: open.assignedTo,
        visible: open.visible,
        options: open.visible ? ['open_existing'] : ['request_transfer_or_supervisor'],
      });
  }

  // A fila precisa estar ativa e visível no canal local simulado.
  const ch = (await c.query<Row>('SELECT id, name, provider, connection_state FROM public.channels WHERE organization_id = $1 AND id = $2',
    [p.orgId, input.channelId])).rows[0];
  const q = (await c.query<Row>('SELECT id, name, channel_id, active FROM public.queues WHERE organization_id = $1 AND id = $2',
    [p.orgId, input.queueId])).rows[0];
  if (!ch || !channelVisible(p, ch.id) || !q || q.channel_id !== ch.id || !q.active || !queueVisible(p, q.id)) {
    conflict('route_unavailable', 'Canal ou fila indisponível para este usuário');
  }
  if (!localChannelAvailable(ch, cfg)) conflict('channel_unavailable', 'Canal local simulado indisponível neste ambiente');

  let conversationId: string;
  try {
    conversationId = (await c.query<{ id: string }>(
      `INSERT INTO public.conversations
         (organization_id, contact_id, channel_id, queue_id, status, assigned_user_id, opened_at, accepted_at, origin_flow_id)
       VALUES ($1, $2, $3, $4, 'em_atendimento', $5, now(), now(), $6)
       RETURNING id`,
      [p.orgId, contactId, ch.id, q.id, p.userId, f.id])).rows[0].id;
  } catch (err) {
    // Corrida com outro início para o mesmo contato: o índice de conversa aberta vence; a transação inteira volta.
    if ((err as { code?: string }).code === '23505') {
      throw new HttpError(409, 'conversation_in_progress', 'Este contato já tem atendimento em andamento');
    }
    throw err;
  }
  await c.query(
    `INSERT INTO public.conversation_events (organization_id, conversation_id, kind, actor_user_id, label)
     VALUES ($1, $2, 'aberta', $3, 'Conversa aberta'), ($1, $2, 'iniciada_flow', $3, 'Conversa iniciada a partir de um Flow')`,
    [p.orgId, conversationId, p.userId]);
  try {
    await c.query(
      `INSERT INTO public.flow_conversation_starts
         (organization_id, flow_id, conversation_id, actor_user_id, channel_id, queue_id, idempotency_key)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [p.orgId, f.id, conversationId, p.userId, ch.id, q.id, input.key]);
  } catch (err) {
    if ((err as { code?: string }).code === '23505') conflict('idempotency_conflict', 'Chave de início já usada em outra operação');
    throw err;
  }
  await timeline(c, p, { type: 'conversation_started', flow: f.id, conversation: conversationId });
  await audited(c, p, 'flow_conversation_started', 'flow', f.id, { conversationId });
  return { ...(await startView(c, p, conversationId)), replayed: false };
}

/** Resposta do início: protocolo, origem e o que NÃO foi feito (envio, janela e consentimento). */
async function startView(c: Client, p: Principal, conversationId: string) {
  const r = (await c.query<Row>(
    `SELECT c.id, c.status, c.assigned_user_id, c.origin_flow_id, q.id AS queue_id, q.name AS queue_name,
            ch.id AS channel_id, ch.name AS channel_name, f.title AS flow_title
     FROM public.conversations c
     JOIN public.queues q ON q.id = c.queue_id
     JOIN public.channels ch ON ch.id = c.channel_id
     JOIN public.flows f ON f.id = c.origin_flow_id AND f.organization_id = c.organization_id
     WHERE c.organization_id = $1 AND c.id = $2`, [p.orgId, conversationId])).rows[0];
  if (!r) notFound();
  return {
    conversation: {
      id: r.id, status: r.status, assignedToMe: r.assigned_user_id === p.userId,
      queue: { id: r.queue_id, name: r.queue_name }, channel: { id: r.channel_id, name: r.channel_name },
    },
    origin: { type: 'flow', flowId: r.origin_flow_id, flowTitle: r.flow_title, label: `Conversa iniciada a partir do flow ${r.flow_title}` },
    // Nada foi enviado: o template e a mensagem dependem de canal conectado (provedor não autorizado neste ambiente).
    send: { status: 'aguardando_canal', message: 'Aguardando canal conectado/envio não disponível neste ambiente' },
    window: { status: 'nao_verificada' },
    consent: { status: 'nao_verificado' },
  };
}

/** Origem da conversa para o detalhe em Atendimento: título só com flow.view e flow visível ao ator. */
export async function conversationOriginView(c: Client, p: Principal, flowId: string | null): Promise<Record<string, unknown> | null> {
  if (!flowId) return null;
  if (!has(p, 'flow.view')) return { type: 'flow', flowId: null, flowTitle: null };
  const P = new Params();
  const orgRef = P.add(p.orgId);
  const idRef = P.add(flowId);
  const vis = visibleSql(widestScope(p), 'f', p.userId, P);
  const row = (await c.query<Row>(
    `SELECT f.id, f.title FROM public.flows f WHERE f.organization_id = ${orgRef} AND f.id = ${idRef}::uuid AND ${vis}`, P.values)).rows[0];
  if (!row) return { type: 'flow', flowId: null, flowTitle: null };
  return { type: 'flow', flowId: row.id, flowTitle: row.title };
}

export { ROLES_BY_KIND, REQUIRED_ROLES, checklistExempt, bucketBounds };
