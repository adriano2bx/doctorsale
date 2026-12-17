/** CONV-25: private quick replies scoped to their owner and organization. Management has its own approved permission. */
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
interface Row { id: string; name: string; body: string; created_at: string; updated_at: string }
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function invalid(message: string): never { throw new HttpError(400, 'validation_error', message); }
function text(value: unknown, field: string, max: number): string {
  if (typeof value !== 'string') return invalid(`Campo ${field} inválido`);
  const v = value.trim();
  if (!v || [...v].length > max) return invalid(`Campo ${field} deve ter de 1 a ${max} caracteres`);
  return v;
}
function map(row: Row) {
  return { id: row.id, name: row.name, body: row.body, createdAt: row.created_at, updatedAt: row.updated_at };
}
function duplicate(err: unknown): never {
  if ((err as { code?: string }).code === '23505') {
    throw new HttpError(409, 'duplicate_quick_reply', 'Você já tem uma resposta rápida com esse nome');
  }
  throw err;
}

async function lockAndReloadManagementAccess(c: pg.PoolClient, p: Principal, need: Deps['need']): Promise<Principal> {
  await lockUserAccessForWrite(c, p.orgId);
  const access = await loadUserAccess(c, p.userId);
  if (!access?.userActive) throw new HttpError(401, 'unauthenticated', 'Sessão inválida');
  if (!access.profileActive) throw new HttpError(403, 'forbidden', 'Permissão insuficiente');
  const current: Principal = { ...p, profile: { ...p.profile, isMaster: access.isMaster }, permissions: access.permissions };
  need(current, 'conv.personal_quick_replies.manage');
  return current;
}

export function registerPersonalQuickReplyRoutes(app: FastifyInstance, { pool, requireAuth, need }: Deps): void {
  app.get('/api/personal-quick-replies', async (req) => {
    const p = await requireAuth(req);
    need(p, 'conv.personal_quick_replies.manage');
    return withTenant(pool, p.orgId, async (c) => {
      const current = await lockAndReloadManagementAccess(c, p, need);
      return { items: (await c.query<Row>(
        `SELECT id,name,body,created_at,updated_at FROM public.personal_quick_replies
         WHERE organization_id=$1 AND owner_user_id=$2 ORDER BY updated_at DESC,id`, [current.orgId, current.userId],
      )).rows.map(map) };
    });
  });

  app.post('/api/personal-quick-replies', async (req, reply) => {
    const p = await requireAuth(req);
    need(p, 'conv.personal_quick_replies.manage');
    const b = (req.body ?? {}) as Record<string, unknown>;
    const name = text(b.name, 'name', 80);
    const body = text(b.body, 'body', 2000);
    return withTenant(pool, p.orgId, async (c) => {
      const current = await lockAndReloadManagementAccess(c, p, need);
      try {
        const row = (await c.query<Row>(
          `INSERT INTO public.personal_quick_replies (organization_id,owner_user_id,name,body)
           VALUES ($1,$2,$3,$4) RETURNING id,name,body,created_at,updated_at`, [p.orgId,current.userId,name,body],
        )).rows[0];
        await audit(c, { orgId: p.orgId, actorId: current.userId, action: 'personal_quick_reply_created', objectType: 'personal_quick_reply', objectId: row.id });
        return reply.code(201).send(map(row));
      } catch (err) { duplicate(err); }
    });
  });

  app.put('/api/personal-quick-replies/:id', async (req) => {
    const p = await requireAuth(req);
    need(p, 'conv.personal_quick_replies.manage');
    const id = (req.params as { id: string }).id;
    if (!UUID.test(id)) throw new HttpError(404, 'not_found', 'Resposta rápida não encontrada');
    const b = (req.body ?? {}) as Record<string, unknown>;
    const name = text(b.name, 'name', 80);
    const body = text(b.body, 'body', 2000);
    return withTenant(pool, p.orgId, async (c) => {
      const current = await lockAndReloadManagementAccess(c, p, need);
      try {
        const row = (await c.query<Row>(
          `UPDATE public.personal_quick_replies SET name=$3,body=$4,updated_at=now()
           WHERE id=$1 AND organization_id=$2 AND owner_user_id=$5
           RETURNING id,name,body,created_at,updated_at`, [id,p.orgId,name,body,current.userId],
        )).rows[0];
        if (!row) throw new HttpError(404, 'not_found', 'Resposta rápida não encontrada');
        await audit(c, { orgId: p.orgId, actorId: current.userId, action: 'personal_quick_reply_updated', objectType: 'personal_quick_reply', objectId: row.id });
        return map(row);
      } catch (err) { duplicate(err); }
    });
  });

  app.delete('/api/personal-quick-replies/:id', async (req) => {
    const p = await requireAuth(req);
    need(p, 'conv.personal_quick_replies.manage');
    const id = (req.params as { id: string }).id;
    if (!UUID.test(id)) throw new HttpError(404, 'not_found', 'Resposta rápida não encontrada');
    return withTenant(pool, p.orgId, async (c) => {
      const current = await lockAndReloadManagementAccess(c, p, need);
      const deleted = await c.query<{ id: string }>(
        `DELETE FROM public.personal_quick_replies WHERE id=$1 AND organization_id=$2 AND owner_user_id=$3 RETURNING id`,
        [id,p.orgId,current.userId],
      );
      if (!deleted.rowCount) throw new HttpError(404, 'not_found', 'Resposta rápida não encontrada');
      await audit(c, { orgId: p.orgId, actorId: current.userId, action: 'personal_quick_reply_deleted', objectType: 'personal_quick_reply', objectId: id });
      return { deleted: true };
    });
  });
}
