/**
 * Testes de integração do chat interno local (CHT-01). Dados sintéticos apenas ("Usuário Sintético …").
 * Requer DATABASE_APP_URL (papel doctorsale_app: RLS e grants ativos, usado pela aplicação) e DATABASE_URL
 * (privilegiado, usado só para fixtures e verificações de schema). Banco descartável; nenhum dado real.
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, randomBytes } from 'node:crypto';
import { Writable } from 'node:stream';
import pg from 'pg';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.js';
import type { AppConfig } from '../src/config.js';
import { latestMigrationVersion } from '../src/migrations.js';
import { hashPassword } from '../src/security.js';
import { withTenant } from '../src/db.js';
import { enableImplementationPermissions } from './implementation-permission-gates.js';

const PASSWORD = `senha-${randomBytes(12).toString('hex')}`;
const SENTINEL = 'CONTEUDO-SENTINELA-CHAT-NAO-LOGAR';
const cfg: AppConfig = {
  env: 'development', port: 3000, publicOrigin: 'http://127.0.0.1:18090',
  cookieSecure: false, sessionTtlHours: 8, simulatedChannel: false,
  loginThrottleKey: Buffer.alloc(32, 7),
  db: { host: 'db', port: 5432, database: 'doctorsale', user: 'postgres', password: 'qa-only' },
};

interface Actor { cookie: string; userId: string; orgId: string }

describe('Chat interno (CHT-01) · autorização, par elegível, idempotência, paginação, auditoria', () => {
  let restoreImplementationPermissions = () => {};
  let app: FastifyInstance;
  let pool: pg.Pool;
  let admin: pg.Pool;
  let logs = '';
  let orgA = '';
  let orgB = '';
  let masterA: Actor;
  let chat1: Actor; // conv.chat
  let chat2: Actor; // conv.chat
  let chat3: Actor; // conv.chat
  let chatRev: Actor; // conv.chat, perfil próprio (revogação ao final)
  let supA: Actor; // Supervisor, sem conv.chat
  let agenteA: Actor; // Agente, sem conv.chat
  let inactiveA: Actor; // conv.chat, usuário inativo
  let inactiveProfileA: Actor; // conv.chat, perfil inativo
  let masterB: Actor; // Master da outra organização
  let chatB: Actor; // conv.chat na outra organização
  let chat3Id = '';
  let chatRevId = '';
  let inactiveId = '';
  let inactiveProfileId = '';

  async function login(slug: string, email: string): Promise<string> {
    const res = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { orgSlug: slug, email, password: PASSWORD } });
    assert.equal(res.statusCode, 200, `login falhou: ${res.statusCode}`);
    return res.cookies.find((c) => c.name === 'ds_session')?.value ?? '';
  }

  async function makeOrg(slug: string): Promise<string> {
    const r = await admin.query('INSERT INTO organizations(slug, name, org_type) VALUES($1, $2, $3) RETURNING id', [slug, `Org ${slug}`, 'negocios']);
    const orgId = r.rows[0].id;
    await admin.query('SELECT public.access_create_default_profiles($1)', [orgId]);
    return orgId;
  }

  async function profileId(orgId: string, name: string): Promise<string> {
    return (await admin.query('SELECT id FROM access_profiles WHERE organization_id = $1 AND name = $2', [orgId, name])).rows[0].id;
  }

  async function customProfile(orgId: string, name: string, perms: string[], active = true): Promise<string> {
    const r = await admin.query(
      'INSERT INTO access_profiles(organization_id, name, conversation_view, active) VALUES($1, $2, \'none\', $3) RETURNING id',
      [orgId, name, active],
    );
    for (const perm of perms) {
      await admin.query('INSERT INTO access_profile_permissions(organization_id, profile_id, permission) VALUES($1, $2, $3)', [orgId, r.rows[0].id, perm]);
    }
    return r.rows[0].id;
  }

  async function makeUser(orgId: string, profile: string, role: string, label: string, status = 'ativo'): Promise<string> {
    const hash = await hashPassword(PASSWORD);
    const r = await admin.query(
      `INSERT INTO users(organization_id, email_norm, full_name, password_hash, role, profile_id, status, created_at)
       VALUES($1, $2, $3, $4, $5, $6, $7, now()) RETURNING id`,
      [orgId, `${label}-${orgId.slice(0, 8)}@test.local`, `Usuário Sintético ${label}`, hash, role, profile, status],
    );
    return r.rows[0].id;
  }

  async function actorFor(orgSlug: string, orgId: string, userId: string, label: string): Promise<Actor> {
    return { cookie: await login(orgSlug, `${label}-${orgId.slice(0, 8)}@test.local`), userId, orgId };
  }

  async function api(actor: Actor | null, method: string, url: string, payload?: unknown, headers: Record<string, string> = {}) {
    return app.inject({
      method: method as any,
      url,
      cookies: actor ? { ds_session: actor.cookie } : undefined,
      headers,
      payload: (payload ?? (method === 'GET' ? undefined : {})) as any,
    });
  }

  function send(actor: Actor, peerId: string, body: unknown, clientMessageId = randomUUID()) {
    return api(actor, 'POST', `/api/chat/threads/${peerId}/messages`, { clientMessageId, body });
  }

  async function count(sql: string, params: unknown[]): Promise<number> {
    return Number((await admin.query(sql, params)).rows[0].n);
  }

  async function threadCount(orgId: string, a: string, b: string): Promise<number> {
    return count(
      `SELECT count(*)::int AS n FROM internal_chat_threads WHERE organization_id = $1
       AND user_low_id = LEAST($2::uuid, $3::uuid) AND user_high_id = GREATEST($2::uuid, $3::uuid)`, [orgId, a, b]);
  }

  async function messageCount(orgId: string, a: string, b: string): Promise<number> {
    return count(
      `SELECT count(*)::int AS n FROM internal_chat_messages m JOIN internal_chat_threads t
         ON t.organization_id = m.organization_id AND t.id = m.thread_id
       WHERE m.organization_id = $1 AND t.user_low_id = LEAST($2::uuid, $3::uuid) AND t.user_high_id = GREATEST($2::uuid, $3::uuid)`,
      [orgId, a, b]);
  }

  /** Percorre todas as páginas com o limite informado. Retorna itens na ordem recebida e número de páginas. */
  async function listAll(actor: Actor, peerId: string, limit = 50) {
    const items: Array<{ id: string; createdAt: string; body: string; own: boolean; authorUserId: string }> = [];
    let cursor: string | null = null;
    let pages = 0;
    do {
      const qs = `limit=${limit}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`;
      const res = await api(actor, 'GET', `/api/chat/threads/${peerId}/messages?${qs}`);
      assert.equal(res.statusCode, 200, res.body);
      const body = res.json();
      items.push(...body.items);
      cursor = body.nextCursor;
      pages += 1;
      assert.ok(pages < 1000, 'paginação não terminou');
    } while (cursor);
    return { items, pages };
  }

  before(async () => {
    restoreImplementationPermissions = enableImplementationPermissions('conv.chat');
    if (!process.env.DATABASE_URL || !process.env.DATABASE_APP_URL) {
      throw new Error('DATABASE_URL e DATABASE_APP_URL devem estar definidas');
    }
    pool = new pg.Pool({ connectionString: process.env.DATABASE_APP_URL });
    admin = new pg.Pool({ connectionString: process.env.DATABASE_URL });
    const logStream = new Writable({ write(chunk, _enc, cb) { logs += chunk.toString(); cb(); } });
    app = await buildApp(cfg, pool, latestMigrationVersion(), await hashPassword('dummy-login-password'), logStream);

    const stamp = Date.now().toString(36);
    const slugA = `chat-a-${stamp}`;
    const slugB = `chat-b-${stamp}`;
    orgA = await makeOrg(slugA);
    orgB = await makeOrg(slugB);

    const masterProfileA = await profileId(orgA, 'Master');
    const masterProfileB = await profileId(orgB, 'Master');
    const chatProfileA = await customProfile(orgA, 'Chat sintético', ['conv.chat', 'contact.read']);
    const chatProfileB = await customProfile(orgB, 'Chat sintético B', ['conv.chat']);
    const revProfileA = await customProfile(orgA, 'Chat revogável', ['conv.chat']);
    const inactiveProfileRow = await customProfile(orgA, 'Chat perfil inativo', ['conv.chat'], false);
    const supProfileA = await profileId(orgA, 'Supervisor');
    const agenteProfileA = await profileId(orgA, 'Agente');

    const idMaster = await makeUser(orgA, masterProfileA, 'master', 'master-a');
    const id1 = await makeUser(orgA, chatProfileA, 'agente', 'chat-1');
    const id2 = await makeUser(orgA, chatProfileA, 'agente', 'chat-2');
    chat3Id = await makeUser(orgA, chatProfileA, 'agente', 'chat-3');
    chatRevId = await makeUser(orgA, revProfileA, 'agente', 'chat-rev');
    const idSup = await makeUser(orgA, supProfileA, 'supervisao', 'sup-a');
    const idAgente = await makeUser(orgA, agenteProfileA, 'agente', 'agente-a');
    inactiveId = await makeUser(orgA, chatProfileA, 'agente', 'inativo-a', 'inativo');
    inactiveProfileId = await makeUser(orgA, inactiveProfileRow, 'agente', 'perfil-inativo-a');
    const idMasterB = await makeUser(orgB, masterProfileB, 'master', 'master-b');
    const idChatB = await makeUser(orgB, chatProfileB, 'agente', 'chat-b');

    masterA = await actorFor(slugA, orgA, idMaster, 'master-a');
    chat1 = await actorFor(slugA, orgA, id1, 'chat-1');
    chat2 = await actorFor(slugA, orgA, id2, 'chat-2');
    chat3 = await actorFor(slugA, orgA, chat3Id, 'chat-3');
    chatRev = await actorFor(slugA, orgA, chatRevId, 'chat-rev');
    supA = await actorFor(slugA, orgA, idSup, 'sup-a');
    agenteA = await actorFor(slugA, orgA, idAgente, 'agente-a');
    inactiveA = { cookie: '', userId: inactiveId, orgId: orgA };
    inactiveProfileA = { cookie: '', userId: inactiveProfileId, orgId: orgA };
    masterB = await actorFor(slugB, orgB, idMasterB, 'master-b');
    chatB = await actorFor(slugB, orgB, idChatB, 'chat-b');
    // Logins de usuários inativos ocorrem antes da inativação; os cookies são emitidos a seguir pelo fixture.
    inactiveA.cookie = await loginBeforeDeactivation(slugA, orgA, 'inativo-a');
    inactiveProfileA.cookie = await loginBeforeDeactivation(slugA, orgA, 'perfil-inativo-a');
  });

  /** Usuários inativos ou de perfil inativo não conseguem logar; o cookie é emitido enquanto estão ativos. */
  async function loginBeforeDeactivation(slug: string, orgId: string, label: string): Promise<string> {
    // Ativa temporariamente para obter sessão, depois restaura o estado de teste.
    if (label === 'inativo-a') await admin.query('UPDATE users SET status = $2 WHERE id = $1', [inactiveId, 'ativo']);
    if (label === 'perfil-inativo-a') await admin.query('UPDATE access_profiles SET active = true WHERE id = (SELECT profile_id FROM users WHERE id = $1)', [inactiveProfileId]);
    const cookie = await login(slug, `${label}-${orgId.slice(0, 8)}@test.local`);
    if (label === 'inativo-a') await admin.query('UPDATE users SET status = $2 WHERE id = $1', [inactiveId, 'inativo']);
    if (label === 'perfil-inativo-a') await admin.query('UPDATE access_profiles SET active = false WHERE id = (SELECT profile_id FROM users WHERE id = $1)', [inactiveProfileId]);
    return cookie;
  }

  after(async () => {
    await app?.close();
    await pool?.end();
    await admin?.end();
    restoreImplementationPermissions();
  });

  describe('sessão e permissão', () => {
    it('sem sessão → 401 nas três rotas', async () => {
      assert.equal((await api(null, 'GET', `/api/chat/participants`)).statusCode, 401);
      assert.equal((await api(null, 'GET', `/api/chat/threads/${chat2.userId}/messages`)).statusCode, 401);
      assert.equal((await api(null, 'POST', `/api/chat/threads/${chat2.userId}/messages`, { clientMessageId: randomUUID(), body: 'x' })).statusCode, 401);
    });

    it('sem conv.chat → 403 nas três rotas, sem criar thread', async () => {
      assert.equal((await api(agenteA, 'GET', '/api/chat/participants')).statusCode, 403);
      assert.equal((await api(agenteA, 'GET', `/api/chat/threads/${chat1.userId}/messages`)).statusCode, 403);
      assert.equal((await send(agenteA, chat1.userId, 'tentativa')).statusCode, 403);
      assert.equal((await api(supA, 'POST', `/api/chat/threads/${chat1.userId}/messages`, { clientMessageId: randomUUID(), body: 'x' })).statusCode, 403);
      assert.equal(await threadCount(orgA, agenteA.userId, chat1.userId), 0);
    });

    it('participants lista somente usuários elegíveis, com id e nome', async () => {
      const res = await api(chat1, 'GET', '/api/chat/participants');
      assert.equal(res.statusCode, 200, res.body);
      const ids = res.json().items.map((i: { id: string }) => i.id);
      assert.ok(ids.includes(chat2.userId));
      assert.ok(ids.includes(chat3Id));
      assert.ok(ids.includes(masterA.userId), 'Master tem conv.chat por padrão');
      assert.ok(ids.includes(chatRevId), 'perfil com conv.chat ainda elegível antes da revogação');
      for (const excluded of [chat1.userId, agenteA.userId, supA.userId, inactiveId, inactiveProfileId, masterB.userId, chatB.userId]) {
        assert.ok(!ids.includes(excluded), `não deveria listar ${excluded}`);
      }
      for (const item of res.json().items) {
        assert.deepEqual(Object.keys(item).sort(), ['id', 'name']);
      }
    });

    it('Master recebe conv.chat em novas organizações e Agente/Supervisor não', async () => {
      const perms = async (orgId: string, name: string) => (await admin.query(
        `SELECT coalesce(array_agg(ap.permission ORDER BY ap.permission), '{}') AS p FROM access_profiles p
         LEFT JOIN access_profile_permissions ap ON ap.profile_id = p.id WHERE p.organization_id = $1 AND p.name = $2 GROUP BY p.id`,
        [orgId, name])).rows[0].p as string[];
      assert.ok((await perms(orgA, 'Master')).includes('conv.chat'));
      assert.ok((await perms(orgB, 'Master')).includes('conv.chat'));
      assert.ok(!(await perms(orgA, 'Agente')).includes('conv.chat'));
      assert.ok(!(await perms(orgA, 'Supervisor')).includes('conv.chat'));
    });
  });

  describe('par elegível, thread canônica e isolamento', () => {
    it('par inelegível é 404 indistinguível; par igual ao ator e id malformado são 400', async () => {
      const ineligible = [agenteA.userId, supA.userId, inactiveId, inactiveProfileId, masterB.userId, randomUUID()];
      for (const peer of ineligible) {
        const get = await api(chat1, 'GET', `/api/chat/threads/${peer}/messages`);
        const post = await send(chat1, peer, 'olá');
        assert.equal(get.statusCode, 404, `GET ${peer}`);
        assert.equal(post.statusCode, 404, `POST ${peer}`);
        assert.equal(get.json().error.code, 'not_found');
        assert.equal(post.json().error.code, 'not_found');
      }
      assert.equal((await api(chat1, 'GET', `/api/chat/threads/${chat1.userId}/messages`)).statusCode, 400);
      assert.equal((await send(chat1, chat1.userId, 'olá')).statusCode, 400);
      assert.equal((await api(chat1, 'GET', '/api/chat/threads/nao-e-uuid/messages')).statusCode, 400);
      assert.equal((await send(chat1, 'nao-e-uuid', 'olá')).statusCode, 400);
    });

    it('GET não cria thread; primeiro envio cria; envios e respostas no mesmo par reutilizam a mesma thread', async () => {
      const get = await api(masterA, 'GET', `/api/chat/threads/${chat2.userId}/messages`);
      assert.equal(get.statusCode, 200, get.body);
      assert.deepEqual(get.json(), { items: [], nextCursor: null });
      assert.equal(await threadCount(orgA, masterA.userId, chat2.userId), 0);

      assert.equal((await send(masterA, chat2.userId, 'primeira')).statusCode, 201);
      assert.equal(await threadCount(orgA, masterA.userId, chat2.userId), 1);
      assert.equal((await send(chat2, masterA.userId, 'resposta')).statusCode, 201);
      assert.equal((await send(masterA, chat2.userId, 'segunda')).statusCode, 201);
      assert.equal(await threadCount(orgA, masterA.userId, chat2.userId), 1, 'uma única thread canônica por par');
      assert.equal(await messageCount(orgA, masterA.userId, chat2.userId), 3);
    });

    it('terceiro e Master não participante não leem a conversa de outro par', async () => {
      await send(chat1, chat2.userId, 'mensagem privada A1-A2');
      const seenByChat3 = await listAll(chat3, chat1.userId);
      const seenByMaster = await api(masterA, 'GET', `/api/chat/threads/${chat1.userId}/messages`);
      assert.equal(seenByMaster.statusCode, 200);
      assert.deepEqual(seenByMaster.json().items, [], 'Master não lê o par A1-A2');
      assert.ok(!seenByChat3.items.some((m) => m.body.includes('privada A1-A2')));
      assert.equal(seenByChat3.items.length, 0, 'thread A1-A3 ainda sem mensagens');
    });

    it('outra organização não enxerga o par (404) e o RLS sem contexto de tenant devolve zero linhas', async () => {
      assert.equal((await api(masterB, 'GET', `/api/chat/threads/${chat1.userId}/messages`)).statusCode, 404);
      assert.equal((await send(masterB, chat1.userId, 'cruzado')).statusCode, 404);
      const noContext = await pool.query('SELECT count(*)::int AS n FROM public.internal_chat_messages');
      assert.equal(noContext.rows[0].n, 0);
      const noContextThreads = await pool.query('SELECT count(*)::int AS n FROM public.internal_chat_threads');
      assert.equal(noContextThreads.rows[0].n, 0);
      const inOrgB = await withTenant(pool, orgB, async (c) => (await c.query(
        'SELECT count(*)::int AS n FROM public.internal_chat_messages WHERE author_user_id = $1', [chat2.userId])).rows[0].n);
      assert.equal(inOrgB, 0);
    });
  });

  describe('envio idempotente, validação e texto', () => {
    it('repetição idêntica devolve a mesma mensagem (200); mesmo id com outro corpo ou outro par dá 409', async () => {
      const clientMessageId = randomUUID();
      const first = await send(chat1, chat2.userId, '  texto idempotente  ', clientMessageId);
      assert.equal(first.statusCode, 201, first.body);
      const msg = first.json().message;
      assert.equal(msg.body, 'texto idempotente', 'corpo é salvo após trim');
      assert.equal(msg.own, true);

      const repeat = await send(chat1, chat2.userId, 'texto idempotente', clientMessageId);
      assert.equal(repeat.statusCode, 200, repeat.body);
      assert.equal(repeat.json().message.id, msg.id);

      const otherBody = await send(chat1, chat2.userId, 'outro texto', clientMessageId);
      assert.equal(otherBody.statusCode, 409);
      assert.equal(otherBody.json().error.code, 'idempotency_conflict');

      const otherPair = await send(chat1, chat3Id, 'outro par', clientMessageId);
      assert.equal(otherPair.statusCode, 409);
      assert.equal(await messageCount(orgA, chat1.userId, chat2.userId) >= 1, true);
      const stored = await count('SELECT count(*)::int AS n FROM internal_chat_messages WHERE client_message_id = $1', [clientMessageId]);
      assert.equal(stored, 1, 'uma única linha para o identificador');
      assert.equal(await threadCount(orgA, chat1.userId, chat3Id), 0, '409 não deixa thread criada');
    });

    it('limites de texto: vazio/espaços e 2001 caracteres são 400; 2000 caracteres (emoji contado por código) é 201', async () => {
      assert.equal((await send(chat1, chat2.userId, '')).statusCode, 400);
      assert.equal((await send(chat1, chat2.userId, ' \n\t ')).statusCode, 400);
      assert.equal((await send(chat1, chat2.userId, 'a'.repeat(2001))).statusCode, 400);
      assert.equal((await send(chat1, chat2.userId, '😀'.repeat(2001))).statusCode, 400);
      assert.equal((await send(chat1, chat2.userId, 'a'.repeat(2000))).statusCode, 201);
      assert.equal((await send(chat1, chat2.userId, '😀'.repeat(2000))).statusCode, 201);
    });

    it('corpo fora do contrato é 400: chave extra, chave ausente, tipo, UUID inválido, NUL e surrogate isolado', async () => {
      const url = `/api/chat/threads/${chat2.userId}/messages`;
      assert.equal((await api(chat1, 'POST', url, { clientMessageId: randomUUID(), body: 'x', extra: 1 })).statusCode, 400);
      assert.equal((await api(chat1, 'POST', url, { body: 'x' })).statusCode, 400);
      assert.equal((await api(chat1, 'POST', url, { clientMessageId: randomUUID(), body: 123 })).statusCode, 400);
      assert.equal((await api(chat1, 'POST', url, { clientMessageId: 'nao-uuid', body: 'x' })).statusCode, 400);
      assert.equal((await api(chat1, 'POST', url, { clientMessageId: randomUUID(), body: 'a\u0000b' })).statusCode, 400);
      assert.equal((await api(chat1, 'POST', url, { clientMessageId: randomUUID(), body: 'a\ud800b' })).statusCode, 400);
      assert.equal((await api(chat1, 'POST', url, [])).statusCode, 400);
    });

    it('Content-Type ausente ou diferente de JSON é 415; Origin ou Sec-Fetch-Site de outro site é 403', async () => {
      const url = `/api/chat/threads/${chat2.userId}/messages`;
      const body = JSON.stringify({ clientMessageId: randomUUID(), body: 'x' });
      const noJson = await app.inject({ method: 'POST', url, cookies: { ds_session: chat1.cookie }, headers: { 'content-type': 'text/plain' }, payload: body });
      assert.equal(noJson.statusCode, 415);
      const foreignOrigin = await api(chat1, 'POST', url, { clientMessageId: randomUUID(), body: 'x' }, { origin: 'http://evil.example' });
      assert.equal(foreignOrigin.statusCode, 403);
      const crossSite = await api(chat1, 'POST', url, { clientMessageId: randomUUID(), body: 'x' }, { 'sec-fetch-site': 'cross-site' });
      assert.equal(crossSite.statusCode, 403);
    });
  });

  describe('paginação por cursor', () => {
    it('120+ mensagens: páginas de 50 sem repetição nem perda, ordem decrescente, último nextCursor nulo', async () => {
      for (let i = 0; i < 120; i += 1) {
        assert.equal((await send(chat2, chat1.userId, `mensagem paginada ${i}`)).statusCode, 201);
      }
      const total = await messageCount(orgA, chat1.userId, chat2.userId);
      const { items, pages } = await listAll(chat1, chat2.userId, 50);
      assert.equal(items.length, total);
      assert.equal(new Set(items.map((m) => m.id)).size, total, 'sem repetição');
      assert.equal(pages, Math.ceil(total / 50));
      for (let i = 1; i < items.length; i += 1) {
        assert.ok(items[i - 1].createdAt >= items[i].createdAt, 'ordem decrescente');
      }
      const last = await api(chat1, 'GET', `/api/chat/threads/${chat2.userId}/messages?limit=100`);
      assert.equal(last.statusCode, 200);
      assert.equal(last.json().items.length, Math.min(100, total));
    });

    it('limit fora de 1–100, não numérico ou repetido é 400; cursor adulterado, de outro par ou lixo é 400', async () => {
      const base = `/api/chat/threads/${chat2.userId}/messages`;
      for (const qs of ['limit=0', 'limit=101', 'limit=abc', 'limit=5&limit=6', 'cursor=a&cursor=b']) {
        assert.equal((await api(chat1, 'GET', `${base}?${qs}`)).statusCode, 400, qs);
      }
      const page = await api(chat1, 'GET', `${base}?limit=10`);
      const cursor = page.json().nextCursor as string;
      assert.ok(cursor, 'há próxima página');
      const tampered = cursor.slice(0, 8) + (cursor[8] === 'A' ? 'B' : 'A') + cursor.slice(9);
      assert.equal((await api(chat1, 'GET', `${base}?cursor=${encodeURIComponent(tampered)}`)).statusCode, 400);
      assert.equal((await api(chat1, 'GET', `${base}?cursor=lixo!!`)).statusCode, 400);
      assert.equal((await api(chat1, 'GET', `${base}?cursor=`)).statusCode, 400);
      // Cursor válido do par A1-A2 não vale para o par A1-A3.
      assert.equal((await api(chat1, 'GET', `/api/chat/threads/${chat3Id}/messages?cursor=${encodeURIComponent(cursor)}`)).statusCode, 400);
    });
  });

  describe('concorrência', () => {
    it('10 envios paralelos com ids distintos geram 10 linhas; primeiro envio paralelo cria uma única thread', async () => {
      const sends = Array.from({ length: 10 }, (_, i) => send(chat1, chat3Id, `paralelo ${i}`));
      const results = await Promise.all(sends);
      assert.ok(results.every((r) => r.statusCode === 201), results.map((r) => r.statusCode).join(','));
      assert.equal(await threadCount(orgA, chat1.userId, chat3Id), 1);
      assert.equal(await messageCount(orgA, chat1.userId, chat3Id), 10);
    });

    it('2 envios paralelos com o mesmo id geram 1 linha e respostas 201 + 200', async () => {
      const clientMessageId = randomUUID();
      const [a, b] = await Promise.all([
        send(chat2, chat3Id, 'mesmo envio', clientMessageId),
        send(chat2, chat3Id, 'mesmo envio', clientMessageId),
      ]);
      assert.deepEqual([a.statusCode, b.statusCode].sort(), [200, 201]);
      assert.equal(a.json().message.id, b.json().message.id);
      assert.equal(await count('SELECT count(*)::int AS n FROM internal_chat_messages WHERE client_message_id = $1', [clientMessageId]), 1);
    });
  });

  describe('integridade no banco (RLS, chaves compostas, append-only)', () => {
    it('UPDATE e DELETE em mensagens e threads são negados ao papel de runtime', async () => {
      const anyMessage = (await admin.query('SELECT id FROM internal_chat_messages LIMIT 1')).rows[0].id;
      const anyThread = (await admin.query('SELECT id FROM internal_chat_threads LIMIT 1')).rows[0].id;
      await assert.rejects(pool.query('UPDATE internal_chat_messages SET body = body WHERE id = $1', [anyMessage]), (e: { code?: string }) => e.code === '42501');
      await assert.rejects(pool.query('DELETE FROM internal_chat_messages WHERE id = $1', [anyMessage]), (e: { code?: string }) => e.code === '42501');
      await assert.rejects(pool.query('UPDATE internal_chat_threads SET created_at = created_at WHERE id = $1', [anyThread]), (e: { code?: string }) => e.code === '42501');
      await assert.rejects(pool.query('DELETE FROM internal_chat_threads WHERE id = $1', [anyThread]), (e: { code?: string }) => e.code === '42501');
    });

    it('privilégios do papel doctorsale_app: SELECT/INSERT concedidos; UPDATE, DELETE e TRUNCATE ausentes nas duas tabelas', async () => {
      const priv = async (table: string, p: string) => (await pool.query('SELECT has_table_privilege($1, $2) AS ok', [table, p])).rows[0].ok;
      for (const table of ['public.internal_chat_threads', 'public.internal_chat_messages']) {
        assert.equal(await priv(table, 'SELECT'), true, `${table} SELECT`);
        assert.equal(await priv(table, 'INSERT'), true, `${table} INSERT`);
        assert.equal(await priv(table, 'UPDATE'), false, `${table} UPDATE`);
        assert.equal(await priv(table, 'DELETE'), false, `${table} DELETE`);
        assert.equal(await priv(table, 'TRUNCATE'), false, `${table} TRUNCATE`);
      }
      const before = await count('SELECT count(*)::int AS n FROM internal_chat_messages', []);
      assert.ok(before > 0, 'há mensagens para provar que TRUNCATE não as remove');
      await assert.rejects(pool.query('TRUNCATE public.internal_chat_messages'), (e: { code?: string }) => e.code === '42501');
      await assert.rejects(pool.query('TRUNCATE public.internal_chat_threads'), (e: { code?: string }) => e.code === '42501');
      assert.equal(await count('SELECT count(*)::int AS n FROM internal_chat_messages', []), before);
    });

    it('gatilho bloqueia UPDATE e DELETE mesmo quando o privilégio é concedido por engano ao papel runtime', async () => {
      // RLS sem contexto esconde as linhas (UPDATE afeta zero linhas e o gatilho não dispara):
      // a tentativa roda dentro do tenant da própria mensagem, para que o gatilho seja de fato exercido.
      const anyMessage = (await admin.query('SELECT id FROM internal_chat_messages WHERE organization_id = $1 LIMIT 1', [orgA])).rows[0].id;
      const anyThread = (await admin.query('SELECT id FROM internal_chat_threads WHERE organization_id = $1 LIMIT 1', [orgA])).rows[0].id;
      const bodyBefore = (await admin.query('SELECT body FROM internal_chat_messages WHERE id = $1', [anyMessage])).rows[0].body;
      await admin.query('GRANT UPDATE, DELETE ON public.internal_chat_messages, public.internal_chat_threads TO doctorsale_app');
      try {
        const inTenant = (sql: string, params: unknown[]) => withTenant(pool, orgA, (c) => c.query(sql, params));
        await assert.rejects(inTenant('UPDATE internal_chat_messages SET body = body WHERE id = $1', [anyMessage]),
          (e: { message?: string }) => /imutável/.test(e.message ?? ''));
        await assert.rejects(inTenant('DELETE FROM internal_chat_messages WHERE id = $1', [anyMessage]),
          (e: { message?: string }) => /imutável/.test(e.message ?? ''));
        await assert.rejects(inTenant('UPDATE internal_chat_threads SET created_at = created_at WHERE id = $1', [anyThread]),
          (e: { message?: string }) => /imutável/.test(e.message ?? ''));
        await assert.rejects(inTenant('DELETE FROM internal_chat_threads WHERE id = $1', [anyThread]),
          (e: { message?: string }) => /imutável/.test(e.message ?? ''));
        assert.equal((await admin.query('SELECT body FROM internal_chat_messages WHERE id = $1', [anyMessage])).rows[0].body, bodyBefore);
      } finally {
        await admin.query('REVOKE UPDATE, DELETE ON public.internal_chat_messages, public.internal_chat_threads FROM doctorsale_app');
      }
      const stillOk = await pool.query('SELECT has_table_privilege($1, $2) AS ok', ['public.internal_chat_messages', 'UPDATE']);
      assert.equal(stillOk.rows[0].ok, false, 'privilégio revogado ao final do teste');
    });

    it('autor que não participa da thread é rejeitado pelo gatilho; usuário de outra organização é rejeitado por chave composta', async () => {
      const threadId = (await admin.query(
        'SELECT t.id FROM internal_chat_threads t WHERE t.organization_id = $1 AND t.user_low_id = LEAST($2::uuid,$3::uuid) AND t.user_high_id = GREATEST($2::uuid,$3::uuid)',
        [orgA, chat1.userId, chat2.userId])).rows[0].id;
      await assert.rejects(withTenant(pool, orgA, (c) => c.query(
        `INSERT INTO internal_chat_messages (organization_id, thread_id, author_user_id, client_message_id, body) VALUES ($1,$2,$3,$4,'intruso')`,
        [orgA, threadId, chat3Id, randomUUID()])), (e: { code?: string }) => e.code === '23514');
      await assert.rejects(withTenant(pool, orgA, (c) => c.query(
        'INSERT INTO internal_chat_threads (organization_id, user_low_id, user_high_id) VALUES ($1, LEAST($2::uuid,$3::uuid), GREATEST($2::uuid,$3::uuid))',
        [orgA, chatB.userId, chat1.userId])), (e: { code?: string }) => e.code === '23503');
    });

    it('CHECK de permissões aceita conv.chat e rejeita chave fora do catálogo', async () => {
      const r = await admin.query('SELECT id FROM access_profiles WHERE organization_id = $1 AND name = $2', [orgA, 'Agente']);
      await admin.query('INSERT INTO access_profile_permissions(organization_id, profile_id, permission) VALUES($1, $2, $3)', [orgA, r.rows[0].id, 'conv.chat']);
      await admin.query('DELETE FROM access_profile_permissions WHERE profile_id = $1 AND permission = $2', [r.rows[0].id, 'conv.chat']);
      await assert.rejects(admin.query('INSERT INTO access_profile_permissions(organization_id, profile_id, permission) VALUES($1, $2, $3)', [orgA, r.rows[0].id, 'conv.bogus']), (e: { code?: string }) => e.code === '23514');
    });

    it('RLS ativo nas duas tabelas novas', async () => {
      const rows = (await admin.query(`SELECT relname, relrowsecurity FROM pg_class WHERE relname IN ('internal_chat_threads','internal_chat_messages')`)).rows;
      assert.equal(rows.length, 2);
      assert.ok(rows.every((r) => r.relrowsecurity === true));
    });
  });

  describe('auditoria sem conteúdo e rollback', () => {
    it('cada envio aprovado gera uma auditoria sem detalhe e sem corpo; repetição não gera nova', async () => {
      const sent = await send(chat1, chat2.userId, SENTINEL);
      assert.equal(sent.statusCode, 201);
      const messageId = sent.json().message.id;
      const repeat = await send(chat1, chat2.userId, SENTINEL, (await admin.query('SELECT client_message_id FROM internal_chat_messages WHERE id = $1', [messageId])).rows[0].client_message_id);
      assert.equal(repeat.statusCode, 200);
      const rows = (await admin.query(
        `SELECT action, object_type, object_id, detail, organization_id FROM audit_events WHERE object_id = $1`, [messageId])).rows;
      assert.equal(rows.length, 1);
      assert.equal(rows[0].action, 'internal_chat_message_sent');
      assert.equal(rows[0].object_type, 'internal_chat_message');
      assert.equal(rows[0].detail && Object.keys(rows[0].detail).length, 0);
      assert.equal(rows[0].organization_id, orgA);
      const all = (await admin.query(`SELECT detail::text AS d FROM audit_events WHERE action LIKE 'internal_chat%'`)).rows;
      assert.ok(all.every((r) => !r.d.includes(SENTINEL)));
    });

    it('falha na auditoria faz rollback total: sem mensagem, sem thread nova e sem resposta de sucesso', async () => {
      const pair = await admin.query(`SELECT id FROM users WHERE organization_id = $1 AND full_name = 'Usuário Sintético master-a'`, [orgA]);
      assert.ok(pair.rows[0]);
      await admin.query('CREATE TABLE IF NOT EXISTS public.chat_test_audit_fail (flag boolean)');
      await admin.query(`CREATE OR REPLACE FUNCTION public.chat_test_fail_audit() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
          IF NEW.action = 'internal_chat_message_sent' AND EXISTS (SELECT 1 FROM public.chat_test_audit_fail) THEN
            RAISE EXCEPTION 'falha simulada de auditoria';
          END IF;
          RETURN NEW;
        END $$`);
      await admin.query('CREATE TRIGGER chat_test_fail_audit BEFORE INSERT ON public.audit_events FOR EACH ROW EXECUTE FUNCTION public.chat_test_fail_audit()');
      await admin.query('INSERT INTO public.chat_test_audit_fail (flag) VALUES (true)');
      try {
        const clientMessageId = randomUUID();
        const res = await send(chat2, chatB.userId, 'nao deve persistir', clientMessageId);
        assert.equal(res.statusCode, 404, 'chatB pertence a outra org: elegibilidade falha antes da auditoria');
        // Par válido na mesma organização: a falha de auditoria precisa desfazer a mensagem e a thread.
        const before = await threadCount(orgA, chat2.userId, chat3Id);
        const res2 = await send(chat2, chat3Id, 'nao deve persistir', clientMessageId);
        assert.equal(res2.statusCode, 500);
        assert.equal(await count('SELECT count(*)::int AS n FROM internal_chat_messages WHERE client_message_id = $1', [clientMessageId]), 0);
        assert.equal(await threadCount(orgA, chat2.userId, chat3Id), before);
      } finally {
        await admin.query('DROP TRIGGER IF EXISTS chat_test_fail_audit ON public.audit_events');
        await admin.query('DROP FUNCTION IF EXISTS public.chat_test_fail_audit()');
        await admin.query('DROP TABLE IF EXISTS public.chat_test_audit_fail');
      }
    });

    it('logs da aplicação não contêm o corpo da mensagem', async () => {
      assert.equal(logs.includes(SENTINEL), false);
    });
  });

  describe('revogação e inativação (estado final)', () => {
    it('remover conv.chat do perfil → próxima chamada 403 e o usuário sai da lista do par', async () => {
      assert.equal((await api(chatRev, 'GET', '/api/chat/participants')).statusCode, 200);
      await admin.query(`DELETE FROM access_profile_permissions WHERE permission = 'conv.chat' AND profile_id = (SELECT profile_id FROM users WHERE id = $1)`, [chatRevId]);
      assert.equal((await api(chatRev, 'GET', '/api/chat/participants')).statusCode, 403);
      const ids = (await api(chat1, 'GET', '/api/chat/participants')).json().items.map((i: { id: string }) => i.id);
      assert.ok(!ids.includes(chatRevId));
      assert.equal((await send(chat1, chatRevId, 'x')).statusCode, 404);
    });

    it('inativar usuário → próxima chamada dele dá 401 e o par deixa de ser elegível (404)', async () => {
      await admin.query(`UPDATE users SET status = 'inativo' WHERE id = $1`, [chat3Id]);
      assert.equal((await api(chat3, 'GET', '/api/chat/participants')).statusCode, 401);
      assert.equal((await api(chat1, 'GET', `/api/chat/threads/${chat3Id}/messages`)).statusCode, 404);
      assert.equal((await send(chat1, chat3Id, 'x')).statusCode, 404);
    });

    it('perfil inativo → permissões zeradas (403) para o próprio usuário', async () => {
      await admin.query('UPDATE access_profiles SET active = true WHERE id = (SELECT profile_id FROM users WHERE id = $1)', [inactiveProfileId]);
      const ok = await api(inactiveProfileA, 'GET', '/api/chat/participants');
      assert.equal(ok.statusCode, 200, 'perfil reativado volta a funcionar');
      await admin.query('UPDATE access_profiles SET active = false WHERE id = (SELECT profile_id FROM users WHERE id = $1)', [inactiveProfileId]);
      assert.equal((await api(inactiveProfileA, 'GET', '/api/chat/participants')).statusCode, 403);
    });
  });
});
