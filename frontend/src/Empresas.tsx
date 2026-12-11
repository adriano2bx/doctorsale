import { useEffect, useRef, useState } from 'react';
import { ApiError, api, can, type Me } from './api';

type Company={id:string;name:string;legalName:string;cnpj:string;stateRegistration:string|null;municipalRegistration:string|null;companySize:string|null;phone:string|null;email:string|null;emailType:'Individual'|'Coletivo';address:string|null;website:string|null;linkedin:string|null;instagram:string|null;facebook:string|null;status:'Ativa'|'Inativa';relationship:string;accountManager:{id:string;name:string}|null;contacts?:CompanyContact[];contactsNextCursor?:string|null};
type CompanyContact={id:string;fullName:string;jobTitle:string|null;phone:string;status:string};
type Manager={id:string;name:string};
// CTT-23: iniciais e celular legível (mesmo critério de Contatos). Telefone completo só na tela, nunca em logs.
const initialsOf=(name:string)=>{const parts=name.trim().split(/\s+/).filter(Boolean);const text=(parts[0]?.[0]??'')+(parts.length>1?parts[parts.length-1][0]:'');return text.toUpperCase()||'?'};
const formatPhone=(d:string)=>{const m=/^(55)?(\d{2})(\d{4,5})(\d{4})$/.exec(d);return m?`${m[1]?'+55 ':''}(${m[2]}) ${m[3]}-${m[4]}`:d};
type CompanyActivity={id:string;contactId:string;contactName:string;type:string;description:string|null;occurredAt:string;state:'realized'|'scheduled'|'completed';responsibleName:string;reminderOffsetMinutes:number|null};
const EMPTY={name:'',legalName:'',cnpj:'',stateRegistration:'',municipalRegistration:'',companySize:'',phone:'',email:'',emailType:'Individual',address:'',website:'',linkedin:'',instagram:'',facebook:'',status:'Ativa',relationship:'Cliente potencial',accountManagerId:''};
const SIZES=['0 a 10 funcionários','10 a 20 funcionários','20 a 50 funcionários','50 a 100 funcionários','100 a 200 funcionários','Acima de 200 funcionários','Acima de 1000 funcionários'];
const RELS=['Cliente potencial','Cliente','Parceiro','Prestador','Fornecedor'];
const val=(c:Company)=>({...EMPTY,...c,accountManagerId:c.accountManager?.id??'',companySize:c.companySize??'',phone:c.phone??'',email:c.email??'',address:c.address??'',stateRegistration:c.stateRegistration??'',municipalRegistration:c.municipalRegistration??'',website:c.website??'',linkedin:c.linkedin??'',instagram:c.instagram??'',facebook:c.facebook??''});
const messageOf=(e:unknown,fallback:string)=>e instanceof ApiError?e.message:fallback;
// CTT-01: ordenação e carregamento progressivo por cursor. As chaves espelham a allowlist do servidor.
type SortKey='name'|'legalName'|'cnpj'|'manager'|'status'|'relationship';
type SortDir='asc'|'desc';
type ListPage={items:Company[];count:number;hasMore:boolean;nextCursor:string|null};
const SORT_OPTIONS:Array<{value:SortKey;label:string}>=[{value:'name',label:'Nome'},{value:'legalName',label:'Razão social'},{value:'cnpj',label:'CNPJ'},{value:'manager',label:'Gerente'},{value:'status',label:'Status'},{value:'relationship',label:'Relacionamento'}];
const PAGE_SIZE=25;
const formatCnpj=(d:string)=>d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/,'$1.$2.$3/$4-$5');
// CTT-01/CTT-02: modo Lista (tabela) ou Cards. Alternar só troca a apresentação; filtros, ordenação e páginas continuam no mesmo estado.
type ListView='list'|'cards';
const TABLE_COLUMNS:Array<{key:SortKey;label:string}>=[{key:'name',label:'Nome'},{key:'legalName',label:'Razão social'},{key:'cnpj',label:'CNPJ'},{key:'manager',label:'Gerente de contas'},{key:'status',label:'Status'},{key:'relationship',label:'Relacionamento'}];

function CompanyTimeline({companyId,onOpenContact}:{companyId:string;onOpenContact:(id:string)=>void}){
 const[items,setItems]=useState<CompanyActivity[]>([]),[nextCursor,setNextCursor]=useState<string|null>(null),[loading,setLoading]=useState(true),[loadingMore,setLoadingMore]=useState(false),[error,setError]=useState(''),[reload,setReload]=useState(0);
 useEffect(()=>{let live=true;setLoading(true);setItems([]);setNextCursor(null);api<{items:CompanyActivity[];hasMore:boolean;nextCursor:string|null}>('GET',`/api/companies/${companyId}/timeline`).then(data=>{if(live){setItems(data.items);setNextCursor(data.nextCursor);setError('')}}).catch(e=>{if(live)setError(e instanceof ApiError?e.message:'Não foi possível carregar a linha do tempo da empresa.')}).finally(()=>{if(live)setLoading(false)});return()=>{live=false}},[companyId,reload]);
 const loadMore=async()=>{if(!nextCursor||loadingMore)return;setLoadingMore(true);const params=new URLSearchParams({cursor:nextCursor});try{const data=await api<{items:CompanyActivity[];hasMore:boolean;nextCursor:string|null}>('GET',`/api/companies/${companyId}/timeline?${params}`);setItems(current=>[...current,...data.items]);setNextCursor(data.nextCursor);setError('')}catch(e){setError(e instanceof ApiError?e.message:'Não foi possível carregar mais atividades.')}finally{setLoadingMore(false)}};
 return <section className="contact-timeline" aria-label="Linha do tempo da empresa"><div className="contact-timeline-head"><div><h3>Linha do tempo</h3><p className="muted small">Atividades dos contatos vinculados, da mais recente à mais antiga.</p></div></div>
  {error&&<p className="notice error" role="alert">{error}<button type="button" className="ghost" onClick={()=>setReload(value=>value+1)}>Tentar novamente</button></p>}
  {loading?<p className="muted small" role="status">Carregando linha do tempo…</p>:!error&&items.length===0?<p className="muted small">Nenhuma atividade registrada para os contatos vinculados.</p>:<><ol className="contact-timeline-list">{items.map(item=><li key={item.id}><div className="contact-timeline-marker" aria-hidden="true"/><article><header><strong>{item.type}</strong><span className="badge">{item.state==='scheduled'?'Programada':item.state==='completed'?'Concluída':'Realizada'}</span></header>{item.description&&<p>{item.description}</p>}<p className="small">Contato: <button className="ghost small" type="button" onClick={()=>onOpenContact(item.contactId)}>{item.contactName}</button></p><small className="muted">{item.responsibleName} · Lançada em Atividades</small></article><time dateTime={item.occurredAt}>{new Date(item.occurredAt).toLocaleString('pt-BR')}</time></li>)}</ol>{nextCursor&&!error&&<button className="ghost" type="button" disabled={loadingMore} onClick={()=>void loadMore()}>{loadingMore?'Carregando…':'Carregar atividades anteriores'}</button>}</>}
 </section>;
}

// CTT-23: linhas no padrão do mockup (avatar/iniciais, nome, cargo · celular, status, Ver card).
// A primeira página vem no cartão; "Carregar mais contatos" só aparece com cursor e acrescenta sem repetir ids.
function CompanyContacts({companyId,initialItems,initialCursor,onOpenContact}:{companyId:string;initialItems:CompanyContact[];initialCursor:string|null;onOpenContact:(id:string)=>void}){
 const[items,setItems]=useState<CompanyContact[]>(initialItems),[nextCursor,setNextCursor]=useState<string|null>(initialCursor),[loadingMore,setLoadingMore]=useState(false),[error,setError]=useState('');
 const seq=useRef(0);
 const loadMore=async()=>{
   if(!nextCursor||loadingMore)return;
   const mine=++seq.current;const cursor=nextCursor;
   setLoadingMore(true);setError('');
   try{const page=await api<{items:CompanyContact[];nextCursor:string|null}>('GET',`/api/companies/${companyId}/contacts?${new URLSearchParams({cursor})}`);if(mine!==seq.current)return;setItems(cur=>{const seen=new Set(cur.map(x=>x.id));return [...cur,...page.items.filter(x=>!seen.has(x.id))]});setNextCursor(page.nextCursor)}
   catch(e){if(mine===seq.current)setError(messageOf(e,'Não foi possível carregar mais contatos.'))}
   finally{if(mine===seq.current)setLoadingMore(false)}
 };
 return <>{error&&<p className="notice error" role="alert">{error}<button type="button" className="ghost" onClick={()=>void loadMore()}>Tentar novamente</button></p>}
  {items.length===0?<p className="muted small">Nenhum contato vinculado a esta empresa.</p>:<ul className="company-contacts-list" aria-label="Lista de contatos da empresa">{items.map(c=><li className="company-contact-row" key={c.id}><span className="ct-avatar company-contact-avatar" aria-hidden="true">{initialsOf(c.fullName)}</span><span className="company-contact-main"><strong>{c.fullName}</strong><span className="muted small">{c.jobTitle??'—'} · {formatPhone(c.phone)}</span></span><span className="badge">{c.status}</span><button type="button" className="ghost small" onClick={()=>onOpenContact(c.id)}>Ver card<span className="sr-only"> de {c.fullName}</span></button></li>)}</ul>}
  {loadingMore&&<p className="muted small" role="status">Carregando contatos…</p>}
  {nextCursor&&!loadingMore&&<button type="button" className="ghost" onClick={()=>void loadMore()}>Carregar mais contatos</button>}
 </>;
}

export function Empresas({me,onOpenContact,initialCompanyId,canCreateFlow,flowBusy,flowNotice,onCreateFlow}:{me:Me;onOpenContact:(id:string)=>void;initialCompanyId?:string|null;canCreateFlow:boolean;flowBusy:boolean;flowNotice:string|null;onCreateFlow:(company:{id:string;name:string},opener:HTMLElement)=>void}){
 const[items,setItems]=useState<Company[]>([]),[managers,setManagers]=useState<Manager[]>([]),[managersError,setManagersError]=useState(''),[q,setQ]=useState(''),[status,setStatus]=useState(''),[relationship,setRelationship]=useState(''),[managerId,setManagerId]=useState(''),[count,setCount]=useState(0),[sort,setSort]=useState<SortKey>('name'),[dir,setDir]=useState<SortDir>('asc'),[nextCursor,setNextCursor]=useState<string|null>(null),[loadingMore,setLoadingMore]=useState(false),[moreError,setMoreError]=useState(''),[current,setCurrent]=useState<Company|null>(null),[draft,setDraft]=useState<typeof EMPTY|null>(null),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
 // Lista e detalhe têm erros separados: falha de lista não some com o detalhe e vice-versa.
 const[loadingList,setLoadingList]=useState(true),[listError,setListError]=useState(''),[listAttempt,setListAttempt]=useState(0),[loadingDetail,setLoadingDetail]=useState(false);
 const[view,setView]=useState<ListView>('list');
 const[failedDetailId,setFailedDetailId]=useState<string|null>(null);
 const openSeq=useRef(0);
 // Incrementado a cada consulta nova: respostas de consultas antigas (filtro, ordem, paginação) são descartadas.
 const listSeq=useRef(0);
 const writable=can(me,'contact.write');
 const listParams=(cursor:string|null)=>{const params=new URLSearchParams({limit:String(PAGE_SIZE),sort,dir});if(cursor)params.set('cursor',cursor);if(q.trim())params.set('q',q.trim());if(status)params.set('status',status);if(relationship)params.set('relationship',relationship);if(managerId)params.set('managerId',managerId);return params};
 const fetchList=(cursor:string|null=null)=>api<ListPage>('GET','/api/companies?'+listParams(cursor).toString());
 // Recarrega a primeira página após gravação. Falha aqui não altera o resultado da gravação; só sinaliza a lista desatualizada.
 const reloadList=async():Promise<boolean>=>{listSeq.current+=1;setLoadingMore(false);setListError('');setMoreError('');try{const list=await fetchList();setItems(list.items);setCount(list.count);setNextCursor(list.nextCursor);return true}catch(e){setListError(messageOf(e,'Busca indisponível.'));return false}};
 useEffect(()=>{let live=true;api<{items:Manager[]}>('GET','/api/contact-assignment-options').then(x=>{if(live){setManagers(x.items);setManagersError('')}}).catch(e=>{if(live)setManagersError(messageOf(e,'Gerentes indisponíveis.'))});return()=>{live=false}},[]);
 // Filtro ou ordenação novos: volta à primeira página e descarta cargas em andamento.
 useEffect(()=>{
   if(initialCompanyId)return;
   let live=true;
   listSeq.current+=1;
   setLoadingMore(false);setMoreError('');setNextCursor(null);
   const t=window.setTimeout(()=>{
     setLoadingList(true);
     setListError('');
     fetchList()
       .then(list=>{if(live){setItems(list.items);setCount(list.count);setNextCursor(list.nextCursor)}})
       .catch(e=>{if(live){setItems([]);setCount(0);setNextCursor(null);setListError(messageOf(e,'Busca indisponível.'))}})
       .finally(()=>{if(live)setLoadingList(false)});
   },180);
   return()=>{live=false;window.clearTimeout(t)};
   // eslint-disable-next-line react-hooks/exhaustive-deps
 },[initialCompanyId,q,status,relationship,managerId,sort,dir,listAttempt]);
 // Acrescenta a próxima página pelo cursor; ids já exibidos não são repetidos.
 const loadMore=async()=>{
   if(!nextCursor||loadingMore||loadingList)return;
   const seq=listSeq.current;const cursor=nextCursor;
   setLoadingMore(true);setMoreError('');
   try{const page=await fetchList(cursor);if(seq!==listSeq.current)return;setItems(cur=>{const seen=new Set(cur.map(x=>x.id));return [...cur,...page.items.filter(x=>!seen.has(x.id))]});setCount(page.count);setNextCursor(page.nextCursor)}
   catch(e){if(seq===listSeq.current)setMoreError(messageOf(e,'Não foi possível carregar mais empresas.'))}
   finally{if(seq===listSeq.current)setLoadingMore(false)}
 };
 const open=async(id:string)=>{
   const seq=++openSeq.current;
   setError('');setNotice('');setDraft(null);setCurrent(null);setFailedDetailId(null);setLoadingDetail(true);
   try{const c=await api<Company>('GET',`/api/companies/${id}`);if(seq===openSeq.current)setCurrent(c)}
   catch(e){if(seq===openSeq.current){setFailedDetailId(id);setError(messageOf(e,'Cadastro indisponível.'))}}
   finally{if(seq===openSeq.current)setLoadingDetail(false)}
 };
 useEffect(()=>{if(initialCompanyId)void open(initialCompanyId)},[initialCompanyId]);
 // Clicar no cabeçalho ordena pelo servidor; no mesmo cabeçalho, inverte a direção.
 const changeSort=(key:SortKey)=>{if(key===sort){setDir(d=>d==='asc'?'desc':'asc')}else{setSort(key);setDir('asc')}};
 const ariaSort=(key:SortKey):'ascending'|'descending'|'none'=>key!==sort?'none':dir==='asc'?'ascending':'descending';
 // CTT-01 Empresas: Criar Flow da própria linha abre o diálogo de Contatos com o companyId; não busca o cadastro nem abre o drawer.
 const flowButton=(c:Company,className:string)=><button type="button" className={className} disabled={!canCreateFlow||flowBusy} aria-label={canCreateFlow?`Criar Flow de ${c.name}`:`Criar Flow de ${c.name} (indisponível)`} title={canCreateFlow?'Criar oportunidade ou processo associado a esta empresa':'Requer contact.read, flow.view e flow.create.'} onClick={e=>onCreateFlow({id:c.id,name:c.name},e.currentTarget)}>Criar Flow</button>;
 const save=async(e:React.FormEvent)=>{
   e.preventDefault();if(!draft)return;
   setBusy(true);setError('');setNotice('');
   const body={...draft,accountManagerId:draft.accountManagerId||null,companySize:draft.companySize||null,phone:draft.phone||null,email:draft.email||null,stateRegistration:draft.stateRegistration||null,municipalRegistration:draft.municipalRegistration||null,address:draft.address||null,website:draft.website||null,linkedin:draft.linkedin||null,instagram:draft.instagram||null,facebook:draft.facebook||null};
   let result:Company;
   try{result=await api<Company>(current?'PATCH':'POST',current?`/api/companies/${current.id}`:'/api/companies',body)}
   catch(err){setError(messageOf(err,'Não foi possível salvar.'));setBusy(false);return}
   // Gravação confirmada: o aviso de sucesso fica mesmo se a lista não recarregar.
   // PATCH não devolve a seção de contatos: preserva lista e cursor do cartão já carregado (sem falso estado vazio).
   setCurrent({...result,contacts:result.contacts??current?.contacts,contactsNextCursor:result.contactsNextCursor??current?.contactsNextCursor??null});setDraft(null);setNotice(current?'Empresa atualizada.':'Empresa cadastrada.');
   if(!initialCompanyId)await reloadList();
   setBusy(false);
 };
 const archive=async()=>{
   if(!current)return;
   const next=current.status==='Ativa'?'Inativa':'Ativa';
   setBusy(true);setError('');setNotice('');
   let result:Company;
   try{result=await api<Company>('PATCH',`/api/companies/${current.id}`,{status:next})}
   catch(err){setError(messageOf(err,'Não foi possível alterar o status.'));setBusy(false);return}
   setCurrent({...current,...result});setNotice(next==='Inativa'?'Empresa inativada.':'Empresa reativada.');
   if(!initialCompanyId)await reloadList();
   setBusy(false);
 };
 return <div className={initialCompanyId ? undefined : 'ct'}>{!initialCompanyId && <section className="pnl" aria-label="Lista de empresas"><div className="pnl-h"><h2>Empresas</h2></div><div className="pnl-b"><label>Buscar<input value={q} onChange={e=>{setQ(e.target.value)}} placeholder="Nome, razão social ou CNPJ" maxLength={120}/></label><div className="contact-filters"><label>Status<select value={status} onChange={e=>{setStatus(e.target.value)}}><option value="">Todos</option><option>Ativa</option><option>Inativa</option></select></label><label>Relacionamento<select value={relationship} onChange={e=>{setRelationship(e.target.value)}}><option value="">Todos</option>{RELS.map(x=><option key={x}>{x}</option>)}</select></label><label>Gerente<select value={managerId} onChange={e=>{setManagerId(e.target.value)}}><option value="">Todos</option>{managers.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label></div><div className="emco-sort-bar" role="group" aria-label="Ordenação da lista de empresas"><label className="emco-sort-field">Ordenar por<select value={sort} onChange={e=>setSort(e.target.value as SortKey)}>{SORT_OPTIONS.map(o=><option key={o.value} value={o.value}>{o.label}</option>)}</select></label><label className="emco-sort-field">Direção<select value={dir} onChange={e=>setDir(e.target.value as SortDir)}><option value="asc">Crescente</option><option value="desc">Decrescente</option></select></label></div>{managersError&&<p className="notice error" role="alert">{managersError} O filtro por gerente fica incompleto.</p>}<div className="emco-view-bar"><div className="emco-view-toggle" role="group" aria-label="Modo de visualização da lista de empresas"><button type="button" className="emco-view-option" aria-pressed={view==='list'} onClick={()=>setView('list')}>Lista</button><button type="button" className="emco-view-option" aria-pressed={view==='cards'} onClick={()=>setView('cards')}>Cards</button></div>{writable&&<button className="ghost" onClick={()=>{openSeq.current+=1;setLoadingDetail(false);setFailedDetailId(null);setCurrent(null);setDraft({...EMPTY});setError('');setNotice('')}}>+ Nova empresa</button>}</div>{notice&&<p className="notice ok" role="status">{notice}</p>}{flowNotice&&<p className="notice ok" role="status">{flowNotice}</p>}{listError&&<p className="notice error" role="alert">{listError}<button type="button" className="ghost" onClick={()=>setListAttempt(a=>a+1)}>Tentar novamente</button></p>}<p className="muted small" role="status">{loadingList?'Carregando empresas…':listError?'Não foi possível atualizar a lista.':`${count} empresa${count===1?'':'s'}`}</p>{view==='list'?<div className="emco-table-wrap"><table className="emco-table"><caption className="emco-table-caption">Empresas, ordenadas por {SORT_OPTIONS.find(o=>o.value===sort)?.label.toLowerCase()} ({dir==='asc'?'crescente':'decrescente'})</caption><thead><tr>{TABLE_COLUMNS.map(col=><th key={col.key} scope="col" aria-sort={ariaSort(col.key)}><button type="button" className="emco-table-sort" onClick={()=>changeSort(col.key)}>{col.label}<span className="emco-table-sort-mark" aria-hidden="true">{sort===col.key?(dir==='asc'?'▲':'▼'):'↕'}</span></button></th>)}<th scope="col"><span className="emco-table-action-head">Ação</span></th></tr></thead><tbody>{items.map(c=>{const selected=current?.id===c.id;return <tr key={c.id} className={selected?'emco-table-row emco-table-row--selected':'emco-table-row'}><th scope="row" className="emco-table-name"><button type="button" className="emco-table-name-btn" aria-current={selected?'true':undefined} onClick={()=>void open(c.id)}>{c.name}</button></th><td data-label="Razão social">{c.legalName}</td><td data-label="CNPJ" className="emco-table-cnpj">{formatCnpj(c.cnpj)}</td><td data-label="Gerente de contas">{c.accountManager?.name??'Não atribuído'}</td><td data-label="Status">{c.status}</td><td data-label="Relacionamento">{c.relationship}</td><td className="emco-table-action"><div className="emco-action-pair"><button type="button" className="ghost emco-table-action-btn" onClick={()=>void open(c.id)}>Ver card completo<span className="sr-only"> de {c.name}</span></button>{flowButton(c,'ghost emco-table-action-btn')}</div></td></tr>})}{!loadingList&&!listError&&!items.length&&<tr><td colSpan={7} className="muted empty">Nenhuma empresa encontrada.</td></tr>}</tbody></table></div>
 :<ul className="emco-cards-grid">{items.map(c=>{const selected=current?.id===c.id;return <li key={c.id} className="emco-cards-item"><article className={selected?'emco-cards-card emco-cards-card--selected':'emco-cards-card'}><h3 className="emco-cards-title"><button type="button" className="emco-cards-name" aria-current={selected?'true':undefined} onClick={()=>void open(c.id)}>{c.name}</button></h3><p className="emco-cards-legal muted small">{c.legalName}</p><dl className="emco-cards-fields"><div><dt>CNPJ</dt><dd>{formatCnpj(c.cnpj)}</dd></div><div><dt>Gerente de contas</dt><dd>{c.accountManager?.name??'Não atribuído'}</dd></div><div><dt>Status</dt><dd>{c.status}</dd></div><div><dt>Relacionamento</dt><dd>{c.relationship}</dd></div></dl><div className="emco-cards-actions"><button type="button" className="secondary-action emco-cards-action" onClick={()=>void open(c.id)}>Ver card completo<span className="sr-only"> de {c.name}</span></button>{flowButton(c,'secondary-action emco-cards-action')}</div></article></li>})}{!loadingList&&!listError&&!items.length&&<li className="muted empty emco-cards-empty">Nenhuma empresa encontrada.</li>}</ul>}<div className="emco-page-footer"><span className="muted small">Exibindo {items.length} de {count}</span>{nextCursor&&!listError&&<button type="button" className="ghost emco-page-more" disabled={loadingMore} onClick={()=>void loadMore()}>{loadingMore?'Carregando…':'Carregar mais'}</button>}{moreError&&<p className="notice error emco-page-error" role="alert">{moreError}<button type="button" className="ghost" onClick={()=>void loadMore()}>Tentar novamente</button></p>}</div></div></section>}
 <section className="pnl dpanel" aria-label="Cadastro da empresa"><div className="dt-b">{draft?<form className="contact-form" onSubmit={save}><h3>{current?'Editar empresa':'Nova empresa'}</h3><label>Nome fantasia<input required minLength={3} maxLength={120} value={draft.name} onChange={e=>setDraft({...draft,name:e.target.value})}/></label><label>Razão social<input required minLength={3} maxLength={180} value={draft.legalName} onChange={e=>setDraft({...draft,legalName:e.target.value})}/></label><label>CNPJ<input required inputMode="numeric" maxLength={18} value={draft.cnpj} onChange={e=>setDraft({...draft,cnpj:e.target.value})}/></label><label>Relacionamento<select value={draft.relationship} onChange={e=>setDraft({...draft,relationship:e.target.value})}>{RELS.map(x=><option key={x}>{x}</option>)}</select></label><label>Gerente da conta<select value={draft.accountManagerId} onChange={e=>setDraft({...draft,accountManagerId:e.target.value})}><option value="">Não atribuído</option>{managers.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label><label>Porte<select value={draft.companySize} onChange={e=>setDraft({...draft,companySize:e.target.value})}><option value="">Não informado</option>{SIZES.map(x=><option key={x}>{x}</option>)}</select></label><label>Inscrição estadual<input maxLength={40} value={draft.stateRegistration} onChange={e=>setDraft({...draft,stateRegistration:e.target.value})}/></label><label>Inscrição municipal<input maxLength={40} value={draft.municipalRegistration} onChange={e=>setDraft({...draft,municipalRegistration:e.target.value})}/></label><label>Telefone<input inputMode="tel" value={draft.phone} onChange={e=>setDraft({...draft,phone:e.target.value})}/></label><label>E-mail<input type="email" value={draft.email} onChange={e=>setDraft({...draft,email:e.target.value})}/></label><label>Tipo de e-mail<select value={draft.emailType} onChange={e=>setDraft({...draft,emailType:e.target.value})}><option>Individual</option><option>Coletivo</option></select></label><label>Endereço<input maxLength={240} value={draft.address} onChange={e=>setDraft({...draft,address:e.target.value})}/></label>{(['website','linkedin','instagram','facebook'] as const).map(k=><label key={k}>{({website:'Site',linkedin:'LinkedIn',instagram:'Instagram',facebook:'Facebook'})[k]}<input type="url" maxLength={254} value={draft[k]} onChange={e=>setDraft({...draft,[k]:e.target.value})}/></label>)}{current&&<label>Status<select value={draft.status} onChange={e=>setDraft({...draft,status:e.target.value})}><option>Ativa</option><option>Inativa</option></select></label>}{error&&<p className="error" role="alert">{error}</p>}<div className="row end"><button type="button" className="ghost" onClick={()=>setDraft(null)}>Cancelar</button><button className="primary" disabled={busy}>{busy?'Salvando…':'Salvar'}</button></div></form>:current?<div className="card-view"><h2>{current.name}</h2>{notice&&<p className="notice ok" role="status">{notice}</p>}<dl className="kv"><dt>Razão social</dt><dd>{current.legalName}</dd><dt>CNPJ</dt><dd>{current.cnpj}</dd><dt>Status</dt><dd>{current.status}</dd><dt>Relacionamento</dt><dd>{current.relationship}</dd><dt>Gerente da conta</dt><dd>{current.accountManager?.name??'—'}</dd><dt>Porte</dt><dd>{current.companySize??'—'}</dd><dt>Telefone</dt><dd>{current.phone??'—'}</dd><dt>E-mail</dt><dd>{current.email??'—'}{current.email&&` · ${current.emailType}`}</dd><dt>Endereço</dt><dd>{current.address??'—'}</dd><dt>Site</dt><dd>{current.website??'—'}</dd><dt>LinkedIn</dt><dd>{current.linkedin??'—'}</dd><dt>Instagram</dt><dd>{current.instagram??'—'}</dd><dt>Facebook</dt><dd>{current.facebook??'—'}</dd></dl>{writable&&<div className="row"><button className="secondary-action" disabled={busy} onClick={()=>setDraft(val(current))}>Editar</button><button className="ghost" disabled={busy} onClick={()=>void archive()}>{current.status==='Ativa'?'Inativar':'Reativar'}</button></div>}{error&&<p className="error" role="alert">{error}</p>}<CompanyTimeline key={current.id} companyId={current.id} onOpenContact={onOpenContact}/><section className="contact-tags" aria-label="Contatos da empresa"><h3>Contatos da empresa</h3><CompanyContacts key={current.id} companyId={current.id} initialItems={current.contacts??[]} initialCursor={current.contactsNextCursor??null} onOpenContact={onOpenContact}/></section></div>:loadingDetail?<p className="muted" role="status">Carregando cadastro…</p>:error?<div className="notice error" role="alert">{error}{failedDetailId&&<button type="button" className="ghost" onClick={()=>void open(failedDetailId)}>Tentar novamente</button>}</div>:<p className="muted">Selecione uma empresa ou cadastre uma nova.</p>}</div></section></div>
}
