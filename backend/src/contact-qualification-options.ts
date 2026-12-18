/** CTT-09: catalogs for status, origin, relationship and category. */
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type pg from 'pg';
import { HttpError, withTenant } from './db.js';
import { audit } from './audit.js';
import { loadUserAccess, lockUserAccessForWrite } from './access-scope.js';
import type { Permission } from './permissions.js';
import type { Principal } from './app.js';

export const CONTACT_OPTION_KINDS = ['status','origin','relationship','category'] as const;
export type ContactOptionKind = typeof CONTACT_OPTION_KINDS[number];
export interface ContactOptionDefaults { status:string; relationship:string; category:string }
interface OptionRow { id:string; kind:ContactOptionKind; name:string; system_code:string|null; is_default:boolean; active:boolean; sort_order:number; used:boolean; ever_used:boolean }
interface Deps { pool:pg.Pool; requireAuth:(req:FastifyRequest)=>Promise<Principal>; need:(p:Principal,perm:Permission)=>void }
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const COLUMN:Record<ContactOptionKind,string>={status:'status',origin:'origin',relationship:'relationship',category:'category'};

function fail(message:string):never { throw new HttpError(400,'validation_error',message); }
function optionKind(value:unknown):ContactOptionKind {
  if(typeof value!=='string'||!(CONTACT_OPTION_KINDS as readonly string[]).includes(value)) fail('Tipo de lista inválido');
  return value as ContactOptionKind;
}
function optionName(value:unknown):string {
  if(typeof value!=='string') fail('Nome da opção inválido');
  const name=value.trim();
  if([...name].length<3||[...name].length>80) fail('O nome deve ter de 3 a 80 caracteres');
  return name;
}
function map(row:OptionRow,includeUsage=true) {
  const option={id:row.id,kind:row.kind,name:row.name,systemCode:row.system_code,isDefault:row.is_default,active:row.active,sortOrder:row.sort_order};
  return includeUsage?{...option,used:row.used||row.ever_used}:option;
}
function duplicate(err:unknown):never {
  if((err as {code?:string}).code==='23505') throw new HttpError(409,'duplicate_option','Já existe uma opção com esse nome nesta lista');
  throw err;
}

async function lockAndReloadSettingsAccess(client:pg.PoolClient,p:Principal,need:Deps['need'],requiredPermission:Permission='access.manage'):Promise<Principal> {
  await lockUserAccessForWrite(client,p.orgId);
  const access=await loadUserAccess(client,p.userId);
  if(!access?.userActive) throw new HttpError(401,'unauthenticated','Sessão inválida');
  if(!access.profileActive) throw new HttpError(403,'forbidden','Permissão insuficiente');
  const current:Principal={...p,profile:{...p.profile,isMaster:access.isMaster},permissions:access.permissions};
  need(current,requiredPermission);
  return current;
}

export async function contactQualificationDefaults(client:pg.PoolClient,organizationId:string):Promise<ContactOptionDefaults> {
  const rows=(await client.query<{kind:string;name:string}>(
    `SELECT kind,name FROM public.contact_qualification_options
     WHERE organization_id=$1 AND is_default AND active`,[organizationId])).rows;
  const defaults=Object.fromEntries(rows.map(r=>[r.kind,r.name]));
  if(typeof defaults.status!=='string'||typeof defaults.relationship!=='string'||typeof defaults.category!=='string') {
    throw new HttpError(503,'unavailable','Listas de qualificação sem valores padrão ativos');
  }
  return {status:defaults.status,relationship:defaults.relationship,category:defaults.category};
}

export async function requireContactOption(client:pg.PoolClient,organizationId:string,kind:ContactOptionKind,name:string,allowInactive=false):Promise<void> {
  const row=(await client.query<{active:boolean}>(
    'SELECT active FROM public.contact_qualification_options WHERE organization_id=$1 AND kind=$2 AND name=$3',[organizationId,kind,name])).rows[0];
  if(!row||(!allowInactive&&!row.active)) fail(`Opção de ${kind} indisponível`);
}

async function listOptions(client:pg.PoolClient,organizationId:string,includeUsage:boolean) {
  const rows=(await client.query<OptionRow>(
    `SELECT o.id,o.kind,o.name,o.system_code,o.is_default,o.active,o.sort_order,
      ${includeUsage?'o.ever_used':'false'} AS ever_used,
      ${includeUsage?`o.ever_used OR CASE o.kind
        WHEN 'status' THEN EXISTS (SELECT 1 FROM public.contacts c WHERE c.organization_id=o.organization_id AND c.status=o.name)
          OR EXISTS (SELECT 1 FROM public.contact_status_history h WHERE h.organization_id=o.organization_id AND (h.previous_status=o.name OR h.new_status=o.name))
        WHEN 'origin' THEN EXISTS (SELECT 1 FROM public.contacts c WHERE c.organization_id=o.organization_id AND c.origin=o.name)
        WHEN 'relationship' THEN EXISTS (SELECT 1 FROM public.contacts c WHERE c.organization_id=o.organization_id AND c.relationship=o.name)
        ELSE EXISTS (SELECT 1 FROM public.contacts c WHERE c.organization_id=o.organization_id AND c.category=o.name)
      END`:'false'} AS used
     FROM public.contact_qualification_options o WHERE o.organization_id=$1
     ORDER BY CASE o.kind WHEN 'status' THEN 1 WHEN 'origin' THEN 2 WHEN 'relationship' THEN 3 ELSE 4 END,o.sort_order,lower(o.name)`,[organizationId])).rows;
  const defaults=await contactQualificationDefaults(client,organizationId);
  const items=Object.fromEntries(CONTACT_OPTION_KINDS.map(kind=>[kind,rows.filter(r=>r.kind===kind).map(r=>map(r,includeUsage))]));
  return {items,defaults};
}

export function registerContactQualificationRoutes(app:FastifyInstance,{pool,requireAuth,need}:Deps):void {
  app.get('/api/contact-qualification-options',async(req)=>{
    const p=await requireAuth(req); need(p,'contact.read');
    return withTenant(pool,p.orgId,async c=>{const current=await lockAndReloadSettingsAccess(c,p,need,'contact.read');return listOptions(c,current.orgId,false);});
  });
  app.get('/api/settings/contact-qualification-options',async(req)=>{
    const p=await requireAuth(req); need(p,'access.view');
    return withTenant(pool,p.orgId,async c=>{const current=await lockAndReloadSettingsAccess(c,p,need,'access.view');return listOptions(c,current.orgId,true);});
  });
  app.post('/api/settings/contact-qualification-options',async(req,reply)=>{
    const p=await requireAuth(req); need(p,'access.manage');
    const b=(req.body??{}) as Record<string,unknown>,kind=optionKind(b.kind),name=optionName(b.name);
    try {
      const row=await withTenant(pool,p.orgId,async(c)=>{
        const current=await lockAndReloadSettingsAccess(c,p,need);
        const sortOrder=(await c.query<{next:number}>(
          'SELECT COALESCE(MAX(sort_order),0)+10 AS next FROM public.contact_qualification_options WHERE organization_id=$1 AND kind=$2',[p.orgId,kind])).rows[0].next;
        const created=(await c.query<OptionRow>(
          `INSERT INTO public.contact_qualification_options(organization_id,kind,name,sort_order)
           VALUES($1,$2,$3,$4) RETURNING id,kind,name,system_code,is_default,active,sort_order,false AS used,ever_used`,[p.orgId,kind,name,sortOrder])).rows[0];
        await audit(c,{orgId:p.orgId,actorId:current.userId,action:'contact_qualification_option_created',objectType:'contact_qualification_option',objectId:created.id,detail:{kind}});
        return map(created);
      });
      return reply.code(201).send(row);
    } catch(err) { return duplicate(err); }
  });
  app.put('/api/settings/contact-qualification-options/:id',async(req)=>{
    const p=await requireAuth(req); need(p,'access.manage');
    const id=(req.params as {id:string}).id; if(!UUID.test(id)) throw new HttpError(404,'not_found','Opção não encontrada');
    const b=(req.body??{}) as Record<string,unknown>,name=optionName(b.name);
    if(typeof b.active!=='boolean') fail('Estado ativo inválido');
    const active=b.active as boolean;
    try {
      return await withTenant(pool,p.orgId,async(c)=>{
        const currentActor=await lockAndReloadSettingsAccess(c,p,need);
        const current=(await c.query<OptionRow>(
          'SELECT id,kind,name,system_code,is_default,active,sort_order,false AS used,ever_used FROM public.contact_qualification_options WHERE id=$1 FOR UPDATE',[id])).rows[0];
        if(!current) throw new HttpError(404,'not_found','Opção não encontrada');
        if(current.is_default&&!active) throw new HttpError(409,'default_option_required','O valor padrão precisa permanecer ativo');
        if(current.system_code&&current.active&&!active) throw new HttpError(409,'system_option_required','Este valor faz parte das regras aprovadas e não pode ser inativado');
        const updated=(await c.query<OptionRow>(
          `UPDATE public.contact_qualification_options SET name=$2,active=CASE WHEN name<>$2 THEN true ELSE $3 END,updated_at=now()
           WHERE id=$1 RETURNING id,kind,name,system_code,is_default,active,sort_order,false AS used,ever_used`,[id,name,active])).rows[0];
        if(current.name!==name) {
          const column=COLUMN[current.kind];
          await c.query(`UPDATE public.contacts SET ${column}=$3,updated_at=now() WHERE organization_id=$1 AND ${column}=$2`,[p.orgId,current.name,name]);
          await c.query('UPDATE public.contact_qualification_options SET active=$2 WHERE id=$1',[id,active]);
          updated.active=active;
        }
        const usedRow=(await c.query<{used:boolean}>(
          `SELECT CASE $2::text WHEN 'status' THEN EXISTS(SELECT 1 FROM public.contacts WHERE organization_id=$1 AND status=$3)
           WHEN 'origin' THEN EXISTS(SELECT 1 FROM public.contacts WHERE organization_id=$1 AND origin=$3)
           WHEN 'relationship' THEN EXISTS(SELECT 1 FROM public.contacts WHERE organization_id=$1 AND relationship=$3)
           ELSE EXISTS(SELECT 1 FROM public.contacts WHERE organization_id=$1 AND category=$3) END AS used`,[p.orgId,current.kind,name])).rows[0];
        updated.used=usedRow.used||updated.ever_used;
        await audit(c,{orgId:p.orgId,actorId:currentActor.userId,action:'contact_qualification_option_updated',objectType:'contact_qualification_option',objectId:id,detail:{kind:current.kind,active,renamed:current.name!==name}});
        return map(updated);
      });
    } catch(err) { return duplicate(err); }
  });
  app.delete('/api/settings/contact-qualification-options/:id',async(req,reply)=>{
    const p=await requireAuth(req); need(p,'access.manage');
    const id=(req.params as {id:string}).id; if(!UUID.test(id)) throw new HttpError(404,'not_found','Opção não encontrada');
    await withTenant(pool,p.orgId,async(c)=>{
      const currentActor=await lockAndReloadSettingsAccess(c,p,need);
      const current=(await c.query<{id:string;kind:ContactOptionKind;name:string;system_code:string|null;is_default:boolean;ever_used:boolean}>(
        'SELECT id,kind,name,system_code,is_default,ever_used FROM public.contact_qualification_options WHERE id=$1 FOR UPDATE',[id])).rows[0];
      if(!current) throw new HttpError(404,'not_found','Opção não encontrada');
      if(current.system_code||current.is_default) throw new HttpError(409,'system_option_required','Este valor faz parte das listas padrão e não pode ser excluído');
      const used=await c.query(
        current.kind==='status'
          ? `SELECT 1 FROM public.contacts WHERE organization_id=$1 AND status=$2 UNION ALL SELECT 1 FROM public.contact_status_history WHERE organization_id=$1 AND (previous_status=$2 OR new_status=$2) LIMIT 1`
          : `SELECT 1 FROM public.contacts WHERE organization_id=$1 AND ${COLUMN[current.kind]}=$2 LIMIT 1`,[p.orgId,current.name]);
      if(current.ever_used||used.rowCount) throw new HttpError(409,'option_in_use','A opção já foi usada; inative-a para preservar os registros');
      await c.query('DELETE FROM public.contact_qualification_options WHERE id=$1',[id]);
      await audit(c,{orgId:p.orgId,actorId:currentActor.userId,action:'contact_qualification_option_deleted',objectType:'contact_qualification_option',objectId:id,detail:{kind:current.kind}});
    });
    return reply.code(204).send();
  });
}
