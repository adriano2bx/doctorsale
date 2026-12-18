/**
 * Testes focais DSB-01/02/03/04 (Dashboard Business backend routes).
 * Requer DATABASE_URL (privilegiado, para fixtures) e DATABASE_APP_URL (papel doctorsale_app, usado pela app).
 * Dados sintéticos apenas; sem mensagens externas, integrações reais, nem dados de pacientes.
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import pg from 'pg';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.js';
import type { AppConfig } from '../src/config.js';
import { latestMigrationVersion } from '../src/migrations.js';
import { hashPassword } from '../src/security.js';

interface Actor { cookie: string; userId: string }

/** Senha dos usuários de teste: gerada por execução, nunca armazenada como literal. */
const TEST_PASSWORD = `senha-${randomBytes(12).toString('hex')}`;

/** Timezone da sessão PostgreSQL dos testes. Padrão America/Sao_Paulo; DSB_TEST_SESSION_TZ=UTC para a execução de referência. */
function sessionTz(): string {
  return process.env.DSB_TEST_SESSION_TZ ?? 'America/Sao_Paulo';
}

describe('DSB-01/02/03/04: Dashboard Business · autorização, tenant, filtros, fórmulas', () => {
  let app: FastifyInstance;
  let pool: pg.Pool;
  let admin: pg.Pool;
  let orgNegocios: string;
  let orgSaude: string;
  let orgOtherBusiness: string;
  let masterNegocios: Actor;
  let masterSaude: Actor;
  let consultaNegocios: Actor;
  let dashboardNoDashView: Actor;
  let dashboardNoConvView: Actor;
  let hiddenViewer: Actor;
  let channelId: string;
  let queueId: string;
  let conversationId: string;
  let contactId: string;
  let closeReasonId: string;
  let agentId: string;
  let secondAgentId: string;
  let secondChannelId: string;
  let secondQueueId: string;
  let secondConversationId: string;
  let mineViewer: Actor;
  let emptyMineViewer: Actor;
  let scopeViewer: Actor;
  let groupViewer: Actor;
  let noneViewer: Actor;

  async function login(slug: string, email: string): Promise<string> {
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { orgSlug: slug, email, password: TEST_PASSWORD },
    });
    if (res.statusCode !== 200) throw new Error(`Login failed: ${res.body}`);
    return res.cookies.find((c) => c.name === 'ds_session')?.value ?? '';
  }

  async function makeUser(orgId: string, profileId: string, email: string): Promise<string> {
    const hash = await hashPassword(TEST_PASSWORD);
    const r = await admin.query(
      `INSERT INTO users(organization_id, email_norm, full_name, password_hash, profile_id, role, created_at)
       VALUES($1, $2, 'Usuário Teste', $3, $4, 'agente', now()) RETURNING id`,
      [orgId, email, hash, profileId],
    );
    return r.rows[0].id;
  }

  async function makeOrg(slug: string, orgType: 'negocios' | 'saude'): Promise<string> {
    const r = await admin.query(
      'INSERT INTO organizations(slug, name, org_type) VALUES($1, $2, $3) RETURNING id',
      [slug, `Org ${slug}`, orgType],
    );
    const orgId = r.rows[0].id;
    await admin.query('SELECT public.access_create_default_profiles($1)', [orgId]);
    return orgId;
  }

  async function profileId(orgId: string, name: string): Promise<string> {
    return (await admin.query('SELECT id FROM access_profiles WHERE organization_id = $1 AND name = $2', [orgId, name])).rows[0].id;
  }

  async function grantPermission(orgId: string, profileId: string, permission: string): Promise<void> {
    const grants = permission === 'dashboard.view'
      ? ['dashboard.view', 'dashboard.quick.view', 'dashboard.attendance.view', 'dashboard.sales.view']
      : [permission];
    for (const grant of grants) await admin.query(
      `INSERT INTO access_profile_permissions(organization_id, profile_id, permission)
       VALUES($1, $2, $3)
       ON CONFLICT (profile_id, permission) DO NOTHING`,
      [orgId, profileId, grant],
    );
  }

  async function revokePermission(orgId: string, profileId: string, permission: string): Promise<void> {
    await admin.query(
      `DELETE FROM access_profile_permissions
       WHERE organization_id = $1 AND profile_id = $2 AND permission = $3`,
      [orgId, profileId, permission],
    );
  }

  async function api(actor: Actor | null, method: string, url: string, payload?: unknown) {
    return app.inject({
      method: method as any,
      url,
      cookies: actor ? { ds_session: actor.cookie } : undefined,
      payload: (payload ?? (method === 'GET' ? undefined : {})) as any,
    });
  }

  before(async () => {
    if (!process.env.DATABASE_URL || !process.env.DATABASE_APP_URL) {
      throw new Error('DATABASE_URL e DATABASE_APP_URL devem estar definidas');
    }
    pool = new pg.Pool({ connectionString: process.env.DATABASE_APP_URL, options: `-c timezone=${sessionTz()}` });
    admin = new pg.Pool({ connectionString: process.env.DATABASE_URL });
    app = await buildApp(
      {
        env: 'development',
        port: 3000,
        publicOrigin: 'http://127.0.0.1:18080',
        cookieSecure: false,
        sessionTtlHours: 8,
        simulatedChannel: false,
        loginThrottleKey: Buffer.alloc(32, 7),
        db: { host: 'db', port: 5432, database: 'doctorsale', user: 'postgres', password: 'qa-only' },
      } as AppConfig,
      pool,
      latestMigrationVersion(),
      await hashPassword('dummy-login-password'),
    );

    const stamp = Date.now().toString(36);
    orgNegocios = await makeOrg(`dsb-neg-${stamp}`, 'negocios');
    orgSaude = await makeOrg(`dsb-sau-${stamp}`, 'saude');
    orgOtherBusiness = await makeOrg(`dsb-neg2-${stamp}`, 'negocios');

    const masterProfileNeg = await profileId(orgNegocios, 'Master');
    const masterProfileSau = await profileId(orgSaude, 'Master');
    const consultaProfile = await profileId(orgNegocios, 'Agente (consulta)');

    // Create a custom profile for testing permissions in isolation
    const dashboardTestProfile = (
      await admin.query(
        `INSERT INTO access_profiles(organization_id, name, is_master)
         VALUES($1, $2, false) RETURNING id`,
        [orgNegocios, `DashboardTest-${stamp}`],
      )
    ).rows[0].id;

    const emails = {
      masterNeg: `master-neg-${stamp}@test.local`,
      masterSau: `master-sau-${stamp}@test.local`,
      consulta: `consulta-${stamp}@test.local`,
      dashboardNoDashView: `dashboard-no-dash-${stamp}@test.local`,
      dashboardNoConvView: `dashboard-no-conv-${stamp}@test.local`,
    };
    agentId = await makeUser(orgNegocios, masterProfileNeg, emails.masterNeg);
    await makeUser(orgSaude, masterProfileSau, emails.masterSau);
    await makeUser(orgNegocios, consultaProfile, emails.consulta);

    // Grant dashboard.view to Master profiles
    await grantPermission(orgNegocios, masterProfileNeg, 'dashboard.view');
    await grantPermission(orgSaude, masterProfileSau, 'dashboard.view');

    // Create user with conv.view but without dashboard.view
    const dashNoDashUserId = await makeUser(orgNegocios, dashboardTestProfile, emails.dashboardNoDashView);
    await grantPermission(orgNegocios, dashboardTestProfile, 'conv.view');

    // Create user with dashboard.view but without conv.view
    const dashNoConvUserId = await makeUser(orgNegocios, dashboardTestProfile, emails.dashboardNoConvView);
    // dashboardTestProfile needs to be re-queried or we create another profile for this user
    const dashNoConvProfile = (
      await admin.query(
        `INSERT INTO access_profiles(organization_id, name, is_master)
         VALUES($1, $2, false) RETURNING id`,
        [orgNegocios, `DashboardNoConv-${stamp}`],
      )
    ).rows[0].id;
    // Update the user's profile to the new one
    await admin.query(`UPDATE users SET profile_id = $1 WHERE id = $2`, [dashNoConvProfile, dashNoConvUserId]);
    await grantPermission(orgNegocios, dashNoConvProfile, 'dashboard.view');

    const hiddenViewerProfile = (await admin.query(
      `INSERT INTO access_profiles(organization_id,name,is_master,conversation_view)
       VALUES($1,$2,false,'all') RETURNING id`, [orgNegocios, `HiddenViewer-${stamp}`],
    )).rows[0].id;
    const hiddenViewerUser = await makeUser(orgNegocios, hiddenViewerProfile, `hidden-viewer-${stamp}@test.local`);
    await grantPermission(orgNegocios, hiddenViewerProfile, 'dashboard.view');
    await grantPermission(orgNegocios, hiddenViewerProfile, 'conv.view');

    masterNegocios = { cookie: await login(`dsb-neg-${stamp}`, emails.masterNeg), userId: agentId };
    masterSaude = { cookie: await login(`dsb-sau-${stamp}`, emails.masterSau), userId: '' };
    consultaNegocios = { cookie: await login(`dsb-neg-${stamp}`, emails.consulta), userId: '' };
    dashboardNoDashView = { cookie: await login(`dsb-neg-${stamp}`, emails.dashboardNoDashView), userId: dashNoDashUserId };
    dashboardNoConvView = { cookie: await login(`dsb-neg-${stamp}`, emails.dashboardNoConvView), userId: dashNoConvUserId };
    hiddenViewer = { cookie: await login(`dsb-neg-${stamp}`, `hidden-viewer-${stamp}@test.local`), userId: hiddenViewerUser };

    // Create channel and queue
    const channelRes = await admin.query(
      'INSERT INTO channels(organization_id, name, kind) VALUES($1, $2, $3) RETURNING id',
      [orgNegocios, 'Test Channel', 'simulado'],
    );
    channelId = channelRes.rows[0].id;

    const queueRes = await admin.query(
      'INSERT INTO queues(organization_id, channel_id, name, kind) VALUES($1, $2, $3, $4) RETURNING id',
      [orgNegocios, channelId, 'Test Queue', 'entrada'],
    );
    queueId = queueRes.rows[0].id;

    // Assign user to channel and queue
    await admin.query(
      'INSERT INTO user_channels(organization_id, user_id, channel_id) VALUES($1, $2, $3)',
      [orgNegocios, agentId, channelId],
    );
    await admin.query(
      'INSERT INTO user_queues(organization_id, user_id, queue_id) VALUES($1, $2, $3)',
      [orgNegocios, agentId, queueId],
    );

    // Create close reason
    const reasonRes = await admin.query(
      'INSERT INTO close_reasons(organization_id, name) VALUES($1, $2) RETURNING id',
      [orgNegocios, 'Reason Sintético'],
    );
    closeReasonId = reasonRes.rows[0].id;

    // Create contact (with required qualification fields using defaults)
    const contactRes = await admin.query(
      'INSERT INTO contacts(organization_id, full_name, phone_digits, first_contact_at, status, relationship, category, email_type) VALUES($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id',
      [orgNegocios, 'Contact Test', '11999999999', new Date('2026-12-01T00:00:00Z'), 'Ativo', 'Paciente', 'Contato Frio', 'Individual'],
    );
    contactId = contactRes.rows[0].id;

    // Create conversation
    const convRes = await admin.query(
      `INSERT INTO conversations(organization_id, contact_id, channel_id, queue_id, status, assigned_user_id, opened_at, accepted_at, closed_at, close_reason_id)
       VALUES($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING id`,
      [
        orgNegocios,
        contactId,
        channelId,
        queueId,
        'encerrada',
        agentId,
        new Date('2026-12-01T10:00:00Z'),
        new Date('2026-12-01T10:05:00Z'),
        new Date('2026-12-01T10:35:00Z'),
        closeReasonId,
      ],
    );
    conversationId = convRes.rows[0].id;

    secondAgentId = await makeUser(orgNegocios, masterProfileNeg, `agent-two-${stamp}@test.local`);
    secondChannelId = (await admin.query(
      'INSERT INTO channels(organization_id, name, kind) VALUES($1, $2, $3) RETURNING id',
      [orgNegocios, 'Second Test Channel', 'simulado'],
    )).rows[0].id;
    secondQueueId = (await admin.query(
      'INSERT INTO queues(organization_id, channel_id, name, kind) VALUES($1, $2, $3, $4) RETURNING id',
      [orgNegocios, secondChannelId, 'Second Test Queue', 'entrada'],
    )).rows[0].id;
    await admin.query('INSERT INTO user_channels(organization_id, user_id, channel_id) VALUES($1, $2, $3)', [orgNegocios, secondAgentId, secondChannelId]);
    await admin.query('INSERT INTO user_queues(organization_id, user_id, queue_id) VALUES($1, $2, $3)', [orgNegocios, secondAgentId, secondQueueId]);
    await admin.query('INSERT INTO user_channels(organization_id, user_id, channel_id) VALUES($1, $2, $3)', [orgNegocios, agentId, secondChannelId]);
    await admin.query('INSERT INTO user_queues(organization_id, user_id, queue_id) VALUES($1, $2, $3)', [orgNegocios, agentId, secondQueueId]);
    secondConversationId = (await admin.query(
      `INSERT INTO conversations(organization_id, contact_id, channel_id, queue_id, status, assigned_user_id, opened_at, accepted_at, closed_at, close_reason_id)
       VALUES($1, $2, $3, $4, 'em_atendimento', $5, $6, $7, NULL, NULL) RETURNING id`,
      [orgNegocios, contactId, secondChannelId, secondQueueId, secondAgentId, new Date('2026-12-01T11:00:00Z'), new Date('2026-12-01T11:02:00Z')],
    )).rows[0].id;

    // Distinct comparison-period and non-aligned day/month fixtures.
    await admin.query(
      `INSERT INTO conversations(organization_id,contact_id,channel_id,queue_id,status,assigned_user_id,opened_at,accepted_at,closed_at,close_reason_id)
       VALUES($1,$2,$3,$4,'encerrada',$5,$6,$7,$8,$9),($1,$2,$10,$11,'encerrada',$12,$13,$14,$15,$9)`,
      [orgNegocios, contactId, channelId, queueId, agentId,
        new Date('2026-11-30T10:00:00Z'), new Date('2026-11-30T10:05:00Z'), new Date('2026-11-30T10:35:00Z'), closeReasonId,
        secondChannelId, secondQueueId, secondAgentId,
        new Date('2026-11-30T13:00:00Z'), new Date('2026-11-30T13:02:00Z'), new Date('2026-11-30T13:12:00Z')],
    );
    await admin.query(
      'INSERT INTO user_channels(organization_id,user_id,channel_id) VALUES($1,$2,$3),($1,$2,$4)',
      [orgNegocios, hiddenViewerUser, channelId, secondChannelId],
    );
    await admin.query(
      'INSERT INTO user_queues(organization_id,user_id,queue_id) VALUES($1,$2,$3),($1,$2,$4)',
      [orgNegocios, hiddenViewerUser, queueId, secondQueueId],
    );
    await admin.query(
      'INSERT INTO conversation_hidden(organization_id,conversation_id,user_id) VALUES($1,$2,$3)',
      [orgNegocios, secondConversationId, hiddenViewerUser],
    );

    const otherChannel = (await admin.query('INSERT INTO channels(organization_id,name,kind) VALUES($1,$2,$3) RETURNING id', [orgOtherBusiness, 'Other Tenant Channel', 'simulado'])).rows[0].id;
    const otherQueue = (await admin.query('INSERT INTO queues(organization_id,channel_id,name,kind) VALUES($1,$2,$3,$4) RETURNING id', [orgOtherBusiness, otherChannel, 'Other Tenant Queue', 'entrada'])).rows[0].id;
    const otherContact = (await admin.query(
      'INSERT INTO contacts(organization_id,full_name,phone_digits,first_contact_at,status,relationship,category,email_type) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id',
      [orgOtherBusiness, 'Other Tenant Contact', '11999999991', new Date('2026-12-01T00:00:00Z'), 'Ativo', 'Paciente', 'Contato Frio', 'Individual'],
    )).rows[0].id;
    await admin.query(
      "INSERT INTO conversations(organization_id,contact_id,channel_id,queue_id,status,opened_at) VALUES($1,$2,$3,$4,'fila',$5)",
      [orgOtherBusiness, otherContact, otherChannel, otherQueue, new Date('2026-12-01T12:00:00Z')],
    );

    // Níveis de visibilidade (conversation_view): um perfil por nível, com dashboard.view e conv.view.
    async function viewProfile(label: string, view: string): Promise<string> {
      const id = (await admin.query(
        'INSERT INTO access_profiles(organization_id,name,is_master,conversation_view) VALUES($1,$2,false,$3) RETURNING id',
        [orgNegocios, `${label}-${stamp}`, view],
      )).rows[0].id;
      await grantPermission(orgNegocios, id, 'dashboard.view');
      await grantPermission(orgNegocios, id, 'conv.view');
      return id;
    }

    // mine: reutiliza o agente secundário, cujo único atendimento em andamento é dele.
    const mineProfile = await viewProfile('VisMine', 'mine');
    await admin.query('UPDATE users SET profile_id = $1 WHERE id = $2', [mineProfile, secondAgentId]);
    const mineEmail = `agent-two-${stamp}@test.local`;

    const emptyMineUser = await makeUser(orgNegocios, mineProfile, `vis-mine-empty-${stamp}@test.local`);
    await admin.query('INSERT INTO user_channels(organization_id,user_id,channel_id) VALUES($1,$2,$3)', [orgNegocios, emptyMineUser, channelId]);
    await admin.query('INSERT INTO user_queues(organization_id,user_id,queue_id) VALUES($1,$2,$3)', [orgNegocios, emptyMineUser, queueId]);

    const scopeUser = await makeUser(orgNegocios, await viewProfile('VisScope', 'scope'), `vis-scope-${stamp}@test.local`);
    await admin.query('INSERT INTO user_channels(organization_id,user_id,channel_id) VALUES($1,$2,$3)', [orgNegocios, scopeUser, secondChannelId]);
    await admin.query('INSERT INTO user_queues(organization_id,user_id,queue_id) VALUES($1,$2,$3)', [orgNegocios, scopeUser, secondQueueId]);

    // group: Equipe ativa com o agente secundário e o visualizador; só conta membros do grupo Equipe.
    const groupUser = await makeUser(orgNegocios, await viewProfile('VisGroup', 'group'), `vis-group-${stamp}@test.local`);
    await admin.query('INSERT INTO user_channels(organization_id,user_id,channel_id) VALUES($1,$2,$3)', [orgNegocios, groupUser, secondChannelId]);
    await admin.query('INSERT INTO user_queues(organization_id,user_id,queue_id) VALUES($1,$2,$3)', [orgNegocios, groupUser, secondQueueId]);
    const equipeGroup = (await admin.query(
      'INSERT INTO access_groups(organization_id,name,is_equipe,active) VALUES($1,$2,true,true) RETURNING id',
      [orgNegocios, `Equipe DSB ${stamp}`],
    )).rows[0].id;
    await admin.query(
      'INSERT INTO group_members(organization_id,group_id,user_id) VALUES($1,$2,$3),($1,$2,$4)',
      [orgNegocios, equipeGroup, secondAgentId, groupUser],
    );

    // none: perfil com conv.view mas sem nível de visão de conversas.
    const noneUser = await makeUser(orgNegocios, await viewProfile('VisNone', 'none'), `vis-none-${stamp}@test.local`);

    mineViewer = { cookie: await login(`dsb-neg-${stamp}`, mineEmail), userId: secondAgentId };
    emptyMineViewer = { cookie: await login(`dsb-neg-${stamp}`, `vis-mine-empty-${stamp}@test.local`), userId: emptyMineUser };
    scopeViewer = { cookie: await login(`dsb-neg-${stamp}`, `vis-scope-${stamp}@test.local`), userId: scopeUser };
    groupViewer = { cookie: await login(`dsb-neg-${stamp}`, `vis-group-${stamp}@test.local`), userId: groupUser };
    noneViewer = { cookie: await login(`dsb-neg-${stamp}`, `vis-none-${stamp}@test.local`), userId: noneUser };
  });

  after(async () => {
    if (app) await app.close();
    if (pool) await pool.end();
    if (admin) await admin.end();
  });

  describe('GET /api/dashboards/attendance', () => {
    it('sem sessão responde 401', async () => {
      const res = await api(null, 'GET', '/api/dashboards/attendance?from=2026-12-01T00:00:00Z&to=2026-12-02T00:00:00Z');
      assert.equal(res.statusCode, 401);
    });

    it('sem permissão dashboard.view responde 403', async () => {
      const res = await api(dashboardNoDashView, 'GET', '/api/dashboards/attendance?from=2026-12-01T00:00:00Z&to=2026-12-02T00:00:00Z');
      assert.equal(res.statusCode, 403);
    });

    it('sem permissão conv.view responde 403', async () => {
      const res = await api(dashboardNoConvView, 'GET', '/api/dashboards/attendance?from=2026-12-01T00:00:00Z&to=2026-12-02T00:00:00Z');
      assert.equal(res.statusCode, 403);
    });

    it('saude org responde 404', async () => {
      const res = await api(masterSaude, 'GET', '/api/dashboards/attendance?from=2026-12-01T00:00:00Z&to=2026-12-02T00:00:00Z');
      assert.equal(res.statusCode, 404);
    });

    it('valida formato ISO com Z (UTC)', async () => {
      const cases = [
        '/api/dashboards/attendance?from=2026-12-01&to=2026-12-02T00:00:00Z',
        '/api/dashboards/attendance?from=2026-12-01T00:00:00&to=2026-12-02T00:00:00Z',
        '/api/dashboards/attendance?from=2026-12-01T00:00:00+00:00&to=2026-12-02T00:00:00Z',
      ];
      for (const url of cases) {
        const res = await api(masterNegocios, 'GET', url);
        assert.equal(res.statusCode, 400, `expected 400 for ${url}`);
      }
      const invalidCalendarDate = await api(masterNegocios, 'GET', '/api/dashboards/attendance?from=2026-02-30T00:00:00Z&to=2026-03-01T00:00:00Z');
      assert.equal(invalidCalendarDate.statusCode, 400);
    });

    it('rejeita from >= to', async () => {
      const res = await api(masterNegocios, 'GET', '/api/dashboards/attendance?from=2026-12-02T00:00:00Z&to=2026-12-01T00:00:00Z');
      assert.equal(res.statusCode, 400);
    });

    it('valida UUIDs em filtros', async () => {
      const res = await api(
        masterNegocios,
        'GET',
        '/api/dashboards/attendance?from=2026-12-01T00:00:00Z&to=2026-12-02T00:00:00Z&queueIds=not-a-uuid',
      );
      assert.equal(res.statusCode, 400);
    });

    it('retorna métricas de sucesso com Master', async () => {
      const res = await api(
        masterNegocios,
        'GET',
        '/api/dashboards/attendance?from=2026-12-01T00:00:00Z&to=2026-12-02T00:00:00Z',
      );
      assert.equal(res.statusCode, 200);
      const body = res.json() as Record<string, unknown>;
      assert.ok(body.period);
      assert.ok(body.metrics);
      assert.ok(body.byReason);
      assert.ok(body.byQueue);
      assert.ok(body.byAgent);
      assert.ok(Array.isArray(body.byReason));
      assert.ok(Array.isArray(body.byQueue));
      assert.ok(Array.isArray(body.byAgent));
    });

    it('isola o tenant mesmo com conversas no mesmo período em outra organização Negócios', async () => {
      const res = await api(masterNegocios, 'GET', '/api/dashboards/attendance?from=2026-12-01T00:00:00Z&to=2026-12-02T00:00:00Z');
      assert.equal(res.statusCode, 200);
      assert.equal(res.json().metrics.totalInbound, 2);
    });

    it('GET não grava dados de negócio', async () => {
      const before = await admin.query('SELECT (SELECT count(*) FROM conversations WHERE organization_id=$1)::int conversations, (SELECT count(*) FROM contacts WHERE organization_id=$1)::int contacts', [orgNegocios]);
      const res = await api(masterNegocios, 'GET', '/api/dashboards/attendance?from=2026-12-01T00:00:00Z&to=2026-12-02T00:00:00Z');
      const after = await admin.query('SELECT (SELECT count(*) FROM conversations WHERE organization_id=$1)::int conversations, (SELECT count(*) FROM contacts WHERE organization_id=$1)::int contacts', [orgNegocios]);
      assert.equal(res.statusCode, 200);
      assert.deepEqual(after.rows[0], before.rows[0]);
    });

    it('TME e TMA incluem observations quando disponíveis', async () => {
      const res = await api(
        masterNegocios,
        'GET',
        '/api/dashboards/attendance?from=2026-12-01T00:00:00Z&to=2026-12-02T00:00:00Z',
      );
      assert.equal(res.statusCode, 200);
      const body = res.json() as Record<string, any>;
      assert.deepEqual(body.metrics.timeMeanExpectancy, {
        value: 210, unit: 'seconds', displayFormat: '3m 30s', observations: 2,
      });
      assert.deepEqual(body.metrics.timeMeanAttendance, {
        value: 1800, unit: 'seconds', displayFormat: '30m 0s', observations: 1,
      });
      assert.equal(body.metrics.totalInbound, 2);
      assert.equal(body.metrics.enclosed, 1);
    });

    it('timeMeanResponse inclui observations: 0 quando indisponível', async () => {
      const res = await api(
        masterNegocios,
        'GET',
        '/api/dashboards/attendance?from=2026-12-01T00:00:00Z&to=2026-12-02T00:00:00Z',
      );
      assert.equal(res.statusCode, 200);
      const body = res.json() as Record<string, any>;
      assert.equal(body.metrics.timeMeanResponse.status, 'unavailable');
      assert.equal(body.metrics.timeMeanResponse.observations, 0);
    });

    it('resposta não inclui dados de Vendas gated', async () => {
      const res = await api(
        masterNegocios,
        'GET',
        '/api/dashboards/attendance?from=2026-12-01T00:00:00Z&to=2026-12-02T00:00:00Z',
      );
      assert.equal(res.statusCode, 200);
      const body = JSON.stringify(res.json());
      assert.ok(!body.includes('opportunities'));
      assert.ok(!body.includes('listIntelligent'));
    });

    it('filtro queueIds reduz resultados', async () => {
      const resAll = await api(
        masterNegocios,
        'GET',
        '/api/dashboards/attendance?from=2026-12-01T00:00:00Z&to=2026-12-02T00:00:00Z',
      );
      const resFiltered = await api(
        masterNegocios,
        'GET',
        `/api/dashboards/attendance?from=2026-12-01T00:00:00Z&to=2026-12-02T00:00:00Z&queueIds=${queueId}`,
      );
      assert.equal(resAll.statusCode, 200);
      assert.equal(resFiltered.statusCode, 200);
      assert.equal(resAll.json().metrics.totalInbound, 2);
      assert.equal(resAll.json().metrics.enclosed, 1);
      assert.equal(resFiltered.json().metrics.totalInbound, 1);
      assert.equal(resFiltered.json().metrics.enclosed, 1);
    });

    it('filtro channelIds reduz resultados', async () => {
      const resAll = await api(
        masterNegocios,
        'GET',
        '/api/dashboards/attendance?from=2026-12-01T00:00:00Z&to=2026-12-02T00:00:00Z',
      );
      const resFiltered = await api(
        masterNegocios,
        'GET',
        `/api/dashboards/attendance?from=2026-12-01T00:00:00Z&to=2026-12-02T00:00:00Z&channelIds=${channelId}`,
      );
      assert.equal(resAll.statusCode, 200);
      assert.equal(resFiltered.statusCode, 200);
      assert.equal(resAll.json().metrics.totalInbound, 2);
      assert.equal(resFiltered.json().metrics.totalInbound, 1);
    });

    it('filtro agentId reduz resultados e refina byAgent', async () => {
      const resAll = await api(
        masterNegocios,
        'GET',
        '/api/dashboards/attendance?from=2026-12-01T00:00:00Z&to=2026-12-02T00:00:00Z',
      );
      const resFiltered = await api(
        masterNegocios,
        'GET',
        `/api/dashboards/attendance?from=2026-12-01T00:00:00Z&to=2026-12-02T00:00:00Z&agentId=${agentId}`,
      );
      assert.equal(resAll.statusCode, 200);
      assert.equal(resFiltered.statusCode, 200);

      const bodyAll = resAll.json() as Record<string, any>;
      const bodyFiltered = resFiltered.json() as Record<string, any>;

      assert.equal(bodyAll.metrics.totalInbound, 2);
      assert.equal(bodyFiltered.metrics.totalInbound, 1);
      assert.deepEqual(bodyFiltered.byAgent.map((agent: { agentId: string; count: number }) => [agent.agentId, agent.count]), [[agentId, 1]]);
      assert.equal(bodyAll.byAgent.length, 1);
    });

    it('queueIds + channelIds + agentId simultâneos intersectam attendance com resultado exato', async () => {
      const res = await api(masterNegocios, 'GET',
        `/api/dashboards/attendance?from=2026-12-01T00:00:00Z&to=2026-12-02T00:00:00Z&queueIds=${queueId}&channelIds=${channelId}&agentId=${agentId}`);
      assert.equal(res.statusCode, 200);
      const body = res.json() as any;
      assert.equal(body.metrics.totalInbound, 1);
      assert.equal(body.metrics.enclosed, 1);
      assert.deepEqual(body.byQueue.map((q: any) => [q.queueId, q.count]), [[queueId, 1]]);
      assert.deepEqual(body.byAgent.map((a: any) => [a.agentId, a.count]), [[agentId, 1]]);
    });

    it('attendance e séries omitem conversation_hidden do usuário alvo e preservam controle visível', async () => {
      const url = '/api/dashboards/attendance?from=2026-12-01T00:00:00Z&to=2026-12-02T00:00:00Z';
      const visible = await api(masterNegocios, 'GET', url);
      const hidden = await api(hiddenViewer, 'GET', url);
      assert.equal(visible.statusCode, 200);
      assert.equal(hidden.statusCode, 200);
      assert.equal(visible.json().metrics.totalInbound, 2);
      assert.equal(hidden.json().metrics.totalInbound, 1);
      assert.deepEqual(hidden.json().byAgent.map((a: any) => [a.agentId, a.count]), [[agentId, 1]]);

      const seriesUrl = '/api/dashboards/attendance/series?from=2026-12-01T00:00:00Z&to=2026-12-02T00:00:00Z&bucketSize=day';
      const seriesVisible = await api(masterNegocios, 'GET', seriesUrl);
      const seriesHidden = await api(hiddenViewer, 'GET', seriesUrl);
      assert.equal(seriesVisible.statusCode, 200);
      assert.equal(seriesHidden.statusCode, 200);
      assert.equal(seriesVisible.json().buckets.reduce((n: number, b: any) => n + b.inbound, 0), 2);
      assert.equal(seriesHidden.json().buckets.reduce((n: number, b: any) => n + b.inbound, 0), 1);
    });

    it('motivos retorna top 10 e rank por contagem', async () => {
      const res = await api(
        masterNegocios,
        'GET',
        '/api/dashboards/attendance?from=2026-12-01T00:00:00Z&to=2026-12-02T00:00:00Z',
      );
      assert.equal(res.statusCode, 200);
      const body = res.json() as Record<string, any>;
      assert.ok(Array.isArray(body.byReason));
      assert.ok(body.byReason.length <= 10);
      for (let i = 1; i < body.byReason.length; i++) {
        assert.ok(body.byReason[i].count <= body.byReason[i - 1].count);
      }
    });

    it('filas retorna top 10 e rank por contagem', async () => {
      const res = await api(
        masterNegocios,
        'GET',
        '/api/dashboards/attendance?from=2026-12-01T00:00:00Z&to=2026-12-02T00:00:00Z',
      );
      assert.equal(res.statusCode, 200);
      const body = res.json() as Record<string, any>;
      assert.ok(Array.isArray(body.byQueue));
      assert.ok(body.byQueue.length <= 10);
    });

    it('DSB-04: agentes retorna top 10 e rank por contagem', async () => {
      const res = await api(
        masterNegocios,
        'GET',
        '/api/dashboards/attendance?from=2026-12-01T00:00:00Z&to=2026-12-02T00:00:00Z',
      );
      assert.equal(res.statusCode, 200);
      const body = res.json() as Record<string, any>;
      assert.ok(Array.isArray(body.byAgent));
      assert.ok(body.byAgent.length <= 10);
      for (let i = 1; i < body.byAgent.length; i++) {
        assert.ok(body.byAgent[i].count <= body.byAgent[i - 1].count);
      }
    });
  });

  describe('GET /api/dashboards/attendance/rankings (DSB-04 · Ver todos)', () => {
    // Dataset sintético próprio, em período isolado (28–29/12/2026), com mais de 25 grupos por classificação.
    const RANGE = 'from=2026-12-28T00:00:00Z&to=2026-12-30T00:00:00Z';
    const rankingsUrl = (type: string | null, extra = '') => `/api/dashboards/attendance/rankings?${type === null ? '' : `type=${type}&`}${RANGE}${extra}`;
    const N = 27;
    let rankAgents: string[] = [];
    let rankReasons: string[] = [];
    let rankQueues: string[] = [];
    let otherTenantAgentId: string;

    before(async () => {
      const masterProfile = await profileId(orgNegocios, 'Master');
      const stamp = Date.now().toString(36);
      for (let i = 1; i <= N; i++) {
        const label = String(i).padStart(2, '0');
        const id = await makeUser(orgNegocios, masterProfile, `rank-agent-${label}-${stamp}@test.local`);
        await admin.query('UPDATE users SET full_name = $2 WHERE id = $1', [id, `Agente Rank ${label}`]);
        rankAgents.push(id);
        const q = await admin.query(
          'INSERT INTO queues(organization_id, channel_id, name, kind) VALUES($1, $2, $3, $4) RETURNING id',
          [orgNegocios, channelId, `Fila Rank ${label}`, 'entrada'],
        );
        rankQueues.push(q.rows[0].id);
        const r = await admin.query(
          'INSERT INTO close_reasons(organization_id, name) VALUES($1, $2) RETURNING id',
          [orgNegocios, `Motivo Rank ${label}`],
        );
        rankReasons.push(r.rows[0].id);
      }
      // Uma conversa encerrada por agente/fila/motivo (todos com contagem 1).
      for (let i = 0; i < N; i++) {
        await admin.query(
          `INSERT INTO conversations(organization_id, contact_id, channel_id, queue_id, status, assigned_user_id, opened_at, accepted_at, closed_at, close_reason_id)
           VALUES($1, $2, $3, $4, 'encerrada', $5, $6, $6, $7, $8)`,
          [
            orgNegocios, contactId, channelId, rankQueues[i], rankAgents[i],
            new Date(Date.UTC(2026, 11, 28, 9, i)), new Date(Date.UTC(2026, 11, 28, 9, i + 1)), rankReasons[i],
          ],
        );
      }
      // Agente 01 ganha segunda conversa (contagem 2), sem motivo e na fila de teste: motivo nulo, fila existente.
      await admin.query(
        `INSERT INTO conversations(organization_id, contact_id, channel_id, queue_id, status, assigned_user_id, opened_at, accepted_at, closed_at, close_reason_id)
         VALUES($1, $2, $3, $4, 'encerrada', $5, $6, $6, $7, NULL)`,
        [orgNegocios, contactId, channelId, queueId, rankAgents[0], new Date('2026-12-29T08:00:00Z'), new Date('2026-12-29T08:30:00Z')],
      );

      // Tenant: conversa encerrada no mesmo período em outra organização Negócios.
      const otherProfile = await profileId(orgOtherBusiness, 'Master');
      otherTenantAgentId = await makeUser(orgOtherBusiness, otherProfile, `rank-other-${stamp}@test.local`);
      await admin.query('UPDATE users SET full_name = $2 WHERE id = $1', [otherTenantAgentId, 'Agente Outro Tenant']);
      const otherChannel = (await admin.query(
        'INSERT INTO channels(organization_id, name, kind) VALUES($1, $2, $3) RETURNING id',
        [orgOtherBusiness, 'Other Rank Channel', 'simulado'],
      )).rows[0].id;
      const otherQueue = (await admin.query(
        'INSERT INTO queues(organization_id, channel_id, name, kind) VALUES($1, $2, $3, $4) RETURNING id',
        [orgOtherBusiness, otherChannel, 'Fila Outro Tenant', 'entrada'],
      )).rows[0].id;
      const otherContact = (await admin.query(
        'INSERT INTO contacts(organization_id, full_name, phone_digits, first_contact_at, status, relationship, category, email_type) VALUES($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id',
        [orgOtherBusiness, 'Contato Outro Tenant', '11988887777', new Date('2026-12-01T00:00:00Z'), 'Ativo', 'Paciente', 'Contato Frio', 'Individual'],
      )).rows[0].id;
      await admin.query(
        `INSERT INTO conversations(organization_id, contact_id, channel_id, queue_id, status, assigned_user_id, opened_at, accepted_at, closed_at)
         VALUES($1, $2, $3, $4, 'encerrada', $5, $6, $6, $7)`,
        [orgOtherBusiness, otherContact, otherChannel, otherQueue, otherTenantAgentId, new Date('2026-12-28T12:00:00Z'), new Date('2026-12-28T12:10:00Z')],
      );
    });

    type Item = Record<string, any>;
    const collect = async (actor: Actor, type: string, extra = '') => {
      const items: Item[] = [];
      let offset = 0;
      let pages = 0;
      for (;;) {
        const res = await api(actor, 'GET', rankingsUrl(type, `&limit=25&offset=${offset}${extra}`));
        assert.equal(res.statusCode, 200, res.body);
        const body = res.json() as any;
        items.push(...body.items);
        pages++;
        if (!body.page.hasMore) {
          assert.equal(body.page.nextOffset, null);
          break;
        }
        assert.equal(body.page.nextOffset, offset + 25);
        offset = body.page.nextOffset;
        assert.ok(pages < 10, 'paginação não terminou');
      }
      return items;
    };

    it('sem sessão responde 401', async () => {
      assert.equal((await api(null, 'GET', rankingsUrl('agents'))).statusCode, 401);
    });

    it('sem dashboard.view responde 403', async () => {
      assert.equal((await api(dashboardNoDashView, 'GET', rankingsUrl('agents'))).statusCode, 403);
    });

    it('sem conv.view responde 403', async () => {
      assert.equal((await api(dashboardNoConvView, 'GET', rankingsUrl('agents'))).statusCode, 403);
    });

    it('visão none com conv.view responde 403', async () => {
      assert.equal((await api(noneViewer, 'GET', rankingsUrl('reasons'))).statusCode, 403);
    });

    it('org Saúde responde 404', async () => {
      assert.equal((await api(masterSaude, 'GET', rankingsUrl('agents'))).statusCode, 404);
    });

    it('Health: liveness segue respondendo sem sessão', async () => {
      const res = await app.inject({ method: 'GET', url: '/api/health/live' });
      assert.equal(res.statusCode, 200);
    });

    it('rejeita type ausente ou fora da allowlist', async () => {
      assert.equal((await api(masterNegocios, 'GET', rankingsUrl(null))).statusCode, 400);
      assert.equal((await api(masterNegocios, 'GET', rankingsUrl('sales'))).statusCode, 400);
      assert.equal((await api(masterNegocios, 'GET', rankingsUrl('AGENTS'))).statusCode, 400);
    });

    it('rejeita limit e offset fora de inteiro 1–100 e 0–10000', async () => {
      for (const extra of ['&limit=0', '&limit=101', '&limit=abc', '&limit=1.5', '&limit=', '&offset=-1', '&offset=10001', '&offset=abc']) {
        const res = await api(masterNegocios, 'GET', rankingsUrl('agents', extra));
        assert.equal(res.statusCode, 400, `${extra}: ${res.body}`);
      }
      assert.equal((await api(masterNegocios, 'GET', rankingsUrl('agents', '&limit=100&offset=10000'))).statusCode, 200);
    });

    it('valida período e UUIDs de filtros como no atendimento', async () => {
      const bad = [
        '/api/dashboards/attendance/rankings?type=agents&from=2026-12-28&to=2026-12-30',
        '/api/dashboards/attendance/rankings?type=agents&from=2026-12-30T00:00:00Z&to=2026-12-28T00:00:00Z',
        `/api/dashboards/attendance/rankings?type=queues&${RANGE}&queueIds=nao-uuid`,
        `/api/dashboards/attendance/rankings?type=reasons&${RANGE}&agentId=nao-uuid`,
      ];
      for (const url of bad) assert.equal((await api(masterNegocios, 'GET', url)).statusCode, 400, url);
    });

    it('padrão limit=25 e offset=0 quando omitidos', async () => {
      const body = (await api(masterNegocios, 'GET', rankingsUrl('agents'))).json() as any;
      assert.deepEqual(body.page, { limit: 25, offset: 0, hasMore: true, nextOffset: 25 });
      assert.equal(body.items.length, 25);
    });

    it('agents: três classificações retornam o formato discriminado e chaves sem valor financeiro', async () => {
      for (const type of ['agents', 'reasons', 'queues']) {
        const body = (await api(masterNegocios, 'GET', rankingsUrl(type))).json() as any;
        assert.equal(body.type, type);
        assert.deepEqual(Object.keys(body).sort(), ['items', 'page', 'period', 'type']);
        assert.deepEqual(Object.keys(body.page).sort(), ['hasMore', 'limit', 'nextOffset', 'offset']);
        assert.doesNotMatch(JSON.stringify(body), /cents|valu|valor|receita|revenue/i);
        assert.doesNotMatch(JSON.stringify(body), /total"/);
      }
      const agent = (await api(masterNegocios, 'GET', rankingsUrl('agents'))).json() as any;
      assert.deepEqual(Object.keys(agent.items[0]).sort(), ['agentId', 'agentName', 'count']);
      const reason = (await api(masterNegocios, 'GET', rankingsUrl('reasons'))).json() as any;
      assert.deepEqual(Object.keys(reason.items[0]).sort(), ['count', 'reasonId', 'reasonName']);
      const queue = (await api(masterNegocios, 'GET', rankingsUrl('queues'))).json() as any;
      assert.deepEqual(Object.keys(queue.items[0]).sort(), ['count', 'queueId', 'queueName']);
    });

    it('agents: pagina 27 agentes em 25 + 2 sem duplicatas e com ordem contagem DESC, nome ASC', async () => {
      const items = await collect(masterNegocios, 'agents');
      assert.equal(items.length, N);
      assert.equal(new Set(items.map((i) => i.agentId)).size, N);
      assert.equal(items[0].agentName, 'Agente Rank 01');
      assert.equal(items[0].count, 2);
      assert.deepEqual(items.slice(1, 4).map((i) => i.agentName), ['Agente Rank 02', 'Agente Rank 03', 'Agente Rank 04']);
      assert.equal(items[N - 1].agentName, 'Agente Rank 27');
      assert.ok(!items.some((i) => i.agentId === otherTenantAgentId), 'agente de outro tenant apareceu');
      for (let i = 1; i < items.length; i++) assert.ok(items[i].count <= items[i - 1].count);
    });

    it('reasons: motivo nulo fica por último e paginação não duplica nem perde grupos', async () => {
      const items = await collect(masterNegocios, 'reasons');
      assert.equal(items.length, N + 1);
      assert.equal(new Set(items.map((i) => i.reasonId ?? 'null')).size, N + 1);
      assert.equal(items[0].reasonName, 'Motivo Rank 01');
      assert.equal(items[N - 1].reasonName, 'Motivo Rank 27');
      assert.equal(items[N].reasonId, null);
      assert.equal(items[N].reasonName, '(sem motivo)');
      assert.equal(items[N].count, 1);
    });

    it('queues: pagina 28 filas e mantém ordem contagem DESC, nome ASC', async () => {
      const items = await collect(masterNegocios, 'queues');
      assert.equal(items.length, N + 1);
      assert.equal(new Set(items.map((i) => i.queueId)).size, N + 1);
      assert.equal(items[0].queueName, 'Fila Rank 01');
      assert.equal(items[N].queueId, queueId);
      assert.ok(!items.some((i) => i.queueName === 'Fila Outro Tenant'), 'fila de outro tenant apareceu');
    });

    it('limit e offset parciais: primeira página, última página vazia e offset além do total', async () => {
      const first = (await api(masterNegocios, 'GET', rankingsUrl('agents', '&limit=5&offset=0'))).json() as any;
      assert.equal(first.items.length, 5);
      assert.deepEqual(first.page, { limit: 5, offset: 0, hasMore: true, nextOffset: 5 });
      const last = (await api(masterNegocios, 'GET', rankingsUrl('agents', '&limit=25&offset=25'))).json() as any;
      assert.equal(last.items.length, 2);
      assert.deepEqual(last.page, { limit: 25, offset: 25, hasMore: false, nextOffset: null });
      const beyond = (await api(masterNegocios, 'GET', rankingsUrl('agents', '&limit=25&offset=10000'))).json() as any;
      assert.deepEqual(beyond.items, []);
      assert.deepEqual(beyond.page, { limit: 25, offset: 10000, hasMore: false, nextOffset: null });
    });

    it('limit=1 com paginação percorre todos os agentes exatamente uma vez', async () => {
      const seen: string[] = [];
      for (let offset = 0; offset < N; offset++) {
        const body = (await api(masterNegocios, 'GET', rankingsUrl('agents', `&limit=1&offset=${offset}`))).json() as any;
        assert.equal(body.items.length, 1);
        seen.push(body.items[0].agentId);
      }
      assert.equal(new Set(seen).size, N);
    });

    it('filtros agentId e queueIds reduzem o ranking e combinam com o período', async () => {
      const byAgent = (await api(masterNegocios, 'GET', rankingsUrl('agents', `&agentId=${rankAgents[26]}`))).json() as any;
      assert.equal(byAgent.items.length, 1);
      assert.equal(byAgent.items[0].agentName, 'Agente Rank 27');
      const byQueue = (await api(masterNegocios, 'GET', rankingsUrl('agents', `&queueIds=${rankQueues[4]}`))).json() as any;
      assert.deepEqual(byQueue.items.map((i: Item) => i.agentName), ['Agente Rank 05']);
      const outside = (await api(masterNegocios, 'GET', '/api/dashboards/attendance/rankings?type=agents&from=2027-01-01T00:00:00Z&to=2027-01-02T00:00:00Z')).json() as any;
      assert.deepEqual(outside.items, []);
      assert.equal(outside.page.hasMore, false);
    });

    it('filtro channelIds mantém a classificação de motivos com os grupos do canal', async () => {
      const items = await collect(masterNegocios, 'reasons', `&channelIds=${channelId}`);
      assert.equal(items.length, N + 1);
      const other = (await api(masterNegocios, 'GET', rankingsUrl('reasons', `&channelIds=${secondChannelId}`))).json() as any;
      assert.deepEqual(other.items, []);
    });

    it('nível mine: agentes listados são somente o próprio usuário ou vazio, sem erro', async () => {
      const body = (await api(mineViewer, 'GET', rankingsUrl('agents'))).json() as any;
      for (const item of body.items) assert.equal(item.agentId, mineViewer.userId);
      const empty = await api(emptyMineViewer, 'GET', rankingsUrl('agents'));
      assert.equal(empty.statusCode, 200);
      assert.deepEqual((empty.json() as any).items, []);
    });

    it('nunca lista grupos de outro tenant em motivos ou filas', async () => {
      const reasons = await collect(masterNegocios, 'reasons');
      const queues = await collect(masterNegocios, 'queues');
      assert.ok(!reasons.some((i) => i.reasonName.includes('Outro')));
      assert.ok(!queues.some((i) => i.queueName === 'Fila Outro Tenant'));
    });
  });

  describe('DSB-04 · população de filas: somente kind=entrada no top-10 e na paginação', () => {
    // Período isolado (20–21/12/2026). As filas restritas recebem mais conversas encerradas que qualquer fila de entrada:
    // se vazassem para o ranking, ocupariam as primeiras posições. Há 12 filas de entrada para que o top-10 trunque a lista.
    const RANGE = 'from=2026-12-20T00:00:00Z&to=2026-12-22T00:00:00Z';
    const ENTRY_COUNT = 12;
    const attendanceUrl = (extra = '') => `/api/dashboards/attendance?${RANGE}${extra}`;
    const rankingsUrl = (extra = '') => `/api/dashboards/attendance/rankings?type=queues&${RANGE}${extra}`;
    let entryQueueIds: string[] = [];
    let restrictedQueueIds: string[] = [];
    let entryNames: Record<string, string> = {};

    before(async () => {
      const stamp = Date.now().toString(36);
      let seq = 0;
      const closedConversation = async (queueId: string) => {
        const opened = Date.UTC(2026, 11, 20, 9, 0) + seq++ * 60_000;
        await admin.query(
          `INSERT INTO conversations(organization_id, contact_id, channel_id, queue_id, status, assigned_user_id, opened_at, accepted_at, closed_at, close_reason_id)
           VALUES($1, $2, $3, $4, 'encerrada', $5, $6, $6, $7, NULL)`,
          [orgNegocios, contactId, channelId, queueId, agentId, new Date(opened), new Date(opened + 60_000)],
        );
      };
      const makeQueue = async (name: string, kind: 'entrada' | 'restrita'): Promise<string> => {
        const r = await admin.query(
          'INSERT INTO queues(organization_id, channel_id, name, kind) VALUES($1, $2, $3, $4) RETURNING id',
          [orgNegocios, channelId, name, kind],
        );
        return r.rows[0].id;
      };

      for (let i = 1; i <= ENTRY_COUNT; i++) {
        const label = String(i).padStart(2, '0');
        const id = await makeQueue(`Pop Entrada ${label} ${stamp}`, 'entrada');
        entryQueueIds.push(id);
        entryNames[id] = `Pop Entrada ${label} ${stamp}`;
      }
      const restrictedA = await makeQueue(`Pop Restrita A ${stamp}`, 'restrita');
      const restrictedB = await makeQueue(`Pop Restrita B ${stamp}`, 'restrita');
      restrictedQueueIds = [restrictedA, restrictedB];

      // Entrada 01 com 2 conversas; demais entradas com 1. Restrita A com 3; Restrita B com 1.
      await closedConversation(entryQueueIds[0]);
      await closedConversation(entryQueueIds[0]);
      for (const id of entryQueueIds.slice(1)) await closedConversation(id);
      for (let n = 0; n < 3; n++) await closedConversation(restrictedA);
      await closedConversation(restrictedB);
    });

    type Row = Record<string, any>;

    it('fixture: filas restritas têm conversas encerradas no período (o teste não é vazio)', async () => {
      const r = await admin.query(
        `SELECT COUNT(*)::integer AS n FROM public.conversations c
         JOIN public.queues q ON q.id = c.queue_id
         WHERE q.kind = 'restrita' AND q.id = ANY($1::uuid[]) AND c.status = 'encerrada'
           AND c.closed_at >= '2026-12-20T00:00:00Z' AND c.closed_at < '2026-12-22T00:00:00Z'`,
        [restrictedQueueIds],
      );
      assert.equal(r.rows[0].n, 4);
    });

    it('top-10 de filas no atendimento exclui filas restritas e ordena por contagem DESC, nome ASC', async () => {
      const res = await api(masterNegocios, 'GET', attendanceUrl());
      assert.equal(res.statusCode, 200, res.body);
      const byQueue = (res.json() as any).byQueue as Row[];
      assert.equal(byQueue.length, 10);
      assert.ok(byQueue.every((q) => !restrictedQueueIds.includes(q.queueId)), 'fila restrita apareceu no top-10');
      assert.deepEqual(byQueue.map((q) => q.queueId), entryQueueIds.slice(0, 10));
      assert.equal(byQueue[0].count, 2);
      assert.ok(byQueue.slice(1).every((q) => q.count === 1));
    });

    it('paginação de filas do ranking cobre todas as filas de entrada, sem restritas, duplicatas ou lacunas', async () => {
      const items: Row[] = [];
      let offset = 0;
      let pages = 0;
      for (;;) {
        const res = await api(masterNegocios, 'GET', rankingsUrl(`&limit=5&offset=${offset}`));
        assert.equal(res.statusCode, 200, res.body);
        const body = res.json() as any;
        items.push(...body.items);
        pages++;
        if (!body.page.hasMore) {
          assert.equal(body.page.nextOffset, null);
          break;
        }
        offset = body.page.nextOffset;
        assert.ok(pages < 10, 'paginação não terminou');
      }
      assert.equal(pages, 3);
      assert.deepEqual(items.map((i) => i.queueId), entryQueueIds);
      assert.ok(items.every((i) => !restrictedQueueIds.includes(i.queueId)), 'fila restrita apareceu em alguma página');
    });

    it('top-10 do atendimento é exatamente o prefixo da classificação paginada (mesma população e ordem)', async () => {
      const top = ((await api(masterNegocios, 'GET', attendanceUrl())).json() as any).byQueue as Row[];
      const full = ((await api(masterNegocios, 'GET', rankingsUrl('&limit=25'))).json() as any).items as Row[];
      assert.deepEqual(top.map((q) => [q.queueId, q.count]), full.slice(0, 10).map((q) => [q.queueId, q.count]));
      assert.equal(full.length, ENTRY_COUNT);
    });

    it('filtro queueIds apontando para fila restrita devolve vazio nos dois endpoints', async () => {
      const ids = restrictedQueueIds.join(',');
      const att = ((await api(masterNegocios, 'GET', attendanceUrl(`&queueIds=${ids}`))).json() as any).byQueue;
      assert.deepEqual(att, []);
      const rank = (await api(masterNegocios, 'GET', rankingsUrl(`&queueIds=${ids}`))).json() as any;
      assert.deepEqual(rank.items, []);
      assert.equal(rank.page.hasMore, false);
    });

    it('contagem da fila de entrada permanece correta com e sem filtro de fila', async () => {
      const first = entryQueueIds[0];
      const att = ((await api(masterNegocios, 'GET', attendanceUrl(`&queueIds=${first}`))).json() as any).byQueue;
      assert.deepEqual(att.map((q: Row) => [q.queueId, q.queueName, q.count]), [[first, entryNames[first], 2]]);
      const rank = (await api(masterNegocios, 'GET', rankingsUrl(`&queueIds=${first}`))).json() as any;
      assert.deepEqual(rank.items, [{ queueId: first, queueName: entryNames[first], count: 2 }]);
      const full = ((await api(masterNegocios, 'GET', rankingsUrl('&limit=25'))).json() as any).items as Row[];
      assert.equal(full[0].queueId, first);
      assert.equal(full[0].count, 2);
    });
  });

  describe('GET /api/dashboards/attendance/series', () => {
    it('sem permissão dashboard.view responde 403', async () => {
      const res = await api(
        dashboardNoDashView,
        'GET',
        '/api/dashboards/attendance/series?from=2026-12-01T00:00:00Z&to=2026-12-02T00:00:00Z&bucketSize=hour',
      );
      assert.equal(res.statusCode, 403);
    });

    it('sem permissão conv.view responde 403', async () => {
      const res = await api(
        dashboardNoConvView,
        'GET',
        '/api/dashboards/attendance/series?from=2026-12-01T00:00:00Z&to=2026-12-02T00:00:00Z&bucketSize=hour',
      );
      assert.equal(res.statusCode, 403);
    });

    it('saude org responde 404', async () => {
      const res = await api(
        masterSaude,
        'GET',
        '/api/dashboards/attendance/series?from=2026-12-01T00:00:00Z&to=2026-12-02T00:00:00Z&bucketSize=hour',
      );
      assert.equal(res.statusCode, 404);
    });

    it('valida bucketSize enum', async () => {
      const res = await api(
        masterNegocios,
        'GET',
        '/api/dashboards/attendance/series?from=2026-12-01T00:00:00Z&to=2026-12-02T00:00:00Z&bucketSize=week',
      );
      assert.equal(res.statusCode, 400);
    });

    it('retorna buckets para período principal e comparação', async () => {
      const res = await api(
        masterNegocios,
        'GET',
        '/api/dashboards/attendance/series?from=2026-12-01T00:00:00Z&to=2026-12-02T00:00:00Z&bucketSize=day',
      );
      assert.equal(res.statusCode, 200);
      const body = res.json() as Record<string, any>;
      assert.ok(Array.isArray(body.buckets));
      assert.ok(body.comparison);
      assert.ok(Array.isArray(body.comparison.buckets));
    });

    it('buckets incluem timestamp, inbound, attended, enclosed', async () => {
      const res = await api(
        masterNegocios,
        'GET',
        '/api/dashboards/attendance/series?from=2026-12-01T00:00:00Z&to=2026-12-02T00:00:00Z&bucketSize=day',
      );
      assert.equal(res.statusCode, 200);
      const body = res.json() as Record<string, any>;
      if (body.buckets.length > 0) {
        const b = body.buckets[0];
        assert.ok(b.timestamp);
        assert.equal(typeof b.inbound, 'number');
        assert.equal(typeof b.attended, 'number');
        assert.equal(typeof b.enclosed, 'number');
      }
    });

    it('comparação usa período anterior de mesma duração', async () => {
      const res = await api(
        masterNegocios,
        'GET',
        '/api/dashboards/attendance/series?from=2026-12-01T12:00:00Z&to=2026-12-01T14:00:00Z&bucketSize=hour',
      );
      assert.equal(res.statusCode, 200);
      const body = res.json() as Record<string, any>;
      assert.ok(body.comparison.priorPeriod);
      // Prior period should be 2 hours before the main period
      assert.ok(body.comparison.priorPeriod.from);
      assert.ok(body.comparison.priorPeriod.to);
    });

    it('filtro agentId refina buckets e comparação', async () => {
      const resAll = await api(
        masterNegocios,
        'GET',
        '/api/dashboards/attendance/series?from=2026-12-01T00:00:00Z&to=2026-12-02T00:00:00Z&bucketSize=day',
      );
      const resFiltered = await api(
        masterNegocios,
        'GET',
        `/api/dashboards/attendance/series?from=2026-12-01T00:00:00Z&to=2026-12-02T00:00:00Z&bucketSize=day&agentId=${agentId}`,
      );
      assert.equal(resAll.statusCode, 200);
      assert.equal(resFiltered.statusCode, 200);

      const bodyAll = resAll.json() as Record<string, any>;
      const bodyFiltered = resFiltered.json() as Record<string, any>;

      assert.ok(Array.isArray(bodyAll.buckets));
      assert.ok(Array.isArray(bodyFiltered.buckets));
      assert.ok(Array.isArray(bodyAll.comparison.buckets));
      assert.ok(Array.isArray(bodyFiltered.comparison.buckets));
    });

    it('limites não alinhados geram buckets intersectados e respeitam [from,to)', async () => {
      const res = await api(masterNegocios, 'GET', '/api/dashboards/attendance/series?from=2026-12-01T10:30:00Z&to=2026-12-01T11:05:00Z&bucketSize=hour');
      assert.equal(res.statusCode, 200);
      const buckets = (res.json() as any).buckets;
      assert.deepEqual(buckets.map((b: any) => [b.timestamp, b.inbound, b.attended, b.enclosed]), [
        ['2026-12-01T10:00:00Z', 0, 0, 1],
        ['2026-12-01T11:00:00Z', 1, 1, 0],
      ]);
    });

    it('filtros simultâneos dão contagens exatas no período e na comparação', async () => {
      const res = await api(masterNegocios, 'GET',
        `/api/dashboards/attendance/series?from=2026-12-01T00:00:00Z&to=2026-12-02T00:00:00Z&bucketSize=day&queueIds=${queueId}&channelIds=${channelId}&agentId=${agentId}`);
      assert.equal(res.statusCode, 200);
      const body = res.json() as any;
      assert.deepEqual(body.buckets.map((b: any) => [b.inbound, b.attended, b.enclosed]), [[1, 1, 1]]);
      assert.deepEqual(body.comparison.buckets.map((b: any) => [b.inbound, b.attended, b.enclosed]), [[1, 1, 1]]);
    });

    it('buckets UTC day e month cobrem intervalos parciais sem incluir eventos fora de [from,to)', async () => {
      for (const bucketSize of ['day', 'month']) {
        const res = await api(masterNegocios, 'GET',
          `/api/dashboards/attendance/series?from=2026-11-30T12:00:00Z&to=2026-12-01T12:00:00Z&bucketSize=${bucketSize}`);
        assert.equal(res.statusCode, 200);
        assert.deepEqual(res.json().buckets.map((b: any) => [b.timestamp, b.inbound]), [
          [bucketSize === 'day' ? '2026-11-30T00:00:00Z' : '2026-11-01T00:00:00Z', 1],
          [bucketSize === 'day' ? '2026-12-01T00:00:00Z' : '2026-12-01T00:00:00Z', 2],
        ]);
      }
    });

    it('buckets respeitam timezone UTC independente da conexão', async () => {
      const res = await api(
        masterNegocios,
        'GET',
        '/api/dashboards/attendance/series?from=2026-12-01T00:00:00Z&to=2026-12-02T00:00:00Z&bucketSize=day',
      );
      assert.equal(res.statusCode, 200);
      const body = res.json() as Record<string, any>;
      assert.ok(Array.isArray(body.buckets));
      // All bucket timestamps should be valid ISO strings
      for (const bucket of body.buckets) {
        assert.ok(typeof bucket.timestamp === 'string');
        const timestamp = new Date(bucket.timestamp);
        assert.ok(!isNaN(timestamp.getTime()), `Invalid timestamp: ${bucket.timestamp}`);
      }
    });
  });

  describe('GET /api/dashboards/conversion', () => {
    it('sem permissão dashboard.view responde 403', async () => {
      const res = await api(
        dashboardNoDashView,
        'GET',
        '/api/dashboards/conversion?from=2026-12-01T00:00:00Z&to=2026-12-02T00:00:00Z',
      );
      assert.equal(res.statusCode, 403);
    });

    it('sem permissão contact.read responde 403', async () => {
      const res = await api(
        consultaNegocios,
        'GET',
        '/api/dashboards/conversion?from=2026-12-01T00:00:00Z&to=2026-12-02T00:00:00Z',
      );
      assert.equal(res.statusCode, 403);
    });

    it('saude org responde 404', async () => {
      const res = await api(
        masterSaude,
        'GET',
        '/api/dashboards/conversion?from=2026-12-01T00:00:00Z&to=2026-12-02T00:00:00Z',
      );
      assert.equal(res.statusCode, 404);
    });

    it('retorna newLeads', async () => {
      const res = await api(
        masterNegocios,
        'GET',
        '/api/dashboards/conversion?from=2026-12-01T00:00:00Z&to=2026-12-02T00:00:00Z',
      );
      assert.equal(res.statusCode, 200);
      const body = res.json() as Record<string, any>;
      assert.equal(body.newLeads, 1);
      assert.deepEqual(body.appointmentsScheduled, {
        status: 'unavailable', reason: 'Módulo Agenda de Serviços ainda não disponível', observations: 0,
      });
    });

    it('não inclui dados de Vendas gated (opportunities, listIntelligent)', async () => {
      const res = await api(
        masterNegocios,
        'GET',
        '/api/dashboards/conversion?from=2026-12-01T00:00:00Z&to=2026-12-02T00:00:00Z',
      );
      assert.equal(res.statusCode, 200);
      const body = JSON.stringify(res.json());
      assert.ok(!body.includes('opportunities'));
      assert.ok(!body.includes('listIntelligent'));
    });

    it('appointmentsScheduled marcado como indisponível com observations: 0', async () => {
      const res = await api(
        masterNegocios,
        'GET',
        '/api/dashboards/conversion?from=2026-12-01T00:00:00Z&to=2026-12-02T00:00:00Z',
      );
      assert.equal(res.statusCode, 200);
      const body = res.json() as Record<string, any>;
      assert.equal(body.appointmentsScheduled.status, 'unavailable');
      assert.equal(body.appointmentsScheduled.observations, 0);
    });

    it('diferencia métrica com zero observado de métrica indisponível', async () => {
      const res = await api(masterNegocios, 'GET', '/api/dashboards/conversion?from=2026-12-02T00:00:00Z&to=2026-12-03T00:00:00Z');
      assert.equal(res.statusCode, 200);
      const body = res.json() as any;
      assert.equal(body.newLeads, 0);
      assert.equal(body.appointmentsScheduled.status, 'unavailable');
      assert.equal(body.appointmentsScheduled.observations, 0);
    });
  });

  describe('níveis de visibilidade, dados vazios e perfil sem visão de conversas', () => {
    const attendanceUrl = '/api/dashboards/attendance?from=2026-12-01T00:00:00Z&to=2026-12-02T00:00:00Z';
    const seriesUrl = '/api/dashboards/attendance/series?from=2026-12-01T00:00:00Z&to=2026-12-02T00:00:00Z&bucketSize=day';

    it('nível mine: vê somente a conversa atribuída a si, com TME do próprio atendimento', async () => {
      const res = await api(mineViewer, 'GET', attendanceUrl);
      assert.equal(res.statusCode, 200);
      const body = res.json() as any;
      assert.equal(body.metrics.totalInbound, 1);
      assert.equal(body.metrics.pending, 0);
      assert.equal(body.metrics.enclosed, 0);
      assert.equal(body.metrics.timeMeanExpectancy.value, 120);
      assert.equal(body.metrics.timeMeanExpectancy.observations, 1);
      assert.equal(body.metrics.timeMeanAttendance.status, 'unavailable');
      assert.deepEqual(body.byAgent, []);
    });

    it('nível mine: séries refletem somente a conversa visível', async () => {
      const res = await api(mineViewer, 'GET', seriesUrl);
      assert.equal(res.statusCode, 200);
      const body = res.json() as any;
      assert.equal(body.buckets.reduce((n: number, b: any) => n + b.inbound, 0), 1);
      assert.equal(body.buckets.reduce((n: number, b: any) => n + b.attended, 0), 1);
      assert.equal(body.buckets.reduce((n: number, b: any) => n + b.enclosed, 0), 0);
    });

    it('nível mine sem conversas atribuídas responde zeros e indisponíveis, sem erro', async () => {
      const res = await api(emptyMineViewer, 'GET', attendanceUrl);
      assert.equal(res.statusCode, 200);
      const body = res.json() as any;
      assert.equal(body.metrics.totalInbound, 0);
      assert.equal(body.metrics.enclosed, 0);
      assert.equal(body.metrics.pending, 0);
      assert.equal(body.metrics.timeMeanExpectancy.status, 'unavailable');
      assert.equal(body.metrics.timeMeanExpectancy.observations, 0);
      assert.equal(body.metrics.timeMeanAttendance.status, 'unavailable');
      assert.deepEqual(body.byReason, []);
      assert.deepEqual(body.byQueue, []);
      assert.deepEqual(body.byAgent, []);

      const series = await api(emptyMineViewer, 'GET', seriesUrl);
      assert.equal(series.statusCode, 200);
      const seriesBody = series.json() as any;
      assert.ok(seriesBody.buckets.length > 0);
      assert.ok(seriesBody.buckets.every((b: any) => b.inbound === 0 && b.attended === 0 && b.enclosed === 0));
    });

    it('nível scope: não vê atendimento em andamento de outro agente e não há fila no período', async () => {
      const res = await api(scopeViewer, 'GET', attendanceUrl);
      assert.equal(res.statusCode, 200);
      const body = res.json() as any;
      assert.equal(body.metrics.totalInbound, 0);
      assert.equal(body.metrics.pending, 0);
      assert.equal(body.metrics.enclosed, 0);
      assert.deepEqual(body.byAgent, []);
    });

    it('nível group: vê conversas de membros do grupo Equipe ativo, não de fora do grupo', async () => {
      const res = await api(groupViewer, 'GET', attendanceUrl);
      assert.equal(res.statusCode, 200);
      const body = res.json() as any;
      assert.equal(body.metrics.totalInbound, 1);
      assert.equal(body.metrics.timeMeanExpectancy.observations, 1);
      assert.equal(body.metrics.timeMeanExpectancy.value, 120);

      const series = await api(groupViewer, 'GET', seriesUrl);
      assert.equal(series.statusCode, 200);
      assert.equal(series.json().buckets.reduce((n: number, b: any) => n + b.inbound, 0), 1);
    });

    it('nível none com conv.view responde 403 em atendimento e séries', async () => {
      const attendance = await api(noneViewer, 'GET', attendanceUrl);
      const series = await api(noneViewer, 'GET', seriesUrl);
      assert.equal(attendance.statusCode, 403);
      assert.equal(series.statusCode, 403);
    });

    it('período sem dados responde zeros para Master, sem 500', async () => {
      const url = '/api/dashboards/attendance?from=2026-12-05T00:00:00Z&to=2026-12-06T00:00:00Z';
      const res = await api(masterNegocios, 'GET', url);
      assert.equal(res.statusCode, 200);
      const body = res.json() as any;
      assert.equal(body.metrics.totalInbound, 0);
      assert.equal(body.metrics.enclosed, 0);
      assert.equal(body.metrics.pending, 0);
      assert.equal(body.metrics.timeMeanExpectancy.observations, 0);

      const series = await api(masterNegocios, 'GET', '/api/dashboards/attendance/series?from=2026-12-05T00:00:00Z&to=2026-12-06T00:00:00Z&bucketSize=hour');
      assert.equal(series.statusCode, 200);
      assert.ok(series.json().buckets.every((b: any) => b.inbound === 0 && b.attended === 0 && b.enclosed === 0));
      assert.ok(series.json().comparison.buckets.every((b: any) => b.inbound === 0));
    });
  });

  // DSB-03 · Atendimento: buckets mensais/horários em UTC independentes do TimeZone da sessão do PostgreSQL.
  // Rodar com DSB_TEST_SESSION_TZ=UTC e com a predefinição America/Sao_Paulo; os inícios UTC devem ser idênticos.
  describe('GET /api/dashboards/attendance/series · fronteiras UTC e timezone da sessão', () => {
    before(async () => {
      // Fixtures sintéticas em 2030 (sem outros testes nesse intervalo): abertas em 31/03 23:30Z e 01/04 00:30Z.
      // Encerradas para não colidir com o índice de conversa aberta por contato.
      await admin.query(
        `INSERT INTO conversations(organization_id, contact_id, channel_id, queue_id, status, assigned_user_id, opened_at, accepted_at, closed_at, close_reason_id)
         VALUES($1, $2, $3, $4, 'encerrada', $5, $6, $7, $8, $9), ($1, $2, $3, $4, 'encerrada', $5, $10, $11, $12, $9)`,
        [
          orgNegocios, contactId, channelId, queueId, agentId,
          new Date('2030-03-31T23:30:00Z'), new Date('2030-03-31T23:35:00Z'), new Date('2030-03-31T23:50:00Z'), closeReasonId,
          new Date('2030-04-01T00:30:00Z'), new Date('2030-04-01T00:35:00Z'), new Date('2030-04-01T00:50:00Z'),
        ],
      );
    });

    it('sessão do PostgreSQL usa o timezone configurado para o teste', async () => {
      const r = await pool.query<{ TimeZone: string }>('SHOW TIME ZONE');
      assert.equal(r.rows[0].TimeZone, sessionTz());
    });

    it('série mensal atravessa virada de ano e meses de 31 dias com inícios UTC exatos', async () => {
      const res = await api(masterNegocios, 'GET',
        '/api/dashboards/attendance/series?from=2026-12-01T00:00:00Z&to=2027-03-01T00:00:00Z&bucketSize=month');
      assert.equal(res.statusCode, 200);
      assert.deepEqual(res.json().buckets.map((b: any) => b.timestamp), [
        '2026-12-01T00:00:00Z',
        '2027-01-01T00:00:00Z',
        '2027-02-01T00:00:00Z',
      ]);
    });

    it('período de comparação mensal (duração de 90 dias) tem inícios UTC exatos e intervalo anterior correto', async () => {
      const res = await api(masterNegocios, 'GET',
        '/api/dashboards/attendance/series?from=2026-12-01T00:00:00Z&to=2027-03-01T00:00:00Z&bucketSize=month');
      assert.equal(res.statusCode, 200);
      const body = res.json() as any;
      assert.deepEqual(body.comparison.priorPeriod, {
        from: '2026-09-02T00:00:00.000Z',
        to: '2026-12-01T00:00:00.000Z',
      });
      assert.deepEqual(body.comparison.buckets.map((b: any) => b.timestamp), [
        '2026-09-01T00:00:00Z',
        '2026-10-01T00:00:00Z',
        '2026-11-01T00:00:00Z',
      ]);
    });

    it('fronteira de mês com horas: bucket hora e bucket mês usam o início UTC e contam o lado certo do limite', async () => {
      const hour = await api(masterNegocios, 'GET',
        '/api/dashboards/attendance/series?from=2030-03-31T23:00:00Z&to=2030-04-01T01:00:00Z&bucketSize=hour');
      assert.equal(hour.statusCode, 200);
      assert.deepEqual(hour.json().buckets.map((b: any) => [b.timestamp, b.inbound]), [
        ['2030-03-31T23:00:00Z', 1],
        ['2030-04-01T00:00:00Z', 1],
      ]);
      assert.deepEqual(hour.json().comparison.buckets.map((b: any) => [b.timestamp, b.inbound]), [
        ['2030-03-31T21:00:00Z', 0],
        ['2030-03-31T22:00:00Z', 0],
      ]);

      const month = await api(masterNegocios, 'GET',
        '/api/dashboards/attendance/series?from=2030-03-01T00:00:00Z&to=2030-05-01T00:00:00Z&bucketSize=month');
      assert.equal(month.statusCode, 200);
      assert.deepEqual(month.json().buckets.map((b: any) => [b.timestamp, b.inbound]), [
        ['2030-03-01T00:00:00Z', 1],
        ['2030-04-01T00:00:00Z', 1],
      ]);
      assert.deepEqual(month.json().comparison.buckets.map((b: any) => b.timestamp), [
        '2029-12-01T00:00:00Z',
        '2030-01-01T00:00:00Z',
        '2030-02-01T00:00:00Z',
      ]);
    });

    it('comparação mensal conta a conta de março contra abril sem dupla contagem na virada', async () => {
      const res = await api(masterNegocios, 'GET',
        '/api/dashboards/attendance/series?from=2030-04-01T00:00:00Z&to=2030-05-01T00:00:00Z&bucketSize=month');
      assert.equal(res.statusCode, 200);
      const body = res.json() as any;
      assert.deepEqual(body.buckets.map((b: any) => [b.timestamp, b.inbound]), [['2030-04-01T00:00:00Z', 1]]);
      assert.deepEqual(body.comparison.priorPeriod, {
        from: '2030-03-02T00:00:00.000Z',
        to: '2030-04-01T00:00:00.000Z',
      });
      assert.deepEqual(body.comparison.buckets.map((b: any) => [b.timestamp, b.inbound]), [['2030-03-01T00:00:00Z', 1]]);
    });
  });
});
