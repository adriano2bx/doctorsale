/** Associações permanentes de tags de contato (CTT-17/29), sob as permissões de contato existentes. */
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type pg from 'pg';
import { HttpError, withTenant } from './db.js';
import { audit } from './audit.js';
import type { Permission } from './permissions.js';
import type { Principal } from './app.js';
import { contactVisibilitySql, loadUserAccess, lockUserAccessForWrite } from './access-scope.js';

interface Deps { pool:pg.Pool; requireAuth:(req:FastifyRequest)=>Promise<Principal>; need:(p:Principal,perm:Permission)=>void }
interface TagRow { id:string; name:string; color:string; active:boolean }
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function invalid(field:string):never { throw new HttpError(400,'validation_error',`Campo inválido: ${field}`); }
function contactId(value:unknown):string { if(typeof value!=='string'||!UUID.test(value)) throw new HttpError(404,'not_found','Contato não encontrado'); return value; }
async function lockAndReloadSensitiveContactAccess(
  c:pg.PoolClient,
  p:Principal,
  need:Deps['need'],
  requiredPermissions:Permission[]=['contact.write','contact.sensitive.read'],
):Promise<Principal> {
  await lockUserAccessForWrite(c,p.orgId);
  const access=await loadUserAccess(c,p.userId);
  if(!access?.userActive) throw new HttpError(401,'unauthenticated','Sessão inválida');
  if(!access.profileActive) throw new HttpError(403,'forbidden','Permissão insuficiente');
  const current:Principal={...p,profile:{...p.profile,isMaster:access.isMaster},contactView:access.contactView,permissions:access.permissions};
  for(const permission of requiredPermissions) need(current,permission);
  return current;
}
async function contactTags(c:pg.PoolClient,orgId:string,id:string) {
  return (await c.query<TagRow>(`SELECT t.id,t.name,t.color,t.active FROM public.contact_tags ct JOIN public.tags t ON t.id=ct.tag_id AND t.organization_id=ct.organization_id
    WHERE ct.organization_id=$1 AND ct.contact_id=$2 ORDER BY lower(t.name),t.id`,[orgId,id])).rows;
}

export function registerContactTagRoutes(app:FastifyInstance,{pool,requireAuth,need}:Deps):void {
  app.get('/api/contact-tags',async(req)=>{ const p=await requireAuth(req); need(p,'contact.sensitive.read'); return withTenant(pool,p.orgId,async(c)=>{ const current=await lockAndReloadSensitiveContactAccess(c,p,need,['contact.sensitive.read']); return {items:(await c.query<TagRow>(`SELECT id,name,color,active FROM public.tags WHERE organization_id=$1 AND tag_type='contact' AND active ORDER BY lower(name),id`,[current.orgId])).rows}; }); });
  app.put('/api/contacts/:id/tags',async(req)=>{ const p=await requireAuth(req); need(p,'contact.write'); need(p,'contact.sensitive.read'); const id=contactId((req.params as {id:string}).id); const b=(req.body??{}) as Record<string,unknown>; const raw=b.tagIds;
    if(!Array.isArray(raw)||raw.length>50||!raw.every(x=>typeof x==='string'&&UUID.test(x))) invalid('tagIds');
    const ids=raw as string[]; if(new Set(ids).size!==ids.length) invalid('tagIds');
    return withTenant(pool,p.orgId,async(c)=>{
      const current=await lockAndReloadSensitiveContactAccess(c,p,need);
      if(!(await c.query(`SELECT ct.id FROM public.contacts ct WHERE ct.id=$1 AND ${contactVisibilitySql('ct',current.contactView,2,3)} FOR UPDATE`,[id,p.orgId,current.userId])).rowCount) throw new HttpError(404,'not_found','Contato não encontrado');
      const found=ids.length?(await c.query<{id:string}>(`SELECT id FROM public.tags WHERE organization_id=$1 AND tag_type='contact' AND active AND id=ANY($2::uuid[])`,[p.orgId,ids])).rows.map(x=>x.id):[];
      if(found.length!==ids.length) throw new HttpError(404,'not_found','Uma ou mais tags não estão disponíveis para este contato');
      // Definições inativadas não são selecionáveis, mas seus vínculos históricos são preservados.
      const inactive=(await c.query<{tag_id:string}>(`SELECT ct.tag_id FROM public.contact_tags ct JOIN public.tags t ON t.id=ct.tag_id AND t.organization_id=ct.organization_id
        WHERE ct.organization_id=$1 AND ct.contact_id=$2 AND NOT t.active`,[p.orgId,id])).rows.map(x=>x.tag_id);
      const finalIds=[...new Set([...ids,...inactive])];
      await c.query('DELETE FROM public.contact_tags WHERE organization_id=$1 AND contact_id=$2',[p.orgId,id]);
      if(finalIds.length) await c.query(`INSERT INTO public.contact_tags(organization_id,contact_id,tag_id) SELECT $1,$2,unnest($3::uuid[])`,[p.orgId,id,finalIds]);
      await audit(c,{orgId:p.orgId,actorId:current.userId,action:'contact_tags_updated',objectType:'contact',objectId:id,detail:{count:finalIds.length}});
      return {items:await contactTags(c,p.orgId,id)};
    });
  });
}

/** Associações de tags profissionais (CTT-28), separadas das tags de qualificação. */
export function registerProfessionalTagRoutes(app:FastifyInstance,{pool,requireAuth,need}:Deps):void {
  app.get('/api/professional-tags',async(req)=>{ const p=await requireAuth(req); need(p,'contact.sensitive.read'); return withTenant(pool,p.orgId,async(c)=>{ const current=await lockAndReloadSensitiveContactAccess(c,p,need,['contact.sensitive.read']); return {items:(await c.query<TagRow>(`SELECT id,name,color,active FROM public.tags WHERE organization_id=$1 AND tag_type='professional' AND active ORDER BY lower(name),id`,[current.orgId])).rows}; }); });
  app.put('/api/contacts/:id/professional-tags',async(req)=>{ const p=await requireAuth(req); need(p,'contact.write'); need(p,'contact.sensitive.read'); const id=contactId((req.params as {id:string}).id); const b=(req.body??{}) as Record<string,unknown>; const raw=b.tagIds;
    if(!Array.isArray(raw)||raw.length>50||!raw.every(x=>typeof x==='string'&&UUID.test(x))) invalid('tagIds');
    const ids=raw as string[]; if(new Set(ids).size!==ids.length) invalid('tagIds');
    return withTenant(pool,p.orgId,async(c)=>{
      const current=await lockAndReloadSensitiveContactAccess(c,p,need);
      if(!(await c.query(`SELECT ct.id FROM public.contacts ct WHERE ct.id=$1 AND ${contactVisibilitySql('ct',current.contactView,2,3)} FOR UPDATE`,[id,p.orgId,current.userId])).rowCount) throw new HttpError(404,'not_found','Contato não encontrado');
      const found=ids.length?(await c.query<{id:string}>(`SELECT id FROM public.tags WHERE organization_id=$1 AND tag_type='professional' AND active AND id=ANY($2::uuid[])`,[p.orgId,ids])).rows.map(x=>x.id):[];
      if(found.length!==ids.length) throw new HttpError(404,'not_found','Uma ou mais tags profissionais não estão disponíveis para este contato');
      const inactive=(await c.query<{tag_id:string}>(`SELECT pt.tag_id FROM public.contact_professional_tags pt JOIN public.tags t ON t.id=pt.tag_id AND t.organization_id=pt.organization_id
        WHERE pt.organization_id=$1 AND pt.contact_id=$2 AND NOT t.active`,[p.orgId,id])).rows.map(x=>x.tag_id);
      const finalIds=[...new Set([...ids,...inactive])];
      await c.query('DELETE FROM public.contact_professional_tags WHERE organization_id=$1 AND contact_id=$2',[p.orgId,id]);
      if(finalIds.length) await c.query(`INSERT INTO public.contact_professional_tags(organization_id,contact_id,tag_id) SELECT $1,$2,unnest($3::uuid[])`,[p.orgId,id,finalIds]);
      await audit(c,{orgId:p.orgId,actorId:current.userId,action:'contact_professional_tags_updated',objectType:'contact',objectId:id,detail:{count:finalIds.length}});
      return {items:await professionalTags(c,p.orgId,id)};
    });
  });
}

export async function professionalTags(c:pg.PoolClient,orgId:string,id:string):Promise<TagRow[]> {
  return (await c.query<TagRow>(`SELECT t.id,t.name,t.color,t.active FROM public.contact_professional_tags pt JOIN public.tags t ON t.id=pt.tag_id AND t.organization_id=pt.organization_id
    WHERE pt.organization_id=$1 AND pt.contact_id=$2 ORDER BY lower(t.name),t.id`,[orgId,id])).rows;
}
