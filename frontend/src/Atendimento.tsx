import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent as ReactFormEvent, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { ApiError, api, can, type Me } from './api';
import { isEvaluationBuild } from './deployment-mode';
import { EmptyState, ScopeInfo } from './shell';
import { ProfessionalTags } from './ProfessionalTags';
import { PendentesPanel, PendencyBar, SendToPendingControl, type PendencyInfo } from './ConvPendentes';

type View = 'entrada' | 'minhas' | 'encerrados' | 'pendentes';
const VIEW_LABEL: Record<View, string> = { entrada: 'Entrada', minhas: 'Minhas Conversas', encerrados: 'Encerrados', pendentes: 'Pendentes' };

// MK-29: motivos próprios da Entrada (UMOTE da referência). O servidor aceita somente estes códigos.
interface QueueCloseReason { code: string; label: string }
const QUEUE_CLOSE_REASONS: QueueCloseReason[] = [
  { code: 'spam', label: 'Spam' },
  { code: 'contato_engano', label: 'Contato por engano' },
  { code: 'mensagem_duplicada', label: 'Mensagem duplicada' },
  { code: 'resolvido_outro_canal', label: 'Resolvido em outro canal' },
];

interface ListItem {
  id: string;
  status: string;
  version: number;
  queue: { id: string; name: string };
  contact: { id: string; name: string; phoneMasked: string };
  assignedTo: string | null;
  updatedAt: string;
  queueCloseReason?: QueueCloseReason | null;
  tags?: Array<{ id:string; name:string; color:string }>;
}

interface Detail {
  id: string;
  status: string;
  version: number;
  queue: { id: string; name: string };
  channel: { id: string; name: string };
  contact: { id: string; name: string; phoneMasked: string };
  assignedTo: string | null;
  assignedToMe: boolean;
  closeReason: { id: string; name: string } | null;
  conversionTag?: { id: string; name: string; color: string } | null;
  tags?: Array<{ id:string; name:string; color:string }>;
  queueCloseReason: QueueCloseReason | null;
  // FLW-12: origem do flow. flowTitle só vem com flow visível ao ator; sem ele, a origem aparece sem título.
  origin?: { type: 'flow'; flowId: string | null; flowTitle: string | null } | null;
  // CONV-12: pendência ativa (null fora de pendentes). A observação só chega a quem já vê a conversa.
  pendency?: PendencyInfo | null;
  messages: Array<{ id: string; direction: 'entrada' | 'saida'; body: string; authorName: string | null; createdAt: string; replyTo: { id: string; direction: 'entrada' | 'saida'; body: string; authorName: string | null } | null; deliveryStatus?: 'sent' | 'delivered' | 'read' | 'failed'; deliveryTimes?: { sentAt: string | null; deliveredAt: string | null; readAt: string | null; failedAt: string | null } }>;
}

interface PersonalQuickReply { id: string; name: string; body: string; updatedAt: string }
interface CompanyQuickReply { id: string; queueId: string; queueName?: string; name: string; body: string; active?: boolean }

type DetailTab = 'info' | 'req' | 'hist';
const DETAIL_TAB_LABEL: Record<DetailTab, string> = { info: 'Informações', req: 'Requisições', hist: 'Histórico' };

function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
}

function fmt(iso: string) {
  return new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
}

export function Atendimento({ me, initialConversationId=null, onInitialConversationOpened=()=>{}, onOpenFlow }: { me: Me; initialConversationId?:string|null; onInitialConversationOpened?:()=>void; onOpenFlow?: (flowId: string) => void }) {
  const [view, setView] = useState<View>('entrada');
  const [items, setItems] = useState<ListItem[]>([]);
  // Apresentação: distingue "carregando" de "fila vazia" na primeira carga de cada visão.
  const [listLoading, setListLoading] = useState(true);
  const [bulkIds, setBulkIds] = useState<string[]>([]);
  const [bulkCloseOpen, setBulkCloseOpen] = useState(false);
  const [bulkQueueId, setBulkQueueId] = useState('');
  const [tagFilter, setTagFilter] = useState('');
  const [availableConversationTags, setAvailableConversationTags] = useState<Array<{id:string;name:string;color:string}>>([]);
  const [selected, setSelected] = useState<string | null>(initialConversationId);
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [refresh, setRefresh] = useState(0);
  // CONV-37: resultado da busca no histórico abre o protocolo e realça a mensagem encontrada.
  const [focus, setFocus] = useState<{ conversationId: string; messageId: string; nonce: number } | null>(null);
  // Ativar uma linha do índice seleciona o protocolo e pede a aba Histórico (timeline do protocolo alvo).
  const [tabRequest, setTabRequest] = useState<{ conversationId: string; tab: DetailTab; nonce: number } | null>(null);
  const openConversationFromIndex = useCallback((conversationId: string) => {
    setSelected(conversationId);
    setTabRequest((prev) => ({ conversationId, tab: 'hist', nonce: (prev?.nonce ?? 0) + 1 }));
  }, []);
  const openHistoryMatch = useCallback((conversationId: string, messageId: string) => {
    setSelected(conversationId);
    setFocus((prev) => ({ conversationId, messageId, nonce: (prev?.nonce ?? 0) + 1 }));
  }, []);

  useEffect(()=>{if(initialConversationId){setSelected(initialConversationId);onInitialConversationOpened()}},[initialConversationId,onInitialConversationOpened]);

  useEffect(() => {
    api<{items:Array<{id:string;name:string;color:string}>}>('GET','/api/conversation-tags')
      .then((r) => setAvailableConversationTags(r.items))
      .catch(() => setAvailableConversationTags([]));
  }, []);

  // Cada carga recebe um número; só a resposta da carga mais recente altera a lista (respostas antigas são descartadas).
  // Ao trocar de aba ou de tag, a lista anterior é limpa na hora para não exibir conversas de outra visão enquanto carrega.
  const loadSeq = useRef(0);
  const itemsKey = useRef('');
  // Falha da própria carga da fila (GET /api/conversations), separada do aviso global de ações (message).
  const [listError, setListError] = useState<string | null>(null);
  const load = useCallback(() => {
    const seq = ++loadSeq.current;
    // A aba Pendentes carrega a própria lista (PendentesPanel).
    if (view === 'pendentes') { itemsKey.current = ''; setItems([]); setListError(null); setListLoading(false); return; }
    const key = `${view}|${tagFilter}`;
    if (itemsKey.current !== key) { itemsKey.current = key; setItems([]); }
    setListError(null);
    setListLoading(true);
    api<{ items: ListItem[] }>('GET', `/api/conversations?view=${view}${tagFilter ? `&tagId=${encodeURIComponent(tagFilter)}` : ''}`)
      .then((r) => { if (seq === loadSeq.current) setItems(r.items); })
      .catch((e) => { if (seq === loadSeq.current) setListError(e instanceof ApiError ? e.message : 'Falha ao carregar a fila.'); })
      .finally(() => { if (seq === loadSeq.current) setListLoading(false); });
  }, [view, tagFilter]);

  useEffect(() => { load(); }, [load, refresh]);
  useEffect(() => { setBulkIds([]); setBulkQueueId(''); }, [view, items]);
  const bulkQueues = Array.from(new Map(items.map((it) => [it.queue.id,it.queue.name])).entries());
  const visibleItems = view === 'entrada' && bulkQueueId ? items.filter((it) => it.queue.id === bulkQueueId) : items;
  // Sem canal e sem fila no escopo, nenhuma conversa chega ao usuário: o vazio explica a causa em vez de sugerir espera.
  // Perfis com visão "all" veem a organização inteira e não dependem de canal ou fila no escopo.
  const noScope = me.conversationView !== 'all' && me.scope.channels.length === 0 && me.scope.queues.length === 0;

  // CONV-39: encerramento sem aceitar, pela Entrada. Sucesso só com resposta 200; 404/409 fecham o modal com erro e atualizam a fila.
  const [closingInQueue, setClosingInQueue] = useState<ListItem | null>(null);
  const closeInQueueDone = (outcome: { kind: 'closed' } | { kind: 'stale'; text: string }) => {
    const closedId = closingInQueue?.id ?? null;
    setClosingInQueue(null);
    if (outcome.kind === 'closed') {
      setMessage({ kind: 'ok', text: 'Conversa encerrada na entrada. Ela não foi atribuída a você e nenhuma mensagem foi enviada ao contato.' });
      if (closedId && selected === closedId) setSelected(null);
    } else {
      setMessage({ kind: 'error', text: outcome.text });
    }
    setRefresh((n) => n + 1);
  };

  const accept = async (id: string) => {
    try {
      await api('POST', `/api/conversations/${id}/accept`);
      setMessage({ kind: 'ok', text: 'Conversa aceita. Ela agora está em Minhas Conversas.' });
      setView('minhas');
      setSelected(id);
      setRefresh((n) => n + 1);
    } catch (e) {
      setMessage({ kind: 'error', text: e instanceof ApiError ? e.message : 'Não foi possível aceitar.' });
      setRefresh((n) => n + 1);
    }
  };

  return (
    <div className={selected ? 'cv' : 'cv cv-idle'}>
      <section className="pnl" aria-label="Filas de atendimento">
        <div className="pnl-h"><h2>Filas de atendimento</h2></div>
        <div className="q-tabs" role="tablist">
          {(Object.keys(VIEW_LABEL) as View[]).map((v) => (
            <button key={v} role="tab" aria-selected={view === v} className={view === v ? 'qt on' : 'qt'}
              onClick={() => { setView(v); setSelected(null); }}>{VIEW_LABEL[v]}</button>
          ))}
        </div>
        {isEvaluationBuild && can(me, 'conv.simulate') && me.features.simulatedChannel && (
          <div className="q-extra">
            <SimulatedInbound me={me} onDone={(id, text) => { setMessage({ kind: 'ok', text }); setView('entrada'); setSelected(null); setRefresh((n) => n + 1); return id; }} />
          </div>
        )}
        {message && <p className={`q-extra ${message.kind === 'ok' ? 'notice ok' : 'notice error'}`} role="status">{message.text}</p>}
        {view === 'pendentes' ? (
          <PendentesPanel selected={selected} refresh={refresh} onSelect={(id) => setSelected(id)} />
        ) : (
        <>
        {availableConversationTags.length > 0 && <div className="q-extra">
          <label>Filtrar por tag da conversa<select aria-label="Filtrar por tag da conversa" value={tagFilter} onChange={(e)=>setTagFilter(e.target.value)}>
            <option value="">Todas as tags</option>{availableConversationTags.map((tag)=><option key={tag.id} value={tag.id}>{tag.name}</option>)}
          </select></label>
        </div>}
        {view === 'entrada' && can(me, 'conv.close.bulk') && items.length > 0 && <div className="q-extra">
          <label>Fila para encerramento em lote<select value={bulkQueueId} onChange={(e) => {setBulkQueueId(e.target.value);setBulkIds([]);}}><option value="">Todas (escolha uma fila para selecionar)</option>{bulkQueues.map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label>
          <label><input type="checkbox" aria-label="Selecionar todas as conversas carregadas da fila" checked={visibleItems.length > 0 && bulkIds.length === visibleItems.length}
            onChange={(e) => setBulkIds(e.target.checked ? visibleItems.slice(0, 100).map((x) => x.id) : [])} disabled={!bulkQueueId} /> Selecionar todas as {Math.min(visibleItems.length,100)} carregadas</label>
          <button type="button" className="q-close" disabled={!bulkIds.length} onClick={() => setBulkCloseOpen(true)}>Encerrar selecionadas ({bulkIds.length})</button>
          <small>Escolha uma fila. Até 100 conversas carregadas; o encerramento em lote não envia mensagem.</small>
        </div>}
        <ul className="q-list">
          {listError && !listLoading && (
            <li className="notice error" role="alert">
              <p>Não foi possível carregar a fila: {listError}</p>
              {items.length > 0 && <p>A lista abaixo é a da última carga bem-sucedida e pode estar desatualizada.</p>}
              <button type="button" className="ghost" onClick={load}>Tentar novamente</button>
            </li>
          )}
          {visibleItems.length === 0 && !(listError && !listLoading) && (listLoading
            ? <li><EmptyState tone="loading" compact title="Carregando conversas…" /></li>
            : noScope
              ? <li><EmptyState icon="msgs" compact title="Nenhum canal ou fila no seu escopo">
                  Sem canal e sem fila vinculados ao seu usuário, nenhuma conversa chega a esta lista. Peça ao administrador da organização para revisar a configuração de canais e filas e as permissões do seu perfil.
                </EmptyState></li>
              : <li><EmptyState icon="msgs" compact title="Nenhuma conversa nesta visão">
                {view === 'entrada' ? 'Novas conversas dos canais no seu escopo aparecem aqui.' : 'Troque de aba ou ajuste o filtro de tag.'}
              </EmptyState></li>)}
          {visibleItems.map((it) => (
            <li key={it.id} className="q-item">
              {view === 'entrada' && can(me, 'conv.close.bulk') && <label className="bulk-select"><input type="checkbox" aria-label={`Selecionar conversa de ${it.contact.name}`}
                checked={bulkIds.includes(it.id)}
                onChange={(e) => setBulkIds((prev) => e.target.checked ? [...prev,it.id].slice(0,100) : prev.filter((x) => x !== it.id))} disabled={!bulkQueueId || it.queue.id!==bulkQueueId || (bulkIds.length>=100&&!bulkIds.includes(it.id))} /></label>}
              <button className={selected === it.id ? 'qc on' : 'qc'} onClick={() => setSelected(it.id)} aria-pressed={selected === it.id}>
                <span className="av" aria-hidden="true">{initials(it.contact.name)}</span>
                <span className="qc-mid">
                  <span className="nm">{it.contact.name}</span>
                  <span className="sub">{it.contact.phoneMasked} · {it.queue.name}</span>
                  <span className="sub">{it.queueCloseReason ? `Encerrada na Entrada · ${it.queueCloseReason.label}` : (it.assignedTo ?? 'Sem responsável')}</span>
                </span>
                <span className="tm">{fmt(it.updatedAt)}</span>
              </button>
              {view === 'entrada' && (can(me, 'conv.accept') || can(me, 'conv.close_in_queue')) && (
                <div className="q-actions">
                  {can(me, 'conv.accept') && (
                    <button className="accept" aria-label={`Aceitar conversa de ${it.contact.name}`} onClick={() => accept(it.id)}>✓ Aceitar</button>
                  )}
                  {can(me, 'conv.close_in_queue') && (
                    <button type="button" className="q-close" aria-label={`Encerrar sem aceitar a conversa de ${it.contact.name}`} onClick={() => setClosingInQueue(it)}>Encerrar</button>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
        </>
        )}
      </section>
      {selected ? (
        <Conversation key={selected} id={selected} me={me} refresh={refresh} onChanged={() => setRefresh((n) => n + 1)}
          focus={focus && focus.conversationId === selected ? focus : null} onOpenMatch={openHistoryMatch} onOpenConversation={openConversationFromIndex}
          tabRequest={tabRequest && tabRequest.conversationId === selected ? tabRequest : null} onOpenFlow={onOpenFlow} />
      ) : (
        <section className="cv-chat blank" aria-label="Conversa">
          <div className="cv-idle-body">
            <EmptyState icon="msgs" tone="idle" title="Nenhuma conversa selecionada">
              Escolha uma conversa na lista para ver as mensagens, o contato e a requisição.
            </EmptyState>
            <details className="cv-idle-scope" open={noScope || undefined}>
              <summary>Contexto e permissões da sessão</summary>
              <ScopeInfo me={me} moduleKey="atendimento" />
            </details>
          </div>
        </section>
      )}
      {closingInQueue && <CloseInQueueModal item={closingInQueue} onCancel={() => setClosingInQueue(null)} onDone={closeInQueueDone} />}
      {bulkCloseOpen && <BulkCloseModal items={items.filter((it) => bulkIds.includes(it.id))} onCancel={() => setBulkCloseOpen(false)} onDone={(count) => {
        setBulkCloseOpen(false); setBulkIds([]); setMessage({kind:'ok',text:`${count} conversas encerradas. Nenhuma mensagem foi enviada aos contatos.`}); setRefresh((n)=>n+1);
      }} />}
    </div>
  );
}

interface SimilarInboundItem {contactId?:string;fullName?:string;phoneMasked?:string;reasons:string[]}
function SimulatedInbound({ me, onDone }: { me: Me; onDone: (id: string, text: string) => string }) {
  const [queueId, setQueueId] = useState(me.scope.queues[0]?.id ?? '');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [body, setBody] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [similar,setSimilar]=useState<SimilarInboundItem[]|null>(null);
  const send = async (confirmNewContact=false,contactId?:string) => {
    setErr(null);
    try {
      const r = await api<{ conversationId: string; reused: boolean }>('POST', '/api/channels/simulated/inbound', {
        queueId, body, ...(contactId?{contactId}:{newContact:{fullName:name,phone},...(confirmNewContact?{confirmNewContact:true}:{})}),
      });
      onDone(r.conversationId, contactId?'Entrada vinculada ao contato escolhido.':r.reused ? 'Mensagem recebida em conversa já aberta deste contato.' : 'Nova conversa chegou à Entrada.');
      setBody('');
      setSimilar(null);
    } catch (e) {
      if(e instanceof ApiError&&e.code==='similar_contact'&&Array.isArray(e.details?.items))setSimilar(e.details.items as SimilarInboundItem[]);
      else setErr(e instanceof ApiError ? e.message : 'Falha no canal simulado.');
    }
  };
  const submit=(e:React.FormEvent)=>{e.preventDefault();void send()};
  return (
    <details className="sim">
      <summary>Canal simulado (local)</summary>
      <form onSubmit={submit} className="sim-form">
        <label>Fila
          <select value={queueId} onChange={(e) => {setQueueId(e.target.value);setSimilar(null)}}>
            {me.scope.queues.map((q) => <option key={q.id} value={q.id}>{q.name}</option>)}
          </select>
        </label>
        <label>Nome do contato (sintético)<input value={name} onChange={(e) => {setName(e.target.value);setSimilar(null)}} minLength={3} required /></label>
        <label>Telefone (sintético)<input value={phone} onChange={(e) => {setPhone(e.target.value);setSimilar(null)}} required /></label>
        <label>Mensagem<textarea value={body} onChange={(e) => {setBody(e.target.value);setSimilar(null)}} rows={2} required /></label>
        {err && <p className="error" role="alert">{err}</p>}
        {similar&&<section className="notice error" role="alert"><strong>Encontramos possíveis contatos duplicados.</strong><ul>{similar.map((item,i)=><li key={item.contactId??i}>{item.fullName?<><strong>{item.fullName}</strong>{item.phoneMasked&&` · ${item.phoneMasked}`}</>:'Cadastro semelhante protegido'} — {item.reasons.join(', ')}{item.contactId&&<button type="button" className="ghost" onClick={()=>void send(false,item.contactId)}>Vincular a este contato</button>}</li>)}</ul><button type="button" className="secondary-action" onClick={()=>void send(true)}>Criar contato separado mesmo assim</button></section>}
        {!similar&&<button className="primary" disabled={!queueId}>Enviar ao canal</button>}
      </form>
    </details>
  );
}

function Conversation({ id, me, refresh, onChanged, focus, onOpenMatch, onOpenConversation, tabRequest, onOpenFlow }: { id: string; me: Me; refresh: number; onChanged: () => void; focus: { messageId: string; nonce: number } | null; onOpenMatch: (conversationId: string, messageId: string) => void; onOpenConversation: (conversationId: string) => void; tabRequest: { tab: DetailTab; nonce: number } | null; onOpenFlow?: (flowId: string) => void }) {
  const [detail, setDetail] = useState<Detail | null>(null);
  const [dtab, setDtab] = useState<DetailTab>('info');
  const handledTabNonce = useRef<number | null>(null);
  // Pedido de aba vindo do índice: aplica mesmo quando o protocolo já estava selecionado (sem remontar).
  useEffect(() => {
    if (!tabRequest || handledTabNonce.current === tabRequest.nonce) return;
    handledTabNonce.current = tabRequest.nonce;
    setDtab(tabRequest.tab);
  }, [tabRequest]);
  const [error, setError] = useState<string | null>(null);
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const [focusNote, setFocusNote] = useState<string | null>(null);
  const msgsRef = useRef<HTMLDivElement | null>(null);
  const handledNonce = useRef<number | null>(null);
  const [draft, setDraft] = useState('');
  const [reply, setReply] = useState('');
  const [replyToMessage, setReplyToMessage] = useState<Detail['messages'][number] | null>(null);
  const [simulatedReplyTo, setSimulatedReplyTo] = useState('');
  const [closing, setClosing] = useState(false);
  const [tagOptions, setTagOptions] = useState<Array<{id:string;name:string;color:string}>>([]);
  const [editTagIds, setEditTagIds] = useState<string[]>([]);
  const [savingTags, setSavingTags] = useState(false);
  // CONV-12: aviso de sucesso das ações de pendentes (texto curto, sem observação).
  const [notice, setNotice] = useState<string | null>(null);
  const [quickRepliesOpen, setQuickRepliesOpen] = useState(false);
  const [flowCreateOpen, setFlowCreateOpen] = useState(false);
  const [companyAnchor, setCompanyAnchor] = useState<HTMLElement | null>(null);
  const [companySearch, setCompanySearch] = useState('');
  const openCompanyReplies = (element: HTMLElement, query = '') => { setCompanyAnchor(element); setCompanySearch(query); };

  const load = useCallback(() => {
    api<Detail>('GET', `/api/conversations/${id}`)
      .then(setDetail)
      .catch((e) => setError(e instanceof ApiError ? e.message : 'Conversa indisponível.'));
  }, [id]);

  useEffect(() => { load(); }, [load, refresh]);

  useEffect(() => {
    if (!can(me, 'conv.tag.apply')) return;
    api<{items:Array<{id:string;name:string;color:string}>}>('GET','/api/conversation-tags')
      .then((r) => setTagOptions(r.items))
      .catch(() => setTagOptions([]));
  }, [me]);

  useEffect(() => {
    setEditTagIds((detail?.tags ?? []).map((tag) => tag.id));
  }, [detail?.id, detail?.version]);

  // Realça a mensagem pedida pela busca do histórico uma única vez por clique (nonce), depois que a conversa carregou.
  // CONV-37 G1: se o alvo está fora das 200 mensagens carregadas, pede uma janela ao redor dele (uma vez por clique).
  // A janela substitui o detalhe só nessa abertura; recarregamentos posteriores voltam ao conjunto padrão.
  const windowNonce = useRef<number | null>(null);
  useEffect(() => {
    if (!focus || !detail || handledNonce.current === focus.nonce) return undefined;
    const target = Array.from(msgsRef.current?.querySelectorAll<HTMLElement>('[data-message-id]') ?? [])
      .find((el) => el.dataset.messageId === focus.messageId);
    if (!target) {
      if (windowNonce.current !== focus.nonce) {
        windowNonce.current = focus.nonce;
        api<Detail>('GET', `/api/conversations/${id}?aroundMessageId=${encodeURIComponent(focus.messageId)}`)
          .then((d) => setDetail(d))
          .catch(() => {
            handledNonce.current = focus.nonce;
            setFocusNote('Não foi possível abrir a mensagem encontrada agora.');
          });
        return undefined;
      }
      handledNonce.current = focus.nonce;
      setFocusNote('A mensagem encontrada não está disponível neste atendimento.');
      return undefined;
    }
    handledNonce.current = focus.nonce;
    setFocusNote(null);
    setHighlightId(focus.messageId);
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    target.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'center' });
    return undefined;
  }, [focus, detail, id]);

  useEffect(() => {
    if (highlightId === null) return undefined;
    const timer = window.setTimeout(() => setHighlightId(null), 2400);
    return () => window.clearTimeout(timer);
  }, [highlightId]);

  const act = async (fn: () => Promise<unknown>) => {
    setError(null);
    try {
      await fn();
      load();
      onChanged();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Ação não concluída.');
    }
  };

  const simulateDelivery = async (messageId: string, status: 'delivered' | 'read' | 'failed') => {
    try { await api('POST', `/api/conversations/${id}/messages/${messageId}/simulated-delivery`, { status }); await load(); onChanged(); }
    catch (e) { setError(e instanceof ApiError ? e.message : 'Não foi possível atualizar o status simulado.'); }
  };

  const retryMessage = async (messageId: string) => {
    try { await api('POST', `/api/conversations/${id}/messages/${messageId}/retry`); await load(); onChanged(); }
    catch (e) { setError(e instanceof ApiError ? e.message : 'Não foi possível reenviar a mensagem.'); }
  };

  if (!detail) {
    return (
      <>
        <section className="cv-chat blank" aria-label="Conversa">
          {error ? <p className="error" role="alert">{error}</p> : <p className="muted">Carregando…</p>}
        </section>
        <section className="pnl dpanel" aria-label="Detalhes do contato" />
      </>
    );
  }

  const open = detail.status === 'em_atendimento' && detail.assignedToMe;
  return (
    <>
      <section className="cv-chat" aria-label="Conversa">
        <header className="ch-h">
          <div className="ch-r1">
            <span className="av lg" aria-hidden="true">{initials(detail.contact.name)}</span>
            <div className="ch-id">
              <h3 title={detail.contact.name}>{detail.contact.name}</h3>
              <span className="muted small">{detail.contact.phoneMasked} · {detail.queue.name} · {detail.channel.name}</span>
              {!!detail.tags?.length && <span className="conversation-tag-badges" aria-label="Tags da conversa">
                {detail.tags.map((tag)=><span key={tag.id} className="tag-badge" style={{borderColor:tag.color,color:tag.color}}>{tag.name}</span>)}
              </span>}
              <ProfessionalTags contactId={detail.contact.id} me={me} compact />
            </div>
            <span className={`status ${detail.status}`}>{statusLabel(detail.status)}</span>
          </div>
          {detail.origin && (
            <p className="muted small ch-origin">
              {detail.origin.flowTitle
                ? `Conversa iniciada a partir do flow ${detail.origin.flowTitle}`
                : 'Conversa iniciada a partir de um flow fora do seu escopo'}
              {detail.origin.flowId && onOpenFlow && can(me, 'flow.view') && (
                <> · <button type="button" className="link-button" onClick={() => onOpenFlow(detail.origin!.flowId!)}>Abrir flow</button></>
              )}
            </p>
          )}
          <div className="ch-r2">
            {detail.queueCloseReason
              ? <p className="muted small">Motivo de encerramento: {detail.queueCloseReason.label} (encerrada na Entrada, sem aceitar)</p>
              : detail.closeReason ? <><p className="muted small">Motivo de encerramento: {detail.closeReason.name}</p>{detail.conversionTag && <p className="muted small">Tag de conversão: <span style={{ color: detail.conversionTag.color }}>{detail.conversionTag.name}</span></p>}</> : <span />}
            <div className="ch-acts">
              {can(me, 'flow.create') && can(me, 'contact.read') && <button type="button" className="secondary-action" onClick={() => setFlowCreateOpen(true)}>Criar Flow</button>}
              {can(me,'conv.tag.apply') && detail.status !== 'encerrada' && <details className="conversation-tag-editor">
                <summary>🏷 Tags da conversa</summary>
                {tagOptions.length === 0 ? <p className="muted small">Nenhuma tag de conversa ativa foi configurada.</p> : <div className="conversation-tag-options">
                  {tagOptions.map((tag)=><label key={tag.id}><input type="checkbox" checked={editTagIds.includes(tag.id)} disabled={savingTags}
                    onChange={(e)=>setEditTagIds((old)=>e.target.checked?[...old,tag.id]:old.filter((id)=>id!==tag.id))} />
                    <span style={{color:tag.color}}>{tag.name}</span></label>)}
                </div>}
                {tagOptions.length > 0 && <button type="button" className="secondary-action" disabled={savingTags}
                  onClick={async()=>{setSavingTags(true);try{await api('PUT',`/api/conversations/${id}/tags`,{tagIds:editTagIds,expectedVersion:detail.version});setNotice('Tags da conversa atualizadas.');await load();onChanged();}catch(e){setError(e instanceof ApiError?e.message:'Não foi possível atualizar as tags.');}finally{setSavingTags(false);}}}>
                  {savingTags?'Salvando…':'Salvar tags'}
                </button>}
              </details>}
              {can(me, 'conv.personal_quick_replies.manage') && (!open || !can(me, 'conv.message')) && <button type="button" className="secondary-action" onClick={() => setQuickRepliesOpen(true)}>Gerenciar minhas respostas rápidas</button>}
              {open && can(me, 'conv.close') && <button className="danger" onClick={() => setClosing(true)}>Encerrar atendimento</button>}
              {open && can(me, 'conv.transfer') && (
                <SendToPendingControl id={id} queueName={detail.queue.name} onDone={(text) => { setNotice(text); onChanged(); }} />
              )}
              {open && can(me, 'conv.transfer') && (
                <TransferControl id={id} onDone={() => {
                  // Após transferir, o remetente perde a visão do protocolo (C-12, decisão A).
                  setDetail(null);
                  setError('Conversa transferida. Ela deixou de aparecer na sua visão.');
                  onChanged();
                }} />
              )}
            </div>
          </div>
        </header>
        {detail.status === 'pendente' && detail.pendency && (
          <PendencyBar id={id} me={me} pendency={detail.pendency} onResumed={(text) => { setNotice(text); onChanged(); }} />
        )}
        {error && <p className="error cv-note" role="alert">{error}</p>}
        {notice && <p className="muted cv-note" role="status">{notice}</p>}
        {flowCreateOpen && <FlowFromConversation conversationId={id} contactName={detail.contact.name}
          onClose={() => setFlowCreateOpen(false)} onCreated={(flowId) => { setFlowCreateOpen(false); setNotice('Flow criado e vinculado a esta conversa.'); onChanged(); if (can(me, 'flow.view')) onOpenFlow?.(flowId); }}
          onOpenExisting={(flowId) => { setFlowCreateOpen(false); onOpenFlow?.(flowId); }} />}
        {focusNote && <p className="muted cv-note" role="status">{focusNote}</p>}
        <div className="msgs" aria-live="polite" ref={msgsRef}>
          {detail.messages.map((m) => (
            <div key={m.id} className={`${m.direction === 'saida' ? 'm out' : 'm in'}${highlightId === m.id ? ' hl' : ''}`} data-message-id={m.id}>
              {open && <button type="button" className="message-reply-action" title="Responder" aria-label={`Responder à mensagem: ${m.body.slice(0,80)}`} onClick={() => { setReplyToMessage(m); document.querySelector<HTMLInputElement>('.composer input[aria-label="Mensagem"]')?.focus(); }}><span aria-hidden="true">↩</span></button>}
              <div className="bub">{m.replyTo && <div className="message-quote"><b>{m.replyTo.authorName ?? (m.replyTo.direction === 'entrada' ? 'Contato' : 'Agente')}</b><span>{m.replyTo.body}</span></div>}{m.body}</div>
              <div className="m-i">
                {m.direction === 'saida' ? (m.authorName ?? 'Agente') : 'Contato'} · {fmt(m.createdAt)}
                {m.direction === 'saida' && m.deliveryStatus && <span className={`delivery-status ${m.deliveryStatus}`} title={Object.entries({ Enviada:m.deliveryTimes?.sentAt, Entregue:m.deliveryTimes?.deliveredAt, Lida:m.deliveryTimes?.readAt, Falha:m.deliveryTimes?.failedAt }).filter(([,v])=>v).map(([k,v])=>`${k}: ${fmt(String(v))}`).join(' · ')} aria-label={`Status: ${{sent:'enviada',delivered:'entregue',read:'lida',failed:'falha'}[m.deliveryStatus]}`}>{m.deliveryStatus==='failed'?'⚠':m.deliveryStatus==='sent'?'✓':'✓✓'}</span>}
                {m.direction === 'saida' && m.deliveryStatus === 'failed' && open && <button type="button" className="retry-message" onClick={()=>void retryMessage(m.id)}>Reenviar</button>}
                {m.direction === 'saida' && open && isEvaluationBuild && me.features.simulatedChannel && can(me,'conv.simulate') && <details className="delivery-simulator"><summary>Simular status</summary><button type="button" onClick={e=>{e.currentTarget.closest('details')?.removeAttribute('open');void simulateDelivery(m.id,'delivered')}}>Entregue</button><button type="button" onClick={e=>{e.currentTarget.closest('details')?.removeAttribute('open');void simulateDelivery(m.id,'read')}}>Lida</button><button type="button" onClick={e=>{e.currentTarget.closest('details')?.removeAttribute('open');void simulateDelivery(m.id,'failed')}}>Falha</button></details>}
              </div>
            </div>
          ))}
        </div>
        {open && can(me, 'conv.message') ? (
          <form className="composer composer-wrap" onSubmit={(e) => { e.preventDefault(); const t = draft.trim(); if (!t) return; void (async()=>{setError(null);try{await api('POST', `/api/conversations/${id}/messages`, { body:t, ...(replyToMessage?{replyToMessageId:replyToMessage.id}:{}) });setDraft('');setReplyToMessage(null);await load();onChanged()}catch(e){setError(e instanceof ApiError?e.message:'Não foi possível enviar a mensagem.')}})(); }}>
            {replyToMessage && <div className="composer-reply-context"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 17-5-5 5-5M4 12h10a6 6 0 0 1 6 6v1" /></svg><div><b>Respondendo: {replyToMessage.authorName ?? (replyToMessage.direction === 'entrada' ? 'Contato' : 'Agente')}</b><span>{replyToMessage.body}</span></div><button type="button" className="ghost" aria-label="Cancelar resposta" onClick={() => setReplyToMessage(null)}>×</button></div>}
            <button type="button" className="ghost quick-reply-trigger" aria-label="Respostas rápidas da empresa" title="Respostas rápidas" onClick={(e) => openCompanyReplies(e.currentTarget)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13 2 4 14h7l-1 8 10-13h-7l1-7Z" /></svg></button>
            {can(me, 'conv.personal_quick_replies.manage') && <button type="button" className="ghost quick-reply-trigger" aria-label="Minhas respostas rápidas" title="Minhas respostas rápidas" onClick={() => setQuickRepliesOpen(true)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 4.5A2.5 2.5 0 0 1 8.5 2h10A2.5 2.5 0 0 1 21 4.5V22l-7-4-7 4V4.5Z" /><path d="M3 5v17l3-1.7" /></svg></button>}
            <input value={draft} onChange={(e) => { const value=e.target.value; setDraft(value); if(value.startsWith('/')) openCompanyReplies(e.currentTarget,value.slice(1)); }} placeholder="Escreva a resposta" aria-label="Mensagem" maxLength={2000} />
            <button className="primary">Enviar</button>
          </form>
        ) : (
          <p className="muted small cv-note">{detail.status === 'fila' ? 'Aceite a conversa para responder.' : 'Somente leitura.'}</p>
        )}
        {open && isEvaluationBuild && me.features.simulatedChannel && can(me, 'conv.simulate') && (
          <form className="composer sim-reply" onSubmit={(e) => { e.preventDefault(); const t = reply.trim(); if (!t) return; void (async()=>{setError(null);try{await api('POST', `/api/conversations/${id}/simulated-reply`, { body:t, ...(simulatedReplyTo?{replyToMessageId:simulatedReplyTo}:{}) });setReply('');setSimulatedReplyTo('');await load();onChanged()}catch(e){setError(e instanceof ApiError?e.message:'Não foi possível simular a resposta.')}})(); }}>
            <select value={simulatedReplyTo} onChange={e=>setSimulatedReplyTo(e.target.value)} aria-label="Mensagem marcada pelo contato"><option value="">Sem citação</option>{detail.messages.map(m=><option key={m.id} value={m.id}>Responder: {m.body.slice(0,70)}</option>)}</select>
            <input value={reply} onChange={(e) => setReply(e.target.value)} placeholder="Simular resposta do contato (canal local)" aria-label="Resposta simulada do contato" maxLength={2000} />
            <button>Simular</button>
          </form>
        )}
      </section>

      <section className="pnl dpanel" aria-label="Detalhes do contato">
        <div className="dt-h">
          <div className="row"><b>Detalhes do contato</b></div>
          <div className="dt-tabs" role="tablist">
            {(Object.keys(DETAIL_TAB_LABEL) as DetailTab[]).map((t) => (
              <button key={t} role="tab" aria-selected={dtab === t} className={dtab === t ? 'dtab on' : 'dtab'} onClick={() => setDtab(t)}>{DETAIL_TAB_LABEL[t]}</button>
            ))}
          </div>
        </div>
        <div className="dt-b">
          {dtab === 'info' && <ContatoResumo contactId={detail.contact.id} />}
          {dtab === 'req' && <RequisicaoPanel conversationId={id} editable={open} me={me} onChanged={onChanged} />}
          {dtab === 'hist' && <Historico conversationId={id} contactId={detail.contact.id} canOpenFlow={can(me,'flow.view')} onOpenFlow={onOpenFlow} onOpenMatch={onOpenMatch} onOpenConversation={onOpenConversation} />}
        </div>
      </section>

      {closing && (
        <CloseModal
          conversationId={id}
          expectedVersion={detail.version}
          onCancel={() => setClosing(false)}
          onConfirm={async (reasonId, conversionTagId, expectedVersion, flowPlan) => {
            try {
              const { conversionFlowPlan, ...reasonFlowPlan } = flowPlan ?? {};
              await api('POST', `/api/conversations/${id}/close`, { reasonId, conversionTagId, expectedVersion, ...(Object.keys(reasonFlowPlan).length ? {flowPlan: reasonFlowPlan} : {}), ...(conversionFlowPlan ? {conversionFlowPlan} : {}) });
              setClosing(false);
              onChanged();
              load();
            } catch (e) {
              setError(e instanceof ApiError ? e.message : 'Não foi possível encerrar.');
            }
          }}
        />
      )}
      {quickRepliesOpen && <PersonalQuickReplies allowInsert={open && can(me, 'conv.message')} onClose={() => setQuickRepliesOpen(false)} onInsert={(body) => { setDraft(body); setQuickRepliesOpen(false); }} />}
      {companyAnchor && <CompanyQuickReplies conversationId={id} me={me} anchor={companyAnchor} initialSearch={companySearch} onClose={() => setCompanyAnchor(null)} onInsert={(body) => { setDraft(body); setCompanyAnchor(null); }} />}
    </>
  );
}

function CompanyQuickReplies({ conversationId, me, anchor, initialSearch, onClose, onInsert }: { conversationId: string; me: Me; anchor: HTMLElement; initialSearch: string; onClose: () => void; onInsert: (body: string) => void }) {
  const popRef=useRef<HTMLElement>(null);
  const [items,setItems]=useState<CompanyQuickReply[]>([]); const [managed,setManaged]=useState<CompanyQuickReply[]>([]); const [contactName,setContactName]=useState(''); const [search,setSearch]=useState(initialSearch); const [error,setError]=useState(''); const [queueId,setQueueId]=useState(''); const [name,setName]=useState(''); const [body,setBody]=useState(''); const [busy,setBusy]=useState(false);
  const [position,setPosition]=useState({left:0,top:0});
  const load=useCallback(async()=>{const r=await api<{items:CompanyQuickReply[];contactName:string}>('GET',`/api/conversations/${conversationId}/company-quick-replies`);setItems(r.items);setContactName(r.contactName);if(can(me,'access.manage'))setManaged((await api<{items:CompanyQuickReply[]}>('GET','/api/settings/company-quick-replies')).items)},[conversationId,me]);
  useEffect(()=>{let live=true;load().catch(e=>{if(live)setError(e instanceof ApiError?e.message:'Não foi possível carregar as respostas da empresa.')});return()=>{live=false}},[load]);
  useEffect(()=>{const close=(e:KeyboardEvent)=>{if(e.key==='Escape')onClose()};window.addEventListener('keydown',close);return()=>window.removeEventListener('keydown',close)},[onClose]);
  useEffect(()=>{const close=(e:MouseEvent)=>{if(!popRef.current?.contains(e.target as Node))onClose()};document.addEventListener('mousedown',close);return()=>document.removeEventListener('mousedown',close)},[onClose]);
  useLayoutEffect(()=>{const reposition=()=>{const rect=anchor.getBoundingClientRect();const width=340;const height=popRef.current?.getBoundingClientRect().height??0;const below=rect.bottom+6;const top=below+height<=window.innerHeight-8?below:Math.max(8,Math.min(rect.top-height-6,window.innerHeight-height-8));setPosition({left:Math.max(8,Math.min(rect.left,window.innerWidth-width-8)),top})};reposition();const frame=requestAnimationFrame(reposition);window.addEventListener('resize',reposition);window.addEventListener('scroll',reposition,true);const observer=new ResizeObserver(reposition);if(popRef.current)observer.observe(popRef.current);return()=>{cancelAnimationFrame(frame);window.removeEventListener('resize',reposition);window.removeEventListener('scroll',reposition,true);observer.disconnect()}},[anchor,items,managed,search,error]);
  const save=async(e:React.FormEvent)=>{e.preventDefault();setBusy(true);setError('');try{await api('POST','/api/settings/company-quick-replies',{queueId:queueId||me.scope.queues[0]?.id,name,body});setName('');setBody('');await load()}catch(e){setError(e instanceof ApiError?e.message:'Não foi possível salvar a resposta.')}finally{setBusy(false)}};
  const toggle=async(item:CompanyQuickReply)=>{setBusy(true);setError('');try{await api('PUT',`/api/settings/company-quick-replies/${item.id}`,{name:item.name,body:item.body,active:!item.active});await load()}catch(e){setError(e instanceof ApiError?e.message:'Não foi possível atualizar a resposta.')}finally{setBusy(false)}};
  const filtered=items.filter(x=>`${x.name} ${x.body}`.toLocaleLowerCase('pt-BR').includes(search.toLocaleLowerCase('pt-BR')));
  const insert=(body:string)=>onInsert(body.replaceAll('{nome}',contactName));
  return <div className="quick-pop-layer"><section ref={popRef} className="company-quick-pop" role="dialog" aria-label="Respostas rápidas da empresa" style={{...position,width:340}}><header className="quick-pop-head"><b>Respostas rápidas</b><button type="button" className="ghost" onClick={onClose} aria-label="Fechar">×</button></header><label className="qr-search">Buscar<input autoFocus value={search} onChange={e=>setSearch(e.target.value)} placeholder="Buscar resposta…" /></label>{error&&<p className="notice error" role="alert">{error}</p>}{filtered.length===0?<p className="muted quick-empty">{items.length?'Nenhuma resposta encontrada.':'Nenhuma resposta disponível para esta fila.'}</p>:<ul className="company-quick-list">{filtered.map(item=><li key={item.id}><button type="button" className="company-quick-item" onClick={()=>insert(item.body)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13 2 4 14h7l-1 8 10-13h-7l1-7Z" /></svg><span>{item.body}</span></button></li>)}</ul>}{can(me,'access.manage')&&<details className="quick-manage"><summary>Gerenciar respostas da empresa</summary><form className="qr-editor" onSubmit={e=>void save(e)}><label>Fila<select value={queueId||me.scope.queues[0]?.id||''} onChange={e=>setQueueId(e.target.value)} required>{me.scope.queues.map(q=><option key={q.id} value={q.id}>{q.name}</option>)}</select></label><label>Nome<input value={name} onChange={e=>setName(e.target.value)} maxLength={80} required /></label><label>Texto<textarea value={body} onChange={e=>setBody(e.target.value)} maxLength={2000} rows={2} required /></label><button className="primary" disabled={busy||me.scope.queues.length===0}>Criar resposta</button></form><ul className="qr-list">{managed.map(item=><li key={item.id} className="qr-item"><div className="qr-copy"><b>{item.name}</b><p>{item.queueName} · {item.active?'Ativa':'Inativa'}</p></div><button type="button" className="secondary-action" disabled={busy} onClick={()=>void toggle(item)}>{item.active?'Inativar':'Reativar'}</button></li>)}</ul></details>}<p className="muted small quick-token-note">{'{nome}'} é preenchido ao inserir. {'{protocolo}'} permanece no texto para revisão manual.</p></section></div>;
}

function PersonalQuickReplies({ allowInsert, onClose, onInsert }: { allowInsert: boolean; onClose: () => void; onInsert: (body: string) => void }) {
  const [items, setItems] = useState<PersonalQuickReply[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [body, setBody] = useState('');
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setError('');
    try {
      const result = await api<{ items: PersonalQuickReply[] }>('GET', '/api/personal-quick-replies');
      setItems(result.items);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Não foi possível carregar suas respostas.');
    } finally { setLoaded(true); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const resetEditor = () => { setEditingId(null); setName(''); setBody(''); setDeletingId(null); setNotice(''); };
  const edit = (item: PersonalQuickReply) => { setEditingId(item.id); setName(item.name); setBody(item.body); setDeletingId(null); setNotice(''); setError(''); };
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setError(''); setNotice('');
    try {
      await api(editingId ? 'PUT' : 'POST', editingId ? `/api/personal-quick-replies/${editingId}` : '/api/personal-quick-replies', { name, body });
      await load(); resetEditor(); setNotice(editingId ? 'Resposta atualizada.' : 'Resposta criada.');
    } catch (e) { setError(e instanceof ApiError ? e.message : 'Não foi possível salvar a resposta.'); }
    finally { setBusy(false); }
  };
  const remove = async (id: string) => {
    setBusy(true); setError('');
    try { await api('DELETE', `/api/personal-quick-replies/${id}`); await load(); if (editingId === id) resetEditor(); setNotice('Resposta excluída.'); }
    catch (e) { setError(e instanceof ApiError ? e.message : 'Não foi possível excluir a resposta.'); }
    finally { setBusy(false); }
  };

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <section className="card qr-modal" role="dialog" aria-modal="true" aria-labelledby="quick-replies-title">
        <header className="row qr-head"><div><h3 id="quick-replies-title">Minhas respostas rápidas</h3><p className="muted small">Só você pode ver e editar suas respostas.{allowInsert ? ' Inserir coloca o texto no campo para você revisar antes de enviar.' : ''}</p></div><button type="button" className="ghost" onClick={onClose} aria-label="Fechar">×</button></header>
        <form className="qr-editor" onSubmit={(e) => void save(e)}>
          <label>Nome da resposta<input value={name} onChange={(e) => setName(e.target.value)} required maxLength={80} /></label>
          <label>Texto<textarea value={body} onChange={(e) => setBody(e.target.value)} required maxLength={2000} rows={3} /></label>
          <div className="row end"><button type="button" className="ghost" onClick={resetEditor}>{editingId ? 'Cancelar edição' : 'Limpar'}</button><button className="primary" disabled={busy || !loaded}>{busy ? 'Salvando…' : editingId ? 'Salvar alterações' : 'Criar resposta'}</button></div>
        </form>
        {error && <p className="notice error" role="alert">{error}</p>}{notice && <p className="notice ok" role="status">{notice}</p>}
        <h4>Suas respostas</h4>
        {!loaded ? <p className="muted">Carregando…</p> : items.length === 0 ? <p className="muted">Você ainda não criou respostas rápidas.</p> : (
          <ul className="qr-list">{items.map((item) => <li key={item.id} className="qr-item"><div className="qr-copy"><b>{item.name}</b><p>{item.body}</p></div><div className="qr-actions">{allowInsert && <button type="button" className="secondary-action" onClick={() => onInsert(item.body)}>Inserir</button>}<button type="button" className="ghost" onClick={() => edit(item)}>Editar</button>{deletingId === item.id ? <><button type="button" className="danger" disabled={busy} onClick={() => void remove(item.id)}>Confirmar exclusão</button><button type="button" className="ghost" onClick={() => setDeletingId(null)}>Cancelar</button></> : <button type="button" className="ghost" onClick={() => setDeletingId(item.id)}>Excluir</button>}</div></li>)}</ul>
        )}
      </section>
    </div>
  );
}

/** Transferência (C-12): destinos vêm do servidor, já filtrados pelo acesso de quem recebe. */
function TransferControl({ id, onDone }: { id: string; onDone: () => void }) {
  const [panel, setPanel] = useState(false);
  const [targets, setTargets] = useState<{ users: Array<{ id: string; name: string }>; queues: Array<{ id: string; name: string }> } | null>(null);
  const [kind, setKind] = useState<'user' | 'queue'>('user');
  const [value, setValue] = useState('');
  const [observation, setObservation] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const openPanel = async () => {
    setPanel(true);
    setErr(null);
    setObservation('');
    try {
      setTargets(await api('GET', `/api/conversations/${id}/transfer-targets`));
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : 'Não foi possível carregar os destinos.');
    }
  };

  const submit = async () => {
    setBusy(true);
    setErr(null);
    try {
      await api('POST', `/api/conversations/${id}/transfer`, kind === 'user' ? { to: 'user', userId: value, observation } : { to: 'queue', queueId: value, observation });
      setPanel(false);
      onDone();
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : 'Transferência não concluída.');
    } finally {
      setBusy(false);
    }
  };

  if (!panel) return <button className="ghost" onClick={() => void openPanel()}>Transferir</button>;
  const options = kind === 'user' ? targets?.users ?? [] : targets?.queues ?? [];
  return (
    <div className="tr-panel" role="dialog" aria-label="Transferir conversa">
      <div className="acc-radios">
        <label className="acc-check"><input type="radio" name="tr-kind" checked={kind === 'user'} onChange={() => { setKind('user'); setValue(''); }} /><span>Para agente</span></label>
        <label className="acc-check"><input type="radio" name="tr-kind" checked={kind === 'queue'} onChange={() => { setKind('queue'); setValue(''); }} /><span>Para fila</span></label>
      </div>
      <label className="fld">Destino
        <select value={value} onChange={(e) => setValue(e.target.value)} disabled={!targets}>
          <option value="">Escolha…</option>
          {options.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
        </select>
      </label>
      <label className="fld">Observação (opcional)
        <textarea value={observation} maxLength={500} onChange={(e) => setObservation(e.target.value)} rows={3} />
      </label>
      <span className="muted small">{observation.length}/500 caracteres</span>
      {targets && options.length === 0 && <p className="muted small">Nenhum destino elegível para esta conversa.</p>}
      {err && <p className="error" role="alert">{err}</p>}
      <div className="tr-actions">
        <button className="primary" disabled={busy || !value} onClick={() => void submit()}>{busy ? 'Transferindo…' : 'Confirmar transferência'}</button>
        <button className="ghost" onClick={() => { setPanel(false); setObservation(''); }}>Cancelar</button>
      </div>
    </div>
  );
}

function statusLabel(s: string) {
  return s === 'fila' ? 'Na fila' : s === 'em_atendimento' ? 'Em atendimento' : s === 'pendente' ? 'Pendente' : 'Encerrada';
}

function CloseModal({ conversationId, expectedVersion, onCancel, onConfirm }: { conversationId:string; expectedVersion:number; onCancel: () => void; onConfirm: (reasonId: string, conversionTagId: string | null, expectedVersion:number, flowPlan?:Record<string,unknown>) => void }) {
  const [reasons, setReasons] = useState<Array<{ id: string; name: string }>>([]);
  const [tags, setTags] = useState<Array<{ id: string; name: string; color: string }>>([]);
  const [reasonId, setReasonId] = useState('');
  const [conversionTagId, setConversionTagId] = useState('');
  const [preview,setPreview]=useState<{version:number;flow:null|{ruleRevision:number;allowSkip:boolean;definition:{name:string};stageId:string;stageName:string;responsibleUserId:string;responsibleName:string};conversionFlow:null|{ruleId:string;ruleRevision:number;definition:{name:string;kind:string};targetStageName:string;candidateCount:number;candidate:null|{version:number;stageName:string}}}|null>(null);
  const [previewLoading,setPreviewLoading]=useState(false);
  const [flowTitle,setFlowTitle]=useState(''); const [skipFlow,setSkipFlow]=useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    api<{ items: Array<{ id: string; name: string }> }>('GET', '/api/close-reasons').then((r) => setReasons(r.items))
      .catch((e) => setErr(e instanceof ApiError ? e.message : 'Não foi possível carregar os motivos.'));
    api<{ items: Array<{ id: string; name: string; color: string }> }>('GET', '/api/conversation-conversion-tags').then((r) => setTags(r.items))
      .catch(() => setErr('Não foi possível carregar as tags de conversão. Você ainda pode encerrar sem tag.'));
  }, []);
  useEffect(()=>{
    setPreview(null);setSkipFlow(false);
    if(!reasonId)return;
    setPreviewLoading(true);
    api<typeof preview>('GET',`/api/conversations/${conversationId}/close-flow-preview?reasonId=${encodeURIComponent(reasonId)}${conversionTagId?`&conversionTagId=${encodeURIComponent(conversionTagId)}`:''}`).then((r)=>{
      setPreview(r);
      if(r?.flow)setFlowTitle(r.flow.definition.name);
    }).catch(e=>setErr(e instanceof ApiError?e.message:'Não foi possível carregar a prévia do Flow.')).finally(()=>setPreviewLoading(false));
  },[reasonId,conversionTagId,conversationId]);
  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="close-title">
      <form className="card modal" onSubmit={(e) => { e.preventDefault(); if (!reasonId) { setErr('Escolha o motivo para encerrar.'); return; } const flowPlan:Record<string,unknown>={...(preview?.flow?{ruleRevision:preview.flow.ruleRevision,skip:skipFlow,title:flowTitle}:{}),...(preview?.conversionFlow?{conversionFlowPlan:{ruleRevision:preview.conversionFlow.ruleRevision,flowVersion:preview.conversionFlow.candidate?.version??null}}:{})}; onConfirm(reasonId, conversionTagId || null,preview?.version??expectedVersion,Object.keys(flowPlan).length?flowPlan:undefined); }}>
        <h3 id="close-title">Encerrar atendimento</h3>
        <label>Motivo de encerramento (obrigatório)
          <select value={reasonId} onChange={(e) => setReasonId(e.target.value)} required>
            <option value="">Selecione…</option>
            {reasons.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>
        </label>
        {preview?.flow && <fieldset><legend>Flow de {preview.flow.definition.name}</legend>
          <label>Título<input minLength={3} maxLength={120} value={flowTitle} onChange={e=>setFlowTitle(e.target.value)} disabled={skipFlow}/></label>
          <p>Etapa definida na regra: {preview.flow.stageName}</p>
          <p>Responsável definido na regra: {preview.flow.responsibleName}</p>
          {preview.flow.allowSkip&&<label><input type="checkbox" checked={skipFlow} onChange={e=>setSkipFlow(e.target.checked)}/> Encerrar sem criar Flow</label>}
        </fieldset>}
        <label>Tag de conversão (opcional)
          <select value={conversionTagId} onChange={(e) => setConversionTagId(e.target.value)}>
            <option value="">Sem tag</option>
            {tags.map((tag) => <option key={tag.id} value={tag.id}>{tag.name}</option>)}
          </select>
        </label>
        {preview?.conversionFlow && <p className="notice" role="status">{preview.conversionFlow.candidateCount===0
          ? `A tag será aplicada. Nenhum Flow aberto de ${preview.conversionFlow.definition.name} foi encontrado para movimentar.`
          : preview.conversionFlow.candidateCount===1
            ? `A tag movimentará o Flow de ${preview.conversionFlow.definition.name}: ${preview.conversionFlow.candidate?.stageName} → ${preview.conversionFlow.targetStageName}.`
            : `Há mais de um Flow aberto de ${preview.conversionFlow.definition.name}. Resolva a duplicidade antes de encerrar com esta tag.`}</p>}
        {err && <p className="error" role="alert">{err}</p>}
        <div className="row end">
          <button type="button" className="ghost" onClick={onCancel}>Cancelar</button>
          <button className="danger" disabled={previewLoading || (!!reasonId && !preview) || (preview?.conversionFlow?.candidateCount??0)>1}>{previewLoading?'Carregando…':'Encerrar'}</button>
        </div>
      </form>
    </div>
  );
}

function BulkCloseModal({ items, onCancel, onDone }: { items: ListItem[]; onCancel: () => void; onDone: (count: number) => void }) {
  const [reasons,setReasons]=useState<Array<{id:string;name:string}>>([]);
  const [tags,setTags]=useState<Array<{id:string;name:string;color:string}>>([]);
  const [reasonId,setReasonId]=useState('');
  const [conversionTagId,setConversionTagId]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState<string|null>(null);
  useEffect(()=>{
    api<{items:Array<{id:string;name:string}>}>('GET','/api/close-reasons').then(r=>setReasons(r.items)).catch(e=>setError(e instanceof ApiError?e.message:'Falha ao carregar motivos.'));
    api<{items:Array<{id:string;name:string;color:string}>}>('GET','/api/conversation-conversion-tags').then(r=>setTags(r.items)).catch(()=>{});
  },[]);
  const queue=items[0]?.queue.id;
  const submit=async(e:ReactFormEvent<HTMLFormElement>)=>{
    e.preventDefault(); if(busy||!reasonId||!queue||items.length<1||items.length>100)return;
    if(items.some(it=>it.queue.id!==queue)){setError('Selecione conversas de uma única fila.');return;}
    setBusy(true);setError(null);
    try{
      const result=await api<{count:number}>('POST','/api/conversations/close-bulk',{queueId:queue,reasonId,conversionTagId:conversionTagId||null,items:items.map(it=>({id:it.id,version:it.version}))});
      onDone(result.count);
    }catch(e){setError(e instanceof ApiError?e.message:'Falha ao encerrar as conversas.');setBusy(false);}
  };
  return <div className="modal-backdrop" role="presentation"><form className="card modal" role="dialog" aria-modal="true" aria-labelledby="bulk-close-title" onSubmit={(e)=>void submit(e)}>
    <h3 id="bulk-close-title">Encerrar {items.length} conversas?</h3>
    <p>As conversas serão encerradas juntas, com o mesmo motivo{items.length?' e tag opcional':''}. Nenhuma mensagem será enviada aos contatos.</p>
    <label>Motivo de encerramento (obrigatório)<select value={reasonId} onChange={e=>setReasonId(e.target.value)} required disabled={busy}><option value="">Selecione…</option>{reasons.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select></label>
    <label>Tag de conversão (opcional)<select value={conversionTagId} onChange={e=>setConversionTagId(e.target.value)} disabled={busy}><option value="">Sem tag</option>{tags.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
    {error&&<p className="error" role="alert">{error}</p>}
    <div className="row end"><button type="button" className="ghost" disabled={busy} onClick={onCancel}>Cancelar</button><button className="danger" disabled={busy||!reasonId}>{busy?'Encerrando…':`Confirmar encerramento de ${items.length}`}</button></div>
  </form></div>;
}

// CONV-39: motivo obrigatório; a conversa sai da Entrada sem ser atribuída ao ator; nenhuma mensagem é enviada.
function CloseInQueueModal({ item, onCancel, onDone }: { item: ListItem; onCancel: () => void; onDone: (outcome: { kind: 'closed' } | { kind: 'stale'; text: string }) => void }) {
  // Lista fixa de MK-29 (sem chamada de rede): o envio usa só o código.
  const [reasonCode, setReasonCode] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const formRef = useRef<HTMLFormElement | null>(null);
  const reasonRef = useRef<HTMLSelectElement | null>(null);
  useEffect(() => {
    reasonRef.current?.focus();
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !busy) onCancel(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy, onCancel]);
  const trapTab = (e: ReactKeyboardEvent<HTMLFormElement>) => {
    if (e.key !== 'Tab' || !formRef.current) return;
    const focusable = Array.from(formRef.current.querySelectorAll<HTMLElement>('select, button:not([disabled]), input, textarea'));
    if (focusable.length === 0) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  };
  const submit = async (e: ReactFormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (busy) return;
    if (!reasonCode) { setErr('Escolha o motivo para encerrar sem aceitar.'); return; }
    setBusy(true);
    setErr(null);
    try {
      await api('POST', `/api/conversations/${item.id}/close-in-queue`, { queueReason: reasonCode, expectedVersion: item.version });
      onDone({ kind: 'closed' });
    } catch (error) {
      const status = error instanceof ApiError ? error.status : 0;
      const text = error instanceof ApiError ? error.message : 'Não foi possível encerrar. Tente novamente.';
      if (status === 404 || status === 409) {
        // Item mudou ou saiu do escopo: fecha, mostra o motivo e atualiza a fila (nunca confirma sucesso).
        onDone({ kind: 'stale', text: status === 404 ? 'A conversa não está mais disponível para você. A fila foi atualizada.' : 'A conversa foi alterada por outra ação. A fila foi atualizada; revise antes de tentar de novo.' });
      } else {
        setErr(text);
        setBusy(false);
      }
    }
  };
  return (
    <div className="modal-backdrop" role="presentation">
      <form ref={formRef} className="card modal close-queue-modal" role="dialog" aria-modal="true" aria-labelledby="close-queue-title" aria-describedby="close-queue-desc"
        aria-busy={busy} onSubmit={(e) => void submit(e)} onKeyDown={trapTab}>
        <h3 id="close-queue-title">Encerrar sem aceitar</h3>
        <p id="close-queue-desc" className="muted small">
          A conversa de {item.contact.name} sai da Entrada, sem ser atribuída a você. Nenhuma mensagem é enviada ao contato.
        </p>
        <label>Motivo de encerramento (obrigatório)
          <select ref={reasonRef} value={reasonCode} onChange={(e) => { setReasonCode(e.target.value); setErr(null); }} required disabled={busy}>
            <option value="">Selecione…</option>
            {QUEUE_CLOSE_REASONS.map((r) => <option key={r.code} value={r.code}>{r.label}</option>)}
          </select>
        </label>
        {err && <p className="error" role="alert">{err}</p>}
        <div className="row end">
          <button type="button" className="ghost" onClick={onCancel} disabled={busy}>Cancelar</button>
          <button className="danger" disabled={busy}>{busy ? 'Encerrando…' : 'Encerrar sem aceitar'}</button>
        </div>
      </form>
    </div>
  );
}

interface ReqItem { position: number; description: string; tussText: string | null; quantity: number; validationStatus: string }
interface Requisicao { exists: boolean; version?: number; sensitiveHidden?: boolean; convenio?: string | null; plano?: string | null; items?: ReqItem[] }

function RequisicaoPanel({ conversationId, editable, me, onChanged }: { conversationId: string; editable: boolean; me: Me; onChanged: () => void }) {
  const [req, setReq] = useState<Requisicao | null>(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<{ convenio: string; plano: string; items: Array<{ description: string; tussText: string; quantity: number }> }>({ convenio: '', plano: '', items: [] });
  const [msg, setMsg] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const canSensitive = can(me, 'contact.sensitive.read');

  const load = useCallback(() => {
    api<Requisicao>('GET', `/api/conversations/${conversationId}/requisition`).then(setReq).catch(() => setReq({ exists: false }));
  }, [conversationId]);
  useEffect(() => { load(); }, [load]);

  const startEdit = () => {
    setDraft({
      convenio: req?.convenio ?? '',
      plano: req?.plano ?? '',
      items: (req?.items ?? []).map((i) => ({ description: i.description, tussText: i.tussText ?? '', quantity: i.quantity })),
    });
    setEditing(true);
    setMsg(null);
  };

  const save = async () => {
    setMsg(null);
    try {
      const r = await api<{ version: number }>('PUT', `/api/conversations/${conversationId}/requisition`, {
        expectedVersion: req?.exists ? req.version ?? null : null,
        convenio: draft.convenio || null,
        plano: draft.plano || null,
        items: draft.items.filter((i) => i.description.trim()).map((i) => ({ description: i.description, tussText: i.tussText || null, quantity: i.quantity })),
      });
      setMsg({ kind: 'ok', text: `Requisição salva (versão ${r.version}).` });
      setEditing(false);
      load();
      onChanged();
    } catch (e) {
      const text = e instanceof ApiError ? e.message : 'Não foi possível salvar.';
      setMsg({ kind: 'error', text });
      if (e instanceof ApiError && e.code === 'version_conflict') load();
    }
  };

  if (!req) return <p className="muted">Carregando…</p>;
  const hidden = req.sensitiveHidden === true;

  return (
    <div className="req">
      <p className="notice info small">Os procedimentos ainda não são validados por tabela ou cobertura neste MVP. Cada item aparece como "Não validado no MVP".</p>
      {hidden && <p className="notice info">Dados de procedimento e convênio são restritos ao perfil com permissão sensível.</p>}
      {msg && <p className={msg.kind === 'ok' ? 'notice ok' : 'notice error'} role="status">{msg.text}</p>}
      {!editing ? (
        <>
          {!req.exists && <p className="muted">Nenhuma requisição registrada para este atendimento.</p>}
          {req.exists && !hidden && (
            <>
              <p className="small"><strong>Convênio:</strong> {req.convenio ?? '—'} · <strong>Plano:</strong> {req.plano ?? '—'} · versão {req.version}</p>
              <table className="grid">
                <thead><tr><th>#</th><th>Procedimento</th><th>Código (texto livre)</th><th>Qtd.</th><th>Situação</th></tr></thead>
                <tbody>
                  {(req.items ?? []).map((i) => (
                    <tr key={i.position}><td>{i.position}</td><td>{i.description}</td><td>{i.tussText ?? '—'}</td><td>{i.quantity}</td>
                      <td><span className="chip warn">Não validado no MVP</span></td></tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
          {editable && canSensitive && can(me, 'requisition.write') && <div className="row end"><button className="primary" onClick={startEdit}>Editar</button></div>}
          {!editable && <p className="muted small">Aceite a conversa para editar a requisição.</p>}
        </>
      ) : (
        <form onSubmit={(e) => { e.preventDefault(); save(); }} className="req-form">
          <div className="row">
            <label>Convênio<input value={draft.convenio} maxLength={80} onChange={(e) => setDraft({ ...draft, convenio: e.target.value })} /></label>
            <label>Plano<input value={draft.plano} maxLength={80} onChange={(e) => setDraft({ ...draft, plano: e.target.value })} /></label>
          </div>
          <table className="grid">
            <thead><tr><th>Procedimento</th><th>Código (texto livre)</th><th>Qtd.</th><th /></tr></thead>
            <tbody>
              {draft.items.map((it, idx) => (
                <tr key={idx}>
                  <td><input aria-label={`Procedimento ${idx + 1}`} value={it.description} maxLength={200} onChange={(e) => setDraft(replaceItem(draft, idx, { ...it, description: e.target.value }))} /></td>
                  <td><input aria-label={`Código ${idx + 1}`} value={it.tussText} maxLength={40} onChange={(e) => setDraft(replaceItem(draft, idx, { ...it, tussText: e.target.value }))} /></td>
                  <td><input aria-label={`Quantidade ${idx + 1}`} type="number" min={1} max={99} value={it.quantity} onChange={(e) => setDraft(replaceItem(draft, idx, { ...it, quantity: Number(e.target.value) }))} /></td>
                  <td><button type="button" className="ghost" onClick={() => setDraft({ ...draft, items: draft.items.filter((_, i) => i !== idx) })}>Remover</button></td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="row">
            <button type="button" className="ghost" disabled={draft.items.length >= 20} onClick={() => setDraft({ ...draft, items: [...draft.items, { description: '', tussText: '', quantity: 1 }] })}>+ Item</button>
            <div className="grow" />
            <button type="button" className="ghost" onClick={() => { setEditing(false); setMsg(null); }}>Cancelar</button>
            <button className="primary">Salvar</button>
          </div>
        </form>
      )}
    </div>
  );
}

function replaceItem(d: { convenio: string; plano: string; items: Array<{ description: string; tussText: string; quantity: number }> }, idx: number, item: { description: string; tussText: string; quantity: number }) {
  return { ...d, items: d.items.map((x, i) => (i === idx ? item : x)) };
}

function ContatoResumo({ contactId }: { contactId: string }) {
  const [state, setState] = useState<{ status: 'loading' } | { status: 'ready'; contact: Record<string, unknown> } | { status: 'unavailable' }>({ status: 'loading' });
  useEffect(() => {
    let active = true;
    setState({ status: 'loading' });
    api<Record<string, unknown>>('GET', `/api/contacts/${contactId}`)
      .then((contact) => { if (active) setState({ status: 'ready', contact }); })
      .catch(() => { if (active) setState({ status: 'unavailable' }); });
    return () => { active = false; };
  }, [contactId]);
  if (state.status === 'loading') return <p className="muted" role="status">Carregando…</p>;
  if (state.status === 'unavailable') return <p className="muted" role="status">Não foi possível carregar os dados do contato.</p>;
  const c = state.contact;
  return (
    <dl className="kv">
      <dt>Nome</dt><dd>{String(c.fullName)}</dd>
      <dt>Telefone</dt><dd>{String(c.phone)}</dd>
      <dt>E-mail</dt><dd>{(c.email as string | null) ?? '—'}</dd>
      {c.sensitiveHidden ? <><dt>Dados sensíveis</dt><dd className="muted">Restritos ao perfil com permissão sensível</dd></> : (
        <><dt>CPF</dt><dd>{(c.cpf as string | null) ?? '—'}</dd><dt>Convênio</dt><dd>{(c.convenio as string | null) ?? '—'}</dd><dt>Plano</dt><dd>{(c.plano as string | null) ?? '—'}</dd></>
      )}
    </dl>
  );
}

type HistoryItem = {
  id: string | null; status: string | null; openedAt: string; queueName: string | null; channelName?: string | null; assignedName?: string | null;
  transferred?: boolean; label?: string;
  matchedMessage?: { id: string; direction: 'entrada' | 'saida'; createdAt: string; excerpt: string };
};

// Linha do índice e do resultado: só dados reais do schema. Agente e canal aparecem quando existem.
function protocolMeta(item: { openedAt: string; channelName?: string | null; assignedName?: string | null; queueName: string | null; status: string | null }) {
  return [fmt(item.openedAt), item.channelName ?? null, item.queueName, item.assignedName ?? 'Sem responsável', statusLabel(item.status ?? '')]
    .filter((part) => part !== null && part !== '').join(' · ');
}
type HistorySearch = { status: 'loading' } | { status: 'error' } | { status: 'ready'; query: string; items: HistoryItem[] };

const HISTORY_SEARCH_MIN = 2;
const HISTORY_SEARCH_MAX = 100;

/** Destaca a primeira ocorrência do termo no trecho (comparação sem distinção de caixa). */
function highlightExcerpt(excerpt: string, query: string) {
  const at = excerpt.toLowerCase().indexOf(query.toLowerCase());
  if (at < 0) return excerpt;
  return <>{excerpt.slice(0, at)}<mark>{excerpt.slice(at, at + query.length)}</mark>{excerpt.slice(at + query.length)}</>;
}

function HistoricoBusca({ contactId, onOpenMatch }: { contactId: string; onOpenMatch: (conversationId: string, messageId: string) => void }) {
  const [term, setTerm] = useState('');
  const [query, setQuery] = useState('');
  const [retry, setRetry] = useState(0);
  const [search, setSearch] = useState<HistorySearch | null>(null);
  // Espera a digitação parar antes de consultar: nada de requisição a cada tecla.
  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(term.trim()), 350);
    return () => window.clearTimeout(timer);
  }, [term]);
  useEffect(() => {
    const length = Array.from(query).length;
    if (length < HISTORY_SEARCH_MIN || length > HISTORY_SEARCH_MAX) { setSearch(null); return undefined; }
    let active = true;
    setSearch({ status: 'loading' });
    api<{ items: HistoryItem[] }>('GET', `/api/contacts/${contactId}/history?q=${encodeURIComponent(query)}`)
      .then((r) => { if (active) setSearch({ status: 'ready', query, items: r.items }); })
      .catch(() => { if (active) setSearch({ status: 'error' }); });
    return () => { active = false; };
  }, [contactId, query, retry]);
  const tooShort = term.trim().length > 0 && Array.from(term.trim()).length < HISTORY_SEARCH_MIN;
  return (
    <section className="hist-search" aria-label="Buscar no histórico do contato">
      <input type="search" className="hist-search-input" value={term} maxLength={HISTORY_SEARCH_MAX}
        placeholder="Buscar palavra no histórico do contato" aria-label="Buscar palavra no histórico do contato"
        aria-describedby="hist-search-hint" onChange={(e) => setTerm(e.target.value)} />
      <div aria-live="polite">
        {tooShort && <p className="muted small">Digite pelo menos {HISTORY_SEARCH_MIN} caracteres.</p>}
        {search?.status === 'loading' && <p className="muted small">Buscando…</p>}
        {search?.status === 'error' && (
          <p className="notice error" role="alert">Não foi possível buscar no histórico agora. <button type="button" className="secondary-action" onClick={() => setRetry((n) => n + 1)}>Tentar novamente</button></p>
        )}
        {search?.status === 'ready' && search.items.length === 0 && <p className="muted small">Nenhum resultado para “{search.query}”.</p>}
        {search?.status === 'ready' && search.items.length > 0 && (
          <>
            <p className="muted small">{search.items.length} resultado{search.items.length === 1 ? '' : 's'}, do protocolo mais recente ao mais antigo.</p>
            <ul className="plain hist-hits" aria-label={`Resultados para “${search.query}”`}>
              {search.items.map((item) => item.matchedMessage && item.id && (
                // Um protocolo pode ter vários hits: a chave inclui a mensagem, não só o protocolo.
                <li key={`${item.id}:${item.matchedMessage.id}`}>
                  <button type="button" className="hist-hit" onClick={() => onOpenMatch(item.id as string, item.matchedMessage!.id)}>
                    <span className="hist-hit-head"><b>Protocolo</b> <code>{item.id}</code></span>
                    <span className="muted small">{protocolMeta(item)}</span>
                    <span className="muted small">Mensagem de {fmt(item.matchedMessage.createdAt)} · {item.matchedMessage.direction === 'saida' ? 'Enviada' : 'Recebida'}</span>
                    <span className="hist-hit-excerpt">{highlightExcerpt(item.matchedMessage.excerpt, search.query)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
      <p id="hist-search-hint" className="muted small">Clique em um protocolo para ir direto à mensagem na conversa. O identificador exibido é o da conversa: o modelo ainda não tem número curto de protocolo.</p>
    </section>
  );
}

function Historico({ conversationId, contactId, canOpenFlow, onOpenFlow, onOpenMatch, onOpenConversation }: { conversationId: string; contactId: string; canOpenFlow: boolean; onOpenFlow?: (flowId: string) => void; onOpenMatch: (conversationId: string, messageId: string) => void; onOpenConversation: (conversationId: string) => void }) {
  const [tl, setTl] = useState<Array<{ kind: string; label: string; flowId?: string | null; observation?: string | null; actorName: string | null; createdAt: string }>>([]);
  const [hist, setHist] = useState<Array<{ id: string | null; status: string | null; openedAt: string; queueName: string | null; channelName?: string | null; assignedName?: string | null; transferred?: boolean; label?: string }>>([]);
  const [timelineUnavailable, setTimelineUnavailable] = useState(false);
  const [historyUnavailable, setHistoryUnavailable] = useState(false);
  useEffect(() => {
    let active = true;
    setTl([]); setHist([]); setTimelineUnavailable(false); setHistoryUnavailable(false);
    api<{ items: typeof tl }>('GET', `/api/conversations/${conversationId}/timeline`)
      .then((r) => { if (active) setTl(r.items); })
      .catch(() => { if (active) setTimelineUnavailable(true); });
    api<{ items: typeof hist }>('GET', `/api/contacts/${contactId}/history`)
      .then((r) => { if (active) setHist(r.items); })
      .catch(() => { if (active) setHistoryUnavailable(true); });
    return () => { active = false; };
  }, [conversationId, contactId]);
  return (
    <div className="hist">
      <h4>Linha do tempo deste atendimento</h4>
      {timelineUnavailable && <p className="notice error" role="alert">Não foi possível carregar a linha do tempo deste atendimento.</p>}
      <ol className="timeline">
        {tl.map((e, i) => <li key={i}><span>{e.label}</span>{e.flowId && onOpenFlow && canOpenFlow && <> · <button type="button" className="link-button" onClick={() => onOpenFlow(e.flowId!)}>Abrir Flow</button></>}{e.observation&&<p className="muted">Observação: {e.observation}</p>} <span className="muted small">{e.actorName ?? ''} · {fmt(e.createdAt)}</span></li>)}
      </ol>
      <h4>Buscar no histórico</h4>
      <HistoricoBusca contactId={contactId} onOpenMatch={onOpenMatch} />
      <h4>Atendimentos visíveis deste contato</h4>
      {historyUnavailable && <p className="notice error" role="alert">Não foi possível carregar os atendimentos deste contato.</p>}
      <ul className="plain">
        {hist.map((h, i) => h.transferred
          ? <li key={`t${i}`}>{fmt(h.openedAt)} · {h.label}</li>
          : <li key={h.id ?? i}><button type="button" className="hist-index-item" aria-current={h.id === conversationId ? 'true' : undefined}
                onClick={() => onOpenConversation(h.id as string)}>
                <span className="hist-hit-head"><b>Protocolo</b> <code title="Identificador da conversa: o modelo ainda não tem número curto de protocolo">{h.id}</code>{h.id === conversationId && <span className="muted small"> (aberto)</span>}</span>
                <span className="muted small">{protocolMeta(h)}</span>
              </button></li>)}
      </ul>
    </div>
  );
}

function FlowFromConversation({ conversationId, contactName, onClose, onCreated, onOpenExisting }: {
  conversationId: string; contactName: string; onClose: () => void; onCreated: (flowId: string) => void; onOpenExisting: (flowId: string) => void;
}) {
  type Stage = { id: string; name: string; role: string; active: boolean; position: number };
  type Definition = { id: string; kind: 'opportunity' | 'process'; name: string; stages: Stage[] };
  const [definitions, setDefinitions] = useState<Definition[]>([]);
  const [definitionId, setDefinitionId] = useState('');
  const [stageId, setStageId] = useState('');
  const [title, setTitle] = useState(`Flow · ${contactName}`);
  const [value, setValue] = useState('');
  const [date, setDate] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [duplicateId, setDuplicateId] = useState('');
  useEffect(() => {
    api<{definitions: Definition[]}>('GET', '/api/flows/create-options')
      .then((data) => {
        const active = data.definitions.filter((d) => d.stages.some((s) => s.active && s.role === 'open'));
        setDefinitions(active);
        const first = active[0];
        if (first) { setDefinitionId(first.id); setStageId(first.stages.filter((s) => s.active && s.role === 'open').sort((a,b)=>a.position-b.position)[0]?.id ?? ''); }
      })
      .catch((e) => setError(e instanceof ApiError ? e.message : 'Não foi possível carregar os funis.'));
  }, []);
  const definition = definitions.find((d) => d.id === definitionId);
  const stages = (definition?.stages ?? []).filter((s) => s.active && s.role === 'open');
  const chooseDefinition = (id: string) => {
    setDefinitionId(id);
    const next = definitions.find((d) => d.id === id);
    setStageId(next?.stages.filter((s) => s.active && s.role === 'open').sort((a,b)=>a.position-b.position)[0]?.id ?? '');
  };
  const submit = async (e: ReactFormEvent) => {
    e.preventDefault(); setBusy(true); setError(''); setDuplicateId('');
    try {
      const result = await api<{id:string}>('POST', '/api/flows', {
        kind: definition?.kind, definitionId, stageId, title, conversationId,
        ...(value.trim() && definition?.kind === 'opportunity' ? {valueCents: Math.round(Number(value) * 100)} : {}),
        ...(date ? {expectedCloseOn: date} : {}),
      });
      onCreated(result.id);
    } catch (e) {
      if (e instanceof ApiError && e.code === 'duplicate_flow' && typeof e.details?.existingFlowId === 'string') {
        setDuplicateId(e.details.existingFlowId);
        setError('Já existe um Flow aberto deste contato neste funil.');
      } else setError(e instanceof ApiError ? e.message : 'Não foi possível criar o Flow.');
    } finally { setBusy(false); }
  };
  return <div className="modal-backdrop" role="presentation"><form className="card modal" role="dialog" aria-modal="true" aria-labelledby="conversation-flow-title" onSubmit={(e)=>void submit(e)}>
    <h2 id="conversation-flow-title">Criar Flow para {contactName}</h2>
    <label>Tipo e funil<select required value={definitionId} onChange={(e)=>chooseDefinition(e.target.value)}>
      <option value="">Selecione um funil</option>{definitions.map((d)=><option key={d.id} value={d.id}>{d.kind === 'opportunity' ? 'Oportunidade' : 'Processo'} · {d.name}</option>)}
    </select></label>
    <label>Etapa<select required value={stageId} onChange={(e)=>setStageId(e.target.value)} disabled={!stages.length}>
      {stages.map((s)=><option key={s.id} value={s.id}>{s.name}</option>)}
    </select></label>
    <label>Título<input required minLength={3} maxLength={120} value={title} onChange={(e)=>setTitle(e.target.value)} /></label>
    {definition?.kind === 'opportunity' && <label>Valor previsto (R$)<input type="number" min="0" step="0.01" value={value} onChange={(e)=>setValue(e.target.value)} /></label>}
    <label>Data prevista<input type="date" value={date} onChange={(e)=>setDate(e.target.value)} /></label>
    <p className="muted small">O Flow será vinculado ao contato, à empresa e a esta conversa. Em conta nomeada, o gerente será responsável.</p>
    {error && <p className="notice error" role="alert">{error} {duplicateId && <button type="button" className="link-button" onClick={()=>onOpenExisting(duplicateId)}>Abrir Flow existente</button>}</p>}
    {!definitions.length && !error && <p className="muted">Nenhum funil ativo com etapa aberta está configurado.</p>}
    <div className="modal-actions"><button type="button" className="secondary-action" onClick={onClose} disabled={busy}>Cancelar</button><button className="primary" disabled={busy||!definitions.length||!definitionId||!stageId}>{busy?'Criando…':'Criar Flow'}</button></div>
  </form></div>;
}
