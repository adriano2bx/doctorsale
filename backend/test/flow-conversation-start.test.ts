/**
 * FLW-12 · iniciar conversa a partir do flow · PostgreSQL descartável (migração 0052).
 * Requer DATABASE_APP_URL (papel doctorsale_app: RLS e grants ativos) e DATABASE_URL (privilegiado, só para fixtures e
 * para a prova de rollback). A API permanece bloqueada; a transação interna é exercitada diretamente com dados sintéticos.
 * Contrato: docs/contracts/LOCAL-FLOWS.md, seção 17.
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, randomBytes } from 'node:crypto';
import { Writable } from 'node:stream';
import pg from 'pg';
import Fastify from 'fastify';
import type { FastifyInstance } from 'fastify';
import { buildApp, visibility, type Principal } from '../src/app.js';
import { loadAppConfig, type AppConfig } from '../src/config.js';
import { loadUserAccess } from '../src/access-scope.js';
import { HttpError, withTenant } from '../src/db.js';
import { flowConversationDraft, registerFlowRoutes } from '../src/flows.js';
import { latestMigrationVersion } from '../src/migrations.js';
import { hashPassword } from '../src/security.js';
import { enableImplementationPermissions } from './implementation-permission-gates.js';

const PASSWORD = `senha-${randomBytes(12).toString('hex')}`;
const cfg: AppConfig = {
  env: 'development', port: 3000, publicOrigin: 'http://127.0.0.1:18092',
  cookieSecure: false, sessionTtlHours: 8, simulatedChannel: false,
  loginThrottleKey: Buffer.alloc(32, 9),
  db: { host: 'db', port: 5432, database: 'doctorsale', user: 'postgres', password: 'qa-only' },
};
const TOTAL_PERMS = ['flow.view', 'flow.view_global', 'flow.create', 'flow.edit', 'flow.assign', 'flow.move', 'flow.close',
  'flow.config.manage', 'conv.view', 'conv.accept', 'contact.read', 'channels.view_all', 'queues.view_all'];
const SCOPED_PERMS = ['flow.view', 'flow.create', 'flow.move', 'flow.close', 'conv.view', 'conv.accept', 'contact.read'];
const PREVIOUS_GATE_PERMS = ['flow.view', 'conv.view', 'conv.accept', 'contact.read'];
const draftConfig = { env: 'development', simulatedChannel: true } as const;

interface Actor { cookie: string; userId: string; orgId: string; label: string; principal: Principal }

it('FLW-12 autentica e bloqueia ambos os métodos sem consultar o pool de negócio', async () => {
  const app = Fastify();
  const calls: string[] = [];
  const pool = new Proxy({} as pg.Pool, { get() { assert.fail('o gate consultou o pool de negócio'); } });
  registerFlowRoutes(app, {
    pool,
    requireAuth: async () => {
      calls.push('auth');
      return {} as Principal;
    },
    need: () => assert.fail('permissões existentes não liberam o gate'),
    visibility: () => assert.fail('o gate consultou a visibilidade da conversa'),
  });
  try {
    for (const method of ['GET', 'POST'] as const) {
      const res = await app.inject({ method, url: '/api/flows/nao-e-uuid/conversation-start' });
      assert.equal(res.statusCode, 403);
      assert.equal(res.json().code, 'conversation_start_blocked');
    }
    assert.deepEqual(calls, ['auth', 'auth']);
  } finally {
    await app.close();
  }
});

describe('FLW-12 · iniciar conversa a partir do flow · tenant, permissões, escopo, CONV-05, idempotência e rollback', {
  skip: !(process.env.DATABASE_URL && process.env.DATABASE_APP_URL) && 'defina DATABASE_URL e DATABASE_APP_URL',
}, () => {
  let restoreImplementationPermissions = () => {};
  let app: FastifyInstance;
  let pool: pg.Pool;
  let admin: pg.Pool;
  let logs = '';
  let orgA = '';
  let orgB = '';
  let total: Actor;
  let escopo: Actor;
  let flowOutsideConversationScope: Actor;
  const withoutPermission = new Map<string, Actor>();
  let masterB: Actor;
  let defOpp = '';
  let stNovo = '';
  let stGanho = '';
  let stPerdido = '';
  let stCancelado = '';
  let reasonLoss = '';
  let reasonCancel = '';
  let chA = '';
  let chB = '';
  let chC = '';
  let qA1 = '';
  let qA2 = '';
  let qB1 = '';
  let contactA = '';
  let contactB = '';
  let contactC = '';
  let contactD = '';
  let contactE = '';
  let contactF = '';
  let contactG = '';
  let contactH = '';
  let contactI = '';
  let f1 = '';
  let f2 = '';
  let f3 = '';
  let f5 = '';
  let f6 = '';
  let f7 = '';
  let f8 = '';
  let f9 = '';
  let f10 = '';
  let f11 = '';
  let f4 = '';
  let convF1 = '';
  let convF2 = '';

  async function login(slug: string, email: string): Promise<string> {
    const res = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { orgSlug: slug, email, password: PASSWORD } });
    assert.equal(res.statusCode, 200, `login falhou: ${res.statusCode}`);
    return res.cookies.find((c) => c.name === 'ds_session')?.value ?? '';
  }
  async function makeOrg(slug: string): Promise<string> {
    const r = await admin.query('INSERT INTO organizations(slug, name, org_type) VALUES($1, $2, $3) RETURNING id', [slug, `Org ${slug}`, 'negocios']);
    await admin.query('SELECT public.access_create_default_profiles($1)', [r.rows[0].id]);
    return r.rows[0].id;
  }
  async function customProfile(orgId: string, name: string, perms: string[], view: string): Promise<string> {
    const r = await admin.query(`INSERT INTO access_profiles(organization_id, name, conversation_view, contact_view)
      VALUES($1, $2, $3, 'all') RETURNING id`,
      [orgId, name, view]);
    for (const perm of perms) {
      await admin.query('INSERT INTO access_profile_permissions(organization_id, profile_id, permission) VALUES($1, $2, $3)', [orgId, r.rows[0].id, perm]);
    }
    return r.rows[0].id;
  }
  async function makeUser(orgId: string, profile: string, label: string): Promise<string> {
    const hash = await hashPassword(PASSWORD);
    const r = await admin.query(
      `INSERT INTO users(organization_id, email_norm, full_name, password_hash, role, profile_id, status, created_at)
       VALUES($1, $2, $3, $4, 'agente', $5, 'ativo', now()) RETURNING id`,
      [orgId, `${label}-${orgId.slice(0, 8)}@test.local`, `Usuário Sintético ${label}`, hash, profile]);
    return r.rows[0].id;
  }
  async function actorFor(slug: string, orgId: string, userId: string, label: string): Promise<Actor> {
    const cookie = await login(slug, `${label}-${orgId.slice(0, 8)}@test.local`);
    const access = await withTenant(pool, orgId, (c) => loadUserAccess(c, userId));
    assert.ok(access);
    const principal: Principal = {
      sessionId: '', userId, orgId, orgName: `Org ${slug}`, orgSlug: slug, orgType: 'negocios',
      userName: access.name, profile: { id: access.profileId, name: access.profileName, isMaster: access.isMaster },
      conversationView: access.conversationView, contactView: access.contactView, permissions: access.permissions,
      channelIds: access.channels.map((channel) => channel.id), queueIds: access.queues.map((queue) => queue.id),
      scope: { channels: access.channels, queues: access.queues },
    };
    return { cookie, userId, orgId, label, principal };
  }
  async function api(actor: Actor | null, method: string, url: string, payload?: unknown, target = app, origin = cfg.publicOrigin, secureCookie = false) {
    return target.inject({
      method: method as any, url, headers: { origin },
      cookies: actor ? { [secureCookie ? '__Host-ds_session' : 'ds_session']: actor.cookie } : undefined,
      payload: (payload ?? (method === 'GET' ? undefined : {})) as any,
    });
  }
  async function ok(actor: Actor, method: string, url: string, payload?: unknown, status = 200) {
    const res = await api(actor, method, url, payload);
    assert.equal(res.statusCode, status, `${method} ${url} (${actor.label}) → ${res.statusCode} ${res.body}`);
    return res.json();
  }
  const readDraft = (actor: Actor, id: string, config: Pick<AppConfig, 'env' | 'simulatedChannel'> = draftConfig) =>
    flowConversationDraft.options(pool, actor.principal, id, visibility, config);
  const startDraft = (actor: Actor, id: string, body: ReturnType<typeof startBody>, config: Pick<AppConfig, 'env' | 'simulatedChannel'> = draftConfig) =>
    flowConversationDraft.start(pool, actor.principal, id, { channelId: body.channelId, queueId: body.queueId, key: body.idempotencyKey }, visibility, config);
  async function draftError(actor: Actor, id: string, body: ReturnType<typeof startBody>, code: string) {
    let rejected: HttpError | undefined;
    await assert.rejects(startDraft(actor, id, body), (err: unknown) => {
      assert.ok(err instanceof HttpError);
      assert.equal(err.status, 409);
      assert.equal(err.code, code);
      rejected = err;
      return true;
    });
    return rejected!;
  }
  async function count(sql: string, params: unknown[]): Promise<number> {
    return Number((await admin.query(sql, params)).rows[0].n);
  }
  async function newContact(orgId: string, label: string, phone: string): Promise<string> {
    const r = await admin.query(
      `INSERT INTO contacts(organization_id, full_name, phone_digits, email_norm, status, relationship, category)
       VALUES($1, $2, $3, NULL, 'Ativo', 'Cliente', 'Cliente') RETURNING id`, [orgId, `Contato Sintético ${label}`, phone]);
    return r.rows[0].id;
  }
  async function newFlow(actor: Actor, title: string, contactId: string | null, responsibleUserId: string): Promise<string> {
    const body: Record<string, unknown> = { kind: 'opportunity', definitionId: defOpp, title, responsibleUserId };
    if (contactId) body.contactId = contactId;
    return (await ok(actor, 'POST', '/api/flows', body, 201)).id;
  }
  function startBody(channelId: string, queueId: string, key = randomUUID()) {
    return { channelId, queueId, idempotencyKey: key };
  }

  before(async () => {
    restoreImplementationPermissions = enableImplementationPermissions('flow.move', 'flow.close', 'flow.view_global');
    if (!process.env.DATABASE_URL || !process.env.DATABASE_APP_URL) throw new Error('DATABASE_URL e DATABASE_APP_URL devem estar definidas');
    pool = new pg.Pool({ connectionString: process.env.DATABASE_APP_URL });
    admin = new pg.Pool({ connectionString: process.env.DATABASE_URL });
    const logStream = new Writable({ write(chunk, _enc, cb) { logs += chunk.toString(); cb(); } });
    app = await buildApp(cfg, pool, latestMigrationVersion(), await hashPassword('dummy-login-password'), logStream);

    const stamp = Date.now().toString(36);
    const slugA = `flw12-a-${stamp}`;
    orgA = await makeOrg(slugA);
    orgB = await makeOrg(`flw12-b-${stamp}`);

    const pTotal = await customProfile(orgA, 'FLW12 total sintético', TOTAL_PERMS, 'all');
    const pEscopo = await customProfile(orgA, 'FLW12 escopo sintético', SCOPED_PERMS, 'scope');
    const uTotal = await makeUser(orgA, pTotal, 'total');
    const uEscopo = await makeUser(orgA, pEscopo, 'escopo');
    const masterBProfile = (await admin.query("SELECT id FROM access_profiles WHERE organization_id = $1 AND name = 'Master'", [orgB])).rows[0].id;
    const uMasterB = await makeUser(orgB, masterBProfile, 'masterb');

    chA = (await admin.query(`INSERT INTO channels(organization_id, name, kind) VALUES($1, 'Canal Sintético A', 'simulado') RETURNING id`, [orgA])).rows[0].id;
    chB = (await admin.query(`INSERT INTO channels(organization_id, name, kind) VALUES($1, 'Canal Sintético B', 'simulado') RETURNING id`, [orgA])).rows[0].id;
    chC = (await admin.query(`INSERT INTO channels(organization_id, name, kind, connection_state) VALUES($1, 'Canal Sintético C', 'simulado', 'disconnected') RETURNING id`, [orgA])).rows[0].id;
    qA1 = (await admin.query(`INSERT INTO queues(organization_id, channel_id, name, kind) VALUES($1, $2, 'Fila Sintética A1', 'entrada') RETURNING id`, [orgA, chA])).rows[0].id;
    qA2 = (await admin.query(`INSERT INTO queues(organization_id, channel_id, name, kind, active) VALUES($1, $2, 'Fila Sintética A2 inativa', 'entrada', false) RETURNING id`, [orgA, chA])).rows[0].id;
    qB1 = (await admin.query(`INSERT INTO queues(organization_id, channel_id, name, kind) VALUES($1, $2, 'Fila Sintética B1', 'entrada') RETURNING id`, [orgA, chB])).rows[0].id;
    // Escopo restrito: somente canal A e fila A1.
    await admin.query('INSERT INTO user_channels(organization_id, user_id, channel_id) VALUES($1, $2, $3)', [orgA, uEscopo, chA]);
    await admin.query('INSERT INTO user_queues(organization_id, user_id, queue_id) VALUES($1, $2, $3)', [orgA, uEscopo, qA1]);

    contactA = await newContact(orgA, 'A', '5511900100001');
    contactB = await newContact(orgA, 'B', '5511900100002');
    contactC = await newContact(orgA, 'C', '5511900100003');
    contactD = await newContact(orgA, 'D', '5511900100004');
    contactE = await newContact(orgA, 'E', '5511900100005');
    contactF = await newContact(orgA, 'F', '5511900100006');
    contactG = await newContact(orgA, 'G', '5511900100007');
    contactH = await newContact(orgA, 'H', '5511900100008');
    contactI = await newContact(orgA, 'I', '5511900100009');

    total = await actorFor(slugA, orgA, uTotal, 'total');
    escopo = await actorFor(slugA, orgA, uEscopo, 'escopo');
    const pFlowOutsideConvScope = await customProfile(orgA, 'FLW12 Flow global, conversas minhas', TOTAL_PERMS, 'mine');
    const uFlowOutsideConvScope = await makeUser(orgA, pFlowOutsideConvScope, 'flow-global-conv-mine');
    flowOutsideConversationScope = await actorFor(slugA, orgA, uFlowOutsideConvScope, 'flow-global-conv-mine');
    for (const perm of PREVIOUS_GATE_PERMS) {
      const profile = await customProfile(orgA, `FLW12 sem ${perm}`, TOTAL_PERMS.filter((key) => key !== perm), 'all');
      const label = `sem-${perm.replace('.', '-')}`;
      const userId = await makeUser(orgA, profile, label);
      withoutPermission.set(perm, await actorFor(slugA, orgA, userId, label));
    }
    masterB = await actorFor(`flw12-b-${stamp}`, orgB, uMasterB, 'masterb');

    // Modelo de oportunidade sintético, ativado pela API (FLW-19).
    const def = await ok(total, 'POST', '/api/flow-definitions', { kind: 'opportunity', name: 'Funil Sintético FLW-12' }, 201);
    defOpp = def.id;
    stNovo = (await ok(total, 'POST', `/api/flow-definitions/${defOpp}/stages`, { name: 'Novo sintético', percent: 10, role: 'open' }, 201)).id;
    stGanho = (await ok(total, 'POST', `/api/flow-definitions/${defOpp}/stages`, { name: 'Ganho sintético', percent: 100, role: 'won' }, 201)).id;
    stPerdido = (await ok(total, 'POST', `/api/flow-definitions/${defOpp}/stages`, { name: 'Perdido sintético', percent: 100, role: 'lost' }, 201)).id;
    stCancelado = (await ok(total, 'POST', `/api/flow-definitions/${defOpp}/stages`, { name: 'Cancelado sintético', percent: 100, role: 'cancelled' }, 201)).id;
    reasonLoss = (await ok(total, 'POST', '/api/flow-close-reasons', { kind: 'loss', name: 'Perda sintética' }, 201)).id;
    reasonCancel = (await ok(total, 'POST', '/api/flow-close-reasons', { kind: 'cancel', name: 'Cancelamento sintético' }, 201)).id;
    await ok(total, 'PATCH', `/api/flow-definitions/${defOpp}`, { active: true });

    f1 = await newFlow(total, 'Oportunidade Sintética 1', contactA, total.userId);
    f5 = await newFlow(total, 'Oportunidade Sintética 5', contactA, total.userId);
    f2 = await newFlow(escopo, 'Oportunidade Sintética 2', contactB, escopo.userId);
    f3 = await newFlow(total, 'Oportunidade Sintética 3 sem contato', null, total.userId);
    f4 = await newFlow(total, 'Oportunidade Sintética 4 encerrar', contactC, total.userId);
    f6 = await newFlow(total, 'Oportunidade Sintética 6', contactD, total.userId);
    f7 = await newFlow(total, 'Oportunidade Sintética 7', contactE, total.userId);
    f8 = await newFlow(total, 'Oportunidade Sintética 8 falha', contactF, total.userId);
    f9 = await newFlow(total, 'Oportunidade Sintética 9', contactG, total.userId);
    f10 = await newFlow(escopo, 'Oportunidade Sintética 10', contactH, escopo.userId);
    f11 = await newFlow(total, 'Oportunidade Sintética 11', contactI, total.userId);
    // Encerra f4 como Cancelado (flow encerrado não inicia conversa).
    const f4card = await ok(total, 'GET', `/api/flows/${f4}`);
    await ok(total, 'POST', `/api/flows/${f4}/move`, { stageId: stCancelado, closeReasonId: reasonCancel, expectedVersion: f4card.version });
  });

  after(async () => {
    await app?.close();
    await pool?.end();
    await admin?.end();
    restoreImplementationPermissions();
    void logs;
  });

  const blockedBody = { error: {
    code: 'conversation_start_blocked',
    message: 'Iniciar conversa aguarda uma definição aprovada de permissão.',
  } };

  async function assertBlocked(actor: Actor, id: string, body = startBody(chA, qA1), target = app, origin = cfg.publicOrigin, secureCookie = false) {
    for (const method of ['GET', 'POST']) {
      const res = await api(actor, method, `/api/flows/${id}/conversation-start`, method === 'POST' ? body : undefined, target, origin, secureCookie);
      assert.equal(res.statusCode, 403);
      assert.deepEqual(res.json(), blockedBody);
    }
  }

  async function businessCounts() {
    return (await admin.query(`
      SELECT
        (SELECT count(*) FROM conversations WHERE organization_id = ANY($1::uuid[])) AS conversations,
        (SELECT count(*) FROM conversation_events WHERE organization_id = ANY($1::uuid[])) AS events,
        (SELECT count(*) FROM flow_conversation_starts WHERE organization_id = ANY($1::uuid[])) AS starts,
        (SELECT count(*) FROM flow_timeline_events WHERE organization_id = ANY($1::uuid[]) AND event_type = 'conversation_started') AS timeline,
        (SELECT count(*) FROM audit_events WHERE organization_id = ANY($1::uuid[]) AND action = 'flow_conversation_started') AS audit,
        (SELECT count(*) FROM messages WHERE organization_id = ANY($1::uuid[])) AS messages`,
      [[orgA, orgB]])).rows[0];
  }

  it('GET e POST sem sessão respondem 401', async () => {
    for (const method of ['GET', 'POST']) {
      const res = await api(null, method, `/api/flows/${f1}/conversation-start`);
      assert.equal(res.statusCode, 401);
      assert.equal(res.json().error.code, 'unauthenticated');
    }
  });

  for (const perm of PREVIOUS_GATE_PERMS) {
    it(`GET e POST bloqueiam quando falta somente ${perm}`, async () => {
      const actor = withoutPermission.get(perm)!;
      assert.deepEqual([...actor.principal.permissions].sort(), TOTAL_PERMS.filter((key) => key !== perm).sort());
      const before = await businessCounts();
      await assertBlocked(actor, f11);
      assert.deepEqual(await businessCounts(), before);
    });
  }

  it('gate uniforme para Flow visível, fora de escopo, de outro tenant, sem contato, encerrado e inexistente', async () => {
    const before = await businessCounts();
    for (const [actor, id] of [[total, f1], [escopo, f1], [masterB, f1], [total, f3], [total, f4], [total, randomUUID()], [total, 'nao-e-uuid']] as const) {
      await assertBlocked(actor, id);
    }
    await assertBlocked(total, f1, startBody('canal-invalido', 'fila-invalida', 'chave-invalida'));
    const malformedFields = await api(total, 'POST', `/api/flows/${f1}/conversation-start`, { unknown: true });
    assert.equal(malformedFields.statusCode, 403);
    assert.deepEqual(malformedFields.json(), blockedBody);
    assert.deepEqual(await businessCounts(), before);
  });

  it('gate também bloqueia desenvolvimento com flag ligada e produção com flag desligada', async () => {
    const before = await businessCounts();
    const ignoreLogs = new Writable({ write(_chunk, _enc, cb) { cb(); } });
    const passwordHash = await hashPassword('dummy-login-password');
    for (const runtime of [
      { ...cfg, simulatedChannel: true },
      { ...cfg, env: 'production', cookieSecure: true, publicOrigin: 'https://flw12.test.local' },
    ] satisfies AppConfig[]) {
      const target = await buildApp(runtime, pool, latestMigrationVersion(), passwordHash, ignoreLogs);
      try {
        await assertBlocked(total, f1, startBody(chA, qA1), target, runtime.publicOrigin, runtime.cookieSecure);
      } finally {
        await target.close();
      }
    }
    assert.deepEqual(await businessCounts(), before);
  });

  it('carregador rejeita SIMULATED_CHANNEL=1 em produção', () => {
    assert.throws(() => loadAppConfig({ NODE_ENV: 'production', SIMULATED_CHANNEL: '1' }), /Canal simulado não pode ser habilitado em produção/);
  });

  it('opções e transação interna recusam canal simulado com flag desligada ou em produção', async () => {
    const before = await businessCounts();
    const channel = (await admin.query('SELECT provider, connection_state FROM channels WHERE id = $1', [chA])).rows[0];
    assert.deepEqual(channel, { provider: 'local_simulated', connection_state: 'simulated' });
    for (const config of [
      { env: 'development', simulatedChannel: false },
      { env: 'production', simulatedChannel: false },
      { env: 'production', simulatedChannel: true },
    ] as const) {
      const options = await readDraft(total, f1, config);
      assert.equal(options.canStart, false);
      assert.equal(options.blockedReason, 'channel_unavailable');
      assert.equal(options.channels.find((option) => option.id === chA)?.availability, 'unavailable');
      await assert.rejects(startDraft(total, f1, startBody(chA, qA1), config), { status: 409, code: 'channel_unavailable' });
    }
    assert.deepEqual(await businessCounts(), before);
  });

  // As verificações seguintes chamam a lógica interna com fixtures; as rotas continuam bloqueadas.
  // ---------- Regras do flow ----------

  it('flow sem contato vinculado: 409 flow_without_contact, sem protocolo', async () => {
    await draftError(total, f3, startBody(chA, qA1), 'flow_without_contact');
    const opts = await readDraft(total, f3);
    assert.equal(opts.canStart, false);
    assert.equal(opts.blockedReason, 'flow_without_contact');
  });

  it('flow encerrado: 409 flow_closed, sem protocolo', async () => {
    await draftError(total, f4, startBody(chA, qA1), 'flow_closed');
    assert.equal(await count('SELECT count(*)::int AS n FROM conversations WHERE organization_id = $1 AND contact_id = $2', [orgA, contactC]), 0);
  });

  // ---------- Canal, fila e conexão ----------

  it('canal ou fila fora da regra: canal fora do escopo, fila de outro canal, fila inativa → 409 route_unavailable', async () => {
    await draftError(escopo, f10, startBody(chB, qB1), 'route_unavailable');
    await draftError(total, f6, startBody(chA, qB1), 'route_unavailable');
    await draftError(total, f6, startBody(chA, qA2), 'route_unavailable');
    await draftError(total, f6, startBody(chA, randomUUID()), 'route_unavailable');
    assert.equal(await count('SELECT count(*)::int AS n FROM conversations WHERE organization_id = $1 AND contact_id = $2', [orgA, contactD]), 0);
  });

  it('canal sem conexão neste ambiente: 409 channel_unavailable, sem protocolo', async () => {
    const qC = (await admin.query(`INSERT INTO queues(organization_id, channel_id, name, kind) VALUES($1, $2, 'Fila Sintética C1', 'entrada') RETURNING id`, [orgA, chC])).rows[0].id;
    await draftError(total, f6, startBody(chC, qC), 'channel_unavailable');
    assert.equal(await count('SELECT count(*)::int AS n FROM conversations WHERE organization_id = $1 AND contact_id = $2', [orgA, contactD]), 0);
  });

  it('estado simulated de provedor externo não torna o canal disponível', async () => {
    await admin.query("UPDATE channels SET provider = 'meta_cloud' WHERE id = $1", [chB]);
    const before = await businessCounts();
    try {
      const opts = await readDraft(total, f6);
      assert.equal(opts.channels.find((channel) => channel.id === chB)?.availability, 'unavailable');
      await draftError(total, f6, startBody(chB, qB1), 'channel_unavailable');
      assert.deepEqual(await businessCounts(), before);
    } finally {
      await admin.query("UPDATE channels SET provider = 'local_simulated' WHERE id = $1", [chB]);
    }
  });

  // ---------- Leitura de opções ----------

  it('opções respeitam escopo de canal e fila; template indisponível; nada de envio', async () => {
    const totalOpts = await readDraft(total, f6);
    const names = totalOpts.channels.map((c: { name: string }) => c.name).sort();
    assert.deepEqual(names, ['Canal Sintético A', 'Canal Sintético B', 'Canal Sintético C']);
    // Canal sem conexão aparece marcado como indisponível, não como opção iniciável.
    assert.equal(totalOpts.channels.find((c) => c.id === chC)?.availability, 'unavailable');
    assert.equal(totalOpts.channels.find((c) => c.id === chA)?.availability, 'local_simulated');
    const chanA = totalOpts.channels.find((c) => c.id === chA)!;
    assert.deepEqual(chanA.queues.map((q: { name: string }) => q.name), ['Fila Sintética A1']);
    assert.equal(totalOpts.template.status, 'indisponivel');
    assert.equal(totalOpts.window.status, 'nao_verificada');
    assert.equal(totalOpts.consent.status, 'nao_verificado');
    assert.equal(totalOpts.canStart, true);

    const escopoOpts = await readDraft(escopo, f10);
    assert.deepEqual(escopoOpts.channels.map((c: { id: string }) => c.id), [chA]);
    assert.deepEqual(escopoOpts.channels[0].queues.map((q: { id: string }) => q.id), [qA1]);
    const serialized = JSON.stringify(escopoOpts);
    assert.equal(serialized.includes(chB), false, 'canal fora do escopo não aparece');
    assert.equal(serialized.includes('5511900100008'), false, 'telefone não é devolvido');
  });

  // ---------- CONV-05 ----------

  it('sucesso: protocolo em Minhas Conversas, origem e registro no flow; sem mensagem enviada', async () => {
    const key = randomUUID();
    const created = await startDraft(total, f1, startBody(chA, qA1, key));
    convF1 = created.conversation.id;
    assert.equal(created.replayed, false);
    assert.equal(created.conversation.status, 'em_atendimento');
    assert.equal(created.conversation.assignedToMe, true);
    assert.equal(created.conversation.queue.name, 'Fila Sintética A1');
    assert.equal(created.origin.label, 'Conversa iniciada a partir do flow Oportunidade Sintética 1');
    assert.equal(created.send.status, 'aguardando_canal');
    assert.match(created.send.message, /Aguardando canal conectado\/envio não disponível neste ambiente/);
    assert.equal(created.window.status, 'nao_verificada');
    assert.equal(created.consent.status, 'nao_verificado');

    const conv = (await admin.query('SELECT status, assigned_user_id, origin_flow_id, accepted_at FROM conversations WHERE id = $1', [convF1])).rows[0];
    assert.equal(conv.status, 'em_atendimento');
    assert.equal(conv.assigned_user_id, total.userId);
    assert.equal(conv.origin_flow_id, f1);
    assert.notEqual(conv.accepted_at, null);
    assert.equal(await count('SELECT count(*)::int AS n FROM messages WHERE conversation_id = $1', [convF1]), 0, 'nenhuma mensagem gravada');
    const events = (await admin.query('SELECT kind, label FROM conversation_events WHERE conversation_id = $1 ORDER BY kind', [convF1])).rows;
    assert.deepEqual(events.map((e) => e.kind).sort(), ['aberta', 'iniciada_flow']);
    assert.equal(events.find((e) => e.kind === 'iniciada_flow').label, 'Conversa iniciada a partir de um Flow');
    assert.equal(events.some((e) => e.label.includes('Oportunidade Sintética 1')), false, 'evento não persiste o título do Flow na timeline de conversa');
    const start = (await admin.query('SELECT flow_id, conversation_id, idempotency_key FROM flow_conversation_starts WHERE conversation_id = $1', [convF1])).rows[0];
    assert.equal(start.flow_id, f1);
    assert.equal(start.idempotency_key, key);
    const tl = (await admin.query("SELECT conversation_id FROM flow_timeline_events WHERE flow_id = $1 AND event_type = 'conversation_started'", [f1])).rows;
    assert.equal(tl.length, 1);
    assert.equal(tl[0].conversation_id, convF1, 'timeline ligada à conversa');
    assert.equal(await count("SELECT count(*)::int AS n FROM audit_events WHERE organization_id = $1 AND action = 'flow_conversation_started' AND object_id = $2", [orgA, f1]), 1);
  });

  it('o protocolo aparece no detalhe da conversa com a origem e a timeline do flow o liga à conversa', async () => {
    const detail = await ok(total, 'GET', `/api/conversations/${convF1}`);
    assert.equal(detail.status, 'em_atendimento');
    assert.equal(detail.assignedToMe, true);
    assert.deepEqual(detail.origin, { type: 'flow', flowId: f1, flowTitle: 'Oportunidade Sintética 1' });
    const list = await ok(total, 'GET', '/api/conversations?view=minhas');
    assert.ok(list.items.some((i: { id: string }) => i.id === convF1), 'localizado em Minhas Conversas');
    const timeline = await ok(total, 'GET', `/api/flows/${f1}/timeline`);
    const item = timeline.items.find((i: { eventType: string }) => i.eventType === 'conversation_started');
    assert.equal(item.conversationId, convF1);

    // A timeline da conversa exige conv.view, não flow.view: nem o evento nem a origem
    // podem revelar o título do Flow a esse ator.
    const noFlowView = withoutPermission.get('flow.view')!;
    const conversation = await ok(noFlowView, 'GET', `/api/conversations/${convF1}`);
    assert.deepEqual(conversation.origin, { type: 'flow', flowId: null, flowTitle: null });
    const conversationTimeline = await ok(noFlowView, 'GET', `/api/conversations/${convF1}/timeline`);
    assert.equal(conversationTimeline.items.some((e: { label: string }) => e.label.includes('Oportunidade Sintética 1')), false);
    assert.equal(conversationTimeline.items.find((e: { kind: string }) => e.kind === 'iniciada_flow').label,
      'Conversa iniciada a partir de um Flow');

    const noConversationGrant = withoutPermission.get('conv.view')!;
    const flowTimelineWithoutConversationGrant = await ok(noConversationGrant, 'GET', `/api/flows/${f1}/timeline`);
    assert.equal(flowTimelineWithoutConversationGrant.items.find((e: { eventType: string }) => e.eventType === 'conversation_started').conversationId, null);
    const flowTimelineOutsideConversationScope = await ok(flowOutsideConversationScope, 'GET', `/api/flows/${f1}/timeline`);
    assert.equal(flowTimelineOutsideConversationScope.items.find((e: { eventType: string }) => e.eventType === 'conversation_started').conversationId, null);
  });

  it('CONV-05: outro flow do mesmo contato com conversa aberta → 409 conversation_in_progress, sem segundo protocolo', async () => {
    const err = await draftError(total, f5, startBody(chA, qA1), 'conversation_in_progress');
    assert.equal(err.details?.conversationId, convF1);
    assert.deepEqual(err.details?.options, ['open_existing']);
    const opts = await readDraft(total, f5);
    assert.equal(opts.blockedReason, 'conversation_in_progress');
    assert.equal(opts.openConversation?.id, convF1);
    assert.equal(await count('SELECT count(*)::int AS n FROM conversations WHERE organization_id = $1 AND contact_id = $2 AND status IN (\'fila\', \'em_atendimento\')', [orgA, contactA]), 1);
  });

  it('CONV-05 fora do escopo: conversa aberta não visível ao ator não revela id nem fila', async () => {
    // Contato A tem protocolo do total (visão All). O escopo (visão Minhas/Escopo) não vê essa conversa.
    const f12 = await newFlow(escopo, 'Oportunidade Sintética 12', contactA, escopo.userId);
    const err = await draftError(escopo, f12, startBody(chA, qA1), 'conversation_in_progress');
    assert.equal(err.details?.conversationId, null);
    assert.equal(err.details?.queueName, null);
    assert.equal(err.details?.visible, false);
    assert.deepEqual(err.details?.options, ['request_transfer_or_supervisor']);
    const opts = await readDraft(escopo, f12);
    assert.equal(opts.openConversation?.visible, false);
    assert.equal(opts.openConversation?.id, null);
    assert.equal(await count('SELECT count(*)::int AS n FROM conversations WHERE organization_id = $1 AND origin_flow_id = $2', [orgA, f12]), 0);
    const before = await businessCounts();
    await assertBlocked(escopo, f12);
    await assertBlocked(masterB, f12);
    assert.deepEqual(await businessCounts(), before);
  });

  // ---------- Idempotência e concorrência ----------

  it('recuperação após commit com a mesma chave devolve o mesmo protocolo e não duplica', async () => {
    const key = randomUUID();
    const created = await startDraft(total, f2, startBody(chA, qA1, key));
    convF2 = created.conversation.id;
    const beforeRetry = await businessCounts();
    const again = await startDraft(total, f2, startBody(chA, qA1, key));
    assert.equal(again.replayed, true);
    assert.equal(again.conversation.id, convF2);
    await assertBlocked(total, f2, startBody(chA, qA1, key));
    await assertBlocked(masterB, f2, startBody(chA, qA1, key));
    const conflict = await draftError(escopo, f2, startBody(chA, qA1, key), 'idempotency_conflict');
    assert.equal(conflict.details, undefined);
    assert.deepEqual(await businessCounts(), beforeRetry);
    assert.equal(await count('SELECT count(*)::int AS n FROM flow_conversation_starts WHERE organization_id = $1 AND flow_id = $2', [orgA, f2]), 1);
  });

  it('duplo clique (5 requisições paralelas com a mesma chave) gera um único protocolo', async () => {
    const key = randomUUID();
    const results = await Promise.all(Array.from({ length: 5 }, () =>
      startDraft(total, f9, startBody(chA, qA1, key))));
    assert.equal(results.filter((result) => !result.replayed).length, 1);
    assert.equal(new Set(results.map((result) => result.conversation.id)).size, 1);
    assert.equal(await count('SELECT count(*)::int AS n FROM conversations WHERE organization_id = $1 AND origin_flow_id = $2', [orgA, f9]), 1);
    assert.equal(await count('SELECT count(*)::int AS n FROM flow_conversation_starts WHERE organization_id = $1 AND flow_id = $2', [orgA, f9]), 1);
  });

  it('dois flows do mesmo contato iniciados em paralelo produzem um só protocolo', async () => {
    const first = await newFlow(total, 'Corrida sintética 1', contactI, total.userId);
    const second = await newFlow(total, 'Corrida sintética 2', contactI, total.userId);
    const results = await Promise.allSettled([first, second].map((flow) => startDraft(total, flow, startBody(chA, qA1))));
    assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1);
    const rejected = results.find((result) => result.status === 'rejected');
    assert.equal(rejected?.reason.code, 'conversation_in_progress');
    assert.equal(await count('SELECT count(*) AS n FROM conversations WHERE organization_id = $1 AND contact_id = $2', [orgA, contactI]), 1);
    assert.equal(await count('SELECT count(*) AS n FROM flow_conversation_starts WHERE organization_id = $1 AND flow_id = ANY($2::uuid[])', [orgA, [first, second]]), 1);
  });

  it('chave reutilizada em outro flow → 409 idempotency_conflict, sem protocolo novo', async () => {
    const key = randomUUID();
    await startDraft(total, f7, startBody(chA, qA1, key));
    await draftError(total, f6, startBody(chA, qA1, key), 'idempotency_conflict');
    assert.equal(await count('SELECT count(*)::int AS n FROM conversations WHERE organization_id = $1 AND contact_id = $2', [orgA, contactD]), 0);
    assert.equal(await count('SELECT count(*)::int AS n FROM flow_conversation_starts WHERE organization_id = $1 AND flow_id = $2', [orgA, f6]), 0);
  });

  // ---------- Rollback ----------

  it('falha no meio da transação não deixa conversa, evento nem registro parciais', async () => {
    // Gatilho descartável na base de teste: falha ao gravar a linha do tempo do flow f8.
    await admin.query(`CREATE OR REPLACE FUNCTION public.flw12_test_fail() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'falha sintética FLW-12' USING ERRCODE = 'XX000'; END $$`);
    await admin.query(`CREATE TRIGGER flw12_test_fail BEFORE INSERT ON public.flow_timeline_events
      FOR EACH ROW WHEN (NEW.flow_id = '${f8}'::uuid AND NEW.event_type = 'conversation_started')
      EXECUTE FUNCTION public.flw12_test_fail()`);
    try {
      await assert.rejects(startDraft(total, f8, startBody(chA, qA1)), { code: 'XX000' });
      assert.equal(await count('SELECT count(*)::int AS n FROM conversations WHERE organization_id = $1 AND contact_id = $2', [orgA, contactF]), 0, 'sem conversa');
      assert.equal(await count('SELECT count(*)::int AS n FROM conversation_events e JOIN conversations c ON c.id = e.conversation_id WHERE c.contact_id = $1', [contactF]), 0, 'sem evento');
      assert.equal(await count('SELECT count(*)::int AS n FROM flow_conversation_starts WHERE organization_id = $1 AND flow_id = $2', [orgA, f8]), 0, 'sem registro');
      assert.equal(await count("SELECT count(*)::int AS n FROM audit_events WHERE organization_id = $1 AND action = 'flow_conversation_started' AND object_id = $2", [orgA, f8]), 0, 'sem auditoria');
    } finally {
      await admin.query('DROP TRIGGER IF EXISTS flw12_test_fail ON public.flow_timeline_events');
      await admin.query('DROP FUNCTION IF EXISTS public.flw12_test_fail()');
    }
    // Após remover a falha, o mesmo flow inicia normalmente (nada ficou preso).
    await startDraft(total, f8, startBody(chA, qA1));
  });

  // ---------- Escopo do ator restrito ----------

  it('ator com escopo restrito inicia pelo próprio flow e vê o protocolo em Minhas Conversas', async () => {
    const created = await startDraft(escopo, f10, startBody(chA, qA1));
    assert.equal(created.conversation.assignedToMe, true);
    const list = await ok(escopo, 'GET', '/api/conversations?view=minhas');
    assert.ok(list.items.some((i: { id: string }) => i.id === created.conversation.id));
    const detail = await ok(escopo, 'GET', `/api/conversations/${created.conversation.id}`);
    assert.equal(detail.origin.flowTitle, 'Oportunidade Sintética 10');
  });
});
