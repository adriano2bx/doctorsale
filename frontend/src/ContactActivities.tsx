import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { ApiError, api, can, type Me } from './api';

type Activity={id:string;type:string;description?:string;occurredAt:string;responsible:{id:string;name:string};source:'manual';state:'realized'|'scheduled'|'completed';mode:'realized'|'scheduled';reminderOffsetMinutes:number|null;completedAt:string|null};
type Person={id:string;name:string};
type CatalogType={id:string;name:string;behavior:string};
type Mode='realized'|'scheduled';
const REMINDERS:[[number,string],[number,string],[number,string],[number,string]]=[[0,'Na hora'],[15,'15 minutos antes'],[60,'1 hora antes'],[1440,'1 dia antes']];
const pad=(n:number)=>String(n).padStart(2,'0');
// Data e hora locais (campos separados, como no mockup). Convertidas para ISO com fuso antes do envio.
function localParts(future=false){const d=new Date(Date.now()+(future?60_000:0));return{date:`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`,time:`${pad(d.getHours())}:${pad(d.getMinutes())}`}}
function reminderLabel(minutes:number|null){return REMINDERS.find(([value])=>value===minutes)?.[1]??'Lembrete'}
const FOCUSABLE='button:not([disabled]),select:not([disabled]),textarea:not([disabled]),input:not([disabled])';

export function ContactActivities({contactId,contactName,me}:{contactId:string;contactName?:string;me:Me}){
 const read=can(me,'contact.read'),write=can(me,'contact.write'),sensitive=can(me,'contact.sensitive.read'),canCreate=write&&sensitive;
 const [items,setItems]=useState<Activity[]>([]),[loaded,setLoaded]=useState(false),[loading,setLoading]=useState(false),[open,setOpen]=useState(false),[mode,setMode]=useState<Mode>('realized'),[types,setTypes]=useState<CatalogType[]>([]),[typesLoaded,setTypesLoaded]=useState(false),[typesError,setTypesError]=useState(''),[typeId,setTypeId]=useState(''),[description,setDescription]=useState(''),[date,setDate]=useState(()=>localParts().date),[time,setTime]=useState(()=>localParts().time),[reminder,setReminder]=useState(60),[responsibleUserId,setResponsibleUserId]=useState(me.user.id),[people,setPeople]=useState<Person[]>([]),[peopleError,setPeopleError]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[formError,setFormError]=useState(''),[notice,setNotice]=useState('');
 const openerRef=useRef<HTMLButtonElement>(null),dialogRef=useRef<HTMLDivElement>(null),firstFieldRef=useRef<HTMLSelectElement>(null);
 const sort=(list:Activity[])=>[...list].sort((a,b)=>Date.parse(b.occurredAt)-Date.parse(a.occurredAt));
 const load=async()=>{setLoading(true);try{const data=await api<{items:Activity[]}>('GET',`/api/contacts/${contactId}/activities`);setItems(data.items);setError('')}catch(e){setError(e instanceof ApiError?e.message:'Não foi possível carregar as atividades.')}finally{setLoaded(true);setLoading(false)}};
 const loadTypes=async()=>{try{const data=await api<{items:CatalogType[]}>('GET','/api/contact-activity-types');setTypes(data.items);setTypesError('');setTypeId(current=>data.items.some(x=>x.id===current)?current:(data.items[0]?.id??''))}catch(e){setTypes([]);setTypeId('');setTypesError(e instanceof ApiError?e.message:'Não foi possível carregar os tipos de atividade.')}finally{setTypesLoaded(true)}};
 const loadPeople=async()=>{try{const data=await api<{items:Person[]}>('GET','/api/contact-assignment-options');setPeople(data.items);setPeopleError('')}catch(e){setPeopleError(e instanceof ApiError?e.message:'Não foi possível carregar os responsáveis.')}};
 useEffect(()=>{if(read)void load()},[contactId,read]);
 useEffect(()=>{if(read&&sensitive)void loadTypes()},[contactId,read,sensitive]);
 useEffect(()=>{if(read)void loadPeople()},[contactId,read]);
 // Foco e teclado do modal: campo inicial ao abrir, Escape fecha, Tab fica preso dentro do diálogo.
 useEffect(()=>{if(open)firstFieldRef.current?.focus()},[open]);
 // Captura: Escape fecha só o modal e não chega ao cartão de contato, que também fecha com Escape.
 useEffect(()=>{if(!open)return;const onKey=(e:KeyboardEvent)=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();closeModal()}};document.addEventListener('keydown',onKey,true);return()=>document.removeEventListener('keydown',onKey,true)},[open,busy]);

 const openModal=()=>{setNotice('');setError('');setMode('realized');setDescription('');setFormError('');const p=localParts();setDate(p.date);setTime(p.time);setOpen(true)};
 // Fechar sem salvar descarta o rascunho; durante o envio o fechamento fica bloqueado para não deixar o resultado sem contexto.
 const closeModal=()=>{if(busy)return;setOpen(false);setFormError('');openerRef.current?.focus()};
 const changeMode=(next:Mode)=>{setMode(next);const p=localParts(next==='scheduled');setDate(p.date);setTime(p.time)};
 const trapTab=(e:ReactKeyboardEvent<HTMLDivElement>)=>{
   if(e.key!=='Tab'||!dialogRef.current)return;
   const items=Array.from(dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE));
   if(items.length===0)return;
   const first=items[0],last=items[items.length-1];
   if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus()}
   else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus()}
 };
 const submit=async(e:FormEvent)=>{
   e.preventDefault();
   if(busy)return;
   // Data e hora locais viram ISO com fuso no envio, no formato do contrato existente.
   const at=new Date(`${date}T${time}`);
   if(Number.isNaN(at.getTime())){setFormError('Informe data e hora válidas.');return}
   const now=Date.now();
   if(mode==='realized'&&at.getTime()>now){setFormError('A atividade realizada não pode ter data futura.');return}
   if(mode==='scheduled'&&at.getTime()<=now){setFormError('A atividade programada precisa ter data e hora futuras.');return}
   setBusy(true);setFormError('');setError('');setNotice('');
   try{
     const created=await api<Activity>('POST',`/api/contacts/${contactId}/activities`,{mode,activityTypeId:typeId,description,occurredAt:at.toISOString(),responsibleUserId,...(mode==='scheduled'?{reminderOffsetMinutes:reminder}:{})});
     setItems(current=>sort([created,...current]).slice(0,100));
     setDescription('');setOpen(false);
     setNotice(created.state==='scheduled'?'Atividade programada. O responsável receberá um lembrete interno.':'Atividade registrada na linha do tempo.');
     openerRef.current?.focus();
   }catch(err){
     setFormError(err instanceof ApiError?err.message:'Não foi possível salvar a atividade.');
     if(err instanceof ApiError&&err.code==='activity_type_inactive')void loadTypes();
   }finally{setBusy(false)}
 };
 const complete=async(item:Activity)=>{setBusy(true);setError('');setNotice('');try{const updated=await api<Activity>('POST',`/api/contacts/${contactId}/activities/${item.id}/complete`);setItems(current=>current.map(row=>row.id===updated.id?updated:row));setNotice('Atividade marcada como realizada.')}catch(e){setError(e instanceof ApiError?e.message:'Não foi possível concluir a atividade.')}finally{setBusy(false)}};
 if(!read)return null;
 const modal=open?createPortal(
   <div className="ca-ovl" onMouseDown={e=>{if(e.target===e.currentTarget)closeModal()}}>
     <div ref={dialogRef} className="ca-mdl" role="dialog" aria-modal="true" aria-labelledby="ca-activity-title" aria-describedby={contactName?'ca-activity-subtitle':undefined} onKeyDown={trapTab}>
       <div className="ca-mdl-h"><h3 id="ca-activity-title">Incluir atividade</h3>{contactName&&<span id="ca-activity-subtitle" className="ca-mdl-sub">{contactName}</span>}<button type="button" className="ca-x" aria-label="Fechar" onClick={closeModal} disabled={busy}>×</button></div>
       <form id="ca-activity-form" className="ca-mdl-form" onSubmit={submit}>
         <div className="ca-mdl-b">
           {formError&&<p className="notice error" role="alert">{formError}</p>}
           <div className="ca-fld"><label className="ca-lbl" htmlFor="ca-type">Tipo de atividade</label>
             <select id="ca-type" ref={firstFieldRef} required value={typeId} onChange={e=>setTypeId(e.target.value)} disabled={busy||types.length===0}>
               {types.length?types.map(x=><option key={x.id} value={x.id} data-behavior={x.behavior}>{x.name}</option>):<option value="">{typesLoaded?'Nenhum tipo ativo':'Carregando tipos…'}</option>}
             </select>
             {typesError&&<span className="notice error" role="alert">{typesError}<button type="button" className="ghost" onClick={()=>void loadTypes()}>Tentar novamente</button></span>}
           </div>
           <div className="ca-fld"><span className="ca-lbl" id="ca-mode-label">Registro</span>
             <div className="ca-seg" role="group" aria-labelledby="ca-mode-label">
               <button type="button" aria-pressed={mode==='realized'} disabled={busy} onClick={()=>changeMode('realized')}>Lançar atividade realizada</button>
               <button type="button" aria-pressed={mode==='scheduled'} disabled={busy} onClick={()=>changeMode('scheduled')}>Programar</button>
             </div>
           </div>
           <div className="ca-fld"><label className="ca-lbl" htmlFor="ca-desc">Descrição</label>
             <textarea id="ca-desc" required minLength={3} maxLength={2000} rows={3} disabled={busy} value={description} onChange={e=>setDescription(e.target.value)} placeholder={mode==='scheduled'?'O que precisa acontecer?':'O que foi feito?'}/>
             <span className="muted small">Não registre dados clínicos, documentos ou outras informações sensíveis neste campo.</span>
           </div>
           <div className="ca-grid3">
             <div className="ca-fld"><label className="ca-lbl" htmlFor="ca-date">{mode==='scheduled'?'Data programada':'Data'}</label><input id="ca-date" type="date" required disabled={busy} value={date} onChange={e=>setDate(e.target.value)}/></div>
             <div className="ca-fld"><label className="ca-lbl" htmlFor="ca-time">Hora</label><input id="ca-time" type="time" required disabled={busy} value={time} onChange={e=>setTime(e.target.value)}/></div>
             <div className="ca-fld"><label className="ca-lbl" htmlFor="ca-resp">Responsável</label>
               <select id="ca-resp" required value={responsibleUserId} onChange={e=>setResponsibleUserId(e.target.value)} disabled={busy||Boolean(peopleError)}>
                 {people.length?people.map(person=><option key={person.id} value={person.id}>{person.name}</option>):<option value={me.user.id}>{me.user.name}</option>}
               </select>
               {peopleError&&<span className="notice error" role="alert">{peopleError}<button type="button" className="ghost" onClick={()=>void loadPeople()}>Tentar novamente</button></span>}
             </div>
           </div>
           {mode==='scheduled'&&<div className="ca-fld"><label className="ca-lbl" htmlFor="ca-reminder">Lembrete interno</label>
             <select id="ca-reminder" value={reminder} disabled={busy} onChange={e=>setReminder(Number(e.target.value))}>{REMINDERS.map(([value,label])=><option key={value} value={value}>{label}</option>)}</select>
             <span className="muted small">Avisa o responsável dentro do sistema. Nenhuma mensagem é enviada por canais externos.</span>
           </div>}
         </div>
         <div className="ca-mdl-f">
           <button type="button" className="ghost" onClick={closeModal} disabled={busy}>Cancelar</button>
           <button type="submit" className="primary" disabled={busy||Boolean(peopleError)||!typeId||description.trim().length<3||!date||!time}>{busy?'Salvando…':mode==='scheduled'?'Programar atividade':'Registrar atividade'}</button>
         </div>
       </form>
     </div>
   </div>,
   document.body
 ):null;
 return <section className="contact-activities" aria-label="Atividades do contato"><div className="contact-activities-head"><div><h3>Atividades</h3><p className="muted small">Atividades realizadas e programadas na linha do tempo do contato.</p></div>{canCreate&&<button ref={openerRef} type="button" className="primary" onClick={openModal}>Incluir atividade</button>}</div>
  {write&&!sensitive&&<p className="muted small">Seu perfil não tem permissão para registrar descrições de atividades.</p>}
  {notice&&<p className="notice ok" role="status">{notice}</p>}{error&&<p className="notice error" role="alert">{error}<button type="button" className="ghost" onClick={()=>void load()}>Tentar novamente</button></p>}
  {modal}
  {loading&&!loaded?<p className="muted small" role="status">Carregando atividades…</p>:error?null:items.length===0?<p className="muted small">{sensitive?'Nenhuma atividade registrada.':'Seu perfil não tem permissão para visualizar atividades.'}</p>:<ul className="contact-activity-list">{items.map(item=><li key={item.id}><div><strong>{item.type}</strong><span className={`badge ${item.state==='scheduled'?'warn':'ok'}`}>{item.state==='scheduled'?'Programada':item.state==='completed'?'Realizada':'Realizada'}</span><p>{item.description??'Descrição restrita ao perfil com acesso a dados sensíveis.'}</p><span className="muted small">{item.state==='scheduled'?`Responsável: ${item.responsible.name} · Lembrete: ${reminderLabel(item.reminderOffsetMinutes)}`:`${item.source==='manual'?'Lançada manualmente · ':''}${item.responsible.name}`}</span></div><div className="contact-activity-date"><time dateTime={item.occurredAt}>{new Date(item.occurredAt).toLocaleString('pt-BR')}</time>{item.state==='scheduled'&&canCreate&&<button type="button" className="ghost small" disabled={busy} onClick={()=>void complete(item)}>Marcar como realizada</button>}</div></li>)}</ul>}
  <p className="muted small">Lembretes aparecem no sistema para o responsável. Nenhuma mensagem é enviada por canais externos.</p>
 </section>;
}
