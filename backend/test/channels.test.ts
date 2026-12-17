import { test, describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import pg from 'pg';
import type { FastifyInstance } from 'fastify';
import { HttpError } from '../src/db.js';
import { resolveEffectiveHours, validateHoursConfig, validateQueueCapacity } from '../src/channels.js';
import { buildApp } from '../src/app.js';
import { latestMigrationVersion } from '../src/migrations.js';
import type { AppConfig } from '../src/config.js';
import { hashPassword } from '../src/security.js';

function errorCode(fn:()=>unknown):string { try { fn(); } catch (e) { if(e instanceof HttpError)return `${e.status}:${e.code}`; throw e; } return 'ok'; }

test('horários aceitam intervalos semanais válidos e herança nula',()=>{
  assert.deepEqual(validateHoursConfig({intervals:[{day:1,start:'09:00',end:'17:00'}]}),{intervals:[{day:1,start:'09:00',end:'17:00'}]});
  assert.equal(validateHoursConfig(null),null);
  assert.equal(errorCode(()=>validateHoursConfig({intervals:[{day:7,start:'09:00',end:'17:00'}]})),'400:validation_error');
  assert.equal(errorCode(()=>validateHoursConfig({intervals:[{day:1,start:'17:00',end:'09:00'}]})),'400:validation_error');
  assert.equal(errorCode(()=>validateHoursConfig({intervals:'segunda'})),'400:validation_error');
});

test('capacidade global e exceção por usuário são opcionais conforme C-09',()=>{
  assert.equal(validateQueueCapacity(null),null);
  assert.equal(validateQueueCapacity(1),1);
  assert.equal(validateQueueCapacity(500),500);
  assert.equal(errorCode(()=>validateQueueCapacity(0)),'400:validation_error');
  assert.equal(errorCode(()=>validateQueueCapacity(501)),'400:validation_error');
  assert.equal(errorCode(()=>validateQueueCapacity('5')),'400:validation_error');
});

test('precedência aprovada de horário é canal, fila, geral e ausência', () => {
  const channel = { intervals: [{ day: 1, start: '08:00', end: '12:00' }] };
  const queue = { intervals: [{ day: 1, start: '09:00', end: '13:00' }] };
  const general = { intervals: [{ day: 1, start: '10:00', end: '14:00' }] };
  assert.deepEqual(resolveEffectiveHours(channel, queue, general), { effectiveHours: channel, hoursSource: 'canal' });
  assert.deepEqual(resolveEffectiveHours(null, queue, general), { effectiveHours: queue, hoursSource: 'fila' });
  assert.deepEqual(resolveEffectiveHours(null, null, general), { effectiveHours: general, hoursSource: 'geral' });
  assert.deepEqual(resolveEffectiveHours(null, null, null), { effectiveHours: null, hoursSource: 'sem horário configurado' });
});

// A-01 · escopo de atribuições em canais e filas (HTTP + PostgreSQL descartável).
// Requer DATABASE_URL (papel privilegiado, fixtures sintéticas) e DATABASE_APP_URL (doctorsale_app, RLS ativo).
// Dados sintéticos apenas: senha gerada por execução, e-mails em domínio .example.test, nomes "A01 ...".
const DB_ENV = Boolean(process.env.DATABASE_URL && process.env.DATABASE_APP_URL);
const ORIGIN = 'http://127.0.0.1:18080';
const PASSWORD = `senha-${randomBytes(12).toString('hex')}`;
const STAMP = randomUUID().slice(0, 8);
const LATEST = latestMigrationVersion();

type Owner = 'user_id' | 'group_id';
const sorted = (xs: string[]) => [...xs].sort();

describe('A-01 · escopo de atribuições em canais e filas (API + PostgreSQL descartável)', {
  skip: !DB_ENV && 'defina DATABASE_URL e DATABASE_APP_URL',
}, () => {
  let app: FastifyInstance;
  let admin: pg.Pool;
  let appPool: pg.Pool;
  const ids: Record<string, string> = {};
  const names: Record<string, string> = {
    chIn: `A01 canal entrada ${STAMP}`, chOut: `A01 canal fora ${STAMP}`,
    qIn: `A01 fila entrada ${STAMP}`, qOut: `A01 fila fora ${STAMP}`, qHid: `A01 fila oculta ${STAMP}`,
    gVis: `A01 grupo visivel ${STAMP}`, gInv: `A01 grupo invisivel ${STAMP}`,
  };
  let actorCookie = '';
  let masterCookie = '';
  let noManageCookie = '';
  let channelManageCookie = '';
  let queueManageCookie = '';
  let cfg: AppConfig;

  const call = (cookie: string, method: 'PATCH' | 'PUT' | 'POST', url: string, payload: Record<string, unknown>) =>
    app.inject({ method, url, headers: { origin: ORIGIN }, cookies: { ds_session: cookie }, payload });

  const channelBody = (over: Record<string, unknown> = {}) => ({
    distributionEnabled: true, defaultQueueId: null, hoursOverride: null, userIds: [], groupIds: [], ...over,
  });
  const queueBody = (over: Record<string, unknown> = {}) => ({
    name: names.qIn, active: true, distributionEnabled: true, hoursOverride: null, userIds: [], groupIds: [], ...over,
  });

  const owners = async (table: string, resourceCol: string, resourceId: string, ownerCol: Owner) =>
    sorted((await admin.query(`SELECT ${ownerCol} AS id FROM public.${table} WHERE ${resourceCol} = $1`, [resourceId])).rows.map((r) => r.id as string));

  const assertNoLeak = (body: string, values: string[]) => {
    for (const v of values) assert.equal(body.includes(v), false, 'resposta 403 não pode citar identificador ou nome fora do escopo');
  };

  /** Estado de partida: ator e membros visíveis dentro; INV e G_INV apenas fora (CH_OUT/Q_OUT). */
  async function baseline(): Promise<void> {
    const o = ids.org;
    await admin.query('UPDATE public.access_groups SET distribution_enabled=true WHERE organization_id=$1', [o]);
    await admin.query('UPDATE public.channels SET distribution_enabled=false, default_queue_id=NULL, hours_override=NULL WHERE organization_id=$1', [o]);
    await admin.query('DELETE FROM public.user_channels WHERE organization_id=$1', [o]);
    await admin.query('DELETE FROM public.group_channels WHERE organization_id=$1', [o]);
    await admin.query('DELETE FROM public.user_queues WHERE organization_id=$1', [o]);
    await admin.query('DELETE FROM public.group_queues WHERE organization_id=$1', [o]);
    await admin.query('DELETE FROM public.queues WHERE organization_id=$1 AND id <> ALL($2::uuid[])', [o, [ids.qIn, ids.qOut, ids.qHid]]);
    await admin.query('UPDATE public.queues SET name=$2, active=true, distribution_enabled=true, hours_override=NULL WHERE id=$1', [ids.qIn, names.qIn]);
    await admin.query('UPDATE public.queues SET name=$2, active=true, distribution_enabled=true, hours_override=NULL WHERE id=$1', [ids.qOut, names.qOut]);
    await admin.query('UPDATE public.queues SET name=$2, active=true, distribution_enabled=true, hours_override=NULL WHERE id=$1', [ids.qHid, names.qHid]);
    const link = (sql: string, vals: unknown[]) => admin.query(sql, [o, ...vals]);
    await link('INSERT INTO public.user_channels(organization_id,user_id,channel_id) VALUES($1,$2,$3),($1,$4,$3)', [ids.actor, ids.chIn, ids.vis]);
    await link('INSERT INTO public.user_queues(organization_id,user_id,queue_id) VALUES($1,$2,$3),($1,$4,$3)', [ids.actor, ids.qIn, ids.vis]);
    await link('INSERT INTO public.group_channels(organization_id,group_id,channel_id) VALUES($1,$2,$3)', [ids.gVis, ids.chIn]);
    await link('INSERT INTO public.group_queues(organization_id,group_id,queue_id) VALUES($1,$2,$3)', [ids.gVis, ids.qIn]);
    await link('INSERT INTO public.user_channels(organization_id,user_id,channel_id) VALUES($1,$2,$3)', [ids.inv, ids.chOut]);
    await link('INSERT INTO public.user_queues(organization_id,user_id,queue_id) VALUES($1,$2,$3)', [ids.inv, ids.qOut]);
    await link('INSERT INTO public.group_channels(organization_id,group_id,channel_id) VALUES($1,$2,$3)', [ids.gInv, ids.chOut]);
    await link('INSERT INTO public.group_queues(organization_id,group_id,queue_id) VALUES($1,$2,$3)', [ids.gInv, ids.qOut]);
  }

  before(async () => {
    admin = new pg.Pool({ connectionString: process.env.DATABASE_URL });
    appPool = new pg.Pool({ connectionString: process.env.DATABASE_APP_URL });
    cfg = {
      env: 'development', deploymentMode: 'evaluation', port: 3000, publicOrigin: ORIGIN, cookieSecure: false, sessionTtlHours: 8, simulatedChannel: true,
      loginThrottleKey: Buffer.alloc(32, 9),
      db: { host: 'db', port: 5432, database: 'doctorsale', user: 'doctorsale_app', password: 'nao-usado' },
    } as AppConfig;
    app = buildApp(cfg, appPool, LATEST, await hashPassword('dummy-login-password'));

    ids.orgSlug = `a01-${STAMP}`;
    ids.org = (await admin.query("INSERT INTO public.organizations(slug,name,org_type) VALUES($1,'Org A01','saude') RETURNING id", [ids.orgSlug])).rows[0].id;
    await admin.query('SELECT public.access_create_default_profiles($1)', [ids.org]);
    // Perfis (profMaster, profScoped) e usuários (uMaster, actor, vis, inv) usam chaves distintas.
    ids.profMaster = (await admin.query('SELECT id FROM public.access_profiles WHERE organization_id=$1 AND is_master', [ids.org])).rows[0].id;
    ids.profScoped = (await admin.query(
      "INSERT INTO public.access_profiles(organization_id,name,is_master,conversation_view) VALUES($1,$2,false,'mine') RETURNING id",
      [ids.org, `A01 gestor ${STAMP}`])).rows[0].id;
    for (const perm of ['channels.manage', 'queues.manage']) {
      await admin.query('INSERT INTO public.access_profile_permissions(organization_id,profile_id,permission) VALUES($1,$2,$3)', [ids.org, ids.profScoped, perm]);
    }
    const profile = async (name: string) => (await admin.query(
      "INSERT INTO public.access_profiles(organization_id,name,is_master,conversation_view) VALUES($1,$2,false,'none') RETURNING id",
      [ids.org, `A01 ${name} ${STAMP}`])).rows[0].id;
    ids.profNoManage = await profile('sem gestão de canal ou fila');
    ids.profChannelManage = await profile('gestão de canal');
    ids.profQueueManage = await profile('gestão de fila');
    await admin.query('INSERT INTO public.access_profile_permissions(organization_id,profile_id,permission) VALUES($1,$2,$3),($1,$4,$5)',
      [ids.org, ids.profChannelManage, 'channels.manage', ids.profQueueManage, 'queues.manage']);

    const hash = await hashPassword(PASSWORD);
    const user = async (key: string, profile: string) => {
      ids[key] = (await admin.query(
        `INSERT INTO public.users(organization_id,email_norm,full_name,password_hash,profile_id,role)
         VALUES($1,$2,'Usuário A01',$3,$4,'agente') RETURNING id`,
        [ids.org, `${key.toLowerCase()}-${STAMP}@a01.example.test`, hash, profile])).rows[0].id;
    };
    await user('uMaster', ids.profMaster);
    await user('actor', ids.profScoped);
    await user('vis', ids.profScoped);
    await user('inv', ids.profScoped);
    await user('noManage', ids.profNoManage);
    await user('channelManager', ids.profChannelManage);
    await user('queueManager', ids.profQueueManage);

    const channel = async (key: string) => (await admin.query(
      "INSERT INTO public.channels(organization_id,name,kind) VALUES($1,$2,'simulado') RETURNING id", [ids.org, names[key]])).rows[0].id;
    ids.chIn = await channel('chIn');
    ids.chOut = await channel('chOut');
    const queue = async (key: string, channelId: string) => (await admin.query(
      "INSERT INTO public.queues(organization_id,channel_id,name,kind) VALUES($1,$2,$3,'restrita') RETURNING id",
      [ids.org, channelId, names[key]])).rows[0].id;
    ids.qIn = await queue('qIn', ids.chIn);
    ids.qHid = await queue('qHid', ids.chIn);
    ids.qOut = await queue('qOut', ids.chOut);
    const group = async (key: string) => (await admin.query(
      'INSERT INTO public.access_groups(organization_id,name) VALUES($1,$2) RETURNING id', [ids.org, names[key]])).rows[0].id;
    ids.gVis = await group('gVis');
    ids.gInv = await group('gInv');
    await admin.query('INSERT INTO public.group_members(organization_id,group_id,user_id) VALUES($1,$2,$3)', [ids.org, ids.gVis, ids.vis]);
    await admin.query('INSERT INTO public.group_members(organization_id,group_id,user_id) VALUES($1,$2,$3)', [ids.org, ids.gInv, ids.inv]);

    const login = async (email: string): Promise<string> => {
      const res = await app.inject({ method: 'POST', url: '/api/auth/login', headers: { origin: ORIGIN },
        payload: { orgSlug: ids.orgSlug, email, password: PASSWORD } });
      if (res.statusCode !== 200) throw new Error(`login de fixture falhou: ${res.statusCode}`);
      return res.cookies.find((c) => c.name === 'ds_session')?.value ?? '';
    };
    actorCookie = await login(`actor-${STAMP}@a01.example.test`);
    masterCookie = await login(`umaster-${STAMP}@a01.example.test`);
    noManageCookie = await login(`nomanage-${STAMP}@a01.example.test`);
    channelManageCookie = await login(`channelmanager-${STAMP}@a01.example.test`);
    queueManageCookie = await login(`queuemanager-${STAMP}@a01.example.test`);
    await baseline();
  });

  after(async () => {
    await app?.close();
    await appPool?.end();
    await admin?.end();
  });

  it('GET de configurações exige channels.manage ou queues.manage antes de ler o inventário', async () => {
    const denied = await app.inject({ method: 'GET', url: '/api/settings/channels', cookies: { ds_session: noManageCookie } });
    assert.equal(denied.statusCode, 403);
    assert.equal(denied.json().error.code, 'forbidden');
    assertNoLeak(denied.body, [names.chIn, names.chOut, names.qOut]);

    const unscoped = await app.inject({ method: 'GET', url: '/api/settings/channels', cookies: { ds_session: channelManageCookie } });
    assert.equal(unscoped.statusCode, 200);
    assert.deepEqual(unscoped.json().channels, []);
    assert.equal(unscoped.json().generalHours, null);
    assert.equal(unscoped.json().distributionCapacity, null);
    assert.deepEqual(unscoped.json().userCapacities, []);
    assert.equal(unscoped.json().users.some((x: {id:string}) => x.id === ids.inv), false);
    assert.equal(unscoped.json().groups.some((x: {id:string}) => x.id === ids.gInv), false);

    await admin.query('INSERT INTO public.user_channels(organization_id,user_id,channel_id) VALUES($1,$2,$3)', [ids.org, ids.channelManager, ids.chIn]);
    await admin.query('INSERT INTO public.user_queues(organization_id,user_id,queue_id) VALUES($1,$2,$3),($1,$4,$3)', [ids.org, ids.channelManager, ids.qIn, ids.queueManager]);
    await admin.query('UPDATE public.channels SET default_queue_id=$2 WHERE id=$1', [ids.chIn, ids.qHid]);

    const channelAllowed = await app.inject({ method: 'GET', url: '/api/settings/channels', cookies: { ds_session: channelManageCookie } });
    assert.equal(channelAllowed.statusCode, 200);
    assert.equal(channelAllowed.json().simulatedChannel.noExternalConnection, true);
    assert.deepEqual(channelAllowed.json().channels.map((x: {id:string}) => x.id), [ids.chIn]);
    assert.deepEqual(channelAllowed.json().channels[0].queues.map((x: {id:string}) => x.id), [ids.qIn]);
    assert.equal(channelAllowed.json().channels[0].channelConfigurable, true);
    assert.equal(channelAllowed.json().channels[0].defaultQueueVisible, false);
    assert.equal(channelAllowed.json().channels[0].default_queue_id, null);
    assert.equal(channelAllowed.json().generalHours, null);
    assert.equal(channelAllowed.json().distributionCapacity, null);
    assert.deepEqual(channelAllowed.json().userCapacities, []);
    assert.equal(channelAllowed.json().users.some((x: {id:string}) => x.id === ids.inv), false);

    const customerApp = buildApp({ ...cfg, deploymentMode: 'customer', simulatedChannel: false }, appPool, LATEST,
      await hashPassword('dummy-login-password'));
    try {
      const customerChannels = await customerApp.inject({ method: 'GET', url: '/api/settings/channels',
        cookies: { ds_session: channelManageCookie } });
      assert.equal(customerChannels.statusCode, 200);
      assert.equal(customerChannels.json().simulatedChannel, null);
    } finally {
      await customerApp.close();
    }
    assert.equal(channelAllowed.json().groups.some((x: {id:string}) => x.id === ids.gInv), false);
    assert.ok(channelAllowed.json().groups.every((x: {distribution_enabled:boolean|null}) => x.distribution_enabled === null));
    assertNoLeak(channelAllowed.body, [names.chOut, names.qOut, names.qHid]);
    const saveOtherFields = await app.inject({ method: 'PATCH', url: `/api/settings/channels/${ids.chIn}`,
      headers: { origin: ORIGIN }, cookies: { ds_session: channelManageCookie },
      payload: { distributionEnabled: true, hoursOverride: null, userIds: [ids.actor, ids.vis, ids.channelManager], groupIds: [ids.gVis] } });
    assert.equal(saveOtherFields.statusCode, 200);
    assert.equal(saveOtherFields.json().defaultQueueVisible, false);
    assert.equal(saveOtherFields.json().default_queue_id, null);
    assert.equal((await admin.query('SELECT default_queue_id FROM public.channels WHERE id=$1', [ids.chIn])).rows[0].default_queue_id, ids.qHid);

    const queueAllowed = await app.inject({ method: 'GET', url: '/api/settings/channels', cookies: { ds_session: queueManageCookie } });
    assert.equal(queueAllowed.statusCode, 200);
    assert.deepEqual(queueAllowed.json().channels.map((x: {id:string}) => x.id), [ids.chIn]);
    assert.deepEqual(queueAllowed.json().channels[0].queues.map((x: {id:string}) => x.id), [ids.qIn]);
    assert.equal(queueAllowed.json().channels[0].channelConfigurable, false);
    assert.equal(queueAllowed.json().channels[0].default_queue_id, null);
    assert.equal(queueAllowed.json().users.some((x: {id:string}) => [ids.actor, ids.vis, ids.inv].includes(x.id)), false);
    assert.equal(queueAllowed.json().groups.some((x: {id:string}) => [ids.gVis, ids.gInv].includes(x.id)), false);
    assertNoLeak(queueAllowed.body, [names.chOut, names.qOut, names.qHid]);

    const masterAllowed = await app.inject({ method: 'GET', url: '/api/settings/channels', cookies: { ds_session: masterCookie } });
    assert.equal(masterAllowed.statusCode, 200);
    assert.deepEqual(sorted(masterAllowed.json().channels.map((x: {id:string}) => x.id)), sorted([ids.chIn, ids.chOut]));
    assert.deepEqual(sorted(masterAllowed.json().channels.flatMap((x: {queues:Array<{id:string}>}) => x.queues.map((q) => q.id))), sorted([ids.qIn, ids.qOut, ids.qHid]));
    assert.equal(masterAllowed.json().channels.find((x: {id:string}) => x.id === ids.chIn).defaultQueueVisible, true);
    await baseline();
  });

  it('gestão de grupo de distribuição exige que todos os recursos do grupo estejam no escopo', async () => {
    await baseline();
    const denied = await app.inject({ method: 'PATCH', url: `/api/settings/distribution-groups/${ids.gInv}`,
      headers: { origin: ORIGIN }, cookies: { ds_session: queueManageCookie }, payload: { distributionEnabled: false } });
    assert.equal(denied.statusCode, 403);
    assert.equal((await admin.query('SELECT distribution_enabled FROM public.access_groups WHERE id=$1', [ids.gInv])).rows[0].distribution_enabled, true);

    const allowed = await app.inject({ method: 'PATCH', url: `/api/settings/distribution-groups/${ids.gVis}`,
      headers: { origin: ORIGIN }, cookies: { ds_session: actorCookie }, payload: { distributionEnabled: false } });
    assert.equal(allowed.statusCode, 200);
    assert.equal((await admin.query('SELECT distribution_enabled FROM public.access_groups WHERE id=$1', [ids.gVis])).rows[0].distribution_enabled, false);
  });

  it('gestor de filas não apaga capacidade individual de usuário fora do escopo', async () => {
    await baseline();
    const originalGlobal = (await admin.query('SELECT distribution_capacity FROM public.organizations WHERE id=$1', [ids.org])).rows[0].distribution_capacity;
    const originalRows = (await admin.query('SELECT user_id,capacity FROM public.user_conversation_capacities WHERE organization_id=$1', [ids.org])).rows;
    try {
      await admin.query('INSERT INTO public.user_conversation_capacities(organization_id,user_id,capacity) VALUES($1,$2,2),($1,$3,9) ON CONFLICT(organization_id,user_id) DO UPDATE SET capacity=EXCLUDED.capacity',
        [ids.org, ids.actor, ids.inv]);
      const denied = await app.inject({ method: 'PATCH', url: '/api/settings/distribution-capacity', headers: { origin: ORIGIN },
        cookies: { ds_session: actorCookie }, payload: { globalCapacity: 4, userCapacities: [{ userId: ids.inv, capacity: 1 }] } });
      assert.equal(denied.statusCode, 400);
      assert.equal((await admin.query('SELECT distribution_capacity FROM public.organizations WHERE id=$1', [ids.org])).rows[0].distribution_capacity, originalGlobal);
      const allowed = await app.inject({ method: 'PATCH', url: '/api/settings/distribution-capacity', headers: { origin: ORIGIN },
        cookies: { ds_session: actorCookie }, payload: { globalCapacity: 4, userCapacities: [{ userId: ids.actor, capacity: 3 }] } });
      assert.equal(allowed.statusCode, 200);
      assert.equal((await admin.query('SELECT capacity FROM public.user_conversation_capacities WHERE organization_id=$1 AND user_id=$2', [ids.org, ids.inv])).rows[0].capacity, 9);
      assert.equal((await admin.query('SELECT capacity FROM public.user_conversation_capacities WHERE organization_id=$1 AND user_id=$2', [ids.org, ids.actor])).rows[0].capacity, 3);
    } finally {
      await admin.query('DELETE FROM public.user_conversation_capacities WHERE organization_id=$1', [ids.org]);
      if (originalRows.length) await admin.query('INSERT INTO public.user_conversation_capacities(organization_id,user_id,capacity) SELECT $1,x.user_id,x.capacity FROM jsonb_to_recordset($2::jsonb) x(user_id uuid,capacity integer)',
        [ids.org, JSON.stringify(originalRows)]);
      await admin.query('UPDATE public.organizations SET distribution_capacity=$2 WHERE id=$1', [ids.org, originalGlobal]);
    }
  });

  // ---- PATCH /api/settings/channels/:id ----

  it('PATCH de canal fora do escopo: 403 genérico, sem alterar nada e sem citar identificadores', async () => {
    await baseline();
    const res = await call(actorCookie, 'PATCH', `/api/settings/channels/${ids.chOut}`,
      channelBody({ distributionEnabled: true, userIds: [ids.actor], groupIds: [ids.gVis] }));
    assert.equal(res.statusCode, 403);
    assert.equal(res.json().error.code, 'forbidden');
    assertNoLeak(res.body, [ids.chOut, ids.inv, ids.gInv, names.chOut, names.qOut]);
    assert.equal((await admin.query('SELECT distribution_enabled FROM public.channels WHERE id=$1', [ids.chOut])).rows[0].distribution_enabled, false);
    assert.deepEqual(await owners('user_channels', 'channel_id', ids.chOut, 'user_id'), [ids.inv]);
  });

  it('PATCH de canal do escopo não adiciona usuário invisível', async () => {
    await baseline();
    const res = await call(actorCookie, 'PATCH', `/api/settings/channels/${ids.chIn}`,
      channelBody({ userIds: [ids.actor, ids.vis, ids.inv], groupIds: [ids.gVis] }));
    assert.equal(res.statusCode, 403);
    assertNoLeak(res.body, [ids.inv, names.qOut]);
    assert.deepEqual(await owners('user_channels', 'channel_id', ids.chIn, 'user_id'), sorted([ids.actor, ids.vis]));
  });

  it('PATCH de canal do escopo não adiciona grupo invisível', async () => {
    await baseline();
    const res = await call(actorCookie, 'PATCH', `/api/settings/channels/${ids.chIn}`,
      channelBody({ userIds: [ids.actor, ids.vis], groupIds: [ids.gVis, ids.gInv] }));
    assert.equal(res.statusCode, 403);
    assertNoLeak(res.body, [ids.gInv, names.gInv]);
    assert.deepEqual(await owners('group_channels', 'channel_id', ids.chIn, 'group_id'), [ids.gVis]);
  });

  it('PATCH de canal do escopo não define fila padrão fora do escopo de filas', async () => {
    await baseline();
    const res = await call(actorCookie, 'PATCH', `/api/settings/channels/${ids.chIn}`,
      channelBody({ defaultQueueId: ids.qHid, userIds: [ids.actor, ids.vis], groupIds: [ids.gVis] }));
    assert.equal(res.statusCode, 403);
    assertNoLeak(res.body, [ids.qHid, names.qHid]);
    assert.equal((await admin.query('SELECT default_queue_id FROM public.channels WHERE id=$1', [ids.chIn])).rows[0].default_queue_id, null);
  });

  it('PATCH de canal do escopo não remove em silêncio fila padrão fora do escopo de filas', async () => {
    await baseline();
    await admin.query('UPDATE public.channels SET default_queue_id=$2 WHERE id=$1', [ids.chIn, ids.qHid]);
    const res = await call(actorCookie, 'PATCH', `/api/settings/channels/${ids.chIn}`,
      channelBody({ defaultQueueId: null, userIds: [ids.actor, ids.vis], groupIds: [ids.gVis] }));
    assert.equal(res.statusCode, 403);
    assertNoLeak(res.body, [ids.qHid, names.qHid]);
    assert.equal((await admin.query('SELECT default_queue_id FROM public.channels WHERE id=$1', [ids.chIn])).rows[0].default_queue_id, ids.qHid);
  });

  it('GET oculta UUIDs de vínculos invisíveis e PATCH os preserva sem reapresentação', async () => {
    await baseline();
    await admin.query('INSERT INTO public.user_channels(organization_id,user_id,channel_id) VALUES($1,$2,$3)', [ids.org, ids.inv, ids.chIn]);
    await admin.query('INSERT INTO public.group_channels(organization_id,group_id,channel_id) VALUES($1,$2,$3)', [ids.org, ids.gInv, ids.chIn]);
    const channelRead = await app.inject({ method: 'GET', url: '/api/settings/channels', cookies: { ds_session: actorCookie } });
    assert.equal(channelRead.statusCode, 200);
    assert.equal(channelRead.body.includes(ids.inv), false);
    assert.equal(channelRead.body.includes(ids.gInv), false);

    const channelSave = await call(actorCookie, 'PATCH', `/api/settings/channels/${ids.chIn}`,
      channelBody({ userIds: [ids.actor, ids.vis], groupIds: [ids.gVis] }));
    assert.equal(channelSave.statusCode, 200, channelSave.body);
    assert.deepEqual(await owners('user_channels', 'channel_id', ids.chIn, 'user_id'), sorted([ids.actor, ids.vis, ids.inv]));
    assert.deepEqual(await owners('group_channels', 'channel_id', ids.chIn, 'group_id'), sorted([ids.gVis, ids.gInv]));

    await baseline();
    await admin.query('INSERT INTO public.user_queues(organization_id,user_id,queue_id) VALUES($1,$2,$3)', [ids.org, ids.inv, ids.qIn]);
    await admin.query('INSERT INTO public.group_queues(organization_id,group_id,queue_id) VALUES($1,$2,$3)', [ids.org, ids.gInv, ids.qIn]);
    const queueRead = await app.inject({ method: 'GET', url: '/api/settings/channels', cookies: { ds_session: actorCookie } });
    assert.equal(queueRead.statusCode, 200);
    assert.equal(queueRead.body.includes(ids.inv), false);
    assert.equal(queueRead.body.includes(ids.gInv), false);
    const queueSave = await call(actorCookie, 'PUT', `/api/settings/queues/${ids.qIn}`,
      queueBody({ userIds: [ids.actor, ids.vis], groupIds: [ids.gVis] }));
    assert.equal(queueSave.statusCode, 200, queueSave.body);
    assert.deepEqual(await owners('user_queues', 'queue_id', ids.qIn, 'user_id'), sorted([ids.actor, ids.vis, ids.inv]));
    assert.deepEqual(await owners('group_queues', 'queue_id', ids.qIn, 'group_id'), sorted([ids.gVis, ids.gInv]));
  });

  it('PATCH positivo dentro do escopo: ator, membro e grupo visíveis e fila padrão do escopo', async () => {
    await baseline();
    const res = await call(actorCookie, 'PATCH', `/api/settings/channels/${ids.chIn}`,
      channelBody({ distributionEnabled: true, defaultQueueId: ids.qIn, userIds: [ids.actor, ids.vis], groupIds: [ids.gVis] }));
    assert.equal(res.statusCode, 200);
    assert.equal(res.json().default_queue_id, ids.qIn);
    assert.deepEqual(await owners('user_channels', 'channel_id', ids.chIn, 'user_id'), sorted([ids.actor, ids.vis]));
    assert.deepEqual(await owners('group_channels', 'channel_id', ids.chIn, 'group_id'), [ids.gVis]);
  });

  it('Master atribui usuário, grupo e fila padrão fora do escopo de qualquer ator', async () => {
    await baseline();
    const res = await call(masterCookie, 'PATCH', `/api/settings/channels/${ids.chOut}`,
      channelBody({ defaultQueueId: ids.qOut, userIds: [ids.inv], groupIds: [ids.gInv] }));
    assert.equal(res.statusCode, 200);
    assert.deepEqual(await owners('user_channels', 'channel_id', ids.chOut, 'user_id'), [ids.inv]);
    assert.deepEqual(await owners('group_channels', 'channel_id', ids.chOut, 'group_id'), [ids.gInv]);
  });

  it('Master remove vínculos invisíveis explicitamente', async () => {
    await baseline();
    const res = await call(masterCookie, 'PATCH', `/api/settings/channels/${ids.chOut}`, channelBody({ userIds: [], groupIds: [] }));
    assert.equal(res.statusCode, 200);
    assert.deepEqual(await owners('user_channels', 'channel_id', ids.chOut, 'user_id'), []);
    assert.deepEqual(await owners('group_channels', 'channel_id', ids.chOut, 'group_id'), []);
  });

  // ---- PUT /api/settings/queues/:id ----

  it('PUT de fila fora do escopo: 403 genérico, sem renomear nem trocar vínculos', async () => {
    await baseline();
    const res = await call(actorCookie, 'PUT', `/api/settings/queues/${ids.qOut}`, queueBody({ name: 'A01 renomeada', userIds: [ids.actor] }));
    assert.equal(res.statusCode, 403);
    assertNoLeak(res.body, [ids.qOut, ids.inv, names.qOut]);
    assert.equal((await admin.query('SELECT name FROM public.queues WHERE id=$1', [ids.qOut])).rows[0].name, names.qOut);
    assert.deepEqual(await owners('user_queues', 'queue_id', ids.qOut, 'user_id'), [ids.inv]);
  });

  it('PUT de fila do escopo não adiciona usuário nem grupo invisível', async () => {
    await baseline();
    const user = await call(actorCookie, 'PUT', `/api/settings/queues/${ids.qIn}`, queueBody({ userIds: [ids.actor, ids.vis, ids.inv], groupIds: [ids.gVis] }));
    assert.equal(user.statusCode, 403);
    assertNoLeak(user.body, [ids.inv]);
    const group = await call(actorCookie, 'PUT', `/api/settings/queues/${ids.qIn}`, queueBody({ userIds: [ids.actor, ids.vis], groupIds: [ids.gVis, ids.gInv] }));
    assert.equal(group.statusCode, 403);
    assertNoLeak(group.body, [ids.gInv]);
    assert.deepEqual(await owners('user_queues', 'queue_id', ids.qIn, 'user_id'), sorted([ids.actor, ids.vis]));
    assert.deepEqual(await owners('group_queues', 'queue_id', ids.qIn, 'group_id'), [ids.gVis]);
  });

  it('PUT de fila oculta UUIDs de vínculos invisíveis e os preserva sem reapresentação', async () => {
    await baseline();
    await admin.query('INSERT INTO public.user_queues(organization_id,user_id,queue_id) VALUES($1,$2,$3)', [ids.org, ids.inv, ids.qIn]);
    await admin.query('INSERT INTO public.group_queues(organization_id,group_id,queue_id) VALUES($1,$2,$3)', [ids.org, ids.gInv, ids.qIn]);
    const read = await app.inject({ method: 'GET', url: '/api/settings/channels', cookies: { ds_session: actorCookie } });
    assert.equal(read.statusCode, 200);
    assert.equal(read.body.includes(ids.inv), false);
    assert.equal(read.body.includes(ids.gInv), false);
    const omit = await call(actorCookie, 'PUT', `/api/settings/queues/${ids.qIn}`, queueBody({ userIds: [ids.actor, ids.vis], groupIds: [ids.gVis] }));
    assert.equal(omit.statusCode, 200, omit.body);
    assert.deepEqual(await owners('user_queues', 'queue_id', ids.qIn, 'user_id'), sorted([ids.actor, ids.vis, ids.inv]));
    assert.deepEqual(await owners('group_queues', 'queue_id', ids.qIn, 'group_id'), sorted([ids.gVis, ids.gInv]));
  });

  it('PUT positivo dentro do escopo: ator, membro e grupo visíveis', async () => {
    await baseline();
    const res = await call(actorCookie, 'PUT', `/api/settings/queues/${ids.qIn}`, queueBody({ userIds: [ids.actor, ids.vis], groupIds: [ids.gVis] }));
    assert.equal(res.statusCode, 200);
    assert.deepEqual(await owners('user_queues', 'queue_id', ids.qIn, 'user_id'), sorted([ids.actor, ids.vis]));
    assert.deepEqual(await owners('group_queues', 'queue_id', ids.qIn, 'group_id'), [ids.gVis]);
  });

  it('Master PUT de fila fora do escopo com usuário e grupo', async () => {
    await baseline();
    const res = await call(masterCookie, 'PUT', `/api/settings/queues/${ids.qOut}`, queueBody({ name: names.qOut, userIds: [ids.inv], groupIds: [ids.gInv] }));
    assert.equal(res.statusCode, 200);
    assert.deepEqual(await owners('user_queues', 'queue_id', ids.qOut, 'user_id'), [ids.inv]);
    assert.deepEqual(await owners('group_queues', 'queue_id', ids.qOut, 'group_id'), [ids.gInv]);
  });

  // ---- POST /api/settings/channels/:id/queues ----

  it('POST de fila em canal fora do escopo: 403 e nenhuma fila criada', async () => {
    await baseline();
    const before = (await admin.query('SELECT count(*)::int n FROM public.queues WHERE channel_id=$1', [ids.chOut])).rows[0].n;
    const res = await call(actorCookie, 'POST', `/api/settings/channels/${ids.chOut}/queues`, { name: `A01 nova fora ${STAMP}`, kind: 'restrita' });
    assert.equal(res.statusCode, 403);
    assertNoLeak(res.body, [ids.chOut, names.chOut]);
    assert.equal((await admin.query('SELECT count(*)::int n FROM public.queues WHERE channel_id=$1', [ids.chOut])).rows[0].n, before);
  });

  it('POST em canal do escopo cria fila sem conceder escopo automático ao ator', async () => {
    await baseline();
    const created = await call(actorCookie, 'POST', `/api/settings/channels/${ids.chIn}/queues`, { name: `A01 nova entrada ${STAMP}`, kind: 'restrita' });
    assert.equal(created.statusCode, 201);
    const newId = created.json().id as string;
    const put = await call(actorCookie, 'PUT', `/api/settings/queues/${newId}`, queueBody({ name: `A01 nova entrada ${STAMP}` }));
    assert.equal(put.statusCode, 403);
  });

  it('Master cria fila em canal fora do escopo', async () => {
    await baseline();
    const res = await call(masterCookie, 'POST', `/api/settings/channels/${ids.chOut}/queues`, { name: `A01 master fora ${STAMP}`, kind: 'entrada' });
    assert.equal(res.statusCode, 201);
  });
});
