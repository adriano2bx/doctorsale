import { useEffect, useState } from 'react';
import { ApiError, api, can, type Me } from './api';

type CloseReason = { id: string; name: string; active: boolean };
type RuleData={rule:{active:boolean;allow_skip:boolean;revision:number;definition_id:string;stage_id:string;responsible_user_id:string}|null;definitions:Array<{id:string;name:string;kind:string;stage_id:string;stage_name:string}>;users:Array<{id:string;name:string}>};
type ConversionRules={items:Array<{tag:{id:string;name:string;color:string;active:boolean};rule:null|{id:string;active:boolean;revision:number;definitionId:string;definitionName:string;kind:string;targetStageId:string;targetStageName:string}}>;destinations:Array<{definition_id:string;definition_name:string;kind:string;stage_id:string;stage_name:string;role:string}>};

export function CloseReasonSettings({ me }: { me: Me }) {
  const [items, setItems] = useState<CloseReason[]>([]);
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const [flowEditor,setFlowEditor]=useState<string|null>(null); const [ruleData,setRuleData]=useState<RuleData|null>(null);
  const [ruleDefinition,setRuleDefinition]=useState(''); const [ruleStage,setRuleStage]=useState(''); const [ruleResponsible,setRuleResponsible]=useState(''); const [ruleActive,setRuleActive]=useState(false); const [allowSkip,setAllowSkip]=useState(false);
  const [conversionRules,setConversionRules]=useState<ConversionRules|null>(null); const [conversionEditor,setConversionEditor]=useState<string|null>(null); const [conversionDestination,setConversionDestination]=useState(''); const [conversionActive,setConversionActive]=useState(false);
  const view = can(me, 'access.view');
  const manage = can(me, 'access.manage');
  const flowManage=manage&&can(me,'flow.config.manage');

  const load = async () => {
    try {
      const data = await api<{ items: CloseReason[] }>('GET', '/api/settings/close-reasons');
      setItems(data.items);
      setError('');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Não foi possível carregar os motivos.');
    }
  };
  useEffect(() => { if (view) void load(); }, [view]);
  const loadConversionRules=async()=>{try{setConversionRules(await api<ConversionRules>('GET','/api/settings/conversion-flow-rules'))}catch(e){setError(e instanceof ApiError?e.message:'Não foi possível carregar as regras das tags de conversão.')}};
  useEffect(()=>{if(flowManage)void loadConversionRules()},[flowManage]);
  const openConversionEditor=(item:ConversionRules['items'][number])=>{setConversionEditor(item.tag.id);setConversionActive(item.rule?.active??false);setConversionDestination(`${item.rule?.definitionId??''}:${item.rule?.targetStageId??''}`)};
  const saveConversionRule=async(item:ConversionRules['items'][number])=>{const [definitionId,targetStageId]=conversionDestination.split(':');setBusy(true);setError('');setNotice('');try{await api('PUT',`/api/settings/conversion-flow-rules/${item.tag.id}`,{active:conversionActive,definitionId,targetStageId,expectedRevision:item.rule?.revision??0});setNotice('Regra da tag de conversão salva.');setConversionEditor(null);await loadConversionRules()}catch(e){setError(e instanceof ApiError?e.message:'Não foi possível salvar a regra da tag.')}finally{setBusy(false)}};

  const create = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setError(''); setNotice('');
    try {
      await api('POST', '/api/settings/close-reasons', { name });
      setName(''); setNotice('Motivo criado.'); await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Não foi possível criar o motivo.');
    } finally { setBusy(false); }
  };

  const toggle = async (item: CloseReason) => {
    setBusy(true); setError(''); setNotice('');
    try {
      await api('PUT', `/api/settings/close-reasons/${item.id}`, { name: item.name, active: !item.active });
      setNotice(item.active ? 'Motivo inativado. Ele continua no histórico.' : 'Motivo reativado.'); await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Não foi possível atualizar o motivo.');
    } finally { setBusy(false); }
  };

  const rename = async (item: CloseReason) => {
    setBusy(true); setError(''); setNotice('');
    try {
      await api('PUT', `/api/settings/close-reasons/${item.id}`, { name: editingName, active: item.active });
      setEditingId(null); setNotice('Motivo atualizado.'); await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Não foi possível atualizar o motivo.');
    } finally { setBusy(false); }
  };

  const openRule=async(item:CloseReason)=>{
    setError('');setNotice('');setFlowEditor(item.id);
    try{const d=await api<RuleData>('GET',`/api/settings/close-reasons/${item.id}/flow-rule`);setRuleData(d);setRuleActive(d.rule?.active??false);setAllowSkip(d.rule?.allow_skip??false);setRuleDefinition(d.rule?.definition_id??d.definitions[0]?.id??'');setRuleStage(d.rule?.stage_id??d.definitions[0]?.stage_id??'');setRuleResponsible(d.rule?.responsible_user_id??d.users[0]?.id??'');}
    catch(e){setError(e instanceof ApiError?e.message:'Não foi possível carregar a regra de Flow.');setFlowEditor(null);}
  };
  const saveRule=async(item:CloseReason)=>{
    if(!ruleData)return;setBusy(true);setError('');setNotice('');
    try{await api('PUT',`/api/settings/close-reasons/${item.id}/flow-rule`,{active:ruleActive,allowSkip,definitionId:ruleDefinition,stageId:ruleStage,responsibleUserId:ruleResponsible,expectedRevision:ruleData.rule?.revision??0});setNotice('Regra de Flow salva.');setFlowEditor(null);setRuleData(null);}
    catch(e){setError(e instanceof ApiError?e.message:'Não foi possível salvar a regra de Flow.');}
    finally{setBusy(false);}
  };

  if (!view) return <section className="card"><span className="badge warn">Sem acesso</span><h2>Motivos de encerramento</h2><p>Seu perfil não pode consultar este catálogo.</p></section>;
  return <div className="acc">
    <header className="acc-head"><div><h2>Motivos de encerramento</h2><p className="muted small">Motivos disponíveis ao encerrar conversas. Motivos utilizados são inativados para preservar o histórico.</p></div></header>
    {error && <p className="notice error" role="alert">{error}<button className="ghost" onClick={() => void load()}>Tentar novamente</button></p>}
    {notice && <p className="notice ok" role="status">{notice}</p>}
    {manage && <form className="card" onSubmit={(e) => void create(e)}><h3>Novo motivo</h3><label>Nome<input required minLength={3} maxLength={80} value={name} onChange={(e) => setName(e.target.value)} /></label><button className="primary" disabled={busy || name.trim().length < 3}>Adicionar motivo</button></form>}
    <section className="card"><h3>Motivos cadastrados</h3>{items.length === 0 ? <p className="muted">Nenhum motivo cadastrado.</p> : <div className="provider-list">{items.map((item) => <div key={item.id}><div className="row">{editingId === item.id ? <label>Nome do motivo<input autoFocus minLength={3} maxLength={80} value={editingName} onChange={(e) => setEditingName(e.target.value)} /></label> : <strong>{item.name}</strong>}{!item.active && <span className="badge warn">Inativo</span>}<span className="grow" />{flowManage&&item.active&&<button disabled={busy} onClick={()=>void openRule(item)}>Flow por motivo</button>}{manage && <>{editingId === item.id ? <><button className="primary" disabled={busy || editingName.trim().length < 3} onClick={() => void rename(item)}>Salvar</button><button disabled={busy} onClick={() => setEditingId(null)}>Cancelar</button></> : <><button disabled={busy} onClick={() => { setEditingId(item.id); setEditingName(item.name); }}>Renomear</button><button disabled={busy} onClick={() => void toggle(item)}>{item.active ? 'Inativar' : 'Reativar'}</button></>}</>}</div>{flowEditor===item.id&&ruleData&&<div className="card"><h4>Flow iniciado ao encerrar por “{item.name}”</h4><label><input type="checkbox" checked={ruleActive} onChange={e=>setRuleActive(e.target.checked)}/> Ativar regra</label><label>Modelo e etapa aberta<select value={`${ruleDefinition}:${ruleStage}`} onChange={e=>{const [d,s]=e.target.value.split(':');setRuleDefinition(d);setRuleStage(s);}}>{ruleData.definitions.map(d=><option key={`${d.id}:${d.stage_id}`} value={`${d.id}:${d.stage_id}`}>{d.name} · {d.stage_name}</option>)}</select></label><label>Responsável<select value={ruleResponsible} onChange={e=>setRuleResponsible(e.target.value)}>{ruleData.users.map(u=><option key={u.id} value={u.id}>{u.name}</option>)}</select></label><label><input type="checkbox" checked={allowSkip} onChange={e=>setAllowSkip(e.target.checked)}/> Permitir encerrar sem criar Flow</label><div className="row"><button className="primary" disabled={busy||!ruleDefinition||!ruleStage||!ruleResponsible} onClick={()=>void saveRule(item)}>Salvar regra</button><button disabled={busy} onClick={()=>{setFlowEditor(null);setRuleData(null);}}>Cancelar</button></div></div>}</div>)}</div>}</section>
    {flowManage&&<section className="card"><h3>Movimentar Flow pela tag de conversão</h3><p className="muted small">Ao encerrar uma conversa com uma tag configurada, um único Flow aberto do modelo vinculado pode ser movido para a etapa definida. Sem Flow, a tag é aplicada sem movimentação; duplicidades impedem o encerramento até serem resolvidas.</p>{!conversionRules?<button onClick={()=>void loadConversionRules()}>Carregar regras</button>:conversionRules.items.filter(x=>x.tag.active).map(item=><div className="provider-list" key={item.tag.id}><div className="row"><strong>{item.tag.name}</strong>{item.rule?.active&&<span className="badge ok">{item.rule.definitionName} · {item.rule.targetStageName}</span>}<span className="grow"/><button disabled={busy} onClick={()=>openConversionEditor(item)}>{item.rule?'Configurar':'Vincular Flow'}</button></div>{conversionEditor===item.tag.id&&<div className="card"><label><input type="checkbox" checked={conversionActive} onChange={e=>setConversionActive(e.target.checked)}/> Ativar movimentação</label><label>Modelo e etapa destino<select value={conversionDestination} onChange={e=>setConversionDestination(e.target.value)}><option value="">Selecione…</option>{conversionRules.destinations.map(d=><option key={`${d.definition_id}:${d.stage_id}`} value={`${d.definition_id}:${d.stage_id}`}>{d.definition_name} · {d.stage_name}</option>)}</select></label><div className="row"><button className="primary" disabled={busy||(conversionActive&&!conversionDestination)} onClick={()=>void saveConversionRule(item)}>Salvar regra</button><button disabled={busy} onClick={()=>setConversionEditor(null)}>Cancelar</button></div></div>}</div>)}</section>}
  </div>;
}
