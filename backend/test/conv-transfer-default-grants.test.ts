/**
 * 0055 · conv.transfer nos perfis padrão - SAFE: somente Master + função atualizada (decisão local delegada, 2026-12-08; QA em 2026-12-10).
 * Requer DATABASE_URL (papel dono: fixtures e verificações) e DATABASE_APP_URL (papel doctorsale_app: RLS e grants ativos).
 * Sem as duas variáveis o bloco é pulado e o relatório registra o skip. Dados sintéticos apenas ("Sintético").
 *
 * Cobertura:
 *  - catálogo fresh (após 0056 com função atualizada): Master, Agente e Supervisão recebem conv.transfer; Agente (consulta) não;
 *    os demais grants e as visões de conversa permanecem iguais;
 *  - upgrade (org anterior a 0055): Master recebe, Agente/Supervisão ficam NULL (fail-closed) até revisão manual;
 *  - invariante: perfil customizado com nome canônico NÃO recebe grant por herança (safe against collision);
 *  - autorização por HTTP: Master, Agente e Supervisão padrão passam do 403; Agente (consulta) e customizado sem grant
 *    recebem 403; customizado com grant explícito (opt-in) passa;
 *  - transferência real (POST /transfer) pelo Agente, Supervisão e Master padrão, com evento e visibilidade;
 *  - nenhuma ampliação de canal, fila ou visão de conversa.
 * Aplicação real de 0055/0056 em estado pré-0056 (colisão, upgrade, grant explícito): backend/test/conv-transfer-integration-real-migrations.test.ts
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { Writable } from 'node:stream';
import { randomUUID, randomBytes } from 'node:crypto';
import pg from 'pg';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.js';
import type { AppConfig } from '../src/config.js';
import { latestMigrationVersion } from '../src/migrations.js';
import { hashPassword } from '../src/security.js';

const PASSWORD = `senha-${randomBytes(12).toString('hex')}`;

// Parse DATABASE_APP_URL to derive db config
function parseDbUrl(url: string): { host: string; port: number; database: string; user: string; password: string } {
  const match = url.match(/postgres(?:ql)?:\/\/([^:]+):([^@]+)@([^:]+):(\d+)\/(.+)/);
  if (!match) throw new Error('Invalid DATABASE_APP_URL format');
  return {
    user: match[1],
    password: match[2],
    host: match[3],
    port: parseInt(match[4], 10),
    database: match[5],
  };
}

const dbConfig = process.env.DATABASE_APP_URL ? parseDbUrl(process.env.DATABASE_APP_URL) : {
  host: 'db', port: 5432, database: 'doctorsale', user: 'postgres', password: 'qa-only'
};

const cfg: AppConfig = {
  env: 'development', port: 3000, publicOrigin: 'http://127.0.0.1:18155',
  cookieSecure: false, sessionTtlHours: 8, simulatedChannel: false,
  loginThrottleKey: Buffer.alloc(32, 55),
  db: dbConfig,
};
const TAG = randomUUID().slice(0, 8);
const UUID_INEXISTENTE = '00000000-0000-4000-8000-000000000055';

// Permissões exatas dos perfis padrão, conforme o corpo de access_create_default_profiles após 0055
// (Agente, Agente (consulta) e Supervisão). Master contém a lista da função de 0040 mais conv.transfer.
const AGENTE = ['contact.read', 'contact.write', 'conv.accept', 'conv.close', 'conv.message',
  'conv.simulate', 'conv.transfer', 'conv.view', 'requisition.read', 'requisition.write'];
const CONSULTA = ['contact.read', 'conv.view', 'requisition.read'];
const SUPERVISAO = ['contact.read', 'conv.transfer', 'conv.view', 'queues.view_all', 'requisition.read'];
const MASTER_MINIMO = ['access.manage', 'access.view', 'conv.accept', 'conv.chat', 'conv.close', 'conv.message',
  'conv.simulate', 'conv.transfer', 'conv.view', 'contact.read', 'contact.sensitive.read', 'contact.write',
  'requisition.read', 'requisition.write', 'queues.view_all', 'org.view', 'org.manage', 'products.view',
  'products.create', 'products.edit', 'products.inactivate', 'products.stock.view', 'products.stock.adjust',
  'products.categories.manage', 'products.files.manage', 'products.cost.view', 'products.payment.manage',
  'products.discount.manage', 'products.discount.approve', 'products.import', 'products.export', 'lst.view', 'lst.manage',
  'lst.publish', 'dsp.view', 'dsp.manage', 'dsp.launch', 'dsp.pause', 'dsp.end', 'dsp.report', 'dsp.approve_volume',
  'dsp.recipients.view', 'flow.view', 'flow.view_group', 'flow.view_global', 'flow.create', 'flow.edit', 'flow.assign',
  'flow.move', 'flow.close', 'flow.config.manage', 'flow.task.manage', 'flow.task.assign', 'flow.value.view'];
// Permissões que nenhum perfil padrão recebe por esta migração (canal/fila/visão ampliados não podem aparecer).
const AMPLIACOES_PROIBIDAS = ['channels.view_all', 'channels.manage', 'queues.manage'];

interface Actor { cookie: string; userId: string; label: string }

describe('0055 · conv.transfer nos perfis padrão (API + PostgreSQL)', {
  skip: !(process.env.DATABASE_URL && process.env.DATABASE_APP_URL) && 'defina DATABASE_URL e DATABASE_APP_URL',
}, () => {
  let app: FastifyInstance;
  let pool: pg.Pool;
  let admin: pg.Pool;
  let orgId = '';
  let orgSlug = '';
  let canal = '';
  let fila = '';
  let filaInativa = '';
  let master: Actor;
  let agente: Actor;
  let agente2: Actor;
  let supervisao: Actor;
  let consulta: Actor;
  let semGrant: Actor;   // perfil customizado sem conv.transfer
  let optIn: Actor;      // perfil customizado com conv.transfer concedido explicitamente
  let contatoSeq = 0;

  async function login(email: string): Promise<string> {
    const res = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { orgSlug, email, password: PASSWORD } });
    assert.equal(res.statusCode, 200, `login falhou: ${res.statusCode}`);
    return res.cookies.find((c) => c.name === 'ds_session')?.value ?? '';
  }

  async function profileId(name: string): Promise<string> {
    return (await admin.query('SELECT id FROM access_profiles WHERE organization_id = $1 AND name = $2', [orgId, name])).rows[0].id;
  }

  async function perms(name: string): Promise<string[]> {
    const r = await admin.query(
      `SELECT pp.permission FROM access_profile_permissions pp JOIN access_profiles ap ON ap.id = pp.profile_id
       WHERE ap.organization_id = $1 AND ap.name = $2 ORDER BY pp.permission`, [orgId, name]);
    return r.rows.map((x) => x.permission).sort();
  }

  async function customProfile(name: string, view: string, list: string[]): Promise<string> {
    const r = await admin.query('INSERT INTO access_profiles(organization_id, name, conversation_view) VALUES($1, $2, $3) RETURNING id', [orgId, name, view]);
    for (const p of list) {
      await admin.query('INSERT INTO access_profile_permissions(organization_id, profile_id, permission) VALUES($1, $2, $3)', [orgId, r.rows[0].id, p]);
    }
    return r.rows[0].id;
  }

  async function makeUser(profile: string, label: string): Promise<string> {
    const hash = await hashPassword(PASSWORD);
    const email = `${label}-${TAG}@test.local`;
    const r = await admin.query(
      `INSERT INTO users(organization_id, email_norm, full_name, password_hash, role, profile_id, status, created_at)
       VALUES($1, $2, $3, $4, 'agente', $5, 'ativo', now()) RETURNING id`,
      [orgId, email, `Usuário Sintético ${label}`, hash, profile]);
    return r.rows[0].id;
  }

  async function actor(userId: string, label: string): Promise<Actor> {
    return { cookie: await login(`${label}-${TAG}@test.local`), userId, label };
  }

  async function grant(userId: string) {
    await admin.query('INSERT INTO user_channels(organization_id, user_id, channel_id) VALUES($1,$2,$3)', [orgId, userId, canal]);
    await admin.query('INSERT INTO user_queues(organization_id, user_id, queue_id) VALUES($1,$2,$3)', [orgId, userId, fila]);
  }

  async function conversation(status: 'em_atendimento' | 'fila', assigned: string | null): Promise<string> {
    contatoSeq += 1;
    const phone = `5511977${String(100000 + contatoSeq + Math.floor(Math.random() * 800000)).padStart(6, '0')}`;
    const c = await admin.query(
      `INSERT INTO contacts(organization_id, full_name, phone_digits, email_norm, status, relationship, category)
       VALUES($1, $2, $3, NULL, 'Ativo', 'Cliente', 'Cliente') RETURNING id`,
      [orgId, `Contato Sintético CDG55 ${contatoSeq}`, phone]);
    const r = await admin.query(
      `INSERT INTO conversations(organization_id, contact_id, channel_id, queue_id, status, assigned_user_id, accepted_at)
       VALUES($1, $2, $3, $4, $5, $6, CASE WHEN $5 = 'fila' THEN NULL ELSE now() END) RETURNING id`,
      [orgId, c.rows[0].id, canal, fila, status, status === 'fila' ? null : assigned]);
    return r.rows[0].id;
  }

  async function api(a: Actor | null, method: 'GET' | 'POST', url: string, payload?: unknown) {
    return app.inject({
      method,
      url,
      cookies: a ? { ds_session: a.cookie } : undefined,
      payload: payload as any,
    });
  }

  before(async () => {
    pool = new pg.Pool({ connectionString: process.env.DATABASE_APP_URL });
    admin = new pg.Pool({ connectionString: process.env.DATABASE_URL });
    const logStream = new Writable({ write(_c, _e, cb) { cb(); } });
    app = await buildApp(cfg, pool, latestMigrationVersion(), await hashPassword('dummy-login-password'), logStream);

    orgSlug = `cdg55-${TAG}`;
    orgId = (await admin.query(`INSERT INTO organizations(slug, name, org_type) VALUES($1, $2, 'negocios') RETURNING id`,
      [orgSlug, `Org CDG55 ${TAG}`])).rows[0].id;
    await admin.query('SELECT public.access_create_default_profiles($1)', [orgId]);

    canal = (await admin.query(`INSERT INTO channels(organization_id, name, kind) VALUES($1, 'Canal Sintético CDG55', 'simulado') RETURNING id`, [orgId])).rows[0].id;
    fila = (await admin.query(`INSERT INTO queues(organization_id, channel_id, name, kind) VALUES($1, $2, 'Entrada Sintética CDG55', 'entrada') RETURNING id`, [orgId, canal])).rows[0].id;
    filaInativa = (await admin.query(`INSERT INTO queues(organization_id, channel_id, name, kind, active) VALUES($1, $2, 'Fila inativa Sintética CDG55', 'restrita', false) RETURNING id`, [orgId, canal])).rows[0].id;

    const pSemGrant = await customProfile('Operação CDG55 sem grant', 'scope', ['conv.view', 'conv.accept', 'contact.read']);
    const pOptIn = await customProfile('Transferência CDG55 opt-in', 'scope', ['conv.view', 'conv.transfer', 'contact.read']);

    const uMaster = await makeUser(await profileId('Master'), 'master');
    const uAgente = await makeUser(await profileId('Agente'), 'agente');
    const uAgente2 = await makeUser(await profileId('Agente'), 'agente2');
    const uSup = await makeUser(await profileId('Supervisor'), 'supervisao');
    const uConsulta = await makeUser(await profileId('Agente (consulta)'), 'consulta');
    const uSemGrant = await makeUser(pSemGrant, 'semgrant');
    const uOptIn = await makeUser(pOptIn, 'optin');
    for (const u of [uAgente, uAgente2, uSup, uConsulta, uSemGrant, uOptIn]) await grant(u);
    await grant(uMaster);

    master = await actor(uMaster, 'master');
    agente = await actor(uAgente, 'agente');
    agente2 = await actor(uAgente2, 'agente2');
    supervisao = await actor(uSup, 'supervisao');
    consulta = await actor(uConsulta, 'consulta');
    semGrant = await actor(uSemGrant, 'semgrant');
    optIn = await actor(uOptIn, 'optin');
  });

  after(async () => {
    await app?.close();
    await pool?.end();
    await admin?.end();
  });

  it('0055 · registrada no histórico de migrações do banco', async () => {
    const r = await admin.query(`SELECT count(*)::int AS n FROM public.schema_migrations WHERE version = '0055_conv_transfer_default_grants'`);
    assert.equal(r.rows[0].n, 1);
  });

  it('catálogo: novas organizações recebem conv.transfer em Master, Agente e Supervisão; Agente (consulta) não', async () => {
    assert.deepEqual(await perms('Agente'), AGENTE);
    assert.deepEqual(await perms('Agente (consulta)'), CONSULTA);
    assert.deepEqual(await perms('Supervisor'), SUPERVISAO);
    const m = new Set(await perms('Master'));
    for (const p of MASTER_MINIMO) assert.ok(m.has(p), `Master sem ${p}`);
    assert.ok(m.has('conv.transfer'), 'Master sem conv.transfer');
  });

  it('visões e escopos preservados: nenhuma alteração de conversation_view, canal ou fila nos perfis padrão', async () => {
    const views = await admin.query(`SELECT name, conversation_view FROM access_profiles WHERE organization_id = $1 ORDER BY name`, [orgId]);
    const map = Object.fromEntries(views.rows.map((r) => [r.name, r.conversation_view]));
    assert.equal(map['Master'], 'all');
    assert.equal(map['Agente'], 'scope');
    assert.equal(map['Agente (consulta)'], 'scope');
    assert.equal(map['Supervisor'], 'all');
    for (const name of ['Agente', 'Agente (consulta)', 'Supervisor']) {
      const p = await perms(name);
      for (const bad of AMPLIACOES_PROIBIDAS) assert.ok(!p.includes(bad), `${name} recebeu ${bad}`);
    }
  });

  it('invariante: canônicos das organizações deste teste com conv.transfer; legados ambíguos fail-closed; Agente (consulta) nunca', async () => {
    // Escopo: somente organizações criadas por este arquivo. Um grant pode ser revogado por admin (PUT de perfil
    // substitui a lista de permissões), então a regra "todo canônico tem grant" não vale para o banco inteiro.
    // Verifica que perfis com canonical_profile_kind marcado recebem conv.transfer (Master + novos em 0056)
    const canonicos = await admin.query(`
      SELECT ap.organization_id, ap.name, ap.canonical_profile_kind,
             EXISTS (SELECT 1 FROM access_profile_permissions pp WHERE pp.profile_id = ap.id AND pp.permission = 'conv.transfer') AS tem
      FROM access_profiles ap
      WHERE ap.canonical_profile_kind IN ('master', 'agent', 'supervision') AND ap.organization_id = $1`, [orgId]);
    const faltando = canonicos.rows.filter((r) => !r.tem).map((r) => `${r.organization_id}:${r.name}:${r.canonical_profile_kind}`);
    assert.deepEqual(faltando, [], 'perfil canônico marcado sem conv.transfer');

    // Identificadores estáveis das organizações criadas após 0056: Master, Agente, Supervisão marcados; consulta não.
    const kinds = await admin.query(`SELECT name, canonical_profile_kind FROM access_profiles
      WHERE organization_id = $1 AND name IN ('Master', 'Agente', 'Agente (consulta)', 'Supervisor') ORDER BY name`, [orgId]);
    assert.deepEqual(kinds.rows, [
      { name: 'Agente', canonical_profile_kind: 'agent' },
      { name: 'Agente (consulta)', canonical_profile_kind: null },
      { name: 'Master', canonical_profile_kind: 'master' },
      { name: 'Supervisor', canonical_profile_kind: 'supervision' },
    ]);

    // Fail-closed para Agente e Supervisão ambíguos (aditivo de 2026-12-10, que prevalece sobre a tabela de 2026-12-08).
    // Organização legada simulada (criada sem a função de 0056): perfis Agente e Supervisão ficam com
    // canonical_profile_kind NULL e sem conv.transfer, mesmo após reexecutar o grant de 0056 §4 (idempotente).
    // Não há concessão por nome nem por heurística temporal, e nenhuma organização existente é alterada.
    const legadoOrg = (await admin.query(`INSERT INTO organizations(slug, name, org_type) VALUES($1, $2, 'negocios') RETURNING id`,
      [`cdg55-legado-${TAG}`, `Org legado CDG55 ${TAG}`])).rows[0].id;
    const legadoPerfis = (await admin.query(`INSERT INTO access_profiles(organization_id, name, conversation_view)
      VALUES ($1, 'Agente', 'scope'), ($1, 'Supervisão', 'all') RETURNING id, name`, [legadoOrg])).rows;
    for (const p of legadoPerfis) {
      await admin.query('INSERT INTO access_profile_permissions(organization_id, profile_id, permission) VALUES($1, $2, $3)',
        [legadoOrg, p.id, 'conv.view']);
    }
    await admin.query(`INSERT INTO public.access_profile_permissions (organization_id, profile_id, permission)
      SELECT ap.organization_id, ap.id, 'conv.transfer' FROM public.access_profiles ap
      WHERE ap.canonical_profile_kind IS NOT NULL AND ap.organization_id = $1
      ON CONFLICT (profile_id, permission) DO NOTHING`, [legadoOrg]);
    const legadoEstado = await admin.query(`SELECT name, canonical_profile_kind FROM access_profiles WHERE organization_id = $1 ORDER BY name`, [legadoOrg]);
    assert.deepEqual(legadoEstado.rows, [
      { name: 'Agente', canonical_profile_kind: null },
      { name: 'Supervisão', canonical_profile_kind: null },
    ], 'perfis legados por nome ficam sem identificador canônico');
    const legadoComGrant = await admin.query(`SELECT count(*)::int AS n FROM access_profile_permissions
      WHERE organization_id = $1 AND permission = 'conv.transfer'`, [legadoOrg]);
    assert.equal(legadoComGrant.rows[0].n, 0, 'Agente e Supervisão legados (ambíguos) não recebem conv.transfer');

    const consultaComGrant = await admin.query(`
      SELECT count(*)::int AS n FROM access_profiles ap
      JOIN access_profile_permissions pp ON pp.profile_id = ap.id AND pp.permission = 'conv.transfer'
      WHERE ap.name = 'Agente (consulta)' AND ap.organization_id = $1`, [orgId]);
    assert.equal(consultaComGrant.rows[0].n, 0, 'Agente (consulta) recebeu conv.transfer');
  });

  it('autorização: Master, Agente e Supervisão passam do 403 em /transfer-targets (404 para conversa inexistente)', async () => {
    for (const [label, a] of [['Master', master], ['Agente', agente], ['Supervisor', supervisao]] as const) {
      const res = await api(a, 'GET', `/api/conversations/${UUID_INEXISTENTE}/transfer-targets`);
      assert.equal(res.statusCode, 404, `${label}: esperado 404 (autorizado), veio ${res.statusCode}`);
    }
  });

  it('autorização: Agente (consulta) e perfil customizado sem grant recebem 403 em /transfer-targets e /transfer', async () => {
    for (const [label, a] of [['Agente (consulta)', consulta], ['customizado sem grant', semGrant]] as const) {
      const get = await api(a, 'GET', `/api/conversations/${UUID_INEXISTENTE}/transfer-targets`);
      assert.equal(get.statusCode, 403, `${label}: GET transfer-targets deveria ser 403`);
      const post = await api(a, 'POST', `/api/conversations/${UUID_INEXISTENTE}/transfer`, { to: 'queue', queueId: fila });
      assert.equal(post.statusCode, 403, `${label}: POST transfer deveria ser 403`);
    }
  });

  it('autorização: perfil customizado com grant explícito (opt-in) passa do 403 (404 para conversa inexistente)', async () => {
    const res = await api(optIn, 'GET', `/api/conversations/${UUID_INEXISTENTE}/transfer-targets`);
    assert.notEqual(res.statusCode, 403, 'opt-in explícito deveria estar autorizado');
    assert.equal(res.statusCode, 404);
  });

  it('perfil customizado sem grant não recebe permissão por herança de nome, visão ou perfil padrão', async () => {
    assert.deepEqual(await perms('Operação CDG55 sem grant'), ['contact.read', 'conv.accept', 'conv.view']);
  });

  it('transferência real pelo Agente padrão: conversa em atendimento vai para a fila do mesmo canal, com evento', async () => {
    const id = await conversation('em_atendimento', agente.userId);
    const res = await api(agente, 'POST', `/api/conversations/${id}/transfer`, { to: 'queue', queueId: fila });
    assert.equal(res.statusCode, 200, res.body);
    const row = (await admin.query('SELECT status, assigned_user_id FROM conversations WHERE id = $1', [id])).rows[0];
    assert.equal(row.status, 'fila');
    assert.equal(row.assigned_user_id, null);
    const ev = await admin.query(`SELECT count(*)::int AS n FROM conversation_events WHERE conversation_id = $1 AND kind = 'transferida'`, [id]);
    assert.equal(ev.rows[0].n, 1);
  });

  it('filas inativas não aparecem como destino e são recusadas sem alterar a conversa', async () => {
    const id = await conversation('em_atendimento', agente.userId);
    const targets = await api(agente, 'GET', `/api/conversations/${id}/transfer-targets`);
    assert.equal(targets.statusCode, 200, targets.body);
    assert.ok(!(targets.json().queues as Array<{ id: string }>).some((q) => q.id === filaInativa));

    const res = await api(agente, 'POST', `/api/conversations/${id}/transfer`, { to: 'queue', queueId: filaInativa });
    assert.equal(res.statusCode, 400, res.body);
    const row = (await admin.query('SELECT status, assigned_user_id, queue_id FROM conversations WHERE id = $1', [id])).rows[0];
    assert.equal(row.status, 'em_atendimento');
    assert.equal(row.assigned_user_id, agente.userId);
    assert.equal(row.queue_id, fila);
  });

  it('transferência real pela Supervisão padrão para agente elegível do mesmo canal e fila', async () => {
    const id = await conversation('em_atendimento', supervisao.userId);
    const res = await api(supervisao, 'POST', `/api/conversations/${id}/transfer`, { to: 'user', userId: agente2.userId });
    assert.equal(res.statusCode, 200, res.body);
    const row = (await admin.query('SELECT assigned_user_id FROM conversations WHERE id = $1', [id])).rows[0];
    assert.equal(row.assigned_user_id, agente2.userId);
  });

  it('CONV-11: observação fica no histórico e notifica somente o agente destinatário', async () => {
    const id = await conversation('em_atendimento', agente.userId);
    const observation = 'Sintético: retornar após revisar o caso';
    const transfer = await api(agente, 'POST', `/api/conversations/${id}/transfer`, {
      to: 'user', userId: agente2.userId, observation,
    });
    assert.equal(transfer.statusCode, 200, transfer.body);

    const event = (await admin.query(
      `SELECT observation FROM conversation_events WHERE conversation_id=$1 AND kind='transferida'`, [id],
    )).rows[0];
    assert.equal(event.observation, observation);
    const timeline = await api(agente2, 'GET', `/api/conversations/${id}/timeline`);
    assert.equal(timeline.statusCode, 200, timeline.body);
    assert.ok((timeline.json().items as Array<{ observation:string|null }>).some((x) => x.observation === observation));

    const inbox = await api(agente2, 'GET', '/api/conversation-transfer-notifications');
    assert.equal(inbox.statusCode, 200, inbox.body);
    const notification = (inbox.json().items as Array<{ id:string;conversationId:string;contactName:string;observation:string|null;readAt:Date|null }>)
      .find((x) => x.conversationId === id);
    assert.ok(notification, 'destinatário não recebeu notificação');
    assert.equal(notification.observation, observation);
    assert.ok(notification.contactName);
    assert.equal(notification.readAt, null);

    const senderInbox = await api(agente, 'GET', '/api/conversation-transfer-notifications');
    assert.equal(senderInbox.statusCode, 200, senderInbox.body);
    assert.ok(!(senderInbox.json().items as Array<{ conversationId:string }>).some((x) => x.conversationId === id));

    const readBySender = await api(agente, 'POST', `/api/conversation-transfer-notifications/${notification.id}/read`, {});
    assert.equal(readBySender.statusCode, 404);
    const read = await api(agente2, 'POST', `/api/conversation-transfer-notifications/${notification.id}/read`, {});
    assert.equal(read.statusCode, 200, read.body);
    const after = await api(agente2, 'GET', '/api/conversation-transfer-notifications');
    assert.equal(after.statusCode, 200, after.body);
    const saved = (after.json().items as Array<{ id:string;readAt:string|null }>).find((x) => x.id === notification.id);
    assert.ok(saved?.readAt);
  });

  it('CONV-11: recusa observação acima do limite sem efetuar a transferência', async () => {
    const id = await conversation('em_atendimento', agente.userId);
    const res = await api(agente, 'POST', `/api/conversations/${id}/transfer`, {
      to: 'user', userId: agente2.userId, observation: 'x'.repeat(501),
    });
    assert.equal(res.statusCode, 400);
    const row = (await admin.query('SELECT assigned_user_id FROM conversations WHERE id=$1', [id])).rows[0];
    assert.equal(row.assigned_user_id, agente.userId);
    const events = await admin.query("SELECT count(*)::int AS n FROM conversation_events WHERE conversation_id=$1 AND kind='transferida'", [id]);
    assert.equal(events.rows[0].n, 0);
  });

  it('transferência real pelo Master padrão: a conversa passa à fila e o remetente perde a visão', async () => {
    const id = await conversation('em_atendimento', master.userId);
    const res = await api(master, 'POST', `/api/conversations/${id}/transfer`, { to: 'queue', queueId: fila });
    assert.equal(res.statusCode, 200, res.body);
    const after = await api(master, 'GET', `/api/conversations/${id}`);
    assert.equal(after.statusCode, 404, 'remetente não vê mais a conversa transferida');
  });

  it('Agente (consulta) não transfere conversa mesmo atribuída a outro agente (403 antes de qualquer lookup)', async () => {
    const id = await conversation('em_atendimento', agente.userId);
    const res = await api(consulta, 'POST', `/api/conversations/${id}/transfer`, { to: 'queue', queueId: fila });
    assert.equal(res.statusCode, 403);
    const row = (await admin.query('SELECT status, assigned_user_id FROM conversations WHERE id = $1', [id])).rows[0];
    assert.equal(row.assigned_user_id, agente.userId, 'conversa não foi alterada');
  });
});
