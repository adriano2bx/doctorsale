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
const P_CLOSE = '50000000-0000-4000-8000-000000000005';
const P_BULK_CLOSE = '50000000-0000-4000-8000-000000000006';
const P_QUEUE_CLOSE = '50000000-0000-4000-8000-000000000007';
const P_WIDE_CONTACT = '50000000-0000-4000-8000-000000000008';
const P_NEW = '50000000-0000-4000-8000-0000000000ff';
const CH_A = '60000000-0000-4000-8000-00000000000a';
const CH_B = '60000000-0000-4000-8000-00000000000b';
const Q_A = '70000000-0000-4000-8000-00000000000a';
const Q_B = '70000000-0000-4000-8000-00000000000b';
const G_VIS = '80000000-0000-4000-8000-00000000000a';
const G_INV = '80000000-0000-4000-8000-00000000000b';
const G_MIX = '80000000-0000-4000-8000-00000000000c';
const G_NEW = '80000000-0000-4000-8000-0000000000ff';
const CLOSE_REASON = '90000000-0000-4000-8000-000000000001';

type Row = Record<string, unknown>;
type Call = { sql: string; values: unknown[] };
interface Profile { id: string; name: string; isMaster: boolean; active: boolean; view: string; contactView: 'none' | 'mine' | 'group' | 'all'; permissions: string[] }
interface Group { channels: string[]; queues: string[]; members: string[]; isEquipe?: boolean }
interface World {
  actorProfileId: string;
  actorPermissionsAfterAccessLock?: string[];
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

const MASTER: Profile = { id: P_MASTER, name: 'Master', isMaster: true, active: true, view: 'all', contactView: 'all', permissions: [...PERMISSIONS] };
const MANAGER: Profile = {
  id: P_MANAGER, name: 'Gestor', isMaster: false, active: true, view: 'scope', contactView: 'mine',
  permissions: ['access.view', 'access.manage', 'contact.read'],
};
const AGENT: Profile = { id: P_AGENT, name: 'Agente', isMaster: false, active: true, view: 'mine', contactView: 'mine', permissions: ['contact.read'] };
const OPS: Profile = {
  id: P_OPS, name: 'Operação', isMaster: false, active: true, view: 'mine', contactView: 'mine',
  permissions: ['contact.read', 'products.discount.approve'],
};
const CLOSE_ONLY: Profile = { id: P_CLOSE, name: 'Fechamento', isMaster: false, active: true, view: 'mine', contactView: 'mine', permissions: ['conv.view', 'conv.close'] };
const BULK_CLOSE_ONLY: Profile = { id: P_BULK_CLOSE, name: 'Fechamento em lote', isMaster: false, active: true, view: 'mine', contactView: 'mine', permissions: ['conv.view', 'conv.close.bulk'] };
const QUEUE_CLOSE_ONLY: Profile = { id: P_QUEUE_CLOSE, name: 'Fechamento na entrada', isMaster: false, active: true, view: 'mine', contactView: 'mine', permissions: ['conv.view', 'conv.close_in_queue'] };
const WIDE_CONTACT: Profile = { id: P_WIDE_CONTACT, name: 'Visão ampla de Contatos', isMaster: false, active: true, view: 'scope', contactView: 'all', permissions: [...MANAGER.permissions] };

function world(actor: Profile, over: Partial<World> = {}): World {
  return {
    actorProfileId: actor.id,
    actorChannels: [CH_A],
    actorQueues: [Q_A],
    profiles: [MASTER, MANAGER, AGENT, OPS, CLOSE_ONLY, BULK_CLOSE_ONLY, QUEUE_CLOSE_ONLY, WIDE_CONTACT],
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
  const found = [...w.profiles, { ...MASTER, id: P_NEW, name: 'Novo', isMaster: false, permissions: [], view: 'mine', contactView: 'mine' }]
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

function respond(w: World, sql: string, v: unknown[], accessLockTaken: boolean): Row[] {
  if (sql.includes('session_resolve')) return [{ session_id: SESSION_ID, org_id: ORG_ID, user_id: ACTOR_ID }];
  if (sql.includes('SELECT u.id, pr.is_master') && sql.includes('FROM public.users u JOIN public.access_profiles pr')) {
    if (v[0] === ACTOR_ID) return [{ id: ACTOR_ID, is_master: prof(w, w.actorProfileId).isMaster }];
    if (!w.users.includes(TARGET_ID) || v[0] !== TARGET_ID) return [];
    return [{ id: TARGET_ID, is_master: prof(w, w.target.profileId).isMaster }];
  }
  if (sql.includes('public.session_revoke_user_sessions')) return [{ revoked_count: 2 }];
  if (sql.includes('JOIN public.access_profiles p ON p.id = u.profile_id')) {
    const p = prof(w, w.actorProfileId);
    return [{ id: ACTOR_ID, full_name: 'Ator Sintético', status: 'ativo', profile_id: p.id, profile_name: p.name,
      is_master: p.isMaster, profile_active: p.active, conversation_view: p.view, contact_view: p.contactView }];
  }
  if (sql.includes('SELECT permission FROM public.access_profile_permissions WHERE profile_id')) {
    const permissions = accessLockTaken ? w.actorPermissionsAfterAccessLock ?? prof(w, v[0]).permissions : prof(w, v[0]).permissions;
    return permissions.map((permission) => ({ permission }));
  }
  if (sql.includes('SELECT permission::text AS permission FROM public.access_profile_permissions WHERE profile_id')) {
    const permissions = accessLockTaken ? w.actorPermissionsAfterAccessLock ?? prof(w, v[0]).permissions : prof(w, v[0]).permissions;
    return permissions.map((permission) => ({ permission }));
  }
  if (sql.includes('FROM public.access_profiles pr WHERE pr.id = $1 FOR UPDATE')) {
    const p = prof(w, v[0]);
    return [{ is_master: p.isMaster, name: p.name, active: p.active, conversation_view: p.view,
      conv_view: p.permissions.includes('conv.view'), flow_view: p.permissions.includes('flow.view') }];
  }
  if (sql.includes('FROM public.access_profiles pr WHERE pr.id=$1') && sql.includes('AS permissions')) {
    const p = prof(w, v[0]);
    return [{ id: p.id, name: p.name, is_master: p.isMaster, active: p.active,
      conversation_view: p.view, contact_view: p.contactView, permissions: p.permissions }];
  }
  if (sql.includes('FROM public.channels ch')) return w.actorChannels.map((id) => ({ id, name: 'Canal sintético' }));
  if (sql.includes('FROM public.queues q')) return w.actorQueues.map((id) => ({ id, name: 'Fila sintética', channel_id: CH_A }));
  if (sql.includes('FROM public.channels ORDER BY name')) return w.channels.map((id) => ({ id, name: 'Canal sintético' }));
  if (sql.includes('FROM public.queues ORDER BY name')) return w.queues.map((id) => ({ id, name: 'Fila sintética', channel_id: CH_A }));
  if (sql.includes('SELECT id, name FROM public.channels WHERE id = ANY')) return (v[0] as string[]).map((id) => ({ id, name: 'Canal sintético' }));
  if (sql.includes('SELECT id, name, channel_id FROM public.queues WHERE id = ANY')) return (v[0] as string[]).map((id) => ({ id, name: 'Fila sintética', channel_id: CH_A }));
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
      contact_view: p.contactView, grants_manage: p.permissions.includes('access.manage'), grants_view: p.permissions.includes('access.view') }];
  }
  if (sql.includes('SELECT is_master, name FROM public.access_profiles WHERE id = $1 FOR UPDATE')) {
    const p = prof(w, v[0]);
    return [{ is_master: p.isMaster, name: p.name }];
  }
  if (sql.startsWith('SELECT 1 FROM public.access_groups')) return w.groups[String(v[0])] ? [{}] : [];
  if (sql.includes('SELECT is_equipe FROM public.access_groups')) {
    const group = w.groups[String(v[0])];
    return group ? [{ is_equipe: group.isEquipe ?? false }] : [];
  }
  if (sql.includes('users_count')) {
    const p = prof(w, v[0]);
    return [{ id: p.id, name: p.name, is_master: p.isMaster, active: p.active, conversation_view: p.view,
      contact_view: p.contactView, permissions: p.permissions, users_count: 0 }];
  }
  if (sql.includes('FROM public.user_invitations WHERE organization_id=$1') && sql.includes('AS pending')) {
    return [{ pending: 0, recent_by_actor: 0 }];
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
  if (sql.includes('INSERT INTO public.close_reasons')) return [{ id: CLOSE_REASON, name: v[1], active: true }];
  if (sql.includes('UPDATE public.close_reasons')) return [{ id: v[0], name: v[2], active: v[3] }];
  if (sql.includes('SELECT name FROM public.close_reasons')) return [{ name: 'Motivo Sintético' }];
  if (sql.includes('SELECT EXISTS (SELECT 1 FROM public.conversations')) return [{ used: true }];
  if (sql.includes('SELECT id,name,active FROM public.close_reasons')) return [{ id: CLOSE_REASON, name: 'Motivo Sintético', active: true }];
  if (sql.includes('SELECT id, name FROM public.close_reasons WHERE active')) return [{ id: CLOSE_REASON, name: 'Motivo Sintético' }];
  if (sql.includes("tag_type='conversation' AND active")) return [{ id: '91000000-0000-4000-8000-000000000001', name: 'Conversão Sintética', color: '#123456' }];
  return [];
}

function fakeDb(w: World) {
  const calls: Call[] = [];
  let accessLockTaken = false;
  const run = async (sql: string, values: unknown[] = []) => {
    calls.push({ sql, values });
    if (sql.includes("pg_advisory_xact_lock_shared(hashtextextended('doctorsale:access-users:'")) accessLockTaken = true;
    const rows = respond(w, sql, values, accessLockTaken);
    return { rows, rowCount: rows.length };
  };
  const client = { query: run, release() {} };
  const pool = { query: run, async connect() { return client; }, on() { return this; } };
  return { pool: pool as unknown as pg.Pool, calls };
}

const WRITE = /^\s*(INSERT|UPDATE|DELETE)\b/i;
const writesOf = (calls: Call[]) => calls.filter((c) => WRITE.test(c.sql));
const quiet = () => new Writable({ write(_c, _e, cb) { cb(); } });

async function send(w: World, method: 'GET' | 'POST' | 'PUT', url: string, body?: unknown) {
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

test('perfil: gestor não remove do próprio perfil acesso de consulta ou gestão', async () => {
  const view = await send(world(MANAGER), 'PUT', `/api/access/profiles/${MANAGER.id}`, {
    name: 'Gestor', conversationView: 'mine', contactView: 'mine', active: true,
    permissions: ['access.manage', 'contact.read'],
  });
  assert.equal(view.status, 409);
  assert.equal((view.json?.error as Row | undefined)?.code, 'self_lockout');
  assert.deepEqual(view.writes, [], 'remover consulta deve ser negado antes de UPDATE/DELETE/INSERT');

  const manage = await send(world(MANAGER), 'PUT', `/api/access/profiles/${MANAGER.id}`, {
    name: 'Gestor', conversationView: 'mine', contactView: 'mine', active: true,
    permissions: ['access.view', 'contact.read'],
  });
  assert.equal(manage.status, 409);
  assert.equal((manage.json?.error as Row | undefined)?.code, 'self_lockout');
  assert.deepEqual(manage.writes, [], 'remover gestão deve ser negado antes de UPDATE/DELETE/INSERT');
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

test('usuário: gestor não atribui perfil com visão de Contatos acima da própria; nenhuma escrita', async () => {
  const r = await send(world(MANAGER), 'PUT', USER_URL, userPut({ profileId: P_WIDE_CONTACT }));
  assert.equal(r.status, 403);
  assert.equal((r.json?.error as Row)?.code, 'forbidden');
  assert.deepEqual(r.writes, []);
});

test('convite: gestor não convida perfil com visão de Contatos acima da própria; nenhuma escrita', async () => {
  const r = await send(world(MANAGER), 'POST', '/api/access/invitations', {
    fullName: 'Usuário Sintético', email: 'convidado@example.invalid', profileId: P_WIDE_CONTACT,
  });
  assert.equal(r.status, 403);
  assert.equal((r.json?.error as Row)?.code, 'forbidden');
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

test('grupo: gestor sem visão global não cria grupo Equipe; nenhuma escrita', async () => {
  const r = await send(world(MANAGER), 'POST', '/api/access/groups', groupBody({ isEquipe: true, memberIds: [ACTOR_ID, TARGET_ID] }));
  assert.equal(r.status, 403);
  assert.deepEqual(r.writes, []);
});

test('grupo: gestor sem visão global não ativa Equipe nem amplia seus membros; nenhuma escrita', async () => {
  const w = world(MANAGER, { groups: {
    [G_VIS]: { channels: [CH_A], queues: [Q_A], members: [ACTOR_ID], isEquipe: true },
  } });
  const r = await send(w, 'PUT', `/api/access/groups/${G_VIS}`, groupBody({ isEquipe: true, memberIds: [ACTOR_ID, TARGET_ID] }));
  assert.equal(r.status, 403);
  assert.deepEqual(r.writes, []);
});

// ---------- (5) Master: escopo amplo e regras fixas ----------

test('Master cria perfil com permissão e visão amplas', async () => {
  const r = await send(world(MASTER), 'POST', '/api/access/profiles', {
    name: 'Perfil Sintético', conversationView: 'all', active: true, permissions: ['org.manage'],
  });
  assert.equal(r.status, 201);
  assert.deepEqual(insertedValues(r.writes, 'INSERT INTO public.access_profile_permissions')[0]?.[2], ['org.manage']);
});

test('perfil comum não recebe products.delete, mesmo concedido pelo Master', async () => {
  const r = await send(world(MASTER), 'POST', '/api/access/profiles', {
    name: 'Perfil com exclusão definitiva', conversationView: 'scope', active: true, permissions: ['products.delete'],
  });
  assert.equal(r.status, 400);
  assert.equal((r.json?.error as Row)?.code, 'permission_master_only');
  assert.deepEqual(r.writes, []);
});

test('perfil: bloqueia concessão de aprovação de volume ainda sem fluxo implementado', async () => {
  const r = await send(world(MASTER), 'POST', '/api/access/profiles', {
    name: 'Perfil de aprovação', conversationView: 'scope', active: true, permissions: ['dsp.approve_volume'],
  });
  assert.equal(r.status, 400);
  assert.equal((r.json?.error as Row)?.code, 'permission_unavailable');
  assert.deepEqual(r.writes, []);
});

test('perfil: bloqueia permissão sugerida de aprovação de desconto sem fluxo real', async () => {
  const r = await send(world(MASTER), 'POST', '/api/access/profiles', {
    name: 'Perfil de aprovação de desconto', conversationView: 'scope', active: true, permissions: ['products.discount.approve'],
  });
  assert.equal(r.status, 400);
  assert.equal((r.json?.error as Row)?.code, 'permission_unavailable');
  assert.deepEqual(r.writes, []);
});

test('perfil: permite conceder custo/margem agora que o dado financeiro está implementado', async () => {
  const created = await send(world(MASTER), 'POST', '/api/access/profiles', {
    name: 'Perfil financeiro sintético', conversationView: 'scope', active: true, permissions: ['products.cost.view'],
  });
  assert.equal(created.status, 201);
  assert.ok(created.writes.length > 0);

  const updated = await send(world(MASTER), 'PUT', `/api/access/profiles/${P_AGENT}`, {
    name: 'Agente', conversationView: 'mine', active: true, permissions: ['contact.read', 'products.cost.view'],
  });
  assert.equal(updated.status, 200);
});

test('perfil: permite conceder exportação agora que o endpoint existe', async () => {
  const created = await send(world(MASTER), 'POST', '/api/access/profiles', {
    name: 'Perfil exportador sintético', conversationView: 'none', active: true, permissions: ['products.view', 'products.export'],
  });
  assert.equal(created.status, 201);
  assert.ok(created.writes.some((write) => write.sql.includes('access_profile_permissions')));
});

test('perfil: permite conceder importação após implementar a ação', async () => {
  const created = await send(world(MASTER), 'POST', '/api/access/profiles', {
    name: 'Perfil importador sintético', conversationView: 'none', active: true, permissions: ['products.create', 'products.import'],
  });
  assert.equal(created.status, 201);
});

test('catálogo: expõe permissões sem fluxo como não concedíveis, mantendo o marcador de proposta', async () => {
  const r = await send(world(MASTER), 'GET', '/api/access/catalog');
  assert.equal(r.status, 200);
  const permissions = r.json?.permissions as Array<{ key: string; grantable: boolean; label: string }>;
  const pending = permissions.find((permission) => permission.key === 'dsp.approve_volume');
  assert.equal(pending?.grantable, false);
  assert.match(pending?.label ?? '', /➕/);
  const discountApproval = permissions.find((permission) => permission.key === 'products.discount.approve');
  assert.equal(discountApproval?.grantable, false);
  assert.match(discountApproval?.label ?? '', /➕/);
  assert.match(discountApproval?.availabilityNote ?? '', /pedido vinculado/);
  assert.equal(permissions.find((permission) => permission.key === 'products.cost.view')?.grantable, true);
  assert.equal(permissions.find((permission) => permission.key === 'products.export')?.grantable, true);
  assert.equal(permissions.find((permission) => permission.key === 'products.delete')?.masterOnly, true);
  assert.equal(permissions.find((permission) => permission.key === 'products.import')?.grantable, true);
});

test('catálogo: revalida access.view se o grant for revogado depois da autenticação', async () => {
  const r = await send(world(MANAGER, { actorPermissionsAfterAccessLock: [] }), 'GET', '/api/access/catalog');
  assert.equal(r.status, 403);
  assert.equal((r.json?.error as Row).code, 'forbidden');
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

// ---------- Revogação administrativa de sessões (PRM-R8) ----------

test('sessões: gestor encerra sessões do usuário na própria organização e audita somente a contagem', async () => {
  const r = await send(world(MANAGER), 'POST', `${USER_URL}/revoke-sessions`, {});
  assert.equal(r.status, 200);
  assert.deepEqual(r.json, { revokedCount: 2 });
  const revoke = r.calls.find((c) => c.sql.includes('public.session_revoke_user_sessions'));
  assert.deepEqual(revoke?.values, [ORG_ID, TARGET_ID]);
  assert.deepEqual(r.writes.filter((c) => c.sql.includes('public.sessions')), []);
  const audit = r.writes.find((c) => c.sql.includes('INSERT INTO public.audit_events'));
  assert.equal(audit?.values[2], 'access_user_sessions_revoked');
  assert.deepEqual(JSON.parse(String(audit?.values[5])), { count: 2 });
});

test('sessões: gestor não encerra sessões de Master; nenhuma escrita', async () => {
  const w = world(MANAGER, { target: { profileId: P_MASTER, status: 'ativo', channels: [], queues: [], groupIds: [] } });
  const r = await send(w, 'POST', `${USER_URL}/revoke-sessions`, {});
  assert.equal(r.status, 403);
  assert.equal((r.json?.error as Row).code, 'master_only');
  assert.deepEqual(r.writes, []);
});

test('sessões: alvo fora da organização não é encontrado e nenhuma escrita ocorre', async () => {
  const w = world(MANAGER, { users: [ACTOR_ID] });
  const r = await send(w, 'POST', `${USER_URL}/revoke-sessions`, {});
  assert.equal(r.status, 404);
  assert.deepEqual(r.writes, []);
});

test('sessões: usuário sem access.manage recebe 403 antes de escrita', async () => {
  const r = await send(world(AGENT), 'POST', `${USER_URL}/revoke-sessions`, {});
  assert.equal(r.status, 403);
  assert.deepEqual(r.writes, []);
});

test('sessões: autoalvo é recusado sem revogar a sessão do operador', async () => {
  const r = await send(world(MANAGER), 'POST', `/api/access/users/${ACTOR_ID}/revoke-sessions`, {});
  assert.equal(r.status, 409);
  assert.equal((r.json?.error as Row).code, 'self_session_revoke');
  assert.deepEqual(r.writes, []);
});

test('motivo de encerramento: somente access.manage cria, atualiza e audita; consulta exige access.view', async () => {
  const denied = await send(world(AGENT), 'POST', '/api/settings/close-reasons', { name: 'Motivo Sintético' });
  assert.equal(denied.status, 403);
  assert.deepEqual(denied.writes, []);

  const created = await send(world(MANAGER), 'POST', '/api/settings/close-reasons', { name: 'Motivo Sintético' });
  assert.equal(created.status, 201);
  assert.equal(created.json?.name, 'Motivo Sintético');
  assert.ok(created.writes.some((c) => c.sql.includes('INSERT INTO public.close_reasons')));
  assert.ok(created.writes.some((c) => c.sql.includes('INSERT INTO public.audit_events') && c.values[2] === 'close_reason_created'));

  const changed = await send(world(MANAGER), 'PUT', `/api/settings/close-reasons/${CLOSE_REASON}`, { name: 'Motivo Sintético', active: false });
  assert.equal(changed.status, 200);
  assert.equal(changed.json?.active, false);
  assert.ok(changed.writes.some((c) => c.sql.includes('UPDATE public.close_reasons')));
  assert.ok(changed.writes.some((c) => c.sql.includes('INSERT INTO public.audit_events') && c.values[2] === 'close_reason_updated'));

  const readDenied = await send(world(AGENT), 'GET', '/api/settings/close-reasons');
  assert.equal(readDenied.status, 403);
  assert.deepEqual(readDenied.writes, []);
  const listed = await send(world(MANAGER), 'GET', '/api/settings/close-reasons');
  assert.equal(listed.status, 200);
  assert.equal((listed.json?.items as Row[])[0].id, CLOSE_REASON);
});

test('motivo de encerramento: nome usado fica imutável para preservar o histórico', async () => {
  const changed = await send(world(MANAGER), 'PUT', `/api/settings/close-reasons/${CLOSE_REASON}`, { name: 'Nome diferente', active: true });
  assert.equal(changed.status, 409);
  assert.equal((changed.json?.error as Row).code, 'close_reason_in_use');
  assert.deepEqual(changed.writes, []);
});

test('motivos de encerramento: leitura exige visão e permissão de fechamento individual ou em lote', async () => {
  const denied = await send(world(AGENT), 'GET', '/api/close-reasons');
  assert.equal(denied.status, 403);
  assert.deepEqual(denied.writes, []);
  assert.equal(denied.calls.some((c) => c.sql.includes('SELECT id, name FROM public.close_reasons WHERE active')), false,
    'perfil sem capacidade de fechamento é negado antes de consultar motivos');

  const single = await send(world(CLOSE_ONLY), 'GET', '/api/close-reasons');
  assert.equal(single.status, 200);
  assert.equal((single.json?.items as Row[])[0].id, CLOSE_REASON);
  assert.ok(single.calls.some((c) => c.sql.includes("set_config('app.org_id'") && c.values[0] === ORG_ID),
    'consulta executa no contexto RLS da organização autenticada');

  const bulk = await send(world(BULK_CLOSE_ONLY), 'GET', '/api/close-reasons');
  assert.equal(bulk.status, 200, 'permissão específica de lote basta para o modal de fechamento coletivo');

  const queueOnly = await send(world(QUEUE_CLOSE_ONLY), 'GET', '/api/close-reasons');
  assert.equal(queueOnly.status, 403, 'fechar itens na entrada não concede acesso ao modal de fechamento regular');

  const tagsDenied = await send(world(AGENT), 'GET', '/api/conversation-conversion-tags');
  assert.equal(tagsDenied.status, 403);
  assert.equal(tagsDenied.calls.some((c) => c.sql.includes("tag_type='conversation' AND active")), false,
    'perfil sem fechamento é negado antes de consultar tags de conversão');
  const tagsSingle = await send(world(CLOSE_ONLY), 'GET', '/api/conversation-conversion-tags');
  assert.equal(tagsSingle.status, 200);
  assert.equal((tagsSingle.json?.items as Row[])[0].id, '91000000-0000-4000-8000-000000000001');
  const tagsBulk = await send(world(BULK_CLOSE_ONLY), 'GET', '/api/conversation-conversion-tags');
  assert.equal(tagsBulk.status, 200, 'perfil de fechamento em lote carrega opções exibidas em seu modal');
  const tagsQueueOnly = await send(world(QUEUE_CLOSE_ONLY), 'GET', '/api/conversation-conversion-tags');
  assert.equal(tagsQueueOnly.status, 403);
});

test('PRM-R1/R2: opções de recurso na administração respeitam os grants view_all', async () => {
  const scoped = await send(world(MANAGER), 'GET', '/api/access/resources');
  assert.equal(scoped.status, 200);
  assert.deepEqual(scoped.json?.channels, [{ id: CH_A, name: 'Canal sintético' }]);
  assert.deepEqual(scoped.json?.queues, [{ id: Q_A, name: 'Fila sintética', channelId: CH_A }]);
  assert.ok(scoped.calls.some((c) => c.sql.includes('FROM public.channels WHERE id = ANY') && c.values[0]?.toString() === CH_A));
  assert.ok(scoped.calls.some((c) => c.sql.includes('FROM public.queues WHERE id = ANY') && c.values[0]?.toString() === Q_A));

  const channelWide = { ...MANAGER, permissions: [...MANAGER.permissions, 'channels.view_all'] } as Profile;
  const channelGrant = await send(world(channelWide, { profiles: [MASTER, channelWide, AGENT, OPS, CLOSE_ONLY, BULK_CLOSE_ONLY, QUEUE_CLOSE_ONLY, WIDE_CONTACT] }), 'GET', '/api/access/resources');
  assert.deepEqual(channelGrant.json?.channels, [CH_A, CH_B].map((id) => ({ id, name: 'Canal sintético' })));
  assert.deepEqual(channelGrant.json?.queues, [{ id: Q_A, name: 'Fila sintética', channelId: CH_A }],
    'channels.view_all não expande filas');

  const queueWide = { ...MANAGER, permissions: [...MANAGER.permissions, 'queues.view_all'] } as Profile;
  const queueGrant = await send(world(queueWide, { profiles: [MASTER, queueWide, AGENT, OPS, CLOSE_ONLY, BULK_CLOSE_ONLY, QUEUE_CLOSE_ONLY, WIDE_CONTACT] }), 'GET', '/api/access/resources');
  assert.deepEqual(queueGrant.json?.channels, [{ id: CH_A, name: 'Canal sintético' }]);
  assert.deepEqual(queueGrant.json?.queues, [Q_A, Q_B].map((id) => ({ id, name: 'Fila sintética', channelId: CH_A })));
});

test('presença revalida conv.message e não lê nem grava após revogação concorrente', async () => {
  const presenceAgent: Profile = {
    ...AGENT, id: P_NEW, name: 'Agente de presença', permissions: ['conv.message'],
  };
  const initial = world(presenceAgent, {
    profiles: [MASTER, MANAGER, AGENT, OPS, CLOSE_ONLY, BULK_CLOSE_ONLY, QUEUE_CLOSE_ONLY, WIDE_CONTACT, presenceAgent],
    actorPermissionsAfterAccessLock: [],
  });

  const read = await send(initial, 'GET', '/api/me/presence');
  assert.equal(read.status, 403);
  assert.ok(read.calls.some((call) => call.sql.includes("pg_advisory_xact_lock_shared(hashtextextended('doctorsale:access-users:'")),
    'a leitura deve serializar com a revogação de grants');
  assert.ok(!read.calls.some((call) => call.sql.includes('FROM public.agent_presence')),
    'a presença não deve ser consultada depois da revogação');

  const write = await send(initial, 'PUT', '/api/me/presence', { availability: 'available' });
  assert.equal(write.status, 403);
  assert.ok(write.calls.some((call) => call.sql.includes("pg_advisory_xact_lock_shared(hashtextextended('doctorsale:access-users:'")),
    'a mutação deve serializar com a revogação de grants');
  assert.ok(!write.calls.some((call) => call.sql.includes('INSERT INTO public.agent_presence')),
    'a presença não deve ser alterada depois da revogação');
});

test('catálogos de tags revalidam contact.sensitive.read antes de listar', async () => {
  const sensitiveReader: Profile = {
    ...AGENT, id: P_NEW, name: 'Leitor sensível', permissions: ['contact.sensitive.read'],
  };
  const w = world(sensitiveReader, {
    profiles: [MASTER, MANAGER, AGENT, OPS, CLOSE_ONLY, BULK_CLOSE_ONLY, QUEUE_CLOSE_ONLY, WIDE_CONTACT, sensitiveReader],
    actorPermissionsAfterAccessLock: [],
  });

  for (const path of ['/api/contact-tags', '/api/professional-tags']) {
    const result = await send(w, 'GET', path);
    assert.equal(result.status, 403, `${path} deve negar após revogação concorrente`);
    assert.ok(result.calls.some((call) => call.sql.includes("pg_advisory_xact_lock_shared(hashtextextended('doctorsale:access-users:'")),
      `${path} deve serializar com a revogação de grants`);
    assert.ok(!result.calls.some((call) => call.sql.includes('FROM public.tags')),
      `${path} não deve consultar tags após revogação`);
  }
});

test('catálogos de configuração revalidam a permissão de leitura antes de consultar', async () => {
  const cases: Array<{ path: string; permission: string; query: string }> = [
    { path: '/api/settings/tags', permission: 'access.view', query: 'FROM public.tags' },
    { path: '/api/contact-qualification-options', permission: 'contact.read', query: 'FROM public.contact_qualification_options' },
    { path: '/api/settings/contact-qualification-options', permission: 'access.view', query: 'FROM public.contact_qualification_options' },
  ];

  for (const [index, item] of cases.entries()) {
    const reader: Profile = {
      ...AGENT, id: P_NEW, name: `Leitor de catálogo ${index}`, permissions: [item.permission],
    };
    const w = world(reader, {
      profiles: [MASTER, MANAGER, AGENT, OPS, CLOSE_ONLY, BULK_CLOSE_ONLY, QUEUE_CLOSE_ONLY, WIDE_CONTACT, reader],
      actorPermissionsAfterAccessLock: [],
    });
    const result = await send(w, 'GET', item.path);
    assert.equal(result.status, 403, `${item.path} deve negar após revogação concorrente`);
    assert.ok(result.calls.some((call) => call.sql.includes("pg_advisory_xact_lock_shared(hashtextextended('doctorsale:access-users:'")),
      `${item.path} deve serializar com a alteração de grants`);
    assert.ok(!result.calls.some((call) => call.sql.includes(item.query)),
      `${item.path} não deve consultar o catálogo após revogação`);
  }
});

test('respostas rápidas pessoais revalidam conv.personal_quick_replies.manage antes de listar', async () => {
  const replyManager: Profile = {
    ...AGENT, id: P_NEW, name: 'Gerente de respostas próprias', permissions: ['conv.personal_quick_replies.manage'],
  };
  const w = world(replyManager, {
    profiles: [MASTER, MANAGER, AGENT, OPS, CLOSE_ONLY, BULK_CLOSE_ONLY, QUEUE_CLOSE_ONLY, WIDE_CONTACT, replyManager],
    actorPermissionsAfterAccessLock: [],
  });

  const result = await send(w, 'GET', '/api/personal-quick-replies');
  assert.equal(result.status, 403);
  assert.ok(result.calls.some((call) => call.sql.includes("pg_advisory_xact_lock_shared(hashtextextended('doctorsale:access-users:'")),
    'a listagem deve serializar com a revogação de grants');
  assert.ok(!result.calls.some((call) => call.sql.includes('FROM public.personal_quick_replies')),
    'as respostas pessoais não devem ser consultadas após revogação');
});

test('leituras da caixa de e-mail revalidam conv.view antes de consultar conteúdo', async () => {
  const mailboxReader: Profile = {
    ...AGENT, id: P_NEW, name: 'Leitor de caixa própria', permissions: ['conv.view'],
  };
  const w = world(mailboxReader, {
    profiles: [MASTER, MANAGER, AGENT, OPS, CLOSE_ONLY, BULK_CLOSE_ONLY, QUEUE_CLOSE_ONLY, WIDE_CONTACT, mailboxReader],
    actorPermissionsAfterAccessLock: [],
  });
  const cases = [
    { path: '/api/email/close-reasons', sensitiveQuery: 'FROM public.email_close_reasons' },
    { path: '/api/email/tags', sensitiveQuery: 'FROM public.tags' },
    { path: '/api/email/queue', sensitiveQuery: 'FROM public.email_items' },
    { path: '/api/email/items/99999999-9999-4999-8999-999999999999', sensitiveQuery: 'FROM public.email_items' },
  ];

  for (const item of cases) {
    const result = await send(w, 'GET', item.path);
    assert.equal(result.status, 403, `${item.path} deve negar após revogação concorrente`);
    assert.ok(result.calls.some((call) => call.sql.includes("pg_advisory_xact_lock_shared(hashtextextended('doctorsale:access-users:'")),
      `${item.path} deve serializar com a revogação de grants`);
    assert.ok(!result.calls.some((call) => call.sql.includes(item.sensitiveQuery)),
      `${item.path} não deve consultar dados da caixa após revogação`);
  }
});

test('fila de conversas pendentes revalida conv.view e escopo antes de ler contatos', async () => {
  const pendingReader: Profile = {
    ...AGENT, id: P_NEW, name: 'Leitor de pendentes', view: 'all', permissions: ['conv.view'],
  };
  const w = world(pendingReader, {
    profiles: [MASTER, MANAGER, AGENT, OPS, CLOSE_ONLY, BULK_CLOSE_ONLY, QUEUE_CLOSE_ONLY, WIDE_CONTACT, pendingReader],
    actorPermissionsAfterAccessLock: [],
  });

  const result = await send(w, 'GET', '/api/conversations/pendentes');
  assert.equal(result.status, 403, 'a fila deve negar após revogação concorrente');
  assert.ok(result.calls.some((call) => call.sql.includes("pg_advisory_xact_lock_shared(hashtextextended('doctorsale:access-users:'")),
    'a lista deve serializar com alteração de grants e escopos');
  assert.ok(!result.calls.some((call) => call.sql.includes('FROM public.conversations c')),
    'a fila não deve consultar conversas/contatos após revogação');
});

test('configuração de requisição revalida flow.config.manage antes de ler ou gravar', async () => {
  const settingsManager: Profile = {
    ...AGENT, id: P_NEW, name: 'Gerente de configuração de requisição', permissions: ['flow.config.manage'],
  };
  const w = world(settingsManager, {
    profiles: [MASTER, MANAGER, AGENT, OPS, CLOSE_ONLY, BULK_CLOSE_ONLY, QUEUE_CLOSE_ONLY, WIDE_CONTACT, settingsManager],
    actorPermissionsAfterAccessLock: [],
  });

  const result = await send(w, 'GET', '/api/settings/requisition-categories');
  assert.equal(result.status, 403, 'a configuração deve negar após revogação concorrente');
  assert.ok(result.calls.some((call) => call.sql.includes("pg_advisory_xact_lock_shared(hashtextextended('doctorsale:access-users:'")),
    'a configuração deve serializar com revogação de grants');
  assert.ok(!result.calls.some((call) => call.sql.includes('public.quote_design_categories') || call.sql.includes('public.requisition_categories')),
    'nenhuma configuração deve ser consultada após revogação');
  assert.equal(result.writes.length, 0, 'defaults não devem ser criados depois da revogação');
});

test('lembretes Pendentes revalidam conv.view antes de consultar metadados', async () => {
  const reminderReader: Profile = {
    ...AGENT, id: P_NEW, name: 'Leitor de lembretes', permissions: ['conv.view'],
  };
  const w = world(reminderReader, {
    profiles: [MASTER, MANAGER, AGENT, OPS, CLOSE_ONLY, BULK_CLOSE_ONLY, QUEUE_CLOSE_ONLY, WIDE_CONTACT, reminderReader],
    actorPermissionsAfterAccessLock: [],
  });

  const result = await send(w, 'GET', '/api/conversations/pending-reminders');
  assert.equal(result.status, 403, 'os lembretes devem negar após revogação concorrente');
  assert.ok(result.calls.some((call) => call.sql.includes("pg_advisory_xact_lock_shared(hashtextextended('doctorsale:access-users:'")),
    'a consulta deve serializar com revogação de grants');
  assert.ok(!result.calls.some((call) => call.sql.includes('public.conversation_pendencies')),
    'nenhum metadado de lembrete deve ser consultado após revogação');
});
