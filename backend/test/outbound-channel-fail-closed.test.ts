/**
 * Envio de mensagem sem provedor (POST /api/conversations/:id/messages): fail-closed.
 * Sem canal simulado habilitado em desenvolvimento, a rota recusa antes de qualquer escrita (mensagem, evento,
 * auditoria ou alteração da conversa). Com canal simulado em development, o fluxo local continua e retorna estado
 * explicitamente limitado ao ambiente simulado, sem alegar entrega externa.
 * Requer DATABASE_URL (papel dono, fixtures e verificações) e DATABASE_APP_URL (papel doctorsale_app).
 * Dados sintéticos apenas.
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { Writable } from 'node:stream';
import { randomUUID, randomBytes } from 'node:crypto';
import pg from 'pg';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.js';
import { loadAppConfig, type AppConfig } from '../src/config.js';
import { latestMigrationVersion } from '../src/migrations.js';
import { hashPassword } from '../src/security.js';

const PASSWORD = `senha-${randomBytes(12).toString('hex')}`;
const BASE: AppConfig = {
  env: 'development', port: 3000, publicOrigin: 'http://127.0.0.1:18113',
  cookieSecure: false, sessionTtlHours: 8, simulatedChannel: true,
  loginThrottleKey: Buffer.alloc(32, 13),
  db: { host: 'db', port: 5432, database: 'doctorsale', user: 'postgres', password: 'qa-only' },
};
const CFG_SIM_DEV: AppConfig = BASE;
const CFG_NO_SIM: AppConfig = { ...BASE, simulatedChannel: false };
const CFG_SIM_PROD: AppConfig = { ...BASE, env: 'production' };
const TAG = randomUUID().slice(0, 8);

/** Todo corpo sintético enviado por estes testes é registrado aqui; a asserção final verifica que nenhum aparece nos logs. */
const CORPOS_SINTETICOS: string[] = [];
function corpo(texto: string): string {
  CORPOS_SINTETICOS.push(texto);
  return texto;
}

interface Actor { cookie: string; userId: string; orgId: string; label: string }

describe('configuração do canal simulado (sem banco)', () => {
  it('NODE_ENV=production com SIMULATED_CHANNEL=1 recusa a configuração antes de qualquer outra validação', () => {
    assert.throws(
      () => loadAppConfig({ NODE_ENV: 'production', SIMULATED_CHANNEL: '1', PUBLIC_ORIGIN: 'https://doctorsale.example.test' }),
      /Canal simulado não pode ser habilitado em produção/,
    );
  });
});

describe('envio sem provedor · fail-closed e simulação local (POST /messages)', {
  skip: !(process.env.DATABASE_URL && process.env.DATABASE_APP_URL) && 'defina DATABASE_URL e DATABASE_APP_URL',
}, () => {
  let pool: pg.Pool;
  let admin: pg.Pool;
  let appSim: FastifyInstance;      // development + simulatedChannel: caminho permitido
  let appNoSim: FastifyInstance;    // development sem simulatedChannel: deve recusar
  let appProdSim: FastifyInstance;  // production com simulatedChannel: deve recusar
  let orgA = '';
  let orgB = '';
  let agente: Actor;        // scope, conv.message, atribuído à conversa
  let outroAgente: Actor;   // mesmo perfil, não atribuído à conversa
  let semEnvio: Actor;      // sem conv.message
  let agenteB: Actor;       // tenant B
  let canalA = '';
  let filaA = '';
  let seq = 0;

  const logs: string[] = [];
  const logStream = new Writable({ write(chunk, _enc, cb) { logs.push(chunk.toString()); cb(); } });

  async function login(slug: string, email: string): Promise<string> {
    const res = await appSim.inject({ method: 'POST', url: '/api/auth/login', payload: { orgSlug: slug, email, password: PASSWORD } });
    assert.equal(res.statusCode, 200, `login falhou: ${res.statusCode}`);
    return res.cookies.find((c) => c.name === 'ds_session')?.value ?? '';
  }

  async function makeOrg(slug: string): Promise<string> {
    const r = await admin.query('INSERT INTO organizations(slug, name, org_type) VALUES($1, $2, $3) RETURNING id', [slug, `Org ${slug}`, 'negocios']);
    await admin.query('SELECT public.access_create_default_profiles($1)', [r.rows[0].id]);
    return r.rows[0].id;
  }

  async function customProfile(orgId: string, name: string, view: string, perms: string[]): Promise<string> {
    const r = await admin.query('INSERT INTO access_profiles(organization_id, name, conversation_view) VALUES($1, $2, $3) RETURNING id', [orgId, name, view]);
    for (const perm of perms) {
      await admin.query('INSERT INTO access_profile_permissions(organization_id, profile_id, permission) VALUES($1, $2, $3)', [orgId, r.rows[0].id, perm]);
    }
    return r.rows[0].id;
  }

  function emailFor(label: string, orgId: string): string {
    return `${label.toLowerCase()}-${TAG}-${orgId.slice(0, 8)}@test.local`;
  }

  async function makeUser(orgId: string, profile: string, label: string): Promise<string> {
    const hash = await hashPassword(PASSWORD);
    const r = await admin.query(
      `INSERT INTO users(organization_id, email_norm, full_name, password_hash, role, profile_id, status, created_at)
       VALUES($1, $2, $3, $4, 'agente', $5, 'ativo', now()) RETURNING id`,
      [orgId, emailFor(label, orgId), `Usuário Sintético ${label}`, hash, profile]);
    return r.rows[0].id;
  }

  async function actorFor(slug: string, orgId: string, userId: string, label: string): Promise<Actor> {
    return { cookie: await login(slug, emailFor(label, orgId)), userId, orgId, label };
  }

  /** Conversa sintética em atendimento, atribuída a `assigned`. Sempre com uma entrada prévia para citação. */
  async function conversation(status: 'fila' | 'em_atendimento', assigned: string | null): Promise<{ id: string; inboundId: string }> {
    seq += 1;
    const phone = `5511977${String(100000 + seq + Math.floor(Math.random() * 800000)).padStart(6, '0')}`;
    const c = await admin.query(
      `INSERT INTO contacts(organization_id, full_name, phone_digits, email_norm, status, relationship, category)
       VALUES($1, $2, $3, NULL, 'Ativo', 'Cliente', 'Cliente') RETURNING id`,
      [orgA, `Contato Sintético ${seq}`, phone]);
    const r = await admin.query(
      `INSERT INTO conversations(organization_id, contact_id, channel_id, queue_id, status, assigned_user_id, accepted_at)
       VALUES($1, $2, $3, $4, $5, $6, CASE WHEN $5 = 'fila' THEN NULL ELSE now() END) RETURNING id`,
      [orgA, c.rows[0].id, canalA, filaA, status, status === 'fila' ? null : assigned]);
    const id = r.rows[0].id as string;
    const m = await admin.query(
      `INSERT INTO messages(organization_id, conversation_id, direction, body, created_at)
       VALUES($1, $2, 'entrada', 'Mensagem sintética de entrada', now() - interval '1 hour') RETURNING id`, [orgA, id]);
    return { id, inboundId: m.rows[0].id as string };
  }

  async function api(app: FastifyInstance, actor: Actor | null, method: 'GET' | 'POST', url: string, payload?: unknown) {
    return app.inject({
      method,
      url,
      cookies: actor ? { ds_session: actor.cookie } : undefined,
      payload: (payload ?? {}) as any,
    });
  }

  /** Estado observável da conversa e contagens de efeitos. Igualdade antes/depois prova ausência de escrita. */
  async function snapshot(id: string) {
    const conv = (await admin.query(
      'SELECT status, version, assigned_user_id, accepted_at, updated_at FROM conversations WHERE id = $1', [id])).rows[0];
    const n = async (sql: string, params: unknown[]) => Number((await admin.query(sql, params)).rows[0].n);
    return {
      conv,
      messages: await n('SELECT count(*) AS n FROM messages WHERE conversation_id = $1', [id]),
      outbound: await n(`SELECT count(*) AS n FROM messages WHERE conversation_id = $1 AND direction = 'saida'`, [id]),
      events: await n('SELECT count(*) AS n FROM conversation_events WHERE conversation_id = $1', [id]),
      audit: await n('SELECT count(*) AS n FROM audit_events WHERE object_id = $1', [id]),
    };
  }

  before(async () => {
    pool = new pg.Pool({ connectionString: process.env.DATABASE_APP_URL });
    admin = new pg.Pool({ connectionString: process.env.DATABASE_URL });
    const hash = await hashPassword('dummy-login-password');
    appSim = await buildApp(CFG_SIM_DEV, pool, latestMigrationVersion(), hash, logStream);
    appNoSim = await buildApp(CFG_NO_SIM, pool, latestMigrationVersion(), hash, logStream);
    appProdSim = await buildApp(CFG_SIM_PROD, pool, latestMigrationVersion(), hash, logStream);

    const stamp = Date.now().toString(36) + Math.floor(Math.random() * 1000).toString(36);
    const slugA = `outbound-a-${stamp}`;
    const slugB = `outbound-b-${stamp}`;
    orgA = await makeOrg(slugA);
    orgB = await makeOrg(slugB);
    canalA = (await admin.query(`INSERT INTO channels(organization_id, name, kind) VALUES($1, 'Canal Sintético A', 'simulado') RETURNING id`, [orgA])).rows[0].id;
    filaA = (await admin.query(`INSERT INTO queues(organization_id, channel_id, name, kind) VALUES($1, $2, 'Entrada Sintética A', 'entrada') RETURNING id`, [orgA, canalA])).rows[0].id;

    const pEnvio = await customProfile(orgA, 'Agente envio', 'scope', ['conv.view', 'conv.accept', 'conv.message', 'conv.simulate', 'contact.read']);
    const pSemEnvio = await customProfile(orgA, 'Sem envio', 'scope', ['conv.view', 'conv.accept', 'contact.read']);
    const pB = await customProfile(orgB, 'Agente envio B', 'scope', ['conv.view', 'conv.accept', 'conv.message', 'contact.read']);

    const uAgente = await makeUser(orgA, pEnvio, 'AGENTE');
    const uOutro = await makeUser(orgA, pEnvio, 'OUTRO');
    const uSemEnvio = await makeUser(orgA, pSemEnvio, 'SEMENVIO');
    const uB = await makeUser(orgB, pB, 'AGENTEB');

    // Visão "scope" exige pertencimento explícito ao canal e à fila (mesmo padrão de conv12-pending.test.ts).
    for (const uid of [uAgente, uOutro, uSemEnvio]) {
      await admin.query('INSERT INTO user_channels(organization_id, user_id, channel_id) VALUES($1,$2,$3)', [orgA, uid, canalA]);
      await admin.query('INSERT INTO user_queues(organization_id, user_id, queue_id) VALUES($1,$2,$3)', [orgA, uid, filaA]);
    }

    agente = await actorFor(slugA, orgA, uAgente, 'AGENTE');
    outroAgente = await actorFor(slugA, orgA, uOutro, 'OUTRO');
    semEnvio = await actorFor(slugA, orgA, uSemEnvio, 'SEMENVIO');
    agenteB = await actorFor(slugB, orgB, uB, 'AGENTEB');
  });

  after(async () => {
    await appSim?.close();
    await appNoSim?.close();
    await appProdSim?.close();
    await pool?.end();
    await admin?.end();
  });

  it('sem canal simulado: POST /messages recusa com erro explícito e não grava nada', async () => {
    const { id } = await conversation('em_atendimento', agente.userId);
    const antes = await snapshot(id);
    const res = await api(appNoSim, agente, 'POST', `/api/conversations/${id}/messages`, { body: corpo('Resposta sintética') });
    assert.equal(res.statusCode, 503, res.body);
    assert.equal(res.json().error.code, 'channel_not_configured');
    assert.deepEqual(await snapshot(id), antes, 'recusa não cria mensagem, evento, auditoria nem altera a conversa');
  });

  it('produção com canal simulado marcado: POST /messages recusa sem efeito', async () => {
    const { id } = await conversation('em_atendimento', agente.userId);
    const antes = await snapshot(id);
    const res = await api(appProdSim, agente, 'POST', `/api/conversations/${id}/messages`, { body: corpo('Resposta sintética') });
    assert.equal(res.statusCode, 503, res.body);
    assert.equal(res.json().error.code, 'channel_not_configured');
    assert.deepEqual(await snapshot(id), antes, 'produção nunca grava saída pelo simulador');
  });

  it('sem canal simulado com reply: recusa antes de validar a citação e sem efeito', async () => {
    const { id, inboundId } = await conversation('em_atendimento', agente.userId);
    const antes = await snapshot(id);
    const res = await api(appNoSim, agente, 'POST', `/api/conversations/${id}/messages`, { body: corpo('Citação sintética'), replyToMessageId: inboundId });
    assert.equal(res.statusCode, 503, res.body);
    assert.deepEqual(await snapshot(id), antes);
  });

  it('autorização precede o canal: sem sessão 401 e sem conv.message 403, ambos sem efeito', async () => {
    const { id } = await conversation('em_atendimento', agente.userId);
    const antes = await snapshot(id);
    assert.equal((await api(appNoSim, null, 'POST', `/api/conversations/${id}/messages`, { body: corpo('Corpo sintético sem sessão') })).statusCode, 401);
    assert.equal((await api(appNoSim, semEnvio, 'POST', `/api/conversations/${id}/messages`, { body: corpo('Corpo sintético sem permissão') })).statusCode, 403);
    assert.equal((await api(appSim, semEnvio, 'POST', `/api/conversations/${id}/messages`, { body: corpo('Corpo sintético sem permissão com simulador') })).statusCode, 403);
    assert.deepEqual(await snapshot(id), antes);
  });

  it('conversa invisível ao ator com conv.message: sem canal, mesmo 503 da visível e da inexistente, sem efeito', async () => {
    const visivel = await conversation('em_atendimento', agente.userId);
    const invisivel = await conversation('em_atendimento', outroAgente.userId);
    const antesVisivel = await snapshot(visivel.id);
    const antesInvisivel = await snapshot(invisivel.id);
    const inexistente = randomUUID();

    const rVisivel = await api(appNoSim, agente, 'POST', `/api/conversations/${visivel.id}/messages`, { body: corpo('Corpo sintético sem canal, visível') });
    const rInvisivel = await api(appNoSim, agente, 'POST', `/api/conversations/${invisivel.id}/messages`, { body: corpo('Corpo sintético sem canal, invisível') });
    const rInexistente = await api(appNoSim, agente, 'POST', `/api/conversations/${inexistente}/messages`, { body: corpo('Corpo sintético sem canal, inexistente') });
    for (const r of [rVisivel, rInvisivel, rInexistente]) {
      assert.equal(r.statusCode, 503, r.body);
      assert.equal(r.json().error.code, 'channel_not_configured');
    }
    // A recusa de canal vem antes da visibilidade: a resposta não distingue conversa invisível de visível ou inexistente.
    assert.deepEqual(rInvisivel.json(), rVisivel.json(), 'mesmo corpo de erro para conversa invisível e visível');
    assert.deepEqual(rInexistente.json(), rVisivel.json(), 'mesmo corpo de erro para conversa inexistente');
    assert.deepEqual(await snapshot(visivel.id), antesVisivel, 'sem efeito na conversa visível');
    assert.deepEqual(await snapshot(invisivel.id), antesInvisivel, 'sem efeito na conversa invisível');

    // Controle: com simulador, a mesma conversa é de fato invisível ao ator (404), o que valida o cenário acima.
    const controle = await api(appSim, agente, 'POST', `/api/conversations/${invisivel.id}/messages`, { body: corpo('Corpo sintético controle invisível') });
    assert.equal(controle.statusCode, 404, controle.body);
    assert.deepEqual(await snapshot(invisivel.id), antesInvisivel, 'controle com simulador também sem efeito');
  });

  it('desenvolvimento com canal simulado: envio local aprovado com estado limitado ao simulador', async () => {
    const { id } = await conversation('em_atendimento', agente.userId);
    const antes = await snapshot(id);
    const res = await api(appSim, agente, 'POST', `/api/conversations/${id}/messages`, { body: corpo('Resposta sintética local') });
    assert.equal(res.statusCode, 201, res.body);
    const out = res.json();
    assert.equal(out.direction, 'saida');
    assert.equal(out.deliveryStatus, 'sent');
    assert.deepEqual(out.channel, { mode: 'simulado_local', externalDelivery: false },
      'a resposta declara que o envio ficou no simulador local e não houve entrega externa');
    const after = await snapshot(id);
    assert.equal(after.messages, antes.messages + 1);
    assert.equal(after.outbound, antes.outbound + 1);
    assert.equal(after.events, antes.events + 1);
    assert.equal(after.audit, antes.audit + 1);
    assert.equal(after.conv.status, 'em_atendimento');
    assert.equal(after.conv.assigned_user_id, agente.userId);
    const stored = (await admin.query(
      `SELECT delivery_status, sent_at IS NOT NULL AS has_sent FROM messages WHERE id = $1`, [out.id])).rows[0];
    assert.deepEqual(stored, { delivery_status: 'sent', has_sent: true });
  });

  it('desenvolvimento com canal simulado: reply na mesma conversa retorna a citação', async () => {
    const { id, inboundId } = await conversation('em_atendimento', agente.userId);
    const res = await api(appSim, agente, 'POST', `/api/conversations/${id}/messages`, { body: corpo('Resposta citando'), replyToMessageId: inboundId });
    assert.equal(res.statusCode, 201, res.body);
    assert.equal(res.json().replyTo?.id, inboundId);
    assert.equal(res.json().replyTo?.direction, 'entrada');
  });

  it('reply citando mensagem de outra conversa: 404 sem efeito, mesmo com simulador', async () => {
    const alvo = await conversation('em_atendimento', agente.userId);
    const { id } = await conversation('em_atendimento', agente.userId);
    const antes = await snapshot(id);
    const res = await api(appSim, agente, 'POST', `/api/conversations/${id}/messages`, { body: corpo('Citação cruzada'), replyToMessageId: alvo.inboundId });
    assert.equal(res.statusCode, 404, res.body);
    assert.deepEqual(await snapshot(id), antes);
  });

  it('visibilidade: outro agente recebe 404, conversa em fila recebe 409, outro tenant recebe 404; sem efeito', async () => {
    const { id } = await conversation('em_atendimento', agente.userId);
    const antes = await snapshot(id);
    const outro = await api(appSim, outroAgente, 'POST', `/api/conversations/${id}/messages`, { body: corpo('Corpo sintético de outro agente') });
    // Em atendimento, a conversa é visível só ao responsável: outro agente recebe 404 genérico, sem efeito.
    assert.equal(outro.statusCode, 404, outro.body);
    assert.deepEqual(await snapshot(id), antes);

    const fila = await conversation('fila', null);
    const antesFila = await snapshot(fila.id);
    const naFila = await api(appSim, agente, 'POST', `/api/conversations/${fila.id}/messages`, { body: corpo('Corpo sintético em fila') });
    assert.equal(naFila.statusCode, 409, naFila.body);
    assert.deepEqual(await snapshot(fila.id), antesFila);

    const cross = await api(appSim, agenteB, 'POST', `/api/conversations/${id}/messages`, { body: corpo('Corpo sintético de outro tenant') });
    assert.equal(cross.statusCode, 404, cross.body);
    assert.deepEqual(await snapshot(id), antes);
  });

  it('regressão da entrada simulada: simulated-reply segue 201 em desenvolvimento e 404 sem canal, sem efeito na recusa', async () => {
    const { id } = await conversation('em_atendimento', agente.userId);
    const ok = await api(appSim, agente, 'POST', `/api/conversations/${id}/simulated-reply`, { body: corpo('Entrada sintética') });
    assert.equal(ok.statusCode, 201, ok.body);
    assert.equal(ok.json().direction, 'entrada');
    assert.equal(ok.json().deliveryStatus, undefined, 'entrada não tem estado de entrega');

    const antes = await snapshot(id);
    const recusa = await api(appNoSim, agente, 'POST', `/api/conversations/${id}/simulated-reply`, { body: corpo('Entrada sintética') });
    assert.equal(recusa.statusCode, 404, recusa.body);
    assert.deepEqual(await snapshot(id), antes);
  });

  it('logs da API não registram nenhum corpo sintético enviado (recusados, aceitos ou sem autorização)', () => {
    const joined = logs.join('');
    assert.ok(logs.length > 0, 'a captura de logs deve estar ativa, senão a asserção seria vazia');
    assert.ok(CORPOS_SINTETICOS.length >= 12, `corpos enviados registrados: ${CORPOS_SINTETICOS.length}`);
    CORPOS_SINTETICOS.forEach((texto, i) => {
      assert.ok(!joined.includes(texto), `corpo sintético #${i + 1} apareceu nos logs`);
    });
  });
});
