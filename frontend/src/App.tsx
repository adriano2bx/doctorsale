import { lazy, Suspense, useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { ApiError, SESSION_EXPIRED_EVENT, api, can, type Me } from './api';
import { Icon, ModuleInProgress, Sidebar, moduleByKey, type IconName, type ModuleKey } from './shell';
import { ActivityNotifications } from './ActivityNotifications';
import { isEvaluationBuild } from './deployment-mode';

// Carrega cada módulo quando o usuário o abre; o shell e login ficam pequenos e rápidos no primeiro acesso.
const Flows = lazy(() => import('./Flows').then((m) => ({ default: m.Flows })));
const Atendimento = lazy(() => import('./Atendimento').then((m) => ({ default: m.Atendimento })));
const Contatos = lazy(() => import('./Contatos').then((m) => ({ default: m.Contatos })));
const Products = lazy(() => import('./Products'));
const ProductStockSettingsPanel = lazy(() => import('./Products').then((m) => ({ default: m.ProductStockSettingsPanel })));
const PaymentRulesSettingsPanel = lazy(() => import('./Products').then((m) => ({ default: m.PaymentRulesSettingsPanel })));
const Acesso = lazy(() => import('./Acesso').then((m) => ({ default: m.Acesso })));
const SobreEmpresa = lazy(() => import('./SobreEmpresa').then((m) => ({ default: m.SobreEmpresa })));
const CanaisAtendimento = lazy(() => import('./CanaisAtendimento').then((m) => ({ default: m.CanaisAtendimento })));
const Tags = lazy(() => import('./Tags').then((m) => ({ default: m.Tags })));
const ContactQualificationSettings = lazy(() => import('./ContactQualificationSettings').then((m) => ({ default: m.ContactQualificationSettings })));
const ActivityTypeSettings = lazy(() => import('./ActivityTypeSettings').then((m) => ({ default: m.ActivityTypeSettings })));
const CloseReasonSettings = lazy(() => import('./CloseReasonSettings').then((m) => ({ default: m.CloseReasonSettings })));
const RequisitionSettings = lazy(() => import('./RequisitionSettings').then((m) => ({ default: m.RequisitionSettings })));
const CentralDisparos = lazy(() => import('./Dispatches').then((m) => ({ default: m.CentralDisparos })));
const ListasInteligentes = lazy(() => import('./Dispatches').then((m) => ({ default: m.ListasInteligentes })));
const InternalChat = lazy(() => import('./InternalChat').then((m) => ({ default: m.InternalChat })));
const Dashboards = lazy(() => import('./Dashboards').then((m) => ({ default: m.Dashboards })));
const MeusEmails = lazy(() => import('./EmailQueue').then((m) => ({ default: m.MeusEmails })));

// A navegação inicia compacta no viewport de referência; o usuário pode expandi-la pelo controle existente.
const COLLAPSE_BELOW_PX = 1600;
const appPathname = () => window.location.pathname.replace(/\/+$/, '') || '/';
// O token no fragment não é enviado em requisições HTTP; removemos o fragmento do histórico ao carregar o app.
const INVITATION_TOKEN = (() => {
  if (typeof window === 'undefined' || appPathname() !== '/convite') return '';
  const value = window.location.hash.slice(1);
  window.history.replaceState(null, '', '/convite');
  return /^[A-Za-z0-9_-]{43}$/.test(value) ? value : '';
})();
// O bearer fica no fragmento (não enviado ao servidor ou referrer) e sai do histórico imediatamente.
const PUBLIC_OFFER_TOKEN = (() => {
  if (typeof window === 'undefined' || appPathname() !== '/oferta') return '';
  const value = window.location.hash.slice(1);
  window.history.replaceState(null, '', '/oferta');
  return /^[A-Za-z0-9_-]{43}$/.test(value) ? value : '';
})();

interface PublicOfferData {
  title: string;
  presentation: string | null;
  validUntil: string;
  channel: string;
  items: Array<{ name: string; priceCents: number; discountPercent: number; offerPriceCents: number; specialCondition: string | null }>;
  totalOfferCents: number;
}

function PublicOffer() {
  const [offer, setOffer] = useState<PublicOfferData | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'unavailable'>('loading');
  useEffect(() => {
    const meta = document.createElement('meta');
    meta.name = 'robots'; meta.content = 'noindex,nofollow'; document.head.appendChild(meta);
    document.title = 'Oferta';
    if (!PUBLIC_OFFER_TOKEN) { setState('unavailable'); return () => meta.remove(); }
    fetch('/api/public/lst/offer', {
      method: 'GET', credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer',
      headers: { Authorization: `Bearer ${PUBLIC_OFFER_TOKEN}` },
    }).then(async (res) => {
      if (!res.ok) throw new Error('unavailable');
      const data = await res.json() as { offer?: PublicOfferData };
      if (!data.offer || !Array.isArray(data.offer.items)) throw new Error('unavailable');
      setOffer(data.offer); setState('ready');
    }).catch(() => setState('unavailable'));
    return () => meta.remove();
  }, []);
  const money = (cents: number) => (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  if (state === 'loading') return <main className="public-offer"><p role="status">Carregando oferta…</p></main>;
  if (state !== 'ready' || !offer) return <main className="public-offer"><h1>Oferta indisponível</h1><p>Este link pode ter expirado ou sido encerrado.</p></main>;
  return <main className="public-offer">
    <article className="public-offer-card">
      <p className="eyebrow">Oferta</p><h1>{offer.title}</h1>
      {offer.presentation && <p>{offer.presentation}</p>}
      <p className="muted">Válida até {offer.validUntil.split('-').reverse().join('/')}</p>
      <ul className="public-offer-items">{offer.items.map((item, index) => <li key={`${item.name}-${index}`}>
        <div><h2>{item.name}</h2>{item.specialCondition && <p>{item.specialCondition}</p>}
          <p className="muted"><s>{money(item.priceCents)}</s> · {item.discountPercent}% de desconto</p></div>
        <strong>{money(item.offerPriceCents)}</strong>
      </li>)}</ul>
      <div className="public-offer-total"><span>Total da oferta</span><strong>{money(offer.totalOfferCents)}</strong></div>
      <p className="small muted">Esta página apresenta os itens e valores publicados. A contratação deve ser combinada diretamente com a empresa.</p>
    </article>
  </main>;
}

type LogoutDisposition = 'manter' | 'devolver_fila' | 'pendentes';
interface LogoutChoice { openConversations: number; otherActiveSessions: number }

// CONV-01: escolha obrigatória ao sair com conversas abertas. "Cancelar" mantém a sessão; Escape também cancela.
// Enviar para pendentes cria pendências privadas "Do agente", sem observação ou envio externo.
function LogoutDispositionDialog({ choice, error, busy, onCancel, onConfirm }: {
  choice: LogoutChoice;
  error: string | null;
  busy: boolean;
  onCancel: () => void;
  onConfirm: (disposition: LogoutDisposition) => void;
}) {
  const [returnFocus] = useState(() => (document.activeElement instanceof HTMLElement ? document.activeElement : null));
  const dialogRef = useRef<HTMLDivElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const plural = choice.openConversations === 1 ? 'conversa aberta' : 'conversas abertas';

  useEffect(() => {
    cancelRef.current?.focus();
    return () => { returnFocus?.focus?.(); };
  }, [returnFocus]);

  const onKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onCancel();
      return;
    }
    if (e.key !== 'Tab') return;
    const items = Array.from(dialogRef.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? []);
    if (items.length === 0) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  };

  return (
    <div className="modal-backdrop" role="presentation">
      <div ref={dialogRef} className="card modal logout-disposition-modal" role="dialog" aria-modal="true"
        aria-labelledby="logout-disposition-title" aria-describedby="logout-disposition-desc" aria-busy={busy || undefined} onKeyDown={onKeyDown}>
        <h2 id="logout-disposition-title">Sair com conversas abertas</h2>
        <p id="logout-disposition-desc">
          Você tem {choice.openConversations} {plural} atribuída{choice.openConversations === 1 ? '' : 's'} a você.
          Escolha o que acontece com elas antes de sair.
        </p>
        {choice.otherActiveSessions > 0 && (
          <p className="muted small">
            Você tem outra sessão ativa, que continua conectada. As conversas pertencem ao seu usuário, então a escolha vale para todas elas.
          </p>
        )}
        <div style={{ display: 'grid', gap: 8, margin: '12px 0' }}>
          <button type="button" className="secondary-action" disabled={busy} onClick={() => onConfirm('manter')}
            style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', textAlign: 'left', gap: 2 }}>
            <b>Manter com o agente</b>
            <span className="muted small">As conversas continuam atribuídas a você quando entrar de novo.</span>
          </button>
          <button type="button" className="secondary-action" disabled={busy} onClick={() => onConfirm('devolver_fila')}
            style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', textAlign: 'left', gap: 2 }}>
            <b>Devolver à fila</b>
            <span className="muted small">As conversas voltam para a fila, sem responsável, e mantêm a fila de origem.</span>
          </button>
          <button type="button" className="secondary-action" disabled={busy} onClick={() => onConfirm('pendentes')}
            style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', textAlign: 'left', gap: 2 }}>
            <b>Enviar para pendentes</b>
            <span className="muted small">Ficam em Pendentes, privadas para você retomar quando entrar novamente.</span>
          </button>
        </div>
        {error && <p className="notice error" role="alert">{error}</p>}
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 12 }}>
          <button ref={cancelRef} type="button" className="ghost" disabled={busy} onClick={onCancel}>Cancelar</button>
        </div>
      </div>
    </div>
  );
}

export function App() {
  const [me, setMe] = useState<Me | null>(null);
  const [checked, setChecked] = useState(false);
  const [moduleKey, setModuleKey] = useState<ModuleKey>('atendimento');
  // Página do Chat interno, fora da lista de módulos. Ao sair, o componente é desmontado e seu estado local é descartado.
  const [chatOpen, setChatOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(() => window.innerWidth < COLLAPSE_BELOW_PX);
  const [logoutError, setLogoutError] = useState<string | null>(null);
  // CONV-01: diálogo de destino das conversas abertas (contagem vinda do servidor).
  const [logoutChoice, setLogoutChoice] = useState<LogoutChoice | null>(null);
  const [logoutChoiceError, setLogoutChoiceError] = useState<string | null>(null);
  const [logoutBusy, setLogoutBusy] = useState(false);
  const [conversationToOpen, setConversationToOpen] = useState<string | null>(null);
  // FLW-12: flow a abrir ao voltar de Atendimento ("Abrir flow").
  const [flowToOpen, setFlowToOpen] = useState<string | null>(null);

  // Encerra a sessão local: volta ao login e descarta o chat interno, diálogos de saída, erros, conversa e flow abertos.
  // O módulo ativo (moduleKey) não é redefinido aqui. Usa apenas setters de estado, por isso é seguro chamar de listeners registrados uma única vez.
  const endSession = () => {
    setChatOpen(false);
    setMe(null);
    setLogoutChoice(null);
    setLogoutChoiceError(null);
    setLogoutError(null);
    setLogoutBusy(false);
    setConversationToOpen(null);
    setFlowToOpen(null);
  };

  useEffect(() => {
    if (appPathname() === '/convite' || appPathname() === '/oferta') {
      setChecked(true);
      return;
    }
    api<Me>('GET', '/api/me')
      .then(setMe)
      .catch(() => setMe(null))
      .finally(() => setChecked(true));
  }, []);

  // 401 em chamada feita por api() ou authFetch() (exceto /api/auth/login) encerra a sessão local, em qualquer tela que use esses helpers.
  // Chamadas com fetch direto, fora desses helpers, não emitem este sinal.
  useEffect(() => {
    const onExpired = () => endSession();
    window.addEventListener(SESSION_EXPIRED_EVENT, onExpired);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, onExpired);
  }, []);

  if (!checked) return <div className="center muted">Carregando…</div>;
  if (appPathname() === '/oferta') return <PublicOffer />;
  if (appPathname() === '/convite') return <InviteAccept onAccepted={(user) => {
    window.history.replaceState(null, '', '/');
    setMe(user);
  }} />;
  if (!me) return <Login onLogin={setMe} />;

  // Recarrega a sessão no servidor: alterações de perfil e escopo aparecem sem novo login.
  const refreshMe = async () => {
    setMe(await api<Me>('GET', '/api/me'));
  };

  // CONV-01: primeiro pedido sem destino; o servidor responde 409 com a contagem de conversas abertas quando há alguma.
  const logout = async () => {
    setLogoutError(null);
    try {
      await api('POST', '/api/auth/logout', {});
      endSession();
    } catch (err) {
      if (err instanceof ApiError && err.status === 409 && err.code === 'logout_disposition_required') {
        setLogoutChoice({
          openConversations: Number(err.details?.openConversations ?? 0),
          otherActiveSessions: Number(err.details?.otherActiveSessions ?? 0),
        });
        return;
      }
      // Sessão já expirada ou revogada: o estado local pode ser limpo.
      if (err instanceof ApiError && err.status === 401) {
        endSession();
        return;
      }
      // Falha transitória: mantém o estado e oferece nova tentativa. Não simula logout.
      setLogoutError('Não foi possível encerrar a sessão agora. Tente novamente.');
    }
  };

  // Falha antes do commit mantém a sessão e o diálogo, com erro visível.
  const confirmLogout = async (disposition: LogoutDisposition) => {
    setLogoutBusy(true);
    setLogoutChoiceError(null);
    try {
      await api('POST', '/api/auth/logout', { disposition });
      setLogoutChoice(null);
      endSession();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setLogoutChoice(null);
        endSession();
        return;
      }
      if (err instanceof ApiError && err.status === 403) {
        setLogoutChoiceError('Seu perfil não permite enviar conversas para pendentes. A sessão e as conversas continuam ativas; escolha outro destino ou cancele.');
      } else {
        setLogoutChoiceError('Não foi possível encerrar a sessão agora. Tente novamente.');
      }
    } finally {
      setLogoutBusy(false);
    }
  };

  // conv.chat controla o item e a montagem do componente; sem a permissão, a área do chat não aparece mesmo se estava aberta.
  const chatAvailable = me.permissions.includes('conv.chat');
  const chatVisible = chatOpen && chatAvailable;
  const current = moduleByKey(moduleKey);
  const initials = me.user.name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();

  const renderModule = () => {
    if (moduleKey === 'atendimento') return <Atendimento me={me} initialConversationId={conversationToOpen} onInitialConversationOpened={() => setConversationToOpen(null)} onOpenFlow={(id) => { setFlowToOpen(id); setModuleKey('flows'); }} />;
    if (moduleKey === 'contatos') return <Contatos me={me} onOpenConversation={(id)=>{setConversationToOpen(id);setModuleKey('atendimento')}} />;
    if (moduleKey === 'produtos') return <Products />;
    if (moduleKey === 'emails') return <MeusEmails me={me} />;
    if (moduleKey === 'listas') return <ListasInteligentes me={me} />;
    if (moduleKey === 'disparos') return <CentralDisparos me={me} />;
    if (moduleKey === 'dashboards') {
      if (me.org.orgType !== 'negocios' || !can(me, 'dashboard.view') || !['dashboard.quick.view', 'dashboard.attendance.view', 'dashboard.sales.view'].some((permission) => can(me, permission))) return null;
      return <Dashboards me={me} />;
    }
    // Flows trata a própria negação (flow.view ausente): mostra "Sem permissão" e não carrega dados.
    if (moduleKey === 'flows') return <Flows key="flows" me={me} initialFlowId={flowToOpen} onInitialFlowOpened={() => setFlowToOpen(null)} onOpenConversation={(id) => { setConversationToOpen(id); setModuleKey('atendimento'); }} />;
    if (moduleKey === 'tasks') return <Flows key="tasks" me={me} taskOnly />;
    if (moduleKey === 'config') return <Configuracoes me={me} onMeChanged={refreshMe} />;
    return <ModuleInProgress module={current} />;
  };

  return (
    <div className={moduleKey === 'dashboards' ? 'shell dashboard-shell' : 'shell'}>
      <Sidebar
        active={chatVisible ? null : moduleKey}
        onSelect={(key) => {
          // Guarda extra: módulo com permissão exigida e ausente nunca é aberto, mesmo que o menu chame onSelect.
          const target = moduleByKey(key);
          if (target.requires && !can(me, target.requires)) return;
          setChatOpen(false);
          setModuleKey(key);
        }}
        collapsed={collapsed}
        onToggle={() => setCollapsed((v) => !v)}
        can={(perm) => can(me, perm)}
        orgType={me.org.orgType}
        chat={chatAvailable ? { active: chatVisible, onSelect: () => setChatOpen(true) } : undefined}
      />
      {/* Área principal: topbar própria ao lado do menu, como na referência. */}
      <div className="main">
        <header className="topbar">
          {/* Como no mockup, a barra superior mostra o nome do módulo em todas as telas, mesmo quando a página tem H1 próprio. */}
          <span className="crumb">{chatVisible ? 'Chat interno' : current.label}</span>
          {isEvaluationBuild && <span className="env-badge">AMBIENTE DE AVALIAÇÃO · DADOS FICTÍCIOS</span>}
          <div className="grow" />
          <span className="muted small org-name">{me.org.name}</span>
          <ActivityNotifications me={me} />
          {me.permissions.includes('conv.message') && <AgentPresence />}
          <div className="me">
            <span className="av" aria-hidden="true">{initials}</span>
            <span className="user">{me.user.name}</span>
          </div>
          <button className="ghost" onClick={logout}>Sair</button>
        </header>
        {logoutError && (
          <p className="notice error" role="alert">
            {logoutError} <button className="ghost" onClick={logout}>Tentar de novo</button>
          </p>
        )}
        {logoutChoice && (
          <LogoutDispositionDialog
            choice={logoutChoice}
            error={logoutChoiceError}
            busy={logoutBusy}
            onCancel={() => { if (!logoutBusy) { setLogoutChoice(null); setLogoutChoiceError(null); } }}
            onConfirm={(disposition) => void confirmLogout(disposition)}
          />
        )}
        <main className="view" aria-label={chatVisible ? 'Chat interno' : current.label}>
          <Suspense fallback={<div className="center muted" role="status">Carregando módulo…</div>}>
            {chatVisible ? (
              <div className="chat-host">
                <InternalChat me={me} onSessionExpired={endSession} />
              </div>
            ) : renderModule()}
          </Suspense>
        </main>
      </div>
    </div>
  );
}

type PresenceState = { availability: 'available' | 'paused' | 'offline'; pause_reason: string | null; pause_started_at: string | null };

function AgentPresence() {
  const [state, setState] = useState<PresenceState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [pauseDraft, setPauseDraft] = useState<string | null>(null);
  const [clock, setClock] = useState(Date.now());
  useEffect(() => { api<PresenceState>('GET', '/api/me/presence').then(setState).catch(() => setError('Disponibilidade indisponível')); }, []);
  useEffect(() => {
    if (state?.availability !== 'paused' || !state.pause_started_at) return;
    const timer = window.setInterval(() => setClock(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [state?.availability, state?.pause_started_at]);
  const change = async (availability: 'available' | 'paused', pauseReason?: string) => {
    setBusy(true); setError('');
    try {
      const next = await api<PresenceState>('PUT', '/api/me/presence', { availability, ...(pauseReason !== undefined ? { pauseReason } : {}) });
      setState(next); setPauseDraft(null);
    } catch (e) { setError(e instanceof ApiError ? e.message : 'Não foi possível alterar a disponibilidade.'); }
    finally { setBusy(false); }
  };
  const pauseSeconds = state?.availability === 'paused' && state.pause_started_at
    ? Math.max(0, Math.floor((clock - Date.parse(state.pause_started_at)) / 1000)) : null;
  const pauseClock = pauseSeconds === null ? '' : `${String(Math.floor(pauseSeconds / 3600)).padStart(2, '0')}:${String(Math.floor((pauseSeconds % 3600) / 60)).padStart(2, '0')}:${String(pauseSeconds % 60).padStart(2, '0')}`;
  return <div className="presence-wrap" title={state?.pause_reason || 'Disponibilidade para distribuição'}>
    <label className="presence-control"><span className={`presence-dot ${state?.availability ?? 'offline'}`} aria-hidden="true" />
      <select aria-label="Disponibilidade" value={state?.availability ?? 'offline'} disabled={busy || !state || state.availability === 'offline'}
        onChange={e => e.target.value === 'paused' ? setPauseDraft('') : void change('available')}>
        <option value="available">Disponível</option><option value="paused">Em pausa</option><option value="offline">Offline</option>
      </select>
    </label>
    {pauseClock && <span className="pause-timer" aria-label={`Tempo em pausa ${pauseClock}`} title={state?.pause_reason ?? undefined}>Pausa · {pauseClock}</span>}
    {pauseDraft !== null && <form className="presence-pause" onSubmit={e => { e.preventDefault(); if (pauseDraft.trim().length >= 3) void change('paused', pauseDraft.trim()); }}>
      <label>Motivo da pausa<input autoFocus minLength={3} maxLength={80} required value={pauseDraft} onChange={e => setPauseDraft(e.target.value)} /></label>
      {error && <span className="error small" role="alert">{error}</span>}
      <div className="row"><button type="button" className="ghost" onClick={() => { setPauseDraft(null); setError(''); }}>Cancelar</button><button className="primary" disabled={busy || pauseDraft.trim().length < 3}>Confirmar pausa</button></div>
    </form>}
    {error && pauseDraft === null && <span className="sr-only" role="status">{error}</span>}
  </div>;
}

type ConfigSection = 'empresa' | 'acesso' | 'canais' | 'tags' | 'contactLists' | 'activityTypes' | 'produtosEstoque' | 'paymentRules' | 'closeReasons' | 'requisicao';

interface ConfigNavItem {
  id: string;
  label: string;
  icon: IconName;
  section?: ConfigSection;
  /** Item sem seção em Configurações, mas com tela funcional no menu principal (mesma permissão do menu em `requires`). */
  mainMenu?: boolean;
  progress: 'in-progress' | 'pending';
  stateLabel: string;
  requires?: string;
}

const CONFIG_GROUPS: Array<{ label: string; items: ConfigNavItem[] }> = [
  { label: 'Começar', items: [{ id: 'start', label: 'Primeiros passos', icon: 'spark', progress: 'pending', stateLabel: 'Pendente' }] },
  { label: 'Organização', items: [
    { id: 'empresa', label: 'Sobre a Empresa', icon: 'box', section: 'empresa', progress: 'in-progress', stateLabel: 'Em andamento; decisão sobre unidade pendente' },
    { id: 'acesso', label: 'Usuários e Acesso', icon: 'contact', section: 'acesso', progress: 'in-progress', stateLabel: 'Parcial; identidade e acesso ainda pendentes' },
  ] },
    { label: 'Canais e atendimento', items: [
    { id: 'canais', label: 'Canais', icon: 'mail', section: 'canais', progress: 'in-progress', stateLabel: 'Configuração local simulada; provedores externos desconectados' },
    { id: 'atendimento', label: 'Atendimento', icon: 'msgs', mainMenu: true, progress: 'in-progress', stateLabel: 'Tela de atendimento disponível no menu principal; configuração de filas, distribuição e horários ainda sem seção aqui' },
    { id: 'closeReasons', label: 'Motivos de encerramento', icon: 'msgs', section: 'closeReasons', progress: 'in-progress', stateLabel: 'Catálogo da organização' },
    { id: 'templates', label: 'Templates e mensagens', icon: 'mail', progress: 'pending', stateLabel: 'Em construção' },
    { id: 'tags', label: 'Tags', icon: 'spark', section: 'tags', progress: 'in-progress', stateLabel: 'Catálogo da organização; aplicação por tipo pendente' },
  ] },
  { label: 'Cadastros', items: [
    { id: 'contactLists', label: 'Listas de contatos', icon: 'contact', section: 'contactLists', progress: 'in-progress', stateLabel: 'Listas por organização; prazo automático de status pendente' },
    { id: 'contatos', label: 'Contatos e Empresas', icon: 'contact', mainMenu: true, progress: 'in-progress', stateLabel: 'Tela disponível no menu principal; configurações de cadastro ainda sem seção aqui' },
    { id: 'produtosEstoque', label: 'Produtos e Serviços', icon: 'box', section: 'produtosEstoque', progress: 'in-progress', stateLabel: 'Estoque e vagas configuráveis; baixa automática por pedido e ERP pendentes' },
    { id: 'paymentRules', label: 'Regras de pagamento', icon: 'box', section: 'paymentRules', requires: 'products.payment.manage', progress: 'in-progress', stateLabel: 'Regras internas; sem cobrança ou integração externa' },
    { id: 'activityTypes', label: 'Atividades', icon: 'flows', section: 'activityTypes', progress: 'in-progress', stateLabel: 'Catálogo da organização; execução e agenda em construção' },
    { id: 'requisicao', label: 'Requisição e Orçamento', icon: 'chart', section: 'requisicao', requires: 'flow.config.manage', progress: 'in-progress', stateLabel: 'Categorias cadastradas; criação e envio de orçamento pendentes' },
  ] },
  { label: 'Vendas e agenda', items: [
    { id: 'flows', label: 'Flows', icon: 'flows', mainMenu: true, requires: 'flow.view', progress: 'in-progress', stateLabel: 'Tela disponível no menu principal, com lacunas documentadas; configurações de Flow ainda sem seção aqui' },
    { id: 'agendas', label: 'Agendas', icon: 'cal', progress: 'pending', stateLabel: 'Em construção' },
    { id: 'disparos', label: 'Central de Disparos', icon: 'mega', mainMenu: true, requires: 'dsp.view', progress: 'in-progress', stateLabel: 'Tela disponível no menu principal; configurações de disparo pendentes' },
  ] },
  { label: 'Avançado', items: [
    { id: 'copilot', label: 'Copilot e IA', icon: 'spark', progress: 'pending', stateLabel: 'Em construção' },
    { id: 'integracoes', label: 'Integrações', icon: 'gear', progress: 'pending', stateLabel: 'Em construção' },
    { id: 'seguranca', label: 'Segurança e auditoria', icon: 'contact', progress: 'pending', stateLabel: 'Em construção' },
  ] },
];

type ConfigStatus = 'partial' | 'menu' | 'soon' | 'denied';
// Texto do selo e significado, usados no selo, na legenda e no nome acessível de cada item.
const CONFIG_STATUS: Record<ConfigStatus, { chip: string; meaning: string }> = {
  partial: { chip: 'Parcial', meaning: 'seção disponível aqui, com pendências' },
  menu: { chip: 'Menu principal', meaning: 'tela disponível no menu principal, sem seção nesta página' },
  soon: { chip: 'Em breve', meaning: 'sem tela nesta versão' },
  denied: { chip: 'Sem acesso', meaning: 'depende de permissão do seu perfil' },
};

/** Configurações: telas locais disponíveis incluem Empresa, Acesso, Canais e catálogos; módulos sem seção continuam em construção. */
function Configuracoes({ me, onMeChanged }: { me: Me; onMeChanged: () => Promise<void> }) {
  const [section, setSection] = useState<ConfigSection>('empresa');
  // Item cujo detalhe foi revelado por clique/toque (itens sem seção). Foco e ponteiro revelam pelo CSS.
  const [revealed, setRevealed] = useState<string | null>(null);
  return (
    <div className="cfg">
      <nav className="cfg-nav" aria-label="Seções de Configurações">
        <ul className="cfg-legend" aria-label="Legenda dos status">
          {(Object.keys(CONFIG_STATUS) as ConfigStatus[]).map((key) => (
            <li key={key}><span className={`cfg-status ${key}`}>{CONFIG_STATUS[key].chip}</span> {CONFIG_STATUS[key].meaning}</li>
          ))}
        </ul>
        {CONFIG_GROUPS.map((group) => (
          <div className="cfg-group-wrap" key={group.label}>
            <h2 className="cfg-group">{group.label}</h2>
            {group.items.filter((item) => item.id !== 'requisicao' || me.org.orgType === 'negocios').map((item) => {
              const stateLabel = item.id === 'canais' && !isEvaluationBuild
                ? 'Consulte o status dos provedores nesta seção'
                : item.stateLabel;
              // Quatro estados: sem permissão do perfil (avaliado primeiro, inclusive para itens do menu principal),
              // seção disponível com pendências, tela no menu principal e sem tela nesta versão.
              const status: ConfigStatus = item.requires && !can(me, item.requires)
                ? 'denied'
                : !item.section ? (item.mainMenu ? 'menu' : 'soon') : 'partial';
              const blocked = status !== 'partial';
              // Sem acesso, o detalhe não afirma que a tela está disponível para o usuário.
              const detail = status === 'denied'
                ? (item.mainMenu ? 'Seu perfil não tem permissão para abrir esta tela no menu principal.' : 'Seu perfil não tem permissão para abrir esta seção.')
                : stateLabel;
              const active = section === item.section;
              const detailId = `cfg-detail-${item.id}`;
              const cls = ['cfg-item', active ? 'active' : '', revealed === item.id ? 'revealed' : ''].filter(Boolean).join(' ');
              // Itens bloqueados continuam focáveis (aria-disabled) para que o detalhe seja lido por teclado e leitor de tela; o clique só revela o motivo.
              return (
              <button key={item.id} type="button" className={cls}
                aria-current={active ? 'page' : undefined}
                aria-disabled={blocked || undefined}
                aria-label={`${item.label} · ${CONFIG_STATUS[status].chip}`} aria-describedby={detailId} title={detail}
                onClick={() => {
                  if (blocked || !item.section) { setRevealed((v) => (v === item.id ? null : item.id)); return; }
                  setRevealed(null);
                  setSection(item.section);
                }}>
                <Icon name={item.icon} size={16} />
                <span className="cfg-label">{item.label}</span>
                <span className={`cfg-status ${status}`} aria-hidden="true">{CONFIG_STATUS[status].chip}</span>
                <span className="cfg-detail" id={detailId}>{CONFIG_STATUS[status].meaning[0].toUpperCase() + CONFIG_STATUS[status].meaning.slice(1)}. {detail}</span>
              </button>
              );
            })}
          </div>
        ))}
      </nav>
      <div className="cfg-body">
        <header className="cfg-page-head">
          <span className="cfg-page-icon"><Icon name="gear" size={20} /></span>
          <div>
            <h1>Configurações</h1>
            <p>As seções seguem a ordem de implantação. Ao focar, apontar ou tocar em um item, o menu mostra o status e o que está pendente.</p>
          </div>
        </header>
        {section === 'empresa' && <SobreEmpresa me={me} onMeChanged={onMeChanged} />}
        {section === 'acesso' && <Acesso me={me} onMeChanged={onMeChanged} />}
        {section === 'canais' && <CanaisAtendimento me={me} />}
        {section === 'tags' && <Tags me={me} />}
        {section === 'contactLists' && <ContactQualificationSettings me={me} />}
        {section === 'activityTypes' && <ActivityTypeSettings me={me} />}
        {section === 'closeReasons' && <CloseReasonSettings me={me} />}
        {section === 'produtosEstoque' && <ProductStockSettingsPanel permissions={me.permissions} />}
        {section === 'paymentRules' && <PaymentRulesSettingsPanel />}
        {section === 'requisicao' && <RequisitionSettings me={me} />}
      </div>
    </div>
  );
}

function InviteAccept({ onAccepted }: { onAccepted: (me: Me) => void }) {
  const token = INVITATION_TOKEN;
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(token ? null : 'Link de convite inválido. Solicite um novo convite ao administrador.');
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!token) { setError('Link de convite inválido ou expirado.'); return; }
    if (password.length < 16 || password.length > 200) { setError('A senha deve ter de 16 a 200 caracteres.'); return; }
    if (password !== confirm) { setError('As senhas não coincidem.'); return; }
    setBusy(true);
    try {
      const user = await api<Me>('POST', '/api/auth/invitations/redeem', { token, password });
      setPassword(''); setConfirm(''); onAccepted(user);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Não foi possível aceitar o convite. Tente novamente.');
    } finally { setBusy(false); }
  };

  return (
    <div className="login-wrap">
      <form className="card login" onSubmit={(e) => void submit(e)}>
        <div className="brand big">DoctorSale</div>
        <h1>Aceitar convite</h1>
        <p>Defina uma senha pessoal para ativar sua conta. Use uma senha exclusiva com pelo menos 16 caracteres.</p>
        <label>Senha nova
          <input type="password" autoComplete="new-password" minLength={16} maxLength={200} value={password} onChange={(e) => setPassword(e.target.value)} required />
        </label>
        <label>Confirme a senha
          <input type="password" autoComplete="new-password" minLength={16} maxLength={200} value={confirm} onChange={(e) => setConfirm(e.target.value)} required />
        </label>
        {error && <p className="notice error" role="alert">{error}</p>}
        <button className="primary" disabled={busy || !token}>{busy ? 'Ativando…' : 'Ativar conta'}</button>
      </form>
    </div>
  );
}

function Login({ onLogin }: { onLogin: (me: Me) => void }) {
  const [orgSlug, setOrgSlug] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api('POST', '/api/auth/login', { orgSlug, email, password });
      setPassword('');
      // Confirma a sessão consultando /api/me, a mesma forma usada no carregamento inicial.
      onLogin(await api<Me>('GET', '/api/me'));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Não foi possível entrar.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="login-wrap">
      <form className="card login" onSubmit={submit}>
        <div className="brand big">DoctorSale</div>
        {isEvaluationBuild && <p className="env-badge">AMBIENTE DE AVALIAÇÃO · DADOS FICTÍCIOS</p>}
        <label>Código da organização
          <input value={orgSlug} onChange={(e) => setOrgSlug(e.target.value)} autoComplete="organization" required />
        </label>
        <label>E-mail
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" required />
        </label>
        <label>Senha
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="primary" disabled={busy}>{busy ? 'Entrando…' : 'Entrar'}</button>
        {isEvaluationBuild && <p className="muted small">Use somente dados fictícios nesta avaliação.</p>}
      </form>
    </div>
  );
}
