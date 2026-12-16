/**
 * Chat interno local (CHT-01): conversa direta 1:1 em texto, persistente, sem edição nem exclusão.
 * Desenho: artifacts/coordination/production-loop-20261209/specs/chat-internal-design.md (§4 a §6).
 * Decisões: docs/architecture/DECISIONS-DELEGATED-2026-12-08.md (aditivo Chat Interno, 2026-12-09).
 * Contrato: docs/contracts/LOCAL-INTERNAL-CHAT.md.
 *
 * Ordem em toda rota: requireAuth (401) → conv.chat (403) → validação de parâmetros e corpo (400)
 * → tenant → par elegível (404). Nenhuma leitura de negócio ocorre antes da autorização.
 * Logs e auditoria nunca recebem corpo de mensagem, nome de participante ou identificador do par.
 */
import { createHash } from 'node:crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type pg from 'pg';
import { audit } from './audit.js';
import { HttpError, withTenant } from './db.js';
import { loadUserAccess, lockUserAccessForWrite } from './access-scope.js';
import type { Permission } from './permissions.js';
import type { Principal } from './app.js';

interface Deps {
  pool: pg.Pool;
  requireAuth: (req: FastifyRequest) => Promise<Principal>;
  need: (p: Principal, perm: Permission) => void;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const BODY_MAX = 2000;
const LIMIT_DEFAULT = 50;
const LIMIT_MAX = 100;
// Timestamp com microssegundos em UTC (formato produzido por to_char no SQL). Date do JS perde precisão.
const TS_TEXT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/;

interface MessageRecord {
  id: string;
  author_user_id: string;
  body: string;
  created_at: Date;
}
interface MessageListRow extends MessageRecord {
  thread_id: string;
  cursor_t: string;
}
interface MessageInsertRow extends MessageRecord {
  thread_id: string;
}

function invalid(message: string): never {
  throw new HttpError(400, 'validation_error', message);
}

/** Par canônico em minúsculas: a mesma conversa, qualquer que seja a ordem dos ids. */
function pairKey(a: string, b: string): string {
  return [a.toLowerCase(), b.toLowerCase()].sort().join('|');
}

function parsePeer(raw: unknown, actorId: string): string {
  if (typeof raw !== 'string' || !UUID.test(raw)) invalid('Participante inválido');
  const peer = raw.toLowerCase();
  if (peer === actorId.toLowerCase()) invalid('Não é possível conversar com você mesmo');
  return peer;
}

/** Parâmetro repetido (array) ou não textual é erro 400. */
function single(value: unknown, field: string): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'string') invalid(`Parâmetro ${field} repetido ou inválido`);
  return value;
}

function parseLimit(raw: string | undefined): number {
  if (raw === undefined) return LIMIT_DEFAULT;
  if (!/^\d{1,3}$/.test(raw)) invalid('limit deve ser um inteiro de 1 a 100');
  const n = Number(raw);
  if (n < 1 || n > LIMIT_MAX) invalid('limit deve ser um inteiro de 1 a 100');
  return n;
}

function cursorTag(pair: string, t: string, id: string): string {
  return createHash('sha256').update(`internal-chat-cursor|${pair}|${t}|${id.toLowerCase()}`).digest('hex').slice(0, 16);
}

/** Cursor opaco: base64url de {t, i, s}. `s` é checksum público ligado ao par; detecta alteração acidental, não adulteração deliberada. */
function encodeCursor(pair: string, t: string, id: string): string {
  return Buffer.from(JSON.stringify({ t, i: id, s: cursorTag(pair, t, id) }), 'utf8').toString('base64url');
}

function decodeCursor(raw: string, pair: string): { t: string; i: string } {
  const json = Buffer.from(raw, 'base64url').toString('utf8');
  if (Buffer.from(json, 'utf8').toString('base64url') !== raw) invalid('cursor inválido');
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    return invalid('cursor inválido');
  }
  if (!data || typeof data !== 'object' || Array.isArray(data) || Object.keys(data).length !== 3) invalid('cursor inválido');
  const { t, i, s } = data as Record<string, unknown>;
  if (typeof t !== 'string' || typeof i !== 'string' || typeof s !== 'string') invalid('cursor inválido');
  if (!TS_TEXT.test(t) || !UUID.test(i) || s !== cursorTag(pair, t, i)) invalid('cursor inválido');
  return { t, i: i.toLowerCase() };
}

async function lockAndReloadChatAccess(c: pg.PoolClient, p: Principal, need: Deps['need']): Promise<Principal> {
  await lockUserAccessForWrite(c, p.orgId);
  const access = await loadUserAccess(c, p.userId);
  if (!access?.userActive) throw new HttpError(401, 'unauthenticated', 'Sessão inválida');
  if (!access.profileActive) throw new HttpError(403, 'forbidden', 'Permissão insuficiente');
  const current: Principal = { ...p, profile: { ...p.profile, isMaster: access.isMaster }, permissions: access.permissions };
  need(current, 'conv.chat');
  return current;
}

/** Corpo de envio: exatamente { clientMessageId, body }. Texto é validado após trim. */
function parseSend(raw: unknown): { clientMessageId: string; body: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) invalid('Corpo inválido');
  const keys = Object.keys(raw).sort();
  if (keys.length !== 2 || keys[0] !== 'body' || keys[1] !== 'clientMessageId') {
    invalid('Corpo deve conter somente clientMessageId e body');
  }
  const { clientMessageId, body } = raw as Record<string, unknown>;
  if (typeof clientMessageId !== 'string' || !UUID.test(clientMessageId)) invalid('clientMessageId inválido');
  // NUL e surrogates isolados não são armazenáveis em UTF-8 no PostgreSQL.
  const loneSurrogate = /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/;
  if (typeof body !== 'string' || body.includes('\u0000') || loneSurrogate.test(body)) invalid('Mensagem inválida');
  const text = body.trim();
  const length = [...text].length;
  if (length < 1 || length > BODY_MAX) invalid('A mensagem deve ter de 1 a 2000 caracteres');
  return { clientMessageId: clientMessageId.toLowerCase(), body: text };
}

function toMessage(row: MessageRecord, actorId: string) {
  return {
    id: row.id,
    authorUserId: row.author_user_id,
    body: row.body,
    createdAt: row.created_at.toISOString(),
    own: row.author_user_id === actorId,
  };
}

/** Participante elegível: mesmo tenant, usuário e perfil ativos, com conv.chat, diferente do ator. */
const ELIGIBLE_SQL = `
  SELECT u.id FROM public.users u
  JOIN public.access_profiles p ON p.id = u.profile_id AND p.organization_id = u.organization_id
  JOIN public.access_profile_permissions ap
    ON ap.profile_id = p.id AND ap.organization_id = p.organization_id AND ap.permission = 'conv.chat'
  WHERE u.organization_id = $1 AND u.status = 'ativo' AND p.active AND u.id = $2::uuid AND u.id <> $3::uuid`;

async function requireEligiblePeer(c: pg.PoolClient, orgId: string, peer: string, actor: string): Promise<void> {
  const row = (await c.query(ELIGIBLE_SQL, [orgId, peer, actor])).rows[0];
  // Inexistente, de outro tenant, inativo, sem perfil ativo ou sem conv.chat: mesma resposta.
  if (!row) throw new HttpError(404, 'not_found', 'Participante não encontrado');
}

const THREAD_INSERT_SQL = `
  INSERT INTO public.internal_chat_threads (organization_id, user_low_id, user_high_id)
  VALUES ($1, LEAST($2::uuid, $3::uuid), GREATEST($2::uuid, $3::uuid))
  ON CONFLICT (organization_id, user_low_id, user_high_id) DO NOTHING`;

const THREAD_SELECT_SQL = `
  SELECT id FROM public.internal_chat_threads
  WHERE organization_id = $1 AND user_low_id = LEAST($2::uuid, $3::uuid) AND user_high_id = GREATEST($2::uuid, $3::uuid)`;

const MESSAGE_INSERT_SQL = `
  INSERT INTO public.internal_chat_messages (organization_id, thread_id, author_user_id, client_message_id, body)
  VALUES ($1, $2, $3, $4, $5)
  ON CONFLICT (organization_id, author_user_id, client_message_id) DO NOTHING
  RETURNING id, thread_id, author_user_id, body, created_at`;

const MESSAGE_BY_CLIENT_ID_SQL = `
  SELECT id, thread_id, author_user_id, body, created_at FROM public.internal_chat_messages
  WHERE organization_id = $1 AND author_user_id = $2 AND client_message_id = $3`;

const PARTICIPANTS_SQL = `
  SELECT u.id, u.full_name AS name FROM public.users u
  JOIN public.access_profiles p ON p.id = u.profile_id AND p.organization_id = u.organization_id
  JOIN public.access_profile_permissions ap
    ON ap.profile_id = p.id AND ap.organization_id = p.organization_id AND ap.permission = 'conv.chat'
  WHERE u.organization_id = $1 AND u.status = 'ativo' AND p.active AND u.id <> $2::uuid
  ORDER BY u.full_name, u.id`;

// Mensagens somente da thread do par: o ator nunca lê conversas de terceiros, nem Master ou supervisor.
const MESSAGES_BASE_SQL = `
  SELECT m.id, m.thread_id, m.author_user_id, m.body, m.created_at,
         to_char(m.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS cursor_t
  FROM public.internal_chat_messages m
  JOIN public.internal_chat_threads t ON t.organization_id = m.organization_id AND t.id = m.thread_id
  WHERE m.organization_id = $1
    AND t.user_low_id = LEAST($2::uuid, $3::uuid) AND t.user_high_id = GREATEST($2::uuid, $3::uuid)`;

export function registerInternalChatRoutes(app: FastifyInstance, { pool, requireAuth, need }: Deps): void {
  app.get('/api/chat/participants', async (req) => {
    const p = await requireAuth(req);
    need(p, 'conv.chat');
    return withTenant(pool, p.orgId, async (c) => {
      const current = await lockAndReloadChatAccess(c, p, need);
      return { items: (await c.query<{ id: string; name: string }>(PARTICIPANTS_SQL, [p.orgId, current.userId])).rows
        .map((r) => ({ id: r.id, name: r.name })),
      };
    });
  });

  app.get('/api/chat/threads/:peerId/messages', async (req) => {
    const p = await requireAuth(req);
    need(p, 'conv.chat');
    const { peerId } = req.params as { peerId: string };
    const query = req.query as Record<string, unknown>;
    const peer = parsePeer(peerId, p.userId);
    const limit = parseLimit(single(query.limit, 'limit'));
    const rawCursor = single(query.cursor, 'cursor');
    const pair = pairKey(p.userId, peer);
    const cursor = rawCursor === undefined ? undefined : decodeCursor(rawCursor, pair);

    return withTenant(pool, p.orgId, async (c) => {
      const current = await lockAndReloadChatAccess(c, p, need);
      await requireEligiblePeer(c, p.orgId, peer, current.userId);
      const params: unknown[] = [p.orgId, current.userId, peer];
      let keyset = '';
      if (cursor) {
        params.push(cursor.t, cursor.i);
        keyset = 'AND (m.created_at, m.id) < ($4::timestamptz, $5::uuid)';
      }
      params.push(limit + 1);
      let rows: MessageListRow[];
      try {
        rows = (await c.query<MessageListRow>(
          `${MESSAGES_BASE_SQL} ${keyset} ORDER BY m.created_at DESC, m.id DESC LIMIT $${params.length}`, params,
        )).rows;
      } catch (err) {
        // Data inexistente dentro de um cursor com marca válida (não deveria ocorrer; tratada como cursor inválido).
        if (['22007', '22008'].includes((err as { code?: string }).code ?? '')) invalid('cursor inválido');
        throw err;
      }
      const page = rows.slice(0, limit);
      const last = page[page.length - 1];
      const nextCursor = rows.length > limit && last ? encodeCursor(pair, last.cursor_t, last.id) : null;
      return { items: page.map((r) => toMessage(r, current.userId)), nextCursor };
    });
  });

  app.post('/api/chat/threads/:peerId/messages', async (req, reply) => {
    const p = await requireAuth(req);
    need(p, 'conv.chat');
    const { peerId } = req.params as { peerId: string };
    const peer = parsePeer(peerId, p.userId);
    const input = parseSend(req.body);

    // A resposta só sai depois do COMMIT: withTenant desfaz tudo em caso de erro, inclusive a auditoria.
    const result = await withTenant(pool, p.orgId, async (c) => {
      const current = await lockAndReloadChatAccess(c, p, need);
      await requireEligiblePeer(c, p.orgId, peer, current.userId);
      await c.query(THREAD_INSERT_SQL, [p.orgId, current.userId, peer]);
      const threadId = (await c.query<{ id: string }>(THREAD_SELECT_SQL, [p.orgId, current.userId, peer])).rows[0].id;

      const inserted = (await c.query<MessageInsertRow>(MESSAGE_INSERT_SQL,
        [p.orgId, threadId, current.userId, input.clientMessageId, input.body])).rows[0];
      if (inserted) {
        await audit(c, {
          orgId: p.orgId,
          actorId: current.userId,
          action: 'internal_chat_message_sent',
          objectType: 'internal_chat_message',
          objectId: inserted.id,
          detail: {},
        });
        return { status: 201, message: toMessage(inserted, current.userId) };
      }

      // Repetição do mesmo ator com o mesmo clientMessageId: mesma mensagem apenas se mesmo par e mesmo corpo.
      const existing = (await c.query<MessageInsertRow>(MESSAGE_BY_CLIENT_ID_SQL,
        [p.orgId, current.userId, input.clientMessageId])).rows[0];
      if (!existing || existing.thread_id !== threadId || existing.body !== input.body) {
        throw new HttpError(409, 'idempotency_conflict', 'Este envio já foi registrado com outro conteúdo ou conversa');
      }
      return { status: 200, message: toMessage(existing, current.userId) };
    });
    return reply.code(result.status).send({ message: result.message });
  });
}
