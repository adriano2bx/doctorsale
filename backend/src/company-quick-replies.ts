/** CONV-24: respostas compartilhadas, isoladas por organização e fila. */
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type pg from 'pg';
import { audit } from './audit.js';
import { HttpError, withTenant } from './db.js';
import { loadUserAccess, lockUserAccessForWrite } from './access-scope.js';
import type { Principal } from './app.js';
import type { Permission } from './permissions.js';

interface Deps { pool: pg.Pool; requireAuth: (req: FastifyRequest) => Promise<Principal>; need: (p: Principal, perm: Permission) => void; visibility: (p: Principal, alias: string, start: number) => { sql: string; params: unknown[] } }
interface Row { id: string; queue_id: string; queue_name?: string; name: string; body: string; active?: boolean; created_at: string; updated_at: string }
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function field(v: unknown, key: string, max: number): string { if (typeof v !== 'string' || !v.trim() || [...v.trim()].length > max) throw new HttpError(400,'validation_error',`Campo ${key} deve ter de 1 a ${max} caracteres`); return v.trim(); }
function mapped(r: Row) { return { id:r.id, queueId:r.queue_id, ...(r.queue_name ? { queueName:r.queue_name } : {}), name:r.name, body:r.body, ...(r.active !== undefined ? { active:r.active } : {}), createdAt:r.created_at, updatedAt:r.updated_at }; }
function duplicate(err: unknown): never { if ((err as {code?:string}).code === '23505') throw new HttpError(409,'duplicate_quick_reply','Já existe uma resposta com esse nome nesta fila'); throw err; }

async function lockAndReloadQuickReplyAccess(c:pg.PoolClient,p:Principal,need:Deps['need'],permission:Permission):Promise<Principal> {
  await lockUserAccessForWrite(c,p.orgId);
  const access=await loadUserAccess(c,p.userId);
  if(!access?.userActive) throw new HttpError(401,'unauthenticated','Sessão inválida');
  if(!access.profileActive) throw new HttpError(403,'forbidden','Permissão insuficiente');
  const current:Principal={...p,profile:{...p.profile,isMaster:access.isMaster},permissions:access.permissions,conversationView:access.conversationView,
    channelIds:access.channels.map(x=>x.id),queueIds:access.queues.map(x=>x.id),scope:{channels:access.channels,queues:access.queues}};
  need(current,permission);
  return current;
}

export function registerCompanyQuickReplyRoutes(app: FastifyInstance, { pool, requireAuth, need, visibility }: Deps): void {
  app.get('/api/conversations/:id/company-quick-replies', async (req) => {
    const p=await requireAuth(req); need(p,'conv.message');
    const id=(req.params as {id:string}).id; if(!UUID.test(id)) throw new HttpError(404,'not_found','Conversa não encontrada');
    return withTenant(pool,p.orgId,async c=>{
      const current=await lockAndReloadQuickReplyAccess(c,p,need,'conv.message');
      const vis=visibility(current,'c',2);
      const conv=(await c.query<{queue_id:string; contact_name:string; status:string; assigned_user_id:string|null}>(`SELECT c.queue_id,ct.full_name contact_name,c.status,c.assigned_user_id FROM public.conversations c JOIN public.contacts ct ON ct.id=c.contact_id WHERE c.id=$1 AND ${vis.sql}`,[id,...vis.params])).rows[0];
      if(!conv) throw new HttpError(404,'not_found','Conversa não encontrada');
      const items=(await c.query<Row>(`SELECT id,queue_id,name,body,created_at,updated_at FROM public.company_quick_replies WHERE organization_id=$1 AND queue_id=$2 AND active ORDER BY name,id`,[p.orgId,conv.queue_id])).rows;
      return {items:items.map(mapped), contactName:conv.contact_name};
    });
  });
  app.get('/api/settings/company-quick-replies', async req=>{
    const p=await requireAuth(req); need(p,'access.manage');
    return withTenant(pool,p.orgId,async c=>{const current=await lockAndReloadQuickReplyAccess(c,p,need,'access.manage');return {items:(await c.query<Row>(`SELECT r.id,r.queue_id,q.name queue_name,r.name,r.body,r.active,r.created_at,r.updated_at FROM public.company_quick_replies r JOIN public.queues q ON q.id=r.queue_id WHERE r.organization_id=$1 AND (r.queue_id=ANY($2::uuid[]) OR $3) ORDER BY q.name,r.name`,[p.orgId,current.queueIds,current.permissions.has('queues.view_all')])).rows.map(mapped),queues:current.scope.queues};});
  });
  app.post('/api/settings/company-quick-replies', async (req,reply)=>{
    const p=await requireAuth(req); need(p,'access.manage'); const b=(req.body??{}) as Record<string,unknown>;
    const queueId=field(b.queueId,'queueId',36), name=field(b.name,'name',80), body=field(b.body,'body',2000);
    if(!UUID.test(queueId)||(!p.permissions.has('queues.view_all')&&!p.queueIds.includes(queueId))) throw new HttpError(404,'not_found','Fila não encontrada');
    return withTenant(pool,p.orgId,async c=>{const current=await lockAndReloadQuickReplyAccess(c,p,need,'access.manage');if(!current.permissions.has('queues.view_all')&&!current.queueIds.includes(queueId))throw new HttpError(404,'not_found','Fila não encontrada');try{const r=(await c.query<Row>(`INSERT INTO public.company_quick_replies(organization_id,queue_id,name,body,created_by) VALUES($1,$2,$3,$4,$5) RETURNING id,queue_id,name,body,created_at,updated_at`,[p.orgId,queueId,name,body,current.userId])).rows[0]; await audit(c,{orgId:p.orgId,actorId:current.userId,action:'company_quick_reply_created',objectType:'company_quick_reply',objectId:r.id}); return reply.code(201).send(mapped(r));}catch(e){duplicate(e)}});
  });
  app.put('/api/settings/company-quick-replies/:id',async req=>{
    const p=await requireAuth(req); need(p,'access.manage'); const id=(req.params as {id:string}).id; if(!UUID.test(id)) throw new HttpError(404,'not_found','Resposta não encontrada');
    const b=(req.body??{}) as Record<string,unknown>; const name=field(b.name,'name',80),body=field(b.body,'body',2000); if(typeof b.active!=='boolean') throw new HttpError(400,'validation_error','Campo active inválido');
    return withTenant(pool,p.orgId,async c=>{const current=await lockAndReloadQuickReplyAccess(c,p,need,'access.manage');try{const r=(await c.query<Row>(`UPDATE public.company_quick_replies SET name=$3,body=$4,active=$5,updated_at=now() WHERE id=$1 AND organization_id=$2 AND (queue_id=ANY($6::uuid[]) OR $7) RETURNING id,queue_id,name,body,active,created_at,updated_at`,[id,p.orgId,name,body,b.active,current.queueIds,current.permissions.has('queues.view_all')])).rows[0]; if(!r) throw new HttpError(404,'not_found','Resposta não encontrada'); await audit(c,{orgId:p.orgId,actorId:current.userId,action:'company_quick_reply_updated',objectType:'company_quick_reply',objectId:r.id,detail:{active:Boolean(r.active)}}); return mapped(r);}catch(e){duplicate(e)}});
  });
}
