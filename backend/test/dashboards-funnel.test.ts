/**
 * Testes focais DSB-07/08: Dashboard Business · Vendas · funil por faixas de 10% (quantidade e valor).
 * Requer DATABASE_URL (privilegiado, para fixtures) e DATABASE_APP_URL (papel doctorsale_app, usado pela app).
 * Dados sintéticos apenas. Fixtures inseridos por SQL com datas controladas. Período de teste: [2026-12-01, 2027-01-01).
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
import { funnelBands } from '../src/dashboards.js';

const PASSWORD = `senha-${randomBytes(12).toString('hex')}`;
const FROM = '2026-12-01T00:00:00.000Z';
const TO = '2027-01-01T00:00:00.000Z';
const FUNNEL = (extra = '') => `/api/dashboards/sales/funnel?from=${FROM}&to=${TO}${extra}`;
const BANDS = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100];

interface Actor { cookie: string; userId: string; label: string }
interface Band { percent: number; count: number; valueCents?: number; withoutValueCount?: number }
interface Legend { count: number; valueCents?: number; withoutValueCount?: number }
interface FunnelBody {
  mode: 'count' | 'value';
  definitionId: string | null;
  funnels: Array<{ id: string; name: string; active: boolean }>;
  bands: Band[];
  legend: { lost: Legend; cancelled: Legend };
}

/** Procura recursivamente chaves monetárias em um corpo de resposta. */
function monetaryKeys(value: unknown, path = ''): string[] {
  if (value === null || typeof value !== 'object') return [];
  const found: string[] = [];
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    const p = path ? `${path}.${k}` : k;
    if (/cents|value|revenue|receita|valor/i.test(k)) found.push(p);
    found.push(...monetaryKeys(v, p));
  }
  return found;
}

describe('funnelBands (função pura)', () => {
  it('faixa inclui valor igual ao limite e abaixo dele: 40% entra em 40%, 30%, 20% e 10%', () => {
    const { bands } = funnelBands([{ status: 'open', percent: 40, count: 1 }], false);
    const hit = bands.filter((b) => b.count === 1).map((b) => b.percent);
    assert.deepEqual(hit, [10, 20, 30, 40]);
  });

  it('ganhas a 100% entram em todas as faixas 10–100', () => {
    const { bands } = funnelBands([{ status: 'won', percent: 100, count: 2 }], false);
    assert.deepEqual(bands.map((b) => [b.percent, b.count]), BANDS.map((p) => [p, 2]));
  });

  it('ganhas seguem a comparação percent >= faixa, como as abertas', () => {
    const { bands } = funnelBands([{ status: 'won', percent: 40, count: 1 }], false);
    assert.deepEqual(bands.filter((b) => b.count > 0).map((b) => b.percent), [10, 20, 30, 40]);
  });

  it('abertas a 100% entram em todas as faixas', () => {
    const { bands } = funnelBands([{ status: 'open', percent: 100, count: 1 }], false);
    assert.ok(bands.every((b) => b.count === 1));
  });

  it('perdidas e canceladas ficam fora das faixas e na legenda', () => {
    const rows = [
      { status: 'lost' as const, percent: 0, count: 2 },
      { status: 'cancelled' as const, percent: 0, count: 1 },
    ];
    const { bands, legend } = funnelBands(rows, false);
    assert.ok(bands.every((b) => b.count === 0));
    assert.deepEqual(legend, { lost: { count: 2 }, cancelled: { count: 1 } });
  });

  it('sem valor, as chaves monetárias não existem (não são zero)', () => {
    const { bands, legend } = funnelBands([{ status: 'open', percent: 50, count: 1, valueCents: 500, withoutValueCount: 0 }], false);
    assert.deepEqual(Object.keys(bands[0]), ['percent', 'count']);
    assert.deepEqual(Object.keys(legend.lost), ['count']);
  });

  it('com valor, soma centavos e separa valores nulos', () => {
    const rows = [
      { status: 'open' as const, percent: 60, count: 2, valueCents: 1500, withoutValueCount: 1 },
      { status: 'won' as const, percent: 100, count: 1, valueCents: 9000, withoutValueCount: 0 },
    ];
    const { bands } = funnelBands(rows, true);
    // Abertas em 60 (2, 1.500 e um sem valor) + ganha a 100 (9.000): a ganha entra na faixa 60.
    assert.deepEqual(bands[5], { percent: 60, count: 3, valueCents: 10500, withoutValueCount: 1 });
    assert.deepEqual(bands[9], { percent: 100, count: 1, valueCents: 9000, withoutValueCount: 0 });
  });
});

describe('DSB-07/08: funil de oportunidades por faixas de 10%', () => {
  let app: FastifyInstance;
  let pool: pg.Pool;
  let admin: pg.Pool;
  let orgA: string;
  let orgB: string;
  let orgS: string;
  let slugA: string;
  let slugB: string;
  let slugS: string;
  let defX: string;
  let defY: string;
  let defProc: string;
  let defOtherTenant: string;
  let equipeGroupId = '';
  const agent: Record<'a1' | 'a2' | 'a3' | 'a4', string> = { a1: '', a2: '', a3: '', a4: '' };
  const actors: Record<string, Actor> = {};
  const originalValueViewGrantability = PERMISSION_CATALOG['flow.value.view'].grantable;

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

  async function get(actor: Actor | null, url: string) {
    return app.inject({ method: 'GET', url, cookies: actor ? { ds_session: actor.cookie } : undefined });
  }

  async function body(actor: Actor, url: string): Promise<FunnelBody> {
    const res = await get(actor, url);
    assert.equal(res.statusCode, 200, `GET ${url} (${actor.label}) → ${res.statusCode} ${res.body}`);
    return res.json() as FunnelBody;
  }

  /** Faixa → contagem, para comparar por forma completa. */
  const countsOf = (b: FunnelBody) => b.bands.map((x) => x.count);

  async function definition(orgId: string, kind: 'opportunity' | 'process', name: string): Promise<string> {
    const r = await admin.query('INSERT INTO flow_definitions(organization_id, kind, name, active) VALUES($1, $2, $3, true) RETURNING id', [orgId, kind, name]);
    return r.rows[0].id;
  }

  async function stage(definitionId: string, orgId: string, role: string, percent: number, position: number, kind: 'opportunity' | 'process' = 'opportunity'): Promise<string> {
    const r = await admin.query(
      `INSERT INTO flow_stages(organization_id, definition_id, definition_kind, name, position, percent, role, active)
       VALUES($1, $2, $3, $4, $5, $6, $7, true) RETURNING id`,
      [orgId, definitionId, kind, `Etapa ${role} ${percent} ${position}`, position, percent, role],
    );
    return r.rows[0].id;
  }

  async function closeReason(orgId: string, kind: 'loss' | 'cancel', name: string): Promise<string> {
    const r = await admin.query('INSERT INTO flow_close_reasons(organization_id, kind, name) VALUES($1, $2, $3) RETURNING id', [orgId, kind, name]);
    return r.rows[0].id;
  }

  interface Spec {
    definitionId: string;
    stageId: string;
    status: 'open' | 'won' | 'lost' | 'cancelled';
    responsible: string;
    createdAt: string;
    closedAt?: string;
    valueCents: number | null;
    closeReasonId?: string;
    closeReasonKind?: 'loss' | 'cancel';
    kind?: 'opportunity' | 'process';
    title: string;
  }

  async function flow(orgId: string, s: Spec): Promise<string> {
    const r = await admin.query(
      `INSERT INTO flows(organization_id, kind, definition_id, stage_id, title, status, responsible_user_id, created_by_user_id,
                         value_cents, closed_at, created_at, updated_at, close_reason_kind, close_reason_id)
       VALUES($1, $2, $3, $4, $5, $6, $7, $7, $8, $9, $10, $10, $11, $12) RETURNING id`,
      [orgId, s.kind ?? 'opportunity', s.definitionId, s.stageId, s.title, s.status, s.responsible, s.valueCents,
        s.closedAt ?? null, s.createdAt, s.closeReasonKind ?? null, s.closeReasonId ?? null],
    );
    return r.rows[0].id;
  }

  before(async () => {
    // Exercita o cálculo monetário atrás do gate; o teste E2E cobre o bloqueio efetivo.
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
    slugA = `dsbf-a-${stamp}`;
    slugB = `dsbf-b-${stamp}`;
    slugS = `dsbf-s-${stamp}`;
    orgA = await makeOrg(slugA, 'negocios');
    orgB = await makeOrg(slugB, 'negocios');
    orgS = await makeOrg(slugS, 'saude');

    // Funil X: abertas em 10, 40, 40 (uma sem valor), 70, 100; ganha; perdida; cancelada.
    defX = await definition(orgA, 'opportunity', `Funil Sintético X ${stamp}`);
    const xOpen10 = await stage(defX, orgA, 'open', 10, 1);
    const xOpen40 = await stage(defX, orgA, 'open', 40, 2);
    const xOpen70 = await stage(defX, orgA, 'open', 70, 3);
    const xOpen100 = await stage(defX, orgA, 'open', 100, 4);
    const xWon = await stage(defX, orgA, 'won', 100, 5);
    const xLost = await stage(defX, orgA, 'lost', 0, 6);
    const xCancelled = await stage(defX, orgA, 'cancelled', 0, 7);

    // Funil Y: aberta em 25, ganha, perdida (sem valor).
    defY = await definition(orgA, 'opportunity', `Funil Sintético Y ${stamp}`);
    const yOpen25 = await stage(defY, orgA, 'open', 25, 1);
    const yWon = await stage(defY, orgA, 'won', 100, 2);
    const yLost = await stage(defY, orgA, 'lost', 0, 3);

    // Processo (não é oportunidade): nunca entra no funil.
    defProc = await definition(orgA, 'process', `Processo Sintético ${stamp}`);
    const pOpen = await stage(defProc, orgA, 'open', 50, 1, 'process');

    defOtherTenant = await definition(orgB, 'opportunity', `Funil Sintético B ${stamp}`);
    const bOpen100 = await stage(defOtherTenant, orgB, 'open', 100, 1);

    const profMine = await customProfile(orgA, 'Funil mine', ['dashboard.view', 'dashboard.quick.view', 'dashboard.attendance.view', 'dashboard.sales.view', 'flow.view', 'flow.value.view']);
    const profGlobal = await customProfile(orgA, 'Funil equipe ampla', ['dashboard.view', 'dashboard.quick.view', 'dashboard.attendance.view', 'dashboard.sales.view', 'flow.view', 'flow.view_group', 'flow.value.view']);
    const profGlobalNoValue = await customProfile(orgA, 'Funil equipe ampla sem valor', ['dashboard.view', 'dashboard.quick.view', 'dashboard.attendance.view', 'dashboard.sales.view', 'flow.view', 'flow.view_group']);
    const profGroup = await customProfile(orgA, 'Funil grupo', ['dashboard.view', 'dashboard.quick.view', 'dashboard.attendance.view', 'dashboard.sales.view', 'flow.view', 'flow.view_group', 'flow.value.view']);
    const profLegacyGlobal = await customProfile(orgA, 'Funil concessão global legada', ['dashboard.view', 'dashboard.quick.view', 'dashboard.attendance.view', 'dashboard.sales.view', 'flow.view', 'flow.view_global']);
    const profNoDash = await customProfile(orgA, 'Funil sem dashboard', ['flow.view', 'flow.view_global', 'flow.value.view']);
    const profNoFlow = await customProfile(orgA, 'Funil sem flow', ['dashboard.view', 'dashboard.quick.view', 'dashboard.attendance.view', 'dashboard.sales.view']);
    const profB = await customProfile(orgB, 'Funil B global', ['dashboard.view', 'dashboard.quick.view', 'dashboard.attendance.view', 'dashboard.sales.view', 'flow.view', 'flow.view_global', 'flow.value.view']);
    const profSaude = await customProfile(orgS, 'Funil saúde', ['dashboard.view', 'dashboard.quick.view', 'dashboard.attendance.view', 'dashboard.sales.view', 'flow.view', 'flow.view_global', 'flow.value.view']);

    actors.mine = await makeUser(orgA, slugA, profMine, 'a1');
    agent.a1 = actors.mine.userId;
    agent.a2 = (await makeUser(orgA, slugA, profMine, 'a2')).userId;
    agent.a3 = (await makeUser(orgA, slugA, profMine, 'a3')).userId;
    agent.a4 = (await makeUser(orgA, slugA, profMine, 'a4')).userId;
    actors.global = await makeUser(orgA, slugA, profGlobal, 'global');
    actors.globalNoValue = await makeUser(orgA, slugA, profGlobalNoValue, 'globalsv');
    actors.group = await makeUser(orgA, slugA, profGroup, 'group');
    actors.legacyGlobal = await makeUser(orgA, slugA, profLegacyGlobal, 'legacyglobal');
    actors.noDash = await makeUser(orgA, slugA, profNoDash, 'nodash');
    actors.noFlow = await makeUser(orgA, slugA, profNoFlow, 'noflow');
    actors.tenantB = await makeUser(orgB, slugB, profB, 'tenantb');
    actors.saude = await makeUser(orgS, slugS, profSaude, 'saude');

    // Equipe ativa com A3 e o viewer de grupo: habilita visibilidade "group".
    equipeGroupId = (await admin.query(
      'INSERT INTO access_groups(organization_id, name, is_equipe, active) VALUES($1, $2, true, true) RETURNING id', [orgA, `Equipe Funil ${stamp}`],
    )).rows[0].id;
    await admin.query('INSERT INTO group_members(organization_id, group_id, user_id) VALUES($1, $2, $3), ($1, $2, $4)',
      [orgA, equipeGroupId, actors.group.userId, agent.a3]);
    const equipeWideGroupId = (await admin.query(
      'INSERT INTO access_groups(organization_id, name, is_equipe, active) VALUES($1, $2, true, true) RETURNING id', [orgA, `Equipe Ampla Funil ${stamp}`],
    )).rows[0].id;
    await admin.query('INSERT INTO group_members(organization_id, group_id, user_id) SELECT $1, $2, members.user_id FROM unnest($3::uuid[]) AS members(user_id)',
      [orgA, equipeWideGroupId, [agent.a1, agent.a2, agent.a3, agent.a4, actors.global.userId, actors.globalNoValue.userId]]);

    const reasonLoss = await closeReason(orgA, 'loss', `Perda sintética ${stamp}`);
    const reasonCancel = await closeReason(orgA, 'cancel', `Cancelamento sintético ${stamp}`);
    const at = '2026-12-02T10:00:00Z';
    const won = '2026-12-05T10:00:00Z';

    // X em aberto (criadas no período).
    await flow(orgA, { definitionId: defX, stageId: xOpen10, status: 'open', responsible: agent.a1, createdAt: at, valueCents: 1000, title: 'Oportunidade X10' });
    await flow(orgA, { definitionId: defX, stageId: xOpen40, status: 'open', responsible: agent.a1, createdAt: at, valueCents: 2000, title: 'Oportunidade X40 com valor' });
    await flow(orgA, { definitionId: defX, stageId: xOpen40, status: 'open', responsible: agent.a2, createdAt: at, valueCents: null, title: 'Oportunidade X40 sem valor' });
    await flow(orgA, { definitionId: defX, stageId: xOpen70, status: 'open', responsible: agent.a3, createdAt: at, valueCents: 3000, title: 'Oportunidade X70' });
    const x100 = await flow(orgA, { definitionId: defX, stageId: xOpen100, status: 'open', responsible: agent.a2, createdAt: at, valueCents: 4000, title: 'Oportunidade X100' });
    await flow(orgA, { definitionId: defX, stageId: xWon, status: 'won', responsible: agent.a2, createdAt: at, closedAt: won, valueCents: 5000, title: 'Oportunidade X ganha' });
    await flow(orgA, { definitionId: defX, stageId: xLost, status: 'lost', responsible: agent.a4, createdAt: at, closedAt: won, valueCents: 600, closeReasonId: reasonLoss, closeReasonKind: 'loss', title: 'Oportunidade X perdida' });
    await flow(orgA, { definitionId: defX, stageId: xCancelled, status: 'cancelled', responsible: agent.a2, createdAt: at, closedAt: won, valueCents: 700, closeReasonId: reasonCancel, closeReasonKind: 'cancel', title: 'Oportunidade X cancelada' });

    // Y: aberta em 25 (atribuída diretamente ao A1), ganha, perdida sem valor.
    const y25 = await flow(orgA, { definitionId: defY, stageId: yOpen25, status: 'open', responsible: agent.a2, createdAt: at, valueCents: 10000, title: 'Oportunidade Y25' });
    await admin.query('INSERT INTO flow_assignments(organization_id, flow_id, user_id) VALUES($1, $2, $3)', [orgA, y25, agent.a1]);
    await flow(orgA, { definitionId: defY, stageId: yWon, status: 'won', responsible: agent.a2, createdAt: at, closedAt: won, valueCents: 20000, title: 'Oportunidade Y ganha' });
    await flow(orgA, { definitionId: defY, stageId: yLost, status: 'lost', responsible: agent.a2, createdAt: at, closedAt: won, valueCents: null, closeReasonId: reasonLoss, closeReasonKind: 'loss', title: 'Oportunidade Y perdida' });

    // Fora do período, processo e tenant B: não podem alterar nenhuma contagem de A.
    await flow(orgA, { definitionId: defX, stageId: xOpen100, status: 'open', responsible: agent.a1, createdAt: '2026-11-20T10:00:00Z', valueCents: 99999, title: 'Antes do período' });
    await flow(orgA, { kind: 'process', definitionId: defProc, stageId: pOpen, status: 'open', responsible: agent.a1, createdAt: at, valueCents: null, title: 'Processo sintético' });
    await flow(orgB, { definitionId: defOtherTenant, stageId: bOpen100, status: 'open', responsible: actors.tenantB.userId, createdAt: at, valueCents: 77777, title: 'Oportunidade do tenant B' });

    // X100 é atribuída ao grupo Equipe (visível ao viewer de grupo mesmo com responsável A2, fora da Equipe).
    await admin.query('INSERT INTO flow_assignments(organization_id, flow_id, group_id) VALUES($1, $2, $3)', [orgA, x100, equipeGroupId]);
  });

  after(async () => {
    if (app) await app.close();
    if (pool) await pool.end();
    if (admin) await admin.end();
    PERMISSION_CATALOG['flow.value.view'].grantable = originalValueViewGrantability;
  });

  describe('autorização e gates', () => {
    it('sem sessão responde 401', async () => {
      assert.equal((await get(null, FUNNEL())).statusCode, 401);
    });

    it('org de Saúde responde 404 mesmo com todas as permissões', async () => {
      assert.equal((await get(actors.saude, FUNNEL())).statusCode, 404);
    });

    it('sem dashboard.view responde 403', async () => {
      assert.equal((await get(actors.noDash, FUNNEL())).statusCode, 403);
    });

    it('sem flow.view responde 403', async () => {
      assert.equal((await get(actors.noFlow, FUNNEL())).statusCode, 403);
    });

    it('flow.view_global legado não amplia o funil além de Minhas', async () => {
      const data = await body(actors.legacyGlobal, FUNNEL());
      assert.ok(data.bands.every((band) => band.count === 0));
      assert.deepEqual(data.legend, { lost: { count: 0 }, cancelled: { count: 0 } });
    });

    it('mode=value sem flow.value.view responde 403 (não devolve valores parciais)', async () => {
      assert.equal((await get(actors.globalNoValue, FUNNEL('&mode=value'))).statusCode, 403);
    });

    it('sem flow.value.view, mode=count não contém nenhuma chave monetária', async () => {
      const data = await body(actors.globalNoValue, FUNNEL());
      assert.deepEqual(monetaryKeys(data), []);
      assert.equal(data.bands.length, 10);
      assert.equal(data.bands[0].count, 8);
    });

    it('validação: mode, definitionId e período respondem 400', async () => {
      assert.equal((await get(actors.global, FUNNEL('&mode=receita'))).statusCode, 400);
      assert.equal((await get(actors.global, FUNNEL('&definitionId=nao-uuid'))).statusCode, 400);
      assert.equal((await get(actors.global, `/api/dashboards/sales/funnel?from=${TO}&to=${FROM}`)).statusCode, 400);
    });
  });

  describe('faixas, legenda e consolidação (equipe ampla)', () => {
    it('faixas de 10% com contagem consolidada de todos os funis', async () => {
      const data = await body(actors.global, FUNNEL());
      assert.equal(data.mode, 'count');
      assert.equal(data.definitionId, null);
      assert.deepEqual(data.bands.map((b) => b.percent), BANDS);
      // status IN (open, won) AND evolução >= faixa. Ganhas (2, a 100%) entram em todas as faixas. Y25 conta em 10 e 20, não em 30.
      assert.deepEqual(countsOf(data), [8, 7, 6, 6, 4, 4, 4, 3, 3, 3]);
    });

    it('limite de faixa: 40% entra em 40% e abaixo, não em 50%', async () => {
      const data = await body(actors.global, FUNNEL());
      const at = (p: number) => data.bands.find((b) => b.percent === p)!.count;
      assert.equal(at(40), 6);
      assert.equal(at(30), 6);
      assert.equal(at(50), 4);
    });

    it('ganhas a 100% aparecem em todas as faixas, inclusive 10% e 90%', async () => {
      const data = await body(actors.global, FUNNEL());
      assert.equal(data.bands.find((b) => b.percent === 10)!.count, 8);
      assert.equal(data.bands.find((b) => b.percent === 90)!.count, 3);
      assert.equal(data.bands.find((b) => b.percent === 100)!.count, 3);
    });

    it('perdidas e canceladas ficam fora das faixas e aparecem na legenda', async () => {
      const data = await body(actors.global, FUNNEL());
      assert.deepEqual(data.legend, { lost: { count: 2 }, cancelled: { count: 1 } });
    });

    it('a lista de funis traz as oportunidades da organização e não o processo', async () => {
      const data = await body(actors.global, FUNNEL());
      const names = data.funnels.map((f) => f.id);
      assert.ok(names.includes(defX) && names.includes(defY));
      assert.ok(!names.includes(defProc));
      assert.ok(!names.includes(defOtherTenant));
    });

    it('consolidação: a soma dos funis filtrados é igual ao total', async () => {
      const total = countsOf(await body(actors.global, FUNNEL()));
      const x = countsOf(await body(actors.global, FUNNEL(`&definitionId=${defX}`)));
      const y = countsOf(await body(actors.global, FUNNEL(`&definitionId=${defY}`)));
      assert.deepEqual(x.map((n, i) => n + y[i]), total);
      assert.deepEqual(x, [6, 5, 5, 5, 3, 3, 3, 2, 2, 2]);
      assert.deepEqual(y, [2, 2, 1, 1, 1, 1, 1, 1, 1, 1]);
    });

    it('filtro de funil não amplia a visão: funil de outra organização devolve zero', async () => {
      const data = await body(actors.global, FUNNEL(`&definitionId=${defOtherTenant}`));
      assert.deepEqual(countsOf(data), [0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
      assert.deepEqual(data.legend, { lost: { count: 0 }, cancelled: { count: 0 } });
    });
  });

  describe('mode=value (flow.value.view)', () => {
    it('soma valores por faixa e separa valores nulos sem somar como zero', async () => {
      const data = await body(actors.global, FUNNEL('&mode=value'));
      assert.equal(data.mode, 'value');
      const at = (p: number) => data.bands.find((b) => b.percent === p)!;
      assert.deepEqual(at(10), { percent: 10, count: 8, valueCents: 45000, withoutValueCount: 1 });
      assert.deepEqual(at(40), { percent: 40, count: 6, valueCents: 34000, withoutValueCount: 1 });
      assert.deepEqual(at(50), { percent: 50, count: 4, valueCents: 32000, withoutValueCount: 0 });
      assert.deepEqual(at(100), { percent: 100, count: 3, valueCents: 29000, withoutValueCount: 0 });
    });

    it('legenda em valor: perdido com valor nulo fica separado, cancelado soma', async () => {
      const data = await body(actors.global, FUNNEL('&mode=value'));
      assert.deepEqual(data.legend, {
        lost: { count: 2, valueCents: 600, withoutValueCount: 1 },
        cancelled: { count: 1, valueCents: 700, withoutValueCount: 0 },
      });
    });

    it('o filtro de funil também vale em valor', async () => {
      const data = await body(actors.global, FUNNEL(`&mode=value&definitionId=${defX}`));
      assert.deepEqual(data.bands.find((b) => b.percent === 10), { percent: 10, count: 6, valueCents: 15000, withoutValueCount: 1 });
      assert.deepEqual(data.bands.find((b) => b.percent === 100), { percent: 100, count: 2, valueCents: 9000, withoutValueCount: 0 });
    });
  });

  describe('visibilidade mine / group / equipe ampla', () => {
    it('mine: só oportunidades do próprio responsável ou atribuídas diretamente', async () => {
      // A1: X10 (1.000), X40 com valor (2.000) e Y25 atribuída diretamente (10.000).
      const data = await body(actors.mine, FUNNEL());
      assert.deepEqual(countsOf(data), [3, 2, 1, 1, 0, 0, 0, 0, 0, 0]);
      const money = await body(actors.mine, FUNNEL('&mode=value'));
      assert.equal(money.bands[0].valueCents, 13000);
      assert.equal(money.bands[2].valueCents, 2000);
    });

    it('mine com filtro de funil continua restrito às próprias oportunidades', async () => {
      const data = await body(actors.mine, FUNNEL(`&definitionId=${defX}`));
      assert.deepEqual(countsOf(data), [2, 1, 1, 1, 0, 0, 0, 0, 0, 0]);
    });

    it('group: oportunidades de membros da Equipe e as atribuídas ao grupo', async () => {
      // Visível: X70 (responsável A3, membro da Equipe) e X100 (atribuída ao grupo).
      const data = await body(actors.group, FUNNEL());
      assert.deepEqual(countsOf(data), [2, 2, 2, 2, 2, 2, 2, 1, 1, 1]);
      assert.deepEqual(data.legend, { lost: { count: 0 }, cancelled: { count: 0 } });
    });

    it('equipe ampla: oportunidades de seus membros, sem vazamento de outro tenant', async () => {
      const data = await body(actors.global, FUNNEL());
      assert.equal(data.bands[0].count, 8);
    });
  });

  it('tenant B vê apenas as próprias oportunidades', async () => {
    const data = await body(actors.tenantB, FUNNEL('&mode=value'));
    assert.deepEqual(countsOf(data), [1, 1, 1, 1, 1, 1, 1, 1, 1, 1]);
    assert.equal(data.bands[0].valueCents, 77777);
  });
});
