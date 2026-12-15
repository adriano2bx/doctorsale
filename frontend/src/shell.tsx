import type { ReactNode } from 'react';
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
  | 'chevron-right';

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
  return (
    <aside className={collapsed ? 'sb min' : 'sb'} aria-label="Menu lateral">
      <div className="sb-head">
        <div className="logo" aria-hidden="true">D</div>
        <span className="brand">doctor<b>sale</b></span>
        <button className="sb-tog" onClick={onToggle} aria-expanded={!collapsed}
          aria-label={collapsed ? 'Expandir menu' : 'Recolher menu'} title={collapsed ? 'Expandir menu' : 'Recolher menu'}>
          <Icon name={collapsed ? 'chevron-right' : 'chevron-left'} size={16} />
        </button>
      </div>
      <nav className="nav-list" aria-label="Módulos">
        {MODULES.filter((m) => m.key !== 'dashboards' || orgType === 'negocios' && can('dashboard.view') && ['dashboard.quick.view', 'dashboard.attendance.view', 'dashboard.sales.view'].some((permission) => can(permission))).map((m) => {
          const isActive = m.key === active;
          const blocked = !!m.requires && !can(m.requires);
          const cls = ['nav', isActive ? 'active' : '', m.implemented ? '' : 'soon'].filter(Boolean).join(' ');
          if (blocked) {
            return (
              <button key={m.key} className={cls} disabled aria-disabled="true"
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
              aria-current={isActive ? 'page' : undefined}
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
            aria-current={chat.active ? 'page' : undefined} title="Chat interno" aria-label="Chat interno">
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
          : 'Este módulo aparece na navegação de referência, mas ainda não tem tela funcional no MVP local. Não há dados carregados, ações disponíveis nem comportamento de backend nesta área.'}
      </p>
      <p className="muted small">
        Esta navegação não promove requisitos: eles continuam como estão em <code>docs/product</code>.
      </p>
    </section>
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
  const perms = SCREEN_PERMISSIONS[moduleKey] ?? [];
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
