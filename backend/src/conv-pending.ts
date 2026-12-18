/**
 * CONV-12 · Enviar conversa para pendentes (estado local, sem envio externo).
 * Contrato: docs/contracts/LOCAL-CONV-PENDING.md. Decisões: docs/architecture/DECISIONS-DELEGATED-2026-12-08.md (aditivo CONV-12).
 * Migração: backend/migrations/0054_conv_pending.sql.
 *
 * Regras:
 *  - Enviar: só o agente atribuído com a conversa em atendimento; escolha "agente" (só o remetente vê e retoma) ou
 *    "publica" (quem enxerga a conversa pela fila/canal/visão retoma); observação opcional e lembrete interno.
 *  - Permissão: conv.view para ler a aba; conv.transfer para enviar e retomar (decisão local; sem permissão nova).
 *  - Retomar: corrida resolvida por FOR UPDATE + condição de estado; um vence, o outro recebe 409.
 *    A retomada muda para em_atendimento com o retomador como responsável.
 *  - Janela de 24 h: uma mensagem de entrada nos últimos 24 h precisa existir; caso contrário a retomada é bloqueada
 *    com 409 window_closed. Nenhuma mensagem, template ou envio é criado.
 *  - Linha do tempo e auditoria: rótulos fixos; a observação nunca aparece nelas nem em logs.
 *  - DSB-01 continua contando somente status='fila' (não tocado aqui).
 *
 * Ordem em toda rota: requireAuth (401) → permissão (403) → validação (400) → tenant e visibilidade (404) → estado (409).
 */
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type pg from 'pg';
import { audit } from './audit.js';
import { HttpError, withTenant } from './db.js';
import type { Permission } from './permissions.js';
import { visibility, type Principal } from './app.js';
import { maskPhone } from './security.js';
import { parseReminderTime } from './pending-reminder-time.js';
import { loadUserAccess, lockUserAccessForWrite } from './access-scope.js';

interface Deps {
  pool: pg.Pool;
  requireAuth: (req: FastifyRequest) => Promise<Principal>;
  need: (p: Principal, perm: Permission) => void;
}

export const PENDING_NOTE_MAX = 300;
export const PENDING_VISIBILITIES = ['agente', 'publica'] as const;
export type PendingVisibility = (typeof PENDING_VISIBILITIES)[number];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** SQL booleano: há mensagem de entrada nos últimos 24 h para a conversa `c` (alias fixo). */
export const WINDOW_OPEN_SQL = `EXISTS (SELECT 1 FROM public.messages wm WHERE wm.conversation_id = c.id
  AND wm.direction = 'entrada' AND wm.created_at > now() - interval '24 hours')`;

async function lockAndReloadConversationAccess(c: pg.PoolClient, p: Principal, need: Deps['need'], permission: Permission): Promise<Principal> {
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
  need(current, permission);
  return current;
}

function bad(message: string): never {
  throw new HttpError(400, 'validation_error', message);
}

function uuidParam(value: unknown): string {
  if (typeof value !== 'string' || !UUID.test(value)) throw new HttpError(404, 'not_found', 'Recurso não encontrado');
  return value;
}

/** Observação: opcional; aparada; vazia vira ausência; acima do limite é recusada sem ecoar o texto. */
export function parsePendingNote(raw: unknown): string | null {
  if (raw === undefined || raw === null) return null;
  if (typeof raw !== 'string') bad('Observação inválida');
  const t = raw.trim();
  if (t.length === 0) return null;
  if (t.length > PENDING_NOTE_MAX) bad(`A observação pode ter até ${PENDING_NOTE_MAX} caracteres`);
  return t;
}

export function parsePendingVisibility(raw: unknown): PendingVisibility {
  if (raw !== 'agente' && raw !== 'publica') bad('Escolha Do agente ou Pública');
  return raw;
}

/** Bloco de pendência do detalhe da conversa; null quando a conversa não está em pendentes. */
export async function pendencyView(c: pg.PoolClient, conversationId: string, userId: string): Promise<Record<string, unknown> | null> {
  const row = (await c.query<{ pending_visibility: string; note: string | null; pending_since: Date; remind_at: Date | null; reminder_owner: boolean; window_open: boolean }>(
    `SELECT c.pending_visibility, pen.note, pen.created_at AS pending_since, pen.remind_at,
            pen.created_by_user_id=$2 AS reminder_owner, ${WINDOW_OPEN_SQL} AS window_open
       FROM public.conversations c
       LEFT JOIN public.conversation_pendencies pen ON pen.conversation_id = c.id AND pen.resolved_at IS NULL
      WHERE c.id = $1 AND c.status = 'pendente'`, [conversationId,userId])).rows[0];
  if (!row) return null;
  return {
    visibility: row.pending_visibility,
    note: row.note,
    pendingSince: row.pending_since,
    remindAt: row.reminder_owner ? row.remind_at : null,
    windowOpen: row.window_open,
  };
}

export function registerConvPendingRoutes(app: FastifyInstance, deps: Deps): void {
  const { pool, requireAuth, need } = deps;

  // Lista da aba Pendentes. scope: todos | meus (atribuídas a mim, ou seja, enviadas por mim); kind: todas | agente | publicas.
  // Mesma visibilidade das demais listas: tenant, canal, fila e conversationView. Pendência "agente" é só do remetente.
  app.get('/api/conversations/pendentes', async (req) => {
    const p = await requireAuth(req);
    need(p, 'conv.view');
    const q = req.query as Record<string, unknown>;
    const scope = q.scope === undefined ? 'todos' : q.scope;
    const kind = q.kind === undefined ? 'todas' : q.kind;
    if (scope !== 'todos' && scope !== 'meus') bad('Escopo inválido (todos ou meus)');
    if (kind !== 'todas' && kind !== 'agente' && kind !== 'publicas') bad('Filtro inválido (todas, agente ou publicas)');
    return withTenant(pool, p.orgId, async (c) => {
      const current = await lockAndReloadConversationAccess(c, p, need, 'conv.view');
      const vis = visibility(current, 'c', 1);
      const params: unknown[] = [...vis.params];
      let extra = '';
      if (kind !== 'todas') {
        params.push(kind === 'agente' ? 'agente' : 'publica');
        extra += ` AND c.pending_visibility = $${params.length}`;
      }
      if (scope === 'meus') {
        params.push(current.userId);
        extra += ` AND c.assigned_user_id = $${params.length}::uuid`;
      }
      const rows = (await c.query(
        `SELECT c.id, c.version, c.updated_at, c.pending_visibility, c.assigned_user_id,
                pen.note, pen.created_at AS pending_since, pen.remind_at,
                q.id AS queue_id, q.name AS queue_name, ch.name AS channel_name,
                ct.id AS contact_id, ct.full_name AS contact_name, ct.phone_digits,
                u.full_name AS assigned_name, ${WINDOW_OPEN_SQL} AS window_open
           FROM public.conversations c
           JOIN public.queues q ON q.id = c.queue_id
           JOIN public.channels ch ON ch.id = c.channel_id
           JOIN public.contacts ct ON ct.id = c.contact_id
           LEFT JOIN public.users u ON u.id = c.assigned_user_id
           LEFT JOIN public.conversation_pendencies pen ON pen.conversation_id = c.id AND pen.resolved_at IS NULL
          WHERE ${vis.sql} AND c.status = 'pendente'${extra}
          ORDER BY c.updated_at DESC LIMIT 100`, params)).rows;
      return {
        items: rows.map((r) => ({
          id: r.id,
          status: 'pendente',
          version: r.version,
          visibility: r.pending_visibility,
          note: r.note ?? null,
          remindAt: r.assigned_user_id === current.userId ? r.remind_at : null,
          pendingSince: r.pending_since,
          updatedAt: r.updated_at,
          windowOpen: r.window_open === true,
          queue: { id: r.queue_id, name: r.queue_name },
          channel: { name: r.channel_name },
          contact: { id: r.contact_id, name: r.contact_name, phoneMasked: maskPhone(String(r.phone_digits)) },
          assignedTo: r.assigned_name ?? null,
          assignedToMe: r.assigned_user_id === current.userId,
        })),
      };
    });
  });

  // Enviar para pendentes: só o agente atribuído, com a conversa em atendimento.
  app.post('/api/conversations/:id/pending', async (req) => {
    const p = await requireAuth(req);
    need(p, 'conv.transfer');
    const id = uuidParam((req.params as Record<string, string>).id);
    const b = (req.body ?? {}) as Record<string, unknown>;
    const visibilityChoice = parsePendingVisibility(b.visibility);
    const note = parsePendingNote(b.note);
    let remindAt: Date | null;
    try { remindAt = parseReminderTime(b.remindAt); }
    catch { bad('Escolha uma data e hora futura válida para o lembrete'); }
    return withTenant(pool, p.orgId, async (c) => {
      const current = await lockAndReloadConversationAccess(c, p, need, 'conv.transfer');
      const vis = visibility(current, 'c', 2);
      const conv = (await c.query<{ status: string; assigned_user_id: string | null }>(
        `SELECT c.status, c.assigned_user_id FROM public.conversations c WHERE c.id = $1 AND ${vis.sql} FOR UPDATE`,
        [id, ...vis.params])).rows[0];
      if (!conv) throw new HttpError(404, 'not_found', 'Recurso não encontrado');
      if (conv.status !== 'em_atendimento' || conv.assigned_user_id !== p.userId) {
        throw new HttpError(409, 'conversation_not_available', 'Só o agente atribuído pode enviar a conversa para pendentes');
      }
      const upd = (await c.query<{ version: number }>(
        `UPDATE public.conversations SET status = 'pendente', pending_visibility = $2, updated_at = now(), version = version + 1
          WHERE id = $1 AND status = 'em_atendimento' AND assigned_user_id = $3 RETURNING version`,
        [id, visibilityChoice, current.userId])).rows[0];
      if (!upd) throw new HttpError(409, 'conversation_not_available', 'Conversa não está mais em atendimento');
      await c.query(
        `INSERT INTO public.conversation_pendencies (organization_id, conversation_id, visibility, note, created_by_user_id, remind_at)
         VALUES ($1, $2, $3, $4, $5, $6)`, [p.orgId, id, visibilityChoice, note, current.userId, remindAt]);
      await c.query(
        `INSERT INTO public.conversation_events (organization_id, conversation_id, kind, actor_user_id, label)
         VALUES ($1, $2, 'pendente', $3, 'Enviada para pendentes')`, [p.orgId, id, current.userId]);
      // Auditoria: somente o tipo de pendência. A observação não é registrada em nenhuma forma.
      await audit(c, { orgId: p.orgId, actorId: current.userId, action: 'conversation_pending', objectType: 'conversation', objectId: id,
        detail: { visibility: visibilityChoice, version: upd.version } });
      return { id, status: 'pendente', version: upd.version, visibility: visibilityChoice, assignedToMe: true };
    });
  });

  // Alertas internos do sino. Não expõe contato nem conteúdo; somente o criador vê e dá baixa.
  app.get('/api/conversations/pending-reminders', async (req) => {
    const p = await requireAuth(req);
    need(p, 'conv.view');
    return withTenant(pool, p.orgId, async (c) => {
      const current = await lockAndReloadConversationAccess(c, p, need, 'conv.view');
      const unreadCount = Number((await c.query<{count:string}>(
        `SELECT count(*)::text AS count FROM public.conversation_pendencies
          WHERE organization_id=$1 AND created_by_user_id=$2 AND resolved_at IS NULL
            AND remind_at IS NOT NULL AND remind_at <= now() AND reminder_read_at IS NULL`, [current.orgId,current.userId])).rows[0].count);
      const rows = (await c.query<{ id:string;remind_at:Date;created_at:Date;read_at:Date|null }>(
        `SELECT id,remind_at,created_at,reminder_read_at AS read_at
           FROM public.conversation_pendencies
          WHERE organization_id=$1 AND created_by_user_id=$2 AND resolved_at IS NULL
            AND remind_at IS NOT NULL AND remind_at <= now()
          ORDER BY remind_at DESC,id DESC LIMIT 50`, [current.orgId,current.userId])).rows;
      return { unreadCount, items: rows.map(r => ({ id:r.id, remindAt:r.remind_at, createdAt:r.created_at, readAt:r.read_at })) };
    });
  });

  app.post('/api/conversations/pending-reminders/:id/read', async (req) => {
    const p = await requireAuth(req);
    need(p, 'conv.view');
    const id = uuidParam((req.params as Record<string,string>).id);
    return withTenant(pool,p.orgId,async c=>{
      await lockAndReloadConversationAccess(c,p,need,'conv.view');
      const row=(await c.query<{id:string;read_at:Date}>(
        `UPDATE public.conversation_pendencies SET reminder_read_at=COALESCE(reminder_read_at,now())
          WHERE id=$1 AND organization_id=$2 AND created_by_user_id=$3 AND resolved_at IS NULL
            AND remind_at IS NOT NULL AND remind_at <= now() RETURNING id,reminder_read_at AS read_at`,[id,p.orgId,p.userId])).rows[0];
      if(!row)throw new HttpError(404,'not_found','Lembrete não encontrado');
      await audit(c,{orgId:p.orgId,actorId:p.userId,action:'conversation_pending_reminder_read',objectType:'conversation_pendency',objectId:row.id,detail:{count:1}});
      return {id:row.id,readAt:row.read_at};
    });
  });

  // Retomar: concorrência resolvida pela linha da conversa (FOR UPDATE). Só uma retomada vence; as demais recebem 409.
  app.post('/api/conversations/:id/resume', async (req) => {
    const p = await requireAuth(req);
    need(p, 'conv.transfer');
    const id = uuidParam((req.params as Record<string, string>).id);
    return withTenant(pool, p.orgId, async (c) => {
      const current = await lockAndReloadConversationAccess(c, p, need, 'conv.transfer');
      const currentVisibility = visibility(current, 'c', 2);
      // Verifica existência e autorização básica (canal, fila, tenant, proprietário se "Do agente").
      // A visibilidade atual inclui o status 'pendente'; se a retomada vencedora já commitou, o fallback abaixo
      // devolve 409 a quem enxergava o protocolo enquanto pendente (ver a checagem após o authCheck).
      // Autorização de "Do agente": conferida apenas se a pendência for "Do agente" de outro agente (404 nesse caso).
      const authCheck = (await c.query<{ status: string; pending_visibility: string; assigned_user_id: string | null }>(
        `SELECT c.status, c.pending_visibility, c.assigned_user_id FROM public.conversations c WHERE c.id = $1 AND ${currentVisibility.sql}`,
        [id, ...currentVisibility.params])).rows[0];
      if (!authCheck) {
        // Corrida, ordem em que a retomada vencedora já commitou: a visibilidade atual não enxerga mais a conversa.
        // Quem enxergava o protocolo enquanto pendente recebe 409 (contrato §3/§5), não 404. A checagem usa o estado
        // da última pendência resolvida (responsável = quem enviou; visibilidade da pendência) e só vale enquanto a
        // conversa não está pendente de novo, para não revelar uma pendência atual a quem não a vê.
        const enxergavaPendente = (await c.query(
          `SELECT 1 FROM (
             SELECT cv.id, cv.channel_id, cv.queue_id, pen.created_by_user_id AS assigned_user_id,
                    'pendente'::text AS status, pen.visibility AS pending_visibility
               FROM public.conversations cv
               JOIN LATERAL (SELECT visibility, created_by_user_id FROM public.conversation_pendencies
                              WHERE conversation_id = cv.id AND resolved_at IS NOT NULL
                              ORDER BY resolved_at DESC LIMIT 1) pen ON true
              WHERE cv.id = $1 AND cv.status <> 'pendente') c
           WHERE ${currentVisibility.sql}`, [id, ...currentVisibility.params])).rows[0];
        if (enxergavaPendente) throw new HttpError(409, 'conversation_not_available', 'A conversa não está mais em pendentes: já foi retomada');
        throw new HttpError(404, 'not_found', 'Recurso não encontrado');
      }
      // Se a pendência é "Do agente" de outro agente, deve ter sido rejeitada acima pela visibilidade.
      // Bloqueia a linha para garantir atomicidade da retomada.
      const conv = (await c.query<{ status: string }>(
        'SELECT c.status FROM public.conversations c WHERE c.id = $1 FOR UPDATE', [id])).rows[0];
      if (!conv) throw new HttpError(404, 'not_found', 'Recurso não encontrado');
      if (conv.status !== 'pendente') {
        throw new HttpError(409, 'conversation_not_available', 'A conversa não está mais em pendentes: já foi retomada');
      }
      const open = (await c.query<{ open: boolean }>(`SELECT ${WINDOW_OPEN_SQL} AS open FROM public.conversations c WHERE c.id = $1`, [id])).rows[0];
      if (!open.open) {
        // Gate explícito: sem template, sem mensagem. A pendência continua como estava.
        throw new HttpError(409, 'window_closed',
          'Janela de 24 h fechada: a retomada fica bloqueada. Nenhuma mensagem ou template foi criado.');
      }
      const upd = (await c.query<{ version: number }>(
        `UPDATE public.conversations SET status = 'em_atendimento', assigned_user_id = $2, pending_visibility = NULL,
                updated_at = now(), version = version + 1
          WHERE id = $1 AND status = 'pendente' RETURNING version`, [id, current.userId])).rows[0];
      if (!upd) throw new HttpError(409, 'conversation_not_available', 'A conversa não está mais em pendentes: já foi retomada');
      // A observação é apagada ao resolver a pendência (minimização); o registro fica com data e ator.
      await c.query(
        `UPDATE public.conversation_pendencies SET resolved_at = now(), resolved_by_user_id = $2, note = NULL
          WHERE conversation_id = $1 AND resolved_at IS NULL`, [id, current.userId]);
      await c.query(
        `INSERT INTO public.conversation_events (organization_id, conversation_id, kind, actor_user_id, label)
         VALUES ($1, $2, 'retomada', $3, 'Retomada da pendência')`, [p.orgId, id, current.userId]);
      await audit(c, { orgId: p.orgId, actorId: current.userId, action: 'conversation_resumed', objectType: 'conversation', objectId: id,
        detail: { version: upd.version } });
      return { id, status: 'em_atendimento', version: upd.version, assignedToMe: true };
    });
  });
}
