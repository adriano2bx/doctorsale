import { useEffect, useRef, useState, type FocusEvent, type MouseEvent, type ReactNode } from 'react';
import { can, type Me } from './api';
import { isEvaluationBuild } from './deployment-mode';

/*
 * Estrutura de 3 zonas observada na referência visual (menu lateral, área de trabalho e painel contextual).
 * Módulos sem implementação no MVP local aparecem como navegação demonstrativa, sem tela funcional,
 * sem dados e sem chamadas ao backend. Eles não promovem requisitos a aprovados.
 */

export type ModuleKey =
  | 'atendimento'
  | 'contatos'
  | 'produtos'
  | 'listas'
  | 'flows'
  | 'tasks'
  | 'emails'
  | 'agenda'
  | 'disparos'
  | 'dashboards'
  | 'config';

export type IconName =
  | 'msgs'
  | 'contact'
  | 'box'
  | 'spark'
  | 'flows'
  | 'checks'
  | 'mail'
  | 'cal'
  | 'mega'
  | 'chart'
  | 'gear'
  | 'search'
  | 'bell'
  | 'chevron-left'
  | 'chevron-right'
  | 'tool'
  | 'folder'
  | 'card'
  | 'tag'
  | 'calc'
  | 'alert'
  | 'pause';

export interface ModuleDef {
  key: ModuleKey;
  label: string;
  icon: IconName;
  /** true = tela funcional do MVP local; false = navegação demonstrativa (em construção). */
  implemented: boolean;
  /** Permissão necessária para abrir o módulo. Sem ela, o item aparece desabilitado e nenhum dado é carregado. */
  requires?: string;
}

// Ordem e nomes seguem o menu da referência. A Caixa de Correio foi removida pela especificação: e-mail fica em 'Meus E-mails' (sem tela).
export const MODULES: ModuleDef[] = [
  { key: 'atendimento', label: 'Conversas & Atendimentos', icon: 'msgs', implemented: true },
  { key: 'contatos', label: 'Contatos & Empresas', icon: 'contact', implemented: true },
  { key: 'produtos', label: 'Produtos e Serviços', icon: 'box', implemented: true },
  { key: 'listas', label: 'Listas Inteligentes', icon: 'spark', implemented: true, requires: 'lst.view' },
  { key: 'flows', label: 'Flows', icon: 'flows', implemented: true, requires: 'flow.view' },
  { key: 'tasks', label: 'Minhas Tarefas', icon: 'checks', implemented: true },
  { key: 'emails', label: 'Meus E-mails', icon: 'mail', implemented: true, requires: 'conv.view' },
  { key: 'agenda', label: 'Agenda de Serviços', icon: 'cal', implemented: false },
  { key: 'disparos', label: 'Central de Disparos', icon: 'mega', implemented: true, requires: 'dsp.view' },
  { key: 'dashboards', label: 'Dashboards', icon: 'chart', implemented: true, requires: 'dashboard.view' },
  { key: 'config', label: 'Configurações', icon: 'gear', implemented: true },
];

export const moduleByKey = (key: ModuleKey): ModuleDef => MODULES.find((m) => m.key === key) ?? MODULES[0];

const ICON_CONTENT: Record<IconName, ReactNode> = {
  msgs: (
    <>
      <path d="M14 9a2 2 0 0 1-2 2H6l-4 4V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2z" />
      <path d="M18 9h2a2 2 0 0 1 2 2v11l-4-4h-6a2 2 0 0 1-2-2v-1" />
    </>
  ),
  contact: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <circle cx="9" cy="11" r="2.5" />
      <path d="M15 9h3M15 13h3M5.5 17c.6-1.6 2-2.5 3.5-2.5s2.9.9 3.5 2.5" />
    </>
  ),
  box: <path d="M21 8l-9-5-9 5v8l9 5 9-5zM3 8l9 5 9-5M12 13v8" />,
  spark: (
    <>
      <path d="m12 3 1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z" />
      <path d="M19 3v4M17 5h4M5 17v4M3 19h4" />
    </>
  ),
  flows: (
    <>
      <rect x="3" y="3" width="6" height="6" rx="1.5" />
      <rect x="15" y="3" width="6" height="6" rx="1.5" />
      <rect x="9" y="15" width="6" height="6" rx="1.5" />
      <path d="M6 9v2a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V9M12 13v2" />
    </>
  ),
  checks: (
    <>
      <rect x="4" y="4" width="6" height="6" rx="1" />
      <path d="M6.5 8l1 1 2-2" />
      <rect x="14" y="4" width="6" height="6" rx="1" />
      <path d="M16.5 8l1 1 2-2" />
      <rect x="4" y="14" width="6" height="6" rx="1" />
      <path d="M6.5 18l1 1 2-2" />
      <rect x="14" y="14" width="6" height="6" rx="1" />
      <path d="M16.5 18l1 1 2-2" />
    </>
  ),
  mail: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="m3 7 9 6 9-6" />
    </>
  ),
  cal: (
    <>
      <rect x="3" y="4" width="18" height="18" rx="2" />
      <path d="M16 2v4M8 2v4M3 10h18" />
    </>
  ),
  mega: (
    <>
      <path d="m3 11 18-5v12L3 14v-3z" />
      <path d="M11.6 16.8a3 3 0 1 1-5.8-1.6" />
    </>
  ),
  chart: <path d="M3 3v18h18M7 15v-4M12 15V7M17 15v-6" />,
  gear: (
    <>
      <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></>,
  bell: <><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" /><path d="M10 21h4" /></>,
  'chevron-left': <path d="m15 18-6-6 6-6" />,
  'chevron-right': <path d="m9 18 6-6-6-6" />,
  // Ícones das abas de Produtos e Serviços, no mesmo traço do conjunto acima.
  tool: <path d="M14.7 6.3a4 4 0 0 0-5.4 5.2L3 17.8V21h3.2l6.3-6.3a4 4 0 0 0 5.2-5.4l-2.6 2.6-2.4-.6-.6-2.4z" />,
  folder: <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />,
  card: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M3 10h18M7 15h4" /></>,
  tag: <><path d="M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9z" /><circle cx="7.5" cy="7.5" r="1.5" /></>,
  calc: <><rect x="5" y="3" width="14" height="18" rx="2" /><path d="M8 7h8M8 12h.01M12 12h.01M16 12h.01M8 16h.01M12 16h.01M16 16h.01" /></>,
  // Indicadores de Produtos (mockup: warn e pause): alerta para estoque/vagas baixas e pausa para descontinuados.
  alert: <><path d="M10.3 3.9 2.4 18a2 2 0 0 0 1.7 3h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" /><path d="M12 9v4M12 17h.01" /></>,
  pause: <><circle cx="12" cy="12" r="9" /><path d="M10 9v6M14 9v6" /></>,
};

export function Icon({ name, size = 19 }: { name: IconName; size?: number }) {
  return (
    <svg className="ic" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      {ICON_CONTENT[name]}
    </svg>
  );
}

/**
 * Menu lateral. `active` é null quando outra área (ex.: Chat interno) está aberta.
 * `chat` é opcional: presente só quando o usuário tem conv.chat; fica fora do menu principal, antes do rodapé (MK-94).
 */
export function Sidebar({ active, onSelect, collapsed, onToggle, chat, can, orgType }: {
  active: ModuleKey | null;
  onSelect: (key: ModuleKey) => void;
  collapsed: boolean;
  onToggle: () => void;
  chat?: { active: boolean; onSelect: () => void };
  /** Verifica uma permissão da sessão. Usado para módulos com `requires`. */
  can: (perm: string) => boolean;
  orgType: string;
}) {
  // Rótulo visível do menu recolhido: aparece ao passar o mouse ou focar pelo teclado. O nome acessível continua no aria-label.
  // Posição fixa para não ser cortado pela rolagem da lista. Esc dispensa o rótulo sem mover o foco, e o ponteiro pode
  // passar do botão para o rótulo sem que ele suma (WCAG 1.4.13). No layout horizontal (≤760 px, inclusive zoom alto)
  // não há rótulo flutuante: o texto do item aparece junto do ícone.
  const [tip, setTip] = useState<{ text: string; top: number } | null>(null);
  const [horizontal, setHorizontal] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.('(max-width: 760px)').matches);
  const hideTimer = useRef<number | null>(null);
  const cancelHide = () => { if (hideTimer.current !== null) { window.clearTimeout(hideTimer.current); hideTimer.current = null; } };
  const hideTip = () => { cancelHide(); setTip(null); };
  const hideTipSoon = () => { cancelHide(); hideTimer.current = window.setTimeout(() => { hideTimer.current = null; setTip(null); }, 200); };
  const showTip = (e: MouseEvent<HTMLButtonElement> | FocusEvent<HTMLButtonElement>) => {
    const text = e.currentTarget.dataset.tip;
    if (!collapsed || horizontal || !text) return;
    cancelHide();
    const r = e.currentTarget.getBoundingClientRect();
    setTip({ text, top: r.top + r.height / 2 });
  };
  const tipHandlers = { onMouseEnter: showTip, onFocus: showTip, onMouseLeave: hideTipSoon, onBlur: hideTip };
  useEffect(() => {
    const mq = window.matchMedia?.('(max-width: 760px)');
    if (!mq) return;
    const onChange = () => { setHorizontal(mq.matches); if (mq.matches) setTip(null); };
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);
  useEffect(() => {
    if (!tip) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') hideTip(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [tip]);
  useEffect(() => () => cancelHide(), []);
  // Faixa horizontal: o item ativo fica inteiro na área visível da faixa (rolagem só da lista, sem mover a página).
  const listRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const list = listRef.current;
    if (!horizontal || !list) return;
    const item = list.querySelector<HTMLElement>('.nav.active');
    if (!item) return;
    const lr = list.getBoundingClientRect();
    const ir = item.getBoundingClientRect();
    if (ir.left < lr.left) list.scrollLeft -= lr.left - ir.left + 6;
    else if (ir.right > lr.right) list.scrollLeft += ir.right - lr.right + 6;
  }, [active, horizontal]);
  const showFloatingTip = collapsed && !horizontal && tip;
  return (
    <aside className={collapsed ? 'sb min' : 'sb'} aria-label="Menu lateral">
      {showFloatingTip && <span className="sb-tip" aria-hidden="true" style={{ top: showFloatingTip.top }}
        onMouseEnter={cancelHide} onMouseLeave={hideTip}>{showFloatingTip.text}</span>}
      <div className="sb-head">
        <div className="logo" aria-hidden="true">D</div>
        <span className="brand">doctor<b>sale</b></span>
        <button className="sb-tog" onClick={() => { hideTip(); onToggle(); }} aria-expanded={!collapsed}
          aria-label={collapsed ? 'Expandir menu' : 'Recolher menu'} title={collapsed ? 'Expandir menu' : 'Recolher menu'}>
          <Icon name={collapsed ? 'chevron-right' : 'chevron-left'} size={16} />
        </button>
      </div>
      {/* Rolar a lista fecha o rótulo flutuante, que tem posição fixa e deixaria de corresponder ao item. */}
      <nav className="nav-list" aria-label="Módulos" ref={listRef} onScroll={tip ? hideTip : undefined}>
        {MODULES.filter((m) => m.key !== 'dashboards' || orgType === 'negocios' && can('dashboard.view') && ['dashboard.quick.view', 'dashboard.attendance.view', 'dashboard.sales.view'].some((permission) => can(permission))).map((m) => {
          const isActive = m.key === active;
          const blocked = !!m.requires && !can(m.requires);
          const cls = ['nav', isActive ? 'active' : '', m.implemented ? '' : 'soon'].filter(Boolean).join(' ');
          if (blocked) {
            return (
              // aria-disabled (sem disabled nativo): o item continua focável, com nome, title e rótulo flutuante legíveis pelo teclado.
              // O clique é bloqueado aqui e a navegação também é recusada em App (onSelect) sem a permissão.
              <button key={m.key} type="button" className={cls} aria-disabled="true" data-tip={`${m.label} · sem permissão`} {...tipHandlers}
                onClick={(e) => { e.preventDefault(); e.stopPropagation(); }}
                title={`${m.label} (sem permissão para este módulo)`}
                aria-label={`${m.label} (sem permissão para este módulo)`}>
                <span className="nav-ic">
                  <Icon name={m.icon} />
                  {/* Indicador de bloqueio: decorativo (o nome acessível do botão já informa o motivo). */}
                  <span className="nav-lock" aria-hidden="true">
                    <svg viewBox="0 0 16 16" width="10" height="10" focusable="false">
                      <rect x="3" y="7" width="10" height="7" rx="1.5" fill="currentColor" />
                      <path d="M5 7V5a3 3 0 0 1 6 0v2" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                    </svg>
                  </span>
                </span>
                <span className="nav-t" style={{ whiteSpace: 'normal', overflowWrap: 'anywhere' }}>
                  <span>{m.label}</span>
                  <small>Sem permissão</small>
                </span>
              </button>
            );
          }
          return (
            <button key={m.key} className={cls} onClick={() => onSelect(m.key)}
              aria-current={isActive ? 'page' : undefined} data-tip={m.implemented ? m.label : `${m.label} · em construção`} {...tipHandlers}
              title={m.implemented ? m.label : `${m.label} (em construção)`}
              aria-label={m.implemented ? m.label : `${m.label} (em construção, sem tela funcional)`}>
              <Icon name={m.icon} />
              <span className="nav-t" style={{ whiteSpace: 'normal', overflowWrap: 'anywhere' }}>
                <span>{m.label}</span>
                {!m.implemented && <small>{m.key === 'agenda' ? 'Em validação · FLW-20' : 'Em construção'}</small>}
              </span>
            </button>
          );
        })}
      </nav>
      {chat && (
        <div className="sb-chat">
          <button type="button" className={chat.active ? 'nav active' : 'nav'} onClick={chat.onSelect}
            aria-current={chat.active ? 'page' : undefined} title="Chat interno" aria-label="Chat interno" data-tip="Chat interno" {...tipHandlers}>
            <Icon name="msgs" />
            <span className="nav-t"><span>Chat interno</span></span>
          </button>
        </div>
      )}
      {isEvaluationBuild && <div className="sb-foot"><span>Navegação demonstrativa · dados fictícios</span></div>}
    </aside>
  );
}

/** Tela de módulo ainda não implementado: explícita, sem dados e sem ações. */
export function ModuleInProgress({ module }: { module: ModuleDef }) {
  const agendaValidation = module.key === 'agenda';
  return (
    <section className="card wip" aria-labelledby="wip-title">
      <span className="badge warn">{agendaValidation ? 'Em validação · FLW-20' : 'Em construção'}</span>
      <h2 id="wip-title">{module.label}</h2>
      <p>
        {agendaValidation
          ? 'Minhas agendas (FLW-20) está em validação. Agenda de Serviços não está disponível nesta versão; nenhum dado ou ação de agenda é carregado.'
          : 'Este módulo ainda não está disponível nesta versão. Nenhum dado é exibido nem alterado nesta seção.'}
      </p>
    </section>
  );
}


/**
 * Estado vazio padronizado: ícone do shell, título curto e orientação. Não exibe dados nem registros de exemplo.
 * `tone="loading"` mostra um indicador de carregamento acessível (role=status); os demais estados são estáticos.
 */
export function EmptyState({ icon, title, titleClassName, children, action, tone = 'empty', compact = false }: {
  icon?: IconName;
  title: string;
  /** Classe extra no título, para manter seletores já usados pela tela (ex.: `empty`). */
  titleClassName?: string;
  children?: ReactNode;
  action?: ReactNode;
  tone?: 'empty' | 'idle' | 'loading';
  compact?: boolean;
}) {
  const cls = ['empty-state', tone !== 'empty' ? tone : '', compact ? 'compact' : ''].filter(Boolean).join(' ');
  return (
    <div className={cls} role={tone === 'loading' ? 'status' : undefined}>
      {tone === 'loading'
        ? <span className="empty-state-spin" aria-hidden="true" />
        : icon && <span className="empty-state-ic" aria-hidden="true"><Icon name={icon} size={compact ? 18 : 22} /></span>}
      <p className={titleClassName ? `empty-state-title ${titleClassName}` : 'empty-state-title'}>{title}</p>
      {children && <p className="empty-state-text">{children}</p>}
      {action && <div className="empty-state-action">{action}</div>}
    </div>
  );
}

// Permissões consultadas por cada tela implementada. Apenas exibição: o controle continua nas telas.
const SCREEN_PERMISSIONS: Partial<Record<ModuleKey, Array<[string, string]>>> = {
  atendimento: [
    ['conv.accept', 'Aceitar conversas'],
    ['conv.message', 'Enviar mensagens'],
    ['conv.simulate', 'Simular entrada de canal'],
    ['conv.close', 'Encerrar atendimento'],
    ['requisition.write', 'Editar requisição'],
  ],
  contatos: [
    ['contact.write', 'Cadastrar e editar contatos'],
    ['contact.sensitive.read', 'Consultar dados sensíveis'],
  ],
};

/*
 * Sessão, escopo e permissões da tela. Não é mais uma coluna fixa do shell: aparece no estado ocioso
 * do painel de detalhes do próprio módulo, onde a referência coloca o contexto.
 */
export function ScopeInfo({ me, moduleKey }: { me: Me; moduleKey: ModuleKey }) {
  // A simulação de canal só existe em avaliação com o canal simulado ligado no servidor (/api/me features).
  // Fora disso a linha não aparece: a permissão do perfil não torna a ação disponível neste ambiente.
  const simulationAvailable = isEvaluationBuild && me.features.simulatedChannel;
  const perms = (SCREEN_PERMISSIONS[moduleKey] ?? []).filter(([perm]) => perm !== 'conv.simulate' || simulationAvailable);
  return (
    <div className="scope-info">
      <section>
        <h4>Sessão</h4>
        <dl className="ctx-kv">
          <dt>Organização</dt><dd>{me.org.name}</dd>
          <dt>Perfil</dt><dd>{me.user.profile.name}</dd>
        </dl>
      </section>
      {moduleKey === 'atendimento' && (
        <section>
          <h4>Escopo</h4>
          <p className="small muted">Canais</p>
          <ul className="plain small">
            {me.scope.channels.length === 0 && <li className="muted">Nenhum canal no escopo.</li>}
            {me.scope.channels.map((c) => <li key={c.id}>{c.name}</li>)}
          </ul>
          <p className="small muted">Filas</p>
          <ul className="plain small">
            {me.scope.queues.length === 0 && <li className="muted">Nenhuma fila no escopo.</li>}
            {me.scope.queues.map((q) => <li key={q.id}>{q.name}</li>)}
          </ul>
        </section>
      )}
      <section>
        <h4>Permissões nesta tela</h4>
        <ul className="plain">
          {perms.map(([perm, label]) => {
            const allowed = can(me, perm);
            return (
              <li key={perm} className="perm">
                <span className="small">{label}</span>
                <span className={allowed ? 'badge ok' : 'badge'}>{allowed ? 'Permitido' : 'Não permitido'}</span>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
