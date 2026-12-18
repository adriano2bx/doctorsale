import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ApiError, api, authFetch, can, type Me } from './api';
import { EmptyState, Icon } from './shell';
import { optionChoices, type ContactOptionData, type ContactOptionLists } from './contactOptions';
import { Empresas } from './Empresas';
import { ContactActivities } from './ContactActivities';
import { CrmDocuments } from './CrmDocuments';
import { ContactTimeline } from './ContactTimeline';
import { ProfessionalTags } from './ProfessionalTags';
import './relatedFlow.css';

interface SearchItem { id: string; fullName: string; phoneMasked: string; status?: string; origin?: string | null; relationship?: string; category?: string; firstContact?: boolean; firstContactAt?: string | null; accountManagerName?:string|null; companyName?: string | null; convenio?: string | null }
type ResultsView = 'list' | 'cards';
// CTT-01: ordenação e paginação feitas no servidor (allowlist fixa). Telefone não é ordenável: a coluna é mascarada.
type SortKey = 'name' | 'status' | 'origin' | 'relationship' | 'accountManager' | 'company' | 'convenio';
interface SortState { key: SortKey; dir: 'asc' | 'desc' }
interface ContactSearchPage { items: SearchItem[]; nextCursor: string | null }
interface FormGuard { dirty: boolean; busy: boolean }
type CompanyChoice = { id: string; name: string; legalName?: string; status: string };
type InlineCompany = {
  mutation: { current: 'company' | 'contact' | null };
  onCreated: (company: CompanyChoice) => void;
};
// Alvo do diálogo Criar Flow: vem da linha da lista (sem abrir o cadastro) ou do cabeçalho do drawer.
interface ContactFlowTarget { kind: 'contact'; id: string; fullName: string; source: 'list' | 'drawer' }
// CTT-01 (Empresas): alvo da linha de Empresas; o flow leva companyId e nunca contactId.
interface CompanyFlowTarget { kind: 'company'; id: string; name: string; source: 'company-list' }
type FlowTarget = ContactFlowTarget | CompanyFlowTarget;
const sortOptions: Array<{ key: SortKey; label: string }> = [
  { key: 'name', label: 'Nome completo' }, { key: 'status', label: 'Status' }, { key: 'origin', label: 'Origem' },
  { key: 'relationship', label: 'Relacionamento' }, { key: 'accountManager', label: 'Gerente de conta' },
  { key: 'company', label: 'Empresa' }, { key: 'convenio', label: 'Convênio' },
];
// Termos, filtros e cursor vão no corpo JSON de POST /api/contacts/search; a URL não carrega nada da busca.
function contactSearchBody(term: string, filters: Record<string, string>, sort: SortState, cursor?: string): Record<string, string | boolean> {
  const body: Record<string, string | boolean> = { by: 'term', sort: sort.key, dir: sort.dir };
  if (term.length >= 3) body.q = term;
  for (const [key, value] of Object.entries(filters)) {
    if (!value) continue;
    if (key === 'firstContact') body.firstContact = value === 'true';
    else body[key] = value;
  }
  if (cursor) body.cursor = cursor;
  return body;
}
const initialsOf = (name: string) => {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const text = (parts[0]?.[0] ?? '') + (parts.length > 1 ? parts[parts.length - 1][0] : '');
  return text.toUpperCase() || '?';
};

function ContactPhotoControl({ contactId, fullName, canWrite }: { contactId: string; fullName: string; canWrite: boolean }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    let objectUrl: string | null = null;
    setPhotoUrl(null);
    void authFetch(`/api/contacts/${contactId}/photo`).then(async (response) => {
      if (response.status === 404) return;
      if (!response.ok) throw new Error('Foto indisponível.');
      const blob = await response.blob();
      if (!['image/png', 'image/jpeg', 'image/webp'].includes(blob.type)) throw new Error('Formato de foto inválido.');
      objectUrl = URL.createObjectURL(blob);
      if (live) setPhotoUrl(objectUrl);
    }).catch(() => { if (live) setPhotoUrl(null); });
    return () => { live = false; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [contactId, version]);
  const upload = async (file?: File) => {
    if (!file) return;
    setError('');
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) {
      setError('Escolha uma foto PNG, JPEG ou WebP de até 5 MiB.');
      if (inputRef.current) inputRef.current.value = '';
      return;
    }
    setBusy(true);
    try {
      const response = await authFetch(`/api/contacts/${contactId}/photo`, { method: 'PUT', headers: { 'content-type': file.type }, body: file });
      if (!response.ok) throw new Error('Não foi possível salvar a foto.');
      setVersion((value) => value + 1);
    } catch { setError('Não foi possível salvar a foto. Tente novamente.'); }
    finally { setBusy(false); if (inputRef.current) inputRef.current.value = ''; }
  };
  const remove = async () => {
    setBusy(true); setError('');
    try {
      const response = await authFetch(`/api/contacts/${contactId}/photo`, { method: 'DELETE', headers: { 'content-type': 'application/json' }, body: '{}' });
      if (!response.ok) throw new Error('Não foi possível remover a foto.');
      setVersion((value) => value + 1);
    } catch { setError('Não foi possível remover a foto. Tente novamente.'); }
    finally { setBusy(false); }
  };
  return <div className="contact-photo-control">
    <span className="contact-drawer-photo" aria-hidden="true">{photoUrl ? <img src={photoUrl} alt="" /> : initialsOf(fullName)}</span>
    {canWrite && <div className="contact-photo-actions">
      <input ref={inputRef} className="sr-only" type="file" accept="image/png,image/jpeg,image/webp" aria-label="Selecionar foto do contato" disabled={busy} onChange={(event) => void upload(event.currentTarget.files?.[0])} />
      <button type="button" className="ghost" disabled={busy} onClick={() => inputRef.current?.click()}>{photoUrl ? 'Trocar foto' : 'Adicionar foto'}</button>
      {photoUrl && <button type="button" className="ghost" disabled={busy} onClick={() => void remove()}>Remover</button>}
    </div>}
    {error && <span className="error small" role="alert">{error}</span>}
  </div>;
}
// Lista (CTT-01) e Cards (CTT-02) recebem os mesmos resultados; convênio só aparece quando showConvenio é verdadeiro.
function ContactTable({ items, selectedId, showConvenio, sort, onSort, onOpen, canCreateFlow, flowBusy, onCreateFlow, canSelect, selectedIds, onToggle }: { items: SearchItem[]; selectedId: string | null; showConvenio: boolean; sort: SortState; onSort: (key: SortKey) => void; onOpen: (id: string) => void; canCreateFlow: boolean; flowBusy: boolean; onCreateFlow: (item: SearchItem, opener: HTMLElement) => void; canSelect:boolean; selectedIds:Set<string>; onToggle:(id:string)=>void }) {
  const cell = (label: string, value: ReactNode, title?: string) => <td data-label={label}><span className="ct-cell" title={title}>{value}</span></td>;
  const head = (key: SortKey, label: string) => {
    const active = sort.key === key;
    return (
      <th scope="col" aria-sort={active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined}>
        <button type="button" className="ct-sort-btn" onClick={() => onSort(key)}>{label}</button>
      </th>
    );
  };
  return (
    <div className="ct-table-wrap">
      <table className="ct-table">
        <caption className="sr-only">Contatos encontrados</caption>
        <thead>
          <tr>
            {canSelect && <th scope="col"><span className="sr-only">Selecionar</span></th>}
            {head('name', 'Nome completo')}<th scope="col">Celular</th>{head('status', 'Status')}{head('origin', 'Origem')}
            {head('relationship', 'Relacionamento')}{head('accountManager', 'Gerente de conta')}{head('company', 'Empresa')}
            {showConvenio && head('convenio', 'Convênio')}
            <th scope="col" className="ct-actions-header">Ações</th>
            <th scope="col" className="ct-eye-header">Visualizar</th>
          </tr>
        </thead>
        <tbody>
          {items.map((i) => {
            const selected = selectedId === i.id;
            return (
              <tr key={i.id} className={selected ? 'selected' : undefined}>
                {canSelect && <td data-label="Selecionar"><input type="checkbox" aria-label={`Selecionar ${i.fullName}`} checked={selectedIds.has(i.id)} disabled={selectedIds.size>=100&&!selectedIds.has(i.id)} onChange={()=>onToggle(i.id)}/></td>}
                <td data-label="Nome completo">
                  <button type="button" className="item-main ct-name" aria-current={selected ? 'true' : undefined} title="Abrir cadastro completo" onClick={() => onOpen(i.id)}>
                    <span className="ct-cell"><strong>{i.fullName}</strong>{i.firstContact && <span className="first-contact-badge" title={`Primeiro contato em ${i.firstContactAt ? new Date(i.firstContactAt).toLocaleString('pt-BR') : 'data registrada'}`}>★ 1º contato</span>}</span>
                  </button>
                </td>
                {cell('Celular', i.phoneMasked)}
                {cell('Status', i.status || '—')}
                {cell('Origem', i.origin || '—')}
                {cell('Relacionamento', i.relationship || '—')}
                {cell('Gerente de conta', i.accountManagerName || '—')}
                {cell('Empresa', i.companyName || '—', i.companyName || undefined)}
                {showConvenio && cell('Convênio', i.convenio || '—')}
                <td data-label="Ações" className="ct-actions-cell">
                  <div className="ct-action-group">
                    <button type="button" className="ct-action-icon" disabled aria-label="Ligar (indisponível)" title="Indisponível nesta versão: ligações ainda não estão integradas.">📞</button>
                    <button type="button" className="ct-action-icon" disabled aria-label="Enviar e-mail (indisponível)" title="Indisponível nesta versão: envio de e-mail ainda não está integrado.">✉️</button>
                    <button type="button" className="ct-action-icon" disabled aria-label="Iniciar conversa (indisponível)" title="Indisponível nesta versão: iniciar conversa ainda não está implementado.">💬</button>
                    <button type="button" className="ct-action-icon" disabled={!canCreateFlow || flowBusy} aria-label={canCreateFlow ? 'Criar Flow' : 'Criar Flow (indisponível)'} title={canCreateFlow ? 'Criar oportunidade ou processo associado a este contato' : 'Requer contact.read, flow.view e flow.create.'} onClick={(e) => onCreateFlow(i, e.currentTarget)}>⚙️</button>
                  </div>
                </td>
                <td data-label="Visualizar" className="ct-eye-cell">
                  <button type="button" className="ct-eye-action" aria-label="Abrir cadastro completo" title="Abrir cadastro completo" onClick={() => onOpen(i.id)}>👁️</button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function ContactCards({ items, selectedId, showConvenio, onOpen, canSelect, selectedIds, onToggle }: { items: SearchItem[]; selectedId: string | null; showConvenio: boolean; onOpen: (id: string) => void; canSelect:boolean; selectedIds:Set<string>; onToggle:(id:string)=>void }) {
  return (
    <ul className="ct-cards" aria-label="Contatos encontrados">
      {items.map((i) => {
        const selected = selectedId === i.id;
        return (
          <li key={i.id} className={selected ? 'ct-card selected' : 'ct-card'}>
            {canSelect && <label className="ct-card-select"><input type="checkbox" aria-label={`Selecionar ${i.fullName}`} checked={selectedIds.has(i.id)} disabled={selectedIds.size>=100&&!selectedIds.has(i.id)} onChange={()=>onToggle(i.id)}/> Selecionar</label>}
            <button type="button" className="item-main ct-card-main" aria-current={selected ? 'true' : undefined} onClick={() => onOpen(i.id)}>
              <span className="ct-card-head">
                <span className="ct-avatar" aria-hidden="true">{initialsOf(i.fullName)}</span>
                <span className="ct-card-name"><strong>{i.fullName}</strong><span className="muted small">{i.companyName || 'Sem empresa vinculada'}</span></span>
              </span>
              <span className="ct-badges">
                {i.status && <span className="badge">{i.status}</span>}
                {i.relationship && <span className="badge">{i.relationship}</span>}
                {i.origin && <span className="badge">{i.origin}</span>}
                {i.firstContact && <span className="first-contact-badge">★ 1º contato</span>}
              </span>
              <span className="muted small">Gerente: {i.accountManagerName || 'não definido'}{showConvenio ? ` · Convênio: ${i.convenio || 'não informado'}` : ''}</span>
              <span className="ct-card-foot">Exibir card completo</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function ContactOperations({me,filters,searchTerm,selectedIds,onChanged}:{me:Me;filters:Record<string,string>;searchTerm:string;selectedIds:string[];onChanged:()=>void}) {
  const canImport=can(me,'contact.write')&&can(me,'contact.import');
  const canExport=can(me,'contact.read')&&can(me,'contact.export');
  const canBulk=can(me,'contact.read')&&can(me,'contact.bulk.manage');
  const canAssign=canBulk&&can(me,'contact.manager.edit');
  const canApplyTag=canAssign&&can(me,'contact.sensitive.read');
  const canManageLists=canBulk&&can(me,'lst.view')&&can(me,'lst.edit');
  const fileRef=useRef<HTMLInputElement>(null);
  const [managers,setManagers]=useState<Array<{id:string;name:string}>>([]);
  const [tags,setTags]=useState<Array<{id:string;name:string}>>([]);
  const [lists,setLists]=useState<Array<{id:string;name:string}>>([]);
  const [managerId,setManagerId]=useState(''); const [tagId,setTagId]=useState('');
  const [listId,setListId]=useState('');
  const [preview,setPreview]=useState<{csv:string;count:number;name:string}|null>(null);
  const [busy,setBusy]=useState(false); const [error,setError]=useState(''); const [notice,setNotice]=useState('');
  useEffect(()=>{let live=true;
    if(canAssign)void api<{items:Array<{id:string;name:string}>}>('GET','/api/account-manager-options').then(r=>{if(live)setManagers(r.items)}).catch(()=>{if(live)setError('Não foi possível carregar os gerentes ativos.')});
    if(canApplyTag)void api<{items:Array<{id:string;name:string}>}>('GET','/api/contact-tags').then(r=>{if(live)setTags(r.items)}).catch(()=>{if(live)setError('Não foi possível carregar as tags disponíveis.')});
    if(canManageLists)void api<{items:Array<{id:string;name:string}>}>('GET','/api/lst/lists?status=draft&limit=50&offset=0').then(r=>{if(live)setLists(r.items)}).catch(()=>{if(live)setError('Não foi possível carregar os rascunhos de listas.')});
    return()=>{live=false};
  },[canAssign,canApplyTag,canManageLists]);
  const downloadCsv=(csv:Blob|string,name:string)=>{const url=URL.createObjectURL(typeof csv==='string'?new Blob([csv],{type:'text/csv;charset=utf-8'}):csv);const a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();window.setTimeout(()=>URL.revokeObjectURL(url),1000)};
  const exportContacts=async()=>{setBusy(true);setError('');setNotice('');try{const body:Record<string,unknown>={};for(const key of ['status','origin','relationship','category','convenio'])if(filters[key])body[key]=filters[key];if(filters.firstContact==='true')body.firstContact=true;if(searchTerm.length>=3)body.search=searchTerm;
    const response=await authFetch('/api/contacts/export.csv',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});if(!response.ok){const data=await response.json().catch(()=>null);throw new Error(data?.error?.message||'Falha ao exportar contatos.');}
    downloadCsv(await response.blob(),'doctorsale-contatos.csv');setNotice('Exportação concluída. O arquivo contém somente campos básicos de contato.');
  }catch(e){setError(e instanceof Error?e.message:'Falha ao exportar contatos.')}finally{setBusy(false)}};
  const previewFile=async(file?:File)=>{if(!file)return;setError('');setNotice('');setPreview(null);if(file.size>1024*1024){setError('O CSV deve ter até 1 MiB.');return;}setBusy(true);
    try{const csv=await file.text();const response=await authFetch('/api/contacts/import.csv?preview=true',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({csv})});const data=await response.json().catch(()=>null);if(!response.ok)throw new Error(data?.error?.message||'Não foi possível validar o CSV.');setPreview({csv,count:data.count,name:file.name});}
    catch(e){setError(e instanceof Error?e.message:'Não foi possível validar o CSV.')}finally{setBusy(false);if(fileRef.current)fileRef.current.value='';}};
  const commitImport=async()=>{if(!preview)return;setBusy(true);setError('');setNotice('');try{const result=await api<{count:number}>('POST','/api/contacts/import.csv',{csv:preview.csv});setNotice(`${result.count} contatos importados.`);setPreview(null);onChanged();}
    catch(e){setError(e instanceof ApiError?e.message:'Não foi possível importar os contatos.')}finally{setBusy(false)}};
  const bulk=async(action:'assign_manager'|'apply_tag'|'add_to_list'|'remove_from_list')=>{if(!selectedIds.length)return;setBusy(true);setError('');setNotice('');try{const body=action==='assign_manager'?{contactIds:selectedIds,action,accountManagerId:managerId||null}:action==='apply_tag'?{contactIds:selectedIds,action,tagId}:{contactIds:selectedIds,action,listId};const r=await api<{count:number}>('POST','/api/contacts/bulk',body);setNotice(`${r.count} contatos atualizados.`);onChanged();}
    catch(e){setError(e instanceof ApiError?e.message:'Não foi possível aplicar a ação em lote.')}finally{setBusy(false)}};
  if(!canImport&&!canExport&&!canBulk)return null;
  return <section className="ct-operations" aria-label="Importação, exportação e ações em lote">
    <h3>Operações de contatos</h3>
    <div className="ct-operations-actions">
      {canImport&&<><input ref={fileRef} className="sr-only" type="file" accept=".csv,text/csv" aria-label="Selecionar arquivo CSV de contatos" disabled={busy} onChange={e=>void previewFile(e.currentTarget.files?.[0])}/><button className="ghost" type="button" disabled={busy} onClick={()=>fileRef.current?.click()}>{busy&&!preview?'Validando…':'Importar CSV'}</button><button className="ghost" type="button" disabled={busy} onClick={()=>downloadCsv('\uFEFFNome,Celular,E-mail,Tipo de e-mail,Origem,Relacionamento,Categoria\r\n','doctorsale-modelo-contatos.csv')}>Baixar modelo CSV</button></>}
      {canExport&&<button className="ghost" type="button" disabled={busy} onClick={()=>void exportContacts()}>{busy?'Processando…':'Exportar contatos'}</button>}
      {canBulk&&<span className="muted small">{selectedIds.length} selecionado(s) · selecione até 100 por ação</span>}
    </div>
    {canBulk&&selectedIds.length>0&&<div className="ct-operations-actions" aria-label="Ações para contatos selecionados">
      {canAssign&&<><label>Gerente<select aria-label="Gerente para atribuição em lote" value={managerId} onChange={e=>setManagerId(e.target.value)}><option value="">Sem gerente</option>{managers.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label><button className="ghost" type="button" disabled={busy} onClick={()=>void bulk('assign_manager')}>Atribuir gerente</button></>}
      {canApplyTag&&<><label>Tag<select aria-label="Tag para aplicação em lote" value={tagId} onChange={e=>setTagId(e.target.value)}><option value="">Selecione</option>{tags.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label><button className="ghost" type="button" disabled={busy||!tagId} onClick={()=>void bulk('apply_tag')}>Aplicar tag</button></>}
      {canManageLists&&<><label>Lista inteligente (rascunho)<select aria-label="Rascunho de lista inteligente" value={listId} onChange={e=>setListId(e.target.value)}><option value="">Selecione</option>{lists.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label><button className="ghost" type="button" disabled={busy||!listId} onClick={()=>void bulk('add_to_list')}>Adicionar à lista</button><button className="ghost" type="button" disabled={busy||!listId} onClick={()=>void bulk('remove_from_list')}>Remover da lista</button><span className="muted small">Só rascunhos; contatos manuais complementam os filtros, mas consentimento promocional, status ativo e janela local continuam obrigatórios na simulação.</span></>}
    </div>}
    {preview&&<div className="notice" role="status"><p>Prévia validada: {preview.count} contatos em {preview.name}. Nenhuma alteração foi feita ainda.</p><p>Importação apenas cria contatos e não aceita dados de Saúde, CPF, nascimento ou observações.</p><button className="primary" type="button" disabled={busy} onClick={()=>void commitImport()}>Confirmar importação</button><button className="ghost" type="button" disabled={busy} onClick={()=>setPreview(null)}>Cancelar</button></div>}
    {error&&<p className="error" role="alert">{error}</p>}{notice&&<p className="notice ok" role="status">{notice}</p>}
  </section>;
}
interface ContactTag { id: string; name: string; color: string; active: boolean }
interface StatusHistoryItem { previousStatus: string | null; newStatus: string; reason: string; actorName: string; createdAt: string }
interface FirstContactHistoryItem { kind: 'registered'|'second_interaction_removed'|'manually_removed'; occurredAt: string; actorName: string | null }
interface SimilarContactItem {contactId?:string;fullName?:string;phoneMasked?:string;reasons:string[]}
type SocialProfileValues = { whatsapp: string|null; linkedin: string|null; facebook: string|null; instagram: string|null; telegram: string|null; tiktok: string|null };
interface Card {
  id: string; fullName: string; phone: string; email: string | null; emailType: 'Individual'|'Coletivo';
  birthDate: string | null;
  accountManager: {id:string;name:string}|null;
  preferredQueue: {id:string;name:string}|null;
  status: string; origin: string | null; relationship: string; category: string;
  firstContact: boolean; firstContactAt: string | null;
  marketingConsent: { status: 'granted'|'revoked'|'not_recorded'; channel: 'whatsapp'|'chatbot'|'manual'|null; recordedAt: string|null };
  cpf: string | null; convenio: string | null; plano: string | null; observations: string | null; sensitiveHidden: boolean;
  health: { sex: string | null; age: number | null } | null;
  contactTags: ContactTag[]; contactTagsHidden: boolean;
  professional:{activity:string|null;companyId:string|null;companyName:string|null;jobTitle:string|null;workMobile:string|null;workPhone:string|null;workEmail:string|null};
  socialProfiles: SocialProfileValues;
}
const consentChannelLabel = (channel: string | null) => channel === 'whatsapp' ? 'WhatsApp' : channel === 'chatbot' ? 'Chatbot' : channel === 'manual' ? 'Registro manual' : '';
const emptyProfessional={activity:'',companyId:'',jobTitle:'',workMobile:'',workPhone:'',workEmail:''};
// Rótulos das chaves canônicas gravadas por PATCH (contrato: GET /api/contacts/:id/change-history).
const changeFieldLabels: Record<string, string> = {
  fullName: 'Nome completo', phone: 'Telefone', email: 'E-mail', emailType: 'Tipo de e-mail',
  birthDate: 'Data de nascimento', status: 'Status', origin: 'Origem', relationship: 'Relacionamento',
  category: 'Categoria', observations: 'Observações', cpf: 'CPF', convenio: 'Convênio', plano: 'Plano', sex: 'Sexo',
  professionalActivity: 'Atividade profissional', companyId: 'Empresa profissional', jobTitle: 'Cargo',
  workMobile: 'Celular corporativo', workPhone: 'Telefone corporativo', workEmail: 'E-mail corporativo',
  'social.whatsapp': 'Link do WhatsApp', 'social.linkedin': 'Link do LinkedIn', 'social.facebook': 'Link do Facebook',
  'social.instagram': 'Link do Instagram', 'social.telegram': 'Link do Telegram', 'social.tiktok': 'Link do TikTok',
  preferredQueue: 'Fila preferencial',
};
const changeFieldLabel = (field: string) => Object.prototype.hasOwnProperty.call(changeFieldLabels, field) ? changeFieldLabels[field] : 'Outro campo do cadastro';
interface ContactChangeHistoryItem { fields: string[]; actorName: string; createdAt: string }

// Histórico com estados explícitos: carregando, erro (com nova tentativa) e vazio. Nunca mostra "vazio" antes da resposta ou junto com erro.
interface HistoryState<T> { items: T[]; loading: boolean; error: string; reload: () => void }
function useHistory<T>(path: string, key: string, fallbackError: string): HistoryState<T> {
  const [items, setItems] = useState<T[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    setLoading(true);
    setError('');
    api<{ items: T[] }>('GET', path)
      .then((d) => { if (live) setItems(Array.isArray(d.items) ? d.items : []); })
      .catch((e) => { if (live) { setItems([]); setError(e instanceof ApiError ? e.message : fallbackError); } })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, key, attempt]);
  return { items, loading, error, reload: () => setAttempt((a) => a + 1) };
}

function HistoryBody<T>({ h, empty, render }: { h: HistoryState<T>; empty: string; render: (items: T[]) => ReactNode }) {
  if (h.loading) return <p className="muted small" role="status">Carregando histórico…</p>;
  if (h.error) return <p className="notice error" role="alert">{h.error} <button type="button" className="ghost" onClick={h.reload}>Tentar novamente</button></p>;
  if (!h.items.length) return <p className="muted small">{empty}</p>;
  return render(h.items);
}

function nativeContactActionUrls(card: Pick<Card, 'phone' | 'email'>): { phone: string | null; email: string | null } {
  const phoneDigits = card.phone.replace(/\D/g, '');
  const email = card.email?.trim() ?? '';
  const safeEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    ? encodeURIComponent(email).replace(/%40/gi, '@')
    : null;
  return { phone: phoneDigits ? `tel:${phoneDigits}` : null, email: safeEmail ? `mailto:${safeEmail}` : null };
}

function ContactChangeHistory({ contactId, me, refreshKey }: { contactId: string; me: Me; refreshKey: number }) {
  const canRead = can(me, 'contact.read');
  const [items, setItems] = useState<ContactChangeHistoryItem[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(canRead);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!canRead) return;
    let live = true;
    setLoading(true);
    api<{ items: ContactChangeHistoryItem[] }>('GET', `/api/contacts/${contactId}/change-history`)
      .then((data) => { if (live) { setItems(Array.isArray(data.items) ? data.items : []); setError(''); } })
      .catch((e) => { if (live) setError(e instanceof ApiError ? e.message : 'Histórico de alterações indisponível.'); })
      .finally(() => { if (live) { setLoaded(true); setLoading(false); } });
    return () => { live = false; };
  }, [contactId, canRead, refreshKey, attempt]);
  if (!canRead) return null;
  const rows = items
    .map((h) => ({ ...h, labels: Array.from(new Set((Array.isArray(h.fields) ? h.fields : []).map(changeFieldLabel))) }))
    .filter((h) => h.labels.length > 0);
  return (
    <section className="contact-tags" aria-label="Histórico de alterações"><h3>Histórico de alterações</h3>
      <p className="muted small">Mostra apenas os campos alterados, quem alterou e quando. Valores anteriores e novos não são exibidos.</p>
      {loading && loaded && <p className="muted small" role="status">Atualizando…</p>}
      {loading && !loaded ? <p className="muted small" role="status">Carregando alterações…</p>
        : error ? <p className="notice error" role="alert">{error}<button type="button" className="ghost" onClick={() => setAttempt(a => a + 1)}>Tentar novamente</button></p>
        : rows.length === 0 ? <p className="muted small">Nenhuma alteração registrada.</p>
        : <ul className="items">{rows.map((h, i) => <li className="item" key={`${h.createdAt}-${i}`}><span><strong>Campos alterados: {h.labels.join(', ')}</strong><span className="muted small">{h.actorName} · {new Date(h.createdAt).toLocaleString('pt-BR')}</span></span></li>)}</ul>}
    </section>
  );
}

export function Contatos({ me, onOpenConversation=()=>{} }: { me: Me; onOpenConversation?:(id:string)=>void }) {
  const [q, setQ] = useState('');
  const [items, setItems] = useState<SearchItem[] | null>(null);
  const [selectedContactIds,setSelectedContactIds]=useState<Set<string>>(()=>new Set());
  const [card, setCard] = useState<Card | null>(null);
  const [creating, setCreating] = useState(false);
  const [searching, setSearching] = useState(false);
  // Incrementado após cada gravação do cadastro: a busca é refeita no servidor, para a lista refletir o nome e os campos salvos e respeitar o filtro.
  const [searchRev, setSearchRev] = useState(0);
  const [filters, setFilters] = useState({ status: '', origin: '', relationship: '', category: '', convenio: '', firstContact: '' });
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [flowTarget, setFlowTarget] = useState<FlowTarget | null>(null);
  const flowDialog = flowTarget !== null;
  const [flowNotice, setFlowNotice] = useState<string | null>(null);
  // Aviso do flow criado a partir de Empresas: a lista de contatos fica oculta enquanto Empresas está aberta.
  const [companyFlowNotice, setCompanyFlowNotice] = useState<string | null>(null);
  const flowSeq = useRef(0);
  const [flowDefinitions, setFlowDefinitions] = useState<Array<{id:string;kind:'opportunity'|'process';name:string;active:boolean;stages:Array<{active:boolean;role:string}>}>>([]);
  const [flowDefinitionId, setFlowDefinitionId] = useState('');
  const [flowTitle, setFlowTitle] = useState('');
  const [flowLoading, setFlowLoading] = useState(false);
  const [flowSaving, setFlowSaving] = useState(false);
  const [flowError, setFlowError] = useState('');
  const [flowRefreshKey, setFlowRefreshKey] = useState(0);
  // Elemento que abriu o diálogo (botão da linha ou do drawer); recebe o foco de volta ao fechar.
  const flowOpenerRef = useRef<HTMLElement | null>(null);
  const flowHeadingRef = useRef<HTMLHeadingElement>(null);
  const flowSavingRef = useRef(false);
  const flowWasOpen = useRef(false);
  const [optionData,setOptionData]=useState<ContactOptionData|null>(null);
  const [optionsError,setOptionsError]=useState<string|null>(null);
  const [optionsAttempt,setOptionsAttempt]=useState(0);
  const [detailError,setDetailError]=useState<string|null>(null);
  const [opening,setOpening]=useState(false);
  const openSeq=useRef(0);
  const [view,setView]=useState<ResultsView>('list');
  const [sort,setSort]=useState<SortState>({key:'name',dir:'asc'});
  const [nextCursor,setNextCursor]=useState<string|null>(null);
  const [loadingMore,setLoadingMore]=useState(false);
  const [moreError,setMoreError]=useState<string|null>(null);
  const searchGen=useRef(0);
  const moreRef=useRef<HTMLButtonElement>(null);
  const summaryRef=useRef<HTMLSpanElement>(null);
  const [showCompanies,setShowCompanies]=useState(false);
  const [companyToOpen,setCompanyToOpen]=useState<string|null>(null);
  const [unlinkedCompany, setUnlinkedCompany] = useState<CompanyChoice | null>(null);
  const mutation = useRef<InlineCompany['mutation']['current']>(null);
  const inlineCompany = { mutation, onCreated: setUnlinkedCompany };
  const acknowledgeLink = (saved: Card) => {
    setUnlinkedCompany(company => company?.id === saved.professional?.companyId ? null : company);
  };
  // Cadastro em drawer sobre a lista (sem véu, como no mockup): a lista fica visível e interativa. O formulário informa rascunho (dirty) e gravação em curso (busy).
  const [guard,setGuard]=useState<FormGuard>({dirty:false,busy:false});
  const [footerSlot,setFooterSlot]=useState<HTMLDivElement|null>(null);
  const titleRef=useRef<HTMLHeadingElement>(null);
  const returnFocus=useRef<HTMLElement|null>(null);
  const pendingFocus=useRef<HTMLElement|null>(null);
  // Drawer oculto enquanto a tela de Empresas está aberta: o cadastro (e seus rascunhos) continua montado.
  const drawerOpen=creating||card!==null||opening||detailError!==null;
  const drawerVisible=drawerOpen&&!showCompanies;
  const rememberFocus=()=>{if(!drawerOpen)returnFocus.current=document.activeElement instanceof HTMLElement?document.activeElement:null};
  const confirmDiscard=()=>{if(mutation.current||guard.busy||flowSaving)return false;return !guard.dirty||window.confirm('Há alterações não salvas neste cadastro. Descartar as alterações?')};
  // Invalida aberturas em voo: uma resposta atrasada não pode reabrir o drawer depois de fechado.
  const resetDrawer=()=>{openSeq.current+=1;setCard(null);setCreating(false);setOpening(false);setDetailError(null);setNotice(null);flowSeq.current+=1;setFlowTarget(null);setFlowLoading(false);setFlowError('');setFlowSaving(false);flowSavingRef.current=false;setGuard({dirty:false,busy:false})};
  const closeDrawer=()=>{if(!confirmDiscard())return;pendingFocus.current=returnFocus.current;returnFocus.current=null;resetDrawer()};
  const closeRef=useRef(closeDrawer);closeRef.current=closeDrawer;
  useEffect(()=>{
    if(!drawerVisible)return;
    titleRef.current?.focus();
    // Drawer não modal (mockup v2.6.1): a lista continua focável; só Escape fecha por teclado.
    const onKey=(e:KeyboardEvent)=>{
      if(e.key==='Escape'){e.preventDefault();closeRef.current()}
    };
    document.addEventListener('keydown',onKey);
    return()=>document.removeEventListener('keydown',onKey);
  },[drawerVisible]);
  // Foco volta ao acionador no layout effect: o React já removeu inert da lista neste mesmo commit. Antes disso o foco era recusado.
  useLayoutEffect(()=>{if(drawerVisible)return;const target=pendingFocus.current;pendingFocus.current=null;if(target&&target.isConnected)target.focus()},[drawerVisible]);
  useLayoutEffect(()=>{
    if(flowDialog){flowWasOpen.current=true;flowHeadingRef.current?.focus();return}
    if(flowWasOpen.current){flowWasOpen.current=false;const opener=flowOpenerRef.current;flowOpenerRef.current=null;if(opener?.isConnected)opener.focus()}
  },[flowDialog]);
  useEffect(()=>{
    let live=true;
    // O erro só sai quando a nova tentativa dá certo: nunca some com o cadastro ainda desabilitado.
    api<ContactOptionData>('GET','/api/contact-qualification-options')
      .then(d=>{if(live){setOptionData(d);setOptionsError(null)}})
      .catch(err=>{if(live)setOptionsError(err instanceof ApiError?err.message:'Listas de contatos indisponíveis.')});
    return()=>{live=false};
  },[optionsAttempt]);
  const canSensitive = can(me, 'contact.sensitive.read');
  const canCreate = can(me, 'contact.write');
  const canRead = can(me, 'contact.read');
  const canSelectContacts=canRead&&can(me,'contact.bulk.manage');
  const toggleContactSelection=(id:string)=>setSelectedContactIds(current=>{const next=new Set(current);if(next.has(id))next.delete(id);else if(next.size<100)next.add(id);return next});
  useEffect(()=>{setSelectedContactIds(new Set())},[q,filters.status,filters.origin,filters.relationship,filters.category,filters.convenio,filters.firstContact]);
  const canCreateFlow = canRead && can(me, 'flow.view') && can(me, 'flow.create');
  const showConvenio = canSensitive && me.org.orgType === 'saude';
  const openCreateFlow = async (target: FlowTarget, opener?: HTMLElement | null) => {
    if (!canCreateFlow || flowSavingRef.current) return;
    if (opener !== undefined) flowOpenerRef.current = opener;
    const seq = ++flowSeq.current;
    setFlowTarget(target);
    setFlowNotice(null);
    setCompanyFlowNotice(null);
    setFlowLoading(true);
    setFlowError('');
    setFlowDefinitions([]);
    setFlowDefinitionId('');
    setFlowTitle('');
    try {
      const config = await api<{definitions:Array<{id:string;kind:'opportunity'|'process';name:string;active:boolean;stages:Array<{active:boolean;role:string}>}>}>('GET', '/api/flows/config');
      if (seq !== flowSeq.current) return;
      const active = config.definitions.filter(d => d.active && d.stages.some(s => s.active && s.role === 'open'));
      setFlowDefinitions(active);
      setFlowDefinitionId(active[0]?.id ?? '');
    } catch (e) {
      if (seq === flowSeq.current) setFlowError(e instanceof ApiError ? e.message : 'Não foi possível carregar os funis e processos.');
    } finally {
      if (seq === flowSeq.current) setFlowLoading(false);
    }
  };
  const closeFlow = () => {
    if (flowSavingRef.current) return;
    flowSeq.current += 1;
    setFlowTarget(null);
    setFlowLoading(false);
    setFlowError('');
  };
  const createRelatedFlow = async (e: React.FormEvent) => {
    e.preventDefault();
    const target = flowTarget;
    const definition = flowDefinitions.find(d => d.id === flowDefinitionId);
    if (!target || !definition || !canCreateFlow || flowTitle.trim().length < 3 || flowSavingRef.current) return;
    flowSavingRef.current = true;
    setFlowSaving(true);
    setFlowError('');
    try {
      // Contato e empresa usam o mesmo endpoint; a empresa envia companyId sem contactId.
      const link = target.kind === 'company' ? { companyId: target.id } : { contactId: target.id };
      await api('POST', '/api/flows', {
        kind: definition.kind,
        definitionId: definition.id,
        title: flowTitle.trim(),
        ...link,
      });
      setFlowTarget(null);
      setFlowRefreshKey(v => v + 1);
      if (target.kind === 'company') {
        setCompanyFlowNotice('Flow criado e vinculado à empresa. Abra Flows para acompanhar.');
      } else {
        const message = 'Flow criado e vinculado ao contato. Abra Flows para acompanhar.';
        if (target.source === 'drawer') setNotice(message); else setFlowNotice(message);
      }
    } catch (e) {
      setFlowError(e instanceof ApiError ? e.message : 'Não foi possível criar o flow. Tente novamente.');
    } finally {
      flowSavingRef.current = false;
      setFlowSaving(false);
    }
  };
  const hasFilters = Object.values(filters).some(Boolean);
  const shortTerm = q.trim().length > 0 && q.trim().length < 3 && !hasFilters;

  // Mudança de busca, filtro ou ordem reinicia na primeira página. A geração invalida "carregar mais" em voo.
  useEffect(() => {
    const term = q.trim();
    setError(null);
    setMoreError(null);
    setNextCursor(null);
    setLoadingMore(false);
    searchGen.current += 1;
    const activeFilters = Object.values(filters).some(Boolean);
    if (term.length < 3 && !activeFilters) {
      setItems(null);
      setSearching(false);
      return;
    }
    let active = true;
    setSearching(true);
    const timer = window.setTimeout(() => {
      api<ContactSearchPage>('POST', '/api/contacts/search', contactSearchBody(term, filters, sort))
        .then((r) => { if (active) { setItems(r.items); setNextCursor(r.nextCursor ?? null); } })
        .catch((err) => { if (active) { setItems(null); setError(err instanceof ApiError ? err.message : 'Busca indisponível.'); } })
        .finally(() => { if (active) setSearching(false); });
    }, 250);
    return () => { active = false; window.clearTimeout(timer); };
  }, [q, filters, sort, searchRev]);

  const toggleSort = (key: SortKey) => setSort((s) => (s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'asc' }));
  const loadMore = () => {
    if (!nextCursor || loadingMore) return;
    const gen = searchGen.current;
    setLoadingMore(true);
    setMoreError(null);
    api<ContactSearchPage>('POST', '/api/contacts/search', contactSearchBody(q.trim(), filters, sort, nextCursor))
      .then((r) => {
        if (gen !== searchGen.current) return;
        setItems((prev) => {
          const base = prev ?? [];
          const seen = new Set(base.map((i) => i.id));
          return [...base, ...r.items.filter((i) => !seen.has(i.id))];
        });
        setNextCursor(r.nextCursor ?? null);
        // O botão some na última página; o foco vai para o resumo para não se perder no body.
        if (!r.nextCursor && moreRef.current && document.activeElement === moreRef.current) summaryRef.current?.focus();
      })
      .catch((err) => { if (gen === searchGen.current) setMoreError(err instanceof ApiError ? err.message : 'Não foi possível carregar mais contatos.'); })
      .finally(() => { if (gen === searchGen.current) setLoadingMore(false); });
  };

  // Clique em outro contato da lista troca o cadastro do drawer; rascunho não salvo pede confirmação, como no fechamento.
  const openFromList = (id: string) => { if (!confirmDiscard()) return; void open(id); };

  // Respostas de abertura fora de ordem não sobrescrevem a seleção mais recente; falhas aparecem no painel de detalhe.
  const open = async (id: string) => {
    rememberFocus();
    const seq = ++openSeq.current;
    setError(null);
    setNotice(null);
    setCreating(false);
    setGuard({dirty:false,busy:false});
    setDetailError(null);
    setOpening(true);
    try {
      const c = await api<Card>('GET', `/api/contacts/${id}`);
      if (seq === openSeq.current) setCard(c);
    } catch (err) {
      if (seq === openSeq.current) {
        setCard(null);
        setDetailError(err instanceof ApiError ? err.message : 'Não foi possível abrir o cadastro. Tente novamente.');
      }
    } finally {
      if (seq === openSeq.current) setOpening(false);
    }
  };

  return (
    <>
    {showCompanies && <div><button className="ghost" type="button" onClick={()=>{setShowCompanies(false);setCompanyToOpen(null)}}>{companyToOpen ? '← Voltar ao contato' : '← Voltar à lista de contatos'}</button><Empresas me={me} initialCompanyId={companyToOpen} canCreateFlow={canCreateFlow} flowBusy={flowDialog || flowLoading || flowSaving} flowNotice={companyFlowNotice} onCreateFlow={(company, opener) => void openCreateFlow({ kind: 'company', id: company.id, name: company.name, source: 'company-list' }, opener)}onOpenContact={(id)=>{if(!confirmDiscard())return;resetDrawer();setCompanyToOpen(null);setShowCompanies(false);void open(id)}}/></div>}
    <div className="ct-page" hidden={showCompanies}>
      {unlinkedCompany && !drawerOpen && <p className="notice ok" role="status">Empresa {unlinkedCompany.name} cadastrada. Para concluir o vínculo, abra ou crie um contato, busque a empresa pelo nome e salve o contato.</p>}
      <section className="pnl" aria-label="Busca de contatos">
        <div className="pnl-h ct-head"><h2>Contatos</h2>
          <div className="ct-head-actions">
            {canRead&&<button className="ghost" type="button" onClick={()=>{if(!confirmDiscard())return;resetDrawer();setCompanyToOpen(null);setCompanyFlowNotice(null);setShowCompanies(true)}}>Empresas</button>}
            {/* Ação principal da tela no cabeçalho, como no mockup. Desabilitada, o motivo aparece ao lado em texto visível e anunciado. */}
            {canCreate && <button type="button" className="primary" disabled={!optionData} aria-describedby={optionData ? undefined : 'ct-new-reason'} onClick={() => { if (!confirmDiscard()) return; rememberFocus(); setCreating(true); setCard(null); setError(null); setDetailError(null); setNotice(null); }}>+ Novo contato</button>}
          </div>
          {/* Texto visual ligado ao botão por aria-describedby, sem live region; a falha já é anunciada pelo aviso de erro (role=alert). */}
          {canCreate && !optionData && <p id="ct-new-reason" className="ct-new-reason muted small">{optionsError ? 'Novo contato indisponível: as listas de opções não carregaram.' : 'Novo contato disponível após carregar as listas de opções…'}</p>}
        </div>
        <div className="pnl-b">
          <div className="contact-search" role="search" aria-label="Buscar contatos">
            <Icon name="search" size={16} />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por nome, CPF, celular ou e-mail..." aria-label="Buscar contato" minLength={3} maxLength={254} autoComplete="off" aria-describedby="contact-search-hint" />
          </div>
          {shortTerm && <p id="contact-search-hint" className="muted small" role="status">Digite pelo menos 3 caracteres ou use um filtro.</p>}
          <div className="contact-filters" aria-label="Filtros de contatos">
            {canSensitive && me.org.orgType === 'saude' && <label>Convênio<input aria-label="Filtrar por convênio" value={filters.convenio} onChange={e=>setFilters(f=>({...f,convenio:e.target.value}))} placeholder="Convênio" maxLength={80}/></label>}
            <label>Origem<select aria-label="Filtrar por origem" value={filters.origin} onChange={e=>setFilters(f=>({...f,origin:e.target.value}))}><option value="">Todas as origens</option>{optionData?.items.origin.filter(x=>x.active).map(x=><option key={x.id} value={x.name}>{x.name}</option>)}</select></label>
            <label>Relacionamento<select aria-label="Filtrar por relacionamento" value={filters.relationship} onChange={e=>setFilters(f=>({...f,relationship:e.target.value}))}><option value="">Todos</option>{optionData?.items.relationship.filter(x=>x.active).map(x=><option key={x.id} value={x.name}>{x.name}</option>)}</select></label>
            <label>Categoria<select aria-label="Filtrar por categoria" value={filters.category} onChange={e=>setFilters(f=>({...f,category:e.target.value}))}><option value="">Todas</option>{optionData?.items.category.filter(x=>x.active).map(x=><option key={x.id} value={x.name}>{x.name}</option>)}</select></label>
            <label>Status<select aria-label="Filtrar por status" value={filters.status} onChange={e=>setFilters(f=>({...f,status:e.target.value}))}><option value="">Todos</option>{optionData?.items.status.filter(x=>x.active).map(x=><option key={x.id} value={x.name}>{x.name}</option>)}</select></label>
            <label className="checkline"><input aria-label="Somente primeiro contato" type="checkbox" checked={filters.firstContact==='true'} onChange={e=>setFilters(f=>({...f,firstContact:e.target.checked?'true':''}))}/>Somente primeiro contato</label>
            <button className="ghost" type="button" onClick={()=>setFilters({status:'',origin:'',relationship:'',category:'',convenio:'',firstContact:''})}>Limpar filtros</button>
          </div>
          {optionsError && <section className="notice error" role="alert"><p>{optionsError}</p><p>Cadastro e edição ficam indisponíveis até as listas carregarem.</p><button type="button" className="ghost" onClick={() => setOptionsAttempt((a) => a + 1)}>Tentar novamente</button></section>}
          <ContactOperations me={me} filters={filters} searchTerm={q} selectedIds={[...selectedContactIds]} onChanged={()=>{setSelectedContactIds(new Set());setSearchRev(x=>x+1)}} />
          {error && <p className="error" role="alert">{error}</p>}
          {flowNotice && <p className="notice ok" role="status">{flowNotice}</p>}
          {searching && (items ? <p className="muted small" role="status">Atualizando resultados…</p> : <EmptyState tone="loading" compact title="Buscando contatos…" />)}
          {!items && !searching && !error && !shortTerm && (
            <EmptyState icon="search" tone="idle" title="Busque um contato">
              Digite pelo menos 3 caracteres do nome, CPF, celular ou e-mail, ou aplique um filtro para listar contatos.
            </EmptyState>
          )}
          {items && (
            <>
              <div className="ct-results-bar">
                <span className="muted small" ref={summaryRef} tabIndex={-1}>{items.length} {items.length === 1 ? 'contato exibido' : 'contatos exibidos'}{nextCursor ? ' · há mais resultados' : ''}</span>
                <div className="ct-sort-control">
                  <label>Ordenar por <select aria-label="Ordenar contatos por" value={sort.key} onChange={(e) => setSort((s) => ({ key: e.target.value as SortKey, dir: s.dir }))}>
                    {sortOptions.filter((o) => o.key !== 'convenio' || showConvenio).map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
                  </select></label>
                  <button type="button" className="ct-sort-dir" title="Inverter a ordem" onClick={() => setSort((s) => ({ key: s.key, dir: s.dir === 'asc' ? 'desc' : 'asc' }))}>{sort.dir === 'asc' ? 'Crescente' : 'Decrescente'}</button>
                </div>
                <div className="ct-view-toggle" role="group" aria-label="Modo de exibição">
                  <button type="button" aria-pressed={view === 'list'} onClick={() => setView('list')}>Lista</button>
                  <button type="button" aria-pressed={view === 'cards'} onClick={() => setView('cards')}>Cards</button>
                </div>
              </div>
              {items.length === 0 ? <EmptyState icon="contact" title="Nenhum contato encontrado." titleClassName="empty">Revise o termo buscado ou limpe os filtros.</EmptyState>
                : view === 'list' ? <ContactTable items={items} selectedId={card?.id ?? null} showConvenio={showConvenio} sort={sort} onSort={toggleSort} onOpen={openFromList} canCreateFlow={canCreateFlow} flowBusy={flowDialog || flowLoading || flowSaving} onCreateFlow={(item, opener) => void openCreateFlow({ kind: 'contact', id: item.id, fullName: item.fullName, source: 'list' }, opener)} canSelect={canSelectContacts} selectedIds={selectedContactIds} onToggle={toggleContactSelection} />
                : <ContactCards items={items} selectedId={card?.id ?? null} showConvenio={showConvenio} onOpen={openFromList} canSelect={canSelectContacts} selectedIds={selectedContactIds} onToggle={toggleContactSelection} />}
              {nextCursor && (
                <div className="ct-page-more">
                  <button ref={moreRef} type="button" className="ghost" aria-disabled={loadingMore || undefined} onClick={loadMore}>Carregar mais contatos</button>
                </div>
              )}
              {loadingMore && <p className="muted small" role="status">Carregando mais contatos…</p>}
              {moreError && <p className="error" role="alert">{moreError}</p>}
            </>
          )}
        </div>
      </section>
      {drawerOpen && (
        <>
          <aside className="contact-drawer" role="dialog" aria-labelledby="contact-drawer-title" aria-busy={guard.busy || undefined}>
            <header className="contact-drawer-h">
              <div className="contact-drawer-top">
                {card && !creating ? <ContactPhotoControl contactId={card.id} fullName={card.fullName} canWrite={canCreate} /> : <span className="contact-drawer-photo" aria-hidden="true">+</span>}
                <div className="contact-drawer-title">
                  {card && !creating && <div><span className={`consent-badge${card.marketingConsent.status==='granted'?' granted':''}`}>{card.marketingConsent.status==='granted'?'Consentimento registrado':card.marketingConsent.status==='revoked'?'Consentimento revogado':'Sem consentimento'}</span></div>}
                  {card && !creating && <span className="contact-drawer-kicker">NOME DO CONTATO</span>}
                  <h2 id="contact-drawer-title" ref={titleRef} tabIndex={-1}>{creating ? 'Novo contato' : card ? card.fullName : 'Cadastro do contato'}</h2>
                  {card && !creating && <div className="contact-drawer-badges">
                    <span className={`badge ${card.status==='Ativo'?'ok':card.status==='Perdido'||card.status==='Cancelado'?'bad':''}`}>● {card.status}</span>
                    {card.origin && <span className="badge">Origem: {card.origin}</span>}
                    <span className="badge pri">{card.relationship}</span>
                    {card.firstContact && <span className="first-contact-badge">★ Primeiro contato{card.firstContactAt ? ` · ${new Date(card.firstContactAt).toLocaleString('pt-BR')}` : ''}</span>}
                  </div>}
                  {card && !creating && <p className="contact-drawer-note">Status muda sozinho para Inativo após o prazo configurado em Configurações e volta a Ativo quando o contato inicia uma conversa.</p>}
                </div>
                <button type="button" className="contact-drawer-x" aria-label="Fechar cadastro" title={guard.busy || flowSaving ? 'Aguarde a gravação terminar' : 'Fechar'} disabled={guard.busy || flowSaving} onClick={closeDrawer}>×</button>
              </div>
              {card && !creating && <div className="contact-drawer-actions" role="group" aria-label="Ações do contato">
                <button type="button" disabled title="Indisponível nesta versão: iniciar conversa pelo cadastro ainda não está implementado.">Iniciar conversa</button>
                {(() => {
                  const nativeActions = nativeContactActionUrls(card);
                  return <>
                    {nativeActions.phone
                      ? <a className="secondary-action" href={nativeActions.phone} aria-label="Ligar para o contato" title="Abre o discador do dispositivo; nenhuma ligação é iniciada automaticamente.">Ligar</a>
                      : <button type="button" disabled title="Este cadastro não tem telefone válido.">Ligar</button>}
                    {nativeActions.email
                      ? <a className="secondary-action" href={nativeActions.email} aria-label="Enviar e-mail ao contato" title="Abre um rascunho no aplicativo de e-mail; a mensagem não é enviada automaticamente.">Enviar e-mail</a>
                      : <button type="button" disabled title="Este cadastro não tem e-mail individual ou coletivo válido.">Enviar e-mail</button>}
                  </>;
                })()}
                {canCreateFlow && <button type="button" className="secondary-action" disabled={flowLoading || flowSaving || guard.busy} onClick={(e) => void openCreateFlow({ kind: 'contact', id: card.id, fullName: card.fullName, source: 'drawer' }, e.currentTarget)} title="Criar oportunidade ou processo associado a este contato">Criar flow</button>}
                <p className="contact-drawer-unavail">Iniciar conversa continua indisponível sem integração de canal. Telefone e e-mail abrem somente os aplicativos nativos do dispositivo; não enviam nem iniciam ações automaticamente.{!canCreateFlow ? ' Criar flow requer acesso a Contatos e as permissões de visualização e criação de Flows.' : ''}</p>
              </div>}
            </header>
        <div className="contact-drawer-b">
          {notice && <p className="notice ok" role="status">{notice}</p>}
          {unlinkedCompany && <p className="notice ok" role="status">Empresa {unlinkedCompany.name} cadastrada. Para concluir o vínculo, selecione a empresa e salve o contato.</p>}
          {detailError && <p className="notice error" role="alert">{detailError}</p>}
          {creating && canCreate && optionData && <NewContact me={me} inlineCompany={inlineCompany} lists={optionData.items} defaults={optionData.defaults} canOpenDuplicate={canRead} onCreated={(c) => { acknowledgeLink(c); setCreating(false); setGuard({dirty:false,busy:false}); setCard(c); setNotice('Contato cadastrado.'); }} onOpenDuplicate={(id) => { if (confirmDiscard()) void open(id); }} onGuard={setGuard} />}
          {!creating && card && <CardView key={card.id} card={card} me={me} inlineCompany={inlineCompany} lists={optionData?.items ?? null} flowRefreshKey={flowRefreshKey} onOpenCompany={(id)=>{setCompanyToOpen(id);setCompanyFlowNotice(null);setShowCompanies(true)}} onOpenConversation={(id)=>{if(confirmDiscard())onOpenConversation(id)}} onGuard={setGuard} footerSlot={footerSlot} onClose={closeDrawer} onSaved={(c,kind) => { if (kind === 'contact') acknowledgeLink(c); setCard(c); setSearchRev((r) => r + 1); setNotice(kind==='tags'?'Tags do contato atualizadas.':kind==='first'?'Selo de primeiro contato removido.':kind==='consent'?'Consentimento atualizado.':'Cadastro salvo.'); }} />}
          {!creating && !card && opening && <p className="muted" role="status">Carregando cadastro…</p>}
        </div>
            <div className="contact-drawer-slot" ref={setFooterSlot} />
          </aside>
        </>
      )}
    </div>
    {flowTarget && createPortal(
      <div className="related-flow-backdrop" onMouseDown={e => { if (e.target === e.currentTarget && !flowSaving) closeFlow(); }}>
        <section className="related-flow-dialog" role="dialog" aria-modal="true" aria-labelledby="related-flow-title" onKeyDown={e => {
          if (e.key === 'Escape' && !flowSaving) { e.preventDefault(); e.stopPropagation(); closeFlow(); return; }
          if (e.key === 'Tab') {
            const focusable = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])')).filter(el => el.tabIndex >= 0);
            if (!focusable.length) return;
            const first = focusable[0]; const last = focusable[focusable.length - 1];
            if (e.shiftKey && (document.activeElement === first || !e.currentTarget.contains(document.activeElement))) { e.preventDefault(); last.focus(); }
            else if (!e.shiftKey && (document.activeElement === last || !e.currentTarget.contains(document.activeElement))) { e.preventDefault(); first.focus(); }
          }
        }}>
          <div className="related-flow-heading"><div><span className="muted small">{flowTarget.kind === 'company' ? 'EMPRESA' : 'CONTATO'}</span><h2 id="related-flow-title" ref={flowHeadingRef} tabIndex={-1}>Criar flow</h2><p className="muted">{flowTarget.kind === 'company' ? <>O flow será vinculado à empresa {flowTarget.name} e começará na primeira etapa aberta do modelo.</> : <>O flow será vinculado a {flowTarget.fullName} e começará na primeira etapa aberta do modelo.</>}</p></div><button type="button" className="ghost" aria-label="Fechar criação de flow" disabled={flowSaving} onClick={closeFlow}>×</button></div>
          {flowLoading ? <p className="muted" role="status">Carregando modelos…</p> : flowError && flowDefinitions.length === 0 ? <div><p className="notice error" role="alert">{flowError}</p><button type="button" className="ghost" onClick={() => void openCreateFlow(flowTarget)}>Tentar novamente</button></div> : flowDefinitions.length === 0 ? <p className="notice">Não há funis ou processos ativos com etapa inicial. Configure um modelo no módulo Flows.</p> : (
            <form className="related-flow-form" onSubmit={createRelatedFlow}>
              {flowError && <p className="notice error" role="alert">{flowError}</p>}
              <label>Tipo<select value={flowDefinitions.find(d => d.id === flowDefinitionId)?.kind ?? flowDefinitions[0].kind} onChange={e => { const next = flowDefinitions.find(d => d.kind === e.target.value); if (next) setFlowDefinitionId(next.id); }}><option value="opportunity" disabled={!flowDefinitions.some(d => d.kind === 'opportunity')}>Oportunidade</option><option value="process" disabled={!flowDefinitions.some(d => d.kind === 'process')}>Processo</option></select></label>
              <label>Funil ou processo<select required value={flowDefinitionId} onChange={e => setFlowDefinitionId(e.target.value)}>{flowDefinitions.filter(d => d.kind === (flowDefinitions.find(x => x.id === flowDefinitionId)?.kind ?? flowDefinitions[0].kind)).map(d => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
              <label>Título<input autoFocus minLength={3} maxLength={120} required value={flowTitle} onChange={e => setFlowTitle(e.target.value)} placeholder="Ex.: retorno comercial" /></label>
              <div className="related-flow-actions"><button type="button" className="ghost" disabled={flowSaving} onClick={closeFlow}>Cancelar</button><button type="submit" className="primary" disabled={flowSaving || flowTitle.trim().length < 3 || !flowDefinitionId}>{flowSaving ? 'Criando…' : 'Criar flow'}</button></div>
            </form>
          )}
        </section>
      </div>, document.body
    )}
    </>
  );
}

function NewContact({ me, inlineCompany, lists, defaults, canOpenDuplicate, onCreated, onOpenDuplicate, onGuard }: { me: Me; inlineCompany: InlineCompany; lists:ContactOptionLists; defaults:ContactOptionData['defaults']; canOpenDuplicate: boolean; onCreated: (c: Card) => void; onOpenDuplicate: (id: string) => void; onGuard?: (g: FormGuard) => void }) {
  const [f, setF] = useState({ fullName: '', phone: '', email: '', emailType: 'Individual', birthDate: '', accountManagerId: '', preferredQueueId:'', cpf: '', convenio: '', plano: '', sex: '', observations: '', origin: '', relationship: defaults.relationship, category: defaults.category, whatsapp:'', linkedin:'', facebook:'', instagram:'', telegram:'', tiktok:'' });
  const [professional,setProfessional]=useState({...emptyProfessional});
  const [touched,setTouched]=useState(false);
  const [saving,setSaving]=useState(false);
  const [companyBusy,setCompanyBusy]=useState(false);
  const dirty=touched||JSON.stringify(professional)!==JSON.stringify(emptyProfessional);
  useEffect(()=>{onGuard?.({dirty,busy:saving||companyBusy})},[dirty,saving,companyBusy]);
  const [err, setErr] = useState<string | null>(null);
  const [duplicate, setDuplicate] = useState<{ id: string; name: string } | null>(null);
  const [similar,setSimilar]=useState<SimilarContactItem[]|null>(null);
  const [managers,setManagers]=useState<Array<{id:string;name:string}>>([]);
  const [preferredQueues,setPreferredQueues]=useState<Array<{id:string;name:string}>>([]);
  const canSensitive = can(me, 'contact.sensitive.read');
  const canRead = can(me, 'contact.read');
  const canAssignManager = can(me, 'contact.manager.edit');
  useEffect(()=>{if(!canAssignManager)return;let live=true;api<{items:Array<{id:string;name:string}>}>('GET','/api/account-manager-options').then(x=>{if(live)setManagers(x.items)}).catch(e=>{if(live)setErr(e instanceof ApiError?e.message:'Gerentes indisponíveis.')});return()=>{live=false}},[canAssignManager]);
  useEffect(()=>{if(!can(me,'contact.write'))return;let live=true;api<{items:Array<{id:string;name:string}>}>('GET','/api/contact-preferred-queue-options').then(x=>{if(live)setPreferredQueues(x.items)}).catch(e=>{if(live)setErr(e instanceof ApiError?e.message:'Filas indisponíveis.')});return()=>{live=false}},[me]);
  const updateField = (key: keyof typeof f, value: string) => {
    setTouched(true);
    setF((current) => ({ ...current, [key]: value }));
    setErr(null);
    setDuplicate(null);
    setSimilar(null);
  };
  const save=async(confirmSimilar:boolean)=>{
    if (inlineCompany.mutation.current) return;
    inlineCompany.mutation.current = 'contact';
    setErr(null);
    setDuplicate(null);
    setSaving(true);
    try {
      const body: Record<string, unknown> = { fullName: f.fullName, phone: f.phone, email: f.email || undefined, emailType: f.emailType, origin: f.origin || null, relationship: f.relationship, category: f.category, preferredQueueId:f.preferredQueueId||null, ...(canAssignManager?{accountManagerId:f.accountManagerId||null}:{}) };
      for (const key of ['whatsapp','linkedin','facebook','instagram','telegram','tiktok'] as const) body[key] = f[key] || null;
      Object.assign(body,professional);
      if (canSensitive) {
        Object.assign(body, { birthDate: f.birthDate || null, cpf: f.cpf || undefined, observations: f.observations || undefined });
        if (me.org.orgType === 'saude') Object.assign(body, { convenio: f.convenio || undefined, plano: f.plano || undefined, sex: f.sex || undefined });
      }
      if(!confirmSimilar){
        const check=await api<{items:SimilarContactItem[]}>('POST','/api/contacts/similar',body);
        if(check.items.length){setSimilar(check.items);return;}
      }
      const c = await api<Card>('POST', '/api/contacts', body);
      onCreated(c);
    } catch (e2) {
      if (e2 instanceof ApiError && e2.code === 'duplicate_contact') {
        const id = e2.details?.contactId;
        const name = e2.details?.fullName;
        if (typeof id === 'string' && typeof name === 'string') setDuplicate({ id, name });
        setErr(e2.message);
      } else if(e2 instanceof ApiError&&e2.code==='similar_contact'&&Array.isArray(e2.details?.items)) {
        setSimilar(e2.details.items as SimilarContactItem[]);
      } else setErr(e2 instanceof ApiError ? e2.message : 'Não foi possível cadastrar.');
    } finally {
      inlineCompany.mutation.current = null;
      setSaving(false);
    }
  };
  const submit = (e:React.FormEvent) => {e.preventDefault();void save(false)};
  return (
    <form className="contact-form" onSubmit={submit}>
      <h3>Novo contato</h3>
      <label>Nome completo<input value={f.fullName} onChange={(e) => updateField('fullName', e.target.value)} minLength={3} required /></label>
      <label>Telefone<input value={f.phone} onChange={(e) => updateField('phone', e.target.value)} required /></label>
      <label>E-mail<input type="email" value={f.email} onChange={(e) => updateField('email', e.target.value)} /></label>
      <label>Tipo de e-mail<select value={f.emailType} onChange={e=>updateField('emailType',e.target.value)}><option>Individual</option><option>Coletivo</option></select></label>
      {canSensitive ? <label>Data de nascimento<input type="date" value={f.birthDate} onChange={e=>updateField('birthDate',e.target.value)} /></label> : <p className="muted">Data de nascimento: restrita ao perfil com permissão sensível.</p>}
      {canAssignManager&&<label>Gerente de contas<select value={f.accountManagerId} onChange={e=>updateField('accountManagerId',e.target.value)}><option value="">Não atribuído</option>{managers.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}</select></label>}
      <label>Fila preferencial<select value={f.preferredQueueId} onChange={e=>updateField('preferredQueueId',e.target.value)}><option value="">Usar fila padrão do canal</option>{preferredQueues.map(q=><option key={q.id} value={q.id}>{q.name}</option>)}</select></label>
      <label>Origem<select value={f.origin} onChange={e=>updateField('origin',e.target.value)}><option value="">Não informada</option>{lists.origin.filter(x=>x.active).map(x=><option key={x.id} value={x.name}>{x.name}</option>)}</select></label>
      <label>Relacionamento<select value={f.relationship} onChange={e=>updateField('relationship',e.target.value)}>{lists.relationship.filter(x=>x.active).map(x=><option key={x.id} value={x.name}>{x.name}</option>)}</select></label>
      <label>Categoria<select value={f.category} onChange={e=>updateField('category',e.target.value)}>{lists.category.filter(x=>x.active).map(x=><option key={x.id} value={x.name}>{x.name}</option>)}</select></label>
      <fieldset className="contact-professional"><legend>Links sociais (informados manualmente)</legend><p className="muted small">Informar um link não confirma que o contato está ativo nesse canal. Confirme antes de usar para contato.</p>
        <label>WhatsApp<input type="url" maxLength={254} value={f.whatsapp} onChange={e=>updateField('whatsapp',e.target.value)} placeholder="https://wa.me/..." /></label>
        <label>LinkedIn<input type="url" maxLength={254} value={f.linkedin} onChange={e=>updateField('linkedin',e.target.value)} placeholder="https://www.linkedin.com/in/..." /></label>
        <label>Facebook<input type="url" maxLength={254} value={f.facebook} onChange={e=>updateField('facebook',e.target.value)} placeholder="https://www.facebook.com/..." /></label>
        <label>Instagram<input type="url" maxLength={254} value={f.instagram} onChange={e=>updateField('instagram',e.target.value)} placeholder="https://www.instagram.com/..." /></label>
        <label>Telegram<input type="url" maxLength={254} value={f.telegram} onChange={e=>updateField('telegram',e.target.value)} placeholder="https://t.me/..." /></label>
        <label>TikTok<input type="url" maxLength={254} value={f.tiktok} onChange={e=>updateField('tiktok',e.target.value)} placeholder="https://www.tiktok.com/@..." /></label>
      </fieldset>
      <ProfessionalFields value={professional} canRead={canRead} inlineCompany={inlineCompany} savingContact={saving} onChange={setProfessional} onBusy={setCompanyBusy} />
      {canSensitive ? (
        <>
          <label>CPF (11 dígitos)<input value={f.cpf} onChange={(e) => updateField('cpf', e.target.value)} /></label>
          {me.org.orgType === 'saude' && <fieldset className="contact-professional"><legend>Saúde</legend>
            <label>Convênio<input value={f.convenio} onChange={(e) => updateField('convenio', e.target.value)} maxLength={80} /></label>
            <label>Plano<input value={f.plano} onChange={(e) => updateField('plano', e.target.value)} maxLength={80} /></label>
            <label>Sexo<input value={f.sex} onChange={(e) => updateField('sex', e.target.value)} maxLength={80} /></label>
          </fieldset>}
          <label>Observações<textarea value={f.observations} onChange={(e) => updateField('observations', e.target.value)} maxLength={2000} /></label>
        </>
      ) : <p className="muted small">CPF, convênio e plano exigem permissão sensível.</p>}
      {err && <p className="error" role="alert">{err}</p>}
      {duplicate && canOpenDuplicate && <button type="button" className="secondary-action" onClick={() => onOpenDuplicate(duplicate.id)}>Abrir cadastro existente · {duplicate.name}</button>}
      {similar&&<section className="notice error" role="alert"><strong>Encontramos contatos parecidos. Revise antes de criar outro cadastro.</strong><ul>{similar.map((item,i)=><li key={item.contactId??i}>{item.fullName?<><strong>{item.fullName}</strong>{item.phoneMasked&&` · ${item.phoneMasked}`}</>: 'Cadastro semelhante protegido'} — {item.reasons.join(', ')}{item.contactId&&canOpenDuplicate&&<button type="button" className="ghost" onClick={()=>onOpenDuplicate(item.contactId!)}>Abrir cadastro</button>}</li>)}</ul><button type="button" className="secondary-action" disabled={saving || companyBusy} onClick={()=>void save(true)}>Cadastrar mesmo assim</button></section>}
      {!similar&&<button className="primary" disabled={saving || companyBusy}>Cadastrar</button>}
    </form>
  );
}

async function findCompanies(term: string) {
  const items: CompanyChoice[] = [];
  const params = new URLSearchParams({ limit: '100' });
  if (term) params.set('q', term);
  for (;;) {
    const page = await api<{ items: CompanyChoice[]; nextCursor?: string | null }>('GET', `/api/companies?${params}`);
    items.push(...page.items);
    // Com busca, percorre todos os resultados do servidor antes de concluir que o nome está livre.
    if (!term || !page.nextCursor) return items;
    params.set('cursor', page.nextCursor);
  }
}

function matchesCompanyName(company: CompanyChoice, term: string) {
  const key = term.trim().toLocaleLowerCase();
  return [company.name, company.legalName].some(name => name?.trim().toLocaleLowerCase() === key);
}

function ProfessionalFields({ value, initialCompanyName, focusCompany, canRead, inlineCompany, savingContact, onChange, onBusy }: {
  value: typeof emptyProfessional;
  initialCompanyName?: string | null;
  focusCompany?: boolean;
  canRead: boolean;
  inlineCompany: InlineCompany;
  savingContact: boolean;
  onChange: React.Dispatch<React.SetStateAction<typeof emptyProfessional>>;
  onBusy: (busy: boolean) => void;
}) {
  const [companyName, setCompanyName] = useState('');
  const term = companyName.trim();
  const [selection, setSelection] = useState<CompanyChoice | null>(() => value.companyId && initialCompanyName
    ? { id: value.companyId, name: initialCompanyName, status: '' } : null);
  const [lookup, setLookup] = useState<{ term: string; status: 'loading' | 'ready' | 'error'; items: CompanyChoice[] }>({ term: '', status: 'loading', items: [] });
  const [attempt, setAttempt] = useState(0);
  const [companyDraft, setCompanyDraft] = useState<{ legalName: string; cnpj: string } | null>(null);
  const [companyError, setCompanyError] = useState('');
  const [companyStatus, setCompanyStatus] = useState('');
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    if (!canRead) return;
    let live = true;
    setLookup({ term, status: 'loading', items: [] });
    const timer = window.setTimeout(() => {
      void findCompanies(term).then(items => {
        if (live) setLookup({ term, status: 'ready', items });
      }).catch(() => {
        if (live) setLookup({ term, status: 'error', items: [] });
      });
    }, term ? 180 : 0);
    return () => { live = false; window.clearTimeout(timer); };
  }, [canRead, term, attempt]);

  const lookupStatus = lookup.term === term ? lookup.status : 'loading';
  const results = lookupStatus === 'ready' ? lookup.items : [];
  const choices = selection && !results.some(company => company.id === selection.id) ? [selection, ...results] : results;
  const known = choices.some(company => matchesCompanyName(company, term));
  const set = (key: keyof typeof emptyProfessional, next: string) => onChange(current => ({ ...current, [key]: next }));
  const select = (id: string) => {
    setSelection(choices.find(company => company.id === id) ?? null);
    set('companyId', id);
  };

  const create = async () => {
    if (inlineCompany.mutation.current || !companyDraft || lookupStatus !== 'ready' || known) return;
    const legalName = companyDraft.legalName.trim();
    if (legalName.length < 3 || !companyDraft.cnpj.trim() || term.length < 3) {
      setCompanyError('Informe nome e razão social com pelo menos 3 caracteres e preencha o CNPJ.');
      return;
    }
    inlineCompany.mutation.current = 'company';
    setCreating(true);
    onBusy(true);
    setCompanyError('');
    setCompanyStatus('');
    try {
      // Revalida imediatamente antes do POST, inclusive em retry após uma resposta perdida.
      const matches = await findCompanies(term);
      if (matches.some(company => matchesCompanyName(company, term))) {
        setLookup({ term, status: 'ready', items: matches });
        setCompanyDraft(null);
        setCompanyStatus('A empresa já está cadastrada. Selecione-a em Vínculo existente e salve o contato.');
        return;
      }
      const company = await api<CompanyChoice>('POST', '/api/companies', { name: term, legalName, cnpj: companyDraft.cnpj });
      setSelection(company);
      set('companyId', company.id);
      inlineCompany.onCreated(company);
      setCompanyDraft(null);
      setLookup({ term, status: 'ready', items: [...matches, company] });
    } catch (e) {
      setCompanyError(e instanceof ApiError ? e.message : 'Não foi possível confirmar o cadastro. Tente novamente para verificar se a empresa foi cadastrada.');
    } finally {
      inlineCompany.mutation.current = null;
      setCreating(false);
      onBusy(false);
    }
  };

  return (
    <fieldset className="contact-professional" disabled={creating || savingContact}>
      <legend>Dados profissionais</legend>
      <label>Atividade<select value={value.activity} onChange={e => set('activity', e.target.value)}>
        <option value="">Não informada</option>
        {['Empregado','Autônomo','Empreendedor','MEI','Estagiário','Estudante','Aposentado','Desempregado'].map(activity => <option key={activity}>{activity}</option>)}
      </select></label>
      {canRead && <>
        <label>Empresa<input autoFocus={focusCompany} value={companyName} maxLength={120} placeholder="Buscar ou informar empresa" onChange={e => {
          setCompanyName(e.target.value);
          setCompanyDraft(null);
          setCompanyError('');
          setCompanyStatus('');
        }} /></label>
        {lookupStatus === 'loading' && <p className="muted small" role="status">Carregando empresas…</p>}
        {lookupStatus === 'error' && <p className="notice error" role="alert">Não foi possível carregar as empresas. Vínculo existente e criação inline ficam indisponíveis até nova tentativa. <button type="button" className="ghost" onClick={() => setAttempt(value => value + 1)}>Tentar novamente</button></p>}
        <label>Vínculo existente<select disabled={lookupStatus !== 'ready'} value={value.companyId} onChange={e => select(e.target.value)}>
          <option value="">Sem vínculo</option>
          {choices.map(company => <option key={company.id} value={company.id}>{company.name}{company.status === 'Inativa' ? ' · inativa' : ''}</option>)}
        </select></label>
        {companyStatus && <p role="status">{companyStatus}</p>}
        {lookupStatus === 'ready' && term.length >= 3 && !known && !companyDraft && <button type="button" className="secondary-action" onClick={() => setCompanyDraft({ legalName: term, cnpj: '' })}>Cadastrar empresa “{term}”</button>}
        {companyDraft && <div className="contact-company-create">
          <strong>Nova empresa</strong>
          <label>Nome<input value={term} readOnly /></label>
          <label>Razão social<input required minLength={3} maxLength={180} value={companyDraft.legalName} onChange={e => setCompanyDraft({ ...companyDraft, legalName: e.target.value })} /></label>
          <label>CNPJ<input required inputMode="numeric" maxLength={18} value={companyDraft.cnpj} onChange={e => setCompanyDraft({ ...companyDraft, cnpj: e.target.value })} /></label>
          {companyError && <p className="error" role="alert">{companyError}</p>}
          <div className="row">
            <button type="button" className="ghost" onClick={() => { setCompanyDraft(null); setCompanyError(''); }}>Cancelar cadastro da empresa</button>
            <button type="button" className="primary" disabled={creating} onClick={() => void create()}>{creating ? 'Cadastrando…' : 'Cadastrar e vincular'}</button>
          </div>
        </div>}
      </>}
      <label>Cargo<input maxLength={120} value={value.jobTitle} onChange={e => set('jobTitle', e.target.value)} /></label>
      <label>Celular corporativo<input inputMode="tel" value={value.workMobile} onChange={e => set('workMobile', e.target.value)} /></label>
      <label>Telefone corporativo<input inputMode="tel" value={value.workPhone} onChange={e => set('workPhone', e.target.value)} /></label>
      <label>E-mail corporativo<input type="email" value={value.workEmail} onChange={e => set('workEmail', e.target.value)} /></label>
    </fieldset>
  );
}

// Valores do formulário de edição derivados do cadastro salvo. CPF nunca vem do cadastro: começa vazio e só é enviado se digitado.
const cardForm = (card: Card) => ({ fullName: card.fullName, phone: card.phone, email: card.email ?? '', emailType: card.emailType, birthDate: card.birthDate ?? '', preferredQueueId:card.preferredQueue?.id??'', convenio: card.convenio ?? '', plano: card.plano ?? '', sex: card.health?.sex ?? '', observations: card.observations ?? '', cpf: '', status: card.status, statusReason: '', origin: card.origin ?? '', relationship: card.relationship, category: card.category,
  whatsapp:card.socialProfiles?.whatsapp??'',linkedin:card.socialProfiles?.linkedin??'',facebook:card.socialProfiles?.facebook??'',instagram:card.socialProfiles?.instagram??'',telegram:card.socialProfiles?.telegram??'',tiktok:card.socialProfiles?.tiktok??'' });
const cardProfessional = (card: Card) => ({ activity: card.professional?.activity ?? '', companyId: card.professional?.companyId ?? '', jobTitle: card.professional?.jobTitle ?? '', workMobile: card.professional?.workMobile ?? '', workPhone: card.professional?.workPhone ?? '', workEmail: card.professional?.workEmail ?? '' });

function CardView({ card, me, inlineCompany, lists, flowRefreshKey, onSaved, onOpenCompany, onOpenConversation, onGuard, footerSlot, onClose }: { card: Card; me: Me; inlineCompany: InlineCompany; lists:ContactOptionLists|null; flowRefreshKey: number; onSaved: (c: Card, kind?: 'contact'|'tags'|'first'|'consent'|'manager') => void; onOpenCompany:(id:string)=>void; onOpenConversation:(id:string)=>void; onGuard?: (g: FormGuard) => void; footerSlot?: HTMLElement|null; onClose: () => void }) {
  const [editing, setEditing] = useState(false);
  const [focusCompany, setFocusCompany] = useState(false);
  const [f, setF] = useState(() => cardForm(card));
  const [professional,setProfessional]=useState(() => cardProfessional(card));
  const [err, setErr] = useState<string | null>(null);
  const [sealError, setSealError] = useState('');
  const [availableTags, setAvailableTags] = useState<ContactTag[] | null>(null);
  const [selectedTagIds, setSelectedTagIds] = useState(() => card.contactTags.filter(t => t.active).map(t => t.id));
  const [tagsOpen, setTagsOpen] = useState(false);
  const [tagsBusy, setTagsBusy] = useState(false);
  const [tagsError, setTagsError] = useState('');
  const [tagsCatalogAttempt, setTagsCatalogAttempt] = useState(0);
  const [tagCatalogError, setTagCatalogError] = useState('');
  const [consentBusy, setConsentBusy] = useState(false);
  const [consentError, setConsentError] = useState('');
  const [consentChannel, setConsentChannel] = useState<'whatsapp'|'chatbot'|'manual'>('manual');
  const [saving,setSaving]=useState(false);
  const [preferredQueues,setPreferredQueues]=useState<Array<{id:string;name:string}>>([]);
  const [managerOptions,setManagerOptions]=useState<Array<{id:string;name:string}>>([]);
  const [managerChoice,setManagerChoice]=useState(card.accountManager?.id??'');
  const [managerBusy,setManagerBusy]=useState(false);
  const [sealBusy,setSealBusy]=useState(false);
  const [companyBusy,setCompanyBusy]=useState(false);
  const dirty=editing&&(JSON.stringify(f)!==JSON.stringify(cardForm(card))||JSON.stringify(professional)!==JSON.stringify(cardProfessional(card)));
  const busy=saving||sealBusy||companyBusy||tagsBusy||consentBusy||managerBusy;
  useEffect(()=>{onGuard?.({dirty,busy})},[dirty,busy]);
  const [historyVersion, setHistoryVersion] = useState(0);
  const canWrite = can(me, 'contact.write');
  const canEditManager = can(me, 'contact.manager.edit');
  const canSensitive = can(me, 'contact.sensitive.read');
  useEffect(()=>{if(!canEditManager)return;let live=true;api<{items:Array<{id:string;name:string}>}>('GET','/api/account-manager-options').then(x=>{if(live)setManagerOptions(x.items)}).catch(e=>{if(live)setErr(e instanceof ApiError?e.message:'Gerentes indisponíveis.')});return()=>{live=false}},[canEditManager,card.id]);
  const saveManager=async()=>{setManagerBusy(true);setErr(null);try{const result=await api<{id:string;accountManagerId:string|null}>('PATCH',`/api/contacts/${card.id}/account-manager`,{accountManagerId:managerChoice||null});const accountManager=managerOptions.find(x=>x.id===result.accountManagerId)??null;onSaved({...card,accountManager},'manager')}catch(e){setErr(e instanceof ApiError?e.message:'Não foi possível alterar o gerente.')}finally{setManagerBusy(false)}};
  useEffect(()=>{if(!canWrite)return;let live=true;api<{items:Array<{id:string;name:string}>}>('GET','/api/contact-preferred-queue-options').then(x=>{if(live)setPreferredQueues(x.items)}).catch(e=>{if(live)setErr(e instanceof ApiError?e.message:'Filas indisponíveis.')});return()=>{live=false}},[canWrite,card.id]);
  const statusHist = useHistory<StatusHistoryItem>(`/api/contacts/${card.id}/status-history`, card.status, 'Histórico de status indisponível.');
  const firstContactHist = useHistory<FirstContactHistoryItem>(`/api/contacts/${card.id}/first-contact-history`, String(card.firstContact), 'Histórico de primeiro contato indisponível.');
  const consentHist = useHistory<{eventType:'granted'|'revoked';channel:string|null;occurredAt:string;actorName:string}>(`/api/contacts/${card.id}/marketing-consent/history`, JSON.stringify(card.marketingConsent), 'Histórico de consentimento indisponível.');
  useEffect(() => {
    if (!canSensitive) return;
    let live = true;
    setTagCatalogError('');
    setAvailableTags(null);
    api<{items:ContactTag[]}>('GET','/api/contact-tags')
      .then(d => { if (live) setAvailableTags(d.items); })
      .catch(e => { if (live) setTagCatalogError(e instanceof ApiError ? e.message : 'Não foi possível carregar as tags de contato.'); });
    return () => { live = false; };
  }, [canSensitive, tagsCatalogAttempt]);

  const changeConsent = async (granted:boolean) => {
    setConsentBusy(true); setConsentError('');
    try {
      const result = await api<Card['marketingConsent']>('PUT',`/api/contacts/${card.id}/marketing-consent`,{granted,...(granted?{channel:consentChannel}:{})});
      onSaved({...card,marketingConsent:result},'consent');
    } catch(e) { setConsentError(e instanceof ApiError?e.message:'Não foi possível atualizar o consentimento.'); }
    finally { setConsentBusy(false); }
  };

  const removeFirstContact = async () => {
    setSealError(''); setSealBusy(true);
    try {
      const result = await api<{firstContact:boolean;firstContactAt:string|null}>('POST',`/api/contacts/${card.id}/first-contact/remove`);
      onSaved({...card,firstContact:result.firstContact,firstContactAt:result.firstContactAt},'first');
    } catch(e) { setSealError(e instanceof ApiError?e.message:'Não foi possível remover o selo.'); }
    finally { setSealBusy(false); }
  };

  // Reabrir a edição sempre parte do cadastro salvo; cancelar descarta rascunho e CPF digitado.
  const startEdit = (focus = false) => { setFocusCompany(focus); setF(cardForm(card)); setProfessional(cardProfessional(card)); setErr(null); setEditing(true); };
  const cancelEdit = () => { if (inlineCompany.mutation.current) return; setF(cardForm(card)); setProfessional(cardProfessional(card)); setErr(null); setEditing(false); };

  const saveTags = async () => {
    setTagsBusy(true); setTagsError('');
    try {
      const result=await api<{items:ContactTag[]}>('PUT',`/api/contacts/${card.id}/tags`,{tagIds:selectedTagIds});
      onSaved({...card,contactTags:result.items},'tags'); setTagsOpen(false);
    } catch(e) { setTagsError(e instanceof ApiError?e.message:'Não foi possível salvar as tags.'); }
    finally { setTagsBusy(false); }
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (inlineCompany.mutation.current) return;
    inlineCompany.mutation.current = 'contact';
    setErr(null);
    setSaving(true);
    try {
      const body: Record<string, unknown> = { fullName: f.fullName, phone: f.phone, email: f.email || null, emailType: f.emailType, status: f.status, origin: f.origin || null, relationship: f.relationship, category: f.category };
      if (f.preferredQueueId !== (card.preferredQueue?.id ?? '')) body.preferredQueueId = f.preferredQueueId || null;
      for (const key of ['whatsapp','linkedin','facebook','instagram','telegram','tiktok'] as const) body[key] = f[key] || null;
      Object.assign(body,professional);
      if (f.status !== card.status) body.statusReason = f.statusReason;
      if (canSensitive) {
        body.birthDate = f.birthDate || null;
        if (me.org.orgType === 'saude') {
          body.convenio = f.convenio || null;
          body.plano = f.plano || null;
          body.sex = f.sex || null;
        }
        body.observations = f.observations || null;
        if (f.cpf) body.cpf = f.cpf;
      }
      onSaved(await api<Card>('PATCH', `/api/contacts/${card.id}`, body),'contact');
      setHistoryVersion(v => v + 1);
      // CPF digitado não permanece no estado após gravar: não é reenviado em alterações posteriores.
      setF(v => ({ ...v, cpf: '', statusReason: '' }));
      setEditing(false);
    } catch (e2) {
      setErr(e2 instanceof ApiError ? e2.message : 'Não foi possível salvar.');
    } finally {
      inlineCompany.mutation.current = null;
      setSaving(false);
    }
  };

  if (!editing || !lists) {
    const goToSection=(e:React.MouseEvent<HTMLButtonElement>,id:string)=>{e.currentTarget.closest('.contact-drawer-b')?.querySelector<HTMLElement>('#'+id)?.scrollIntoView({block:'start'})};
    const navItems:Array<[string,string]>=[['s-ger','Informações gerais'],['s-qual','Qualificação'],['s-sau','Saúde'],['s-pro','Profissional'],['s-red','Redes sociais'],['s-flw','Flows'],['s-ativ','Conversas e atividades'],['s-doc','Documentos']];
    const unavailable=(text:string)=><p className="muted contact-unavailable">{text}</p>;
    return (
      <div className="card-view">
        <nav className="contact-secnav" aria-label="Seções do cadastro">
          {navItems.map(([id,label])=><button key={id} type="button" onClick={(e)=>goToSection(e,id)}>{label}</button>)}
        </nav>
        <section id="s-ger" className="dsec" aria-labelledby="s-ger-t">
          <h3 id="s-ger-t" className="h-sec">Informações gerais</h3>
          <dl className="kv">
            <div className="kv-f"><dt>Celular</dt><dd>{card.phone}</dd></div>
            <div className="kv-f"><dt>E-mail</dt><dd>{card.email ?? '—'}</dd></div>
            <div className="kv-f"><dt>Tipo do e-mail</dt><dd>{card.emailType}</dd></div>
            {card.sensitiveHidden ? (
              <div className="kv-f"><dt>Dados sensíveis</dt><dd className="muted">Restritos ao perfil com permissão sensível</dd></div>
            ) : (
              <div className="kv-f"><dt>CPF</dt><dd>{card.cpf ?? '—'}</dd></div>
            )}
            <div className="kv-f"><dt>Data de nascimento</dt><dd>{card.sensitiveHidden ? <span className="muted">Restrita ao perfil com permissão sensível</span> : card.birthDate ? new Date(`${card.birthDate}T00:00:00`).toLocaleDateString('pt-BR') : '—'}</dd></div>
            <div className="kv-f"><dt>Gerente de contas</dt><dd>{canEditManager?<><select aria-label="Gerente de contas" value={managerChoice} onChange={e=>setManagerChoice(e.target.value)}><option value="">Não atribuído</option>{managerOptions.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}</select>{managerChoice!==(card.accountManager?.id??'')&&<button type="button" className="ghost" disabled={managerBusy} onClick={()=>void saveManager()}>{managerBusy?'Salvando…':'Salvar gerente'}</button>}</>:card.accountManager?.name ?? '—'}</dd></div>
            <div className="kv-f"><dt>Fila preferencial</dt><dd>{card.preferredQueue?.name ?? 'Fila padrão do canal'}</dd></div>
            <div className="kv-f kv-wide"><dt>Observações</dt><dd className="contact-observations">{card.sensitiveHidden ? <span className="muted">Restritas ao perfil com permissão sensível</span> : card.observations ?? '—'}</dd></div>
          </dl>
        </section>
        <section id="s-qual" className="dsec" aria-labelledby="s-qual-t">
          <h3 id="s-qual-t" className="h-sec">Qualificação</h3>
          <dl className="kv">
            <div className="kv-f"><dt>Status</dt><dd>{card.status}</dd></div><div className="kv-f"><dt>Origem</dt><dd>{card.origin ?? '—'}</dd></div>
            <div className="kv-f"><dt>Relacionamento</dt><dd>{card.relationship}</dd></div><div className="kv-f"><dt>Categoria</dt><dd>{card.category}</dd></div>
          </dl>
        {card.firstContact&&<div className="first-contact-card"><span className="first-contact-badge" title="A data original permanece no histórico">★ Primeiro contato{card.firstContactAt?` · ${new Date(card.firstContactAt).toLocaleString('pt-BR')}`:''}</span>{canWrite&&<button type="button" className="ghost" onClick={()=>void removeFirstContact()} aria-label="Remover selo de primeiro contato">Remover selo</button>}{sealError&&<p className="error" role="alert">{sealError}</p>}</div>}
        <section className="contact-tags" aria-label="Tags do contato">
          <h4>Tags do contato</h4>
          <div className="contact-tag-row">
            {canWrite&&canSensitive&&<button type="button" className="ghost" onClick={()=>setTagsOpen(v=>!v)}>{tagsOpen?'Fechar':'Incluir Tag do Contato'}</button>}
            {card.contactTagsHidden ? <span className="muted small">Tags de contato restritas ao perfil com permissão sensível.</span> : card.contactTags.length ? <div className="contact-tag-list">{card.contactTags.map(t=><span className={`contact-tag${t.active?'':' inactive'}`} key={t.id} style={{'--tag-color':t.color} as CSSProperties}>{t.name}{!t.active&&' · inativa'}</span>)}</div> : <span className="muted small">Nenhuma tag associada.</span>}
          </div>
          {tagsOpen&&<div className="contact-tag-picker">{tagCatalogError&&<p className="notice error" role="alert">{tagCatalogError} <button type="button" className="ghost" onClick={()=>setTagsCatalogAttempt(a=>a+1)}>Tentar novamente</button></p>}<fieldset disabled={tagsBusy||!availableTags}><legend>Tags ativas</legend>{!availableTags&&!tagCatalogError?<p className="muted small" role="status">Carregando tags…</p>:availableTags?.length?availableTags?.map(t=><label className="checkline" key={t.id}><input type="checkbox" checked={selectedTagIds.includes(t.id)} onChange={e=>setSelectedTagIds(ids=>e.target.checked?[...ids,t.id]:ids.filter(id=>id!==t.id))}/><span className="contact-tag-swatch" style={{'--tag-color':t.color} as CSSProperties}/>{t.name}</label>):availableTags&&<p className="muted small">Não há tags ativas de contato.</p>}</fieldset><div className="row"><button type="button" className="primary" disabled={tagsBusy||!availableTags} onClick={()=>void saveTags()}>{tagsBusy?'Salvando…':'Salvar tags'}</button><button type="button" className="ghost" onClick={()=>{setSelectedTagIds(card.contactTags.filter(t=>t.active).map(t=>t.id));setTagsOpen(false)}}>Cancelar</button></div></div>}
          {tagsError&&<p className="error" role="alert">{tagsError}</p>}
        </section>
        <section className="contact-tags consent-section" aria-label="Consentimento promocional">
          <h4>Mensagens promocionais</h4>
          <span className={`consent-badge ${card.marketingConsent.status==='granted'?'granted':''}`}>
            {card.marketingConsent.status==='granted'?'Consentimento registrado':card.marketingConsent.status==='revoked'?'Consentimento revogado':'Sem consentimento'}
          </span>
          {card.marketingConsent.recordedAt&&<p className="muted small">{card.marketingConsent.status==='granted'?`Canal: ${consentChannelLabel(card.marketingConsent.channel)} · `:''}{new Date(card.marketingConsent.recordedAt).toLocaleString('pt-BR')}</p>}
          {canWrite&&(card.marketingConsent.status!=='granted'?<div className="row consent-actions">
            <label>Canal em que o consentimento foi obtido<select value={consentChannel} onChange={e=>setConsentChannel(e.target.value as typeof consentChannel)}><option value="manual">Registro manual</option><option value="whatsapp">WhatsApp</option><option value="chatbot">Chatbot</option></select></label>
            <button type="button" className="primary" disabled={consentBusy} onClick={()=>void changeConsent(true)}>Registrar consentimento</button>
          </div>:<button type="button" className="secondary-action" disabled={consentBusy} onClick={()=>void changeConsent(false)}>Revogar consentimento</button>)}
          <p className="muted small">Registre somente após confirmar o consentimento do contato. O registro local não representa coleta automática nem habilita campanhas.</p>
          {consentError&&<p className="error" role="alert">{consentError}</p>}
          <h4>Histórico</h4><HistoryBody h={consentHist} empty="Nenhum evento registrado." render={(items)=><ul className="items">{items.map((h,i)=><li className="item" key={`${h.occurredAt}-${i}`}><span><strong>{h.eventType==='granted'?'Consentimento registrado':'Consentimento revogado'}</strong><span className="muted small">{h.channel?`Canal: ${consentChannelLabel(h.channel)} · `:''}{h.actorName} · {new Date(h.occurredAt).toLocaleString('pt-BR')}</span></span></li>)}</ul>} />
        </section>
        <section className="contact-tags" aria-label="Histórico de status"><h4>Histórico de status</h4>
          <HistoryBody h={statusHist} empty="Nenhuma mudança registrada." render={(items)=><ul className="items">{items.map((h,i)=><li className="item" key={`${h.createdAt}-${i}`}><span><strong>{h.previousStatus ?? 'Cadastro'} → {h.newStatus}</strong><span className="muted small">{h.reason} · {h.actorName} · {new Date(h.createdAt).toLocaleString('pt-BR')}</span></span></li>)}</ul>} />
        </section>
        <section className="contact-tags" aria-label="Histórico de primeiro contato"><h4>Histórico de primeiro contato</h4>
          <HistoryBody h={firstContactHist} empty="Nenhum primeiro contato registrado." render={(items)=><ul className="items">{items.map((h,i)=><li className="item" key={`${h.occurredAt}-${i}`}><span><strong>{h.kind==='registered'?'Primeiro contato registrado':h.kind==='second_interaction_removed'?'Selo removido na segunda conversa':'Selo removido manualmente'}</strong><span className="muted small">{h.actorName?`${h.actorName} · `:''}{new Date(h.occurredAt).toLocaleString('pt-BR')}</span></span></li>)}</ul>} />
        </section>
        </section>
        <section id="s-sau" className="dsec" aria-labelledby="s-sau-t">
          <h3 id="s-sau-t" className="h-sec">Saúde</h3>
          {me.org.orgType === 'saude'
            ? (card.sensitiveHidden ? <p className="muted">Dados de Saúde restritos ao perfil com permissão sensível.</p> : <dl className="kv"><div className="kv-f"><dt>Convênio</dt><dd>{card.convenio ?? '—'}</dd></div><div className="kv-f"><dt>Plano</dt><dd>{card.plano ?? '—'}</dd></div><div className="kv-f"><dt>Sexo</dt><dd>{card.health?.sex ?? '—'}</dd></div><div className="kv-f"><dt>Idade calculada</dt><dd>{card.health?.age == null ? '—' : `${card.health.age} anos`}</dd></div></dl>)
            : unavailable('Seção disponível apenas para organizações de Saúde.')}
        </section>
        <section id="s-pro" className="dsec" aria-labelledby="s-pro-t">
          <h3 id="s-pro-t" className="h-sec">Profissional</h3>
          <ProfessionalTags contactId={card.id} me={me} />
          <dl className="kv">
            <div className="kv-f"><dt>Atividade profissional</dt><dd>{card.professional?.activity??'—'}</dd></div><div className="kv-f"><dt>Empresa</dt><dd>{card.professional?.companyName??'—'}{card.professional?.companyId&&<button type="button" className="ghost inline-action" onClick={()=>onOpenCompany(card.professional.companyId!)}>Ver card</button>}{!card.professional?.companyId && canWrite && lists && <button type="button" className="ghost inline-action" onClick={() => startEdit(true)}>Informar ou cadastrar empresa</button>}</dd></div><div className="kv-f"><dt>Cargo</dt><dd>{card.professional?.jobTitle??'—'}</dd></div><div className="kv-f"><dt>Celular corporativo</dt><dd>{card.professional?.workMobile??'—'}</dd></div><div className="kv-f"><dt>Telefone corporativo</dt><dd>{card.professional?.workPhone??'—'}</dd></div><div className="kv-f"><dt>E-mail corporativo</dt><dd>{card.professional?.workEmail??'—'}</dd></div>
          </dl>
        </section>
        <section id="s-red" className="dsec" aria-labelledby="s-red-t">
          <h3 id="s-red-t" className="h-sec">Redes sociais</h3>
          <p className="muted small">Links informados manualmente. Eles não confirmam que a conta ou o canal está ativo; o preenchimento automático e a validação de canal ainda não estão disponíveis.</p>
          <dl className="kv">
            {([['whatsapp','WhatsApp'],['linkedin','LinkedIn'],['facebook','Facebook'],['instagram','Instagram'],['telegram','Telegram'],['tiktok','TikTok']] as const).map(([key,label])=><div className="kv-f" key={key}><dt>{label}</dt><dd>{card.socialProfiles?.[key] ? <a href={card.socialProfiles[key]!} target="_blank" rel="noopener noreferrer">Abrir perfil</a> : '—'}</dd></div>)}
          </dl>
        </section>
        <section id="s-flw" className="dsec" aria-labelledby="s-flw-t">
          <h3 id="s-flw-t" className="h-sec">Flows</h3>
          <ContactFlows contactId={card.id} me={me} refreshKey={flowRefreshKey} />
        </section>
        <section id="s-ativ" className="dsec" aria-labelledby="s-ativ-t">
          <h3 id="s-ativ-t" className="h-sec">Conversas e atividades</h3>
        <ContactTimeline contactId={card.id} me={me} onOpenConversation={onOpenConversation} />
        <ContactActivities contactId={card.id} contactName={card.fullName} me={me} />
        <ContactChangeHistory contactId={card.id} me={me} refreshKey={historyVersion} />
        </section>
        <section id="s-doc" className="dsec" aria-labelledby="s-doc-t">
          <h3 id="s-doc-t" className="h-sec">Documentos</h3>
          <CrmDocuments ownerType="contact" ownerId={card.id} me={me} />
        </section>
        {footerSlot && createPortal(<footer className="contact-drawer-f">
          <button type="button" className="danger" disabled title="Exclusão de contato ainda não está disponível nesta versão.">Excluir contato</button>
          <button type="button" className="ghost" onClick={onClose}>Cancelar</button>
          <button type="button" className="secondary-action" disabled={!canWrite || !lists} title={!canWrite ? 'Sem permissão para editar o contato.' : lists ? undefined : 'Indisponível até as listas de opções carregarem'} onClick={() => startEdit()}>Editar contato</button>
          <button type="button" className="primary" disabled>Salvar alterações</button>
        </footer>, footerSlot)}
      </div>
    );
  }
  return (
    <form id="contact-edit-form" className="contact-form" onSubmit={save}>
      <h3>Editar contato</h3>
      <label>Nome completo<input value={f.fullName} onChange={(e) => setF({ ...f, fullName: e.target.value })} minLength={3} required /></label>
      <label>Telefone<input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} required /></label>
      <label>E-mail<input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></label>
      <label>Tipo de e-mail<select value={f.emailType} onChange={e=>setF({...f,emailType:e.target.value as Card['emailType']})}><option>Individual</option><option>Coletivo</option></select></label>
      {canSensitive ? <label>Data de nascimento<input type="date" value={f.birthDate} onChange={e=>setF({...f,birthDate:e.target.value})} /></label> : <p className="muted">Data de nascimento: restrita ao perfil com permissão sensível.</p>}
      <label>Gerente de contas<input value={card.accountManager?.name??'Não atribuído'} readOnly aria-readonly="true" /></label>
      <label>Fila preferencial<select value={f.preferredQueueId} onChange={e=>setF({...f,preferredQueueId:e.target.value})}><option value="">Usar fila padrão do canal</option>{card.preferredQueue && !preferredQueues.some(q=>q.id===card.preferredQueue!.id) && <option value={card.preferredQueue.id}>{card.preferredQueue.name} · indisponível para alteração</option>}{preferredQueues.map(q=><option key={q.id} value={q.id}>{q.name}</option>)}</select></label>
      <label>Status<select value={f.status} onChange={e=>setF({...f,status:e.target.value})}>{optionChoices(lists.status,f.status).map(x=><option key={x.id} value={x.name}>{x.name}{!x.active?' · inativo':''}</option>)}</select></label>
      {f.status!==card.status&&<label>Motivo da mudança de status<input value={f.statusReason} onChange={e=>setF({...f,statusReason:e.target.value})} minLength={3} maxLength={240} required /></label>}
      <label>Origem<select value={f.origin} onChange={e=>setF({...f,origin:e.target.value})}><option value="">Não informada</option>{optionChoices(lists.origin,f.origin).map(x=><option key={x.id} value={x.name}>{x.name}{!x.active?' · inativa':''}</option>)}</select></label>
      <label>Relacionamento<select value={f.relationship} onChange={e=>setF({...f,relationship:e.target.value})}>{optionChoices(lists.relationship,f.relationship).map(x=><option key={x.id} value={x.name}>{x.name}{!x.active?' · inativo':''}</option>)}</select></label>
      <label>Categoria<select value={f.category} onChange={e=>setF({...f,category:e.target.value})}>{optionChoices(lists.category,f.category).map(x=><option key={x.id} value={x.name}>{x.name}{!x.active?' · inativa':''}</option>)}</select></label>
      <fieldset className="contact-professional"><legend>Links sociais (informados manualmente)</legend><p className="muted small">Informar um link não confirma que o contato está ativo nesse canal. Confirme antes de usar para contato.</p>
        <label>WhatsApp<input type="url" maxLength={254} value={f.whatsapp} onChange={e=>setF({...f,whatsapp:e.target.value})} placeholder="https://wa.me/..." /></label>
        <label>LinkedIn<input type="url" maxLength={254} value={f.linkedin} onChange={e=>setF({...f,linkedin:e.target.value})} placeholder="https://www.linkedin.com/in/..." /></label>
        <label>Facebook<input type="url" maxLength={254} value={f.facebook} onChange={e=>setF({...f,facebook:e.target.value})} placeholder="https://www.facebook.com/..." /></label>
        <label>Instagram<input type="url" maxLength={254} value={f.instagram} onChange={e=>setF({...f,instagram:e.target.value})} placeholder="https://www.instagram.com/..." /></label>
        <label>Telegram<input type="url" maxLength={254} value={f.telegram} onChange={e=>setF({...f,telegram:e.target.value})} placeholder="https://t.me/..." /></label>
        <label>TikTok<input type="url" maxLength={254} value={f.tiktok} onChange={e=>setF({...f,tiktok:e.target.value})} placeholder="https://www.tiktok.com/@..." /></label>
      </fieldset>
      <ProfessionalFields value={professional} initialCompanyName={card.professional?.companyName} focusCompany={focusCompany} canRead={can(me,'contact.read')} inlineCompany={inlineCompany} savingContact={saving} onChange={setProfessional} onBusy={setCompanyBusy} />
      {canSensitive && (
        <>
          <label>Novo CPF (deixe vazio para manter)<input value={f.cpf} onChange={(e) => setF({ ...f, cpf: e.target.value })} /></label>
          {me.org.orgType === 'saude' && <fieldset className="contact-professional"><legend>Saúde</legend>
            <label>Convênio<input value={f.convenio} onChange={(e) => setF({ ...f, convenio: e.target.value })} maxLength={80} /></label>
            <label>Plano<input value={f.plano} onChange={(e) => setF({ ...f, plano: e.target.value })} maxLength={80} /></label>
            <label>Sexo<input value={f.sex} onChange={(e) => setF({ ...f, sex: e.target.value })} maxLength={80} /></label>
            <label>Idade calculada<input value={card.health?.age == null ? '—' : `${card.health.age} anos`} readOnly aria-readonly="true" /></label>
          </fieldset>}
          <label>Observações<textarea value={f.observations} onChange={(e) => setF({ ...f, observations: e.target.value })} maxLength={2000} /></label>
        </>
      )}
      {err && <p className="error" role="alert">{err}</p>}
      {footerSlot && createPortal(<footer className="contact-drawer-f">
        <button type="button" className="danger" disabled title="Exclusão de contato ainda não está disponível nesta versão.">Excluir contato</button>
        <button type="button" className="ghost" disabled={saving || companyBusy} onClick={cancelEdit}>Cancelar</button>
        <button type="button" className="secondary-action" disabled>Editando</button>
        <button type="submit" className="primary" form="contact-edit-form" disabled={saving || companyBusy}>Salvar alterações</button>
      </footer>, footerSlot)}
    </form>
  );
}

interface ContactFlowItem {
  id: string;
  kind: 'opportunity' | 'process';
  title: string;
  status: 'open' | 'won' | 'lost' | 'finished' | 'finished_pending' | 'cancelled';
  definition: { name: string };
  stage: { name: string };
  responsible: { name: string };
  pendingChecklistItems: number;
  updatedAt: string;
}
interface ContactFlowPage { hasMore: boolean; items: ContactFlowItem[] }

function ContactFlows({ contactId, me, refreshKey }: { contactId: string; me: Me; refreshKey: number }) {
  const canList = can(me, 'contact.read') && can(me, 'flow.view');
  const scope = can(me, 'flow.view_global') ? 'global' : can(me, 'flow.view_group') ? 'group' : 'mine';
  const [items, setItems] = useState<ContactFlowItem[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [limit, setLimit] = useState(20);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    if (!canList) return;
    let live = true;
    setLoading(true);
    setError('');
    const query = new URLSearchParams({ contactId, scope, limit: String(limit) });
    api<ContactFlowPage>('GET', `/api/flows?${query}`)
      .then((page) => { if (live) { setItems(page.items); setHasMore(page.hasMore); } })
      .catch((e) => { if (live) setError(e instanceof ApiError ? e.message : 'Flows vinculados indisponíveis.'); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [canList, contactId, scope, limit, refreshKey, retry]);

  if (!canList) return <p className="muted small">Flows vinculados exigem permissão para ler contatos e visualizar Flows.</p>;
  if (loading && items.length === 0) return <p className="muted small" role="status">Carregando Flows vinculados…</p>;
  if (error) return <div className="contact-flow-state"><p className="error small" role="alert">{error}</p><button type="button" className="ghost" onClick={() => setRetry(v => v + 1)}>Tentar novamente</button></div>;
  if (items.length === 0) return <p className="muted small">Nenhum Flow visível vinculado a este contato.</p>;

  const statusLabels: Record<ContactFlowItem['status'], string> = {
    open: 'Em andamento', won: 'Ganho', lost: 'Perdido', finished: 'Finalizado',
    finished_pending: 'Finalizado com pendência', cancelled: 'Cancelado',
  };
  return <div className="contact-flows">
    <ul className="contact-flow-list" aria-label="Flows vinculados ao contato">
      {items.map(flow => <li key={flow.id}>
        <div className="contact-flow-title"><strong>{flow.title}</strong><span className="badge">{flow.kind === 'opportunity' ? 'Oportunidade' : 'Processo'}</span></div>
        <span className="muted small">{flow.definition.name} · {flow.stage.name} · {statusLabels[flow.status]}</span>
        <span className="muted small">Responsável: {flow.responsible.name}{flow.pendingChecklistItems > 0 ? ` · ${flow.pendingChecklistItems} item(ns) padrão pendente(s)` : ''}</span>
      </li>)}
    </ul>
    {hasMore && limit < 100 && <button type="button" className="ghost" disabled={loading} onClick={() => setLimit(v => Math.min(100, v + 20))}>{loading ? 'Carregando…' : 'Carregar mais Flows'}</button>}
    {hasMore && limit >= 100 && <p className="muted small">Há mais Flows visíveis. Use o módulo Flows para filtrar a lista completa.</p>}
  </div>;
}
