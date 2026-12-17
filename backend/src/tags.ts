/** Catálogo local de tags. Aplicação por tipo continua pendente; Flow pertence à seção Flows. */
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type pg from 'pg';
import { HttpError, withTenant } from './db.js';
import { audit } from './audit.js';
import { loadUserAccess, lockUserAccessForWrite } from './access-scope.js';
import type { Permission } from './permissions.js';
import type { Principal } from './app.js';

type TagType = 'conversation' | 'contact' | 'professional' | 'email' | 'flow' | 'ai';
const TYPES = new Set<TagType>(['conversation','contact','professional','email','flow','ai']);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FIXED: Partial<Record<TagType,string>> = { contact:'#0F766E', professional:'#7C3AED' };
interface Row { id:string; name:string; tag_type:TagType; color:string; active:boolean; created_at:Date; updated_at:Date }
interface Deps { pool:pg.Pool; requireAuth:(req:FastifyRequest)=>Promise<Principal>; need:(p:Principal,perm:Permission)=>void }
function invalid(field:string):never { throw new HttpError(400,'validation_error',`Campo inválido: ${field}`); }
function text(v:unknown,field:string):string { if(typeof v!=='string') return invalid(field); const s=v.trim(); if([...s].length<3||[...s].length>80) return invalid(field); return s; }
function color(v:unknown):string { if(typeof v!=='string'||!/^#[0-9a-f]{6}$/i.test(v)) return invalid('color'); return v.toUpperCase(); }
function type(v:unknown):TagType { if(typeof v!=='string'||!TYPES.has(v as TagType)) return invalid('type'); return v as TagType; }
function map(r:Row) { return {id:r.id,name:r.name,type:r.tag_type,color:r.color,active:r.active,createdAt:r.created_at,updatedAt:r.updated_at}; }
function duplicate(e:unknown):never { if((e as {code?:string}).code==='23505') throw new HttpError(409,'duplicate_name','Já existe tag com este nome e tipo'); throw e; }
async function lockAndReloadSettingsAccess(c:pg.PoolClient,p:Principal,need:Deps['need'],requiredPermission:Permission='access.manage'):Promise<Principal> {
  await lockUserAccessForWrite(c,p.orgId);
  const access=await loadUserAccess(c,p.userId);
  if(!access?.userActive) throw new HttpError(401,'unauthenticated','Sessão inválida');
  if(!access.profileActive) throw new HttpError(403,'forbidden','Permissão insuficiente');
  const current:Principal={...p,profile:{...p.profile,isMaster:access.isMaster},permissions:access.permissions};
  need(current,requiredPermission);
  return current;
}

export function registerTagRoutes(app:FastifyInstance,{pool,requireAuth,need}:Deps):void {
  app.get('/api/settings/tags',async(req)=>{ const p=await requireAuth(req); need(p,'access.view'); return withTenant(pool,p.orgId,async(c)=>{ const current=await lockAndReloadSettingsAccess(c,p,need,'access.view'); return {items:(await c.query<Row>('SELECT id,name,tag_type,color,active,created_at,updated_at FROM public.tags WHERE organization_id=$1 ORDER BY tag_type,name',[current.orgId])).rows.map(map)}; }); });
  app.post('/api/settings/tags',async(req,reply)=>{ const p=await requireAuth(req); need(p,'access.manage'); const b=(req.body??{}) as Record<string,unknown>; const n=text(b.name,'name'), t=type(b.type); if(t==='flow') throw new HttpError(409,'managed_elsewhere','Tags de Flow são gerenciadas na seção Flows'); const col=FIXED[t]??color(b.color);
    try { const created=await withTenant(pool,p.orgId,async(c)=>{ const current=await lockAndReloadSettingsAccess(c,p,need); const r=(await c.query<Row>(`INSERT INTO public.tags(organization_id,name,tag_type,color) VALUES($1,$2,$3,$4) RETURNING id,name,tag_type,color,active,created_at,updated_at`,[p.orgId,n,t,col])).rows[0]; await audit(c,{orgId:p.orgId,actorId:current.userId,action:'tag_created',objectType:'tag',objectId:r.id,detail:{type:t}}); return map(r); }); return reply.code(201).send(created); } catch(e){ return duplicate(e); }
  });
  app.put('/api/settings/tags/:id',async(req)=>{ const p=await requireAuth(req); need(p,'access.manage'); const id=(req.params as {id:string}).id; if(!UUID.test(id)) throw new HttpError(404,'not_found','Tag não encontrada'); const b=(req.body??{}) as Record<string,unknown>; const n=text(b.name,'name'); if(typeof b.active!=='boolean') invalid('active'); const active=b.active as boolean;
    try { return await withTenant(pool,p.orgId,async(c)=>{ const current=await lockAndReloadSettingsAccess(c,p,need); const cur=(await c.query<{tag_type:TagType}>('SELECT tag_type FROM public.tags WHERE id=$1 FOR UPDATE',[id])).rows[0]; if(!cur) throw new HttpError(404,'not_found','Tag não encontrada'); if(cur.tag_type==='flow') throw new HttpError(409,'managed_elsewhere','Tags de Flow são gerenciadas na seção Flows'); const col=FIXED[cur.tag_type]??color(b.color); const r=(await c.query<Row>('UPDATE public.tags SET name=$2,color=$3,active=$4,updated_at=now() WHERE id=$1 RETURNING id,name,tag_type,color,active,created_at,updated_at',[id,n,col,active])).rows[0]; await audit(c,{orgId:p.orgId,actorId:current.userId,action:'tag_updated',objectType:'tag',objectId:id,detail:{type:cur.tag_type,active}}); return map(r); }); } catch(e){ return duplicate(e); }
  });
}
