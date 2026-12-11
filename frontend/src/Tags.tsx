import { useEffect, useState } from 'react';
import { ApiError, api, can, type Me } from './api';

type Tag={id:string;name:string;type:string;color:string;active:boolean;createdAt:string;updatedAt:string};
const TYPES=[['conversation','Conversa'],['contact','Contato'],['professional','Profissional'],['email','E-mail'],['ai','IA']] as const;
const labels:Record<string,string>={...Object.fromEntries(TYPES),flow:'Flow'};
const fixed:Record<string,string>={contact:'#0F766E',professional:'#7C3AED'};
export function Tags({me}:{me:Me}){
 const manage=can(me,'access.manage'),view=can(me,'access.view'); const [items,setItems]=useState<Tag[]>([]),[name,setName]=useState(''),[type,setType]=useState<string>('conversation'),[color,setColor]=useState('#2563EB'),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
 const load=async()=>{try{const d=await api<{items:Tag[]}>('GET','/api/settings/tags');setItems(d.items);setError('')}catch(e){setError(e instanceof ApiError?e.message:'Não foi possível carregar as tags.')}};
 useEffect(()=>{if(view)void load()},[view]);
 const create=async(e:React.FormEvent)=>{e.preventDefault();setBusy(true);setError('');setNotice('');try{await api('POST','/api/settings/tags',{name,type,color:fixed[type]??color});setName('');setNotice('Tag criada.');await load()}catch(e){setError(e instanceof ApiError?e.message:'Não foi possível criar a tag.')}finally{setBusy(false)}};
 const toggle=async(t:Tag)=>{setBusy(true);setError('');try{await api('PUT',`/api/settings/tags/${t.id}`,{name:t.name,color:t.color,active:!t.active});setNotice(t.active?'Tag inativada.':'Tag reativada.');await load()}catch(e){setError(e instanceof ApiError?e.message:'Não foi possível atualizar a tag.')}finally{setBusy(false)}};
 if(!view)return <section className="card"><span className="badge warn">Sem acesso</span><h2>Tags</h2><p>Seu perfil não tem permissão para consultar este catálogo.</p></section>;
 return <div className="acc"><header className="acc-head"><div><h2>Tags</h2><p className="muted small">Catálogo de tags por tipo. A permissão para aplicar tags por tipo ainda está pendente.</p></div></header>
 {error&&<p className="notice error" role="alert">{error}<button className="ghost" onClick={()=>void load()}>Tentar novamente</button></p>}{notice&&<p className="notice ok" role="status">{notice}</p>}
 {manage&&<form className="card" onSubmit={create}><h3>Nova tag</h3><div className="settings-grid"><label>Nome<input required minLength={3} maxLength={80} value={name} onChange={e=>setName(e.target.value)}/></label><label>Tipo<select value={type} onChange={e=>setType(e.target.value)}>{TYPES.map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>{fixed[type]?<p className="muted small">Cor definida pelo produto: <code>{fixed[type]}</code></p>:<label>Cor<input type="color" value={color} onChange={e=>setColor(e.target.value)}/></label>}</div><button className="primary" disabled={busy||name.trim().length<3}>Criar tag</button></form>}
 <section className="card"><h3>Tags cadastradas</h3>{items.length===0?<p className="muted">Nenhuma tag cadastrada.</p>:<div className="provider-list">{items.map(t=><div className="row" key={t.id}><span style={{display:'inline-flex',alignItems:'center',gap:8}}><i aria-hidden="true" style={{width:12,height:12,borderRadius:99,background:t.color}}/>{t.name} <span className="badge">{labels[t.type]??t.type}</span>{!t.active&&<span className="badge warn">Inativa</span>}</span>{manage&&<button disabled={busy||t.type==='flow'} onClick={()=>void toggle(t)}>{t.active?'Inativar':'Reativar'}</button>}</div>)}</div>}</section>
 <p className="muted small">Tags de Flow são mantidas em Configurações › Flows. Tags de conversão têm regra própria. Tags de IA não são criadas nem aplicadas automaticamente.</p></div>;
}
