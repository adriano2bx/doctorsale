import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, api, can, type Me } from './api';
import { EmptyState, Icon } from './shell';
import './flows.css';

/*
 * Flows (oportunidades e processos) sobre a API local documentada em docs/contracts/LOCAL-FLOWS.md.
 * A tela só lê e grava pelas rotas do contrato. Permissões da interface apenas escondem ou desabilitam ações;
 * a autorização real é do servidor, que responde 403/404/409 e prevalece sobre a interface.
 * Não há arrastar e soltar: toda movimentação é uma ação explícita com expectedVersion.
 * Dados sintéticos. Valor financeiro só aparece com flow.value.view.
 */

type Kind = 'opportunity' | 'process';
type Role = 'open' | 'won' | 'lost' | 'finished' | 'cancelled';
type Status = 'open' | 'won' | 'lost' | 'finished' | 'finished_pending' | 'cancelled';
type Scope = 'mine' | 'group' | 'global';
type MainTab = 'opp' | 'proc' | 'tarefas';
type View = 'lista' | 'quadro';
const MAIN_TABS: Array<{ id: MainTab; label: string }> = [
  { id: 'opp', label: 'Oportunidades' },
  { id: 'proc', label: 'Processos' },
  { id: 'tarefas', label: 'Minhas tarefas' },
];

interface StageRef { id: string; name: string; percent: number; position: number; role: Role }
interface CardTag { id: string; name: string; color: string }
interface ChecklistItem { id: string; label: string; position: number; done: boolean; note: string | null; doneAt: string | null; doneByUserId: string | null }
interface FlowCard {
  id: string;
  kind: Kind;
  title: string;
  status: Status;
  version: number;
  definition: { id: string; name: string };
  stage: StageRef;
  responsible: { userId: string; name: string };
  contact?: { id: string; fullName: string } | null;
  expectedCloseOn: string | null;
  late: boolean;
  pendingChecklistItems: number;
  tags: CardTag[];
  createdAt: string;
  updatedAt: string;
  closedAt: string | null;
  valueCents?: number | null;
  observations?: string | null;
  closeReasonId?: string | null;
  checklist?: ChecklistItem[];
  assignments?: { userIds: string[]; groupIds: string[] };
}
interface ListPage { scope: Scope; limit: number; hasMore: boolean; items: FlowCard[] }
interface SummaryStage { definitionId: string; stageId: string; stageName: string; percent: number; count: number; late: number; valueCents?: string }
interface Summary { scope: Scope; openCount: number; lateCount: number; byStage: SummaryStage[] }
interface ChecklistDef { id: string; label: string; position: number; active: boolean }
interface ConfigStage {
  id: string; name: string; position: number; percent: number; role: Role; active: boolean;
  checklist: ChecklistDef[]; assignments: { userIds: string[]; groupIds: string[] };
}
interface ConfigDefinition {
  id: string; kind: Kind; name: string; active: boolean; stages: ConfigStage[];
  defaultResponsibleUserId?: string | null; defaultResponsibleName?: string | null; defaultResponsibleActive?: boolean | null;
}
interface CloseReason { id: string; kind: 'loss' | 'cancel'; name: string; active: boolean }
interface FlowConfig { definitions: ConfigDefinition[]; closeReasons: CloseReason[] }
interface TimelineEvent {
  id: string; eventType: string; origin: string; actorName: string; createdAt: string;
  changedFields: string[] | null; status: string | null;
  automationOutcome?: string | null; automationReason?: string | null; conversationId?: string | null;
}
interface AutomationOutcomeView { ruleId: string; status: 'created' | 'skipped'; reasonCode: string | null }
interface TimelinePage { limit: number; hasMore: boolean; items: TimelineEvent[] }
interface Option { id: string; name: string }
interface Filters { kind: '' | Kind; definitionId: string; stageId: string; status: '' | Status; tagId: string; scope: Scope }

const EMPTY_FILTERS: Filters = { kind: '', definitionId: '', stageId: '', status: '', tagId: '', scope: 'mine' };
const PAGE_STEPS = [25, 50, 100];
const BOARD_LIMIT = 100;
const KIND_LABEL: Record<Kind, string> = { opportunity: 'Oportunidade', process: 'Processo' };
const ROLE_LABEL: Record<Role, string> = { open: 'Aberta', won: 'Ganho', lost: 'Perdido', finished: 'Finalizado', cancelled: 'Cancelado' };
const ROLES_BY_KIND: Record<Kind, Role[]> = { opportunity: ['open', 'won', 'lost', 'cancelled'], process: ['open', 'finished', 'lost', 'cancelled'] };
const STATUS_LABEL: Record<Status, string> = {
  open: 'Aberto', won: 'Ganho', lost: 'Perdido', finished: 'Finalizado', finished_pending: 'Finalizado com pendência', cancelled: 'Cancelado',
};
const SCOPE_LABEL: Record<Scope, string> = { mine: 'Minhas', group: 'Equipe', global: 'Global' };
const EVENT_LABEL: Record<string, string> = {
  created: 'Flow criado',
  edited: 'Dados alterados',
  assigned: 'Responsável ou atribuições alterados',
  stage_changed: 'Etapa alterada',
  checklist_completed: 'Item do checklist concluído',
  checklist_reopened: 'Item do checklist reaberto',
  checklist_bypassed: 'Trava do checklist dispensada',
  closed: 'Flow encerrado',
  tag_changed: 'Tags alteradas',
  task_created: 'Tarefa criada',
  task_completed: 'Tarefa concluída',
  task_reopened: 'Tarefa reaberta',
  automation_run: 'Automação entre flows',
  conversation_started: 'Conversa iniciada a partir do flow',
  created_from_conversation: 'Flow criado a partir da conversa',
};
const FIELD_LABEL: Record<string, string> = {
  title: 'título', contact: 'contato', company: 'empresa', value: 'valor', expectedCloseOn: 'previsão de fechamento',
  observations: 'observações', responsible: 'responsável', tags: 'tags',
};
// Mensagens por código de erro do contrato (§12). Nunca ecoam valores enviados.
const ERROR_MESSAGE: Record<string, string> = {
  forbidden: 'Sua permissão não permite esta ação. A API recusou a operação.',
  not_found: 'Flow não encontrado ou fora do seu escopo.',
  version_conflict: 'Este flow foi alterado por outra operação.',
  flow_closed: 'Flow encerrado: não é editado, reatribuído, movido nem altera o checklist.',
  checklist_pending: 'Há itens padrão pendentes na etapa atual. Conclua-os ou use uma saída que dispensa a trava.',
  stage_unavailable: 'Etapa indisponível para este modelo.',
  definition_inactive: 'Modelo inativo: não aceita novos flows e não pode estar numa automação ativa.',
  definition_not_ready: 'Modelo sem etapa inicial ativa.',
  required_stage_missing: 'Configuração incompleta: falta uma etapa aberta ou um estado obrigatório.',
  invalid_stage_config: 'Percentuais devem ser não decrescentes pela ordem das etapas.',
  duplicate_role: 'Já existe etapa ativa com este estado obrigatório.',
  position_taken: 'Esta posição já está usada no modelo.',
  stage_in_use: 'Etapa em uso por flows abertos não pode ser inativada.',
  not_open_stage: 'Checklist só pode ser configurado em etapas abertas.',
  already_done: 'Este item já está concluído.',
  not_done: 'Este item não está concluído.',
  duplicate: 'Já existe um registro com este nome.',
  unauthenticated: 'Sessão expirada. Entre novamente.',
  invalid_state: 'O estado atual não permite esta operação.',
  review_stale: 'A configuração mudou desde a prévia. Refaça a prévia antes de ativar.',
  rule_active: 'Regra ativa não troca de destino. Desative a regra antes.',
};

const messageOf = (e: unknown, fallback: string): string => {
  if (e instanceof ApiError) return ERROR_MESSAGE[e.code] ?? (e.status === 400 ? e.message : fallback);
  if (e instanceof TypeError) return 'Não foi possível conectar à API. Verifique se o serviço está ativo e tente de novo.';
  return fallback;
};
const brl = (cents: number) => (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const centsText = (cents: number | null | undefined) => (cents === null || cents === undefined ? '' : (cents / 100).toFixed(2).replace('.', ','));
// Aceita "1500,00", "1.500,00" ou "1500.5". Vazio = sem valor. Inválido = 'invalid'.
function parseBrl(text: string): number | null | 'invalid' {
  const t = text.trim();
  if (!t) return null;
  const normalized = t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t;
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(normalized)) return 'invalid';
  return Math.round(Number(normalized) * 100);
}
const dateText = (s: string | null | undefined) => (s ? s.slice(0, 10) : '');
const fmtDate = (s: string | null | undefined) => {
  if (!s) return '—';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : new Date(s).toLocaleDateString('pt-BR');
};
// Carimbos de resumo, histórico e execuções: horário local do dispositivo, rotulado para não confundir com os prazos de tarefa,
// que seguem em UTC (contrato LOCAL-FLOWS). Só a apresentação muda; dados e API ficam iguais.
const fmtDateTime = (s: string) => `${new Date(s).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })} (horário local)`;
const byPosition = <T extends { position: number }>(a: T, b: T) => a.position - b.position;
// Espelha checklistExempt() do servidor (aditivo 2026-12-09): só a interface usa isto para explicar o bloqueio.
const checklistExempt = (kind: Kind, role: Role, closeWithPending: boolean) =>
  kind === 'opportunity' ? role === 'won' || role === 'lost' : role === 'cancelled' || closeWithPending;
const listQuery = (f: Filters, limit?: number, forBoard = false) => {
  const q = new URLSearchParams();
  if (f.kind) q.set('kind', f.kind);
  if (f.definitionId) q.set('definitionId', f.definitionId);
  if (!forBoard && f.stageId) q.set('stageId', f.stageId);
  if (!forBoard && f.status) q.set('status', f.status);
  if (f.tagId) q.set('tagId', f.tagId);
  q.set('scope', f.scope);
  if (limit) q.set('limit', String(limit));
  return q.toString();
};

function allowedScopes(me: Me): Scope[] {
  const out: Scope[] = ['mine'];
  if (can(me, 'flow.view_group') || can(me, 'flow.view_global')) out.push('group');
  if (can(me, 'flow.view_global')) out.push('global');
  return out;
}

export function Flows({ me, taskOnly = false, initialFlowId = null, onInitialFlowOpened = () => {}, onOpenConversation }: {
  me: Me; taskOnly?: boolean; initialFlowId?: string | null; onInitialFlowOpened?: () => void; onOpenConversation?: (conversationId: string) => void;
}) {
  const canView = can(me, 'flow.view');
  const canConfig = can(me, 'flow.config.manage');
  const canValue = can(me, 'flow.value.view');
  const canCreate = can(me, 'flow.create');
  const scopes = allowedScopes(me);
  const [tab, setTab] = useState<MainTab>(taskOnly ? 'tarefas' : 'opp');
  const [view, setView] = useState<View>('lista');
  const [showConfig, setShowConfig] = useState(false);
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);
  const [config, setConfig] = useState<FlowConfig | null>(null);
  const [configError, setConfigError] = useState('');
  const [tags, setTags] = useState<Option[]>([]);
  const [users, setUsers] = useState<Option[]>([]);
  const [groups, setGroups] = useState<Option[]>([]);
  const [catalogNotice, setCatalogNotice] = useState('');
  const [refreshTick, setRefreshTick] = useState(0);
  // FLW-12: a volta de Atendimento ("Abrir flow") abre o detalhe do flow de origem.
  const [selectedId, setSelectedId] = useState<string | null>(initialFlowId);
  const [creating, setCreating] = useState(false);
  useEffect(() => { if (initialFlowId) onInitialFlowOpened(); }, [initialFlowId]); // eslint-disable-line react-hooks/exhaustive-deps
  const createButtonRef = useRef<HTMLButtonElement | null>(null);

  const loadConfig = useCallback(async () => {
    try {
      setConfig(await api<FlowConfig>('GET', '/api/flows/config'));
      setConfigError('');
    } catch (e) {
      setConfigError(messageOf(e, 'Não foi possível carregar os modelos de Flows.'));
    }
  }, []);

  useEffect(() => {
    if (!canView || taskOnly) return;
    void loadConfig();
    // Catálogos auxiliares: cada um depende de uma permissão própria. Sem ela, o campo fica vazio, sem simulação.
    const failed: string[] = [];
    if (can(me, 'access.view')) {
      api<{ items: Array<{ id: string; name: string; type: string; active: boolean }> }>('GET', '/api/settings/tags')
        .then((d) => setTags(d.items.filter((t) => t.type === 'flow' && t.active).map((t) => ({ id: t.id, name: t.name }))))
        .catch(() => { failed.push('tags'); setCatalogNotice(`Catálogo indisponível no momento: ${failed.join(', ')}.`); });
      api<{ items: Array<{ id: string; name: string; active: boolean }> }>('GET', '/api/access/groups')
        .then((d) => setGroups(d.items.filter((g) => g.active).map((g) => ({ id: g.id, name: g.name }))))
        .catch(() => { failed.push('grupos'); setCatalogNotice(`Catálogo indisponível no momento: ${failed.join(', ')}.`); });
    }
    if (can(me, 'contact.read')) {
      api<{ items: Option[] }>('GET', '/api/contact-assignment-options')
        .then((d) => setUsers(d.items))
        .catch(() => setCatalogNotice('Catálogo indisponível no momento: usuários.'));
    }
  }, [canView, loadConfig, me, taskOnly]);

  useEffect(() => {
    if (!taskOnly || !canView || !can(me, 'contact.read')) return;
    api<{ items: Option[] }>('GET', '/api/contact-assignment-options')
      .then((d) => setUsers(d.items))
      .catch(() => setCatalogNotice('Catálogo indisponível no momento: usuários.'));
  }, [canView, me, taskOnly]);

  if (!canView && !taskOnly) {
    return (
      <section className="card fl-denied" aria-labelledby="fl-denied-title">
        <span className="badge warn">Sem permissão</span>
        <h1 id="fl-denied-title">Flows</h1>
        <p>Seu perfil não tem a permissão <code>flow.view</code>. Nenhum dado de Flows é carregado nesta tela.</p>
      </section>
    );
  }

  if (taskOnly) {
    return <div className="fl fl-task-page">
      <header className="fl-head">
        <div className="fl-title"><span className="cfg-page-icon" aria-hidden="true"><Icon name="checks" size={20} /></span><div><h1>Minhas Tarefas</h1><p className="muted small">Acesso rápido à mesma lista pessoal de tarefas usada em Flows.</p></div></div>
      </header>
      {catalogNotice && <p className="notice" role="status">{catalogNotice}</p>}
      <FlowTasks me={me} users={users} />
    </div>;
  }

  // Escopo pedido acima do permitido volta para "Minhas": a API responderia 403.
  const scope: Scope = scopes.includes(filters.scope) ? filters.scope : 'mine';
  const tabKind: Kind = tab === 'proc' ? 'process' : 'opportunity';
  const effective: Filters = { ...filters, kind: tabKind, scope };
  const selectTab = (next: MainTab) => {
    setShowConfig(false);
    setCreating(false);
    setSelectedId(null);
    if (next !== tab) setFilters((cur) => ({ ...cur, definitionId: '', stageId: '', status: '' }));
    setTab(next);
  };
  const update = (patch: Partial<Filters>) => setFilters((cur) => {
    const next = { ...cur, ...patch };
    if (patch.definitionId !== undefined && patch.definitionId !== cur.definitionId) next.stageId = '';
    return next;
  });
  const bump = () => setRefreshTick((n) => n + 1);
  const select = (id: string) => { setCreating(false); setSelectedId(id); };
  const definitions = (config?.definitions ?? []).filter((d) => d.kind === tabKind);
  const activeDefinition = definitions.find((d) => d.id === effective.definitionId);
  const stageOptions = (activeDefinition?.stages ?? []).filter((s) => s.active).sort(byPosition);
  const side = creating ? (
    <FlowCreate me={me} config={config} users={users} initialKind={tabKind} onCreated={(id) => { setCreating(false); setSelectedId(id); bump(); }} onCancel={() => { setCreating(false); requestAnimationFrame(() => createButtonRef.current?.focus()); }} />
  ) : selectedId ? (
    <FlowDetail
      key={selectedId} me={me} flowId={selectedId} config={config} users={users} groups={groups} tags={tags}
      onChanged={bump} onClose={() => setSelectedId(null)} onOpenConversation={onOpenConversation}
    />
  ) : (
    <div className="fl-empty-side">
      <h2 className="sr-only">Detalhe do flow</h2>
      <EmptyState icon="flows" tone="idle" compact title="Nenhum flow selecionado">
        Selecione um flow na lista ou no quadro para ver o checklist, a linha do tempo e as ações permitidas.
      </EmptyState>
    </div>
  );

  return (
    <div className="fl">
      <header className="fl-head">
        <div className="fl-title">
          <span className="cfg-page-icon" aria-hidden="true"><Icon name="flows" size={20} /></span>
          <div>
            <h1>Flows</h1>
            <p className="muted small">Oportunidades e processos por etapa. Movimentações são ações explícitas, com verificação de versão.</p>
          </div>
        </div>
        <div className="fl-head-actions">
          {canConfig && <button type="button" className="ghost" aria-pressed={showConfig} onClick={() => setShowConfig((v) => !v)}>Configuração</button>}
          {canCreate && <button ref={createButtonRef} className="primary" onClick={() => { setSelectedId(null); setShowConfig(false); setCreating(true); setTab((t) => (t === 'tarefas' ? 'opp' : t)); setView('lista'); }}>Novo flow</button>}
        </div>
      </header>

      <div className="fl-tabs" role="group" aria-label="Abas de Flows">
        {MAIN_TABS.map((t) => {
          const on = !showConfig && tab === t.id;
          return <button key={t.id} type="button" aria-pressed={on} className={on ? 'qt on' : 'qt'} onClick={() => selectTab(t.id)}>{t.label}</button>;
        })}
      </div>
      {tab !== 'tarefas' && !showConfig && (
        <div className="fl-tabs fl-subtabs" role="group" aria-label="Visualização dos flows">
          <button type="button" aria-pressed={view === 'lista'} className={view === 'lista' ? 'qt on' : 'qt'} onClick={() => setView('lista')}>Lista</button>
          <button type="button" aria-pressed={view === 'quadro'} className={view === 'quadro' ? 'qt on' : 'qt'} onClick={() => setView('quadro')}>Quadro por etapas</button>
        </div>
      )}

      {configError && (
        <p className="notice error" role="alert">
          {configError} <button className="ghost" onClick={() => void loadConfig()}>Tentar novamente</button>
        </p>
      )}
      {catalogNotice && <p className="notice" role="status">{catalogNotice}</p>}

      {tab !== 'tarefas' && !showConfig && (
        <form className="fl-filters" aria-label="Filtros de Flows" onSubmit={(e) => e.preventDefault()}>
          <label>Modelo
            <select value={filters.definitionId} onChange={(e) => update({ definitionId: e.target.value })}>
              <option value="">Todos os modelos</option>
              {definitions.map((d) => <option key={d.id} value={d.id}>{d.name}{d.active ? '' : ' (inativo)'}</option>)}
            </select>
          </label>
          {view === 'lista' && (
            <label>Etapa
              <select value={filters.stageId} disabled={!activeDefinition} onChange={(e) => update({ stageId: e.target.value })}>
                <option value="">{activeDefinition ? 'Todas as etapas' : 'Escolha um modelo'}</option>
                {stageOptions.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </label>
          )}
          {view === 'lista' && (
            <label>Status
              <select value={filters.status} onChange={(e) => update({ status: e.target.value as Filters['status'] })}>
                <option value="">Todos os status</option>
                {(Object.keys(STATUS_LABEL) as Status[]).map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
              </select>
            </label>
          )}
          {/* Sem permissão de catálogo, sem tags de Flow ativas ou com falha de carga, o filtro não aparece; a falha continua no aviso de catálogo. */}
          {tags.length > 0 && (
            <label>Tag do flow
              <select value={filters.tagId} onChange={(e) => update({ tagId: e.target.value })}>
                <option value="">Todas</option>
                {tags.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </label>
          )}
          <label>Escopo
            <select value={scope} onChange={(e) => update({ scope: e.target.value as Scope })}>
              {scopes.map((s) => <option key={s} value={s}>{SCOPE_LABEL[s]}</option>)}
            </select>
          </label>
          <button type="button" className="ghost" disabled={JSON.stringify(effective) === JSON.stringify({ ...EMPTY_FILTERS, kind: tabKind, scope: effective.scope })} onClick={() => setFilters({ ...EMPTY_FILTERS, scope: 'mine' })}>
            Limpar filtros
          </button>
        </form>
      )}

      {showConfig ? (
        <div className="fl-config-wrap">
        <FlowConfigPanel config={config} reload={loadConfig} users={users} groups={groups} />
        </div>
      ) : tab === 'tarefas' ? <FlowTasks me={me} users={users} /> : (
        <div className={creating || selectedId ? 'fl-split' : 'fl-split fl-split-idle'}>
          <section className="fl-main" aria-label={view === 'lista' ? 'Lista de flows' : 'Quadro por etapas'}>
            {view === 'lista' ? (
              <FlowList f={effective} refreshTick={refreshTick} selectedId={selectedId} onSelect={select} canValue={canValue} />
            ) : (
              <FlowBoard f={effective} config={config} refreshTick={refreshTick} selectedId={selectedId} onSelect={select} canValue={canValue} />
            )}
          </section>
          <aside className="fl-side" aria-label="Detalhe e ações do flow" onKeyDown={(e) => { if (e.key === 'Escape' && selectedId && !creating) setSelectedId(null); }}>
            {side}
          </aside>
        </div>
      )}
    </div>
  );
}

// ---------- Lista ----------

function FlowList({ f, refreshTick, selectedId, onSelect, canValue }: {
  f: Filters; refreshTick: number; selectedId: string | null; onSelect: (id: string) => void; canValue: boolean;
}) {
  const key = listQuery(f);
  const [page, setPage] = useState({ key, limit: PAGE_STEPS[0] });
  const [retry, setRetry] = useState(0);
  const [items, setItems] = useState<FlowCard[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const seq = useRef(0);
  const limit = page.key === key ? page.limit : PAGE_STEPS[0];

  useEffect(() => {
    const mine = ++seq.current;
    setLoading(true);
    setError('');
    api<ListPage>('GET', `/api/flows?${listQuery(f, limit)}`)
      .then((d) => { if (mine === seq.current) { setItems(d.items); setHasMore(d.hasMore); } })
      // Erro não pode manter linhas de outro filtro ou escopo sob a mensagem: a lista fica vazia até a nova tentativa.
      .catch((e) => { if (mine === seq.current) { setItems([]); setHasMore(false); setError(messageOf(e, 'Não foi possível carregar os flows.')); } })
      .finally(() => { if (mine === seq.current) setLoading(false); });
    // f é derivado de key; refreshTick e retry forçam nova consulta sem mudar filtros.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, limit, refreshTick, retry]);

  const nextStep = PAGE_STEPS[PAGE_STEPS.indexOf(limit) + 1];
  // Com falha, a contagem não pode mostrar zero: não há dado para contar.
  const summaryCount = error ? 'Contagem indisponível' : loading ? 'Carregando…' : `${items.length} exibidos${hasMore ? ' · há mais resultados' : ''}`;

  return (
    <section className="fl-panel" aria-labelledby="fl-list-title">
      <div className="fl-panel-head">
        <h2 id="fl-list-title">Flows</h2>
        <span className="muted small" role="status">{summaryCount}</span>
      </div>
      {error && (
        <p className="notice error" role="alert">
          {error} <button className="ghost" onClick={() => setRetry((n) => n + 1)}>Tentar novamente</button>
        </p>
      )}
      {!error && !loading && items.length === 0 && (
        <EmptyState icon="flows" title="Nenhum flow encontrado">Ajuste os filtros e o escopo ou crie um novo flow.</EmptyState>
      )}
      {items.length > 0 && (
        <ul className="fl-list" aria-label="Flows listados">
          {items.map((card) => (
            <li key={card.id}>
              <FlowRow card={card} selected={card.id === selectedId} canValue={canValue} onSelect={onSelect} />
            </li>
          ))}
        </ul>
      )}
      {hasMore && nextStep && (
        <button type="button" className="ghost fl-more" disabled={loading} onClick={() => setPage({ key, limit: nextStep })}>
          Carregar mais ({nextStep} por vez)
        </button>
      )}
      {hasMore && !nextStep && (
        <p className="muted small">A API entrega até {PAGE_STEPS[PAGE_STEPS.length - 1]} itens por consulta e não tem cursor. Refine os filtros para ver os demais.</p>
      )}
    </section>
  );
}

function FlowRow({ card, selected, canValue, onSelect }: {
  card: FlowCard; selected: boolean; canValue: boolean; onSelect: (id: string) => void;
}) {
  return (
    <button type="button" className={selected ? 'fl-row on' : 'fl-row'} aria-current={selected ? 'true' : undefined} onClick={() => onSelect(card.id)}>
      <span className="fl-row-main">
        <strong>{card.title}</strong>
        <span className="muted small">
          {KIND_LABEL[card.kind]} · {card.definition.name} · {card.stage.name} ({card.stage.percent}%)
        </span>
        <span className="muted small">Responsável: {card.responsible.name} · Previsão: {fmtDate(card.expectedCloseOn)}</span>
      </span>
      <span className="fl-row-side">
        <StatusBadge status={card.status} />
        {card.late && <span className="badge warn">Atrasado</span>}
        {canValue && card.kind === 'opportunity' && card.valueCents !== undefined && card.valueCents !== null && (
          <span className="small">{brl(card.valueCents)}</span>
        )}
      </span>
    </button>
  );
}

function StatusBadge({ status }: { status: Status }) {
  const tone = status === 'won' || status === 'finished' ? 'ok' : status === 'finished_pending' ? 'warn' : '';
  return <span className={tone ? `badge ${tone}` : 'badge'}>{STATUS_LABEL[status]}</span>;
}

// ---------- Quadro por etapas ----------

function FlowBoard({ f, config, refreshTick, selectedId, onSelect, canValue }: {
  f: Filters; config: FlowConfig | null; refreshTick: number; selectedId: string | null; onSelect: (id: string) => void; canValue: boolean;
}) {
  const [retry, setRetry] = useState(0);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [cards, setCards] = useState<FlowCard[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const seq = useRef(0);
  const definition = config?.definitions.find((d) => d.id === f.definitionId);
  const stages = (definition?.stages ?? []).filter((s) => s.active).sort(byPosition);
  const defId = f.definitionId;
  const tagId = f.tagId;
  const scope = f.scope;

  useEffect(() => {
    if (!defId) { setSummary(null); setCards([]); setHasMore(false); return; }
    const mine = ++seq.current;
    setLoading(true);
    setError('');
    const q = listQuery({ ...EMPTY_FILTERS, definitionId: defId, scope, tagId }, BOARD_LIMIT, true);
    Promise.all([
      api<Summary>('GET', `/api/flows/summary?${new URLSearchParams({ definitionId: defId, scope })}`),
      api<ListPage>('GET', `/api/flows?${q}&status=open`),
    ])
      .then(([s, l]) => {
        if (mine !== seq.current) return;
        setSummary(s);
        setCards(l.items);
        setHasMore(l.hasMore);
      })
      // Falha da consulta atual descarta resumo, cartões e indicação de mais resultados de consultas anteriores.
      .catch((e) => { if (mine === seq.current) { setSummary(null); setCards([]); setHasMore(false); setError(messageOf(e, 'Não foi possível carregar o quadro.')); } })
      .finally(() => { if (mine === seq.current) setLoading(false); });
  }, [defId, scope, tagId, refreshTick, retry]);

  if (!defId) {
    return <p className="fl-empty muted" role="status">Escolha um modelo no filtro acima para ver o quadro por etapas do funil ou processo.</p>;
  }
  if (!definition) {
    return <p className="notice error" role="alert">Modelo indisponível. Atualize o filtro de modelo.</p>;
  }

  const countsFromSummary = !tagId;
  const countFor = (stageId: string) => {
    if (countsFromSummary) return summary?.byStage.find((s) => s.stageId === stageId);
    return undefined;
  };
  const cardsFor = (stageId: string) => cards.filter((c) => c.stage.id === stageId);
  const openTotal = countsFromSummary ? summary?.openCount : cards.length;

  return (
    <section className="fl-board-wrap" aria-labelledby="fl-board-title">
      <div className="fl-panel-head">
        <h2 id="fl-board-title">{definition.name}</h2>
        <span className="muted small" role="status">
          {loading ? 'Carregando quadro…' : error ? 'Contagem indisponível' : `${openTotal ?? 0} em aberto${tagId ? ' (contagem com filtro de tag)' : ''}`}
        </span>
      </div>
      {error && (
        <p className="notice error" role="alert">{error} <button className="ghost" onClick={() => setRetry((n) => n + 1)}>Tentar novamente</button></p>
      )}
      {hasMore && (
        <p className="notice" role="status">O quadro mostra até {BOARD_LIMIT} flows abertos. Use a lista com filtros para ver os demais.</p>
      )}
      {stages.length === 0 && <p className="muted">Este modelo não tem etapas ativas.</p>}
      <div className="fl-board" role="list" aria-label="Etapas do modelo">
        {stages.map((stage) => {
          const stageCount = countFor(stage.id);
          const list = cardsFor(stage.id);
          const count = countsFromSummary ? (stageCount?.count ?? 0) : list.length;
          const late = countsFromSummary ? (stageCount?.late ?? 0) : list.filter((c) => c.late).length;
          return (
            <section className="fl-col" role="listitem" key={stage.id} aria-label={`Etapa ${stage.name}, ${error ? 'contagem indisponível' : `${count} flows`}`}>
              <header className="fl-col-head">
                <strong>{stage.name}</strong>
                <span className="muted small">{ROLE_LABEL[stage.role]} · {stage.percent}%</span>
                {!error && <span className="small">{count} flow{count === 1 ? '' : 's'}{late ? ` · ${late} atrasado${late === 1 ? '' : 's'}` : ''}</span>}
                {!error && canValue && f.kind === 'opportunity' && countsFromSummary && stageCount?.valueCents !== undefined && (
                  <span className="small">{brl(Number(stageCount.valueCents))}</span>
                )}
              </header>
              {!error && list.length === 0 && <p className="muted small fl-col-empty">Nenhum flow nesta etapa.</p>}
              <ul className="fl-col-list">
                {list.map((card) => (
                  <li key={card.id}>
                    <button type="button" className={card.id === selectedId ? 'fl-card on' : 'fl-card'} aria-current={card.id === selectedId ? 'true' : undefined} onClick={() => onSelect(card.id)}>
                      <strong>{card.title}</strong>
                      <span className="muted small">{card.responsible.name}</span>
                      <span className="fl-card-tags">
                        {card.late && <span className="badge warn">Atrasado</span>}
                        {card.pendingChecklistItems > 0 && <span className="badge">{card.pendingChecklistItems} pendente{card.pendingChecklistItems === 1 ? '' : 's'}</span>}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </section>
  );
}

// ---------- Detalhe ----------

function FlowDetail({ me, flowId, config, users, groups, tags, onChanged, onClose, onOpenConversation }: {
  me: Me; flowId: string; config: FlowConfig | null; users: Option[]; groups: Option[]; tags: Option[];
  onChanged: () => void; onClose: () => void; onOpenConversation?: (conversationId: string) => void;
}) {
  const [card, setCard] = useState<FlowCard | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [tick, setTick] = useState(0);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [conflict, setConflict] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    let live = true;
    setLoading(true);
    api<FlowCard>('GET', `/api/flows/${flowId}`)
      .then((d) => { if (live) { setCard(d); setLoadError(''); } })
      .catch((e) => { if (live) { setCard(null); setLoadError(messageOf(e, 'Não foi possível carregar o flow.')); } })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [flowId, tick]);

  useEffect(() => { headingRef.current?.focus(); }, [flowId]);

  // Executa uma ação de escrita. Versão divergente vira conflito com ação de recarregar, sem perder o rascunho.
  const run = async (action: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    setError('');
    setNotice('');
    setConflict(false);
    try {
      const result = await action();
      // Ação pode devolver a mensagem de resultado (ex.: automação entre flows); senão vale a mensagem padrão.
      setNotice(typeof result === 'string' ? result : ok);
      setTick((n) => n + 1);
      onChanged();
    } catch (e) {
      const isConflict = e instanceof ApiError && e.code === 'version_conflict';
      setConflict(isConflict);
      setError(messageOf(e, 'Não foi possível concluir a operação.'));
      // Um flow encerrado por outra operação deixa de aceitar ações: recarrega para refletir o estado do servidor.
      if (e instanceof ApiError && e.code === 'flow_closed') setTick((n) => n + 1);
    } finally {
      setBusy(false);
    }
  };

  if (loading && !card) return <div className="fl-detail"><EmptyState tone="loading" compact title="Carregando flow…" /></div>;
  if (!card) {
    return (
      <div className="fl-detail">
        <p className="notice error" role="alert">{loadError || 'Flow indisponível.'} <button className="ghost" onClick={() => setTick((n) => n + 1)}>Tentar novamente</button></p>
        <button className="ghost" onClick={onClose}>Fechar detalhe</button>
      </div>
    );
  }

  const readOnly = card.status !== 'open';
  const canEdit = can(me, 'flow.edit');
  const canMove = can(me, 'flow.move');
  const canClose = can(me, 'flow.close');
  const canAssign = can(me, 'flow.assign');
  const canValue = can(me, 'flow.value.view');
  const definition = config?.definitions.find((d) => d.id === card.definition.id);
  const closeReasons = config?.closeReasons ?? [];

  return (
    <article className="fl-detail" aria-labelledby={`fl-detail-title-${card.id}`}>
      <header className="fl-detail-head">
        <div className="fl-detail-title">
          <h2 id={`fl-detail-title-${card.id}`} tabIndex={-1} ref={headingRef}>{card.title}</h2>
          <span className="muted small">{KIND_LABEL[card.kind]} · {card.definition.name} · versão {card.version}</span>
        </div>
        <div className="fl-detail-actions">
          <StatusBadge status={card.status} />
          <button className="ghost" onClick={onClose} aria-label="Fechar detalhe do flow">Fechar</button>
        </div>
      </header>

      {notice && <p className="notice ok" role="status">{notice}</p>}
      {error && (
        <p className="notice error" role="alert">
          {error}
          {conflict && <> <button className="ghost" onClick={() => setTick((n) => n + 1)}>Recarregar card</button></>}
        </p>
      )}
      {readOnly && (
        <p className="notice" role="status">
          Flow encerrado ({STATUS_LABEL[card.status]}). Não é editado, reatribuído, movido nem altera o checklist.
        </p>
      )}

      <section className="fl-sec" aria-labelledby={`fl-sum-${card.id}`}>
        <h3 id={`fl-sum-${card.id}`}>Resumo</h3>
        <dl className="fl-kv">
          <dt>Etapa</dt><dd>{card.stage.name} · {card.stage.percent}% · {ROLE_LABEL[card.stage.role]}</dd>
          <dt>Responsável</dt><dd>{card.responsible.name}</dd>
          <dt>Previsão de fechamento</dt><dd>{fmtDate(card.expectedCloseOn)}{card.late && <span className="badge warn"> Atrasado</span>}</dd>
          {canValue && card.kind === 'opportunity' && (
            <><dt>Valor</dt><dd>{card.valueCents === null || card.valueCents === undefined ? 'Não informado' : brl(card.valueCents)}</dd></>
          )}
          <dt>Tags</dt><dd>{card.tags.length ? card.tags.map((t) => t.name).join(', ') : 'Nenhuma'}</dd>
          <dt>Criado em</dt><dd>{fmtDateTime(card.createdAt)}</dd>
          <dt>Atualizado em</dt><dd>{fmtDateTime(card.updatedAt)}</dd>
          {card.closedAt && <><dt>Encerrado em</dt><dd>{fmtDateTime(card.closedAt)}</dd></>}
          {card.observations && <><dt>Observações</dt><dd className="fl-pre">{card.observations}</dd></>}
        </dl>
      </section>

      {canEdit && !readOnly ? (
        <EditSection card={card} canValue={canValue} busy={busy} onSave={(body) => run(() => api('PATCH', `/api/flows/${card.id}`, { ...body, expectedVersion: card.version }), 'Dados salvos.')} />
      ) : (
        <p className="muted small fl-note">{readOnly ? '' : 'Sem permissão para editar os dados do flow (flow.edit).'}</p>
      )}

      <section className="fl-sec" aria-labelledby={`fl-conv-sec-${card.id}`}>
        <h3 id={`fl-conv-sec-${card.id}`}>Conversa</h3>
        <p className="muted small" role="status">
          Iniciar conversa aguarda aprovação da permissão. A criação de protocolos por esta ação está indisponível.
        </p>
      </section>

      <ChecklistSection
        card={card} canMove={canMove && !readOnly} busy={busy}
        onToggle={(item, done) => run(() => api('POST', `/api/flows/${card.id}/checklist/${item.id}/${done ? 'complete' : 'reopen'}`, {}), done ? 'Item concluído.' : 'Item reaberto.')}
      />

      <MoveSection
        card={card} definition={definition} closeReasons={closeReasons} canMove={canMove} canClose={canClose} readOnly={readOnly} busy={busy}
        onMove={(body) => run(async () => {
          const moved = await api<{ automations?: AutomationOutcomeView[] }>('POST', `/api/flows/${card.id}/move`, { ...body, expectedVersion: card.version });
          return automationNote(moved.automations);
        }, 'Etapa movida.')}
      />

      <AssignSection
        card={card} users={users} groups={groups} canAssign={canAssign && !readOnly} busy={busy}
        onSave={(body) => run(() => api('PUT', `/api/flows/${card.id}/assignment`, { ...body, expectedVersion: card.version }), 'Atribuições salvas.')}
      />

      <TagSection
        card={card} tags={tags} canEdit={canEdit && !readOnly} busy={busy}
        onSave={(tagIds) => run(() => api('PUT', `/api/flows/${card.id}/tags`, { tagIds }), 'Tags salvas.')}
      />

      <FlowTimeline flowId={card.id} tick={tick} onOpenConversation={onOpenConversation} canOpenConversation={can(me, 'conv.view')} />
    </article>
  );
}

function EditSection({ card, canValue, busy, onSave }: {
  card: FlowCard; canValue: boolean; busy: boolean; onSave: (body: Record<string, unknown>) => void;
}) {
  const showValue = canValue && card.kind === 'opportunity';
  const [title, setTitle] = useState(card.title);
  const [value, setValue] = useState(centsText(card.valueCents));
  const [close, setClose] = useState(dateText(card.expectedCloseOn));
  const [obs, setObs] = useState(card.observations ?? '');
  const [local, setLocal] = useState('');
  // Rascunho volta aos dados do servidor quando a versão muda (ou outro flow é aberto).
  useEffect(() => {
    setTitle(card.title);
    setValue(centsText(card.valueCents));
    setClose(dateText(card.expectedCloseOn));
    setObs(card.observations ?? '');
    setLocal('');
  }, [card.id, card.version]); // eslint-disable-line react-hooks/exhaustive-deps

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (title.trim().length < 3) return setLocal('O título precisa ter pelo menos 3 caracteres.');
    const parsed = showValue ? parseBrl(value) : null;
    if (parsed === 'invalid') return setLocal('Valor inválido. Use reais, por exemplo 1500,00.');
    setLocal('');
    onSave({
      title: title.trim(),
      expectedCloseOn: close || null,
      observations: obs.trim() || null,
      ...(showValue ? { valueCents: parsed } : {}),
    });
  };

  return (
    <section className="fl-sec" aria-labelledby={`fl-edit-${card.id}`}>
      <h3 id={`fl-edit-${card.id}`}>Editar dados</h3>
      <form className="fl-form" onSubmit={submit}>
        <label>Título
          <input required minLength={3} maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} />
        </label>
        {showValue && (
          <label>Valor (R$)
            <input inputMode="decimal" value={value} placeholder="Sem valor" onChange={(e) => setValue(e.target.value)} />
          </label>
        )}
        <label>Previsão de fechamento
          <input type="date" value={close} onChange={(e) => setClose(e.target.value)} />
        </label>
        <label>Observações
          <textarea rows={3} maxLength={1000} value={obs} onChange={(e) => setObs(e.target.value)} />
        </label>
        {local && <p className="error small" role="alert">{local}</p>}
        <div className="row">
          <button className="primary" disabled={busy || title.trim().length < 3}>Salvar dados</button>
        </div>
      </form>
    </section>
  );
}

function ChecklistSection({ card, canMove, busy, onToggle }: {
  card: FlowCard; canMove: boolean; busy: boolean; onToggle: (item: ChecklistItem, done: boolean) => void;
}) {
  const items = (card.checklist ?? []).slice().sort(byPosition);
  const pending = items.filter((i) => !i.done).length;
  return (
    <section className="fl-sec" aria-labelledby={`fl-chk-${card.id}`}>
      <h3 id={`fl-chk-${card.id}`}>Checklist da etapa atual</h3>
      <p className="muted small">
        {items.length === 0
          ? 'Esta etapa não tem itens padrão no checklist.'
          : pending === 0 ? 'Todos os itens padrão estão concluídos.' : `${pending} item(ns) pendente(s). Saídas comuns ficam bloqueadas até concluir.`}
      </p>
      {items.length > 0 && (
        <ul className="fl-check" aria-label="Itens do checklist">
          {items.map((item) => (
            <li key={item.id}>
              <span className="fl-check-label">{item.label}</span>
              <span className={item.done ? 'badge ok' : 'badge warn'}>{item.done ? 'Concluído' : 'Pendente'}</span>
              {canMove && (
                <button type="button" className="ghost" disabled={busy} onClick={() => onToggle(item, !item.done)} aria-label={`${item.done ? 'Reabrir' : 'Concluir'} item ${item.label}`}>
                  {item.done ? 'Reabrir' : 'Concluir'}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {!canMove && items.length > 0 && <p className="muted small fl-note">Sem permissão para alterar o checklist (flow.move) ou flow encerrado.</p>}
    </section>
  );
}

function MoveSection({ card, definition, closeReasons, canMove, canClose, readOnly, busy, onMove }: {
  card: FlowCard; definition: ConfigDefinition | undefined; closeReasons: CloseReason[]; canMove: boolean; canClose: boolean;
  readOnly: boolean; busy: boolean; onMove: (body: { stageId: string; closeReasonId?: string; closeWithPending?: boolean }) => void;
}) {
  const [target, setTarget] = useState('');
  const [reason, setReason] = useState('');
  const [pending, setPending] = useState(false);
  // Destino escolhido sobrevive a recarregamentos de versão, para o usuário revisar e confirmar de novo.
  useEffect(() => { setTarget(''); setReason(''); setPending(false); }, [card.stage.id]);

  const stageOptions = (definition?.stages ?? []).filter((s) => s.active && s.id !== card.stage.id).sort(byPosition);
  const stage = stageOptions.find((s) => s.id === target);
  const role = stage?.role;
  const terminal = !!role && role !== 'open';
  const needsReason = role === 'lost' || role === 'cancelled';
  const reasonKind = role === 'lost' ? 'loss' : 'cancel';
  const reasons = closeReasons.filter((r) => r.active && r.kind === reasonKind);
  const canPending = card.kind === 'process' && role === 'finished';
  const withPending = canPending && pending;
  const openItems = (card.checklist ?? []).filter((i) => !i.done).length;
  const exempt = !!role && checklistExempt(card.kind, role, withPending);
  const blockedByChecklist = !!role && openItems > 0 && !exempt;
  const noReasonAvailable = needsReason && reasons.length === 0;

  if (readOnly) return null;
  if (!canMove) {
    return (
      <section className="fl-sec" aria-labelledby={`fl-mov-${card.id}`}>
        <h3 id={`fl-mov-${card.id}`}>Movimentar</h3>
        <p className="muted small fl-note">Sem permissão para movimentar (flow.move).</p>
      </section>
    );
  }

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!stage) return;
    onMove({
      stageId: stage.id,
      ...(needsReason ? { closeReasonId: reason } : {}),
      ...(withPending ? { closeWithPending: true } : {}),
    });
  };

  return (
    <section className="fl-sec" aria-labelledby={`fl-mov-${card.id}`}>
      <h3 id={`fl-mov-${card.id}`}>Movimentar</h3>
      <form className="fl-form" onSubmit={submit}>
        <label>Nova etapa
          <select value={target} onChange={(e) => { setTarget(e.target.value); setReason(''); setPending(false); }}>
            <option value="">Escolha uma etapa</option>
            {stageOptions.map((s) => {
              const denied = s.role !== 'open' && !canClose;
              return (
                <option key={s.id} value={s.id} disabled={denied}>
                  {s.name} ({ROLE_LABEL[s.role]}){denied ? ' · exige permissão de encerramento' : ''}
                </option>
              );
            })}
          </select>
        </label>
        {needsReason && (
          <label>Motivo de {role === 'lost' ? 'perda' : 'cancelamento'}
            <select value={reason} onChange={(e) => setReason(e.target.value)} disabled={noReasonAvailable}>
              <option value="">Escolha um motivo</option>
              {reasons.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
          </label>
        )}
        {noReasonAvailable && <p className="notice" role="status">Nenhum motivo ativo deste tipo. Cadastre um em Configuração.</p>}
        {canPending && (
          <label className="fl-check-inline">
            <input type="checkbox" checked={pending} onChange={(e) => setPending(e.target.checked)} />
            Finalizar com pendência (dispensa a trava do checklist; registrado na linha do tempo)
          </label>
        )}
        {role && exempt && openItems > 0 && (
          <p className="muted small" role="status">Esta saída dispensa a trava do checklist; o servidor registra a dispensa na linha do tempo.</p>
        )}
        {blockedByChecklist && (
          <p className="notice error" role="status">Conclua os {openItems} item(ns) pendente(s) do checklist antes de sair desta etapa.</p>
        )}
        {terminal && !canClose && <p className="muted small fl-note">Encerrar exige flow.close.</p>}
        <div className="row">
          <button className="primary" disabled={busy || !stage || (terminal && !canClose) || (needsReason && !reason) || blockedByChecklist || noReasonAvailable}>
            {terminal ? 'Encerrar flow nesta etapa' : 'Mover para etapa'}
          </button>
        </div>
      </form>
    </section>
  );
}

function AssignSection({ card, users, groups, canAssign, busy, onSave }: {
  card: FlowCard; users: Option[]; groups: Option[]; canAssign: boolean; busy: boolean;
  onSave: (body: { responsibleUserId: string; userIds: string[]; groupIds: string[] }) => void;
}) {
  const [responsible, setResponsible] = useState(card.responsible.userId);
  const [userIds, setUserIds] = useState<string[]>(card.assignments?.userIds ?? []);
  const [groupIds, setGroupIds] = useState<string[]>(card.assignments?.groupIds ?? []);
  useEffect(() => {
    setResponsible(card.responsible.userId);
    setUserIds(card.assignments?.userIds ?? []);
    setGroupIds(card.assignments?.groupIds ?? []);
  }, [card.id, card.version]); // eslint-disable-line react-hooks/exhaustive-deps

  const userOptions = users.some((u) => u.id === card.responsible.userId) ? users : [{ id: card.responsible.userId, name: card.responsible.name }, ...users];
  const others = userOptions.filter((u) => u.id !== responsible);
  const toggle = (list: string[], id: string, set: (v: string[]) => void) =>
    set(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

  if (!canAssign) {
    return (
      <section className="fl-sec" aria-labelledby={`fl-asg-${card.id}`}>
        <h3 id={`fl-asg-${card.id}`}>Responsável e atribuições</h3>
        <p className="small">Responsável: {card.responsible.name}</p>
        <p className="muted small fl-note">Sem permissão para reatribuir (flow.assign) ou flow encerrado.</p>
      </section>
    );
  }

  return (
    <section className="fl-sec" aria-labelledby={`fl-asg-${card.id}`}>
      <h3 id={`fl-asg-${card.id}`}>Responsável e atribuições</h3>
      <form className="fl-form" onSubmit={(e) => { e.preventDefault(); onSave({ responsibleUserId: responsible, userIds: userIds.filter((u) => u !== responsible), groupIds }); }}>
        <label>Responsável
          <select value={responsible} onChange={(e) => setResponsible(e.target.value)}>
            {userOptions.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
        </label>
        <fieldset className="fl-choice">
          <legend>Atribuídos a usuários</legend>
          {others.length === 0 && <p className="muted small">Nenhum outro usuário disponível.</p>}
          {others.map((u) => (
            <label key={u.id} className="fl-check-inline">
              <input type="checkbox" checked={userIds.includes(u.id)} onChange={() => toggle(userIds, u.id, setUserIds)} />
              {u.name}
            </label>
          ))}
        </fieldset>
        <fieldset className="fl-choice">
          <legend>Atribuídos a grupos (Equipe)</legend>
          {groups.length === 0 && <p className="muted small">Nenhum grupo disponível.</p>}
          {groups.map((g) => (
            <label key={g.id} className="fl-check-inline">
              <input type="checkbox" checked={groupIds.includes(g.id)} onChange={() => toggle(groupIds, g.id, setGroupIds)} />
              {g.name}
            </label>
          ))}
        </fieldset>
        <div className="row">
          <button className="primary" disabled={busy}>Salvar atribuições</button>
        </div>
      </form>
    </section>
  );
}

function TagSection({ card, tags, canEdit, busy, onSave }: {
  card: FlowCard; tags: Option[]; canEdit: boolean; busy: boolean; onSave: (tagIds: string[]) => void;
}) {
  const current = card.tags.map((t) => t.id);
  const [selected, setSelected] = useState<string[]>(current);
  const tagKey = current.join(',');
  useEffect(() => { setSelected(tagKey ? tagKey.split(',') : []); }, [card.id, card.version, tagKey]);
  const options = [...tags, ...card.tags.filter((t) => !tags.some((o) => o.id === t.id)).map((t) => ({ id: t.id, name: t.name }))];

  return (
    <section className="fl-sec" aria-labelledby={`fl-tag-${card.id}`}>
      <h3 id={`fl-tag-${card.id}`}>Tags do flow</h3>
      {!canEdit ? (
        <p className="muted small fl-note">Sem permissão para editar tags (flow.edit) ou flow encerrado.</p>
      ) : (
        <form className="fl-form" onSubmit={(e) => { e.preventDefault(); onSave(selected); }}>
          {options.length === 0 ? (
            <p className="muted small">Nenhuma tag de Flow ativa no catálogo.</p>
          ) : (
            <fieldset className="fl-choice">
              <legend>Tags de Flow</legend>
              {options.map((t) => (
                <label key={t.id} className="fl-check-inline">
                  <input type="checkbox" checked={selected.includes(t.id)} onChange={() => setSelected((cur) => cur.includes(t.id) ? cur.filter((x) => x !== t.id) : [...cur, t.id])} />
                  {t.name}
                </label>
              ))}
            </fieldset>
          )}
          <div className="row">
            <button className="primary" disabled={busy || options.length === 0}>Salvar tags</button>
          </div>
        </form>
      )}
      {!canEdit && card.tags.length === 0 && <p className="muted small">Nenhuma tag aplicada.</p>}
    </section>
  );
}

const TIMELINE_STEPS = [25, 50, 100];
function FlowTimeline({ flowId, tick, onOpenConversation, canOpenConversation }: { flowId: string; tick: number; onOpenConversation?: (conversationId: string) => void; canOpenConversation: boolean }) {
  const [page, setPage] = useState({ flowId, limit: TIMELINE_STEPS[0] });
  const [items, setItems] = useState<TimelineEvent[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const seq = useRef(0);
  const limit = page.flowId === flowId ? page.limit : TIMELINE_STEPS[0];

  useEffect(() => {
    const mine = ++seq.current;
    setLoading(true);
    setError('');
    api<TimelinePage>('GET', `/api/flows/${flowId}/timeline?limit=${limit}`)
      .then((d) => { if (mine === seq.current) { setItems(d.items); setHasMore(d.hasMore); } })
      // Falha da consulta atual descarta eventos de consultas anteriores (flow, página ou recarga).
      .catch((e) => { if (mine === seq.current) { setItems([]); setHasMore(false); setError(messageOf(e, 'Não foi possível carregar a linha do tempo.')); } })
      .finally(() => { if (mine === seq.current) setLoading(false); });
  }, [flowId, limit, tick, retry]);

  const nextStep = TIMELINE_STEPS[TIMELINE_STEPS.indexOf(limit) + 1];
  return (
    <section className="fl-sec" aria-labelledby={`fl-tl-${flowId}`}>
      <h3 id={`fl-tl-${flowId}`}>Linha do tempo</h3>
      {error && <p className="notice error" role="alert">{error} <button className="ghost" onClick={() => setRetry((n) => n + 1)}>Tentar novamente</button></p>}
      {loading && items.length === 0 && <p className="muted small" role="status">Carregando linha do tempo…</p>}
      {!loading && !error && items.length === 0 && <p className="muted small">Nenhum evento registrado.</p>}
      {items.length > 0 && (
        <ol className="fl-tl">
          {items.map((ev) => (
            <li key={ev.id}>
              <strong>{EVENT_LABEL[ev.eventType] ?? 'Evento'}</strong>
              {ev.status && <span className="badge">{STATUS_LABEL[ev.status as Status] ?? ev.status}</span>}
              {ev.origin === 'automation' && ev.eventType === 'created' && <span className="muted small">Iniciado por automação entre flows</span>}
              {(ev.eventType === 'conversation_started' || ev.eventType === 'created_from_conversation') && <span className="muted small">{ev.eventType === 'conversation_started' ? 'Protocolo registrado em Minhas Conversas' : 'Protocolo associado a este Flow'}
                {ev.conversationId && onOpenConversation && canOpenConversation && <> · <button type="button" className="link-button" onClick={() => onOpenConversation(ev.conversationId!)}>Abrir conversa</button></>}</span>}
              {ev.eventType === 'automation_run' && (
                <span className="muted small">{ev.automationOutcome === 'created'
                  ? 'Processo iniciado'
                  : `Não executada: ${AUTOMATION_REASON[ev.automationReason ?? ''] ?? 'motivo registrado'}`}</span>
              )}
              <span className="muted small">{ev.actorName} · {fmtDateTime(ev.createdAt)}</span>
              {ev.changedFields && ev.changedFields.length > 0 && (
                <span className="muted small">Campos: {ev.changedFields.map((f) => FIELD_LABEL[f] ?? f).join(', ')}</span>
              )}
            </li>
          ))}
        </ol>
      )}
      {hasMore && nextStep && (
        <button type="button" className="ghost" disabled={loading} onClick={() => setPage({ flowId, limit: nextStep })}>Carregar mais eventos</button>
      )}
      {hasMore && !nextStep && <p className="muted small">Exibindo os {limit} eventos mais recentes; a API não tem cursor.</p>}
    </section>
  );
}

// ---------- Criação ----------

function FlowCreate({ me, config, users, initialKind, onCreated, onCancel }: {
  me: Me; config: FlowConfig | null; users: Option[]; initialKind: Kind; onCreated: (id: string) => void; onCancel: () => void;
}) {
  const headingRef = useRef<HTMLHeadingElement | null>(null);
  useEffect(() => { headingRef.current?.focus(); }, []);
  const canAssign = can(me, 'flow.assign');
  const canValue = can(me, 'flow.value.view');
  const [kind, setKind] = useState<Kind>(initialKind);
  const [definitionId, setDefinitionId] = useState('');
  const [title, setTitle] = useState('');
  const [value, setValue] = useState('');
  const [close, setClose] = useState('');
  const [obs, setObs] = useState('');
  const [contactTerm, setContactTerm] = useState('');
  const [contactResults, setContactResults] = useState<Array<{ id: string; fullName: string; companyName?: string | null }>>([]);
  const [contactId, setContactId] = useState('');
  const [companyTerm, setCompanyTerm] = useState('');
  const [companyResults, setCompanyResults] = useState<Array<{ id: string; name: string }>>([]);
  const [companyId, setCompanyId] = useState('');
  const [responsible, setResponsible] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const defs = (config?.definitions ?? []).filter((d) => d.kind === kind && d.active);
  const chosen = defs.find((d) => d.id === definitionId) ?? defs[0];
  const showValue = canValue && kind === 'opportunity';
  const options = users.some((u) => u.id === me.user.id) ? users : [{ id: me.user.id, name: me.user.name }, ...users];
  const defaultResponsible = kind === 'process' ? chosen?.defaultResponsibleUserId ?? null : null;
  const responsibleOptions = defaultResponsible && !options.some((u) => u.id === defaultResponsible)
    ? [...options, { id: defaultResponsible, name: `${chosen?.defaultResponsibleName ?? 'Responsável padrão'}${chosen?.defaultResponsibleActive === false ? ' (inativo)' : ''}` }]
    : options;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!chosen) return setError('Escolha um modelo ativo para este tipo.');
    if (kind === 'process' && chosen.defaultResponsibleUserId && chosen.defaultResponsibleUserId !== me.user.id
      && !can(me, 'flow.assign')) {
      return setError('Este modelo define outra pessoa como responsável. A atribuição automática está indisponível enquanto flow.assign continuar como proposta; remova o padrão do modelo para criar o flow com você como responsável.');
    }
    const parsed = showValue ? parseBrl(value) : null;
    if (parsed === 'invalid') return setError('Valor inválido. Use reais, por exemplo 1500,00.');
    setBusy(true);
    try {
      const created = await api<FlowCard>('POST', '/api/flows', {
        kind,
        definitionId: chosen.id,
        title: title.trim(),
        ...(contactId ? { contactId } : {}),
        ...(companyId ? { companyId } : {}),
        expectedCloseOn: close || null,
        observations: obs.trim() || null,
        ...(showValue ? { valueCents: parsed } : {}),
        ...(canAssign && responsible && responsible !== (kind === 'process' ? chosen.defaultResponsibleUserId ?? null : null)
          ? { responsibleUserId: responsible } : {}),
      });
      onCreated(created.id);
    } catch (err) {
      setError(messageOf(err, 'Não foi possível criar o flow.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="fl-detail" aria-labelledby="fl-create-title">
      <header className="fl-detail-head">
        <h2 id="fl-create-title" ref={headingRef} tabIndex={-1}>Novo flow</h2>
        <button className="ghost" onClick={onCancel}>Cancelar</button>
      </header>
      {!can(me, 'flow.create') && <p className="notice error" role="alert">Sem permissão para criar flows (flow.create).</p>}
      <form className="fl-form" onSubmit={submit}>
        <label>Tipo
          <select value={kind} onChange={(e) => { setKind(e.target.value as Kind); setDefinitionId(''); setResponsible(''); }}>
            <option value="opportunity">Oportunidade</option>
            <option value="process">Processo</option>
          </select>
        </label>
        <label>Modelo
          <select value={chosen?.id ?? ''} onChange={(e) => { setDefinitionId(e.target.value); setResponsible(''); }} disabled={defs.length === 0}>
            {defs.length === 0 && <option value="">Nenhum modelo ativo deste tipo</option>}
            {defs.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
        </label>
        {defs.length === 0 && <p className="muted small">Modelos novos nascem inativos. Ative um modelo em Configuração antes de criar flows.</p>}
        <label>Título
          <input required minLength={3} maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} />
        </label>
        {can(me, 'contact.read') && <fieldset className="fl-choice"><legend>Vínculos opcionais</legend>
          <label>Buscar contato (nome, mínimo 3 letras)
            <input value={contactTerm} onChange={(e) => setContactTerm(e.target.value)} />
          </label>
          <button type="button" disabled={contactTerm.trim().length < 3} onClick={() => void api<{items:Array<{id:string;fullName:string;companyName?:string|null}>}>('POST','/api/contacts/search',{by:'name',q:contactTerm.trim(),sort:'name',dir:'asc'}).then(d=>setContactResults(d.items)).catch(e=>setError(messageOf(e,'Busca de contatos indisponível.')))}>Buscar contato</button>
          <select aria-label="Contato vinculado" value={contactId} onChange={(e) => setContactId(e.target.value)}><option value="">Sem contato</option>{contactResults.map(c=><option key={c.id} value={c.id}>{c.fullName}{c.companyName ? ` · ${c.companyName}` : ''}</option>)}</select>
          <label>Buscar empresa
            <input value={companyTerm} onChange={(e) => setCompanyTerm(e.target.value)} />
          </label>
          <button type="button" disabled={companyTerm.trim().length < 2} onClick={() => void api<{items:Array<{id:string;name:string}>}>('GET',`/api/companies?q=${encodeURIComponent(companyTerm.trim())}&limit=50`).then(d=>setCompanyResults(d.items)).catch(e=>setError(messageOf(e,'Busca de empresas indisponível.')))}>Buscar empresa</button>
          <select aria-label="Empresa vinculada" value={companyId} onChange={(e) => setCompanyId(e.target.value)}><option value="">Sem empresa</option>{companyResults.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select>
        </fieldset>}
        {showValue && (
          <label>Valor (R$)
            <input inputMode="decimal" value={value} placeholder="Opcional" onChange={(e) => setValue(e.target.value)} />
          </label>
        )}
        <label>Previsão de fechamento
          <input type="date" value={close} onChange={(e) => setClose(e.target.value)} />
        </label>
        <label>Observações
          <textarea rows={3} maxLength={1000} value={obs} onChange={(e) => setObs(e.target.value)} />
        </label>
        {canAssign ? (
          <label>Responsável
            <select value={responsible || defaultResponsible || me.user.id} onChange={(e) => setResponsible(e.target.value)}>
              {responsibleOptions.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
          </label>
        ) : (
          <p className="muted small fl-note">{kind === 'process' && chosen?.defaultResponsibleUserId
            ? `Responsável padrão do modelo: ${chosen.defaultResponsibleName ?? 'usuário configurado'}.`
            : 'O flow nasce com você como responsável.'} Atribuir manualmente a outra pessoa exige flow.assign.</p>
        )}
        {error && <p className="error small" role="alert">{error}</p>}
        <div className="row">
          <button className="primary" disabled={busy || !chosen || title.trim().length < 3 || !can(me, 'flow.create')}>Criar flow</button>
        </div>
      </form>
    </section>
  );
}

// ---------- Configuração (FLW-19) ----------

// Tarefas internas da fatia FLW-15–17. Atividades por canal seguem indisponíveis.
function FlowTasks({ me, users }: { me: Me; users: Option[] }) {
  type Task = { id: string; title: string; activityType: string; dueAt: string|null; status: 'open'|'done'; bucket: string; flowId: string|null; flowTitle: string|null; checklistItemId?: string|null };
  type TaskView = 'cards' | 'list' | 'calendar';
  const [items, setItems] = useState<Task[]>([]);
  const [limit, setLimit] = useState(25);
  const [hasMore, setHasMore] = useState(false);
  const [assignment, setAssignment] = useState<'assigned'|'created'>('assigned');
  const [status, setStatus] = useState<'open'|'done'|'all'>('open');
  const [bucket, setBucket] = useState('all');
  const [view, setView] = useState<TaskView>('cards');
  const [calendarMonth, setCalendarMonth] = useState(() => {
    const now = new Date();
    return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  });
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [title, setTitle] = useState('');
  const [activity, setActivity] = useState('Ligação');
  const [dueAt, setDueAt] = useState('');
  const [flowId, setFlowId] = useState('');
  const [assignee, setAssignee] = useState(me.user.id);
  // Só a carga mais recente altera a lista. Ao mudar filtros a lista é limpa; ao carregar mais, os itens atuais ficam na tela.
  const loadSeq = useRef(0);
  const filterKey = useRef('');
  const moreRef = useRef<HTMLButtonElement>(null);
  const moreStatusRef = useRef<HTMLParagraphElement>(null);
  const moreRequested = useRef(false);
  const load = useCallback(async () => {
    const seq = ++loadSeq.current;
    const key = `${assignment}|${status}|${bucket}`;
    if (filterKey.current !== key) { filterKey.current = key; setItems([]); setHasMore(false); }
    setLoading(true); setError('');
    try {
      const d = await api<{items:Task[];hasMore:boolean}>('GET', `/api/flow-tasks?assignment=${assignment}&status=${status}&bucket=${bucket}&limit=${limit}`);
      if (seq !== loadSeq.current) return;
      setItems(d.items); setHasMore(d.hasMore);
    }
    catch(e) { if (seq === loadSeq.current) setError(messageOf(e,'Não foi possível carregar tarefas.')); }
    finally { if (seq === loadSeq.current) setLoading(false); }
  }, [assignment,status,bucket,limit]);
  useEffect(()=>{void load();},[load]);
  // Depois de "Carregar mais": se o botão sumiu (não há mais resultados), o foco vai para o aviso de contagem, que continua visível.
  useEffect(() => {
    if (loading || !moreRequested.current) return;
    moreRequested.current = false;
    if (!moreRef.current) moreStatusRef.current?.focus();
  }, [loading]);
  const create = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setError(''); setNotice('');
    try { await api('POST','/api/flow-tasks',{title:title.trim(),activityType:activity,dueAt:new Date(dueAt).toISOString(),...(flowId.trim()?{flowId:flowId.trim()}:{}),...(assignee!==me.user.id?{assigneeUserId:assignee}:{})}); setTitle(''); setDueAt(''); setFlowId(''); setNotice('Tarefa criada.'); await load(); }
    catch(e) { setError(messageOf(e,'Não foi possível criar tarefa.')); }
    finally { setBusy(false); }
  };
  const change = async (task:Task, action:'complete'|'reopen') => {
    setBusy(true); setError(''); setNotice('');
    try {
      if (task.checklistItemId && task.flowId) await api('POST', `/api/flows/${task.flowId}/checklist/${task.checklistItemId}/${action}`, {});
      else await api('POST',`/api/flow-tasks/${task.id}/${action}`,{});
      setNotice(action==='complete'?'Tarefa concluída.':'Tarefa reaberta.'); await load();
    }
    catch(e) { setError(messageOf(e,'Não foi possível atualizar tarefa.')); }
    finally { setBusy(false); }
  };
  const activityTypes=['WhatsApp','Telegram','Direct','Facebook','Ligação','E-mail','Conference call','Video conference','Reunião presencial','Evento','Envio de proposta'];
  const bucketLabel: Record<string, string> = { overdue: 'Atrasada', today: 'Hoje', week: 'Esta semana', next_week: 'Próxima semana', month: 'Este mês', later: 'Mais tarde', all: 'Em aberto' };
  const monthYear = calendarMonth.getUTCFullYear();
  const monthIndex = calendarMonth.getUTCMonth();
  const firstWeekday = new Date(Date.UTC(monthYear, monthIndex, 1)).getUTCDay();
  const daysInMonth = new Date(Date.UTC(monthYear, monthIndex + 1, 0)).getUTCDate();
  const monthLabel = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(calendarMonth);
  const monthTasks = items.filter((task) => {
    if (!task.dueAt) return false;
    const date = new Date(task.dueAt);
    return date.getUTCFullYear() === monthYear && date.getUTCMonth() === monthIndex;
  });
  const tasksByDay = new Map<number, Task[]>();
  for (const task of monthTasks) {
    if (!task.dueAt) continue;
    const day = new Date(task.dueAt).getUTCDate();
    tasksByDay.set(day, [...(tasksByDay.get(day) ?? []), task]);
  }
  const calendarRowCount = Math.ceil((firstWeekday + daysInMonth) / 7);
  const utcTime = (iso: string) => new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'UTC' }).format(new Date(iso));
  // Contrato LOCAL-FLOWS: janelas de vencimento em UTC enquanto o fuso da organização segue pendente. Cards, lista e calendário
  // exibem o prazo no mesmo referencial (UTC) para que dia e hora coincidam com as janelas e o calendário.
  const utcDateTime = (iso: string) => `${new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'UTC' }).format(new Date(iso))} UTC`;
  const duePreview = dueAt && !Number.isNaN(new Date(dueAt).getTime()) ? utcDateTime(new Date(dueAt).toISOString()) : '';
  const actionButton = (task: Task) => {
    const allowed = canActOnTask(me, task);
    return <button type="button" className="ghost" disabled={busy || !allowed} title={allowed ? undefined : 'Exige a permissão de gestão de tarefas'} onClick={() => void change(task, task.status === 'done' ? 'reopen' : 'complete')}>
      {task.status === 'done' ? 'Reabrir' : 'Concluir'}
    </button>;
  };
  const taskMeta = (task: Task) => `${task.activityType} · ${task.dueAt ? utcDateTime(task.dueAt) : 'Sem prazo individual'}${task.flowTitle ? ` · ${task.flowTitle}` : ''}`;
  const taskStatus = (task: Task) => task.status === 'done' ? 'Concluída' : (bucketLabel[task.bucket] ?? 'Em aberto');
  const calendarCells = Array.from({ length: calendarRowCount * 7 }, (_, cell) => {
    const day = cell - firstWeekday + 1;
    const valid = day > 0 && day <= daysInMonth;
    const dayTasks = valid ? (tasksByDay.get(day) ?? []) : [];
    const dateLabel = valid ? `${String(day).padStart(2, '0')}/${String(monthIndex + 1).padStart(2, '0')}/${monthYear}` : '';
    return (
      <td key={cell} className={valid ? 'fl-calendar-day' : 'fl-calendar-day outside'}>
        {valid && <>
          <time dateTime={`${monthYear}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`}>{day}</time>
          {dayTasks.length > 0 && <span className="fl-calendar-count">{dayTasks.length} {dayTasks.length === 1 ? 'tarefa' : 'tarefas'}<span className="sr-only"> em {dateLabel}</span></span>}
        </>}
      </td>
    );
  });
  return <section className="fl-panel" aria-labelledby="fl-tasks-title"><div className="fl-panel-head"><h2 id="fl-tasks-title">Tarefas internas</h2><span className="muted small">O prazo é digitado no horário local do seu dispositivo. Prazos, janelas de vencimento, filtros e calendário são exibidos em UTC, porque o fuso da organização ainda não é usado.</span></div>
    {error&&<p className="notice error" role="alert">{error}<button className="ghost" onClick={()=>void load()}>Tentar novamente</button></p>}{notice&&<p className="notice ok" role="status">{notice}</p>}
    {!can(me,'flow.task.manage')&&<p className="notice" role="status">Suas tarefas pessoais estão em modo de leitura. Itens de checklist atribuídos a você podem ser concluídos sem acesso ao restante do flow.</p>}
    {can(me,'flow.task.manage')&&<form className="fl-form fl-form-inline" onSubmit={create}><label>Título<input minLength={3} maxLength={120} required value={title} onChange={e=>setTitle(e.target.value)}/></label><label>Tipo<select value={activity} onChange={e=>setActivity(e.target.value)} aria-describedby="fl-task-type-help">{activityTypes.map(t=><option key={t}>{t}</option>)}</select></label><span id="fl-task-type-help" className="muted small">O tipo só classifica a tarefa interna: nenhuma mensagem, ligação, e-mail ou reunião é iniciada por aqui.</span><label>Prazo (digite no horário local)<input required type="datetime-local" value={dueAt} onChange={e=>setDueAt(e.target.value)} aria-describedby="fl-task-due-help"/></label><span id="fl-task-due-help" className="muted small">{duePreview ? `Será exibido como ${duePreview} na lista, nos cards e no calendário.` : 'Entrada no horário local; a exibição e os filtros de vencimento usam UTC.'}</span><label>ID do Flow (opcional)<input value={flowId} onChange={e=>setFlowId(e.target.value)} aria-describedby="fl-task-flow-help"/></label><span id="fl-task-flow-help" className="muted small">Vincule um flow visível; IDs inexistentes ou fora do escopo são recusados.</span>{can(me,'flow.task.assign')&&users.length>0?<label>Atribuir a<select value={assignee} onChange={e=>setAssignee(e.target.value)}>{users.map(u=><option key={u.id} value={u.id}>{u.name}</option>)}</select></label>:can(me,'flow.task.assign')&&<p className="muted small">Atribuição a outra pessoa indisponível: a lista de responsáveis não está disponível para seu perfil.</p>}<button className="primary" disabled={busy||title.trim().length<3||!dueAt}>Criar tarefa</button></form>}
    <div className="fl-filters"><label>Lista<select value={assignment} onChange={e=>{setAssignment(e.target.value as 'assigned'|'created');setLimit(25)}}><option value="assigned">Atribuídas a mim</option><option value="created">Criadas por mim</option></select></label><label>Status<select value={status} onChange={e=>{setStatus(e.target.value as typeof status);setLimit(25)}}><option value="open">Abertas</option><option value="done">Concluídas</option><option value="all">Todas</option></select></label><label>Vencimento (janelas em UTC)<select value={bucket} onChange={e=>{setBucket(e.target.value);setLimit(25)}}>{[['all','Todas'],['overdue','Atrasadas'],['today','Hoje'],['week','Esta semana'],['next_week','Próxima semana'],['month','Este mês'],['later','Mais tarde']].map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label></div>
    <div className="fl-task-views" role="group" aria-label="Modo de visualização das tarefas">
      <span className="muted small">Visualizar como</span>
      {([['cards', 'Cards'], ['list', 'Lista'], ['calendar', 'Calendário']] as const).map(([value, label]) => (
        <button key={value} type="button" className={view === value ? 'qt on' : 'qt'} aria-pressed={view === value} onClick={() => setView(value)}>{label}</button>
      ))}
    </div>
    {loading && items.length === 0 && view !== 'calendar' ? <EmptyState tone="loading" compact title="Carregando tarefas…" /> : view === 'calendar' ? (
      <section className="fl-calendar-wrap" aria-label={`Calendário de tarefas · ${monthLabel} UTC`}>
        <div className="fl-calendar-head"><button type="button" className="ghost" aria-label="Mês anterior" onClick={() => setCalendarMonth((current) => new Date(Date.UTC(current.getUTCFullYear(), current.getUTCMonth() - 1, 1)))}>‹</button><h3>{monthLabel} · UTC</h3><button type="button" className="ghost" aria-label="Próximo mês" onClick={() => setCalendarMonth((current) => new Date(Date.UTC(current.getUTCFullYear(), current.getUTCMonth() + 1, 1)))}>›</button></div>
        <p className="muted small">O calendário mostra os itens carregados pelos filtros atuais; a API não oferece consulta por intervalo de datas.</p>
        <div className="fl-calendar-scroll" tabIndex={0} aria-label="Calendário mensal, use rolagem horizontal se necessário"><table className="fl-calendar"><caption className="sr-only">Prazos das tarefas em UTC para {monthLabel}</caption><thead><tr>{['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'].map((day) => <th key={day} scope="col">{day}</th>)}</tr></thead><tbody>{Array.from({ length: calendarRowCount }, (_, row) => <tr key={row}>{calendarCells.slice(row * 7, row * 7 + 7)}</tr>)}</tbody></table></div>
        {loading && items.length === 0 ? <EmptyState tone="loading" compact title="Carregando tarefas…" /> : monthTasks.length === 0 ? <p className="muted small">Nenhuma tarefa deste mês entre os resultados carregados. Use os filtros ou carregue mais tarefas.</p> : <>
          <h4 className="fl-calendar-tasks-title">Tarefas com prazo em {monthLabel} · {monthTasks.length}</h4>
          <ul className="fl-task-cards">{monthTasks.map((task) => <li key={task.id}><article><div className="fl-task-card-head"><strong>{task.title}</strong><span className="badge">{taskStatus(task)}</span></div><p className="muted small">{utcTime(task.dueAt!)} UTC · {task.activityType}{task.flowTitle ? ` · ${task.flowTitle}` : ''}</p>{actionButton(task)}</article></li>)}</ul>
        </>}
      </section>
    ) : items.length === 0 ? <EmptyState icon="checks" compact title={status === 'done' ? 'Nenhuma tarefa concluída' : bucket !== 'all' ? 'Nenhuma tarefa nesta janela de vencimento' : 'Nenhuma tarefa encontrada'}>{assignment === 'created' ? 'Tarefas criadas por você aparecem aqui.' : 'Tarefas e itens de checklist atribuídos a você aparecem aqui.'}</EmptyState> : view === 'cards' ? (
      <ul className="fl-task-cards">{items.map((task) => <li key={task.id}><article><div className="fl-task-card-head"><strong>{task.title}</strong><span className="badge">{taskStatus(task)}</span></div><p className="muted small">{taskMeta(task)}</p>{actionButton(task)}</article></li>)}</ul>
    ) : (
      <ul className="fl-task-list">{items.map((task) => <li key={task.id}><div><strong>{task.title}</strong><span className="muted small">{task.activityType} · {task.dueAt ? utcDateTime(task.dueAt) : 'Sem prazo individual'}</span></div><span className="muted small">{task.flowTitle ?? 'Tarefa sem flow vinculado'}</span><span className="badge">{taskStatus(task)}</span>{actionButton(task)}</li>)}</ul>
    )}
    {hasMore&&limit<100&&<button ref={moreRef} className="ghost fl-more" aria-disabled={loading || undefined} onClick={()=>{ if (loading) return; moreRequested.current = true; setLimit(v=>Math.min(100,v+25)); }}>{loading ? 'Carregando mais tarefas…' : 'Carregar mais tarefas'}</button>}{hasMore&&limit===100&&<p className="muted small">Há mais resultados; a API não oferece cursor além do limite 100.</p>}
    <p ref={moreStatusRef} tabIndex={-1} className="muted small" role="status">{loading && items.length > 0 ? 'Atualizando tarefas…' : items.length > 0 ? `Exibindo ${items.length} ${items.length === 1 ? 'tarefa' : 'tarefas'}.` : ''}</p>
    <p className="muted small">O tipo da tarefa é apenas uma classificação. Execução da atividade pelo canal (envio de mensagem, ligação, e-mail ou agendamento de reunião) e tipos personalizados ainda não estão disponíveis nesta versão.</p>
  </section>;
}

/** Checklist actions require current assignment, enforced by the API under a flow row lock. */
export function canActOnTask(me: Me, task: { checklistItemId?: string | null }): boolean {
  return task.checklistItemId ? true : can(me, 'flow.task.manage');
}

function FlowConfigPanel({ config, reload, users, groups }: { config: FlowConfig | null; reload: () => Promise<void>; users: Option[]; groups: Option[] }) {
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [selectedDef, setSelectedDef] = useState('');
  const [newKind, setNewKind] = useState<Kind>('opportunity');
  const [newName, setNewName] = useState('');

  if (!config) return <section className="card"><p className="muted" role="status">Carregando configuração…</p></section>;
  const definition = config.definitions.find((d) => d.id === selectedDef);

  const save = async (action: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await action();
      setNotice(ok);
      await reload();
    } catch (e) {
      setError(messageOf(e, 'Não foi possível salvar a configuração.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fl-config">
      <p className="muted small">
        Modelos novos nascem inativos. Um modelo só fica ativo com etapa aberta e estados obrigatórios; o servidor valida cada alteração.
        Não há exclusão: itens e etapas são inativados.
      </p>
      {error && <p className="notice error" role="alert">{error}</p>}
      {notice && <p className="notice ok" role="status">{notice}</p>}

      <section className="card" aria-labelledby="fl-cfg-defs">
        <h2 id="fl-cfg-defs">Modelos de oportunidade e processo</h2>
        <form className="fl-form fl-form-inline" onSubmit={(e) => { e.preventDefault(); void save(() => api('POST', '/api/flow-definitions', { kind: newKind, name: newName.trim() }), 'Modelo criado como rascunho (inativo).').then(() => setNewName('')); }}>
          <label>Tipo
            <select value={newKind} onChange={(e) => setNewKind(e.target.value as Kind)}>
              <option value="opportunity">Oportunidade</option>
              <option value="process">Processo</option>
            </select>
          </label>
          <label>Nome do modelo (3 a 80)
            <input minLength={3} maxLength={80} value={newName} onChange={(e) => setNewName(e.target.value)} />
          </label>
          <button className="primary" disabled={busy || newName.trim().length < 3}>Criar modelo</button>
        </form>
        {config.definitions.length === 0 && <p className="muted">Nenhum modelo cadastrado.</p>}
        <ul className="fl-cfg-list">
          {config.definitions.map((d) => (
            <DefinitionRow key={d.id} def={d} busy={busy} selected={d.id === selectedDef} onSelect={() => setSelectedDef(d.id)}
              onRename={(name) => save(() => api('PATCH', `/api/flow-definitions/${d.id}`, { name }), 'Nome do modelo salvo.')}
              users={users}
              onDefaultResponsibleChange={(userId) => save(
                () => api('PATCH', `/api/flow-definitions/${d.id}`, { defaultResponsibleUserId: userId || null }),
                userId ? 'Responsável padrão do processo salvo.' : 'Responsável padrão removido.',
              )}
              onToggle={() => save(() => api('PATCH', `/api/flow-definitions/${d.id}`, { active: !d.active }), d.active ? 'Modelo inativado.' : 'Modelo ativado.')} />
          ))}
        </ul>
      </section>

      {definition && <DefinitionEditor def={definition} busy={busy} save={save} users={users} groups={groups} />}

      <ReasonsSection reasons={config.closeReasons} busy={busy} save={save} />

      <AutomationSection config={config} />
    </div>
  );
}

function DefinitionRow({ def, busy, selected, onSelect, onRename, onToggle, users, onDefaultResponsibleChange }: {
  def: ConfigDefinition; busy: boolean; selected: boolean; onSelect: () => void;
  onRename: (name: string) => Promise<void>; onToggle: () => Promise<void>;
  users: Option[]; onDefaultResponsibleChange: (userId: string) => Promise<void>;
}) {
  const [name, setName] = useState(def.name);
  useEffect(() => setName(def.name), [def.name]);
  return (
    <li className="fl-cfg-row">
      <label className="fl-cfg-name">Nome do modelo
        <input value={name} minLength={3} maxLength={80} onChange={(e) => setName(e.target.value)} aria-label={`Nome do modelo ${def.name}`} />
      </label>
      {def.kind === 'process' && <label>Responsável padrão do processo
        <select value={def.defaultResponsibleUserId ?? ''} disabled={busy} onChange={(e) => void onDefaultResponsibleChange(e.target.value)}>
          <option value="">Sem padrão (responsável de quem cria)</option>
          {def.defaultResponsibleUserId && !users.some((u) => u.id === def.defaultResponsibleUserId) && (
            <option value={def.defaultResponsibleUserId} disabled>
              {def.defaultResponsibleName ?? 'Usuário configurado'}{def.defaultResponsibleActive === false ? ' (inativo)' : ' (indisponível)'}
            </option>
          )}
          {users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
        </select>
      </label>}
      <span className="muted small">{KIND_LABEL[def.kind]} · {def.active ? 'Ativo' : 'Inativo ou rascunho'} · {def.stages.length} etapa(s)</span>
      <div className="row">
        <button disabled={busy || name.trim().length < 3 || name.trim() === def.name} onClick={() => void onRename(name.trim())}>Salvar nome</button>
        <button disabled={busy} onClick={() => void onToggle()}>{def.active ? 'Inativar modelo' : 'Ativar modelo'}</button>
        <button aria-pressed={selected} className={selected ? 'primary' : ''} onClick={onSelect}>{selected ? 'Editando etapas' : 'Editar etapas'}</button>
      </div>
    </li>
  );
}

function DefinitionEditor({ def, busy, save, users, groups }: {
  def: ConfigDefinition; busy: boolean; save: (action: () => Promise<unknown>, ok: string) => Promise<void>; users: Option[]; groups: Option[];
}) {
  const [name, setName] = useState('');
  const [percent, setPercent] = useState('0');
  const [role, setRole] = useState<Role>('open');
  const [position, setPosition] = useState('');
  const [localError, setLocalError] = useState('');
  const roles = ROLES_BY_KIND[def.kind];
  const stages = def.stages.slice().sort(byPosition);
  const openStages = stages.filter((s) => s.role === 'open' && s.active);

  const addStage = (e: React.FormEvent) => {
    e.preventDefault();
    const pct = Number(percent);
    if (!Number.isInteger(pct) || pct < 0 || pct > 100) return setLocalError('Percentual deve ser inteiro de 0 a 100.');
    if (name.trim().length < 3) return setLocalError('Nome da etapa: pelo menos 3 caracteres.');
    setLocalError('');
    const body: Record<string, unknown> = { name: name.trim(), percent: pct, role };
    if (position.trim()) body.position = Number(position);
    void save(() => api('POST', `/api/flow-definitions/${def.id}/stages`, body), 'Etapa criada.').then(() => { setName(''); setPosition(''); });
  };

  return (
    <section className="card" aria-labelledby="fl-cfg-stages">
      <h2 id="fl-cfg-stages">Etapas de {def.name}</h2>
      {stages.length === 0 && <p className="muted">Nenhuma etapa. Um modelo ativo precisa de etapa aberta e dos estados obrigatórios.</p>}
      <ul className="fl-cfg-list">
        {stages.map((s) => <StageRow key={`${s.id}-${s.position}-${s.percent}-${s.name}-${s.active}`} stage={s} defId={def.id} busy={busy} save={save} users={users} groups={groups} />)}
      </ul>
      <p className="muted small">Obrigatórios para ativar: oportunidade (Ganho, Perdido, Cancelado); processo (Finalizado, Perdido, Cancelado). Percentuais não decrescem pela ordem das etapas.</p>

      <form className="fl-form fl-form-inline" onSubmit={addStage} aria-label="Nova etapa">
        <label>Nome da etapa
          <input minLength={3} maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label>Percentual
          <input type="number" min={0} max={100} step={1} value={percent} onChange={(e) => setPercent(e.target.value)} />
        </label>
        <label>Papel
          <select value={role} onChange={(e) => setRole(e.target.value as Role)}>
            {roles.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
          </select>
        </label>
        <label>Posição (opcional)
          <input type="number" min={1} max={1000} step={1} value={position} onChange={(e) => setPosition(e.target.value)} />
        </label>
        <button className="primary" disabled={busy}>Adicionar etapa</button>
      </form>
      {localError && <p className="error small" role="alert">{localError}</p>}

      {openStages.length > 0 && <h3 className="fl-cfg-sub">Checklist padrão por etapa aberta</h3>}
      {openStages.map((s) => <ChecklistEditor key={s.id} defId={def.id} stage={s} busy={busy} save={save} />)}
    </section>
  );
}

function StageRow({ stage, defId, busy, save, users, groups }: {
  stage: ConfigStage; defId: string; busy: boolean; save: (action: () => Promise<unknown>, ok: string) => Promise<void>; users: Option[]; groups: Option[];
}) {
  const [name, setName] = useState(stage.name);
  const [percent, setPercent] = useState(String(stage.percent));
  const [position, setPosition] = useState(String(stage.position));
  const [userIds, setUserIds] = useState(stage.assignments.userIds);
  const [groupIds, setGroupIds] = useState(stage.assignments.groupIds);
  useEffect(() => { setUserIds(stage.assignments.userIds); setGroupIds(stage.assignments.groupIds); }, [stage.assignments.userIds.join(','), stage.assignments.groupIds.join(',')]);
  const pct = Number(percent);
  const pos = Number(position);
  const valid = name.trim().length >= 3 && Number.isInteger(pct) && pct >= 0 && pct <= 100 && Number.isInteger(pos) && pos >= 1 && pos <= 1000;
  const changed = name.trim() !== stage.name || pct !== stage.percent || pos !== stage.position;
  return (
    <li className="fl-cfg-row fl-stage-row">
      <span className="fl-stage-main"><strong>{stage.name}</strong> <span className="badge">{ROLE_LABEL[stage.role]}</span>{!stage.active && <span className="badge warn">Inativa</span>}</span>
      <label>Nome
        <input aria-label={`Nome da etapa ${stage.name}`} minLength={3} maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <label>%
        <input aria-label={`Percentual da etapa ${stage.name}`} type="number" min={0} max={100} value={percent} onChange={(e) => setPercent(e.target.value)} />
      </label>
      <label>Posição
        <input aria-label={`Posição da etapa ${stage.name}`} type="number" min={1} max={1000} value={position} onChange={(e) => setPosition(e.target.value)} />
      </label>
      <div className="row">
        <button disabled={busy || !valid || !changed}
          onClick={() => void save(() => api('PATCH', `/api/flow-definitions/${defId}/stages/${stage.id}`, { name: name.trim(), percent: pct, position: pos }), 'Etapa salva.')}>Salvar etapa</button>
        <button disabled={busy} onClick={() => void save(() => api('PATCH', `/api/flow-definitions/${defId}/stages/${stage.id}`, { active: !stage.active }), stage.active ? 'Etapa inativada.' : 'Etapa reativada.')}>
          {stage.active ? 'Inativar' : 'Reativar'}
        </button>
      </div>
      <fieldset className="fl-choice" style={{ flex: '1 1 100%' }}><legend>Atribuições desta etapa (configuradas, sem atribuição automática)</legend>
        {users.length ? <label>Usuários<select multiple size={Math.min(4,Math.max(2,users.length))} value={userIds} onChange={e=>setUserIds(Array.from(e.currentTarget.selectedOptions).map(o=>o.value))}>{users.map(u=><option key={u.id} value={u.id}>{u.name}</option>)}</select></label> : <p className="muted small">Lista de usuários indisponível sem contact.read.</p>}
        {groups.length ? <label>Grupos ativos<select multiple size={Math.min(4,Math.max(2,groups.length))} value={groupIds} onChange={e=>setGroupIds(Array.from(e.currentTarget.selectedOptions).map(o=>o.value))}>{groups.map(g=><option key={g.id} value={g.id}>{g.name}</option>)}</select></label> : <p className="muted small">Lista de grupos indisponível.</p>}
        <button disabled={busy||userIds.length>50||groupIds.length>50||JSON.stringify(userIds)===JSON.stringify(stage.assignments.userIds)&&JSON.stringify(groupIds)===JSON.stringify(stage.assignments.groupIds)} onClick={()=>void save(()=>api('PATCH',`/api/flow-definitions/${defId}/stages/${stage.id}`,{userIds,groupIds}),'Atribuições da etapa salvas.')}>Salvar atribuições</button>
      </fieldset>
    </li>
  );
}

function ChecklistEditor({ defId, stage, busy, save }: {
  defId: string; stage: ConfigStage; busy: boolean; save: (action: () => Promise<unknown>, ok: string) => Promise<void>;
}) {
  const [label, setLabel] = useState('');
  const items = stage.checklist.slice().sort(byPosition);
  return (
    <section className="fl-cfg-check" aria-label={`Checklist da etapa ${stage.name}`}>
      <h4>{stage.name}</h4>
      {items.length === 0 && <p className="muted small">Sem itens padrão.</p>}
      <ul className="fl-check">
        {items.map((item) => (
          <li key={item.id}>
            <span className="fl-check-label">{item.label}</span>
            <span className={item.active ? 'badge' : 'badge warn'}>{item.active ? 'Ativo' : 'Inativo'}</span>
            <button disabled={busy} onClick={() => void save(() => api('PATCH', `/api/flow-definitions/${defId}/stages/${stage.id}/checklist-items/${item.id}`, { active: !item.active }), item.active ? 'Item inativado.' : 'Item reativado.')}>
              {item.active ? 'Inativar' : 'Reativar'}
            </button>
          </li>
        ))}
      </ul>
      <form className="fl-form fl-form-inline" onSubmit={(e) => { e.preventDefault(); void save(() => api('POST', `/api/flow-definitions/${defId}/stages/${stage.id}/checklist-items`, { label: label.trim() }), 'Item adicionado.').then(() => setLabel('')); }}>
        <label>Novo item do checklist (3 a 120)
          <input minLength={3} maxLength={120} value={label} onChange={(e) => setLabel(e.target.value)} />
        </label>
        <button className="primary" disabled={busy || label.trim().length < 3}>Adicionar item</button>
      </form>
    </section>
  );
}

// ---------- Automações entre flows (FLW-18) ----------
// Somente oportunidade ganha -> processo. A prévia é leitura; a ativação envia o token da prévia e o servidor recusa se a regra mudou.

interface AutomationRule {
  id: string; trigger: string; active: boolean; configRevision: number;
  source: { definitionId: string; name: string; kind: Kind; active: boolean };
  target: { definitionId: string; name: string; kind: Kind; active: boolean };
}
interface AutomationPreview {
  rule: AutomationRule;
  target: { definitionId: string; name: string; active: boolean; firstOpenStage: { id: string; name: string } | null };
  ready: boolean;
  counts: { wonOpportunities: number; wouldCreate: number; skippedNoContact: number; alreadyProcessed: number };
  reviewToken: string;
}
interface AutomationExecution { id: string; status: 'created' | 'skipped'; reasonCode: string | null; createdAt: string }

const AUTOMATION_REASON: Record<string, string> = {
  no_contact: 'oportunidade sem contato',
  target_inactive: 'modelo de destino inativo',
  no_open_stage: 'destino sem etapa aberta ativa',
};

/** Mensagem de resultado da movimentação: códigos e contagens, sem dados de contato. */
function automationNote(items: AutomationOutcomeView[] | undefined): string {
  if (!items || items.length === 0) return 'Etapa movida.';
  const created = items.filter((i) => i.status === 'created').length;
  const parts = ['Etapa movida.'];
  if (created > 0) parts.push(created === 1 ? 'Um processo foi iniciado pela automação entre flows.' : `${created} processos foram iniciados pela automação entre flows.`);
  for (const s of items.filter((i) => i.status === 'skipped')) {
    parts.push(`Automação não executada: ${AUTOMATION_REASON[s.reasonCode ?? ''] ?? 'motivo registrado'}.`);
  }
  return parts.join(' ');
}

function RulePreview({ preview: pv }: { preview: AutomationPreview }) {
  return (
    <div className="fl-rule-preview" role="region" aria-label={`Prévia: ${pv.rule.source.name} para ${pv.target.name}`}>
      <p className="small">
        Destino <strong>{pv.target.name}</strong>
        {pv.target.firstOpenStage ? <>, primeira etapa <strong>{pv.target.firstOpenStage.name}</strong></> : ' (sem etapa aberta ativa)'}.
      </p>
      <dl className="fl-kv">
        <dt>Oportunidades ganhas no modelo</dt><dd>{pv.counts.wonOpportunities}</dd>
        <dt>Elegíveis (com contato e sem processo desta regra)</dt><dd>{pv.counts.wouldCreate}</dd>
        <dt>Ignoradas por falta de contato</dt><dd>{pv.counts.skippedNoContact}</dd>
        <dt>Já processadas por esta regra</dt><dd>{pv.counts.alreadyProcessed}</dd>
      </dl>
      <p className="muted small">A ativação vale só para ganhos futuros: não cria processos para oportunidades já ganhas.</p>
      {pv.ready
        ? <p className="notice ok" role="status">Pronta para ativar com esta prévia.</p>
        : <p className="notice error" role="alert">Não pode ser ativada: confira se origem e destino estão ativos e se o destino tem etapa aberta ativa.</p>}
    </div>
  );
}

function AutomationSection({ config }: { config: FlowConfig }) {
  const [rules, setRules] = useState<AutomationRule[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [previews, setPreviews] = useState<Record<string, AutomationPreview>>({});
  const [runs, setRuns] = useState<Record<string, AutomationExecution[] | 'loading'>>({});
  const [retarget, setRetarget] = useState<Record<string, string>>({});
  const [sourceId, setSourceId] = useState('');
  const [targetId, setTargetId] = useState('');
  const opps = config.definitions.filter((d) => d.kind === 'opportunity');
  const procs = config.definitions.filter((d) => d.kind === 'process');

  const loadRules = useCallback(async () => {
    try {
      setRules((await api<{ items: AutomationRule[] }>('GET', '/api/flow-automations')).items);
    } catch (e) {
      setError(messageOf(e, 'Não foi possível carregar as automações.'));
    } finally {
      setLoaded(true);
    }
  }, []);
  useEffect(() => { void loadRules(); }, [loadRules, config]);

  const dropPreview = (id: string) => setPreviews((p) => {
    const next = { ...p };
    delete next[id];
    return next;
  });

  const act = async (action: () => Promise<unknown>, ok: string, onError?: (e: unknown) => void) => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await action();
      setNotice(ok);
    } catch (e) {
      setError(messageOf(e, 'Não foi possível salvar a automação.'));
      onError?.(e);
    } finally {
      setBusy(false);
      await loadRules();
    }
  };

  const runPreview = (rule: AutomationRule) => act(async () => {
    const pv = await api<AutomationPreview>('GET', `/api/flow-automations/${rule.id}/preview`);
    setPreviews((p) => ({ ...p, [rule.id]: pv }));
  }, 'Prévia atualizada. Nada foi gravado.');

  const activate = (rule: AutomationRule) => {
    const pv = previews[rule.id];
    if (!pv) return;
    void act(async () => {
      await api('POST', `/api/flow-automations/${rule.id}/activate`, { reviewToken: pv.reviewToken });
      dropPreview(rule.id);
    }, 'Regra ativada. Vale para oportunidades ganhas a partir de agora.', (e) => {
      if (e instanceof ApiError && e.code === 'review_stale') dropPreview(rule.id);
    });
  };

  const deactivate = (rule: AutomationRule) => void act(async () => {
    await api('POST', `/api/flow-automations/${rule.id}/deactivate`, {});
    dropPreview(rule.id);
  }, 'Regra desativada. Ganhos futuros não executam esta regra.');

  const saveTarget = (rule: AutomationRule) => void act(async () => {
    await api('PATCH', `/api/flow-automations/${rule.id}`, { targetDefinitionId: retarget[rule.id] });
    dropPreview(rule.id);
    setRetarget((r) => { const next = { ...r }; delete next[rule.id]; return next; });
  }, 'Destino alterado. Faça a prévia de novo antes de ativar.');

  const toggleRuns = async (id: string) => {
    if (runs[id]) {
      setRuns((r) => { const next = { ...r }; delete next[id]; return next; });
      return;
    }
    setRuns((r) => ({ ...r, [id]: 'loading' }));
    try {
      const page = await api<{ items: AutomationExecution[] }>('GET', `/api/flow-automations/${id}/executions?limit=20`);
      setRuns((r) => ({ ...r, [id]: page.items }));
    } catch (e) {
      setRuns((r) => { const next = { ...r }; delete next[id]; return next; });
      setError(messageOf(e, 'Não foi possível carregar as execuções.'));
    }
  };

  return (
    <section className="card fl-auto" aria-labelledby="fl-cfg-auto">
      <h2 id="fl-cfg-auto">Automações entre flows</h2>
      <p className="muted small">
        Oportunidade ganha inicia um processo com o mesmo contato, empresa e responsável. Regras novas nascem inativas e a ativação exige prévia atual.
        Nenhuma automação envia mensagem, usa IA ou chama serviço externo.
      </p>
      {error && <p className="notice error" role="alert">{error}</p>}
      {notice && <p className="notice ok" role="status">{notice}</p>}

      <form className="fl-form fl-form-inline" aria-label="Nova regra de automação" onSubmit={(e) => {
        e.preventDefault();
        void act(async () => {
          await api('POST', '/api/flow-automations', { sourceDefinitionId: sourceId, targetDefinitionId: targetId });
          setSourceId('');
          setTargetId('');
        }, 'Regra criada desativada. Faça a prévia antes de ativar.');
      }}>
        <label>Origem (oportunidade ganha)
          <select value={sourceId} onChange={(e) => setSourceId(e.target.value)} disabled={busy || opps.length === 0}>
            <option value="">Escolha o modelo de oportunidade</option>
            {opps.map((d) => <option key={d.id} value={d.id}>{d.name}{d.active ? '' : ' (inativo)'}</option>)}
          </select>
        </label>
        <label>Destino (processo)
          <select value={targetId} onChange={(e) => setTargetId(e.target.value)} disabled={busy || procs.length === 0}>
            <option value="">Escolha o modelo de processo</option>
            {procs.map((d) => <option key={d.id} value={d.id}>{d.name}{d.active ? '' : ' (inativo)'}</option>)}
          </select>
        </label>
        <button className="primary" disabled={busy || !sourceId || !targetId}>Criar regra desativada</button>
      </form>
      {(opps.length === 0 || procs.length === 0) && (
        <p className="muted small">Crie ao menos um modelo de oportunidade e um de processo para configurar automações.</p>
      )}
      {loaded && rules.length === 0 && <p className="muted">Nenhuma regra cadastrada.</p>}

      <ul className="fl-cfg-list">
        {rules.map((r) => {
          const pv = previews[r.id];
          const rs = runs[r.id];
          const currentTarget = retarget[r.id] ?? r.target.definitionId;
          return (
            <li key={r.id} className="fl-cfg-row fl-rule">
              <div className="fl-rule-main">
                <strong>{r.source.name} → {r.target.name}</strong>
                <span className="muted small">Ao ganhar a oportunidade, inicia processo com o mesmo contato, empresa e responsável.</span>
                <span className="row">
                  <span className={`badge ${r.active ? 'ok' : 'warn'}`}>{r.active ? 'Ativa' : 'Inativa'}</span>
                  {!r.source.active && <span className="badge warn">Origem inativa</span>}
                  {!r.target.active && <span className="badge warn">Destino inativo</span>}
                </span>
              </div>
              <div className="row fl-rule-actions">
                <button disabled={busy} onClick={() => void runPreview(r)} aria-label={`Fazer prévia da regra ${r.source.name} para ${r.target.name}`}>Prévia</button>
                {r.active
                  ? <button disabled={busy} onClick={() => deactivate(r)}>Desativar</button>
                  : <button className="primary" disabled={busy || !pv || !pv.ready} onClick={() => activate(r)}>Ativar</button>}
                {!r.active && !pv && <span className="muted small">Faça a prévia para liberar a ativação.</span>}
                <button className="ghost" disabled={busy || rs === 'loading'} aria-expanded={rs !== undefined} onClick={() => void toggleRuns(r.id)}>
                  {rs !== undefined ? 'Ocultar execuções' : 'Ver execuções'}
                </button>
              </div>
              {!r.active && (
                <div className="row fl-rule-retarget">
                  <label>Destino (com a regra inativa)
                    <select value={currentTarget} disabled={busy} onChange={(e) => setRetarget((cur) => ({ ...cur, [r.id]: e.target.value }))}>
                      {procs.map((d) => <option key={d.id} value={d.id}>{d.name}{d.active ? '' : ' (inativo)'}</option>)}
                    </select>
                  </label>
                  <button disabled={busy || currentTarget === r.target.definitionId} onClick={() => saveTarget(r)}>Salvar destino</button>
                </div>
              )}
              {pv && <RulePreview preview={pv} />}
              {rs === 'loading' && <p className="muted small" role="status">Carregando execuções…</p>}
              {Array.isArray(rs) && rs.length === 0 && <p className="muted small">Nenhuma execução registrada.</p>}
              {Array.isArray(rs) && rs.length > 0 && (
                <ul className="fl-check fl-rule-runs" aria-label="Execuções da regra">
                  {rs.map((ex) => (
                    <li key={ex.id}>
                      <span className="fl-check-label">
                        {ex.status === 'created' ? 'Processo iniciado' : `Não executada: ${AUTOMATION_REASON[ex.reasonCode ?? ''] ?? 'motivo registrado'}`}
                      </span>
                      <span className="muted small">{fmtDateTime(ex.createdAt)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function ReasonsSection({ reasons, busy, save }: {
  reasons: CloseReason[]; busy: boolean; save: (action: () => Promise<unknown>, ok: string) => Promise<void>;
}) {
  const [kind, setKind] = useState<'loss' | 'cancel'>('loss');
  const [name, setName] = useState('');
  return (
    <section className="card" aria-labelledby="fl-cfg-reasons">
      <h2 id="fl-cfg-reasons">Motivos de encerramento</h2>
      <form className="fl-form fl-form-inline" onSubmit={(e) => { e.preventDefault(); void save(() => api('POST', '/api/flow-close-reasons', { kind, name: name.trim() }), 'Motivo criado.').then(() => setName('')); }}>
        <label>Tipo
          <select value={kind} onChange={(e) => setKind(e.target.value as 'loss' | 'cancel')}>
            <option value="loss">Perda</option>
            <option value="cancel">Cancelamento</option>
          </select>
        </label>
        <label>Nome do motivo (3 a 80)
          <input minLength={3} maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <button className="primary" disabled={busy || name.trim().length < 3}>Criar motivo</button>
      </form>
      {reasons.length === 0 && <p className="muted">Nenhum motivo cadastrado. Motivos são exigidos para Perdido e Cancelado.</p>}
      <ul className="fl-cfg-list">
        {reasons.map((r) => <ReasonRow key={r.id} reason={r} busy={busy} save={save} />)}
      </ul>
    </section>
  );
}

function ReasonRow({ reason, busy, save }: {
  reason: CloseReason; busy: boolean; save: (action: () => Promise<unknown>, ok: string) => Promise<void>;
}) {
  const [name, setName] = useState(reason.name);
  useEffect(() => setName(reason.name), [reason.name]);
  return (
    <li className="fl-cfg-row">
      <label className="fl-cfg-name">Motivo ({reason.kind === 'loss' ? 'perda' : 'cancelamento'})
        <input value={name} minLength={3} maxLength={80} onChange={(e) => setName(e.target.value)} aria-label={`Nome do motivo ${reason.name}`} />
      </label>
      {!reason.active && <span className="badge warn">Inativo</span>}
      <div className="row">
        <button disabled={busy || name.trim().length < 3 || name.trim() === reason.name} onClick={() => void save(() => api('PATCH', `/api/flow-close-reasons/${reason.id}`, { name: name.trim() }), 'Motivo salvo.')}>Salvar nome</button>
        <button disabled={busy} onClick={() => void save(() => api('PATCH', `/api/flow-close-reasons/${reason.id}`, { active: !reason.active }), reason.active ? 'Motivo inativado.' : 'Motivo reativado.')}>
          {reason.active ? 'Inativar' : 'Reativar'}
        </button>
      </div>
    </li>
  );
}
