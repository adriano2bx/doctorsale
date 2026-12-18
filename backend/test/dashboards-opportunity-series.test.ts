/**
 * Testes focais DSB-03: Dashboard Business · série de oportunidades geradas e fechadas (ganhas) por bucket UTC.
 * Requer DATABASE_URL (privilegiado, para fixtures) e DATABASE_APP_URL (papel doctorsale_app, usado pela app).
 * Dados sintéticos apenas. Datas controladas por SQL. As asserções de resposta não aceitam nenhum campo monetário.
 */
import { randomBytes } from 'node:crypto';
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.js';
import type { AppConfig } from '../src/config.js';
import { latestMigrationVersion } from '../src/migrations.js';
import { hashPassword } from '../src/security.js';

const PASSWORD = `senha-${randomBytes(12).toString('hex')}`;
const FROM = '2026-12-01T00:00:00.000Z';
const TO = '2027-01-01T00:00:00.000Z';
const SERIES = (query: string) => `/api/dashboards/sales/series?${query}`;
const MONTH = SERIES(`from=${FROM}&to=${TO}&bucketSize=month`);
const DAY_1_4 = SERIES('from=2026-12-01T00:00:00.000Z&to=2026-12-04T00:00:00.000Z&bucketSize=day');
const HOUR_MORNING = SERIES('from=2026-12-01T08:00:00.000Z&to=2026-12-01T11:00:00.000Z&bucketSize=hour');
const DAY_EMPTY = SERIES('from=2026-12-06T00:00:00.000Z&to=2026-12-10T00:00:00.000Z&bucketSize=day');
const DAY_EDGE = SERIES('from=2026-12-30T00:00:00.000Z&to=2027-01-01T00:00:00.000Z&bucketSize=day');
const SALES_MONTH = `/api/dashboards/sales?from=${FROM}&to=${TO}`;

// Chaves que a resposta pode conter. Qualquer outra (valor, receita, centavos) falha o teste.
const ALLOWED_KEYS = new Set(['period', 'from', 'to', 'buckets', 'timestamp', 'generated', 'won', 'comparison', 'enabled', 'label', 'priorPeriod']);

interface Actor { cookie: string; userId: string; label: string }
type Bucket = { timestamp: string; generated: number; won: number };

function collectKeys(value: unknown, out = new Set<string>()): Set<string> {
  if (Array.isArray(value)) value.forEach((v) => collectKeys(v, out));
  else if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) { out.add(k); collectKeys(v, out); }
  }
  return out;
}

describe('DSB-03: Dashboard Business · série de oportunidades por bucket UTC', () => {
  let app: FastifyInstance;
  let pool: pg.Pool;
  let admin: pg.Pool;
  let orgA = '';
  let orgB = '';
  let orgS = '';
  let slugA = '';
  let slugB = '';
  let slugS = '';
  let defOpp = '';
  let defProc = '';
  let stOpen = '';
  let stWon = '';
  let stLost = '';
  let stCancelled = '';
  let stProc = '';
  let defOppB = '';
  let stWonB = '';
  let reasonLoss = '';
  let reasonCancel = '';
  let equipeGroupId = '';
  const agent: Record<'a1' | 'a2' | 'a3' | 'a4', string> = { a1: '', a2: '', a3: '', a4: '' };
  const actors: Record<string, Actor> = {};

  async function login(slug: string, email: string): Promise<string> {
    const res = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { orgSlug: slug, email, password: PASSWORD } });
    if (res.statusCode !== 200) throw new Error(`login falhou: ${res.statusCode} ${res.body}`);
    return res.cookies.find((c) => c.name === 'ds_session')?.value ?? '';
  }

  async function makeOrg(slug: string, orgType: 'negocios' | 'saude'): Promise<string> {
    const r = await admin.query('INSERT INTO organizations(slug, name, org_type) VALUES($1, $2, $3) RETURNING id', [slug, `Org ${slug}`, orgType]);
    const orgId = r.rows[0].id;
    await admin.query('SELECT public.access_create_default_profiles($1)', [orgId]);
    return orgId;
  }

  async function customProfile(orgId: string, name: string, perms: string[]): Promise<string> {
    const r = await admin.query(`INSERT INTO access_profiles(organization_id, name, conversation_view) VALUES($1, $2, 'none') RETURNING id`, [orgId, name]);
    for (const perm of perms) {
      await admin.query('INSERT INTO access_profile_permissions(organization_id, profile_id, permission) VALUES($1, $2, $3)', [orgId, r.rows[0].id, perm]);
    }
    return r.rows[0].id;
  }

  async function makeUser(orgId: string, slug: string, profileId: string, label: string): Promise<Actor> {
    const email = `${label}@${slug}.test.local`;
    const hash = await hashPassword(PASSWORD);
    const r = await admin.query(
      `INSERT INTO users(organization_id, email_norm, full_name, password_hash, role, profile_id, status, created_at)
       VALUES($1, $2, $3, $4, 'agente', $5, 'ativo', now()) RETURNING id`,
      [orgId, email, `Agente Sintético ${label}`, hash, profileId],
    );
    return { cookie: await login(slug, email), userId: r.rows[0].id, label };
  }

  async function api(actor: Actor | null, url: string) {
    return app.inject({ method: 'GET', url, cookies: actor ? { ds_session: actor.cookie } : undefined });
  }

  async function ok(actor: Actor, url: string) {
    const res = await api(actor, url);
    assert.equal(res.statusCode, 200, `GET ${url} (${actor.label}) → ${res.statusCode} ${res.body}`);
    return res.json() as { buckets: Bucket[]; comparison: { enabled: boolean; buckets: Bucket[]; priorPeriod: { from: string; to: string } } };
  }

  async function stage(definitionId: string, orgId: string, kind: 'opportunity' | 'process', role: string, position: number): Promise<string> {
    const r = await admin.query(
      `INSERT INTO flow_stages(organization_id, definition_id, definition_kind, name, position, percent, role, active)
       VALUES($1, $2, $3, $4, $5, 50, $6, true) RETURNING id`,
      [orgId, definitionId, kind, `Etapa ${role} ${position}`, position, role],
    );
    return r.rows[0].id;
  }

  async function definition(orgId: string, kind: 'opportunity' | 'process', name: string): Promise<string> {
    const r = await admin.query('INSERT INTO flow_definitions(organization_id, kind, name, active) VALUES($1, $2, $3, true) RETURNING id', [orgId, kind, name]);
    return r.rows[0].id;
  }

  async function closeReason(orgId: string, kind: 'loss' | 'cancel', name: string): Promise<string> {
    const r = await admin.query('INSERT INTO flow_close_reasons(organization_id, kind, name) VALUES($1, $2, $3) RETURNING id', [orgId, kind, name]);
    return r.rows[0].id;
  }

  interface Spec {
    orgId: string;
    kind?: 'opportunity' | 'process';
    definitionId: string;
    stageId: string;
    title: string;
    status: 'open' | 'won' | 'lost' | 'cancelled';
    responsible: string;
    createdAt: string;
    closedAt?: string | null;
    valueCents?: number | null;
    closeReasonId?: string | null;
    closeReasonKind?: 'loss' | 'cancel' | null;
  }

  async function flow(spec: Spec): Promise<string> {
    const r = await admin.query(
      `INSERT INTO flows(organization_id, kind, definition_id, stage_id, title, status, responsible_user_id, created_by_user_id,
                         value_cents, closed_at, created_at, updated_at, close_reason_kind, close_reason_id)
       VALUES($1, $2, $3, $4, $5, $6, $7, $7, $8, $9, $10, $10, $11, $12) RETURNING id`,
      [spec.orgId, spec.kind ?? 'opportunity', spec.definitionId, spec.stageId, spec.title, spec.status, spec.responsible,
        spec.valueCents === undefined ? null : spec.valueCents, spec.closedAt ?? null, spec.createdAt,
        spec.closeReasonKind ?? null, spec.closeReasonId ?? null],
    );
    return r.rows[0].id;
  }

  async function seed() {
    const d = Date.now().toString(36);
    defOpp = await definition(orgA, 'opportunity', `Funil série ${d}`);
    defProc = await definition(orgA, 'process', `Processo série ${d}`);
    stOpen = await stage(defOpp, orgA, 'opportunity', 'open', 1);
    stWon = await stage(defOpp, orgA, 'opportunity', 'won', 2);
    stLost = await stage(defOpp, orgA, 'opportunity', 'lost', 3);
    stCancelled = await stage(defOpp, orgA, 'opportunity', 'cancelled', 4);
    stProc = await stage(defProc, orgA, 'process', 'open', 1);
    reasonLoss = await closeReason(orgA, 'loss', `Perda série ${d}`);
    reasonCancel = await closeReason(orgA, 'cancel', `Cancelamento série ${d}`);

    // Equipe ativa com a3 e com o viewer de grupo: habilita a visibilidade "group".
    equipeGroupId = (await admin.query(
      'INSERT INTO access_groups(organization_id, name, is_equipe, active) VALUES($1, $2, true, true) RETURNING id', [orgA, `Equipe série ${d}`],
    )).rows[0].id;

    const mineP = await customProfile(orgA, 'Série mine', ['dashboard.view', 'dashboard.quick.view', 'dashboard.attendance.view', 'dashboard.sales.view', 'flow.view', 'flow.value.view']);
    const globalP = await customProfile(orgA, 'Série equipe ampla', ['dashboard.view', 'dashboard.quick.view', 'dashboard.attendance.view', 'dashboard.sales.view', 'flow.view', 'flow.view_group', 'flow.value.view']);
    const legacyGlobalP = await customProfile(orgA, 'Série concessão global legada', ['dashboard.view', 'dashboard.quick.view', 'dashboard.attendance.view', 'dashboard.sales.view', 'flow.view', 'flow.view_global']);
    const groupP = await customProfile(orgA, 'Série grupo', ['dashboard.view', 'dashboard.quick.view', 'dashboard.attendance.view', 'dashboard.sales.view', 'flow.view', 'flow.view_group', 'flow.value.view']);
    const noDashP = await customProfile(orgA, 'Série sem dashboard', ['flow.view', 'flow.view_global']);
    const noFlowP = await customProfile(orgA, 'Série sem flow', ['dashboard.view', 'dashboard.quick.view', 'dashboard.attendance.view', 'dashboard.sales.view']);

    // A1 e A2 têm sessão própria (visão Minhas); A3 e A4 são responsáveis sem sessão usada nas asserções.
    actors.mine = await makeUser(orgA, slugA, mineP, 'a1');
    agent.a1 = actors.mine.userId;
    actors.a2 = await makeUser(orgA, slugA, mineP, 'a2');
    agent.a2 = actors.a2.userId;
    agent.a3 = (await makeUser(orgA, slugA, mineP, 'a3')).userId;
    agent.a4 = (await makeUser(orgA, slugA, mineP, 'a4')).userId;
    actors.global = await makeUser(orgA, slugA, globalP, 'global');
    actors.legacyGlobal = await makeUser(orgA, slugA, legacyGlobalP, 'legacyglobal');
    actors.group = await makeUser(orgA, slugA, groupP, 'group');
    actors.noDash = await makeUser(orgA, slugA, noDashP, 'nodash');
    actors.noFlow = await makeUser(orgA, slugA, noFlowP, 'noflow');

    await admin.query('INSERT INTO group_members(organization_id, group_id, user_id) VALUES($1, $2, $3), ($1, $2, $4)',
      [orgA, equipeGroupId, actors.group.userId, agent.a3]);
    const equipeWideGroupId = (await admin.query(
      'INSERT INTO access_groups(organization_id, name, is_equipe, active) VALUES($1, $2, true, true) RETURNING id', [orgA, `Equipe Ampla Série ${d}`],
    )).rows[0].id;
    await admin.query('INSERT INTO group_members(organization_id, group_id, user_id) SELECT $1, $2, members.user_id FROM unnest($3::uuid[]) AS members(user_id)',
      [orgA, equipeWideGroupId, [agent.a1, agent.a2, agent.a3, agent.a4, actors.global.userId]]);

    const f = (o: Omit<Spec, 'orgId' | 'definitionId' | 'stageId'>) => {
      const stageId = o.status === 'won' ? stWon : o.status === 'lost' ? stLost : o.status === 'cancelled' ? stCancelled : stOpen;
      const closeReason = o.status === 'lost' ? { closeReasonId: reasonLoss, closeReasonKind: 'loss' as const }
        : o.status === 'cancelled' ? { closeReasonId: reasonCancel, closeReasonKind: 'cancel' as const } : {};
      // Título com 3 a 120 caracteres (CHECK de flows.title).
      return flow({ orgId: orgA, definitionId: defOpp, stageId, ...closeReason, ...o, title: `Oportunidade sintética ${o.title}` });
    };

    // O1: aberta, criada em 01/12 00:00:00.000 (início inclusivo). Responsável A1.
    await f({ title: 'O1', status: 'open', responsible: agent.a1, createdAt: '2026-12-01T00:00:00.000Z', valueCents: 100000 });
    // O2: criada em 30/11 23:59:59.999 (fora), ganha em 01/12 09:00. Responsável A2, atribuída a A1.
    const o2 = await f({ title: 'O2', status: 'won', responsible: agent.a2, createdAt: '2026-11-30T23:59:59.999Z', closedAt: '2026-12-01T09:00:00.000Z', valueCents: 123456 });
    await admin.query('INSERT INTO flow_assignments(organization_id, flow_id, user_id) VALUES($1, $2, $3)', [orgA, o2, agent.a1]);
    // O3: perdida em 02/12 (criada 02/12). Responsável A2. Perdida nunca conta como ganha.
    await f({ title: 'O3', status: 'lost', responsible: agent.a2, createdAt: '2026-12-02T10:00:00.000Z', closedAt: '2026-12-02T11:00:00.000Z', valueCents: 5000 });
    // O4: cancelada em 03/12 (criada 02/12), sem valor. Responsável A3 (Equipe).
    await f({ title: 'O4', status: 'cancelled', responsible: agent.a3, createdAt: '2026-12-02T10:00:00.000Z', closedAt: '2026-12-03T09:00:00.000Z', valueCents: null });
    // O5: aberta, criada em 31/12 23:59:59.999 (último instante do período). Responsável A1.
    await f({ title: 'O5', status: 'open', responsible: agent.a1, createdAt: '2026-12-31T23:59:59.999Z', valueCents: null });
    // O6: criada exatamente em TO (01/01 00:00): fora do período.
    await f({ title: 'O6', status: 'open', responsible: agent.a1, createdAt: TO, valueCents: 1 });
    // O7: criada em 05/12, ganha exatamente em TO (exclusivo): não conta como ganha. Responsável A1.
    await f({ title: 'O7', status: 'won', responsible: agent.a1, createdAt: '2026-12-05T10:00:00.000Z', closedAt: TO, valueCents: 0 });
    // O8: criada e ganha em 10/12, responsável A4: visível à equipe ampla sintética.
    await f({ title: 'O8', status: 'won', responsible: agent.a4, createdAt: '2026-12-10T08:00:00.000Z', closedAt: '2026-12-10T12:00:00.000Z', valueCents: 77700 });
    // O9: criada em 03/12 10:00, ganha em 03/12 15:00. Responsável A3, atribuída ao grupo Equipe.
    const o9 = await f({ title: 'O9', status: 'won', responsible: agent.a3, createdAt: '2026-12-03T10:00:00.000Z', closedAt: '2026-12-03T15:00:00.000Z', valueCents: 10000000 });
    await admin.query('INSERT INTO flow_assignments(organization_id, flow_id, group_id) VALUES($1, $2, $3)', [orgA, o9, equipeGroupId]);
    // Processo: não é oportunidade, não entra em nenhuma série.
    await flow({ orgId: orgA, kind: 'process', definitionId: defProc, stageId: stProc, title: 'Processo série', status: 'open', responsible: agent.a1, createdAt: '2026-12-02T11:00:00.000Z', valueCents: null });

    // Tenant B: oportunidade ganha em 02/12 com valor enorme. Não pode aparecer em A.
    defOppB = await definition(orgB, 'opportunity', `Funil série B ${d}`);
    await stage(defOppB, orgB, 'opportunity', 'open', 1);
    stWonB = await stage(defOppB, orgB, 'opportunity', 'won', 2);
    const profileB = await customProfile(orgB, 'Série B global', ['dashboard.view', 'dashboard.quick.view', 'dashboard.attendance.view', 'dashboard.sales.view', 'flow.view', 'flow.view_global', 'flow.value.view']);
    actors.tenantB = await makeUser(orgB, slugB, profileB, 'tenantb');
    await flow({ orgId: orgB, definitionId: defOppB, stageId: stWonB, title: 'Oportunidade Tenant B', status: 'won', responsible: actors.tenantB.userId, createdAt: '2026-12-02T10:00:00.000Z', closedAt: '2026-12-02T11:00:00.000Z', valueCents: 99999999999 });
  }

  before(async () => {
    if (!process.env.DATABASE_URL || !process.env.DATABASE_APP_URL) {
      throw new Error('DATABASE_URL e DATABASE_APP_URL devem estar definidas');
    }
    pool = new pg.Pool({ connectionString: process.env.DATABASE_APP_URL, options: '-c timezone=America/Sao_Paulo' });
    admin = new pg.Pool({ connectionString: process.env.DATABASE_URL });
    app = await buildApp(
      {
        env: 'development',
        port: 3000,
        publicOrigin: 'http://127.0.0.1:18080',
        cookieSecure: false,
        sessionTtlHours: 8,
        simulatedChannel: false,
        loginThrottleKey: Buffer.alloc(32, 9),
        db: { host: 'db', port: 5432, database: 'doctorsale', user: 'postgres', password: 'qa-only' },
      } as AppConfig,
      pool,
      latestMigrationVersion(),
      await hashPassword('dummy-login-password'),
    );
    const stamp = Date.now().toString(36);
    slugA = `dsb03-a-${stamp}`;
    slugB = `dsb03-b-${stamp}`;
    slugS = `dsb03-s-${stamp}`;
    orgA = await makeOrg(slugA, 'negocios');
    orgB = await makeOrg(slugB, 'negocios');
    orgS = await makeOrg(slugS, 'saude');
    await seed();
    const profileS = await customProfile(orgS, 'Série saúde', ['dashboard.view', 'dashboard.quick.view', 'dashboard.attendance.view', 'dashboard.sales.view', 'flow.view', 'flow.view_global', 'flow.value.view']);
    actors.saude = await makeUser(orgS, slugS, profileS, 'saude');
  });

  after(async () => {
    if (app) await app.close();
    if (pool) await pool.end();
    if (admin) await admin.end();
  });

  const pairs = (buckets: Bucket[]) => buckets.map((b) => [b.generated, b.won]);

  describe('autorização e gates', () => {
    it('sem sessão responde 401', async () => {
      assert.equal((await api(null, MONTH)).statusCode, 401);
    });

    it('org de Saúde responde 404 mesmo com dashboard.view, flow.view e flow.value.view', async () => {
      assert.equal((await api(actors.saude, MONTH)).statusCode, 404);
    });

    it('sem dashboard.view responde 403 (com flow.view)', async () => {
      assert.equal((await api(actors.noDash, MONTH)).statusCode, 403);
    });

    it('sem flow.view responde 403 (com dashboard.view): nenhuma contagem', async () => {
      const res = await api(actors.noFlow, MONTH);
      assert.equal(res.statusCode, 403);
      assert.equal(res.body.includes('buckets'), false);
    });
  });

  describe('validação de parâmetros', () => {
    it('filtros de Atendimento (queueIds, channelIds, agentId) são recusados, mesmo vazios', async () => {
      const uuid = '00000000-0000-4000-8000-0000000000a1';
      for (const extra of [`queueIds=${uuid}`, `channelIds=${uuid}`, `agentId=${uuid}`, 'queueIds=']) {
        const res = await api(actors.global, SERIES(`from=${FROM}&to=${TO}&bucketSize=month&${extra}`));
        assert.equal(res.statusCode, 400, `filtro recusado: ${extra}`);
      }
    });

    it('período não ISO UTC, sem Z ou com offset responde 400', async () => {
      for (const q of [
        'from=2026-12-01&to=2026-12-02&bucketSize=day',
        'from=2026-12-01T00:00:00&to=2026-12-02T00:00:00Z&bucketSize=day',
        'from=2026-12-01T00:00:00%2B00:00&to=2026-12-02T00:00:00Z&bucketSize=day',
        `from=${FROM}`,
      ]) {
        assert.equal((await api(actors.global, SERIES(q))).statusCode, 400, `esperado 400: ${q}`);
      }
    });

    it('from igual ou posterior a to responde 400', async () => {
      assert.equal((await api(actors.global, SERIES(`from=${TO}&to=${FROM}&bucketSize=day`))).statusCode, 400);
      assert.equal((await api(actors.global, SERIES(`from=${FROM}&to=${FROM}&bucketSize=day`))).statusCode, 400);
    });

    it('bucketSize fora de hour/day/month responde 400', async () => {
      assert.equal((await api(actors.global, SERIES(`from=${FROM}&to=${TO}&bucketSize=week`))).statusCode, 400);
    });

    it('intervalo com mais de 2000 buckets responde 400; hora sem bucketSize usa hour', async () => {
      // 2026 inteiro em hora = 8760 buckets (acima do limite de 2000). Dezembro em hora (744) ainda é aceito.
      assert.equal((await api(actors.global, SERIES('from=2026-01-01T00:00:00.000Z&to=2027-01-01T00:00:00.000Z&bucketSize=hour'))).statusCode, 400);
      assert.equal((await api(actors.global, SERIES(`from=${FROM}&to=${TO}&bucketSize=hour`))).statusCode, 200);
      const res = await ok(actors.global, SERIES('from=2026-12-01T08:00:00.000Z&to=2026-12-01T11:00:00.000Z'));
      assert.equal(res.buckets.length, 3);
    });
  });

  describe('visibilidade Flows e tenant', () => {
    it('flow.view_global legado não amplia a série além de Minhas', async () => {
      const body = await ok(actors.legacyGlobal, MONTH);
      assert.equal(body.buckets.reduce((sum, bucket) => sum + bucket.generated + bucket.won, 0), 0);
    });

    it('equipe ampla: geradas e ganhas do mês; O6 e O7 ficam fora, processos e tenant B não entram', async () => {
      const body = await ok(actors.global, MONTH);
      assert.equal(body.buckets.length, 1);
      assert.deepEqual(pairs(body.buckets), [[7, 3]]);
    });

    it('Minhas (flow.view sem escopo amplo): só responsável ou atribuído ao ator', async () => {
      // A1: responsável em O1, O5, O7 (+ O6 fora do período) e atribuída em O2. Geradas: O1, O5, O7. Ganhas: O2.
      assert.deepEqual(pairs((await ok(actors.mine, MONTH)).buckets), [[3, 1]]);
      // A2: responsável em O2 e O3. Geradas: O3. Ganhas: O2.
      assert.deepEqual(pairs((await ok(actors.a2, MONTH)).buckets), [[1, 1]]);
    });

    it('Grupo (flow.view_group): responsável em Equipe e atribuição a grupo Equipe', async () => {
      // Membro da Equipe com A3: vê O4 (responsável A3, geradas) e O9 (atribuída à Equipe, ganha).
      assert.deepEqual(pairs((await ok(actors.group, MONTH)).buckets), [[2, 1]]);
    });

    it('tenant B só vê o próprio dado; tenant A não recebe a oportunidade de B', async () => {
      const bDay = await ok(actors.tenantB, SERIES(`from=2026-12-01T00:00:00.000Z&to=2026-12-04T00:00:00.000Z&bucketSize=day`));
      assert.deepEqual(pairs(bDay.buckets), [[0, 0], [1, 1], [0, 0]]);
      const aDay = await ok(actors.global, DAY_1_4);
      assert.deepEqual(pairs(aDay.buckets), [[1, 1], [2, 0], [1, 1]]);
    });

    it('consistência com indicadores de Vendas do mesmo período (mesma regra)', async () => {
      const sales = await ok(actors.global, MONTH);
      const indicators = (await api(actors.global, SALES_MONTH)).json() as { indicators: { opportunities: { generated: number; won: number } } };
      assert.equal(sales.buckets.reduce((s, b) => s + b.generated, 0), indicators.indicators.opportunities.generated);
      assert.equal(sales.buckets.reduce((s, b) => s + b.won, 0), indicators.indicators.opportunities.won);
    });
  });

  describe('buckets UTC, fronteiras e statuses', () => {
    it('bucket por dia: início inclusivo, fim exclusivo, lost/cancelled não contam como ganho', async () => {
      // 01/12: O1 criada, O2 ganha. 02/12: O3 perdida e O4 cancelada criadas (geradas), nenhuma ganha. 03/12: O9 ganha.
      const body = await ok(actors.global, DAY_1_4);
      assert.deepEqual(body.buckets.map((b) => b.timestamp), ['2026-12-01T00:00:00Z', '2026-12-02T00:00:00Z', '2026-12-03T00:00:00Z']);
      assert.deepEqual(pairs(body.buckets), [[1, 1], [2, 0], [1, 1]]);
    });

    it('bucket por hora: O2 ganha às 09:00 UTC cai no bucket 09:00, zero real nos demais', async () => {
      const body = await ok(actors.global, HOUR_MORNING);
      assert.deepEqual(body.buckets.map((b) => b.timestamp), ['2026-12-01T08:00:00Z', '2026-12-01T09:00:00Z', '2026-12-01T10:00:00Z']);
      assert.deepEqual(pairs(body.buckets), [[0, 0], [0, 1], [0, 0]]);
    });

    it('23:59:59.999 entra no último bucket; O6 em TO e O7 ganha em TO ficam fora', async () => {
      const body = await ok(actors.global, DAY_EDGE);
      assert.deepEqual(body.buckets.map((b) => b.timestamp), ['2026-12-30T00:00:00Z', '2026-12-31T00:00:00Z']);
      assert.deepEqual(pairs(body.buckets), [[0, 0], [1, 0]]);
    });

    it('buckets vazios aparecem com zero real', async () => {
      const body = await ok(actors.global, DAY_EMPTY);
      assert.equal(body.buckets.length, 4);
      assert.deepEqual(pairs(body.buckets), [[0, 0], [0, 0], [0, 0], [0, 0]]);
    });

    it('comparação usa o intervalo imediatamente anterior de mesma duração e mesma regra', async () => {
      const body = await ok(actors.global, MONTH);
      assert.equal(body.comparison.enabled, true);
      // Duração de dezembro = 31 dias: janela anterior começa em 31/10. Buckets de mês: 10/2026 e 11/2026.
      assert.deepEqual(body.comparison.priorPeriod, { from: '2026-10-31T00:00:00.000Z', to: FROM });
      assert.deepEqual(body.comparison.buckets.map((b) => b.timestamp), ['2026-10-01T00:00:00Z', '2026-11-01T00:00:00Z']);
      // Em novembro: O2 criada em 30/11 23:59:59.999 (geradas = 1). Ganha de O2 é em 01/12: não entra no anterior.
      assert.deepEqual(pairs(body.comparison.buckets), [[0, 0], [1, 0]]);
    });
  });

  describe('sem campos monetários', () => {
    it('com flow.value.view a resposta não contém valor, receita nem centavos', async () => {
      const res = await api(actors.global, MONTH);
      assert.equal(res.statusCode, 200);
      const keys = collectKeys(res.json());
      for (const key of keys) assert.ok(ALLOWED_KEYS.has(key), `chave inesperada na série: ${key}`);
      assert.equal(/cents|revenue|value|receita|R\$/i.test(res.body), false, 'nenhum termo monetário na resposta');
    });

    it('sem flow.value.view a resposta tem o mesmo formato de contagens', async () => {
      const res = await api(actors.mine, MONTH);
      assert.equal(res.statusCode, 200);
      const keys = collectKeys(res.json());
      for (const key of keys) assert.ok(ALLOWED_KEYS.has(key), `chave inesperada na série: ${key}`);
      assert.equal(/cents|revenue|value|receita|R\$/i.test(res.body), false, 'nenhum termo monetário na resposta');
    });
  });
});
