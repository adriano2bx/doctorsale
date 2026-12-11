import { useEffect, useState } from 'react';
import { ApiError, api, can, type Me } from './api';
import { Icon } from './shell';

type Notification={id:string;activityId:string;contactId:string;contactName:string;type:string;scheduledAt:string;createdAt:string;readAt:string|null;state:string};
type Inbox={unreadCount:number;items:Notification[]};

export function ActivityNotifications({me}:{me:Me}){
 const [data,setData]=useState<Inbox>({unreadCount:0,items:[]}),[open,setOpen]=useState(false),[error,setError]=useState(''),[busy,setBusy]=useState<string|null>(null);
 const load=async()=>{try{setData(await api<Inbox>('GET','/api/notifications'));setError('')}catch(e){setError(e instanceof ApiError?e.message:'Lembretes indisponíveis')}};
 useEffect(()=>{if(!can(me,'contact.read'))return;void load();const timer=window.setInterval(()=>void load(),15000);return()=>window.clearInterval(timer)},[me.user.id]);
 if(!can(me,'contact.read'))return null;
 const markRead=async(item:Notification)=>{if(item.readAt)return;setBusy(item.id);try{await api('POST',`/api/notifications/${item.id}/read`);await load()}catch(e){setError(e instanceof ApiError?e.message:'Não foi possível marcar como lido')}finally{setBusy(null)}};
 return <div className="activity-notifications"><button className="icon-button" type="button" aria-label={`Lembretes${data.unreadCount?`, ${data.unreadCount} não lidos`:''}`} aria-expanded={open} onClick={()=>{setOpen(v=>!v);if(!open)void load()}}><Icon name="bell" size={18}/>{data.unreadCount>0&&<span className="notification-count">{data.unreadCount>99?'99+':data.unreadCount}</span>}</button>
 {open&&<section className="notification-popover" aria-label="Lembretes de atividades"><header><strong>Lembretes</strong><button className="ghost" type="button" onClick={()=>void load()}>Atualizar</button></header>{error&&<p className="notice error">{error}</p>}{data.items.length===0?<p className="muted small">Nenhum lembrete por enquanto.</p>:<ul>{data.items.map(item=><li key={item.id} className={item.readAt?'read':''}><div><strong>{item.type}</strong><span>{item.contactName}</span><time dateTime={item.scheduledAt}>{new Date(item.scheduledAt).toLocaleString('pt-BR')}</time><small>{item.state==='completed'?'Marcada como realizada':'Atividade programada'}</small></div>{!item.readAt&&<button className="ghost small" type="button" disabled={busy===item.id} onClick={()=>void markRead(item)}>{busy===item.id?'Salvando…':'Marcar lido'}</button>}</li>)}</ul>}<p className="muted tiny">Avisos internos atribuídos a você. Nenhuma mensagem é enviada por canais externos.</p></section>}</div>;
}
