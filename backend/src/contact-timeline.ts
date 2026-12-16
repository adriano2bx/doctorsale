/** CTT-20: unified timeline over sources implemented in the local product. */
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type pg from 'pg';
import { HttpError, withTenant } from './db.js';
import type { Permission } from './permissions.js';
import type { Principal } from './app.js';
import { visibility } from './app.js';
import { contactVisibilitySql, loadUserAccess, lockUserAccessForWrite } from './access-scope.js';

type Filter='all'|'scheduled'|'realized'|'collected';
interface Deps {pool:pg.Pool;requireAuth:(req:FastifyRequest)=>Promise<Principal>;need:(p:Principal,perm:Permission)=>void;visibility:typeof visibility}
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FILTERS=new Set<Filter>(['all','scheduled','realized','collected']);

type TimelineSortItem={id:string;occurredAt:Date};

export function sortTimelineItems<T extends TimelineSortItem>(items:T[]):T[]{
 return items.sort((a,b)=>b.occurredAt.getTime()-a.occurredAt.getTime()||a.id.localeCompare(b.id));
}

export function registerContactTimelineRoutes(app:FastifyInstance,{pool,requireAuth,need}:Deps):void{
 app.get('/api/contacts/:id/timeline',async req=>{
  const p=await requireAuth(req);need(p,'contact.read');
  const id=(req.params as {id:string}).id;if(!UUID.test(id))throw new HttpError(404,'not_found','Contato não encontrado');
  const raw=(req.query as {filter?:string}).filter??'all';if(!FILTERS.has(raw as Filter))throw new HttpError(400,'validation_error','Filtro de linha do tempo inválido');
  const filter=raw as Filter;
  return withTenant(pool,p.orgId,async c=>{
   await lockUserAccessForWrite(c,p.orgId);
   const access=await loadUserAccess(c,p.userId);
   if(!access?.userActive)throw new HttpError(401,'unauthenticated','Sessão inválida');
   if(!access.profileActive||!access.permissions.has('contact.read'))throw new HttpError(403,'forbidden','Permissão insuficiente');
   const current:Principal={...p,profile:{...p.profile,isMaster:access.isMaster},permissions:access.permissions,contactView:access.contactView,conversationView:access.conversationView,channelIds:access.channels.map(x=>x.id),queueIds:access.queues.map(x=>x.id),scope:{channels:access.channels,queues:access.queues}};
   // Timeline contém eventos pessoais: autorizar o contato antes de consultar qualquer fonte do histórico.
   if(!(await c.query(`SELECT 1 FROM public.contacts ct WHERE ct.id=$1
       AND ${contactVisibilitySql('ct',current.contactView,2,3)}`,[id,current.orgId,current.userId])).rowCount)throw new HttpError(404,'not_found','Contato não encontrado');
   const items:Array<{id:string;kind:string;occurredAt:Date;label:string;description?:string|null;actorName?:string|null;source:string;state?:string;conversationId?:string;status?:string;reminderOffsetMinutes?:number|null}> = [];
   if(current.permissions.has('contact.sensitive.read')&&(filter==='all'||filter==='scheduled'||filter==='realized')){
    const condition=filter==='scheduled'?"AND a.state='scheduled'":filter==='realized'?"AND a.state IN ('realized','completed')":'';
    const activities=(await c.query<{id:string;activity_type:string;description:string;occurred_at:Date;timeline_at:Date;state:string;reminder_offset_minutes:number|null;responsible_name:string}>(
     `SELECT a.id,a.activity_type,a.description,a.occurred_at,CASE WHEN a.state='completed' THEN a.completed_at ELSE a.occurred_at END AS timeline_at,a.state,a.reminder_offset_minutes,u.full_name AS responsible_name
        FROM public.contact_activities a JOIN public.users u ON u.id=a.responsible_user_id AND u.organization_id=a.organization_id
       WHERE a.organization_id=$1 AND a.contact_id=$2 ${condition}
       ORDER BY a.occurred_at DESC,a.id DESC LIMIT 100`,[current.orgId,id])).rows;
    for(const a of activities)items.push({id:`activity:${a.id}`,kind:'activity',occurredAt:a.timeline_at,label:a.activity_type,description:a.description,actorName:a.responsible_name,source:'Atividades',state:a.state,reminderOffsetMinutes:a.reminder_offset_minutes});
   }
   if(filter==='all'||filter==='collected'){
    const statuses=(await c.query<{id:string;previous_status:string|null;new_status:string;reason:string;created_at:Date;actor_name:string}>(
     `SELECT h.id::text,h.previous_status,h.new_status,h.reason,h.created_at,COALESCE(u.full_name,'Sistema') AS actor_name
        FROM public.contact_status_history h LEFT JOIN public.users u ON u.id=h.actor_user_id AND u.organization_id=h.organization_id
       WHERE h.organization_id=$1 AND h.contact_id=$2 ORDER BY h.created_at DESC,h.id DESC LIMIT 100`,[current.orgId,id])).rows;
    for(const h of statuses)items.push({id:`status:${h.id}`,kind:'status',occurredAt:h.created_at,label:`${h.previous_status??'Cadastro'} → ${h.new_status}`,description:current.permissions.has('contact.sensitive.read')?h.reason:null,actorName:h.actor_name,source:'Contatos'});
    const first=(await c.query<{id:string;kind:string;occurred_at:Date;actor_name:string|null}>(
     `SELECT h.id::text,h.kind,h.occurred_at,u.full_name AS actor_name
        FROM public.contact_first_contact_history h LEFT JOIN public.users u ON u.id=h.actor_user_id AND u.organization_id=h.organization_id
       WHERE h.organization_id=$1 AND h.contact_id=$2 ORDER BY h.occurred_at DESC,h.id DESC LIMIT 100`,[current.orgId,id])).rows;
    for(const h of first)items.push({id:`first:${h.id}`,kind:'first_contact',occurredAt:h.occurred_at,label:h.kind==='registered'?'Primeiro contato registrado':h.kind==='second_interaction_removed'?'Selo removido após nova conversa':'Selo removido manualmente',actorName:h.actor_name,source:'Conversas'});
    if(current.permissions.has('conv.view')){
     const vis=visibility(current,'c',3);
     const conversations=(await c.query<{id:string;status:string;opened_at:Date;agent_name:string|null;snippet:string|null}>(
      `SELECT c.id,c.status,c.opened_at,u.full_name AS agent_name,
              (SELECT m.body FROM public.messages m WHERE m.organization_id=c.organization_id AND m.conversation_id=c.id ORDER BY m.created_at DESC,m.id DESC LIMIT 1) AS snippet
         FROM public.conversations c LEFT JOIN public.users u ON u.id=c.assigned_user_id AND u.organization_id=c.organization_id
        WHERE c.organization_id=$1 AND c.contact_id=$2 AND ${vis.sql}
        ORDER BY c.opened_at DESC,c.id DESC LIMIT 100`,[current.orgId,id,...vis.params])).rows;
     for(const x of conversations)items.push({id:`conversation:${x.id}`,kind:'conversation',occurredAt:x.opened_at,label:'Conversa',description:x.snippet,actorName:x.agent_name,source:'Conversas',conversationId:x.id,status:x.status});
    }
   }
   sortTimelineItems(items);
   return {items:items.slice(0,200),unavailableSources:['E-mails','Flows','Agenda de Serviços']};
  });
 });
}
