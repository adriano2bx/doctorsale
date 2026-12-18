/**
 * Fila local Meus E-mails (EML-01, EML-06, EML-07, EML-08). Fatia provider-neutral, sem caixa real.
 * Contrato: docs/contracts/LOCAL-EMAIL-QUEUE.md. Migração: migrations/0043_email_queue.sql.
 *
 * Escopo: só a caixa individual do próprio usuário (dono). Não usa visibilidade de canal nem de fila porque
 * e-mail ainda não é canal no modelo aprovado. Itens de outros usuários nunca são lidos (PRM-R3 não promovida).
 * Permissões: conv.view para leitura e marcação de lido; conv.close para encerramento. Nenhuma chave nova.
 *
 * Ordem em toda rota: requireAuth (401) → permissão (403) → validação de parâmetros e corpo (400) → tenant →
 * dono da caixa (404 genérico, sem revelar existência). Nenhuma leitura de negócio ocorre antes da autorização.
 *
 * Entrada sintética: insertEmailFixture() é mecanismo exclusivo de teste local. Não há rota pública de simulação.
 * Logs e auditoria nunca recebem assunto, endereço, corpo ou nome de contato.
 */
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type pg from 'pg';
import { audit } from './audit.js';
import { contactVisibilitySql, loadUserAccess, lockUserAccessForWrite } from './access-scope.js';
import { HttpError, withTenant } from './db.js';
import type { ContactView, Permission } from './permissions.js';
import type { Principal } from './app.js';

interface Deps {
  pool: pg.Pool;
  requireAuth: (req: FastifyRequest) => Promise<Principal>;
  need: (p: Principal, perm: Permission) => void;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VIEWS = ['recebidos', 'enviados', 'encerrados'] as const;
const READ_FILTERS = ['todos', 'nao_lidos', 'lidos'] as const;
const LIST_LIMIT = 100;
/** Tamanho máximo da busca por texto (EML-15), depois de normalizar espaços. */
export const SEARCH_MAX_LENGTH = 200;

type View = (typeof VIEWS)[number];
type ReadFilter = (typeof READ_FILTERS)[number];

function bad(message: string): never {
  throw new HttpError(400, 'validation_error', message);
}

function notFound(): never {
  throw new HttpError(404, 'not_found', 'Recurso não encontrado');
}

function uuidParam(value: unknown): string {
  if (typeof value !== 'string' || !UUID.test(value)) notFound();
  return value;
}

function uuidBody(value: unknown, message: string): string {
  if (typeof value !== 'string' || !UUID.test(value)) bad(message);
  return value;
}

/** Leitura escalar de query: repetida ou em forma de lista é inválida; ausente vira undefined. */
function queryScalar(query: Record<string, unknown>, key: string): string | undefined {
  const v = query[key];
  if (v === undefined) return undefined;
  if (typeof v !== 'string') bad(`Parâmetro inválido (${key})`);
  return v;
}

/**
 * Busca por texto (EML-15): normaliza espaços (trim e colapso de sequências em um espaço). Vazio equivale a sem busca.
 * Rejeita não-texto, caracteres de controle e mais de 200 caracteres. Nunca devolve nem registra o valor.
 */
export function parseSearchQuery(raw: unknown): string | null {
  if (raw === undefined) return null;
  if (typeof raw !== 'string') bad('Parâmetro inválido (q)');
  const q = raw.replace(/\s+/g, ' ').trim();
  if (q === '') return null;
  if (/[\u0000-\u001f\u007f]/.test(q)) bad('Busca contém caracteres inválidos');
  if (Array.from(q).length > SEARCH_MAX_LENGTH) bad(`Busca com no máximo ${SEARCH_MAX_LENGTH} caracteres`);
  return q;
}

/** Padrão ILIKE: `%`, `_` e `\` do texto viram literais (escapados com barra invertida, ESCAPE '\'). */
export function searchLikePattern(q: string): string {
  return `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

/**
 * Cláusula de busca por texto (EML-15 / MK-83). Campos: assunto, remetente (endereço), texto do item, respostas da
 * thread, nome das tags vinculadas e nome do contato. Sem diferenciação de maiúsculas (ILIKE, ESCAPE '\').
 *
 * Contato (regra determinística, EML-02 e CTT-06): só entra com contact.read; o endereço do item casa com
 * contacts.email_norm da MESMA organização; e só casa se o endereço tiver um único contato na organização. Endereço
 * duplicado (e-mail coletivo ou dois contatos) não gera correspondência de nome: assim a busca não revela qual contato
 * existe atrás de um endereço ambíguo. Sem contact.read, a consulta a contacts nem é montada.
 *
 * `patternRef` é o placeholder do padrão já escapado (searchLikePattern). Nenhum valor do usuário entra no SQL.
 */
export function searchClause(patternRef: string, canReadContacts: boolean, contactView: ContactView): string {
  const like = `ILIKE ${patternRef} ESCAPE '\\'`;
  const parts = [
    `i.subject ${like}`,
    `i.counterpart_address ${like}`,
    `i.body_text ${like}`,
    `EXISTS (SELECT 1 FROM public.email_thread_messages m
              WHERE m.organization_id = i.organization_id AND m.item_id = i.id AND m.body_text ${like})`,
    `EXISTS (SELECT 1 FROM public.email_item_tags it JOIN public.tags t ON t.id = it.tag_id AND t.organization_id = it.organization_id
              WHERE it.organization_id = i.organization_id AND it.item_id = i.id AND t.name ${like})`,
  ];
  if (canReadContacts) {
    parts.push(`EXISTS (SELECT 1 FROM public.contacts c
              WHERE c.organization_id = i.organization_id AND ${contactVisibilitySql('c', contactView, 1, 2)}
                AND c.email_norm = lower(i.counterpart_address) AND c.full_name ${like}
                AND NOT EXISTS (SELECT 1 FROM public.contacts d
                                WHERE d.organization_id = c.organization_id AND d.email_norm = c.email_norm AND d.id <> c.id))`);
  }
  return `(${parts.join(' OR ')})`;
}

/** Permissão + escopo de visão. Sem conv.view ou com visão "Sem acesso", nenhum dado é lido. */
function needMailbox(p: Principal, perm: Permission, need: Deps['need']): void {
  need(p, perm);
  if (p.conversationView === 'none') throw new HttpError(403, 'forbidden', 'Permissão insuficiente');
}

async function lockAndReloadMailboxAccess(c: pg.PoolClient, p: Principal, permission: Permission, need: Deps['need']): Promise<Principal> {
  await lockUserAccessForWrite(c, p.orgId);
  const access = await loadUserAccess(c, p.userId);
  if (!access?.userActive) throw new HttpError(401, 'unauthenticated', 'Sessão inválida');
  if (!access.profileActive) throw new HttpError(403, 'forbidden', 'Permissão insuficiente');
  const current: Principal = {
    ...p,
    profile: { ...p.profile, isMaster: access.isMaster },
    conversationView: access.conversationView,
    permissions: access.permissions,
    channelIds: access.channels.map((channel) => channel.id),
    queueIds: access.queues.map((queue) => queue.id),
    scope: { channels: access.channels, queues: access.queues },
  };
  needMailbox(current, permission, need);
  return current;
}

/** Cláusula de dono: a caixa do item precisa pertencer ao usuário autenticado, ativa, na mesma organização. */
function ownerSql(userRef: string, orgRef: string): string {
  return `a.owner_user_id = ${userRef} AND a.active AND a.organization_id = ${orgRef}`;
}

export function registerEmailQueueRoutes(app: FastifyInstance, deps: Deps): void {
  const { pool, requireAuth, need } = deps;

  // Motivos de encerramento do canal e-mail (somente ativos).
  app.get('/api/email/close-reasons', async (req) => {
    const p = await requireAuth(req);
    needMailbox(p, 'conv.view', need);
    const rows = await withTenant(pool, p.orgId, async (c) => {
      const current = await lockAndReloadMailboxAccess(c, p, 'conv.view', need);
      return (await c.query<{ id: string; name: string }>(
        'SELECT id, name FROM public.email_close_reasons WHERE active AND organization_id = $1 ORDER BY name',
        [current.orgId])).rows;
    });
    return { items: rows };
  });

  // Tags de e-mail (somente tipo 'email', ativas). Tags de outros canais nunca aparecem aqui.
  app.get('/api/email/tags', async (req) => {
    const p = await requireAuth(req);
    needMailbox(p, 'conv.view', need);
    const rows = await withTenant(pool, p.orgId, async (c) => {
      const current = await lockAndReloadMailboxAccess(c, p, 'conv.view', need);
      return (await c.query<{ id: string; name: string }>(
        `SELECT id, name FROM public.tags
         WHERE organization_id = $1 AND tag_type = 'email' AND active ORDER BY name`, [current.orgId])).rows;
    });
    return { items: rows };
  });

  // Fila: Recebidos / Enviados / Encerrados, com filtro de lido e tag. Só a caixa do próprio usuário.
  app.get('/api/email/queue', async (req) => {
    const p = await requireAuth(req);
    needMailbox(p, 'conv.view', need);
    const query = req.query as Record<string, unknown>;
    const view = (queryScalar(query, 'view') ?? 'recebidos') as View;
    if (!(VIEWS as readonly string[]).includes(view)) bad('Visão inválida');
    const read = (queryScalar(query, 'read') ?? 'todos') as ReadFilter;
    if (!(READ_FILTERS as readonly string[]).includes(read)) bad('Filtro de leitura inválido');
    const tagRaw = queryScalar(query, 'tagId');
    const tagId = tagRaw === undefined || tagRaw === '' ? null : uuidBody(tagRaw, 'Tag inválida');

    const viewSql: Record<View, string> = {
      recebidos: "i.direction = 'recebido' AND i.state = 'aberto'",
      enviados: "i.direction = 'enviado'",
      encerrados: "i.state = 'encerrado'",
    };
    // O filtro de lido só se aplica a recebidos (enviados não têm estado de leitura pelo destinatário).
    const readSql = view === 'recebidos' && read === 'nao_lidos' ? ' AND i.read_at IS NULL'
      : view === 'recebidos' && read === 'lidos' ? ' AND i.read_at IS NOT NULL' : '';
    const tagSql = tagId ? ' AND EXISTS (SELECT 1 FROM public.email_item_tags it WHERE it.item_id = i.id AND it.tag_id = $3::uuid)' : '';
    // Busca (EML-15 / MK-83): aplicada antes de LIMIT e das contagens. O padrão vai como parâmetro, nunca concatenado.
    const q = parseSearchQuery(queryScalar(query, 'q'));

    return withTenant(pool, p.orgId, async (c) => {
      const current = await lockAndReloadMailboxAccess(c, p, 'conv.view', need);
      const params: unknown[] = [current.orgId, current.userId];
      if (tagId) params.push(tagId);
      const canReadContacts = current.permissions.has('contact.read');
      if (q !== null) params.push(searchLikePattern(q));
      const searchWhere = q !== null ? ` AND ${searchClause(`$${params.length}`, canReadContacts, current.contactView)}` : '';
      // Contagens usam o mesmo filtro de busca (parâmetro $3); tag e visão não entram nas contagens, como antes.
      const countSearchWhere = q !== null ? ` AND ${searchClause('$3', canReadContacts, current.contactView)}` : '';
      const countParams = q !== null ? [current.orgId, current.userId, searchLikePattern(q)] : [current.orgId, current.userId];
      const rows = (await c.query(
        `SELECT i.id, i.direction, i.subject, i.counterpart_address, i.occurred_at, i.read_at, i.state, i.closed_at, i.version,
                r.id AS reason_id, r.name AS reason_name,
                COALESCE((SELECT json_agg(json_build_object('id', t.id, 'name', t.name) ORDER BY t.name)
                          FROM public.email_item_tags it JOIN public.tags t ON t.id = it.tag_id
                          WHERE it.item_id = i.id), '[]'::json) AS tags
         FROM public.email_items i
         JOIN public.email_accounts a ON a.id = i.account_id AND a.organization_id = i.organization_id
         LEFT JOIN public.email_close_reasons r ON r.id = i.close_reason_id AND r.organization_id = i.organization_id
         WHERE i.organization_id = $1 AND ${ownerSql('$2::uuid', '$1::uuid')}
           AND ${viewSql[view]}${readSql}${tagSql}${searchWhere}
         ORDER BY i.occurred_at DESC, i.id DESC LIMIT ${LIST_LIMIT}`, params)).rows;
      const counts = (await c.query(
        `SELECT count(*) FILTER (WHERE i.direction = 'recebido' AND i.state = 'aberto') AS recebidos,
                count(*) FILTER (WHERE i.direction = 'recebido' AND i.state = 'aberto' AND i.read_at IS NULL) AS nao_lidos,
                count(*) FILTER (WHERE i.direction = 'enviado') AS enviados,
                count(*) FILTER (WHERE i.state = 'encerrado') AS encerrados
         FROM public.email_items i
         JOIN public.email_accounts a ON a.id = i.account_id AND a.organization_id = i.organization_id
         WHERE i.organization_id = $1 AND ${ownerSql('$2::uuid', '$1::uuid')}${countSearchWhere}`,
        countParams)).rows[0] as Record<string, string>;
      return {
        view, read: view === 'recebidos' ? read : 'todos',
        counts: {
          recebidos: Number(counts.recebidos), naoLidos: Number(counts.nao_lidos),
          enviados: Number(counts.enviados), encerrados: Number(counts.encerrados),
        },
        items: rows.map(listItem),
      };
    });
  });

  // Detalhe: corpo e histórico de encerramento. Item de outro usuário ou de outra organização = 404.
  app.get('/api/email/items/:id', async (req) => {
    const p = await requireAuth(req);
    needMailbox(p, 'conv.view', need);
    const id = uuidParam((req.params as Record<string, string>).id);
    return withTenant(pool, p.orgId, async (c) => {
      const current = await lockAndReloadMailboxAccess(c, p, 'conv.view', need);
      const row = (await c.query(
        `SELECT i.id, i.direction, i.subject, i.counterpart_address, i.body_text, i.occurred_at, i.read_at, i.state,
                i.closed_at, i.version, r.id AS reason_id, r.name AS reason_name,
                COALESCE((SELECT json_agg(json_build_object('id', t.id, 'name', t.name) ORDER BY t.name)
                          FROM public.email_item_tags it JOIN public.tags t ON t.id = it.tag_id
                          WHERE it.item_id = i.id), '[]'::json) AS tags
         FROM public.email_items i
         JOIN public.email_accounts a ON a.id = i.account_id AND a.organization_id = i.organization_id
         LEFT JOIN public.email_close_reasons r ON r.id = i.close_reason_id AND r.organization_id = i.organization_id
         WHERE i.id = $1 AND i.organization_id = $2 AND ${ownerSql('$3::uuid', '$2::uuid')}`,
        [id, current.orgId, current.userId])).rows[0];
      if (!row) notFound();
      return { ...listItem(row), body: row.body_text };
    });
  });

  // Marcar lido/não lido (EML-01). Só recebidos abertos: histórico de encerrados não muda.
  app.patch('/api/email/items/:id/read', async (req) => {
    const p = await requireAuth(req);
    needMailbox(p, 'conv.view', need);
    const id = uuidParam((req.params as Record<string, string>).id);
    const body = (req.body ?? {}) as Record<string, unknown>;
    if (typeof body.read !== 'boolean') bad('Informe read como verdadeiro ou falso');
    return withTenant(pool, p.orgId, async (c) => {
      await lockAndReloadMailboxAccess(c, p, 'conv.view', need);
      const row = (await c.query<{ direction: string; state: string }>(
        `SELECT i.direction, i.state FROM public.email_items i
         JOIN public.email_accounts a ON a.id = i.account_id AND a.organization_id = i.organization_id
         WHERE i.id = $1 AND i.organization_id = $2 AND ${ownerSql('$3::uuid', '$2::uuid')}
         FOR UPDATE OF i`, [id, p.orgId, p.userId])).rows[0];
      if (!row) notFound();
      if (row.direction !== 'recebido' || row.state !== 'aberto') {
        throw new HttpError(409, 'email_item_not_open', 'Só e-mails recebidos e abertos podem mudar de estado de leitura');
      }
      const upd = await c.query<{ read_at: string | null }>(
        `UPDATE public.email_items SET read_at = CASE WHEN $1::boolean THEN COALESCE(read_at, now()) ELSE NULL END
         WHERE id = $2 AND organization_id = $3 RETURNING read_at`, [body.read, id, p.orgId]);
      return { id, read: upd.rows[0].read_at !== null, readAt: upd.rows[0].read_at };
    });
  });

  // Encerrar (EML-06): motivo ativo do canal e-mail + tag de e-mail ativa, histórico persistido, transição única.
  app.post('/api/email/items/:id/close', async (req) => {
    const p = await requireAuth(req);
    need(p, 'conv.close');
    if (p.conversationView === 'none') throw new HttpError(403, 'forbidden', 'Permissão insuficiente');
    const id = uuidParam((req.params as Record<string, string>).id);
    const body = (req.body ?? {}) as Record<string, unknown>;
    const reasonId = uuidBody(body.reasonId, 'Informe o motivo de encerramento');
    const tagId = uuidBody(body.tagId, 'Informe a tag de e-mail do encerramento');
    if (body.version !== undefined && (!Number.isInteger(body.version) || (body.version as number) < 1)) {
      bad('Versão inválida');
    }
    const expectedVersion = body.version === undefined ? null : (body.version as number);

    return withTenant(pool, p.orgId, async (c) => {
      const current = await lockAndReloadMailboxAccess(c, p, 'conv.close', need);
      const item = (await c.query<{ direction: string; state: string; version: number }>(
        `SELECT i.direction, i.state, i.version FROM public.email_items i
         JOIN public.email_accounts a ON a.id = i.account_id AND a.organization_id = i.organization_id
         WHERE i.id = $1 AND i.organization_id = $2 AND ${ownerSql('$3::uuid', '$2::uuid')}
         FOR UPDATE OF i`, [id, p.orgId, current.userId])).rows[0];
      if (!item) notFound();
      if (item.direction !== 'recebido' || item.state !== 'aberto') {
        throw new HttpError(409, 'email_item_not_open', 'Só e-mails recebidos e abertos podem ser encerrados');
      }
      if (expectedVersion !== null && expectedVersion !== item.version) {
        throw new HttpError(409, 'version_conflict', 'O e-mail foi alterado. Atualize a fila e tente de novo');
      }
      const reason = (await c.query(
        'SELECT 1 FROM public.email_close_reasons WHERE id = $1 AND organization_id = $2 AND active', [reasonId, p.orgId])).rowCount;
      if (!reason) throw new HttpError(400, 'reason_required', 'Motivo inválido ou inativo');
      const tag = (await c.query(
        `SELECT 1 FROM public.tags WHERE id = $1 AND organization_id = $2 AND tag_type = 'email' AND active`,
        [tagId, p.orgId])).rowCount;
      if (!tag) throw new HttpError(400, 'tag_required', 'Tag inválida para o canal e-mail');

      const upd = await c.query<{ version: number }>(
        `UPDATE public.email_items SET state = 'encerrado', close_reason_id = $3, closed_at = now(),
                closed_by_user_id = $4, version = version + 1
         WHERE id = $1 AND organization_id = $2 RETURNING version`, [id, p.orgId, reasonId, current.userId]);
      await c.query(
        `INSERT INTO public.email_item_tags (organization_id, item_id, tag_id, applied_by_user_id)
         VALUES ($1, $2, $3, $4)`, [p.orgId, id, tagId, current.userId]);
      await c.query(
        `INSERT INTO public.email_item_events (organization_id, item_id, kind, actor_user_id, close_reason_id, tag_id)
         VALUES ($1, $2, 'encerrado', $3, $4, $5)`, [p.orgId, id, current.userId, reasonId, tagId]);
      await audit(c, { orgId: p.orgId, actorId: current.userId, action: 'email_item_closed', objectType: 'email_item', objectId: id,
        detail: { reasonId } });
      return { id, state: 'encerrado', version: upd.rows[0].version, closeReason: { id: reasonId }, tagId };
    });
  });
}

function listItem(r: Record<string, unknown>) {
  return {
    id: r.id,
    direction: r.direction,
    subject: r.subject,
    counterpartAddress: r.counterpart_address,
    occurredAt: r.occurred_at,
    readAt: r.read_at ?? null,
    read: r.read_at !== null && r.read_at !== undefined,
    state: r.state,
    closedAt: r.closed_at ?? null,
    version: r.version,
    closeReason: r.reason_id ? { id: r.reason_id, name: r.reason_name } : null,
    tags: r.tags ?? [],
  };
}

export interface EmailFixtureInput {
  orgId: string;
  ownerUserId: string;
  address: string;
  direction: 'recebido' | 'enviado';
  subject: string;
  counterpartAddress: string;
  bodyText: string;
  /** Recebido já lido (somente fixture; a leitura real acontece pela API). */
  read?: boolean;
}

/**
 * Entrada sintética para teste local. Recusa produção e modo customer. Só deve ser chamada por scripts de teste com papel de migração.
 * Não há rota HTTP que chame esta função.
 */
export async function insertEmailFixture(db: pg.ClientBase | pg.Pool, input: EmailFixtureInput, env: NodeJS.ProcessEnv = process.env): Promise<string> {
  if (env.NODE_ENV === 'production') throw new Error('Fixture de e-mail não pode executar em produção');
  if (env.DOCTORSALE_DEPLOYMENT_MODE === 'customer') throw new Error('Fixture de e-mail não pode executar no modo customer');
  const account = await db.query<{ id: string }>(
    `INSERT INTO public.email_accounts (organization_id, owner_user_id, address)
     VALUES ($1, $2, $3)
     ON CONFLICT (organization_id, owner_user_id) DO UPDATE SET address = EXCLUDED.address
     RETURNING id`, [input.orgId, input.ownerUserId, input.address]);
  const item = await db.query<{ id: string }>(
    `INSERT INTO public.email_items (organization_id, account_id, direction, subject, counterpart_address, body_text, read_at)
     VALUES ($1, $2, $3, $4, $5, $6, CASE WHEN $7::boolean THEN now() ELSE NULL END) RETURNING id`,
    [input.orgId, account.rows[0].id, input.direction, input.subject, input.counterpartAddress, input.bodyText, input.read === true]);
  return item.rows[0].id;
}
