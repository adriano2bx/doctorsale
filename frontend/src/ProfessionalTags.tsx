import { useEffect, useState } from 'react';
import { ApiError, api, can, type Me } from './api';

export interface ProfessionalTag { id:string; name:string; color:string; active:boolean }

/** CTT-28: tags roxas distintas das tags de qualificação do contato. */
export function ProfessionalTags({contactId,me,compact=false}:{contactId:string;me:Me;compact?:boolean}) {
  const canRead=can(me,'contact.read')&&can(me,'contact.sensitive.read');
  const canEdit=canRead&&can(me,'contact.write');
  const [tags,setTags]=useState<ProfessionalTag[]>([]);
  const [catalog,setCatalog]=useState<ProfessionalTag[]|null>(null);
  const [selected,setSelected]=useState<string[]>([]);
  const [open,setOpen]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [loaded,setLoaded]=useState(false);
  const [retry,setRetry]=useState(0);
  useEffect(()=>{let live=true;setLoaded(false);setError('');
    if(!canRead){setTags([]);setLoaded(true);return()=>{live=false};}
    api<Record<string,unknown>>('GET',`/api/contacts/${contactId}`).then(c=>{
      if(!live)return;
      if(c.professionalTagsHidden===true){setTags([]);setLoaded(true);return;}
      const items=Array.isArray(c.professionalTags)?c.professionalTags as ProfessionalTag[]:[];
      setTags(items);setSelected(items.filter(x=>x.active).map(x=>x.id));setLoaded(true);
    }).catch(e=>{if(live){setError(e instanceof ApiError&&e.status===404?'Tags profissionais indisponíveis fora do escopo do contato.':'Não foi possível carregar as tags profissionais.');setLoaded(true);}});
    return()=>{live=false};
  },[contactId,canRead,retry]);
  useEffect(()=>{let live=true;if(!canEdit)return()=>{live=false};api<{items:ProfessionalTag[]}>('GET','/api/professional-tags').then(r=>{if(live)setCatalog(r.items)}).catch(()=>{if(live)setError('Não foi possível carregar a lista de tags profissionais.')});return()=>{live=false}},[canEdit,retry]);
  const save=async()=>{setBusy(true);setError('');try{const r=await api<{items:ProfessionalTag[]}>('PUT',`/api/contacts/${contactId}/professional-tags`,{tagIds:selected});setTags(r.items);setSelected(r.items.filter(x=>x.active).map(x=>x.id));setOpen(false);}catch(e){setError(e instanceof ApiError?e.message:'Não foi possível salvar as tags profissionais.')}finally{setBusy(false)}};
  if(!canRead)return <p className="muted small">Tags profissionais restritas ao perfil com permissão sensível.</p>;
  return <section className={`professional-tags${compact?' compact':''}`} aria-label="Tags profissionais">
    {!compact&&<h4>Tags profissionais</h4>}
    <div className="professional-tag-row">
      <div className="professional-tag-list">{!loaded?<span className="muted small">Carregando tags…</span>:error&&!tags.length?<span className="muted small">Tags indisponíveis.</span>:tags.length?tags.map(t=><span className={`professional-tag${t.active?'':' inactive'}`} key={t.id}>{t.name}{!t.active?' · inativa':''}</span>):<span className="muted small">Nenhuma tag profissional associada.</span>}</div>
      {canEdit&&loaded&&<button type="button" className="ghost" disabled={busy} onClick={()=>{setSelected(tags.filter(t=>t.active).map(t=>t.id));setOpen(v=>!v)}}>{open?'Fechar':'Incluir Tag Profissional'}</button>}
    </div>
    {open&&<div className="professional-tag-picker"><fieldset disabled={busy||!catalog}><legend>Tags profissionais ativas</legend>{catalog===null?<p className="muted small">Carregando lista…</p>:catalog.length?catalog.map(t=><label className="checkline" key={t.id}><input type="checkbox" checked={selected.includes(t.id)} onChange={e=>setSelected(ids=>e.target.checked?[...ids,t.id]:ids.filter(id=>id!==t.id))}/><span className="professional-tag-swatch" aria-hidden="true"/>{t.name}</label>):<p className="muted small">Não há tags profissionais ativas.</p>}</fieldset><div className="row"><button type="button" className="primary" disabled={busy||catalog===null} onClick={()=>void save()}>{busy?'Salvando…':'Salvar tags'}</button><button type="button" className="ghost" disabled={busy} onClick={()=>{setSelected(tags.filter(t=>t.active).map(t=>t.id));setOpen(false)}}>Cancelar</button></div></div>}
    {error&&<p className="error" role="alert">{error} <button type="button" className="ghost" onClick={()=>setRetry(x=>x+1)}>Tentar novamente</button></p>}
  </section>;
}
