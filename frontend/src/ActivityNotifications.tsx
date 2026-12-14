import { useEffect, useState } from 'react';
import { ApiError, api, can, type Me } from './api';
import { Icon } from './shell';

type ActivityNotification = { kind:'activity';id:string;activityId:string;contactId:string;contactName:string;type:string;scheduledAt:string;createdAt:string;readAt:string|null;state:string };
type PendingReminder = { kind:'pending';id:string;remindAt:string;createdAt:string;readAt:string|null };
type FlowChecklistNotification = {kind:'flow-checklist';id:string;flowId:string;flowTitle:string;itemLabel:string;stageName:string;createdAt:string;readAt:string|null};
type TransferNotification = {kind:'transfer';id:string;conversationId:string;contactName:string;observation:string|null;createdAt:string;readAt:string|null};
type Notification = ActivityNotification | PendingReminder | FlowChecklistNotification | TransferNotification;
type Inbox = { unreadCount:number;items:Notification[] };

export function ActivityNotifications({me}:{me:Me}) {
  const [data,setData]=useState<Inbox>({unreadCount:0,items:[]});
  const [open,setOpen]=useState(false);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState<string|null>(null);
  const canReadActivities=can(me,'contact.read')&&can(me,'contact.sensitive.read');
  const canReadConversations=can(me,'conv.view');
  // Checklist notifications are scoped to the authenticated recipient, independent of broader flow visibility.
  const canReadFlows=true;
  const load=async()=>{
    try {
      const [activities,pending,flows,transfers]=await Promise.all([
        canReadActivities?api<{unreadCount:number;items:Omit<ActivityNotification,'kind'>[]}>('GET','/api/notifications'):Promise.resolve({unreadCount:0,items:[]}),
        canReadConversations?api<{unreadCount:number;items:Omit<PendingReminder,'kind'>[]}>('GET','/api/conversations/pending-reminders'):Promise.resolve({unreadCount:0,items:[]}),
        canReadFlows?api<{unreadCount:number;items:Omit<FlowChecklistNotification,'kind'>[]}>('GET','/api/flow-checklist-notifications'):Promise.resolve({unreadCount:0,items:[]}),
        canReadConversations?api<{unreadCount:number;items:Omit<TransferNotification,'kind'>[]}>('GET','/api/conversation-transfer-notifications'):Promise.resolve({unreadCount:0,items:[]}),
      ]);
      const items:Notification[]=[
        ...activities.items.map(x=>({...x,kind:'activity' as const})),
        ...pending.items.map(x=>({...x,kind:'pending' as const})),
        ...flows.items.map(x=>({...x,kind:'flow-checklist' as const})),
        ...transfers.items.map(x=>({...x,kind:'transfer' as const})),
      ];
      const stamp=(n:Notification)=>n.kind==='pending'?n.remindAt:n.kind==='activity'?n.scheduledAt:n.createdAt;
      items.sort((a,b)=>Date.parse(stamp(b))-Date.parse(stamp(a)));
      items.splice(50);
      setData({unreadCount:activities.unreadCount+pending.unreadCount+flows.unreadCount+transfers.unreadCount,items});
      setError('');
    } catch(e) { setError(e instanceof ApiError?e.message:'Lembretes indisponíveis'); }
  };
  useEffect(()=>{if(!canReadActivities&&!canReadConversations&&!canReadFlows)return;void load();const timer=window.setInterval(()=>void load(),5000);return()=>window.clearInterval(timer)},[me.user.id,canReadActivities,canReadConversations,canReadFlows]);
  if(!canReadActivities&&!canReadConversations&&!canReadFlows)return null;
  const markRead=async(item:Notification)=>{
    if(item.readAt)return;
    setBusy(item.id);
    try {
      const path=item.kind==='pending'?`/api/conversations/pending-reminders/${item.id}/read`:item.kind==='flow-checklist'?`/api/flow-checklist-notifications/${item.id}/read`:item.kind==='transfer'?`/api/conversation-transfer-notifications/${item.id}/read`:`/api/notifications/${item.id}/read`;
      await api('POST',path);await load();
    } catch(e) { setError(e instanceof ApiError?e.message:'Não foi possível marcar como lido'); }
    finally { setBusy(null); }
  };
  return <div className="activity-notifications">
    <button className="icon-button" type="button" aria-label={`Lembretes${data.unreadCount?`, ${data.unreadCount} não lidos`:''}`} aria-expanded={open} onClick={()=>{setOpen(v=>!v);if(!open)void load()}}><Icon name="bell" size={18}/>{data.unreadCount>0&&<span className="notification-count">{data.unreadCount>99?'99+':data.unreadCount}</span>}</button>
    {open&&<section className="notification-popover" aria-label="Lembretes"><header><strong>Lembretes</strong><button className="ghost" type="button" onClick={()=>void load()}>Atualizar</button></header>
      {error&&<p className="notice error">{error}</p>}
      {data.items.length===0?<p className="muted small">Nenhum lembrete por enquanto.</p>:<ul>{data.items.map(item=><li key={`${item.kind}-${item.id}`} className={item.readAt?'read':''}><div>
        {item.kind==='pending'?<><strong>Pendência para retomar</strong><span>Conversa pendente</span><time dateTime={item.remindAt}>{new Date(item.remindAt).toLocaleString('pt-BR')}</time><small>Lembrete interno</small></>:item.kind==='flow-checklist'?<><strong>Checklist do flow</strong><span>{item.itemLabel} · {item.flowTitle}</span><time dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleString('pt-BR')}</time><small>Etapa: {item.stageName}</small></>:item.kind==='transfer'?<><strong>Transferência recebida</strong><span>{item.contactName}</span>{item.observation&&<small>Observação: {item.observation}</small>}<time dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleString('pt-BR')}</time></>:<><strong>{item.type}</strong><span>{item.contactName}</span><time dateTime={item.scheduledAt}>{new Date(item.scheduledAt).toLocaleString('pt-BR')}</time><small>{item.state==='completed'?'Marcada como realizada':'Atividade programada'}</small></>}
      </div>{!item.readAt&&<button className="ghost small" type="button" disabled={busy===item.id} onClick={()=>void markRead(item)}>{busy===item.id?'Salvando…':'Marcar lido'}</button>}</li>)}</ul>}
      <p className="muted tiny">Avisos internos atribuídos a você. Nenhuma mensagem é enviada por canais externos.</p>
    </section>}
  </div>;
}
