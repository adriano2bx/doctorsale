/** DSB-01/02/03/04: Dashboard Business backend routes (Atendimento e Conversão blocks). DSB-05/06: Vendas (oportunidades de Flows). */
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type pg from 'pg';
import { HttpError, withTenant } from './db.js';
import { contactVisibilitySql, loadUserAccess, lockUserAccessForWrite } from './access-scope.js';
import { PERMISSION_CATALOG, type Permission } from './permissions.js';
import type { Principal } from './app.js';
import { visibility } from './app.js';

interface Deps {
  pool: pg.Pool;
  requireAuth: (req: FastifyRequest) => Promise<Principal>;
  need: (p: Principal, perm: Permission) => void;
  visibility: typeof visibility;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function hasPermission(p: Principal, permission: Permission): boolean {
  return PERMISSION_CATALOG[permission].grantable !== false && p.permissions.has(permission);
}

const RANKING_TYPES = ['agents', 'reasons', 'queues'] as const;
type RankingType = (typeof RANKING_TYPES)[number];

function parseIntParam(value: unknown, fallback: number, min: number, max: number, message: string): number {
  if (value === undefined) return fallback;
  if (typeof value !== 'string' || !/^\d{1,6}$/.test(value)) throw new HttpError(400, 'validation_error', message);
  const n = Number(value);
  if (n < min || n > max) throw new HttpError(400, 'validation_error', message);
  return n;
}

/** Monta a página: lê limit+1 linhas; devolve no máximo limit e calcula hasMore sem total. */
function rankingPage<R, T>(
  from: Date,
  to: Date,
  type: RankingType,
  rows: R[],
  limit: number,
  offset: number,
  shape: (row: R) => T,
) {
  const hasMore = rows.length > limit;
  return {
    period: { from: from.toISOString(), to: to.toISOString() },
    type,
    items: rows.slice(0, limit).map(shape),
    page: { limit, offset, hasMore, nextOffset: hasMore ? offset + limit : null },
  };
}

function parseIsoDate(value: string): Date {
  if (typeof value !== 'string') throw new HttpError(400, 'validation_error', 'Período inválido');
  // Strict ISO 8601 UTC format: YYYY-MM-DDTHH:MM:SSZ (and optional .mmm milliseconds)
  const isoRegex = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/;
  if (!isoRegex.test(value)) {
    throw new HttpError(400, 'validation_error', 'Período deve ser ISO 8601 UTC (formato: YYYY-MM-DDTHH:MM:SSZ)');
  }
  const d = new Date(value);
  if (isNaN(d.getTime()) || value !== d.toISOString().replace(/\.000Z$/, 'Z') && value !== d.toISOString()) {
    throw new HttpError(400, 'validation_error', 'Período inválido');
  }
  return d;
}

function formatDuration(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  if (h > 0) return `${h}h ${m}m ${s}s`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

// ---------- DSB-05/06: Vendas (oportunidades = flows.kind='opportunity') ----------

const LST_UNAVAILABLE_REASON =
  'Indisponível: o vínculo flow → Lista Inteligente (LST-11) não existe no modelo nem no runtime local. Esta parte do DSB-05 permanece em aberto; não é zero.';

/** Escopo de Flows para o painel: mesma regra de flows.ts (widestScope). Global exige flow.view_global; Do grupo exige flow.view_group. */
type FlowScope = 'mine' | 'group' | 'global';
function flowScope(p: Principal): FlowScope {
  if (hasPermission(p, 'flow.view_global')) return 'global';
  if (hasPermission(p, 'flow.view_group')) return 'group';
  return 'mine';
}

/**
 * Filtro de visibilidade de flows. Espelha visibleSql() de flows.ts, que não é exportada e não pode ser alterada nesta fatia:
 * mine = responsável ou atribuído diretamente ao ator; group = mine + grupos Equipe ativos compartilhados; global = tenant.
 * Qualquer mudança em flows.ts deve ser replicada aqui e coberta por dashboards-sales.test.ts.
 */
function flowVisibilitySql(scope: FlowScope, a: string, actorId: string, add: (v: unknown) => string): string {
  if (scope === 'global') return 'TRUE';
  const u = `${add(actorId)}::uuid`;
  const mine = `(${a}.responsible_user_id = ${u} OR EXISTS (
      SELECT 1 FROM public.flow_assignments fa
      WHERE fa.organization_id = ${a}.organization_id AND fa.flow_id = ${a}.id AND fa.user_id = ${u}))`;
  if (scope === 'mine') return mine;
  const group = `(EXISTS (
      SELECT 1 FROM public.flow_assignments fa
      JOIN public.group_members gm ON gm.group_id = fa.group_id AND gm.organization_id = fa.organization_id AND gm.user_id = ${u}
      JOIN public.access_groups g ON g.id = fa.group_id AND g.organization_id = fa.organization_id AND g.active AND g.is_equipe
      WHERE fa.organization_id = ${a}.organization_id AND fa.flow_id = ${a}.id)
    OR EXISTS (
      SELECT 1 FROM public.group_members m1
      JOIN public.group_members m2 ON m2.group_id = m1.group_id AND m2.organization_id = m1.organization_id AND m2.user_id = ${u}
      JOIN public.access_groups g ON g.id = m1.group_id AND g.organization_id = m1.organization_id AND g.active AND g.is_equipe
      WHERE m1.organization_id = ${a}.organization_id AND m1.user_id = ${a}.responsible_user_id))`;
  return `(${mine} OR ${group})`;
}

/** Base comum das consultas de Vendas: tenant, tipo oportunidade, visibilidade do ator e período [from, to). */
function salesBase(p: Principal, from: Date, to: Date) {
  const values: unknown[] = [];
  const add = (v: unknown): string => {
    values.push(v);
    return `$${values.length}`;
  };
  const orgRef = add(p.orgId);
  const fromRef = add(from);
  const toRef = add(to);
  const vis = flowVisibilitySql(flowScope(p), 'f', p.userId, add);
  const where = `f.organization_id = ${orgRef} AND f.kind = 'opportunity' AND ${vis}`;
  // Datas em timestamptz; intervalo semiaberto, como nos demais blocos de Dashboards.
  const inPeriod = (column: 'created_at' | 'closed_at') => `f.${column} >= ${fromRef}::timestamptz AND f.${column} < ${toRef}::timestamptz`;
  return { values, add, orgRef, fromRef, toRef, where, inPeriod };
}

/** Valor em centavos como inteiro JS. Sem perda: acima de Number.MAX_SAFE_INTEGER a resposta falha em vez de arredondar. */
function centsFromSql(text: string | null): number {
  if (text === null) return 0;
  const n = Number(text);
  if (!Number.isSafeInteger(n)) throw new Error('Soma monetária fora da faixa segura de centavos');
  return n;
}

// ---------- DSB-03: série de oportunidades por bucket UTC (só contagens) ----------
// Geradas = flows.kind='opportunity' com created_at no bucket. Fechadas = status='won' com closed_at no bucket.
// Perdidas e canceladas não entram. Sem valor monetário. Sem filtros de Atendimento (fila, canal, agente).
type BucketSize = 'hour' | 'day' | 'month';
const OPPORTUNITY_SERIES_MAX_BUCKETS = 2000;
const OPPORTUNITY_SERIES_FORBIDDEN_FILTERS = ['queueIds', 'channelIds', 'agentId'] as const;

/** Início do bucket UTC que contém o instante. */
function bucketStartUtc(d: Date, size: BucketSize): Date {
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth();
  const day = d.getUTCDate();
  if (size === 'hour') return new Date(Date.UTC(y, m, day, d.getUTCHours()));
  if (size === 'day') return new Date(Date.UTC(y, m, day));
  return new Date(Date.UTC(y, m, 1));
}

/** Quantidade de buckets gerados para [from, to), com fim exclusivo: mesma regra da consulta (último bucket contém to - 1 ms). */
function bucketCount(from: Date, to: Date, size: BucketSize): number {
  const start = bucketStartUtc(from, size);
  const end = bucketStartUtc(new Date(to.getTime() - 1), size);
  if (size === 'month') return (end.getUTCFullYear() - start.getUTCFullYear()) * 12 + end.getUTCMonth() - start.getUTCMonth() + 1;
  const unit = size === 'hour' ? 3600000 : 86400000;
  return Math.round((end.getTime() - start.getTime()) / unit) + 1;
}

/** Série de contagens de oportunidades. Usa a mesma base de Vendas (tenant, kind, visibilidade Flows) e nunca lê valor monetário. */
async function opportunitySeriesRows(c: pg.PoolClient, p: Principal, from: Date, to: Date, size: BucketSize) {
  // Parâmetros: salesBase empilha org, from e to; todos precisam ser referenciados (o PostgreSQL recusa bind com parâmetros sobrando).
  const b = salesBase(p, from, to);
  const { fromRef, toRef } = b;
  const created = b.inPeriod('created_at');
  const won = `f.status = 'won' AND ${b.inPeriod('closed_at')}`;
  // Buckets são calculados como horário de parede UTC (timestamp sem fuso). Não usar timestamptz aqui:
  // o passo de mês com timestamptz segue o fuso da sessão do banco e desloca os buckets.
  const result = await c.query<{ timestamp: string; generated: number; won: number }>(
    `WITH buckets AS (
       SELECT GENERATE_SERIES(
         DATE_TRUNC('${size}', ${fromRef}::timestamptz AT TIME ZONE 'UTC'),
         DATE_TRUNC('${size}', (${toRef}::timestamptz - INTERVAL '1 microsecond') AT TIME ZONE 'UTC'),
         INTERVAL '1 ${size}') AS bucket
     ),
     generated AS (
       SELECT DATE_TRUNC('${size}', f.created_at AT TIME ZONE 'UTC') AS bucket, COUNT(*)::integer AS n
       FROM public.flows f WHERE ${b.where} AND ${created}
       GROUP BY 1
     ),
     closed_won AS (
       SELECT DATE_TRUNC('${size}', f.closed_at AT TIME ZONE 'UTC') AS bucket, COUNT(*)::integer AS n
       FROM public.flows f WHERE ${b.where} AND ${won}
       GROUP BY 1
     )
     SELECT to_char(bk.bucket, 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS timestamp,
       COALESCE(g.n, 0) AS generated,
       COALESCE(w.n, 0) AS won
     FROM buckets bk
     LEFT JOIN generated g ON g.bucket = bk.bucket
     LEFT JOIN closed_won w ON w.bucket = bk.bucket
     ORDER BY bk.bucket ASC`,
    b.values,
  );
  return result.rows.map((r) => ({ timestamp: r.timestamp, generated: r.generated, won: r.won }));
}

/**
 * CTE `buckets` da série de Atendimento: colunas `bucket` (início UTC) e `bucket_end` (início do bucket seguinte, fim exclusivo).
 * A geração e o passo do intervalo acontecem em horário de parede UTC (timestamp sem fuso), onde `+ INTERVAL '1 month'`
 * não depende do TimeZone da sessão. Só depois cada instante é convertido para timestamptz com fuso UTC explícito.
 * Usar GENERATE_SERIES sobre timestamptz deslocaria os meses quando a sessão do PostgreSQL não é UTC.
 */
function attendanceBucketsCte(size: BucketSize, fromIdx: number, toIdx: number): string {
  return `buckets AS (
          SELECT w.wall AT TIME ZONE 'UTC' AS bucket,
            (w.wall + INTERVAL '1 ${size}') AT TIME ZONE 'UTC' AS bucket_end
          FROM GENERATE_SERIES(
            DATE_TRUNC('${size}', $${fromIdx}::timestamptz AT TIME ZONE 'UTC'),
            DATE_TRUNC('${size}', ($${toIdx}::timestamptz - INTERVAL '1 microsecond') AT TIME ZONE 'UTC'),
            INTERVAL '1 ${size}') AS w(wall)
        )`;
}

// ---------- DSB-07/08: funil por faixas de 10% (quantidade e valor) ----------
// Regra local de implementação (DECISIONS-DELEGATED-2026-12-08, "Rankings e funil"); a fórmula segue Proposta no produto.
// População: oportunidades (flows.kind='opportunity') criadas no período, na visão de Flows do ator, com status atual.
// Faixa X%: oportunidades em andamento ou ganhas (status IN open, won) cuja evolução da etapa atual (flow_stages.percent) é >= X.
// 10% = todas as abertas e ganhas; 100% = as de evolução 100%. Ganhas a 100% contam em todas as faixas 10–100.
// Perdidas e canceladas ficam fora das faixas e aparecem na legenda. Valor nulo é contado à parte, nunca como zero.
export const FUNNEL_BANDS = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100] as const;

export interface FunnelStageRow {
  status: 'open' | 'won' | 'lost' | 'cancelled';
  percent: number;
  count: number;
  valueCents?: number;
  withoutValueCount?: number;
}

interface FunnelTotals { count: number; valueCents: number; withoutValueCount: number }

/** Agrega linhas (status × percentual da etapa) nas faixas de 10% e na legenda. Função pura, testada sem banco. */
export function funnelBands(rows: FunnelStageRow[], withValue: boolean) {
  const empty = (): FunnelTotals => ({ count: 0, valueCents: 0, withoutValueCount: 0 });
  const add = (t: FunnelTotals, r: FunnelStageRow) => {
    t.count += r.count;
    if (withValue) {
      t.valueCents += r.valueCents ?? 0;
      t.withoutValueCount += r.withoutValueCount ?? 0;
    }
  };
  const shape = (t: FunnelTotals) => (withValue ? { count: t.count, valueCents: t.valueCents, withoutValueCount: t.withoutValueCount } : { count: t.count });
  const bands = FUNNEL_BANDS.map((percent) => {
    const t = empty();
    for (const r of rows) {
      const inBand = (r.status === 'open' || r.status === 'won') && r.percent >= percent;
      if (inBand) add(t, r);
    }
    return { percent, ...shape(t) };
  });
  const lost = empty();
  const cancelled = empty();
  for (const r of rows) {
    if (r.status === 'lost') add(lost, r);
    if (r.status === 'cancelled') add(cancelled, r);
  }
  return { bands, legend: { lost: shape(lost), cancelled: shape(cancelled) } };
}

export function registerDashboardRoutes(app: FastifyInstance, { pool, requireAuth, need, visibility: vis }: Deps): void {
  const needDashboardPage = (p: Principal, ...pages: Permission[]) => {
    need(p, 'dashboard.view');
    if (!pages.some((page) => hasPermission(p, page))) {
      throw new HttpError(403, 'forbidden', 'Acesso negado');
    }
  };
  const withDashboardAccess = <T>(
    principal: Principal,
    pages: Permission[],
    required: Permission[],
    fn: (c: pg.PoolClient, current: Principal) => Promise<T>,
  ) => withTenant(pool, principal.orgId, async (c) => {
    await lockUserAccessForWrite(c, principal.orgId);
    const access = await loadUserAccess(c, principal.userId);
    if (!access?.userActive) throw new HttpError(401, 'unauthenticated', 'Sessão inválida');
    if (!access.profileActive) throw new HttpError(403, 'forbidden', 'Permissão insuficiente');
    const current: Principal = {
      ...principal,
      profile: { ...principal.profile, isMaster: access.isMaster },
      permissions: access.permissions,
      conversationView: access.conversationView,
      contactView: access.contactView,
      channelIds: access.channels.map((x) => x.id),
      queueIds: access.queues.map((x) => x.id),
      scope: { channels: access.channels, queues: access.queues },
    };
    needDashboardPage(current, ...pages);
    for (const permission of required) need(current, permission);
    return fn(c, current);
  });
  // DSB-01: Atendimento quick view (TME, TMA, Entradas, Encerrados, Pendentes)
  app.get('/api/dashboards/attendance', async (req) => {
    const p = await requireAuth(req);
    needDashboardPage(p, 'dashboard.quick.view', 'dashboard.attendance.view');
    need(p, 'conv.view');

    if (p.orgType === 'saude') throw new HttpError(404, 'not_found', 'Recurso não encontrado');
    if (p.conversationView === 'none') throw new HttpError(403, 'forbidden', 'Acesso negado');

    const params = req.query as Record<string, unknown>;
    const from = parseIsoDate((params.from ?? '') as string);
    const to = parseIsoDate((params.to ?? '') as string);
    if (from >= to) throw new HttpError(400, 'validation_error', 'from deve ser menor que to');

    const queueIds = (params.queueIds as string | undefined)?.split(',').filter(Boolean) ?? [];
    const channelIds = (params.channelIds as string | undefined)?.split(',').filter(Boolean) ?? [];
    const agentId = (params.agentId as string | undefined) ?? null;

    for (const id of [...queueIds, ...channelIds]) {
      if (!UUID.test(id)) throw new HttpError(400, 'validation_error', 'UUID inválido');
    }
    if (agentId && !UUID.test(agentId)) throw new HttpError(400, 'validation_error', 'UUID inválido');

    return withDashboardAccess(p, ['dashboard.quick.view', 'dashboard.attendance.view'], ['conv.view'], async (c, p) => {
      if (p.conversationView === 'none') throw new HttpError(403, 'forbidden', 'Acesso negado');
      const v = vis(p, 'c', 2);
      const baseWhere = `c.organization_id=$1 AND ${v.sql}`;
      const baseParams = [p.orgId, ...v.params];

      let idx = baseParams.length + 1;
      const fromIdx = idx++;
      const toIdx = idx++;
      const queueFilter = queueIds.length > 0 ? `AND c.queue_id = ANY($${idx++}::uuid[])` : '';
      const channelFilter = channelIds.length > 0 ? `AND c.channel_id = ANY($${idx++}::uuid[])` : '';
      const agentFilter = agentId ? `AND c.assigned_user_id = $${idx++}::uuid` : '';
      let pendingIdx = baseParams.length + 1;
      const pendingQueueFilter = queueIds.length ? `AND c.queue_id = ANY($${pendingIdx++}::uuid[])` : '';
      const pendingChannelFilter = channelIds.length ? `AND c.channel_id = ANY($${pendingIdx++}::uuid[])` : '';
      const pendingAgentFilter = agentId ? `AND c.assigned_user_id = $${pendingIdx++}::uuid` : '';
      const pendingParams = [...baseParams];
      if (queueIds.length) pendingParams.push(queueIds);
      if (channelIds.length) pendingParams.push(channelIds);
      if (agentId) pendingParams.push(agentId);

      const queryParams = [...baseParams, from, to];
      if (queueIds.length) queryParams.push(queueIds);
      if (channelIds.length) queryParams.push(channelIds);
      if (agentId) queryParams.push(agentId);

      // TME: media de accepted_at - opened_at
      const tmeRow = (
        await c.query<{ avg_seconds: number | null; observations: number }>(
          `SELECT
            EXTRACT(EPOCH FROM AVG(c.accepted_at - c.opened_at))::integer AS avg_seconds,
            COUNT(*)::integer AS observations
           FROM public.conversations c
           WHERE ${baseWhere} AND c.accepted_at IS NOT NULL AND c.accepted_at >= $${fromIdx}::timestamptz AND c.accepted_at < $${toIdx}::timestamptz
           ${queueFilter} ${channelFilter} ${agentFilter}`,
          queryParams,
        )
      ).rows[0];

      // TMA: media de closed_at - accepted_at
      const tmaRow = (
        await c.query<{ avg_seconds: number | null; observations: number }>(
          `SELECT
            EXTRACT(EPOCH FROM AVG(c.closed_at - c.accepted_at))::integer AS avg_seconds,
            COUNT(*)::integer AS observations
           FROM public.conversations c
           WHERE ${baseWhere} AND c.status = 'encerrada' AND c.closed_at >= $${fromIdx}::timestamptz AND c.closed_at < $${toIdx}::timestamptz
           ${queueFilter} ${channelFilter} ${agentFilter}`,
          queryParams,
        )
      ).rows[0];

      // Entradas: COUNT DISTINCT opened_at no período
      const entriesRow = (
        await c.query<{ count: number }>(
          `SELECT COUNT(DISTINCT c.id)::integer AS count
           FROM public.conversations c
           WHERE ${baseWhere} AND c.opened_at >= $${fromIdx}::timestamptz AND c.opened_at < $${toIdx}::timestamptz
           ${queueFilter} ${channelFilter} ${agentFilter}`,
          queryParams,
        )
      ).rows[0];

      // Encerrados: COUNT WHERE status='encerrada' AND closed_at no período
      const enclosedRow = (
        await c.query<{ count: number }>(
          `SELECT COUNT(DISTINCT c.id)::integer AS count
           FROM public.conversations c
           WHERE ${baseWhere} AND c.status = 'encerrada' AND c.closed_at >= $${fromIdx}::timestamptz AND c.closed_at < $${toIdx}::timestamptz
           ${queueFilter} ${channelFilter} ${agentFilter}`,
          queryParams,
        )
      ).rows[0];

      // Pendentes: snapshot COUNT WHERE status='fila' NOW
      const pendingRow = (
        await c.query<{ count: number }>(
          `SELECT COUNT(DISTINCT c.id)::integer AS count
           FROM public.conversations c
           WHERE ${baseWhere} AND c.status = 'fila'
           ${pendingQueueFilter} ${pendingChannelFilter} ${pendingAgentFilter}`,
          pendingParams,
        )
      ).rows[0];

      // Motivos de encerramento: top 10 by count
      const reasonsResult = await c.query<{ reason_id: string | null; reason_name: string; count: number }>(
        `SELECT
          c.close_reason_id::text AS reason_id,
          COALESCE(r.name, '(sem motivo)') AS reason_name,
          COUNT(DISTINCT c.id)::integer AS count
         FROM public.conversations c
         LEFT JOIN public.close_reasons r ON r.id = c.close_reason_id AND r.organization_id = c.organization_id
         WHERE ${baseWhere} AND c.status = 'encerrada' AND c.closed_at >= $${fromIdx}::timestamptz AND c.closed_at < $${toIdx}::timestamptz
         ${queueFilter} ${channelFilter} ${agentFilter}
         GROUP BY c.close_reason_id, r.name
         ORDER BY count DESC, reason_name ASC
         LIMIT 10`,
        queryParams,
      );
      const reasonsRows = reasonsResult.rows;

      // Filas: top 10 by count. População: somente filas de entrada (kind='entrada'), a mesma da paginação em /rankings?type=queues.
      const queuesResult = await c.query<{ queue_id: string; queue_name: string; count: number }>(
        `SELECT
          q.id::text AS queue_id,
          q.name AS queue_name,
          COUNT(DISTINCT c.id)::integer AS count
         FROM public.conversations c
         JOIN public.queues q ON q.id = c.queue_id AND q.organization_id = c.organization_id AND q.kind = 'entrada'
         WHERE ${baseWhere} AND c.status = 'encerrada' AND c.closed_at >= $${fromIdx}::timestamptz AND c.closed_at < $${toIdx}::timestamptz
         ${queueFilter} ${channelFilter} ${agentFilter}
         GROUP BY q.id, q.name
         ORDER BY count DESC, q.name ASC
         LIMIT 10`,
        queryParams,
      );
      const queuesRows = queuesResult.rows;

      // DSB-04: Agentes: top 10 by count
      const agentsResult = await c.query<{ agent_id: string; agent_name: string; count: number }>(
        `SELECT
          u.id::text AS agent_id,
          u.full_name AS agent_name,
          COUNT(DISTINCT c.id)::integer AS count
         FROM public.conversations c
         JOIN public.users u ON u.id = c.assigned_user_id AND u.organization_id = c.organization_id
         WHERE ${baseWhere} AND c.status = 'encerrada' AND c.closed_at >= $${fromIdx}::timestamptz AND c.closed_at < $${toIdx}::timestamptz
         ${queueFilter} ${channelFilter} ${agentFilter}
         GROUP BY u.id, u.full_name
         ORDER BY count DESC, u.full_name ASC
         LIMIT 10`,
        queryParams,
      );
      const agentsRows = agentsResult.rows;

      return {
        period: { from: from.toISOString(), to: to.toISOString() },
        metrics: {
          totalInbound: entriesRow?.count ?? 0,
          timeMeanExpectancy:
            tmeRow && tmeRow.observations > 0 && tmeRow.avg_seconds !== null
              ? {
                  value: Math.round(tmeRow.avg_seconds),
                  unit: 'seconds',
                  displayFormat: formatDuration(Math.round(tmeRow.avg_seconds)),
                  observations: tmeRow.observations,
                }
              : { status: 'unavailable', reason: 'Nenhuma conversa aceita no período', observations: 0 },
          timeMeanResponse: {
            status: 'unavailable',
            reason: 'Tempo médio de resposta requer proveniência de simulação marcada no schema',
            observations: 0,
          },
          timeMeanAttendance:
            tmaRow && tmaRow.observations > 0 && tmaRow.avg_seconds !== null
              ? {
                  value: Math.round(tmaRow.avg_seconds),
                  unit: 'seconds',
                  displayFormat: formatDuration(Math.round(tmaRow.avg_seconds)),
                  observations: tmaRow.observations,
                }
              : { status: 'unavailable', reason: 'Nenhuma conversa encerrada no período', observations: 0 },
          enclosed: enclosedRow?.count ?? 0,
          pending: pendingRow?.count ?? 0,
          enclosedByInactivity: {
            status: 'unavailable',
            reason: 'Automação de inatividade de conversa não está modelada',
          },
          inactive: { status: 'unavailable', reason: "Estado 'Inativos' não está modelado no schema" },
          emailMetrics: { status: 'unavailable', reason: 'Módulo de E-mail ainda não disponível' },
        },
        byReason: reasonsRows.map((r) => ({
          reasonId: r.reason_id,
          reasonName: r.reason_name,
          count: r.count,
        })),
        byQueue: queuesRows.map((q) => ({
          queueId: q.queue_id,
          queueName: q.queue_name,
          count: q.count,
        })),
        byAgent: agentsRows.map((a) => ({
          agentId: a.agent_id,
          agentName: a.agent_name,
          count: a.count,
        })),
        limitations: {
          untrackedMetrics: ['Encerrados por inatividade', 'Inativos', 'E-mails'],
          unavailableReasons: "Veja 'metrics' acima para explicações específicas",
        },
      };
    });
  });

  // DSB-04: "Ver todos" — classificações paginadas (agents | reasons | queues), mesma autorização e filtros de /attendance.
  app.get('/api/dashboards/attendance/rankings', async (req) => {
    const p = await requireAuth(req);
    needDashboardPage(p, 'dashboard.quick.view', 'dashboard.attendance.view');
    need(p, 'conv.view');

    if (p.orgType === 'saude') throw new HttpError(404, 'not_found', 'Recurso não encontrado');
    if (p.conversationView === 'none') throw new HttpError(403, 'forbidden', 'Acesso negado');

    const params = req.query as Record<string, unknown>;
    const typeRaw = params.type;
    if (typeof typeRaw !== 'string' || !(RANKING_TYPES as readonly string[]).includes(typeRaw)) {
      throw new HttpError(400, 'validation_error', 'type deve ser agents, reasons ou queues');
    }
    const type = typeRaw as RankingType;
    const limit = parseIntParam(params.limit, 25, 1, 100, 'limit deve ser inteiro entre 1 e 100');
    const offset = parseIntParam(params.offset, 0, 0, 10000, 'offset deve ser inteiro entre 0 e 10000');

    const from = parseIsoDate((params.from ?? '') as string);
    const to = parseIsoDate((params.to ?? '') as string);
    if (from >= to) throw new HttpError(400, 'validation_error', 'from deve ser menor que to');

    const queueIds = (params.queueIds as string | undefined)?.split(',').filter(Boolean) ?? [];
    const channelIds = (params.channelIds as string | undefined)?.split(',').filter(Boolean) ?? [];
    const agentId = (params.agentId as string | undefined) ?? null;

    for (const id of [...queueIds, ...channelIds]) {
      if (!UUID.test(id)) throw new HttpError(400, 'validation_error', 'UUID inválido');
    }
    if (agentId && !UUID.test(agentId)) throw new HttpError(400, 'validation_error', 'UUID inválido');

    return withDashboardAccess(p, ['dashboard.quick.view', 'dashboard.attendance.view'], ['conv.view'], async (c, p) => {
      if (p.conversationView === 'none') throw new HttpError(403, 'forbidden', 'Acesso negado');
      const v = vis(p, 'c', 2);
      const baseWhere = `c.organization_id=$1 AND ${v.sql}`;
      const baseParams = [p.orgId, ...v.params];

      let idx = baseParams.length + 1;
      const fromIdx = idx++;
      const toIdx = idx++;
      const queueFilter = queueIds.length > 0 ? `AND c.queue_id = ANY($${idx++}::uuid[])` : '';
      const channelFilter = channelIds.length > 0 ? `AND c.channel_id = ANY($${idx++}::uuid[])` : '';
      const agentFilter = agentId ? `AND c.assigned_user_id = $${idx++}::uuid` : '';

      const queryParams = [...baseParams, from, to];
      if (queueIds.length) queryParams.push(queueIds);
      if (channelIds.length) queryParams.push(channelIds);
      if (agentId) queryParams.push(agentId);
      const limitIdx = idx++;
      const offsetIdx = idx++;
      queryParams.push(limit + 1, offset);

      const closedInPeriod = `${baseWhere} AND c.status = 'encerrada' AND c.closed_at >= $${fromIdx}::timestamptz AND c.closed_at < $${toIdx}::timestamptz ${queueFilter} ${channelFilter} ${agentFilter}`;
      const page = `LIMIT $${limitIdx} OFFSET $${offsetIdx}`;

      // Cada consulta lê limit+1 linhas para calcular hasMore sem total separado. Ordem: contagem DESC, nome ASC, ID ASC.
      if (type === 'agents') {
        const rows = (
          await c.query<{ id: string; name: string; count: number }>(
            `SELECT u.id::text AS id, u.full_name AS name, COUNT(DISTINCT c.id)::integer AS count
             FROM public.conversations c
             JOIN public.users u ON u.id = c.assigned_user_id AND u.organization_id = c.organization_id
             WHERE ${closedInPeriod}
             GROUP BY u.id, u.full_name
             ORDER BY count DESC, name ASC, id ASC
             ${page}`,
            queryParams,
          )
        ).rows;
        return rankingPage(from, to, type, rows, limit, offset, (r) => ({ agentId: r.id, agentName: r.name, count: r.count }));
      }

      if (type === 'reasons') {
        const rows = (
          await c.query<{ id: string | null; name: string; count: number; is_null: boolean }>(
            `SELECT
              c.close_reason_id::text AS id,
              COALESCE(r.name, '(sem motivo)') AS name,
              COUNT(DISTINCT c.id)::integer AS count,
              (c.close_reason_id IS NULL) AS is_null
             FROM public.conversations c
             LEFT JOIN public.close_reasons r ON r.id = c.close_reason_id AND r.organization_id = c.organization_id
             WHERE ${closedInPeriod}
             GROUP BY c.close_reason_id, r.name
             ORDER BY count DESC, is_null ASC, name ASC, id ASC NULLS LAST
             ${page}`,
            queryParams,
          )
        ).rows;
        return rankingPage(from, to, type, rows, limit, offset, (r) => ({ reasonId: r.id, reasonName: r.name, count: r.count }));
      }

      const rows = (
        await c.query<{ id: string; name: string; count: number }>(
          `SELECT q.id::text AS id, q.name AS name, COUNT(DISTINCT c.id)::integer AS count
           FROM public.conversations c
           JOIN public.queues q ON q.id = c.queue_id AND q.organization_id = c.organization_id AND q.kind = 'entrada'
           WHERE ${closedInPeriod}
           GROUP BY q.id, q.name
           ORDER BY count DESC, name ASC, id ASC
           ${page}`,
          queryParams,
        )
      ).rows;
      return rankingPage(from, to, type, rows, limit, offset, (r) => ({ queueId: r.id, queueName: r.name, count: r.count }));
    });
  });

  // DSB-03: Evolutivas (séries por hora/dia/mês)
  app.get('/api/dashboards/attendance/series', async (req) => {
    const p = await requireAuth(req);
    needDashboardPage(p, 'dashboard.quick.view', 'dashboard.attendance.view');
    need(p, 'conv.view');

    if (p.orgType === 'saude') throw new HttpError(404, 'not_found', 'Recurso não encontrado');
    if (p.conversationView === 'none') throw new HttpError(403, 'forbidden', 'Acesso negado');

    const params = req.query as Record<string, unknown>;
    const from = parseIsoDate((params.from ?? '') as string);
    const to = parseIsoDate((params.to ?? '') as string);
    if (from >= to) throw new HttpError(400, 'validation_error', 'from deve ser menor que to');

    const bucketSizeRaw = (params.bucketSize ?? 'hour') as string;
    if (!['hour', 'day', 'month'].includes(bucketSizeRaw)) {
      throw new HttpError(400, 'validation_error', 'bucketSize deve ser hour, day ou month');
    }
    const bucketSize = bucketSizeRaw as 'hour' | 'day' | 'month';

    const queueIds = (params.queueIds as string | undefined)?.split(',').filter(Boolean) ?? [];
    const channelIds = (params.channelIds as string | undefined)?.split(',').filter(Boolean) ?? [];
    const agentId = (params.agentId as string | undefined) ?? null;

    for (const id of [...queueIds, ...channelIds]) {
      if (!UUID.test(id)) throw new HttpError(400, 'validation_error', 'UUID inválido');
    }
    if (agentId && !UUID.test(agentId)) throw new HttpError(400, 'validation_error', 'UUID inválido');

    return withDashboardAccess(p, ['dashboard.quick.view', 'dashboard.attendance.view'], ['conv.view'], async (c, p) => {
      if (p.conversationView === 'none') throw new HttpError(403, 'forbidden', 'Acesso negado');
      const v = vis(p, 'c', 2);
      const baseWhere = `c.organization_id=$1 AND ${v.sql}`;
      const baseParams = [p.orgId, ...v.params];

      let idx = baseParams.length + 1;
      const fromIdx = idx++;
      const toIdx = idx++;
      const queueFilter = queueIds.length > 0 ? `AND c.queue_id = ANY($${idx++}::uuid[])` : '';
      const channelFilter = channelIds.length > 0 ? `AND c.channel_id = ANY($${idx++}::uuid[])` : '';
      const agentFilter = agentId ? `AND c.assigned_user_id = $${idx++}::uuid` : '';

      const queryParams = [...baseParams, from, to];
      if (queueIds.length) queryParams.push(queueIds);
      if (channelIds.length) queryParams.push(channelIds);
      if (agentId) queryParams.push(agentId);

      // Main period buckets (ver attendanceBucketsCte: geração em horário de parede UTC, independente do TimeZone da sessão)
      const bucketsResult = await c.query<{
        timestamp: string;
        inbound: number;
        attended: number;
        enclosed: number;
      }>(
        `WITH ${attendanceBucketsCte(bucketSize, fromIdx, toIdx)}
        SELECT
          to_char(bucket AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS timestamp,
          COALESCE((SELECT COUNT(DISTINCT c.id)::integer
            FROM public.conversations c
            WHERE ${baseWhere} AND c.opened_at >= bucket AND c.opened_at < bucket_end AND c.opened_at >= $${fromIdx} AND c.opened_at < $${toIdx}
            ${queueFilter} ${channelFilter} ${agentFilter}), 0) AS inbound,
          COALESCE((SELECT COUNT(DISTINCT c.id)::integer
            FROM public.conversations c
            WHERE ${baseWhere} AND c.accepted_at >= bucket AND c.accepted_at < bucket_end AND c.accepted_at >= $${fromIdx} AND c.accepted_at < $${toIdx}
            ${queueFilter} ${channelFilter} ${agentFilter}), 0) AS attended,
          COALESCE((SELECT COUNT(DISTINCT c.id)::integer
            FROM public.conversations c
            WHERE ${baseWhere} AND c.status = 'encerrada' AND c.closed_at >= bucket AND c.closed_at < bucket_end AND c.closed_at >= $${fromIdx} AND c.closed_at < $${toIdx}
            ${queueFilter} ${channelFilter} ${agentFilter}), 0) AS enclosed
        FROM buckets
        ORDER BY bucket ASC`,
        queryParams,
      );
      const bucketsRows: Array<{ timestamp: string; inbound: number; attended: number; enclosed: number }> = bucketsResult.rows;

      // Comparison period: immediately prior interval of same duration
      const durationMs = to.getTime() - from.getTime();
      const priorFrom = new Date(from.getTime() - durationMs);
      const priorTo = from;

      const comparisonParams = [...baseParams, priorFrom, priorTo];
      if (queueIds.length) comparisonParams.push(queueIds);
      if (channelIds.length) comparisonParams.push(channelIds);
      if (agentId) comparisonParams.push(agentId);

      const comparisonResult = await c.query<{
        timestamp: string;
        inbound: number;
        attended: number;
        enclosed: number;
      }>(
        `WITH ${attendanceBucketsCte(bucketSize, fromIdx, toIdx)}
        SELECT
          to_char(bucket AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS timestamp,
          COALESCE((SELECT COUNT(DISTINCT c.id)::integer
            FROM public.conversations c
            WHERE ${baseWhere} AND c.opened_at >= bucket AND c.opened_at < bucket_end AND c.opened_at >= $${fromIdx} AND c.opened_at < $${toIdx}
            ${queueFilter} ${channelFilter} ${agentFilter}), 0) AS inbound,
          COALESCE((SELECT COUNT(DISTINCT c.id)::integer
            FROM public.conversations c
            WHERE ${baseWhere} AND c.accepted_at >= bucket AND c.accepted_at < bucket_end AND c.accepted_at >= $${fromIdx} AND c.accepted_at < $${toIdx}
            ${queueFilter} ${channelFilter} ${agentFilter}), 0) AS attended,
          COALESCE((SELECT COUNT(DISTINCT c.id)::integer
            FROM public.conversations c
            WHERE ${baseWhere} AND c.status = 'encerrada' AND c.closed_at >= bucket AND c.closed_at < bucket_end AND c.closed_at >= $${fromIdx} AND c.closed_at < $${toIdx}
            ${queueFilter} ${channelFilter} ${agentFilter}), 0) AS enclosed
        FROM buckets
        ORDER BY bucket ASC`,
        comparisonParams,
      );
      const comparisonRows: Array<{ timestamp: string; inbound: number; attended: number; enclosed: number }> = comparisonResult.rows;

      return {
        period: { from: from.toISOString(), to: to.toISOString() },
        buckets: bucketsRows.map((r) => ({
          timestamp: r.timestamp,
          inbound: r.inbound,
          attended: r.attended,
          enclosed: r.enclosed,
        })),
        comparison: {
          enabled: true,
          label: 'Período anterior de mesma duração',
          priorPeriod: { from: priorFrom.toISOString(), to: priorTo.toISOString() },
          buckets: comparisonRows.map((r) => ({
            timestamp: r.timestamp,
            inbound: r.inbound,
            attended: r.attended,
            enclosed: r.enclosed,
          })),
        },
      };
    });
  });

  // DSB-02: Conversão quick view (Novos leads)
  app.get('/api/dashboards/conversion', async (req) => {
    const p = await requireAuth(req);
    needDashboardPage(p, 'dashboard.quick.view');
    need(p, 'contact.read');

    if (p.orgType === 'saude') throw new HttpError(404, 'not_found', 'Recurso não encontrado');

    const params = req.query as Record<string, unknown>;
    const from = parseIsoDate((params.from ?? '') as string);
    const to = parseIsoDate((params.to ?? '') as string);
    if (from >= to) throw new HttpError(400, 'validation_error', 'from deve ser menor que to');

    return withDashboardAccess(p, ['dashboard.quick.view'], ['contact.read'], async (c, p) => {
      const newLeadsRow = (
        await c.query<{ count: number }>(
          `SELECT COUNT(DISTINCT con.id)::integer AS count
           FROM public.contacts con
           WHERE con.organization_id = $1 AND con.first_contact_at >= $2 AND con.first_contact_at < $3
             AND ${contactVisibilitySql('con',p.contactView,4,5)}`,
          [p.orgId, from, to,p.orgId,p.userId],
        )
      ).rows[0];

      return {
        period: { from: from.toISOString(), to: to.toISOString() },
        newLeads: newLeadsRow?.count ?? 0,
        appointmentsScheduled: { status: 'unavailable', reason: 'Módulo Agenda de Serviços ainda não disponível', observations: 0 },
      };
    });
  });

  // DSB-05: Vendas · indicadores de oportunidades. Só período (sem filtros de fila, canal ou agente: Flows não tem esses vínculos).
  // Geradas = created_at no período. Fechadas/perdidas/canceladas = closed_at no período e status terminal correspondente.
  // Campos monetários só existem com flow.value.view (chaves omitidas, não zero).
  app.get('/api/dashboards/sales', async (req) => {
    const p = await requireAuth(req);
    needDashboardPage(p, 'dashboard.quick.view', 'dashboard.sales.view');
    need(p, 'flow.view');

    if (p.orgType === 'saude') throw new HttpError(404, 'not_found', 'Recurso não encontrado');

    const params = req.query as Record<string, unknown>;
    const from = parseIsoDate((params.from ?? '') as string);
    const to = parseIsoDate((params.to ?? '') as string);
    if (from >= to) throw new HttpError(400, 'validation_error', 'from deve ser menor que to');

    return withDashboardAccess(p, ['dashboard.quick.view', 'dashboard.sales.view'], ['flow.view'], async (c, p) => {
      const canValue = hasPermission(p, 'flow.value.view');
      const b = salesBase(p, from, to);
      const created = b.inPeriod('created_at');
      const closed = b.inPeriod('closed_at');
      const won = `f.status = 'won' AND ${closed}`;
      const moneyCols = canValue
        ? `, COALESCE(SUM(f.value_cents) FILTER (WHERE ${created}), 0)::text AS generated_cents,
           COUNT(*) FILTER (WHERE ${created} AND f.value_cents IS NULL)::integer AS generated_without_value,
           COALESCE(SUM(f.value_cents) FILTER (WHERE ${won}), 0)::text AS won_cents,
           COUNT(*) FILTER (WHERE ${won} AND f.value_cents IS NULL)::integer AS won_without_value`
        : '';
      const row = (
        await c.query<{
          generated: number; won: number; lost: number; cancelled: number; won_without_actor: number;
          generated_cents?: string; generated_without_value?: number; won_cents?: string; won_without_value?: number;
        }>(
          `SELECT
            COUNT(*) FILTER (WHERE ${created})::integer AS generated,
            COUNT(*) FILTER (WHERE ${won})::integer AS won,
            COUNT(*) FILTER (WHERE f.status = 'lost' AND ${closed})::integer AS lost,
            COUNT(*) FILTER (WHERE f.status = 'cancelled' AND ${closed})::integer AS cancelled,
            COUNT(*) FILTER (WHERE ${won} AND NOT EXISTS (
              SELECT 1 FROM public.flow_timeline_events e
              WHERE e.organization_id = f.organization_id AND e.flow_id = f.id AND e.event_type = 'closed' AND e.status = 'won'
            ))::integer AS won_without_actor
            ${moneyCols}
           FROM public.flows f
           WHERE ${b.where}`,
          b.values,
        )
      ).rows[0];

      const revenue = canValue
        ? {
            generatedCents: centsFromSql(row?.generated_cents ?? null),
            generatedWithoutValue: row?.generated_without_value ?? 0,
            closedCents: centsFromSql(row?.won_cents ?? null),
            closedWithoutValue: row?.won_without_value ?? 0,
          }
        : undefined;

      return {
        period: { from: from.toISOString(), to: to.toISOString() },
        indicators: {
          opportunities: {
            generated: row?.generated ?? 0,
            won: row?.won ?? 0,
            lost: row?.lost ?? 0,
            cancelled: row?.cancelled ?? 0,
            // Rótulo "Oportunidades perdidas" do mockup: perdidas + canceladas. Os dois valores são expostos separadamente.
            lostOrCancelled: (row?.lost ?? 0) + (row?.cancelled ?? 0),
          },
          ...(revenue ? { revenue } : {}),
          listConversion: { status: 'unavailable', reason: LST_UNAVAILABLE_REASON },
          ...(canValue ? { listRevenue: { status: 'unavailable', reason: LST_UNAVAILABLE_REASON } } : {}),
        },
        attribution: {
          // Fechamentos ganhos sem evento histórico de fechamento com ator: entram nos indicadores, nunca no ranking.
          wonWithoutActor: row?.won_without_actor ?? 0,
        },
      };
    });
  });

  // DSB-03: série de oportunidades geradas e fechadas (ganhas) por bucket UTC. Só contagens, sem valor monetário.
  // Filtros de Atendimento (queueIds, channelIds, agentId) são recusados: não alteram a população de Flows.
  // Comparação: intervalo imediatamente anterior de mesma duração, mesma regra de agregação.
  app.get('/api/dashboards/sales/series', async (req) => {
    const p = await requireAuth(req);
    needDashboardPage(p, 'dashboard.quick.view');
    need(p, 'flow.view');

    if (p.orgType === 'saude') throw new HttpError(404, 'not_found', 'Recurso não encontrado');

    const params = req.query as Record<string, unknown>;
    for (const key of OPPORTUNITY_SERIES_FORBIDDEN_FILTERS) {
      if (params[key] !== undefined) throw new HttpError(400, 'validation_error', 'Filtros de fila, canal e agente não se aplicam a oportunidades');
    }
    const from = parseIsoDate((params.from ?? '') as string);
    const to = parseIsoDate((params.to ?? '') as string);
    if (from >= to) throw new HttpError(400, 'validation_error', 'from deve ser menor que to');

    const sizeRaw = (params.bucketSize ?? 'hour') as string;
    if (!['hour', 'day', 'month'].includes(sizeRaw)) throw new HttpError(400, 'validation_error', 'bucketSize deve ser hour, day ou month');
    const size = sizeRaw as BucketSize;

    const durationMs = to.getTime() - from.getTime();
    const priorFrom = new Date(from.getTime() - durationMs);
    const priorTo = from;
    if (Math.max(bucketCount(from, to, size), bucketCount(priorFrom, priorTo, size)) > OPPORTUNITY_SERIES_MAX_BUCKETS) {
      throw new HttpError(400, 'validation_error', 'Intervalo grande demais para o bucket escolhido: reduza o período ou use dia ou mês');
    }

    return withDashboardAccess(p, ['dashboard.quick.view'], ['flow.view'], async (c, p) => {
      const buckets = await opportunitySeriesRows(c, p, from, to, size);
      const prior = await opportunitySeriesRows(c, p, priorFrom, priorTo, size);
      return {
        period: { from: from.toISOString(), to: to.toISOString() },
        buckets,
        comparison: {
          enabled: true,
          label: 'Período anterior de mesma duração',
          priorPeriod: { from: priorFrom.toISOString(), to: priorTo.toISOString() },
          buckets: prior,
        },
      };
    });
  });

  // DSB-06: ranking de fechamentos por agente. Ator = actor_user_id do evento histórico closed/won (nunca o responsável atual).
  // Com flow.value.view: ordem por valor total (NULLS LAST), depois quantidade, nome, id. Sem: quantidade, nome, id (nunca por valor oculto).
  // Top 10 da tela = primeira página com limit=10; "Ver todos" pagina a mesma ordenação.
  app.get('/api/dashboards/sales/rankings', async (req) => {
    const p = await requireAuth(req);
    needDashboardPage(p, 'dashboard.sales.view');
    need(p, 'flow.view');

    if (p.orgType === 'saude') throw new HttpError(404, 'not_found', 'Recurso não encontrado');

    const params = req.query as Record<string, unknown>;
    const limit = parseIntParam(params.limit, 25, 1, 100, 'limit deve ser inteiro entre 1 e 100');
    const offset = parseIntParam(params.offset, 0, 0, 10000, 'offset deve ser inteiro entre 0 e 10000');
    const from = parseIsoDate((params.from ?? '') as string);
    const to = parseIsoDate((params.to ?? '') as string);
    if (from >= to) throw new HttpError(400, 'validation_error', 'from deve ser menor que to');

    return withDashboardAccess(p, ['dashboard.sales.view'], ['flow.view'], async (c, p) => {
      const canValue = hasPermission(p, 'flow.value.view');
      const b = salesBase(p, from, to);
      const limitRef = b.add(limit + 1);
      const offsetRef = b.add(offset);
      const order = canValue
        ? 'SUM(k.value_cents) DESC NULLS LAST, COUNT(*) DESC, u.full_name ASC, u.id ASC'
        : 'COUNT(*) DESC, u.full_name ASC, u.id ASC';
      const valueCol = canValue ? ', SUM(k.value_cents)::text AS value_cents' : '';
      // Fechamento ganho com o ator do evento histórico closed/won mais recente. Sem evento: fica fora do ranking.
      const rows = (
        await c.query<{ id: string; name: string; count: number; value_cents?: string | null }>(
          `WITH closers AS (
             SELECT f.id AS flow_id, f.value_cents, ev.actor_user_id
             FROM public.flows f
             JOIN LATERAL (
               SELECT e.actor_user_id FROM public.flow_timeline_events e
               WHERE e.organization_id = f.organization_id AND e.flow_id = f.id AND e.event_type = 'closed' AND e.status = 'won'
               ORDER BY e.created_at DESC, e.id DESC LIMIT 1
             ) ev ON TRUE
             WHERE ${b.where} AND f.status = 'won' AND ${b.inPeriod('closed_at')}
           )
           SELECT u.id::text AS id, u.full_name AS name, COUNT(*)::integer AS count${valueCol}
           FROM closers k
           JOIN public.users u ON u.id = k.actor_user_id AND u.organization_id = ${b.orgRef}
           GROUP BY u.id, u.full_name
           ORDER BY ${order}
           LIMIT ${limitRef} OFFSET ${offsetRef}`,
          b.values,
        )
      ).rows;
      const hasMore = rows.length > limit;
      const page = rows.slice(0, limit);
      return {
        period: { from: from.toISOString(), to: to.toISOString() },
        orderedBy: canValue ? 'valueCents' : 'count',
        items: page.map((r) => (canValue
          ? { agentId: r.id, agentName: r.name, count: r.count, valueCents: r.value_cents == null ? null : centsFromSql(r.value_cents) }
          : { agentId: r.id, agentName: r.name, count: r.count })),
        page: { limit, offset, hasMore, nextOffset: hasMore ? offset + limit : null },
      };
    });
  });

  // DSB-07/08: funil de oportunidades por faixas de 10%. mode=count (padrão) ou mode=value (exige flow.value.view).
  // definitionId opcional: sem ele consolida todos os funis; com ele filtra um funil (UUID de flow_definitions da organização).
  // Sem flow.value.view nenhuma chave monetária é devolvida; em mode=value a permissão é exigida (403).
  app.get('/api/dashboards/sales/funnel', async (req) => {
    const p = await requireAuth(req);
    needDashboardPage(p, 'dashboard.sales.view');
    need(p, 'flow.view');

    if (p.orgType === 'saude') throw new HttpError(404, 'not_found', 'Recurso não encontrado');

    const params = req.query as Record<string, unknown>;
    const from = parseIsoDate((params.from ?? '') as string);
    const to = parseIsoDate((params.to ?? '') as string);
    if (from >= to) throw new HttpError(400, 'validation_error', 'from deve ser menor que to');

    const modeRaw = (params.mode ?? 'count') as string;
    if (modeRaw !== 'count' && modeRaw !== 'value') throw new HttpError(400, 'validation_error', 'mode deve ser count ou value');
    const withValue = modeRaw === 'value';
    if (withValue && !hasPermission(p, 'flow.value.view')) throw new HttpError(403, 'forbidden', 'Acesso negado');

    const definitionId = params.definitionId === undefined || params.definitionId === '' ? null : (params.definitionId as string);
    if (definitionId !== null && (typeof definitionId !== 'string' || !UUID.test(definitionId))) {
      throw new HttpError(400, 'validation_error', 'definitionId deve ser UUID');
    }

    return withDashboardAccess(p, ['dashboard.sales.view'], ['flow.view'], async (c, p) => {
      if (withValue && !hasPermission(p, 'flow.value.view')) throw new HttpError(403, 'forbidden', 'Acesso negado');
      const b = salesBase(p, from, to);
      const defFilter = definitionId ? `AND f.definition_id = ${b.add(definitionId)}::uuid` : '';
      const valueCols = withValue
        ? `, COALESCE(SUM(f.value_cents), 0)::text AS value_cents,
           COUNT(*) FILTER (WHERE f.value_cents IS NULL)::integer AS without_value`
        : '';
      const rows = (
        await c.query<{ status: FunnelStageRow['status']; percent: number; count: number; value_cents?: string; without_value?: number }>(
          `SELECT f.status, s.percent, COUNT(*)::integer AS count${valueCols}
           FROM public.flows f
           JOIN public.flow_stages s ON s.id = f.stage_id AND s.organization_id = f.organization_id
           WHERE ${b.where} AND ${b.inPeriod('created_at')} ${defFilter}
             AND f.status IN ('open', 'won', 'lost', 'cancelled')
           GROUP BY f.status, s.percent`,
          b.values,
        )
      ).rows;
      const stageRows: FunnelStageRow[] = rows.map((r) => ({
        status: r.status,
        percent: r.percent,
        count: r.count,
        ...(withValue ? { valueCents: centsFromSql(r.value_cents ?? null), withoutValueCount: r.without_value ?? 0 } : {}),
      }));
      const { bands, legend } = funnelBands(stageRows, withValue);

      const funnels = (
        await c.query<{ id: string; name: string; active: boolean }>(
          `SELECT d.id::text AS id, d.name, d.active FROM public.flow_definitions d
           WHERE d.organization_id = $1 AND d.kind = 'opportunity' ORDER BY d.name ASC, d.id ASC`,
          [p.orgId],
        )
      ).rows;

      return {
        period: { from: from.toISOString(), to: to.toISOString() },
        mode: modeRaw,
        definitionId,
        funnels: funnels.map((f) => ({ id: f.id, name: f.name, active: f.active })),
        bands,
        legend,
        rule: {
          population: 'Oportunidades criadas no período, com status atual, na visão de Flows do usuário.',
          bands: 'Em andamento ou ganhas com evolução da etapa >= faixa; ganhas a 100% entram em todas as faixas.',
          legend: 'Perdidas e canceladas, fora das faixas.',
          status: 'Proposta (regra local de implementação)',
        },
      };
    });
  });
}
