import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { Writable } from 'node:stream';
import type pg from 'pg';
import { buildApp } from '../src/app.ts';
import type { AppConfig } from '../src/config.ts';
import { PERMISSIONS } from '../src/permissions.ts';

// Dados sintéticos: nenhum banco real, nenhuma conexão. O pool falso responde por padrão de SQL e registra
// cada consulta; as rotas /api/access/* são executadas por buildApp, sem cópia da política.

const ORIGIN = 'http://127.0.0.1:18080';
const CFG: AppConfig = {
  env: 'development', port: 3000, publicOrigin: ORIGIN, cookieSecure: false, sessionTtlHours: 8,
  simulatedChannel: false,
  db: { host: 'db', port: 5432, database: 'doctorsale', user: 'doctorsale_app', password: 'nao-usado' },
};
const TOKEN = `canario-sessao-${randomBytes(8).toString('hex')}`; // gerado por execução (node:crypto)
const ORG_ID = '11111111-1111-4111-8111-111111111111';
const ACTOR_ID = '22222222-2222-4222-8222-222222222222';
const SESSION_ID = '33333333-3333-4333-8333-333333333333';
const TARGET_ID = '44444444-4444-4444-8444-444444444444';
const P_MASTER = '50000000-0000-4000-8000-000000000001';
const P_MANAGER = '50000000-0000-4000-8000-000000000002';
const P_AGENT = '50000000-0000-4000-8000-000000000003';
const P_OPS = '50000000-0000-4000-8000-000000000004';
const P_NEW = '50000000-0000-4000-8000-0000000000ff';
const CH_A = '60000000-0000-4000-8000-00000000000a';
const CH_B = '60000000-0000-4000-8000-00000000000b';
const Q_A = '70000000-0000-4000-8000-00000000000a';
const Q_B = '70000000-0000-4000-8000-00000000000b';
const G_VIS = '80000000-0000-4000-8000-00000000000a';
const G_INV = '80000000-0000-4000-8000-00000000000b';
const G_MIX = '80000000-0000-4000-8000-00000000000c';
const G_NEW = '80000000-0000-4000-8000-0000000000ff';

type Row = Record<string, unknown>;
type Call = { sql: string; values: unknown[] };
interface Profile { id: string; name: string; isMaster: boolean; active: boolean; view: string; permissions: string[] }
interface Group { channels: string[]; queues: string[]; members: string[] }
interface World {
  actorProfileId: string;
  /** Escopo efetivo do ator (vínculos diretos e por grupo ativo), como loadUserAccess devolve. */
  actorChannels: string[];
  actorQueues: string[];
  profiles: Profile[];
  channels: string[];
  queues: string[];
  users: string[];
  groups: Record<string, Group>;
  target: { profileId: string; status: string; channels: string[]; queues: string[]; groupIds: string[] };
  otherActiveMasters: number;
}

const MASTER: Profile = { id: P_MASTER, name: 'Master', isMaster: true, active: true, view: 'all', permissions: [...PERMISSIONS] };
const MANAGER: Profile = {
  id: P_MANAGER, name: 'Gestor', isMaster: false, active: true, view: 'scope',
  permissions: ['access.view', 'access.manage', 'contact.read'],
};
const AGENT: Profile = { id: P_AGENT, name: 'Agente', isMaster: false, active: true, view: 'mine', permissions: ['contact.read'] };
const OPS: Profile = {
  id: P_OPS, name: 'Operação', isMaster: false, active: true, view: 'mine',
  permissions: ['contact.read', 'products.discount.approve'],
};

function world(actor: Profile, over: Partial<World> = {}): World {
  return {
    actorProfileId: actor.id,
    actorChannels: [CH_A],
    actorQueues: [Q_A],
    profiles: [MASTER, MANAGER, AGENT, OPS],
    channels: [CH_A, CH_B],
    queues: [Q_A, Q_B],
    users: [ACTOR_ID, TARGET_ID],
    groups: {
      [G_VIS]: { channels: [CH_A], queues: [Q_A], members: [] },
      [G_INV]: { channels: [CH_B], queues: [], members: [TARGET_ID] },
      [G_MIX]: { channels: [CH_B], queues: [], members: [] },
    },
    target: { profileId: P_AGENT, status: 'ativo', channels: [], queues: [], groupIds: [] },
    otherActiveMasters: 1,
    ...over,
  };
}

const prof = (w: World, id: unknown): Profile => {
  const found = [...w.profiles, { ...MASTER, id: P_NEW, name: 'Novo', isMaster: false, permissions: [], view: 'mine' }]
    .find((p) => p.id === id);
  if (!found) throw new Error(`perfil sintético ausente: ${String(id)}`);
  return found;
};

const TABLE_KEYS = (w: World, table: string): string[] => {
  if (table === 'channels') return w.channels;
  if (table === 'queues') return w.queues;
  if (table === 'users') return w.users;
  if (table === 'access_groups') return Object.keys(w.groups);
  return [];
};

function respond(w: World, sql: string, v: unknown[]): Row[] {
  if (sql.includes('session_resolve')) return [{ session_id: SESSION_ID, org_id: ORG_ID, user_id: ACTOR_ID }];
  if (sql.includes('JOIN public.access_profiles p ON p.id = u.profile_id')) {
    const p = prof(w, w.actorProfileId);
    return [{ id: ACTOR_ID, full_name: 'Ator Sintético', status: 'ativo', profile_id: p.id, profile_name: p.name,
      is_master: p.isMaster, profile_active: p.active, conversation_view: p.view }];
  }
  if (sql.includes('SELECT permission FROM public.access_profile_permissions WHERE profile_id')) {
    return prof(w, v[0]).permissions.map((permission) => ({ permission }));
  }
  if (sql.includes('FROM public.channels ch')) return w.actorChannels.map((id) => ({ id, name: 'Canal sintético' }));
  if (sql.includes('FROM public.queues q')) return w.actorQueues.map((id) => ({ id, name: 'Fila sintética', channel_id: CH_A }));
  if (sql.includes('FROM public.organizations')) return [{ name: 'Organização Sintética', slug: 'org-sintetica', org_type: 'negocios' }];
  if (sql.includes('pg_try_advisory_xact_lock')) return [{ locked: false }];
  if (sql.includes('pg_advisory_xact_lock')) return [];

  if (sql.includes('FOR UPDATE OF u')) {
    const p = prof(w, w.target.profileId);
    return [{ profile_id: p.id, status: w.target.status, is_master: p.isMaster, profile_name: p.name }];
  }
  if (sql.includes('grants_manage')) {
    const p = prof(w, v[0]);
    return [{ name: p.name, is_master: p.isMaster, active: p.active, conversation_view: p.view, permissions: p.permissions,
      grants_manage: p.permissions.includes('access.manage'), grants_view: p.permissions.includes('access.view') }];
  }
  if (sql.includes('SELECT is_master, name FROM public.access_profiles WHERE id = $1 FOR UPDATE')) {
    const p = prof(w, v[0]);
    return [{ is_master: p.isMaster, name: p.name }];
  }
  if (sql.startsWith('SELECT 1 FROM public.access_groups')) return w.groups[String(v[0])] ? [{}] : [];
  if (sql.includes('users_count')) {
    const p = prof(w, v[0]);
    return [{ id: p.id, name: p.name, is_master: p.isMaster, active: p.active, conversation_view: p.view,
      permissions: p.permissions, users_count: 0 }];
  }
  if (sql.includes('ARRAY(SELECT gm.user_id')) return [];
  if (sql.includes('count(*)::int AS n FROM public.users u JOIN public.access_profiles pr')) return [{ n: w.otherActiveMasters }];
  if (sql.includes('UNION ALL')) {
    const rows: Row[] = [];
    for (const gid of v[0] as string[]) {
      const g = w.groups[gid];
      if (!g) continue;
      for (const channel_id of g.channels) rows.push({ channel_id, queue_id: null });
      for (const queue_id of g.queues) rows.push({ channel_id: null, queue_id });
    }
    return rows;
  }
  const idsExist = /count\(\*\)::int AS n FROM public\.(\w+) WHERE id = ANY/.exec(sql);
  if (idsExist) {
    const known = new Set(TABLE_KEYS(w, idsExist[1]));
    return [{ n: (v[0] as string[]).filter((id) => known.has(id)).length }];
  }

  if (sql.includes('SELECT channel_id AS id FROM public.user_channels WHERE user_id')) return w.target.channels.map((id) => ({ id }));
  if (sql.includes('SELECT queue_id AS id FROM public.user_queues WHERE user_id')) return w.target.queues.map((id) => ({ id }));
  if (sql.includes('SELECT group_id AS id FROM public.group_members WHERE user_id')) return w.target.groupIds.map((id) => ({ id }));
  if (sql.includes('SELECT channel_id AS id FROM public.group_channels WHERE group_id')) return w.groups[String(v[0])]?.channels.map((id) => ({ id })) ?? [];
  if (sql.includes('SELECT queue_id AS id FROM public.group_queues WHERE group_id')) return w.groups[String(v[0])]?.queues.map((id) => ({ id })) ?? [];
  if (sql.includes('SELECT user_id AS id FROM public.group_members WHERE group_id')) return w.groups[String(v[0])]?.members.map((id) => ({ id })) ?? [];

  if (sql.includes('pr.id AS profile_id') && sql.includes('FROM public.users u')) {
    return [{ id: TARGET_ID, full_name: 'Alvo Sintético', status: 'ativo', profile_id: w.target.profileId, profile_name: 'Perfil', is_master: false }];
  }
  if (sql.includes('INSERT INTO public.access_profiles')) return [{ id: P_NEW }];
  if (sql.includes('INSERT INTO public.access_groups')) return [{ id: G_NEW }];
  return [];
}

function fakeDb(w: World) {
  const calls: Call[] = [];
  const run = async (sql: string, values: unknown[] = []) => {
    calls.push({ sql, values });
    const rows = respond(w, sql, values);
    return { rows, rowCount: rows.length };
  };
  const client = { query: run, release() {} };
  const pool = { query: run, async connect() { return client; }, on() { return this; } };
  return { pool: pool as unknown as pg.Pool, calls };
}

const WRITE = /^\s*(INSERT|UPDATE|DELETE)\b/i;
const writesOf = (calls: Call[]) => calls.filter((c) => WRITE.test(c.sql));
const quiet = () => new Writable({ write(_c, _e, cb) { cb(); } });

async function send(w: World, method: 'POST' | 'PUT', url: string, body: unknown) {
  const { pool, calls } = fakeDb(w);
  const app = buildApp(CFG, pool, 'x', 'nao-usado', quiet());
  try {
    const res = await app.inject({ method, url, headers: { origin: ORIGIN, cookie: `ds_session=${TOKEN}` }, payload: body as object });
    let json: Record<string, unknown> | null = null;
    try { json = JSON.parse(res.body) as Record<string, unknown>; } catch { json = null; }
    return { status: res.statusCode, json, writes: writesOf(calls), calls };
  } finally {
    await app.close();
  }
}

const userPut = (o: Record<string, unknown> = {}) => ({
  profileId: P_AGENT, status: 'ativo', groupIds: [], channelIds: [], queueIds: [], ...o,
});
const USER_URL = `/api/access/users/${TARGET_ID}`;
const groupBody = (o: Record<string, unknown> = {}) => ({
  name: 'Grupo Sintético', isEquipe: false, active: true, memberIds: [], channelIds: [], queueIds: [], ...o,
});
const insertedValues = (writes: Call[], fragment: string) =>
  writes.filter((c) => c.sql.includes(fragment)).map((c) => c.values);

// ---------- (1) Perfis: gestor não concede permissão nem visão acima da própria ----------

test('perfil: gestor não cria perfil com permissão que não possui; nenhuma escrita', async () => {
  const r = await send(world(MANAGER), 'POST', '/api/access/profiles', {
    name: 'Perfil Sintético', conversationView: 'scope', active: true, permissions: ['org.manage'],
  });
  assert.equal(r.status, 403);
  assert.equal(r.json?.error && (r.json.error as Row).code, 'forbidden');
  assert.deepEqual(r.writes, [], 'a negação deve ocorrer antes de qualquer INSERT/UPDATE/DELETE');
});

test('perfil: gestor não cria perfil com visão acima da própria; nenhuma escrita', async () => {
  const r = await send(world(MANAGER), 'POST', '/api/access/profiles', {
    name: 'Perfil Sintético', conversationView: 'all', active: true, permissions: ['contact.read'],
  });
  assert.equal(r.status, 403);
  assert.deepEqual(r.writes, []);
});

test('perfil: gestor não edita perfil para acrescentar permissão ou visão que não possui; nenhuma escrita', async () => {
  const perm = await send(world(MANAGER), 'PUT', `/api/access/profiles/${P_AGENT}`, {
    name: 'Agente', conversationView: 'mine', active: true, permissions: ['contact.read', 'conv.close'],
  });
  assert.equal(perm.status, 403);
  assert.deepEqual(perm.writes, []);

  const view = await send(world(MANAGER), 'PUT', `/api/access/profiles/${P_AGENT}`, {
    name: 'Agente', conversationView: 'all', active: true, permissions: ['contact.read'],
  });
  assert.equal(view.status, 403);
  assert.deepEqual(view.writes, []);
});

test('controle: gestor cria perfil dentro do próprio alcance e a escrita acontece', async () => {
  const r = await send(world(MANAGER), 'POST', '/api/access/profiles', {
    name: 'Perfil Sintético', conversationView: 'mine', active: true, permissions: ['contact.read'],
  });
  assert.equal(r.status, 201);
  assert.deepEqual(insertedValues(r.writes, 'INSERT INTO public.access_profile_permissions')[0]?.[2], ['contact.read']);
});

// ---------- (2) Atribuição de usuário: canal, fila e grupo fora do escopo ----------

test('usuário: canal fora do escopo do gestor recebe 403 e nenhuma escrita', async () => {
  const r = await send(world(MANAGER), 'PUT', USER_URL, userPut({ channelIds: [CH_B] }));
  assert.equal(r.status, 403);
  assert.deepEqual(r.writes, []);
});

test('usuário: fila fora do escopo, com canal válido na mesma chamada, falha antes de qualquer UPDATE/INSERT', async () => {
  const r = await send(world(MANAGER), 'PUT', USER_URL, userPut({ channelIds: [CH_A], queueIds: [Q_B] }));
  assert.equal(r.status, 403);
  assert.deepEqual(r.writes, [], 'o canal válido não pode ser gravado antes da fila recusada');
  assert.equal(r.calls.some((c) => c.sql.includes('UPDATE public.users SET')), false);
});

test('usuário: grupo cujo canal é invisível ao gestor é recusado; nenhuma escrita', async () => {
  const r = await send(world(MANAGER), 'PUT', USER_URL, userPut({ groupIds: [G_INV] }));
  assert.equal(r.status, 403);
  assert.deepEqual(r.writes, []);
});

test('usuário: gestor não atribui perfil que concede permissão que ele não tem; nenhuma escrita', async () => {
  const w = world(MANAGER, { profiles: [MASTER, MANAGER, AGENT, OPS] });
  const r = await send(w, 'PUT', USER_URL, userPut({ profileId: P_OPS }));
  assert.equal(r.status, 403);
  assert.deepEqual(r.writes, []);
});

// ---------- (3) Vínculos invisíveis já existentes: manter ou remover ----------

test('usuário: mantém canal invisível que já pertencia ao alvo e acrescenta canal visível', async () => {
  const w = world(MANAGER, { target: { profileId: P_AGENT, status: 'ativo', channels: [CH_B], queues: [], groupIds: [] } });
  const r = await send(w, 'PUT', USER_URL, userPut({ channelIds: [CH_A, CH_B] }));
  assert.equal(r.status, 200);
  assert.deepEqual(insertedValues(r.writes, 'INSERT INTO public.user_channels')[0]?.[2], [CH_A, CH_B]);
});

test('usuário: remove canal invisível existente quando o gestor o omite', async () => {
  const w = world(MANAGER, { target: { profileId: P_AGENT, status: 'ativo', channels: [CH_B], queues: [], groupIds: [] } });
  const r = await send(w, 'PUT', USER_URL, userPut({ channelIds: [CH_A] }));
  assert.equal(r.status, 200);
  assert.deepEqual(insertedValues(r.writes, 'INSERT INTO public.user_channels')[0]?.[2], [CH_A]);
});

test('usuário: mantém grupo já vinculado ao alvo mesmo com recurso invisível ao gestor', async () => {
  const w = world(MANAGER, { target: { profileId: P_AGENT, status: 'ativo', channels: [], queues: [], groupIds: [G_INV] } });
  const r = await send(w, 'PUT', USER_URL, userPut({ groupIds: [G_INV] }));
  assert.equal(r.status, 200);
  assert.deepEqual(insertedValues(r.writes, 'INSERT INTO public.group_members')[0]?.[1], [G_INV]);
});

// ---------- Grupos: POST/PUT ----------

test('grupo: criação com canal fora do escopo recebe 403 antes de qualquer INSERT', async () => {
  const r = await send(world(MANAGER), 'POST', '/api/access/groups', groupBody({ channelIds: [CH_B] }));
  assert.equal(r.status, 403);
  assert.deepEqual(r.writes, []);
});

test('grupo: mantém canal invisível existente e acrescenta canal visível sem membros novos', async () => {
  const r = await send(world(MANAGER), 'PUT', `/api/access/groups/${G_MIX}`, groupBody({ channelIds: [CH_A, CH_B] }));
  assert.equal(r.status, 200);
  assert.deepEqual(insertedValues(r.writes, 'INSERT INTO public.group_channels')[0]?.[2], [CH_A, CH_B]);
});

test('grupo: remove canal invisível existente quando o gestor o omite', async () => {
  const r = await send(world(MANAGER), 'PUT', `/api/access/groups/${G_MIX}`, groupBody({ channelIds: [CH_A] }));
  assert.equal(r.status, 200);
  assert.deepEqual(insertedValues(r.writes, 'INSERT INTO public.group_channels')[0]?.[2], [CH_A]);
});

test('grupo: novo membro é recusado quando o resultado do grupo inclui recurso invisível; nenhuma escrita', async () => {
  const r = await send(world(MANAGER), 'PUT', `/api/access/groups/${G_MIX}`,
    groupBody({ channelIds: [CH_B], memberIds: [TARGET_ID] }));
  assert.equal(r.status, 403);
  assert.deepEqual(r.writes, [], 'nenhum UPDATE/DELETE/INSERT pode ocorrer antes da recusa');
});

test('grupo: mantém membro já existente em grupo com recurso invisível', async () => {
  const r = await send(world(MANAGER), 'PUT', `/api/access/groups/${G_INV}`,
    groupBody({ channelIds: [CH_B], memberIds: [TARGET_ID] }));
  assert.equal(r.status, 200);
  assert.deepEqual(insertedValues(r.writes, 'INSERT INTO public.group_members')[0]?.[2], [TARGET_ID]);
});

test('grupo: remove membro existente de grupo com recurso invisível', async () => {
  const r = await send(world(MANAGER), 'PUT', `/api/access/groups/${G_INV}`,
    groupBody({ channelIds: [CH_B], memberIds: [] }));
  assert.equal(r.status, 200);
  assert.equal(insertedValues(r.writes, 'INSERT INTO public.group_members').length, 0);
});

test('grupo: gestor adiciona membro a grupo com recursos apenas visíveis', async () => {
  const r = await send(world(MANAGER), 'PUT', `/api/access/groups/${G_VIS}`,
    groupBody({ channelIds: [CH_A], queueIds: [Q_A], memberIds: [TARGET_ID] }));
  assert.equal(r.status, 200);
});

// ---------- (5) Master: escopo amplo e regras fixas ----------

test('Master cria perfil com permissão e visão amplas', async () => {
  const r = await send(world(MASTER), 'POST', '/api/access/profiles', {
    name: 'Perfil Sintético', conversationView: 'all', active: true, permissions: ['org.manage', 'products.discount.approve'],
  });
  assert.equal(r.status, 201);
  assert.deepEqual(insertedValues(r.writes, 'INSERT INTO public.access_profile_permissions')[0]?.[2], ['org.manage', 'products.discount.approve']);
});

test('Master atribui canal fora do próprio escopo, porque sua concessão não é limitada pelo escopo', async () => {
  const w = world(MASTER, { actorChannels: [], actorQueues: [] });
  const r = await send(w, 'PUT', USER_URL, userPut({ channelIds: [CH_B], queueIds: [Q_B], groupIds: [G_INV] }));
  assert.equal(r.status, 200);
  assert.deepEqual(insertedValues(r.writes, 'INSERT INTO public.user_channels')[0]?.[2], [CH_B]);
});

test('Master não desativa o último Master ativo; nenhuma escrita', async () => {
  const w = world(MASTER, { target: { profileId: P_MASTER, status: 'ativo', channels: [], queues: [], groupIds: [] }, otherActiveMasters: 0 });
  const r = await send(w, 'PUT', USER_URL, userPut({ profileId: P_MASTER, status: 'inativo' }));
  assert.equal(r.status, 409);
  assert.equal((r.json?.error as Row).code, 'last_master');
  assert.deepEqual(r.writes, []);
});

test('gestor não altera usuário do perfil Master (regra fixa preservada); nenhuma escrita', async () => {
  const w = world(MANAGER, { target: { profileId: P_MASTER, status: 'ativo', channels: [], queues: [], groupIds: [] } });
  const r = await send(w, 'PUT', USER_URL, userPut({ profileId: P_AGENT }));
  assert.equal(r.status, 403);
  assert.equal((r.json?.error as Row).code, 'master_only');
  assert.deepEqual(r.writes, []);
});

test('gestor com visão de todos os canais e filas pode atribuir fora do próprio vínculo direto', async () => {
  const manager: Profile = { ...MANAGER, permissions: [...MANAGER.permissions, 'channels.view_all', 'queues.view_all'] };
  const w = world(manager, { profiles: [MASTER, manager, AGENT, OPS] });
  const r = await send(w, 'PUT', USER_URL, userPut({ channelIds: [CH_B], queueIds: [Q_B] }));
  assert.equal(r.status, 200);
});
