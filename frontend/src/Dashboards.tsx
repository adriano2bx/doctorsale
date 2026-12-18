import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ApiError, api, can, type Me } from './api';
import { Icon } from './shell';
import './dashboards.css';

type MetricValue = { value: number; displayFormat: string; observations: number } | { status: 'unavailable'; reason: string; observations?: number };
type Unavailable = { status: 'unavailable'; reason: string; observations?: number };
type Attendance = {
  period: { from: string; to: string };
  metrics: {
    totalInbound: number; timeMeanExpectancy: MetricValue; timeMeanResponse: Unavailable;
    timeMeanAttendance: MetricValue; enclosed: number; pending: number;
    enclosedByInactivity: Unavailable; inactive: Unavailable; emailMetrics: Unavailable;
  };
  byReason: Array<{ reasonId: string | null; reasonName: string; count: number }>;
  byQueue: Array<{ queueId: string; queueName: string; count: number }>;
  byAgent: Array<{ agentId: string; agentName: string; count: number }>;
};
type Bucket = { timestamp: string; inbound: number; attended: number; enclosed: number };
type Series = { period: { from: string; to: string }; buckets: Bucket[]; comparison: { enabled: boolean; label: string; priorPeriod: { from: string; to: string }; buckets: Bucket[] } };
// DSB-03 · série de oportunidades por bucket UTC (só contagens: geradas por created_at, ganhas por closed_at).
type OpportunityBucket = { timestamp: string; generated: number; won: number };
type OpportunitySeries = { period: { from: string; to: string }; buckets: OpportunityBucket[]; comparison: { enabled: boolean; label: string; priorPeriod: { from: string; to: string }; buckets: OpportunityBucket[] } };
type Conversion = { newLeads: number; appointmentsScheduled: Unavailable };
type UserOptions = { items: Array<{ id: string; name: string; status: string }> };
type PeriodMode = 'today' | 'week' | 'month' | 'custom';
type Tab = 'quick' | 'attendance' | 'sales';
type Load<T> = { status: 'loading' } | { status: 'error'; message: string } | { status: 'success'; data: T };
// DSB-04 "Ver todos": classificações paginadas (contrato LOCAL-DASHBOARDS.md §6.1.1).
type RankingKind = 'agents' | 'reasons' | 'queues';
// DSB-06 usa o mesmo popup; a fonte decide endpoint, colunas e rótulo de ordenação (contrato §6.4.1).
type RankingSource = { endpoint: 'attendance'; kind: RankingKind } | { endpoint: 'sales' };
type RankingItem = { agentId?: string; agentName?: string; reasonId?: string | null; reasonName?: string; queueId?: string; queueName?: string; count: number; valueCents?: number | null };
type RankingPageData = { type?: RankingKind; orderedBy?: 'valueCents' | 'count'; items: RankingItem[]; page: { limit: number; offset: number; hasMore: boolean; nextOffset: number | null } };
type RankRow = { id: string; name: string; count: number; valueCents?: number | null };
// DSB-05/06 · Vendas (oportunidades de Flows). Valores em centavos inteiros; campos monetários só existem com flow.value.view.
type SalesIndicators = {
  period: { from: string; to: string };
  indicators: {
    opportunities: { generated: number; won: number; lost: number; cancelled: number; lostOrCancelled: number };
    revenue?: { generatedCents: number; generatedWithoutValue: number; closedCents: number; closedWithoutValue: number };
    listConversion: Unavailable;
    listRevenue?: Unavailable;
  };
  attribution: { wonWithoutActor: number };
};
type SalesRankingPage = { orderedBy: 'valueCents' | 'count'; items: RankingItem[]; page: { limit: number; offset: number; hasMore: boolean; nextOffset: number | null } };
// DSB-07/08 · funil por faixas de 10% (quantidade ou valor). Campos monetários só existem em mode=value com flow.value.view.
type FunnelMode = 'count' | 'value';
type FunnelFigures = { count: number; valueCents?: number; withoutValueCount?: number };
type FunnelData = {
  period: { from: string; to: string };
  mode: FunnelMode;
  definitionId: string | null;
  funnels: Array<{ id: string; name: string; active: boolean }>;
  bands: Array<FunnelFigures & { percent: number }>;
  legend: { lost: FunnelFigures; cancelled: FunnelFigures };
  rule: { population: string; bands: string; legend: string; status: string };
};
const RANKING_PAGE_SIZE = 25;
// A visão rápida recebe no máximo 10 linhas; 10 linhas indicam que pode haver mais, e o popup confirma a lista real.
const RANKING_PREVIEW_SIZE = 10;

function dateInput(d: Date): string { return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`; }
function defaultDates(): { from: string; to: string } {
  const now = new Date();
  const today = dateInput(now);
  return { from: today, to: today };
}
function utcRange(mode: PeriodMode, dates: { from: string; to: string }): { from: string; to: string } | null {
  const now = new Date();
  let from: Date;
  let until: Date;
  if (mode === 'custom') {
    if (!dates.from || !dates.to || dates.from > dates.to) return null;
    from = new Date(`${dates.from}T00:00:00.000Z`);
    until = new Date(`${dates.to}T00:00:00.000Z`);
    until.setUTCDate(until.getUTCDate() + 1);
  } else {
    const today = new Date(`${dateInput(now)}T00:00:00.000Z`);
    until = new Date(today); until.setUTCDate(until.getUTCDate() + 1);
    from = new Date(today);
    if (mode === 'week') from.setUTCDate(from.getUTCDate() - 6);
    if (mode === 'month') from.setUTCDate(1);
  }
  return { from: from.toISOString(), to: until.toISOString() };
}
function queryPath(path: string, range: { from: string; to: string }, filters: { queueId: string; channelId: string; agentId: string }, extra?: Record<string, string>): string {
  const p = new URLSearchParams({ from: range.from, to: range.to });
  if (filters.queueId) p.set('queueIds', filters.queueId);
  if (filters.channelId) p.set('channelIds', filters.channelId);
  if (filters.agentId) p.set('agentId', filters.agentId);
  if (extra) for (const [key, value] of Object.entries(extra)) p.set(key, value);
  return `${path}?${p.toString()}`;
}
function errorMessage(error: unknown): string {
  if (error instanceof ApiError && error.status === 403) return 'Acesso negado para este indicador. Revise as permissões da sua conta.';
  if (error instanceof ApiError && error.status === 404) return 'Este recurso não está disponível para esta organização.';
  return 'Não foi possível carregar os dados. Tente novamente.';
}
/** Série de oportunidades: 400 significa intervalo grande demais para o bucket (limite do servidor); o resto usa a mensagem geral. */
function seriesErrorMessage(error: unknown): string {
  if (error instanceof ApiError && error.status === 400) return 'Intervalo grande demais para o bucket escolhido. Reduza o período ou use dia ou mês.';
  return errorMessage(error);
}
function unavailableReason(value: Unavailable): string { return value.reason; }
function fmtNumber(n: number): string { return new Intl.NumberFormat('pt-BR').format(n); }
function fmtBrlCents(cents: number): string { return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100); }
const SALES_PREVIEW_SIZE = RANKING_PREVIEW_SIZE;
const NO_FILTERS = { queueId: '', channelId: '', agentId: '' };
const SALES_FILTER_NOTE = 'Vendas usa o período selecionado e a visibilidade de Flows. Filtros de fila, canal e agente não se aplicam a oportunidades.';
function dayBucketLabel(timestamp: string, size: string): string {
  // O contrato identifica os buckets em UTC. Não converter este rótulo para o fuso local do navegador.
  const day = timestamp.slice(8, 10); const month = timestamp.slice(5, 7); const year = timestamp.slice(0, 4);
  if (size === 'hour') return `${timestamp.slice(11, 13)}h`;
  if (size === 'month') return `${month}/${year}`;
  return `${day}/${month}`;
}

export function Dashboards({ me }: { me: Me }) {
  const quickPageAllowed = can(me, 'dashboard.quick.view');
  const attendancePageAllowed = can(me, 'dashboard.attendance.view');
  const salesPageAllowed = can(me, 'dashboard.sales.view');
  const [tab, setTab] = useState<Tab>(() => quickPageAllowed ? 'quick' : attendancePageAllowed ? 'attendance' : 'sales');
  const [period, setPeriod] = useState<PeriodMode>('month');
  const [dates, setDates] = useState(defaultDates);
  const [draftDates, setDraftDates] = useState(defaultDates);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [queueId, setQueueId] = useState('');
  const [channelId, setChannelId] = useState('');
  const [agentId, setAgentId] = useState('');
  const [agentOptions, setAgentOptions] = useState<Load<UserOptions>>({ status: 'loading' });
  const [bucketSize, setBucketSize] = useState<'hour' | 'day' | 'month'>('day');
  const [revision, setRevision] = useState(0);
  // Vendas tem revisões próprias: a falha de um bloco de Vendas é reprocessada sem recarregar Atendimento ou Conversão.
  const [salesRevision, setSalesRevision] = useState(0);
  const [rankingRevision, setRankingRevision] = useState(0);
  const [opportunitySeriesRevision, setOpportunitySeriesRevision] = useState(0);
  const range = useMemo(() => utcRange(period, dates), [period, dates]);
  const filters = useMemo(() => ({ queueId, channelId, agentId }), [queueId, channelId, agentId]);
  const conversationAllowed = can(me, 'conv.view') && me.conversationView !== 'none' && (quickPageAllowed || attendancePageAllowed);
  const leadsAllowed = quickPageAllowed && can(me, 'contact.read');
  const [attendance, setAttendance] = useState<Load<Attendance>>({ status: 'loading' });
  const [series, setSeries] = useState<Load<Series>>({ status: 'loading' });
  const [conversion, setConversion] = useState<Load<Conversion>>({ status: 'loading' });
  const canReadAgentOptions = can(me, 'access.view');
  const salesAllowed = can(me, 'flow.view') && (quickPageAllowed || salesPageAllowed);
  const salesPageDataAllowed = can(me, 'flow.view') && salesPageAllowed;
  const salesValueAllowed = can(me, 'flow.value.view');
  const [sales, setSales] = useState<Load<SalesIndicators>>({ status: 'loading' });
  const [salesRanking, setSalesRanking] = useState<Load<SalesRankingPage>>({ status: 'loading' });
  const [opportunitySeries, setOpportunitySeries] = useState<Load<OpportunitySeries>>({ status: 'loading' });
  // DSB-07/08: funil. Opções de funil vêm da última resposta bem-sucedida, para o seletor não desaparecer durante o recarregamento.
  const [funnel, setFunnel] = useState<Load<FunnelData>>({ status: 'loading' });
  const [funnelMode, setFunnelMode] = useState<FunnelMode>('count');
  const [funnelDefinitionId, setFunnelDefinitionId] = useState('');
  const [funnelOptions, setFunnelOptions] = useState<FunnelData['funnels']>([]);
  const [funnelRevision, setFunnelRevision] = useState(0);
  const retryFunnel = useCallback(() => setFunnelRevision((n) => n + 1), []);
  const [rankingDialog, setRankingDialog] = useState<{ source: RankingSource; title: string } | null>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const openRanking = (source: RankingSource, title: string, trigger: HTMLElement) => {
    returnFocusRef.current = trigger;
    setRankingDialog({ source, title });
  };
  const closeRanking = () => {
    setRankingDialog(null);
    returnFocusRef.current?.focus();
  };

  useEffect(() => {
    let current = true;
    if (!canReadAgentOptions) { setAgentOptions({ status: 'error', message: 'A permissão access.view é necessária para consultar opções de agentes.' }); return () => { current = false; }; }
    setAgentOptions({ status: 'loading' });
    void api<UserOptions>('GET', '/api/access/users').then((data) => {
      if (!current) return;
      const active = data.items.filter((user) => user.status === 'ativo');
      setAgentOptions({ status: 'success', data: { items: active } });
      if (agentId && !active.some((user) => user.id === agentId)) setAgentId('');
    }).catch((error) => { if (current) setAgentOptions({ status: 'error', message: errorMessage(error) }); });
    return () => { current = false; };
  }, [canReadAgentOptions, me.user.id]);

  const reload = useCallback(() => {
    setAttendance({ status: 'loading' }); setSeries({ status: 'loading' }); setConversion({ status: 'loading' });
    setRevision((n) => n + 1);
  }, []);
  const retrySales = useCallback(() => setSalesRevision((n) => n + 1), []);
  const retryRanking = useCallback(() => setRankingRevision((n) => n + 1), []);
  const retryOpportunitySeries = useCallback(() => setOpportunitySeriesRevision((n) => n + 1), []);
  // Atualizar (↻) recarrega todos os blocos; as novas tentativas de cada bloco são independentes.
  const refreshAll = useCallback(() => { reload(); retrySales(); retryRanking(); retryOpportunitySeries(); }, [reload, retrySales, retryRanking, retryOpportunitySeries]);
  const invalidate = () => {
    if (conversationAllowed) { setAttendance({ status: 'loading' }); setSeries({ status: 'loading' }); }
    if (leadsAllowed) setConversion({ status: 'loading' });
    if (salesAllowed) setOpportunitySeries({ status: 'loading' });
  };
  useEffect(() => {
    if (!range) {
      setAttendance({ status: 'error', message: 'Informe um período válido: a data inicial deve ser anterior ou igual à final.' });
      setSeries({ status: 'error', message: 'Informe um período válido: a data inicial deve ser anterior ou igual à final.' });
      setConversion({ status: 'error', message: 'Informe um período válido: a data inicial deve ser anterior ou igual à final.' });
      return;
    }
    let current = true;
    setAttendance(conversationAllowed ? { status: 'loading' } : { status: 'error', message: 'Este perfil não tem acesso autorizado aos indicadores de atendimento.' });
    setSeries(conversationAllowed ? { status: 'loading' } : { status: 'error', message: 'Este perfil não tem acesso autorizado às séries de atendimento.' });
    setConversion(leadsAllowed ? { status: 'loading' } : { status: 'error', message: 'Este perfil não tem acesso autorizado à contagem de novos leads.' });
    if (conversationAllowed) {
      const base = queryPath('/api/dashboards/attendance', range, filters);
      const seriesBase = queryPath('/api/dashboards/attendance/series', range, filters, { bucketSize });
      void api<Attendance>('GET', base).then((data) => { if (current) setAttendance({ status: 'success', data }); }).catch((error) => { if (current) setAttendance({ status: 'error', message: errorMessage(error) }); });
      void api<Series>('GET', seriesBase).then((data) => { if (current) setSeries({ status: 'success', data }); }).catch((error) => { if (current) setSeries({ status: 'error', message: errorMessage(error) }); });
    }
    if (leadsAllowed) {
      void api<Conversion>('GET', `/api/dashboards/conversion?${new URLSearchParams({ from: range.from, to: range.to })}`).then((data) => { if (current) setConversion({ status: 'success', data }); }).catch((error) => { if (current) setConversion({ status: 'error', message: errorMessage(error) }); });
    }
    return () => { current = false; };
  }, [range?.from, range?.to, queueId, channelId, agentId, bucketSize, conversationAllowed, leadsAllowed, revision]);

  // DSB-02 (Visão rápida) e DSB-05 (aba Vendas) usam o mesmo indicador de oportunidades; ele carrega na Visão rápida e em Vendas.
  // Filtros de fila/canal/agente não se aplicam a Vendas (ver SALES_FILTER_NOTE), por isso não estão nas dependências.
  const salesActive = (tab === 'quick' && quickPageAllowed) || (tab === 'sales' && salesPageAllowed);
  useEffect(() => {
    if (!salesActive) return;
    const salesError = 'Este perfil não tem acesso autorizado aos indicadores de vendas.';
    const rangeError = 'Informe um período válido: a data inicial deve ser anterior ou igual à final.';
    if (!salesAllowed) { setSales({ status: 'error', message: salesError }); return; }
    if (!range) { setSales({ status: 'error', message: rangeError }); return; }
    let current = true;
    setSales({ status: 'loading' });
    const period = new URLSearchParams({ from: range.from, to: range.to });
    void api<SalesIndicators>('GET', `/api/dashboards/sales?${period.toString()}`)
      .then((data) => { if (current) setSales({ status: 'success', data }); })
      .catch((error) => { if (current) setSales({ status: 'error', message: errorMessage(error) }); });
    return () => { current = false; };
  }, [salesActive, range?.from, range?.to, salesAllowed, salesRevision]);

  // DSB-06: ranking de fechamentos só existe na aba Vendas.
  useEffect(() => {
    if (tab !== 'sales' || !salesPageAllowed) return;
    const salesError = 'Este perfil não tem acesso autorizado aos indicadores de vendas.';
    const rangeError = 'Informe um período válido: a data inicial deve ser anterior ou igual à final.';
    if (!salesPageDataAllowed) { setSalesRanking({ status: 'error', message: salesError }); return; }
    if (!range) { setSalesRanking({ status: 'error', message: rangeError }); return; }
    let current = true;
    setSalesRanking({ status: 'loading' });
    void api<SalesRankingPage>('GET', `/api/dashboards/sales/rankings?${new URLSearchParams({ from: range.from, to: range.to, limit: String(SALES_PREVIEW_SIZE), offset: '0' }).toString()}`)
      .then((data) => { if (current) setSalesRanking({ status: 'success', data }); })
      .catch((error) => { if (current) setSalesRanking({ status: 'error', message: errorMessage(error) }); });
    return () => { current = false; };
  }, [tab, range?.from, range?.to, salesPageDataAllowed, salesPageAllowed, rankingRevision]);

  // DSB-03: série de oportunidades só existe na Visão rápida (Evolutivas). Sem flow.view não há chamada nem contagem.
  // Depende de bucketSize (diferente dos indicadores de Vendas) e tem nova tentativa própria.
  useEffect(() => {
    if (tab !== 'quick' || !quickPageAllowed) return;
    const deniedMessage = 'Este perfil não tem acesso autorizado aos indicadores de vendas.';
    const rangeError = 'Informe um período válido: a data inicial deve ser anterior ou igual à final.';
    if (!salesAllowed) { setOpportunitySeries({ status: 'error', message: deniedMessage }); return; }
    if (!range) { setOpportunitySeries({ status: 'error', message: rangeError }); return; }
    let current = true;
    setOpportunitySeries({ status: 'loading' });
    const query = new URLSearchParams({ from: range.from, to: range.to, bucketSize }).toString();
    void api<OpportunitySeries>('GET', `/api/dashboards/sales/series?${query}`)
      .then((data) => { if (current) setOpportunitySeries({ status: 'success', data }); })
      .catch((error) => { if (current) setOpportunitySeries({ status: 'error', message: seriesErrorMessage(error) }); });
    return () => { current = false; };
  }, [tab, range?.from, range?.to, bucketSize, salesAllowed, quickPageAllowed, opportunitySeriesRevision]);

  // DSB-07/08: funil só existe na aba Vendas. Sem flow.view não há chamada; mode=value só é pedido com flow.value.view.
  const funnelMeasure: FunnelMode = salesValueAllowed && funnelMode === 'value' ? 'value' : 'count';
  useEffect(() => {
    if (tab !== 'sales' || !salesPageAllowed) return;
    const deniedMessage = 'Este perfil não tem acesso autorizado aos indicadores de vendas.';
    const rangeError = 'Informe um período válido: a data inicial deve ser anterior ou igual à final.';
    if (!salesPageDataAllowed) { setFunnel({ status: 'error', message: deniedMessage }); return; }
    if (!range) { setFunnel({ status: 'error', message: rangeError }); return; }
    let current = true;
    setFunnel({ status: 'loading' });
    const params = new URLSearchParams({ from: range.from, to: range.to, mode: funnelMeasure });
    if (funnelDefinitionId) params.set('definitionId', funnelDefinitionId);
    void api<FunnelData>('GET', `/api/dashboards/sales/funnel?${params.toString()}`)
      .then((data) => { if (current) { setFunnel({ status: 'success', data }); setFunnelOptions(data.funnels); } })
      .catch((error) => { if (current) setFunnel({ status: 'error', message: errorMessage(error) }); });
    return () => { current = false; };
  }, [tab, range?.from, range?.to, salesPageDataAllowed, salesPageAllowed, funnelMeasure, funnelDefinitionId, funnelRevision]);

  const applyPreset = (next: PeriodMode) => { invalidate(); setPeriod(next); if (next === 'custom') setDraftDates(dates); };
  const applyCustom = (event: React.FormEvent) => { event.preventDefault(); invalidate(); setDates(draftDates); setPeriod('custom'); };
  const activeFilters = Number(Boolean(queueId)) + Number(Boolean(channelId)) + Number(Boolean(agentId));
  const bucketCount = series.status === 'success' ? series.data.buckets.length : 0;

  return <div className="dashboard-page">
    <header className="dashboard-heading">
      <span className="cfg-page-icon" aria-hidden="true"><Icon name="chart" size={20} /></span>
      <div><h1>Dashboards</h1><p>Indicadores do atendimento e conversão <span className="dashboard-zone">· UTC</span></p></div>
      <div className="dashboard-heading-actions">
        <button type="button" className={period === 'today' ? 'dashboard-pill selected' : 'dashboard-pill'} onClick={() => applyPreset('today')}>Hoje</button>
        <button type="button" className={period === 'week' ? 'dashboard-pill selected' : 'dashboard-pill'} onClick={() => applyPreset('week')}>Semana</button>
        <button type="button" className={period === 'month' ? 'dashboard-pill selected' : 'dashboard-pill'} onClick={() => applyPreset('month')}>Mês</button>
        <button type="button" className={period === 'custom' ? 'dashboard-pill selected' : 'dashboard-pill'} onClick={() => applyPreset('custom')}>Filtrar período</button>
        <button type="button" className="dashboard-button" aria-expanded={filtersOpen} onClick={() => setFiltersOpen((v) => !v)}>Filtros{activeFilters ? ` · ${activeFilters}` : ''}</button>
        <button type="button" className="dashboard-refresh" onClick={refreshAll} aria-label="Atualizar indicadores" title="Atualizar"><span aria-hidden="true">↻</span></button>
      </div>
    </header>

    {period === 'custom' && <form className="dashboard-toolbar" onSubmit={applyCustom}>
      <label>De<input type="date" value={draftDates.from} onChange={(e) => setDraftDates((d) => ({ ...d, from: e.target.value }))} /></label>
      <label>Até<input type="date" value={draftDates.to} onChange={(e) => setDraftDates((d) => ({ ...d, to: e.target.value }))} /></label>
      <button className="primary" type="submit">Aplicar período</button>
      <span className="dashboard-hint">Datas interpretadas em UTC.</span>
    </form>}
    {filtersOpen && <div className="dashboard-toolbar dashboard-filterbar">
      <label>Fila de entrada<select value={queueId} onChange={(e) => { invalidate(); setQueueId(e.target.value); }}><option value="">Todas as filas visíveis</option>{me.scope.queues.map((q) => <option value={q.id} key={q.id}>{q.name}</option>)}</select></label>
      <label>Canal<select value={channelId} onChange={(e) => { invalidate(); setChannelId(e.target.value); }}><option value="">Todos os canais visíveis</option>{me.scope.channels.map((c) => <option value={c.id} key={c.id}>{c.name}</option>)}</select></label>
      <label className="dashboard-agent-filter">Agente de atendimento<select value={agentId} disabled={agentOptions.status !== 'success'} onChange={(e) => { invalidate(); setAgentId(e.target.value); }} aria-describedby="dashboard-agent-help"><option value="">Todos os agentes visíveis</option>{agentOptions.status === 'success' && agentOptions.data.items.map((user) => <option key={user.id} value={user.id}>{user.name}</option>)}</select><small id="dashboard-agent-help">{agentOptions.status === 'error' ? agentOptions.message : agentOptions.status === 'loading' ? 'Carregando opções autorizadas…' : 'A visibilidade final é aplicada pelo servidor.'}</small></label>
      {activeFilters > 0 && <button type="button" className="dashboard-button" onClick={() => { invalidate(); setQueueId(''); setChannelId(''); setAgentId(''); }}>Limpar filtros</button>}
    </div>}
    <p className="dashboard-range">Período: {range ? `${range.from.slice(0, 10)} a ${new Date(Date.parse(range.to) - 86400000).toISOString().slice(0, 10)}` : 'inválido'} · início inclusivo e fim exclusivo · horários UTC. Comparação: período anterior de mesma duração.</p>
    <nav className="dashboard-tabs" aria-label="Seções do dashboard">
      {quickPageAllowed && <button type="button" className={tab === 'quick' ? 'active' : ''} aria-current={tab === 'quick' ? 'page' : undefined} onClick={() => setTab('quick')}>Visão rápida</button>}
      {attendancePageAllowed && <button type="button" className={tab === 'attendance' ? 'active' : ''} aria-current={tab === 'attendance' ? 'page' : undefined} onClick={() => setTab('attendance')}>Atendimento</button>}
      {salesPageAllowed && <button type="button" className={tab === 'sales' ? 'active' : ''} aria-current={tab === 'sales' ? 'page' : undefined} onClick={() => setTab('sales')}>Vendas</button>}
    </nav>

    {tab === 'quick' && quickPageAllowed ? <>
      <section className="dashboard-section" aria-labelledby="dashboard-attendance-title">
        <div className="dashboard-section-title"><span aria-hidden="true">◷</span><h2 id="dashboard-attendance-title">Atendimento</h2></div>
        {attendance.status === 'loading' ? <Loading label="Carregando indicadores de atendimento" /> : attendance.status === 'error' ? <ErrorState message={attendance.message} retry={reload} /> : <div className="dashboard-metrics">
          <Metric label="Total de entradas" value={fmtNumber(attendance.data.metrics.totalInbound)} detail="Conversas abertas no período" />
          <Metric label="Tempo médio de espera" metric={attendance.data.metrics.timeMeanExpectancy} />
          <Metric label="Tempo médio de resposta" metric={attendance.data.metrics.timeMeanResponse} />
          <Metric label="Tempo médio de atendimento" metric={attendance.data.metrics.timeMeanAttendance} />
          <Metric label="Encerrados" value={fmtNumber(attendance.data.metrics.enclosed)} detail="Encerrados no período" />
          <Metric label="Pendentes" value={fmtNumber(attendance.data.metrics.pending)} detail="Snapshot do estado atual · agora" />
          <Metric label="Encerrados por inatividade" metric={attendance.data.metrics.enclosedByInactivity} />
          <Metric label="Inativos" metric={attendance.data.metrics.inactive} />
          <Metric label="E-mails" metric={attendance.data.metrics.emailMetrics} />
        </div>}
      </section>
      <section className="dashboard-section" aria-labelledby="dashboard-conversion-title">
        <div className="dashboard-section-title"><span aria-hidden="true">↗</span><h2 id="dashboard-conversion-title">Conversão</h2></div>
        {conversion.status === 'loading' ? <Loading label="Carregando indicadores de conversão" /> : conversion.status === 'error' ? <ErrorState message={conversion.message} retry={reload} /> : <div className="dashboard-metrics dashboard-conversion-metrics">
          <Metric label="Novos leads" value={fmtNumber(conversion.data.newLeads)} detail="Contatos cujo primeiro contato ocorreu no período" />
          <UnavailableMetric label="Agendamentos realizados" reason={unavailableReason(conversion.data.appointmentsScheduled)} />
          <UnavailableMetric label="Conversão de oportunidades de Listas Inteligentes" reason="LST-11 e o vínculo flow→lista não estão disponíveis." />
        </div>}
        <QuickOpportunities sales={sales} salesAllowed={salesAllowed} valueAllowed={salesValueAllowed} retry={retrySales} />
      </section>
      <section className="dashboard-section" aria-labelledby="dashboard-series-title">
        <div className="dashboard-section-title dashboard-series-heading"><span aria-hidden="true">⌁</span><h2 id="dashboard-series-title">Evolutivas</h2><label>Intervalo<select value={bucketSize} onChange={(e) => { invalidate(); setBucketSize(e.target.value as 'hour' | 'day' | 'month'); }}><option value="hour">Hora</option><option value="day">Dia</option><option value="month">Mês</option></select></label></div>
        {series.status === 'loading' ? <Loading label="Carregando séries de atendimento" /> : series.status === 'error' ? <ErrorState message={series.message} retry={reload} /> : <div className="dashboard-series-grid">
          <SeriesChart title="Atendimento" description="Entradas e atendidos por bucket" data={series.data} keyName="attended" bucketSize={bucketSize} />
          <SeriesChart title="Encerramentos" description="Encerramentos por bucket" data={series.data} keyName="enclosed" bucketSize={bucketSize} />
        </div>}
        {/* DSB-03: bloco independente, com carregamento, erro e nova tentativa próprios. Não depende da série de Atendimento. */}
        <OpportunitySeriesBlock series={opportunitySeries} salesAllowed={salesAllowed} bucketSize={bucketSize} retry={retryOpportunitySeries} />
      </section>
    </> : tab === 'attendance' && attendancePageAllowed ? <section className="dashboard-section" aria-labelledby="dashboard-ranking-title">
      <div className="dashboard-section-title"><span aria-hidden="true">▤</span><h2 id="dashboard-ranking-title">Atendimento</h2></div>
      {attendance.status === 'loading' ? <Loading label="Carregando rankings de atendimento" /> : attendance.status === 'error' ? <ErrorState message={attendance.message} retry={reload} /> : <div className="dashboard-ranking-grid">
        <Ranking title="Agentes de atendimento" rows={attendance.data.byAgent.map((x) => ({ id: x.agentId, name: x.agentName, count: x.count }))} onSeeAll={(el) => openRanking({ endpoint: 'attendance', kind: 'agents' }, 'Agentes de atendimento', el)} />
        <Ranking title="Motivos de encerramento" rows={attendance.data.byReason.map((x) => ({ id: x.reasonId ?? x.reasonName, name: x.reasonName, count: x.count }))} onSeeAll={(el) => openRanking({ endpoint: 'attendance', kind: 'reasons' }, 'Motivos de encerramento', el)} />
        <Ranking title="Atendimentos por fila" rows={attendance.data.byQueue.map((x) => ({ id: x.queueId, name: x.queueName, count: x.count }))} onSeeAll={(el) => openRanking({ endpoint: 'attendance', kind: 'queues' }, 'Atendimentos por fila', el)} />
        <UnavailableMetric label="Tags de conversão dos motivos" reason="Indisponível: o vínculo de tags de conversão não existe no modelo local (BL-05)." />
      </div>}
      <p className="dashboard-note">Cada lista mostra os 10 primeiros. “Ver todos” abre a lista completa paginada, com o mesmo período e os mesmos filtros, dentro da visibilidade autorizada pelo servidor.</p>
    </section> : <SalesTab sales={sales} ranking={salesRanking} valueAllowed={salesValueAllowed} retrySales={retrySales} retryRanking={retryRanking} onSeeAll={(el) => openRanking({ endpoint: 'sales' }, 'Ranking de fechamentos por agente', el)}
      funnel={funnel} funnelOptions={funnelOptions} funnelMode={funnelMeasure} onFunnelMode={setFunnelMode} funnelDefinitionId={funnelDefinitionId} onFunnelDefinition={setFunnelDefinitionId} retryFunnel={retryFunnel} />}
    {rankingDialog && range && <RankingDialog source={rankingDialog.source} title={rankingDialog.title} range={range} filters={filters} valueAllowed={salesValueAllowed} onClose={closeRanking} />}
  </div>;
}

function Metric({ label, value, detail, metric }: { label: string; value?: string; detail?: string; metric?: MetricValue }) {
  if (metric && 'status' in metric) return <UnavailableMetric label={label} reason={metric.reason} />;
  const shown = metric ? metric.displayFormat : value ?? '—';
  const denominator = metric && !('status' in metric) ? `Base: ${fmtNumber(metric.observations)} observações` : detail;
  return <article className="dashboard-metric"><span>{label}</span><strong>{shown}</strong>{denominator && <small>{denominator}</small>}</article>;
}
function UnavailableMetric({ label, reason }: { label: string; reason: string }) { return <article className="dashboard-metric unavailable"><span>{label}</span><strong>Indisponível</strong><small>{reason}</small></article>; }
function Loading({ label }: { label: string }) { return <div className="dashboard-state" role="status"><span className="dashboard-spinner" aria-hidden="true" />{label}…</div>; }
function ErrorState({ message, retry }: { message: string; retry: () => void }) { return <div className="dashboard-state dashboard-error" role="alert"><span>{message}</span><button type="button" onClick={retry}>Tentar novamente</button></div>; }
function SeriesChart({ title, description, data, keyName, bucketSize }: { title: string; description: string; data: Series; keyName: 'attended' | 'enclosed'; bucketSize: string }) {
  const values = data.buckets.map((x) => x[keyName]);
  const inbound = keyName === 'attended' ? data.buckets.map((x) => x.inbound) : [];
  const previous = data.comparison.enabled ? data.comparison.buckets.map((x) => x[keyName]) : [];
  const previousInbound = data.comparison.enabled && keyName === 'attended' ? data.comparison.buckets.map((x) => x.inbound) : [];
  const max = Math.max(1, ...values, ...inbound, ...previous, ...previousInbound);
  const width = 680; const height = 190; const left = 32; const right = 12; const top = 12; const bottom = 28;
  const x = (i: number, n: number) => left + (n <= 1 ? 0 : i * (width - left - right) / (n - 1));
  const y = (v: number) => top + (height - top - bottom) * (1 - v / max);
  const path = (v: number[]) => v.map((n, i) => `${i ? 'L' : 'M'}${x(i, v.length).toFixed(1)},${y(n).toFixed(1)}`).join(' ');
  const labels = data.buckets.map((b) => dayBucketLabel(b.timestamp, bucketSize));
  if (data.buckets.length === 0) return <article className="dashboard-chart"><h3>{title}</h3><p>{description}</p><div className="dashboard-empty">Sem dados para este período e filtros.</div></article>;
  const ticks = Array.from({ length: 4 }, (_, i) => Math.round(max * i / 3));
  const stride = Math.max(1, Math.ceil(labels.length / 7));
  return <article className="dashboard-chart"><h3>{title}</h3><p>{description} · UTC</p>
    {data.comparison.enabled && <p className="dashboard-comparison">Comparação: {data.comparison.label}</p>}
    <div role="img" aria-label={`${title}. ${labels.map((label, i) => `${label}: ${fmtNumber(values[i] ?? 0)}${previous.length ? `; período anterior ${fmtNumber(previous[i] ?? 0)}` : ''}`).join('; ')}`}>
      <svg viewBox={`0 0 ${width} ${height}`} className="dashboard-chart-svg" aria-hidden="true" focusable="false">
        {ticks.map((n, i) => <g key={`${n}-${i}`}><line x1={left} x2={width - right} y1={y(n)} y2={y(n)} className="dashboard-gridline" /><text x={left - 7} y={y(n) + 4} textAnchor="end" className="dashboard-axis-label">{fmtNumber(n)}</text></g>)}
        {previous.length > 0 && <path d={path(previous)} className="dashboard-line dashboard-line-prior" />}
        {previousInbound.length > 0 && <path d={path(previousInbound)} className="dashboard-line dashboard-line-prior dashboard-line-prior-secondary" />}
        {inbound.length > 0 && <path d={path(inbound)} className="dashboard-line dashboard-line-secondary" />}
        <path d={path(values)} className="dashboard-line" />
        {labels.map((label, i) => i % stride === 0 ? <text key={`${label}-${i}`} x={x(i, labels.length)} y={height - 7} textAnchor="middle" className="dashboard-axis-label">{label}</text> : null)}
      </svg>
    </div>
    <div className="dashboard-legend">{keyName === 'attended' ? <><span><i className="dashboard-legend-secondary" />Entradas</span><span><i />Atendidos</span></> : <span><i />Encerrados</span>}{previous.length > 0 && <span><i className="dashboard-legend-prior" />Período anterior</span>}</div>
    <div className="sr-only">Dados da série: {labels.map((label, i) => `${label}: ${fmtNumber(values[i] ?? 0)}`).join('; ')}.</div>
  </article>;
}
/** DSB-03 · bloco de oportunidades em Evolutivas. Sem flow.view: aviso de acesso e nenhuma contagem (nenhuma chamada foi feita). */
function OpportunitySeriesBlock({ series, salesAllowed, bucketSize, retry }: { series: Load<OpportunitySeries>; salesAllowed: boolean; bucketSize: string; retry: () => void }) {
  return <div className="dashboard-subsection dashboard-opportunity-series" aria-labelledby="dashboard-opportunity-series-title">
    <h3 id="dashboard-opportunity-series-title" className="dashboard-subtitle">Oportunidades por bucket</h3>
    <p className="dashboard-note">Usa o período selecionado e a visibilidade de Flows; filtros de fila, canal e agente não se aplicam a oportunidades. Geradas pela data de criação; fechadas são as ganhas, pela data de fechamento. Perdidas e canceladas não entram nesta série.</p>
    {!salesAllowed ? <UnavailableMetric label="Série de oportunidades" reason="Este perfil não tem acesso autorizado aos indicadores de vendas." />
      : series.status === 'loading' ? <Loading label="Carregando série de oportunidades" />
      : series.status === 'error' ? <ErrorState message={series.message} retry={retry} />
      : <div className="dashboard-series-grid">
        <OpportunityChart title="Oportunidades geradas" description="Criadas no bucket" data={series.data} keyName="generated" bucketSize={bucketSize} legend="Geradas" />
        <OpportunityChart title="Fechadas (ganhas)" description="Ganhas no bucket, pela data de fechamento" data={series.data} keyName="won" bucketSize={bucketSize} legend="Fechadas (ganhas)" />
      </div>}
  </div>;
}

function OpportunityChart({ title, description, data, keyName, bucketSize, legend }: { title: string; description: string; data: OpportunitySeries; keyName: 'generated' | 'won'; bucketSize: string; legend: string }) {
  if (data.buckets.length === 0) return <article className="dashboard-chart"><h3>{title}</h3><p>{description}</p><div className="dashboard-empty">Sem dados para este período.</div></article>;
  const values = data.buckets.map((x) => x[keyName]);
  const previous = data.comparison.enabled ? data.comparison.buckets.map((x) => x[keyName]) : [];
  const labels = data.buckets.map((b) => dayBucketLabel(b.timestamp, bucketSize));
  const max = Math.max(1, ...values, ...previous);
  const width = 680; const height = 190; const left = 32; const right = 12; const top = 12; const bottom = 28;
  // Atual e anterior usam a mesma escala de índice (a comparação pode ter um bucket a mais em meses).
  const n = Math.max(values.length, previous.length);
  const x = (i: number) => left + (n <= 1 ? 0 : i * (width - left - right) / (n - 1));
  const y = (v: number) => top + (height - top - bottom) * (1 - v / max);
  const path = (v: number[]) => v.map((count, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(count).toFixed(1)}`).join(' ');
  const ticks = Array.from({ length: 4 }, (_, i) => Math.round(max * i / 3));
  const stride = Math.max(1, Math.ceil(labels.length / 7));
  return <article className="dashboard-chart"><h3>{title}</h3><p>{description} · UTC</p>
    {data.comparison.enabled && <p className="dashboard-comparison">Comparação: {data.comparison.label}</p>}
    <div role="img" aria-label={`${title}. ${labels.map((label, i) => `${label}: ${fmtNumber(values[i] ?? 0)}${previous.length ? `; período anterior ${fmtNumber(previous[i] ?? 0)}` : ''}`).join('; ')}`}>
      <svg viewBox={`0 0 ${width} ${height}`} className="dashboard-chart-svg" aria-hidden="true" focusable="false">
        {ticks.map((t, i) => <g key={`${t}-${i}`}><line x1={left} x2={width - right} y1={y(t)} y2={y(t)} className="dashboard-gridline" /><text x={left - 7} y={y(t) + 4} textAnchor="end" className="dashboard-axis-label">{fmtNumber(t)}</text></g>)}
        {previous.length > 0 && <path d={path(previous)} className="dashboard-line dashboard-line-prior" />}
        <path d={path(values)} className="dashboard-line" />
        {labels.map((label, i) => i % stride === 0 ? <text key={`${label}-${i}`} x={x(i)} y={height - 7} textAnchor="middle" className="dashboard-axis-label">{label}</text> : null)}
      </svg>
    </div>
    <div className="dashboard-legend"><span><i />{legend}</span>{previous.length > 0 && <span><i className="dashboard-legend-prior" />Período anterior</span>}</div>
    <div className="sr-only">Dados da série: {labels.map((label, i) => `${label}: ${fmtNumber(values[i] ?? 0)}`).join('; ')}.</div>
  </article>;
}

function Ranking({ title, rows, onSeeAll }: { title: string; rows: Array<{ id: string | null; name: string; count: number }>; onSeeAll: (trigger: HTMLElement) => void }) {
  return <article className="dashboard-ranking"><h3>{title}</h3>{rows.length === 0 ? <div className="dashboard-empty">Sem dados para este período e filtros.</div> : <ol>{rows.slice(0, RANKING_PREVIEW_SIZE).map((row, index) => <li key={`${row.id}-${index}`}><span className="dashboard-rank">{index + 1}</span><span className="dashboard-rank-name">{row.name}</span><span className="dashboard-rank-count">{fmtNumber(row.count)}</span></li>)}</ol>}
    {rows.length >= RANKING_PREVIEW_SIZE && <button type="button" className="dashboard-see-all" aria-label={`Ver todos: ${title}`} onClick={(event) => onSeeAll(event.currentTarget)}>Ver todos</button>}
  </article>;
}

/** DSB-02 · Visão rápida, bloco de oportunidades. Contagens sempre que `flow.view`; receita só se o servidor devolveu `revenue` (`flow.value.view`). Sem permissão, nenhum campo monetário ou placeholder dele é renderizado. */
function QuickOpportunities({ sales, salesAllowed, valueAllowed, retry }: { sales: Load<SalesIndicators>; salesAllowed: boolean; valueAllowed: boolean; retry: () => void }) {
  return <div className="dashboard-subsection" aria-labelledby="dashboard-quick-opportunities-title">
    <h3 id="dashboard-quick-opportunities-title" className="dashboard-subtitle">Oportunidades</h3>
    {!salesAllowed ? <UnavailableMetric label="Oportunidades geradas, fechadas, perdidas e canceladas" reason="Este perfil não tem acesso autorizado aos indicadores de vendas." />
      : sales.status === 'loading' ? <Loading label="Carregando indicadores de oportunidades" />
      : sales.status === 'error' ? <ErrorState message={sales.message} retry={retry} />
      : <>
        <div className="dashboard-metrics dashboard-opportunity-metrics">
          <Metric label="Oportunidades geradas" value={fmtNumber(sales.data.indicators.opportunities.generated)} detail="Criadas no período" />
          <Metric label="Oportunidades fechadas" value={fmtNumber(sales.data.indicators.opportunities.won)} detail="Ganhas com fechamento no período" />
          <Metric label="Oportunidades perdidas" value={fmtNumber(sales.data.indicators.opportunities.lost)} detail="Perdidas com fechamento no período" />
          <Metric label="Oportunidades canceladas" value={fmtNumber(sales.data.indicators.opportunities.cancelled)} detail="Canceladas com fechamento no período" />
        </div>
        {/* Receita só existe quando o servidor a devolveu (flow.value.view). Sem ela, este grupo não é renderizado. */}
        {valueAllowed && sales.data.indicators.revenue && <div className="dashboard-metrics dashboard-revenue-metrics">
          <Metric label="Receita de oportunidades geradas" value={fmtBrlCents(sales.data.indicators.revenue.generatedCents)} detail={sales.data.indicators.revenue.generatedWithoutValue ? `${fmtNumber(sales.data.indicators.revenue.generatedWithoutValue)} sem valor informado, não somadas` : 'Soma dos valores criados no período'} />
          <Metric label="Receita de oportunidades fechadas" value={fmtBrlCents(sales.data.indicators.revenue.closedCents)} detail={sales.data.indicators.revenue.closedWithoutValue ? `${fmtNumber(sales.data.indicators.revenue.closedWithoutValue)} sem valor informado, não somadas` : 'Soma dos valores ganhos no período'} />
          <UnavailableMetric label="Receita gerada por Lista Inteligente" reason="LST-11 e o vínculo flow→lista não estão disponíveis." />
        </div>}
        <p className="dashboard-note">{SALES_FILTER_NOTE}</p>
      </>}
  </div>;
}

/** DSB-05/06 · aba Vendas: indicadores de oportunidades e ranking de fechamentos por agente (Top 10 + Ver todos). Cada bloco tem a sua nova tentativa. */
function SalesTab({ sales, ranking, valueAllowed, retrySales, retryRanking, onSeeAll, funnel, funnelOptions, funnelMode, onFunnelMode, funnelDefinitionId, onFunnelDefinition, retryFunnel }: {
  sales: Load<SalesIndicators>; ranking: Load<SalesRankingPage>; valueAllowed: boolean; retrySales: () => void; retryRanking: () => void; onSeeAll: (trigger: HTMLElement) => void;
  funnel: Load<FunnelData>; funnelOptions: FunnelData['funnels']; funnelMode: FunnelMode; onFunnelMode: (m: FunnelMode) => void; funnelDefinitionId: string; onFunnelDefinition: (id: string) => void; retryFunnel: () => void;
}) {
  return <section className="dashboard-section" aria-labelledby="dashboard-sales-title">
    <div className="dashboard-section-title"><span aria-hidden="true">$</span><h2 id="dashboard-sales-title">Vendas</h2></div>
    <p className="dashboard-note dashboard-sales-note">{SALES_FILTER_NOTE}</p>
    {sales.status === 'loading' ? <Loading label="Carregando indicadores de vendas" /> : sales.status === 'error' ? <ErrorState message={sales.message} retry={retrySales} /> : <SalesMetrics data={sales.data} valueAllowed={valueAllowed} />}
    <SalesFunnelCard funnel={funnel} options={funnelOptions} mode={funnelMode} onMode={onFunnelMode} definitionId={funnelDefinitionId} onDefinition={onFunnelDefinition} valueAllowed={valueAllowed} retry={retryFunnel} />
    {ranking.status === 'loading' ? <Loading label="Carregando ranking de fechamentos" /> : ranking.status === 'error' ? <ErrorState message={ranking.message} retry={retryRanking} /> : <SalesRankingCard data={ranking.data} valueAllowed={valueAllowed} onSeeAll={onSeeAll} />}
  </section>;
}

/** DSB-07/08 · funil por faixas de 10%. Quantidade por padrão; valor só com flow.value.view. Perdidas e canceladas ficam na legenda. */
function SalesFunnelCard({ funnel, options, mode, onMode, definitionId, onDefinition, valueAllowed, retry }: {
  funnel: Load<FunnelData>; options: FunnelData['funnels']; mode: FunnelMode; onMode: (m: FunnelMode) => void;
  definitionId: string; onDefinition: (id: string) => void; valueAllowed: boolean; retry: () => void;
}) {
  const measureLabel = mode === 'value' ? 'valor (R$)' : 'quantidade';
  const ok = funnel.status === 'success' ? funnel.data : null;
  return <article className="dashboard-chart dashboard-funnel" aria-labelledby="dashboard-funnel-title" style={{ width: '100%' }}>
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'flex-end', justifyContent: 'space-between' }}>
      <div style={{ minWidth: 0, flex: '1 1 260px' }}>
        <h3 id="dashboard-funnel-title">Funil de oportunidades por {measureLabel}</h3>
        <p className="dashboard-hint">Faixas de 10% pela evolução da etapa atual: entram as oportunidades em andamento ou ganhas com evolução igual ou acima da faixa. Ganhas a 100% aparecem em todas as faixas. Perdidas e canceladas ficam fora do funil, na legenda.</p>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'flex-end' }}>
        <label style={{ minWidth: 180 }}>Funil
          <select value={definitionId} onChange={(e) => onDefinition(e.target.value)} aria-label="Filtrar funil">
            <option value="">Todos os funis</option>
            {options.map((f) => <option key={f.id} value={f.id}>{f.name}{f.active ? '' : ' (inativo)'}</option>)}
          </select>
        </label>
        {valueAllowed && <div role="group" aria-label="Medida do funil" style={{ display: 'flex', gap: 6 }}>
          <button type="button" aria-pressed={mode === 'count'} className={mode === 'count' ? 'dashboard-pill selected' : 'dashboard-pill'} onClick={() => onMode('count')}>Quantidade</button>
          <button type="button" aria-pressed={mode === 'value'} className={mode === 'value' ? 'dashboard-pill selected' : 'dashboard-pill'} onClick={() => onMode('value')}>Valor (R$)</button>
        </div>}
      </div>
    </div>
    {funnel.status === 'loading' ? <Loading label="Carregando funil de oportunidades" />
      : funnel.status === 'error' ? <ErrorState message={funnel.message} retry={retry} />
      : <FunnelBars data={funnel.data} />}
    {ok && <p className="dashboard-hint" style={{ marginTop: 8 }}>{ok.rule.status}: faixas e legenda são implementação local; a regra segue pendente de aprovação de produto.</p>}
  </article>;
}

function FunnelBars({ data }: { data: FunnelData }) {
  const byValue = data.mode === 'value';
  const amount = (f: FunnelFigures) => (byValue ? (f.valueCents ?? 0) : f.count);
  const max = Math.max(0, ...data.bands.map(amount));
  const figure = (f: FunnelFigures) => {
    const units = `${fmtNumber(f.count)} ${f.count === 1 ? 'oportunidade' : 'oportunidades'}`;
    if (!byValue) return units;
    const without = f.withoutValueCount ? ` · ${fmtNumber(f.withoutValueCount)} sem valor, não somadas` : '';
    return `${fmtBrlCents(f.valueCents ?? 0)} · ${units}${without}`;
  };
  const legendLine = (label: string, f: FunnelFigures) => `${label}: ${figure(f)}`;
  return <>
    {max === 0 && <div className="dashboard-empty">Nenhuma oportunidade aberta ou ganha com evolução de etapa no período.</div>}
    <ol aria-label={`Faixas do funil por ${byValue ? 'valor' : 'quantidade'}`} style={{ listStyle: 'none', margin: '10px 0 0', padding: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
      {data.bands.map((band) => {
        const pct = max > 0 ? Math.round((amount(band) / max) * 100) : 0;
        return <li key={band.percent} aria-label={`Faixa ${band.percent}%: ${figure(band)}`} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
          <span style={{ width: 48, flex: 'none', fontWeight: 600, color: 'var(--text-2)' }}>≥ {band.percent}%</span>
          <span aria-hidden="true" style={{ flex: '1 1 140px', minWidth: 0, height: 14, borderRadius: 7, background: 'var(--surface-3)', overflow: 'hidden' }}>
            <span style={{ display: 'block', height: '100%', width: `${pct}%`, background: 'var(--primary)' }} />
          </span>
          <span style={{ flex: '0 1 auto', fontVariantNumeric: 'tabular-nums', color: 'var(--text)' }}>{figure(band)}</span>
        </li>;
      })}
    </ol>
    <div role="note" aria-label="Legenda do funil" style={{ marginTop: 10, display: 'flex', flexWrap: 'wrap', gap: 14 }}>
      <span className="dashboard-hint">{legendLine('Perdidas (fora do funil)', data.legend.lost)}</span>
      <span className="dashboard-hint">{legendLine('Canceladas (fora do funil)', data.legend.cancelled)}</span>
    </div>
  </>;
}

function SalesMetrics({ data, valueAllowed }: { data: SalesIndicators; valueAllowed: boolean }) {
  const o = data.indicators.opportunities;
  const r = data.indicators.revenue;
  const hidden = 'Campo financeiro omitido: a permissão flow.value.view é necessária para ver valores.';
  return <div className="dashboard-metrics dashboard-sales-metrics">
    <Metric label="Oportunidades geradas" value={fmtNumber(o.generated)} detail="Criadas no período" />
    <Metric label="Oportunidades fechadas" value={fmtNumber(o.won)} detail="Ganhas com fechamento no período" />
    <Metric label="Oportunidades perdidas" value={fmtNumber(o.lostOrCancelled)} detail={`${fmtNumber(o.lost)} perdidas · ${fmtNumber(o.cancelled)} canceladas`} />
    {r ? <Metric label="Receita de oportunidades fechadas" value={fmtBrlCents(r.closedCents)} detail={r.closedWithoutValue ? `${fmtNumber(r.closedWithoutValue)} sem valor informado, não somadas` : 'Soma dos valores ganhos no período'} />
      : <UnavailableMetric label="Receita de oportunidades fechadas" reason={hidden} />}
    {r ? <Metric label="Receita de oportunidades geradas" value={fmtBrlCents(r.generatedCents)} detail={r.generatedWithoutValue ? `${fmtNumber(r.generatedWithoutValue)} sem valor informado, não somadas` : 'Soma dos valores criados no período'} />
      : <UnavailableMetric label="Receita de oportunidades geradas" reason={hidden} />}
    <UnavailableMetric label="Conversão de oportunidades de Listas Inteligentes" reason={unavailableReason(data.indicators.listConversion)} />
    {data.indicators.listRevenue ? <UnavailableMetric label="Receita gerada por Lista Inteligente" reason={unavailableReason(data.indicators.listRevenue)} />
      : valueAllowed ? null : <UnavailableMetric label="Receita gerada por Lista Inteligente" reason={hidden} />}
  </div>;
}

function SalesRankingCard({ data, valueAllowed, onSeeAll }: { data: SalesRankingPage; valueAllowed: boolean; onSeeAll: (trigger: HTMLElement) => void }) {
  const rows = rankRows({ endpoint: 'sales' }, data.items);
  return <article className="dashboard-ranking dashboard-sales-ranking" aria-labelledby="dashboard-sales-ranking-title">
    <h3 id="dashboard-sales-ranking-title">Ranking de fechamentos por agente</h3>
    <p className="dashboard-hint">{valueAllowed ? 'Valor total fechado · ordenado por valor, depois quantidade e nome' : 'Ordenado por quantidade de fechamentos, depois nome · valores ocultos sem flow.value.view'}</p>
    <p className="dashboard-hint">Agente que fechou como ganho, pelo histórico do flow. Não é o responsável atual.</p>
    {rows.length === 0 ? <div className="dashboard-empty">Nenhum fechamento ganho com agente registrado no período.</div> : <ol>
      {rows.slice(0, SALES_PREVIEW_SIZE).map((row, index) => <li key={`${row.id}-${index}`}><span className="dashboard-rank">{index + 1}</span><span className="dashboard-rank-name">{row.name}</span>
        <span className="dashboard-rank-figures"><span className="dashboard-rank-count">{fmtNumber(row.count)} {row.count === 1 ? 'fechamento' : 'fechamentos'}</span>{valueAllowed && <span className="dashboard-rank-value">{row.valueCents == null ? 'Sem valor informado' : fmtBrlCents(row.valueCents)}</span>}</span>
      </li>)}
    </ol>}
    {rows.length >= SALES_PREVIEW_SIZE && <button type="button" className="dashboard-see-all" aria-label="Ver todos: Ranking de fechamentos por agente" onClick={(event) => onSeeAll(event.currentTarget)}>Ver todos</button>}
  </article>;
}

function rankRows(source: RankingSource, items: RankingItem[]): RankRow[] {
  return items.map((item) => {
    if (source.endpoint === 'sales') return { id: item.agentId ?? '', name: item.agentName ?? '', count: item.count, valueCents: item.valueCents };
    if (source.kind === 'agents') return { id: item.agentId ?? '', name: item.agentName ?? '', count: item.count };
    if (source.kind === 'reasons') return { id: item.reasonId ?? item.reasonName ?? '', name: item.reasonName ?? '', count: item.count };
    return { id: item.queueId ?? '', name: item.queueName ?? '', count: item.count };
  });
}

/** Popup "Ver todos": lista paginada por offset. Atendimento usa o período e filtros da tela; Vendas usa só o período. Foco retorna ao acionador pelo pai. */
function RankingDialog({ source, title, range, filters, valueAllowed, onClose }: { source: RankingSource; title: string; range: { from: string; to: string }; filters: { queueId: string; channelId: string; agentId: string }; valueAllowed: boolean; onClose: () => void }) {
  const [offset, setOffset] = useState(0);
  const [revision, setRevision] = useState(0);
  const [load, setLoad] = useState<Load<RankingPageData>>({ status: 'loading' });
  const panelRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const focusHeadingAfterLoad = useRef(false);
  const scopeKey = `${range.from}|${range.to}|${filters.queueId}|${filters.channelId}|${filters.agentId}`;
  const sourceKey = source.endpoint === 'sales' ? 'sales' : source.kind;
  const isSales = source.endpoint === 'sales';

  useEffect(() => { panelRef.current?.focus(); }, []);

  useEffect(() => {
    let current = true;
    setLoad({ status: 'loading' });
    const url = source.endpoint === 'sales'
      ? queryPath('/api/dashboards/sales/rankings', range, NO_FILTERS, { limit: String(RANKING_PAGE_SIZE), offset: String(offset) })
      : queryPath('/api/dashboards/attendance/rankings', range, filters, { type: source.kind, limit: String(RANKING_PAGE_SIZE), offset: String(offset) });
    void api<RankingPageData>('GET', url).then((data) => { if (current) setLoad({ status: 'success', data }); }).catch((error) => { if (current) setLoad({ status: 'error', message: errorMessage(error) }); });
    return () => { current = false; };
  }, [sourceKey, offset, scopeKey, revision]);

  useEffect(() => {
    if (load.status === 'success' && focusHeadingAfterLoad.current) {
      focusHeadingAfterLoad.current = false;
      headingRef.current?.focus();
    }
  }, [load.status]);

  const goTo = (next: number) => { focusHeadingAfterLoad.current = true; setOffset(next); };
  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') { event.stopPropagation(); onClose(); return; }
    if (event.key !== 'Tab') return;
    const focusable = Array.from(panelRef.current?.querySelectorAll<HTMLElement>('button:not([disabled])') ?? []);
    if (focusable.length === 0) { event.preventDefault(); return; }
    const first = focusable[0]; const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  };

  const data = load.status === 'success' ? load.data : null;
  const rows = data ? rankRows(source, data.items) : [];

  return <div className="dashboard-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="dashboard-modal" role="dialog" aria-modal="true" aria-labelledby="dashboard-ranking-dialog-title" ref={panelRef} tabIndex={-1} onKeyDown={onKeyDown}>
      <header className="dashboard-modal-header">
        <div>
          <h2 id="dashboard-ranking-dialog-title" ref={headingRef} tabIndex={-1}>{title}: lista completa</h2>
          <p className="dashboard-hint">{isSales
            ? (valueAllowed ? 'Mesmo período · ordenação por valor total fechado, depois quantidade e nome · horários UTC' : 'Mesmo período · ordenação por quantidade de fechamentos, depois nome · valores ocultos sem permissão flow.value.view')
            : 'Mesmo período e filtros da tela · ordenação por contagem, depois nome · horários UTC'}</p>
        </div>
        <button type="button" className="dashboard-button" onClick={onClose}>Fechar</button>
      </header>
      {load.status === 'loading' ? <Loading label="Carregando lista completa" /> : load.status === 'error' ? <ErrorState message={load.message} retry={() => setRevision((n) => n + 1)} /> : rows.length === 0 ? <div className="dashboard-empty">Sem dados para este período e filtros.</div> : <ol className="dashboard-ranking-list" start={offset + 1}>
        {rows.map((row, index) => <li key={`${row.id}-${offset + index}`}><span className="dashboard-rank">{offset + index + 1}</span><span className="dashboard-rank-name">{row.name}</span>
          {isSales ? <span className="dashboard-rank-figures"><span className="dashboard-rank-count">{fmtNumber(row.count)} {row.count === 1 ? 'fechamento' : 'fechamentos'}</span>{valueAllowed && <span className="dashboard-rank-value">{row.valueCents == null ? 'Sem valor informado' : fmtBrlCents(row.valueCents)}</span>}</span>
            : <span className="dashboard-rank-count">{fmtNumber(row.count)}</span>}
        </li>)}
      </ol>}
      <nav className="dashboard-pagination" aria-label="Paginação da lista completa">
        <button type="button" onClick={() => goTo(Math.max(0, offset - RANKING_PAGE_SIZE))} disabled={offset === 0 || load.status !== 'success'}>Anterior</button>
        <span aria-live="polite">{rows.length ? `Itens ${offset + 1} a ${offset + rows.length}` : ''}</span>
        <button type="button" onClick={() => { if (data?.page.nextOffset != null) goTo(data.page.nextOffset); }} disabled={!data?.page.hasMore}>Próxima</button>
      </nav>
    </div>
  </div>;
}
