/** C-08 / MK-127: catálogo de tipos e comportamentos; não executa atividades. Aliases legados de CTT-21 seguem o id do tipo. */
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type pg from 'pg';
import { HttpError, withTenant } from './db.js';
import { audit } from './audit.js';
import type { Permission } from './permissions.js';
import type { Principal } from './app.js';
import { loadUserAccess, lockUserAccessForWrite } from './access-scope.js';

export const ACTIVITY_BEHAVIORS = ['Mensagem por canal','Ligação','Reunião online','Reunião presencial','Reunião interna','Tarefa simples'] as const;
type Behavior = typeof ACTIVITY_BEHAVIORS[number];
/** Dez nomes legados de CTT-21: aceitos como alias (sem diferenciar maiúsculas), gravados na grafia canônica. */
export const LEGACY_ACTIVITY_TYPES = ['E-mail','WhatsApp','Telegram','Direct','Ligação','Reunião','Almoço','Evento','Envio de proposta','Atividade de prospecção'] as const;
const LEGACY_BY_KEY = new Map<string,string>(LEGACY_ACTIVITY_TYPES.map(n=>[n.toLowerCase(),n]));
/** Grafia canônica do nome legado, ou `undefined` se o nome não é um dos dez. */
export function legacyCanonical(name:string):string|undefined { return LEGACY_BY_KEY.get(name.toLowerCase()); }

interface Row { id:string; name:string; behavior:Behavior; active:boolean; ever_used:boolean; sort_order:number; created_at:Date; updated_at:Date }
interface Deps { pool:pg.Pool; requireAuth:(req:FastifyRequest)=>Promise<Principal>; need:(p:Principal,perm:Permission)=>void }
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const RETURNING='id,name,behavior,active,ever_used,sort_order,created_at,updated_at';
function invalid(field:string):never { throw new HttpError(400,'validation_error',`Campo inválido: ${field}`); }
function name(v:unknown):string { if(typeof v!=='string')return invalid('name');const s=v.trim();if([...s].length<3||[...s].length>80)return invalid('name');return s; }
function behavior(v:unknown):Behavior { if(typeof v!=='string'||!(ACTIVITY_BEHAVIORS as readonly string[]).includes(v))return invalid('behavior');return v as Behavior; }
function map(r:Row) { return {id:r.id,name:r.name,behavior:r.behavior,active:r.active,everUsed:r.ever_used,sortOrder:r.sort_order,createdAt:r.created_at,updatedAt:r.updated_at}; }
function duplicate(e:unknown):never {
  const err=e as {code?:string;constraint?:string};
  if(err.code==='23505'&&err.constraint==='activity_type_aliases_name_ci')throw new HttpError(409,'alias_conflict','Este nome é alias legado de outro tipo de atividade');
  if(err.code==='23505')throw new HttpError(409,'duplicate_name','Já existe um tipo de atividade com esse nome');
  throw e;
}

/**
 * Garante que um nome legado pertença a este tipo. Alias de outro tipo → 409 `alias_conflict`, sem alterar nada.
 * Nomes fora da lista legada não geram alias.
 */
export async function ensureLegacyAlias(c:pg.PoolClient,orgId:string,typeId:string,typeName:string):Promise<void> {
  const canonical=legacyCanonical(typeName);
  if(!canonical)return;
  const owner=(await c.query<{activity_type_id:string}>(
    'SELECT activity_type_id FROM public.activity_type_aliases WHERE organization_id=$1 AND lower(alias_name)=lower($2)',[orgId,canonical])).rows[0];
  if(owner){
    if(owner.activity_type_id===typeId)return;
    throw new HttpError(409,'alias_conflict','Este nome é alias legado de outro tipo de atividade');
  }
  await c.query('INSERT INTO public.activity_type_aliases(organization_id,activity_type_id,alias_name) VALUES($1,$2,$3)',[orgId,typeId,canonical]);
}

/**
 * Atividades sem vínculo cujo snapshot coincide com o nome do tipo ou com um alias dele marcam o tipo como usado.
 * As linhas históricas não são alteradas (vínculo e snapshot preservados).
 */
export async function markHistoricalUse(c:pg.PoolClient,orgId:string,typeId:string):Promise<void> {
  await c.query(`UPDATE public.activity_types t SET ever_used=true
    WHERE t.organization_id=$1 AND t.id=$2 AND t.ever_used=false
      AND EXISTS (SELECT 1 FROM public.contact_activities a
        WHERE a.organization_id=$1 AND a.activity_type_id IS NULL
          AND (lower(a.activity_type)=lower(t.name)
            OR lower(a.activity_type) IN (SELECT lower(al.alias_name) FROM public.activity_type_aliases al
                                          WHERE al.organization_id=$1 AND al.activity_type_id=t.id)))`,[orgId,typeId]);
}

export function registerActivityTypeRoutes(app:FastifyInstance,{pool,requireAuth,need}:Deps):void {
  const lockAndLoadAccess=async(c:pg.PoolClient,p:Principal,required:readonly Permission[]):Promise<Principal>=>{
    await lockUserAccessForWrite(c,p.orgId);
    const access=await loadUserAccess(c,p.userId);
    if(!access?.userActive)throw new HttpError(401,'unauthenticated','Sessão inválida');
    if(!access.profileActive)throw new HttpError(403,'forbidden','Permissão insuficiente');
    const current:Principal={...p,profile:{id:access.profileId,name:access.profileName,isMaster:access.isMaster},permissions:access.permissions,
      conversationView:access.conversationView,contactView:access.contactView,channelIds:access.channels.map(x=>x.id),queueIds:access.queues.map(x=>x.id),
      scope:{channels:access.channels,queues:access.queues}};
    for(const permission of required)need(current,permission);
    return current;
  };
  app.get('/api/settings/activity-types',async req=>{
    const p=await requireAuth(req);need(p,'access.view');
    return withTenant(pool,p.orgId,async c=>{await lockAndLoadAccess(c,p,['access.view']);return {items:(await c.query<Row>(
      'SELECT id,name,behavior,active,ever_used,sort_order,created_at,updated_at FROM public.activity_types ORDER BY sort_order,lower(name)'
    )).rows.map(map)};});
  });
  app.post('/api/settings/activity-types',async(req,reply)=>{
    const p=await requireAuth(req);need(p,'access.manage');const b=(req.body??{}) as Record<string,unknown>,n=name(b.name),kind=behavior(b.behavior);
    try{return await withTenant(pool,p.orgId,async c=>{const current=await lockAndLoadAccess(c,p,['access.manage']);const sort=(await c.query<{n:number}>(
      'SELECT COALESCE(MAX(sort_order),0)+10 AS n FROM public.activity_types WHERE organization_id=$1',[current.orgId])).rows[0].n;
      const inserted=(await c.query<Row>(`INSERT INTO public.activity_types(organization_id,name,behavior,sort_order) VALUES($1,$2,$3,$4)
        RETURNING ${RETURNING}`,[current.orgId,n,kind,sort])).rows[0];
      await ensureLegacyAlias(c,current.orgId,inserted.id,n);
      await markHistoricalUse(c,current.orgId,inserted.id);
      const row=(await c.query<Row>(`SELECT ${RETURNING} FROM public.activity_types WHERE id=$1`,[inserted.id])).rows[0];
      await audit(c,{orgId:current.orgId,actorId:current.userId,action:'activity_type_created',objectType:'activity_type',objectId:row.id,detail:{behavior:kind}});
      return reply.code(201).send(map(row));});}catch(e){return duplicate(e);}
  });
  app.put('/api/settings/activity-types/:id',async req=>{
    const p=await requireAuth(req);need(p,'access.manage');const id=(req.params as {id:string}).id;if(!UUID.test(id))throw new HttpError(404,'not_found','Tipo de atividade não encontrado');
    const b=(req.body??{}) as Record<string,unknown>,n=name(b.name),kind=behavior(b.behavior);if(typeof b.active!=='boolean')return invalid('active');const active=b.active as boolean;
    try{return await withTenant(pool,p.orgId,async c=>{const current=await lockAndLoadAccess(c,p,['access.manage']);const updated=(await c.query<Row>(`UPDATE public.activity_types SET name=$2,behavior=$3,active=$4,updated_at=now()
      WHERE id=$1 AND organization_id=$5 RETURNING ${RETURNING}`,[id,n,kind,active,current.orgId])).rows[0];
      if(!updated)throw new HttpError(404,'not_found','Tipo de atividade não encontrado');
      await ensureLegacyAlias(c,current.orgId,id,n);
      await markHistoricalUse(c,current.orgId,id);
      const row=(await c.query<Row>(`SELECT ${RETURNING} FROM public.activity_types WHERE id=$1`,[id])).rows[0];
      await audit(c,{orgId:current.orgId,actorId:current.userId,action:'activity_type_updated',objectType:'activity_type',objectId:id,detail:{behavior:kind,active}});return map(row);});}catch(e){return duplicate(e);}
  });
  app.delete('/api/settings/activity-types/:id',async req=>{
    const p=await requireAuth(req);need(p,'access.manage');const id=(req.params as {id:string}).id;if(!UUID.test(id))throw new HttpError(404,'not_found','Tipo de atividade não encontrado');
    return withTenant(pool,p.orgId,async c=>{const current=await lockAndLoadAccess(c,p,['access.manage']);const row=(await c.query<{id:string;ever_used:boolean}>(
      'SELECT id,ever_used FROM public.activity_types WHERE id=$1 AND organization_id=$2 FOR UPDATE',[id,current.orgId])).rows[0];
      if(!row)throw new HttpError(404,'not_found','Tipo de atividade não encontrado');
      if(row.ever_used)throw new HttpError(409,'activity_type_in_use','Tipos já utilizados não podem ser excluídos; inative o tipo.');
      // Aliases do tipo são removidos em cascata pela FK composta (o tipo nunca foi usado).
      await c.query('DELETE FROM public.activity_types WHERE id=$1 AND organization_id=$2',[id,current.orgId]);
      await audit(c,{orgId:current.orgId,actorId:current.userId,action:'activity_type_deleted',objectType:'activity_type',objectId:id,detail:{}});return {ok:true};
    });
  });
}
