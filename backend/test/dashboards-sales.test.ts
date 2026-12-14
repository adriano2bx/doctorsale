/**
 * Testes focais DSB-05/06: Dashboard Business · Vendas (oportunidades de Flows e ranking de fechamentos).
 * Requer DATABASE_URL (privilegiado, para fixtures) e DATABASE_APP_URL (papel doctorsale_app, usado pela app).
 * Dados sintéticos apenas. Fixtures inseridos por SQL com datas controladas (created_at, closed_at e ator do evento).
 */
import { randomBytes } from 'node:crypto';
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.js';
import type { AppConfig } from '../src/config.js';
import { latestMigrationVersion } from '../src/migrations.js';
import { PERMISSION_CATALOG } from '../src/permissions.js';
import { hashPassword } from '../src/security.js';

const PASSWORD = `senha-${randomBytes(12).toString('hex')}`;
const FROM = '2026-12-01T00:00:00.000Z';
const TO = '2027-01-01T00:00:00.000Z';
const SALES = `/api/dashboards/sales?from=${FROM}&to=${TO}`;
const RANK = (extra = '') => `/api/dashboards/sales/rankings?from=${FROM}&to=${TO}${extra}`;

interface Actor { cookie: string; userId: string; label: string }

describe('DSB-05/06: Dashboard Business · Vendas', () => {
  let app: FastifyInstance;
  let pool: pg.Pool;
  let admin: pg.Pool;
  let orgA: string;
  let orgB: string;
  let orgS: string;
  let slugA: string;
  let slugB: string;
  let slugS: string;
  let defOpp: string;
  let defProc: string;
  let stOpen: Record<string, string> = {};
  let stOppTerminal: Record<string, string> = {};
  let stProc: Record<string, string> = {};
  let reasonLoss = '';
  let reasonCancel = '';
  let defOppB: string;
  let stWonB = '';
  let agent: Record<'a1' | 'a2' | 'a3' | 'a4', string> = { a1: '', a2: '', a3: '', a4: '' };
  let actors: Record<string, Actor> = {};
  let equipeGroupId = '';
  const originalValueViewGrantability = PERMISSION_CATALOG['flow.value.view'].grantable;
  let userB = '';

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
    return res.json();
  }

  async function stage(definitionId: string, orgId: string, role: string, kind: 'opportunity' | 'process', position: number): Promise<string> {
    const r = await admin.query(
      `INSERT INTO flow_stages(organization_id, definition_id, definition_kind, name, position, percent, role, active)
       VALUES($1, $2, $3, $4, $5, 50, $6, true) RETURNING id`,
      [orgId, definitionId, kind, `Etapa ${role} ${position}`, position, role],
    );
    return r.rows[0].id;
  }

  async function definition(orgId: string, kind: 'opportunity' | 'process', name: string): Promise<string> {
    const r = await admin.query(
      'INSERT INTO flow_definitions(organization_id, kind, name, active) VALUES($1, $2, $3, true) RETURNING id',
      [orgId, kind, name],
    );
    return r.rows[0].id;
  }

  async function closeReason(orgId: string, kind: 'loss' | 'cancel', name: string): Promise<string> {
    const r = await admin.query('INSERT INTO flow_close_reasons(organization_id, kind, name) VALUES($1, $2, $3) RETURNING id', [orgId, kind, name]);
    return r.rows[0].id;
  }

  interface FlowSpec {
    orgId: string;
    definitionId: string;
    stageId: string;
    status: 'open' | 'won' | 'lost' | 'cancelled' | 'finished';
    responsible: string;
    createdAt: string;
    closedAt?: string;
    valueCents?: number | null;
    closeReasonId?: string | null;
    closeReasonKind?: 'loss' | 'cancel' | null;
    /** Ator do evento histórico closed (pode diferir do responsável atual). null = sem evento. */
    closedBy?: string | null;
    kind?: 'opportunity' | 'process';
    title: string;
  }

  async function flow(spec: FlowSpec): Promise<string> {
    const r = await admin.query(
      `INSERT INTO flows(organization_id, kind, definition_id, stage_id, title, status, responsible_user_id, created_by_user_id,
                         value_cents, closed_at, created_at, updated_at, close_reason_kind, close_reason_id)
       VALUES($1, $2, $3, $4, $5, $6, $7, $7, $8, $9, $10, $10, $11, $12) RETURNING id`,
      [spec.orgId, spec.kind ?? 'opportunity', spec.definitionId, spec.stageId, spec.title, spec.status, spec.responsible,
        spec.valueCents === undefined ? null : spec.valueCents, spec.closedAt ?? null, spec.createdAt,
        spec.closeReasonKind ?? null, spec.closeReasonId ?? null],
    );
    const id = r.rows[0].id;
    if (spec.closedBy !== null && spec.closedAt && spec.status !== 'open' && spec.status !== 'finished') {
      await admin.query(
        `INSERT INTO flow_timeline_events(organization_id, flow_id, actor_user_id, event_type, origin, to_stage_id, status, created_at)
         VALUES($1, $2, $3, 'closed', 'manual', $4, $5, $6)`,
        [spec.orgId, id, spec.closedBy ?? spec.responsible, spec.stageId, spec.status, spec.closedAt],
      );
    }
    return id;
  }

  async function flowsSeed() {
    const d = `${Date.now().toString(36)}`;
    // Oportunidade (A): funil de vendas e processo (não deve entrar em nenhum indicador de Vendas).
    defOpp = await definition(orgA, 'opportunity', `Funil Sintético ${d}`);
    defProc = await definition(orgA, 'process', `Processo Sintético ${d}`);
    stOpen = { opp: await stage(defOpp, orgA, 'open', 'opportunity', 1) };
    stOppTerminal = {
      won: await stage(defOpp, orgA, 'won', 'opportunity', 2),
      lost: await stage(defOpp, orgA, 'lost', 'opportunity', 3),
      cancelled: await stage(defOpp, orgA, 'cancelled', 'opportunity', 4),
    };
    stProc = { open: await stage(defProc, orgA, 'open', 'process', 1), finished: await stage(defProc, orgA, 'finished', 'process', 2) };
    reasonLoss = await closeReason(orgA, 'loss', `Perda sintética ${d}`);
    reasonCancel = await closeReason(orgA, 'cancel', `Cancelamento sintético ${d}`);

    // Equipe (grupo ativo) com A3 e o viewer de grupo: habilita visibilidade "group".
    equipeGroupId = (await admin.query(
      'INSERT INTO access_groups(organization_id, name, is_equipe, active) VALUES($1, $2, true, true) RETURNING id', [orgA, `Equipe Vendas ${d}`],
    )).rows[0].id;

    const perm = (orgId: string, name: string, perms: string[]) => customProfile(orgId, name, perms);
    const profileMine = await perm(orgA, 'Vendas mine', ['dashboard.view', 'dashboard.quick.view', 'dashboard.attendance.view', 'dashboard.sales.view', 'flow.view', 'flow.value.view']);
    const profileGlobal = await perm(orgA, 'Vendas equipe ampla', ['dashboard.view', 'dashboard.quick.view', 'dashboard.attendance.view', 'dashboard.sales.view', 'flow.view', 'flow.view_group', 'flow.value.view']);
    const profileGlobalNoValue = await perm(orgA, 'Vendas equipe ampla sem valor', ['dashboard.view', 'dashboard.quick.view', 'dashboard.attendance.view', 'dashboard.sales.view', 'flow.view', 'flow.view_group']);
    const profileGroup = await perm(orgA, 'Vendas grupo', ['dashboard.view', 'dashboard.quick.view', 'dashboard.attendance.view', 'dashboard.sales.view', 'flow.view', 'flow.view_group', 'flow.value.view']);
    const profileLegacyGlobal = await perm(orgA, 'Vendas concessão global legada', ['dashboard.view', 'dashboard.quick.view', 'dashboard.attendance.view', 'dashboard.sales.view', 'flow.view', 'flow.view_global']);
    const profileQuickOnly = await perm(orgA, 'Somente visão rápida', ['dashboard.view', 'dashboard.quick.view', 'flow.view', 'flow.view_global']);
    const profileNoDash = await perm(orgA, 'Sem dashboard', ['flow.view', 'flow.view_global', 'flow.value.view']);
    const profileNoFlow = await perm(orgA, 'Sem flow', ['dashboard.view', 'dashboard.quick.view', 'dashboard.attendance.view', 'dashboard.sales.view']);

    // A1 é também o viewer "Minhas": o mesmo usuário autenticado.
    actors.mine = await makeUser(orgA, slugA, profileMine, 'a1');
    agent.a1 = actors.mine.userId;
    agent.a2 = (await makeUser(orgA, slugA, profileMine, 'a2')).userId;
    agent.a3 = (await makeUser(orgA, slugA, profileMine, 'a3')).userId;
    agent.a4 = (await makeUser(orgA, slugA, profileMine, 'a4')).userId;
    actors.global = await makeUser(orgA, slugA, profileGlobal, 'global');
    actors.globalNoValue = await makeUser(orgA, slugA, profileGlobalNoValue, 'globalsv');
    actors.group = await makeUser(orgA, slugA, profileGroup, 'group');
    actors.legacyGlobal = await makeUser(orgA, slugA, profileLegacyGlobal, 'legacyglobal');
    actors.quickOnly = await makeUser(orgA, slugA, profileQuickOnly, 'quickonly');
    actors.noDash = await makeUser(orgA, slugA, profileNoDash, 'nodash');
    actors.noFlow = await makeUser(orgA, slugA, profileNoFlow, 'noflow');

    await admin.query('INSERT INTO group_members(organization_id, group_id, user_id) VALUES($1, $2, $3), ($1, $2, $4)',
      [orgA, equipeGroupId, actors.group.userId, agent.a3]);
    const equipeWideGroupId = (await admin.query(
      'INSERT INTO access_groups(organization_id, name, is_equipe, active) VALUES($1, $2, true, true) RETURNING id', [orgA, `Equipe Ampla Vendas ${d}`],
    )).rows[0].id;
    await admin.query('INSERT INTO group_members(organization_id, group_id, user_id) SELECT $1, $2, members.user_id FROM unnest($3::uuid[]) AS members(user_id)',
      [orgA, equipeWideGroupId, [agent.a1, agent.a2, agent.a3, agent.a4, actors.global.userId, actors.globalNoValue.userId]]);

    // Fixtures (todas as datas em UTC; período [2026-12-01, 2027-01-01)).
    const f = (o: Partial<FlowSpec> & { title: string; status: FlowSpec['status']; responsible: string; createdAt: string }) => {
      const status = o.status;
      const term = status === 'won' ? stOppTerminal.won : status === 'lost' ? stOppTerminal.lost : status === 'cancelled' ? stOppTerminal.cancelled : stOpen.opp;
      return flow({ orgId: orgA, definitionId: defOpp, stageId: term, ...o, status } as FlowSpec);
    };

    // F1: aberta, criada no período, R$ 1.000,00. Responsável A1.
    const f1 = await f({ title: 'Oportunidade F1', status: 'open', responsible: agent.a1, createdAt: '2026-12-02T10:00:00Z', valueCents: 100000 });
    // F2: criada antes do período, fechada ganha no período (ator A1 ≠ responsável A2). Valor com centavos: 1.234,56.
    const f2 = await f({ title: 'Oportunidade F2', status: 'won', responsible: agent.a2, createdAt: '2026-11-20T10:00:00Z', closedAt: '2026-12-05T12:00:00Z', valueCents: 123456, closedBy: agent.a1 });
    // F3: perdida no período, ator A2; criada no período.
    await f({ title: 'Oportunidade F3', status: 'lost', responsible: agent.a2, createdAt: '2026-12-03T10:00:00Z', closedAt: '2026-12-04T09:00:00Z', valueCents: 5000, closeReasonId: reasonLoss, closeReasonKind: 'loss', closedBy: agent.a2 });
    // F4: cancelada no período, sem valor (null ≠ zero), responsável A3.
    await f({ title: 'Oportunidade F4', status: 'cancelled', responsible: agent.a3, createdAt: '2026-12-06T10:00:00Z', closedAt: '2026-12-07T09:00:00Z', valueCents: null, closeReasonId: reasonCancel, closeReasonKind: 'cancel', closedBy: agent.a3 });
    // F5: criada e ganha antes do período: não entra em nenhum indicador do período.
    await f({ title: 'Oportunidade F5', status: 'won', responsible: agent.a1, createdAt: '2026-11-01T10:00:00Z', closedAt: '2026-11-30T10:00:00Z', valueCents: 999, closedBy: agent.a1 });
    // F6: criada no período, ganha no período com 1 centavo; ator A2 por atribuição direta de A1 (ver mine).
    const f6 = await f({ title: 'Oportunidade F6', status: 'won', responsible: agent.a2, createdAt: '2026-12-08T10:00:00Z', closedAt: '2026-12-09T10:00:00Z', valueCents: 1, closedBy: agent.a2 });
    // F7: aberta, criada no período, sem valor, responsável A3.
    await f({ title: 'Oportunidade F7', status: 'open', responsible: agent.a3, createdAt: '2026-12-10T10:00:00Z', valueCents: null });
    // F8: criada no período e ganha no último instante do período (23:59:59.999), R$ 777,00, ator A2.
    await f({ title: 'Oportunidade F8', status: 'won', responsible: agent.a1, createdAt: '2026-12-01T00:00:00Z', closedAt: '2026-12-31T23:59:59.999Z', valueCents: 77700, closedBy: agent.a2 });
    // F9: criada no período, ganha exatamente em TO (exclusivo): não entra em fechadas nem no ranking. Valor grande: R$ 100.000,00.
    await f({ title: 'Oportunidade F9', status: 'won', responsible: agent.a2, createdAt: '2026-12-02T10:00:00Z', closedAt: TO, valueCents: 10000000, closedBy: agent.a2 });
    // F11: ganha no período com valor zero (zero é valor, não ausência), ator A3.
    await f({ title: 'Oportunidade F11', status: 'won', responsible: agent.a3, createdAt: '2026-12-04T10:00:00Z', closedAt: '2026-12-12T10:00:00Z', valueCents: 0, closedBy: agent.a3 });
    // F12: ganha no período sem evento histórico de fechamento (legado): entra nos indicadores, fora do ranking.
    await f({ title: 'Oportunidade F12', status: 'won', responsible: agent.a1, createdAt: '2026-12-11T10:00:00Z', closedAt: '2026-12-13T10:00:00Z', valueCents: 5000, closedBy: null });
    // F14: ganha no período, sem valor, responsável A4, ator A4, atribuída ao grupo Equipe (visível ao viewer de grupo).
    const f14 = await f({ title: 'Oportunidade F14', status: 'won', responsible: agent.a4, createdAt: '2026-12-05T10:00:00Z', closedAt: '2026-12-14T10:00:00Z', valueCents: null, closedBy: agent.a4 });
    await admin.query('INSERT INTO flow_assignments(organization_id, flow_id, group_id) VALUES($1, $2, $3)', [orgA, f14, equipeGroupId]);
    // F6 atribuída diretamente a A1: visível para A1 na visão "Minhas" mesmo sem ser responsável.
    await admin.query('INSERT INTO flow_assignments(organization_id, flow_id, user_id) VALUES($1, $2, $3)', [orgA, f6, agent.a1]);

    // Processo: criado no período. Não é oportunidade; não entra em Vendas.
    await flow({ orgId: orgA, kind: 'process', definitionId: defProc, stageId: stProc.open, title: 'Processo sintético', status: 'open', responsible: agent.a1, createdAt: '2026-12-02T11:00:00Z', valueCents: null, closedBy: null });

    // Tenant B: oportunidade ganha de valor enorme no mesmo período. Não pode aparecer em A.
    defOppB = await definition(orgB, 'opportunity', `Funil Sintético B ${d}`);
    await stage(defOppB, orgB, 'open', 'opportunity', 1);
    stWonB = await stage(defOppB, orgB, 'won', 'opportunity', 2);
    const profileB = await customProfile(orgB, 'Vendas B', ['dashboard.view', 'dashboard.quick.view', 'dashboard.attendance.view', 'dashboard.sales.view', 'flow.view', 'flow.view_global', 'flow.value.view']);
    userB = (await makeUser(orgB, slugB, profileB, 'tenantb')).userId;
    await flow({ orgId: orgB, definitionId: defOppB, stageId: stWonB, title: 'Oportunidade Tenant B', status: 'won', responsible: userB, createdAt: '2026-12-05T10:00:00Z', closedAt: '2026-12-06T10:00:00Z', valueCents: 99999999999, closedBy: userB });
  }

  before(async () => {
    // Exercita o caminho de cálculo atrás do gate; proposal-permissions.test.mjs cobre o bloqueio real.
    PERMISSION_CATALOG['flow.value.view'].grantable = true;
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
    slugA = `dsbs-a-${stamp}`;
    slugB = `dsbs-b-${stamp}`;
    slugS = `dsbs-s-${stamp}`;
    orgA = await makeOrg(slugA, 'negocios');
    orgB = await makeOrg(slugB, 'negocios');
    orgS = await makeOrg(slugS, 'saude');
    await flowsSeed();
    // Saúde com todas as permissões relevantes: continua 404.
    const profileS = await customProfile(orgS, 'Vendas saúde', ['dashboard.view', 'dashboard.quick.view', 'dashboard.attendance.view', 'dashboard.sales.view', 'flow.view', 'flow.view_global', 'flow.value.view']);
    actors.saude = await makeUser(orgS, slugS, profileS, 'saude');
  });

  after(async () => {
    if (app) await app.close();
    if (pool) await pool.end();
    if (admin) await admin.end();
    PERMISSION_CATALOG['flow.value.view'].grantable = originalValueViewGrantability;
  });

  describe('autorização e gates', () => {
    it('sem sessão responde 401 em indicadores e ranking', async () => {
      assert.equal((await api(null, SALES)).statusCode, 401);
      assert.equal((await api(null, RANK())).statusCode, 401);
    });

    it('org de Saúde responde 404 mesmo com dashboard.view e flow.view', async () => {
      assert.equal((await api(actors.saude, SALES)).statusCode, 404);
      assert.equal((await api(actors.saude, RANK())).statusCode, 404);
    });

    it('sem dashboard.view responde 403 (com flow.view e flow.value.view)', async () => {
      assert.equal((await api(actors.noDash, SALES)).statusCode, 403);
      assert.equal((await api(actors.noDash, RANK())).statusCode, 403);
    });

    it('sem flow.view responde 403 (com dashboard.view)', async () => {
      assert.equal((await api(actors.noFlow, SALES)).statusCode, 403);
      assert.equal((await api(actors.noFlow, RANK())).statusCode, 403);
    });

    it('acesso à Visão rápida mantém o resumo, mas não libera ranking da página Vendas', async () => {
      assert.equal((await api(actors.quickOnly, SALES)).statusCode, 200);
      assert.equal((await api(actors.quickOnly, RANK())).statusCode, 403);
    });

    it('flow.view_global legado não amplia o escopo do Dashboard além de Minhas', async () => {
      const body = await ok(actors.legacyGlobal, SALES);
      assert.deepEqual(body.indicators.opportunities, { generated: 0, won: 0, lost: 0, cancelled: 0, lostOrCancelled: 0 });
      assert.equal('revenue' in body.indicators, false);
    });

    it('validação de período e paginação responde 400', async () => {
      assert.equal((await api(actors.global, '/api/dashboards/sales')).statusCode, 400);
      assert.equal((await api(actors.global, `/api/dashboards/sales?from=${TO}&to=${FROM}`)).statusCode, 400);
      assert.equal((await api(actors.global, `/api/dashboards/sales?from=2026-12-01&to=2027-01-01`)).statusCode, 400);
      assert.equal((await api(actors.global, RANK('&limit=0'))).statusCode, 400);
      assert.equal((await api(actors.global, RANK('&limit=101'))).statusCode, 400);
      assert.equal((await api(actors.global, RANK('&offset=10001'))).statusCode, 400);
      assert.equal((await api(actors.global, RANK('&limit=abc'))).statusCode, 400);
    });
  });

  describe('indicadores de oportunidades (DSB-05)', () => {
    it('equipe ampla com flow.value.view: contagens, centavos exatos e perdidas+canceladas', async () => {
      const body = await ok(actors.global, SALES);
      const o = body.indicators.opportunities;
      assert.deepEqual(o, { generated: 10, won: 6, lost: 1, cancelled: 1, lostOrCancelled: 2 });
      // Geradas no período (10): soma dos valores em centavos, sem perda, exceto os sem valor (null).
      assert.equal(body.indicators.revenue.generatedCents, 10187701);
      assert.equal(body.indicators.revenue.generatedWithoutValue, 3);
      // Fechadas: F2 123456 + F6 1 + F8 77700 + F11 0 + F12 5000 + F14 (sem valor) → 206157.
      assert.equal(body.indicators.revenue.closedCents, 206157);
      assert.equal(body.indicators.revenue.closedWithoutValue, 1);
      assert.equal(body.attribution.wonWithoutActor, 1);
    });

    it('listas inteligentes permanecem indisponíveis e nunca são zero', async () => {
      const body = await ok(actors.global, SALES);
      assert.equal(body.indicators.listConversion.status, 'unavailable');
      assert.match(body.indicators.listConversion.reason, /LST-11/);
      assert.equal(body.indicators.listRevenue.status, 'unavailable');
      assert.equal('value' in body.indicators.listConversion, false);
    });

    it('sem flow.value.view: chaves monetárias omitidas (não zero, não null) e contagens preservadas', async () => {
      const body = await ok(actors.globalNoValue, SALES);
      assert.deepEqual(body.indicators.opportunities, { generated: 10, won: 6, lost: 1, cancelled: 1, lostOrCancelled: 2 });
      assert.equal('revenue' in body.indicators, false);
      assert.equal('listRevenue' in body.indicators, false);
      assert.equal(JSON.stringify(body).includes('10187701'), false);
      assert.equal(JSON.stringify(body).includes('206157'), false);
    });

    it('visão Minhas (flow.view sem _group/_global): só flows responsáveis ou atribuídos ao ator', async () => {
      const body = await ok(actors.mine, SALES);
      // A1 responsável por F1, F8, F12; atribuído diretamente a F6. Geradas no período: F1, F6, F8, F12.
      assert.deepEqual(body.indicators.opportunities, { generated: 4, won: 3, lost: 0, cancelled: 0, lostOrCancelled: 0 });
      assert.equal(body.indicators.revenue.generatedCents, 182701);
      assert.equal(body.indicators.revenue.closedCents, 82701);
      assert.equal(body.attribution.wonWithoutActor, 1);
    });

    it('visão do grupo (Equipe): inclui responsável do mesmo grupo e atribuição ao grupo', async () => {
      const body = await ok(actors.group, SALES);
      // Visíveis: F4 (A3), F7 (A3), F11 (A3), F14 (atribuída ao grupo). Geradas no período: F4, F7, F11, F14.
      assert.deepEqual(body.indicators.opportunities, { generated: 4, won: 2, lost: 0, cancelled: 1, lostOrCancelled: 1 });
      assert.equal(body.indicators.revenue.generatedCents, 0);
      assert.equal(body.indicators.revenue.generatedWithoutValue, 3);
      assert.equal(body.indicators.revenue.closedWithoutValue, 1);
    });

    it('equipe ampla: oportunidade de outra organização não aparece', async () => {
      const body = await ok(actors.global, SALES);
      assert.equal(JSON.stringify(body).includes('99999999999'), false);
      assert.equal(body.indicators.revenue.closedCents < 99999999999, true);
    });

    it('período sem dados responde zeros reais (inclusive valores), sem erro', async () => {
      const res = await api(actors.global, '/api/dashboards/sales?from=2025-01-01T00:00:00Z&to=2025-02-01T00:00:00Z');
      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.deepEqual(body.indicators.opportunities, { generated: 0, won: 0, lost: 0, cancelled: 0, lostOrCancelled: 0 });
      assert.equal(body.indicators.revenue.generatedCents, 0);
      assert.equal(body.indicators.revenue.closedCents, 0);
      assert.equal(body.attribution.wonWithoutActor, 0);
    });

    it('from inclusivo e to exclusivo: fechamento em TO não entra; fechamento em 23:59:59.999 entra', async () => {
      const body = await ok(actors.global, SALES);
      // F9 é ganha exatamente em TO e não conta; F8 é ganha em 23:59:59.999 e conta. Ganhas: 6, não 7.
      assert.equal(body.indicators.opportunities.won, 6);
    });
  });

  describe('ranking de fechamentos por agente (DSB-06)', () => {
    it('com flow.value.view: ordenado por valor total, NULLS LAST, depois quantidade e nome; ator histórico, não responsável', async () => {
      const body = await ok(actors.global, RANK());
      assert.equal(body.orderedBy, 'valueCents');
      assert.deepEqual(body.items, [
        { agentId: agent.a1, agentName: 'Agente Sintético a1', count: 1, valueCents: 123456 },
        { agentId: agent.a2, agentName: 'Agente Sintético a2', count: 2, valueCents: 77701 },
        { agentId: agent.a3, agentName: 'Agente Sintético a3', count: 1, valueCents: 0 },
        { agentId: agent.a4, agentName: 'Agente Sintético a4', count: 1, valueCents: null },
      ]);
      assert.deepEqual(body.page, { limit: 25, offset: 0, hasMore: false, nextOffset: null });
    });

    it('sem flow.value.view: ordenado por quantidade, depois nome; sem campo de valor', async () => {
      const body = await ok(actors.globalNoValue, RANK());
      assert.equal(body.orderedBy, 'count');
      assert.deepEqual(body.items, [
        { agentId: agent.a2, agentName: 'Agente Sintético a2', count: 2 },
        { agentId: agent.a1, agentName: 'Agente Sintético a1', count: 1 },
        { agentId: agent.a3, agentName: 'Agente Sintético a3', count: 1 },
        { agentId: agent.a4, agentName: 'Agente Sintético a4', count: 1 },
      ]);
      assert.equal(JSON.stringify(body).includes('valueCents'), false);
    });

    it('paginação: páginas de 1 item cobrem a lista sem duplicar nem omitir, com nextOffset', async () => {
      const seen: string[] = [];
      let offset = 0;
      for (let guard = 0; guard < 10; guard++) {
        const body = await ok(actors.global, RANK(`&limit=1&offset=${offset}`));
        assert.equal(body.items.length, 1);
        seen.push(body.items[0].agentId);
        if (!body.page.hasMore) {
          assert.equal(body.page.nextOffset, null);
          break;
        }
        assert.equal(body.page.nextOffset, offset + 1);
        offset = body.page.nextOffset;
      }
      assert.deepEqual(seen, [agent.a1, agent.a2, agent.a3, agent.a4]);
    });

    it('top 10 é prefixo da página completa (mesma ordenação)', async () => {
      const top = await ok(actors.global, RANK('&limit=10'));
      const full = await ok(actors.global, RANK('&limit=25'));
      assert.deepEqual(top.items, full.items.slice(0, 10));
    });

    it('visibilidade do ranking segue Flows: grupo só vê fechamentos de flows visíveis', async () => {
      const body = await ok(actors.group, RANK());
      // Visíveis com ator: F11 (A3, valor 0) e F14 (A4, sem valor). F2, F6, F8 ficam de fora.
      assert.deepEqual(body.items, [
        { agentId: agent.a3, agentName: 'Agente Sintético a3', count: 1, valueCents: 0 },
        { agentId: agent.a4, agentName: 'Agente Sintético a4', count: 1, valueCents: null },
      ]);
    });

    it('visão Minhas de A1 não revela fechamentos de flows fora da sua visibilidade', async () => {
      const body = await ok(actors.mine, RANK());
      // Visíveis fechados com ator: F6 e F8 (ator A2). F12 não tem ator; F2 não é visível.
      assert.deepEqual(body.items, [{ agentId: agent.a2, agentName: 'Agente Sintético a2', count: 2, valueCents: 77701 }]);
    });

    it('período sem dados responde lista vazia', async () => {
      const body = await ok(actors.global, '/api/dashboards/sales/rankings?from=2025-01-01T00:00:00Z&to=2025-02-01T00:00:00Z');
      assert.deepEqual(body.items, []);
      assert.equal(body.page.hasMore, false);
    });

    it('processos e tenant B não entram no ranking', async () => {
      const body = await ok(actors.global, RANK());
      assert.equal(body.items.some((i: { agentId: string }) => i.agentId === userB), false);
      assert.equal(body.items.length, 4);
    });
  });
});
