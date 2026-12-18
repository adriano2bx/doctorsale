/** CTT-21: registro append-only de atividades realizadas no contato; tipos vêm do catálogo C-08 ativo da organização. */
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type pg from 'pg';
import { HttpError, withTenant } from './db.js';
import { audit } from './audit.js';
import type { Permission } from './permissions.js';
import type { Principal } from './app.js';
import { legacyCanonical } from './activity-types.js';
import { contactVisibilitySql, loadUserAccess, lockUserAccessForWrite } from './access-scope.js';

interface ActivityRow { id:string;activity_type:string;activity_type_id:string|null;description:string;occurred_at:Date;responsible_user_id:string;responsible_name:string;recorded_by_user_id:string;recorded_by_name:string;created_at:Date;state:'realized'|'scheduled'|'completed';reminder_offset_minutes:number|null;completed_at:Date|null;completed_by_user_id:string|null;completed_by_name?:string|null }
interface ActivityTypeRow { id:string;name:string;behavior:string;active:boolean }
interface Deps { pool:pg.Pool;requireAuth:(req:FastifyRequest)=>Promise<Principal>;need:(p:Principal,perm:Permission)=>void }
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function invalid(message:string):never { throw new HttpError(400,'validation_error',message); }
function contactId(value:unknown):string { if(typeof value!=='string'||!UUID.test(value))throw new HttpError(404,'not_found','Contato não encontrado');return value; }
function description(value:unknown):string { if(typeof value!=='string')return invalid('Descrição inválida');const v=value.trim();if([...v].length<3||[...v].length>2000)return invalid('A descrição deve ter de 3 a 2.000 caracteres');return v; }
/** Como o tipo foi informado: por UUID (`activityTypeId`) ou pelo nome (`type`). */
type TypeRef = { byId:true; id:string } | { byId:false; name:string };
function typeRef(body:Record<string,unknown>):TypeRef {
  if(body.activityTypeId!==undefined){
    if(typeof body.activityTypeId!=='string'||!UUID.test(body.activityTypeId))return invalid('Tipo de atividade inválido');
    return {byId:true,id:body.activityTypeId};
  }
  if(typeof body.type!=='string')return invalid('Tipo de atividade inválido');
  const name=body.type.trim();
  if([...name].length<3||[...name].length>80)return invalid('Tipo de atividade inválido');
  return {byId:false,name};
}
function occurredAt(value:unknown,scheduled=false):Date {
  if(typeof value!=='string')return invalid('Data/hora ISO com fuso inválida');
  const match=/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,3})?(Z|([+-])(\d{2}):(\d{2}))$/.exec(value);
  if(!match)return invalid('Data/hora ISO com fuso inválida');
  const [,year,month,day,hour,minute,second,zone,,offsetHour,offsetMinute]=match;
  const y=Number(year),m=Number(month),d=Number(day),h=Number(hour),min=Number(minute),sec=Number(second),oh=Number(offsetHour??0),om=Number(offsetMinute??0);
  const maxDay=m>=1&&m<=12?new Date(Date.UTC(y,m,0)).getUTCDate():0;
  if(d<1||d>maxDay||h>23||min>59||sec>59||oh>14||om>59||(oh===14&&om!==0))return invalid('Data/hora inválida');
  const date=new Date(value);if(!Number.isFinite(date.getTime()))return invalid('Data/hora inválida');
  if(scheduled ? date.getTime()<=Date.now() : date.getTime()>Date.now()+60_000)return invalid(scheduled?'A data programada deve estar no futuro':'Uma atividade realizada não pode ter data futura');
  return date;
}
function map(row:ActivityRow,includeDescription:boolean) { return {id:row.id,type:row.activity_type,activityTypeId:row.activity_type_id??null,...(includeDescription?{description:row.description}:{}),occurredAt:row.occurred_at,responsible:{id:row.responsible_user_id,name:row.responsible_name},recordedBy:{id:row.recorded_by_user_id,name:row.recorded_by_name},createdAt:row.created_at,state:row.state,mode:row.state==='scheduled'?'scheduled':'realized',reminderOffsetMinutes:row.reminder_offset_minutes,completedAt:row.completed_at,completedBy:row.completed_by_user_id?{id:row.completed_by_user_id,name:row.completed_by_name??''}:null,source:'manual' as const}; }
async function lockAndLoadActivityActor(c:pg.PoolClient,p:Principal):Promise<NonNullable<Awaited<ReturnType<typeof loadUserAccess>>>> {
  // Profile, user and group access writes take this lock exclusively. Reload the
  // actor's effective grants and contact view under its shared form and hold it
  // through the activity write and response.
  await lockUserAccessForWrite(c,p.orgId);
  const access=await loadUserAccess(c,p.userId);
  if(!access?.userActive||!access.profileActive||!access.permissions.has('contact.write')||!access.permissions.has('contact.sensitive.read')) {
    throw new HttpError(403,'forbidden','Permissão insuficiente');
  }
  return access;
}
const SELECT=`SELECT a.id,a.activity_type,a.activity_type_id,a.description,a.occurred_at,a.responsible_user_id,ru.full_name AS responsible_name,
    a.recorded_by_user_id,au.full_name AS recorded_by_name,a.created_at,a.state,a.reminder_offset_minutes,a.completed_at,a.completed_by_user_id,cu.full_name AS completed_by_name
  FROM public.contact_activities a
  JOIN public.users ru ON ru.id=a.responsible_user_id AND ru.organization_id=a.organization_id
  JOIN public.users au ON au.id=a.recorded_by_user_id AND au.organization_id=a.organization_id
  LEFT JOIN public.users cu ON cu.id=a.completed_by_user_id AND cu.organization_id=a.organization_id`;

/**
 * Resolve o tipo do registro dentro da transação e bloqueia a linha (FOR UPDATE).
 * Por nome: 1) nome atual do catálogo; 2) alias persistido (activity_type_aliases), que segue o id do tipo;
 * 3) só se nenhum dos dois existir, nome legado de CTT-21 é aceito como atividade sem vínculo.
 * Tipo encontrado e inativo → 409, inclusive por alias: renomear ou inativar não contorna o bloqueio.
 */
async function resolveType(c:pg.PoolClient,orgId:string,ref:TypeRef):Promise<{typeId:string|null;snapshot:string}> {
  if(ref.byId){
    const t=(await c.query<ActivityTypeRow>('SELECT id,name,behavior,active FROM public.activity_types WHERE organization_id=$1 AND id=$2 FOR UPDATE',[orgId,ref.id])).rows[0];
    if(!t)throw new HttpError(400,'validation_error','Tipo de atividade ativo da organização não encontrado');
    return found(c,orgId,t,t.name);
  }
  const byName=(await c.query<ActivityTypeRow>('SELECT id,name,behavior,active FROM public.activity_types WHERE organization_id=$1 AND lower(name)=lower($2) FOR UPDATE',[orgId,ref.name])).rows[0];
  // Entrada legada usa a grafia canônica da lista (ex.: `WhatsApp`), mesmo que o catálogo use outra (`Whatsapp`).
  if(byName)return found(c,orgId,byName,legacyCanonical(ref.name)??byName.name);
  const byAlias=(await c.query<ActivityTypeRow & {alias_name:string}>(`SELECT t.id,t.name,t.behavior,t.active,al.alias_name
      FROM public.activity_type_aliases al
      JOIN public.activity_types t ON t.id=al.activity_type_id AND t.organization_id=al.organization_id
     WHERE al.organization_id=$1 AND lower(al.alias_name)=lower($2) FOR UPDATE OF t`,[orgId,ref.name])).rows[0];
  if(byAlias)return found(c,orgId,byAlias,byAlias.alias_name);
  const legacy=legacyCanonical(ref.name);
  if(!legacy)throw new HttpError(400,'validation_error','Tipo de atividade ativo da organização não encontrado');
  return {typeId:null,snapshot:legacy};
}
async function found(c:pg.PoolClient,orgId:string,t:ActivityTypeRow,snapshot:string):Promise<{typeId:string;snapshot:string}> {
  if(!t.active)throw new HttpError(409,'activity_type_inactive','Este tipo de atividade está inativo e não pode ser usado em novos registros');
  await c.query('UPDATE public.activity_types SET ever_used=true WHERE organization_id=$1 AND id=$2',[orgId,t.id]);
  return {typeId:t.id,snapshot};
}

export function registerContactActivityRoutes(app:FastifyInstance,{pool,requireAuth,need}:Deps):void {
  app.get('/api/contact-activity-types',async req=>{
    const p=await requireAuth(req);need(p,'contact.read');need(p,'contact.sensitive.read');
    return withTenant(pool,p.orgId,async c=>{
      await lockUserAccessForWrite(c,p.orgId);
      const access=await loadUserAccess(c,p.userId);
      if(!access?.userActive)throw new HttpError(401,'unauthenticated','Sessão inválida');
      if(!access.profileActive||!access.permissions.has('contact.read')||!access.permissions.has('contact.sensitive.read'))throw new HttpError(403,'forbidden','Permissão insuficiente');
      return {items:(await c.query<ActivityTypeRow>(
        'SELECT id,name,behavior,active FROM public.activity_types WHERE organization_id=$1 AND active ORDER BY sort_order,lower(name)',[p.orgId]
      )).rows.map(r=>({id:r.id,name:r.name,behavior:r.behavior}))};
    });
  });
  app.get('/api/contacts/:id/activities',async req=>{
    const p=await requireAuth(req);need(p,'contact.read');const id=contactId((req.params as {id:string}).id);
    return withTenant(pool,p.orgId,async c=>{
      await lockUserAccessForWrite(c,p.orgId);
      const access=await loadUserAccess(c,p.userId);
      if(!access?.userActive)throw new HttpError(401,'unauthenticated','Sessão inválida');
      if(!access.profileActive||!access.permissions.has('contact.read'))throw new HttpError(403,'forbidden','Permissão insuficiente');
      const exists=(await c.query(`SELECT 1 FROM public.contacts ct WHERE ct.id=$1 AND ${contactVisibilitySql('ct',access.contactView,2,3)}`,[id,p.orgId,p.userId])).rowCount;
      if(!exists)throw new HttpError(404,'not_found','Contato não encontrado');
      if(!access.permissions.has('contact.sensitive.read'))return {items:[]};
      const rows=(await c.query<ActivityRow>(`${SELECT} JOIN public.contacts ct ON ct.id=a.contact_id AND ${contactVisibilitySql('ct',access.contactView,1,3)} WHERE a.organization_id=$1 AND a.contact_id=$2 ORDER BY a.occurred_at DESC,a.created_at DESC,a.id DESC LIMIT 100`,[p.orgId,id,p.userId])).rows;
      return {items:rows.map(row=>map(row,access.permissions.has('contact.sensitive.read')))};
    });
  });
  app.post('/api/contacts/:id/activities',async(req,reply)=>{
    const p=await requireAuth(req);need(p,'contact.write');need(p,'contact.sensitive.read');const id=contactId((req.params as {id:string}).id);
    const body=(req.body??{}) as Record<string,unknown>;
    const mode=body.mode===undefined?'realized':body.mode;
    if(mode!=='realized'&&mode!=='scheduled')return invalid('Modo de atividade inválido');
    const scheduled=mode==='scheduled',ref=typeRef(body),detail=description(body.description),when=occurredAt(body.occurredAt,scheduled);
    const reminderOffset=body.reminderOffsetMinutes;
    if(scheduled&&![0,15,60,1440].includes(reminderOffset as number))return invalid('Escolha quando avisar: na hora, 15 min, 1 h ou 1 dia antes');
    if(!scheduled&&reminderOffset!==undefined)return invalid('Lembrete só pode ser definido em atividade programada');
    const responsibleId=body.responsibleUserId===undefined?p.userId:body.responsibleUserId;
    if(typeof responsibleId!=='string'||!UUID.test(responsibleId))return invalid('Responsável inválido');
    const created=await withTenant(pool,p.orgId,async c=>{
      const actorAccess=await lockAndLoadActivityActor(c,p);
      const exists=(await c.query(`SELECT 1 FROM public.contacts ct WHERE ct.id=$1 AND ${contactVisibilitySql('ct',actorAccess.contactView,2,3)} FOR UPDATE OF ct`,[id,p.orgId,p.userId])).rowCount;
      if(!exists)throw new HttpError(404,'not_found','Contato não encontrado');
      const responsible=await loadUserAccess(c,responsibleId);
      if(!responsible?.userActive||!responsible.profileActive)throw new HttpError(400,'validation_error','Responsável ativo da organização não encontrado');
      if(!responsible.permissions.has('contact.sensitive.read'))throw new HttpError(400,'validation_error','O responsável precisa ter acesso a dados sensíveis para receber esta atividade');
      const responsibleCanSeeContact=(await c.query(`SELECT 1 FROM public.contacts ct WHERE ct.id=$1 AND ${contactVisibilitySql('ct',responsible.contactView,2,3)}`,[id,p.orgId,responsible.userId])).rowCount;
      if(!responsibleCanSeeContact)throw new HttpError(400,'validation_error','O responsável precisa ter acesso a este contato');
      // Tipo resolvido e bloqueado (FOR UPDATE) na mesma transação do INSERT: exclusão e inativação concorrentes ficam serializadas.
      const {typeId,snapshot}=await resolveType(c,p.orgId,ref);
      const row=(await c.query<ActivityRow>(`INSERT INTO public.contact_activities(organization_id,contact_id,activity_type,activity_type_id,description,occurred_at,responsible_user_id,recorded_by_user_id,state,reminder_offset_minutes)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id,activity_type,activity_type_id,description,occurred_at,responsible_user_id,$11::text AS responsible_name,recorded_by_user_id,$12::text AS recorded_by_name,created_at,state,reminder_offset_minutes,completed_at,completed_by_user_id,NULL::text AS completed_by_name`,
        [p.orgId,id,snapshot,typeId,detail,when,responsibleId,p.userId,mode,scheduled?reminderOffset:null,responsible.name,p.userName])).rows[0];
      const visibleRow=(await c.query<ActivityRow>(`${SELECT} JOIN public.contacts ct ON ct.id=a.contact_id AND ${contactVisibilitySql('ct',actorAccess.contactView,1,4)} WHERE a.organization_id=$1 AND a.contact_id=$2 AND a.id=$3`,[p.orgId,id,row.id,p.userId])).rows[0];
      if(!visibleRow)throw new HttpError(404,'not_found','Contato não encontrado');
      await audit(c,{orgId:p.orgId,actorId:p.userId,action:scheduled?'contact_activity_scheduled':'contact_activity_recorded',objectType:'contact_activity',objectId:row.id,detail:{count:1}});
      return map(visibleRow,true);
    });
    return reply.code(201).send(created);
  });

  app.post('/api/contacts/:id/activities/:activityId/complete',async req=>{
    const p=await requireAuth(req);need(p,'contact.write');need(p,'contact.sensitive.read');
    const params=req.params as {id:string;activityId:string},id=contactId(params.id);
    if(!UUID.test(params.activityId))throw new HttpError(404,'not_found','Atividade não encontrada');
    return withTenant(pool,p.orgId,async c=>{
      const actorAccess=await lockAndLoadActivityActor(c,p);
      // Lock the contact as well as the activity. A concurrent account-manager change
      // must serialize with completion so contact_view cannot be lost between authorize
      // and mutation/response.
      const current=(await c.query<ActivityRow>(`${SELECT} JOIN public.contacts ct ON ct.id=a.contact_id AND ${contactVisibilitySql('ct',actorAccess.contactView,1,4)} WHERE a.organization_id=$1 AND a.contact_id=$2 AND a.id=$3 FOR UPDATE OF ct,a`,[p.orgId,id,params.activityId,p.userId])).rows[0];
      if(!current)throw new HttpError(404,'not_found','Atividade não encontrada');
      if(current.state==='completed')return map(current,true);
      if(current.state!=='scheduled')throw new HttpError(409,'activity_not_scheduled','Somente uma atividade programada pode ser marcada como realizada');
      const updated=(await c.query<ActivityRow>(`UPDATE public.contact_activities SET state='completed',completed_at=now(),completed_by_user_id=$4
        WHERE organization_id=$1 AND contact_id=$2 AND id=$3 AND state='scheduled'
        RETURNING id,activity_type,activity_type_id,description,occurred_at,responsible_user_id,NULL::text AS responsible_name,recorded_by_user_id,NULL::text AS recorded_by_name,created_at,state,reminder_offset_minutes,completed_at,completed_by_user_id,NULL::text AS completed_by_name`,[p.orgId,id,params.activityId,p.userId])).rows[0];
      const full=(await c.query<ActivityRow>(`${SELECT} JOIN public.contacts ct ON ct.id=a.contact_id AND ${contactVisibilitySql('ct',actorAccess.contactView,1,4)} WHERE a.organization_id=$1 AND a.contact_id=$2 AND a.id=$3`,[p.orgId,id,params.activityId,p.userId])).rows[0];
      if(!full)throw new HttpError(404,'not_found','Atividade não encontrada');
      await audit(c,{orgId:p.orgId,actorId:p.userId,action:'contact_activity_completed',objectType:'contact_activity',objectId:updated.id,detail:{count:1}});
      return map(full,true);
    });
  });
}
