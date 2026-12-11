/**
 * CONV-39 / MK-29 · Encerrar conversa na fila de entrada (migrações 0046 e 0049) · API + PostgreSQL descartável.
 * Dados sintéticos apenas ("Sintético"). Requer DATABASE_URL (privilegiado, fixtures e verificações) e
 * DATABASE_APP_URL (papel doctorsale_app: RLS e grants ativos, usado pela aplicação). Sem as duas, o bloco é pulado.
 * Fonte: docs/product/recursos-e-configuracoes.md (CONV-39, MK-29, §11.4); docs/product/proposta-configuracoes-e-permissoes.md (§3.5).
 * Cobertura: os quatro motivos próprios (MK-29), rejeição de motivo CONV-38/arbitrário, ator separado sem atribuição,
 * visibilidade de Encerrados por visão (scope/mine/all), canal/fila/tenant, histórico e restrições do banco.
 */
import { randomBytes } from 'node:crypto';
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { Writable } from 'node:stream';
import pg from 'pg';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.js';
import type { AppConfig } from '../src/config.js';
import { latestMigrationVersion } from '../src/migrations.js';
import { hashPassword } from '../src/security.js';
import { PERMISSIONS, PERMISSION_CATALOG } from '../src/permissions.js';

const PASSWORD = `senha-${randomBytes(12).toString('hex')}`;
const cfg: AppConfig = {
  env: 'development', port: 3000, publicOrigin: 'http://127.0.0.1:18092',
  cookieSecure: false, sessionTtlHours: 8, simulatedChannel: false,
  loginThrottleKey: Buffer.alloc(32, 9),
  db: { host: 'db', port: 5432, database: 'doctorsale', user: 'postgres', password: 'qa-only' },
};
const CHECK_STATE_ERROR = /conversations_state_close_in_queue/;
const CHECK_REASON_ERROR = /conversations_queue_close_reason_check/;
const CHECK_ACTOR_ERROR = /conversations_queue_close_actor_check/;
const CHECK_QSTATE_ERROR = /conversations_queue_close_state_check/;
const FK_ACTOR_ERROR = /conversations_queue_closed_by_fk/;

// MK-29: rótulos exatos de UMOTE na referência (somente leitura).
const MOTIVOS = [
  ['spam', 'Spam'],
  ['contato_engano', 'Contato por engano'],
  ['mensagem_duplicada', 'Mensagem duplicada'],
  ['resolvido_outro_canal', 'Resolvido em outro canal'],
] as const;

interface Actor { cookie: string; userId: string; orgId: string; slug: string; label: string }

describe('CONV-39 / MK-29 · encerrar conversa na fila de entrada (API + PostgreSQL)', { skip: !(process.env.DATABASE_URL && process.env.DATABASE_APP_URL) && 'defina DATABASE_URL e DATABASE_APP_URL' }, () => {
  let app: FastifyInstance;
  let pool: pg.Pool;
  let admin: pg.Pool;
  let logs = '';
  let orgA = '';
  let orgB = '';
  let master: Actor;
  let masterB: Actor;
  let semPerm: Actor;      // conv.close, sem conv.close_in_queue
  let comPerm: Actor;      // conv.close_in_queue, visão "Minhas filas" (scope), canal C1 + fila de entrada C1
  let minhaComPerm: Actor; // conv.close_in_queue, visão "Só os minhas" (mine)
  let agenteA: Actor;      // conv.close e conv.accept, visão scope, mesmo canal/fila; não é o ator dos encerramentos
  let mCom = '';
  let mMinha = '';
  let mAgenteA = '';
  let canalC1 = '';
  let canalC2 = '';
  let queueEntrada = '';
  let queueRestrita = '';
  let queueEntradaC2 = '';
  let reasonAtivo = '';   // motivo CONV-38 ativo: não deve ser aceito na Entrada
  let reasonInativo = '';
  let mPerm = '';
  let mSem = '';
  let cFila = '';
  let cFila2 = '';
  let cRestrita = '';
  let cC2 = '';
  let cAtribuida = '';
  let cEncerrada = '';
  let cAceitaAntes = '';
  let cConc = '';
  let cScopeMinha = '';
  let contactSeq = 0;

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

  async function profileId(orgId: string, name: string): Promise<string> {
    return (await admin.query('SELECT id FROM access_profiles WHERE organization_id = $1 AND name = $2', [orgId, name])).rows[0].id;
  }

  async function customProfile(orgId: string, name: string, view: string, perms: string[]): Promise<string> {
    const r = await admin.query('INSERT INTO access_profiles(organization_id, name, conversation_view) VALUES($1, $2, $3) RETURNING id', [orgId, name, view]);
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
    return { cookie: await login(slug, `${label}-${orgId.slice(0, 8)}@test.local`), userId, orgId, slug, label };
  }

  async function contact(orgId: string): Promise<string> {
    contactSeq += 1;
    const phone = `5511977${String(100000 + contactSeq + Math.floor(Math.random() * 800000)).padStart(6, '0')}`;
    const r = await admin.query(
      `INSERT INTO contacts(organization_id, full_name, phone_digits, email_norm, status, relationship, category)
       VALUES($1, $2, $3, NULL, 'Ativo', 'Cliente', 'Cliente') RETURNING id`,
      [orgId, `Contato Sintético ${contactSeq}`, phone]);
    return r.rows[0].id;
  }

  async function conversation(orgId: string, queue: string, channel: string, status: 'fila' | 'em_atendimento' | 'encerrada', assigned: string | null, accepted = false, closed = false): Promise<string> {
    const cid = await contact(orgId);
    const r = await admin.query(
      `INSERT INTO conversations(organization_id, contact_id, channel_id, queue_id, status, assigned_user_id, accepted_at, closed_at, close_reason_id)
       VALUES($1, $2, $3, $4, $5, $6, CASE WHEN $7 THEN now() END, CASE WHEN $8 THEN now() END,
              CASE WHEN $8 THEN $9::uuid END)
       RETURNING id`,
      [orgId, cid, channel, queue, status, assigned, accepted, closed, reasonAtivo]);
    return r.rows[0].id;
  }

  async function api(actor: Actor | null, method: string, url: string, payload?: unknown) {
    return app.inject({
      method: method as any,
      url,
      cookies: actor ? { ds_session: actor.cookie } : undefined,
      payload: (payload ?? (method === 'GET' ? undefined : {})) as any,
    });
  }

  async function closeInQueue(actor: Actor, id: string, body: Record<string, unknown>) {
    return api(actor, 'POST', `/api/conversations/${id}/close-in-queue`, body);
  }

  async function listIds(actor: Actor, view: 'entrada' | 'minhas' | 'encerrados'): Promise<string[]> {
    const res = await api(actor, 'GET', `/api/conversations?view=${view}`);
    assert.equal(res.statusCode, 200, res.body);
    return res.json().items.map((i: { id: string }) => i.id);
  }

  async function row(id: string) {
    return (await admin.query(
      `SELECT status, version, assigned_user_id, accepted_at, closed_at, close_reason_id, queue_close_reason, queue_closed_by_user_id
       FROM conversations WHERE id = $1`, [id])).rows[0];
  }

  async function count(sql: string, params: unknown[] = []): Promise<number> {
    return Number((await admin.query(sql, params)).rows[0].n);
  }

  before(async () => {
    pool = new pg.Pool({ connectionString: process.env.DATABASE_APP_URL });
    admin = new pg.Pool({ connectionString: process.env.DATABASE_URL });
    const logStream = new Writable({ write(chunk, _enc, cb) { logs += chunk.toString(); cb(); } });
    app = await buildApp(cfg, pool, latestMigrationVersion(), await hashPassword('dummy-login-password'), logStream);

    const stamp = Date.now().toString(36) + Math.floor(Math.random() * 1000).toString(36);
    const slugA = `conv39-a-${stamp}`;
    const slugB = `conv39-b-${stamp}`;
    orgA = await makeOrg(slugA);
    orgB = await makeOrg(slugB);

    canalC1 = (await admin.query(`INSERT INTO channels(organization_id, name, kind) VALUES($1, 'Canal Sintético C1', 'simulado') RETURNING id`, [orgA])).rows[0].id;
    canalC2 = (await admin.query(`INSERT INTO channels(organization_id, name, kind) VALUES($1, 'Canal Sintético C2', 'simulado') RETURNING id`, [orgA])).rows[0].id;
    queueEntrada = (await admin.query(`INSERT INTO queues(organization_id, channel_id, name, kind) VALUES($1, $2, 'Entrada Sintética C1', 'entrada') RETURNING id`, [orgA, canalC1])).rows[0].id;
    queueRestrita = (await admin.query(`INSERT INTO queues(organization_id, channel_id, name, kind) VALUES($1, $2, 'Restrita Sintética C1', 'restrita') RETURNING id`, [orgA, canalC1])).rows[0].id;
    queueEntradaC2 = (await admin.query(`INSERT INTO queues(organization_id, channel_id, name, kind) VALUES($1, $2, 'Entrada Sintética C2', 'entrada') RETURNING id`, [orgA, canalC2])).rows[0].id;

    reasonAtivo = (await admin.query(`INSERT INTO close_reasons(organization_id, name, active) VALUES($1, 'Motivo Sintético Ativo', true) RETURNING id`, [orgA])).rows[0].id;
    reasonInativo = (await admin.query(`INSERT INTO close_reasons(organization_id, name, active) VALUES($1, 'Motivo Sintético Inativo', false) RETURNING id`, [orgA])).rows[0].id;

    mPerm = await makeUser(orgA, await profileId(orgA, 'Master'), 'master');
    const pSem = await customProfile(orgA, 'Sem fila de entrada sintético', 'scope', ['conv.view', 'conv.accept', 'conv.message', 'conv.close', 'contact.read']);
    const pCom = await customProfile(orgA, 'Fila de entrada sintético', 'scope', ['conv.view', 'conv.close_in_queue', 'contact.read']);
    const pMinha = await customProfile(orgA, 'Só minhas sintético', 'mine', ['conv.view', 'conv.close_in_queue', 'conv.close', 'contact.read']);
    const pAgente = await customProfile(orgA, 'Agente sintético', 'scope', ['conv.view', 'conv.accept', 'conv.message', 'conv.close', 'contact.read']);
    mSem = await makeUser(orgA, pSem, 'sem');
    mCom = await makeUser(orgA, pCom, 'com');
    mMinha = await makeUser(orgA, pMinha, 'minha');
    mAgenteA = await makeUser(orgA, pAgente, 'agente');

    // Acesso por canal e fila: Master com visão total; "com" e "agente" só ao canal C1 e à Entrada C1; "minha" idem.
    const grants = (userId: string, channels: string[], queues: string[]) => Promise.all([
      ...channels.map((ch) => admin.query('INSERT INTO user_channels(organization_id, user_id, channel_id) VALUES($1,$2,$3)', [orgA, userId, ch])),
      ...queues.map((q) => admin.query('INSERT INTO user_queues(organization_id, user_id, queue_id) VALUES($1,$2,$3)', [orgA, userId, q])),
    ]);
    await grants(mPerm, [canalC1, canalC2], [queueEntrada, queueRestrita, queueEntradaC2]);
    await grants(mSem, [canalC1], [queueEntrada]);
    await grants(mCom, [canalC1], [queueEntrada]);
    await grants(mMinha, [canalC1], [queueEntrada]);
    await grants(mAgenteA, [canalC1], [queueEntrada]);

    master = await actorFor(slugA, orgA, mPerm, 'master');
    semPerm = await actorFor(slugA, orgA, mSem, 'sem');
    comPerm = await actorFor(slugA, orgA, mCom, 'com');
    minhaComPerm = await actorFor(slugA, orgA, mMinha, 'minha');
    agenteA = await actorFor(slugA, orgA, mAgenteA, 'agente');
    masterB = await actorFor(slugB, orgB, await makeUser(orgB, await profileId(orgB, 'Master'), 'masterb'), 'masterb');

    cFila = await conversation(orgA, queueEntrada, canalC1, 'fila', null);
    cFila2 = await conversation(orgA, queueEntrada, canalC1, 'fila', null);
    cConc = await conversation(orgA, queueEntrada, canalC1, 'fila', null);
    cScopeMinha = await conversation(orgA, queueEntrada, canalC1, 'fila', null);
    cRestrita = await conversation(orgA, queueRestrita, canalC1, 'fila', null);
    cC2 = await conversation(orgA, queueEntradaC2, canalC2, 'fila', null);
    cAtribuida = await conversation(orgA, queueEntrada, canalC1, 'em_atendimento', mAgenteA, true);
    cEncerrada = await conversation(orgA, queueEntrada, canalC1, 'encerrada', mAgenteA, true, true);
    // Transferida de volta à fila após aceite: fila com aceite anterior, sem responsável.
    cAceitaAntes = await conversation(orgA, queueEntrada, canalC1, 'fila', null, true);
    await admin.query(`UPDATE conversations SET accepted_at = now() WHERE id = $1`, [cAceitaAntes]);
  });

  after(async () => {
    await app?.close();
    await pool?.end();
    await admin?.end();
  });

  it('catálogo: conv.close_in_queue existe com rótulo; perfis padrão (Agente, Agente (consulta), Supervisão) não recebem a chave', async () => {
    assert.ok((PERMISSIONS as readonly string[]).includes('conv.close_in_queue'));
    assert.equal(PERMISSION_CATALOG['conv.close_in_queue'].module, 'Conversas e atendimento');
    assert.match(PERMISSION_CATALOG['conv.close_in_queue'].label, /Fila de Entrada/);
    const defaults = await count(
      `SELECT count(*) AS n FROM access_profile_permissions pp JOIN access_profiles ap ON ap.id = pp.profile_id
       WHERE pp.permission = 'conv.close_in_queue' AND ap.organization_id = ANY($1::uuid[]) AND ap.name IN ('Agente', 'Agente (consulta)', 'Supervisão')`,
      [[orgA, orgB]]);
    assert.equal(defaults, 0, 'negação por padrão nos perfis padrão');
  });

  it('MK-29: os quatro motivos da Entrada são aceitos com os rótulos exatos; motivo, ator e responsável nulo persistem', async () => {
    for (const [code, label] of MOTIVOS) {
      const id = await conversation(orgA, queueEntrada, canalC1, 'fila', null);
      const before = await row(id);
      const res = await closeInQueue(master, id, { queueReason: code, expectedVersion: before.version });
      assert.equal(res.statusCode, 200, `${code}: ${res.body}`);
      const body = res.json();
      assert.equal(body.status, 'encerrada');
      assert.equal(body.version, before.version + 1);
      assert.equal(body.assignedToMe, false);
      assert.equal(body.closeReason, null, 'não usa motivo CONV-38');
      assert.deepEqual(body.queueCloseReason, { code, label });
      const after = await row(id);
      assert.equal(after.status, 'encerrada');
      assert.equal(after.assigned_user_id, null, 'o protocolo não é atribuído a quem encerrou');
      assert.equal(after.accepted_at, null, 'não houve aceite');
      assert.notEqual(after.closed_at, null);
      assert.equal(after.close_reason_id, null);
      assert.equal(after.queue_close_reason, code);
      assert.equal(after.queue_closed_by_user_id, mPerm, 'ator do fechamento gravado à parte');
    }
  });

  it('API: motivo CONV-38 (mesmo ativo), rótulo, código fora da lista, variações e tipos inválidos são rejeitados sem alteração', async () => {
    const b = await row(cConc);
    const invalid: Array<[string, Record<string, unknown>]> = [
      ['motivo CONV-38 ativo', { queueReason: reasonAtivo, expectedVersion: b.version }],
      ['motivo CONV-38 inativo', { queueReason: reasonInativo, expectedVersion: b.version }],
      ['rótulo em vez do código', { queueReason: 'Spam', expectedVersion: b.version }],
      ['variação de caixa', { queueReason: 'SPAM', expectedVersion: b.version }],
      ['espaço extra', { queueReason: ' spam', expectedVersion: b.version }],
      ['código arbitrário', { queueReason: 'outro_motivo', expectedVersion: b.version }],
      ['tipo objeto', { queueReason: { code: 'spam' }, expectedVersion: b.version }],
      ['tipo número', { queueReason: 1, expectedVersion: b.version }],
      ['tipo lista', { queueReason: ['spam'], expectedVersion: b.version }],
    ];
    for (const [label, body] of invalid) {
      const res = await closeInQueue(master, cConc, body);
      assert.equal(res.statusCode, 400, `${label}: ${res.body}`);
      assert.equal(res.json().error.code, 'reason_invalid', label);
      assert.deepEqual(await row(cConc), b, `${label} não altera o registro`);
    }
    const missing = await closeInQueue(master, cConc, { expectedVersion: b.version });
    assert.equal(missing.statusCode, 400);
    assert.equal(missing.json().error.code, 'reason_required');
    const nullReason = await closeInQueue(master, cConc, { queueReason: null, expectedVersion: b.version });
    assert.equal(nullReason.json().error.code, 'reason_required');
    const campoAntigo = await closeInQueue(master, cConc, { reasonId: reasonAtivo, expectedVersion: b.version });
    assert.equal(campoAntigo.statusCode, 400, 'campo antigo reasonId não é aceito');
    assert.equal(campoAntigo.json().error.code, 'reason_required');
    assert.deepEqual(await row(cConc), b);
  });

  it('permissão: sem conv.close_in_queue, mesmo com conv.close, a ação é negada e nada muda', async () => {
    const target = await conversation(orgA, queueEntrada, canalC1, 'fila', null);
    const b = await row(target);
    const res = await closeInQueue(semPerm, target, { queueReason: 'spam', expectedVersion: b.version });
    assert.equal(res.statusCode, 403, res.body);
    assert.equal(res.json().error.code, 'forbidden');
    assert.deepEqual(await row(target), b);
  });

  it('usuário com concessão explícita (fora do Master) encerra item visível na Entrada, com ator próprio e sem atribuição', async () => {
    const before = await row(cFila2);
    const res = await closeInQueue(comPerm, cFila2, { queueReason: 'mensagem_duplicada', expectedVersion: before.version });
    assert.equal(res.statusCode, 200, res.body);
    const after = await row(cFila2);
    assert.equal(after.assigned_user_id, null);
    assert.equal(after.queue_closed_by_user_id, mCom);
  });

  it('Master de cada organização recebe a chave; perfis não-Master só a recebem por configuração explícita', async () => {
    const masters = await count(
      `SELECT count(*) AS n FROM access_profile_permissions pp JOIN access_profiles ap ON ap.id = pp.profile_id
       WHERE pp.permission = 'conv.close_in_queue' AND ap.is_master AND ap.organization_id = ANY($1::uuid[])`, [[orgA, orgB]]);
    assert.equal(masters, 2, 'um Master por organização de teste');
    const explicit = await count(
      `SELECT count(*) AS n FROM access_profile_permissions pp JOIN access_profiles ap ON ap.id = pp.profile_id
       WHERE pp.permission = 'conv.close_in_queue' AND NOT ap.is_master AND ap.organization_id = $1`, [orgA]);
    assert.equal(explicit, 2, 'somente os dois perfis que o teste configurou explicitamente');
  });

  it('estado: fila restrita, em atendimento, já encerrada e aceita por outro agente respondem 409 sem alteração', async () => {
    const b = await row(cRestrita);
    const restrita = await closeInQueue(master, cRestrita, { queueReason: 'spam', expectedVersion: b.version });
    assert.equal(restrita.statusCode, 409, restrita.body);
    assert.equal(restrita.json().error.code, 'conversation_not_available');
    assert.deepEqual(await row(cRestrita), b);

    const at = await row(cAtribuida);
    const atribuida = await closeInQueue(master, cAtribuida, { queueReason: 'spam', expectedVersion: at.version });
    assert.equal(atribuida.statusCode, 409, atribuida.body);
    assert.deepEqual(await row(cAtribuida), at);

    const enc = await row(cEncerrada);
    const jaEnc = await closeInQueue(master, cEncerrada, { queueReason: 'spam', expectedVersion: enc.version });
    assert.equal(jaEnc.statusCode, 409, jaEnc.body);
    assert.deepEqual(await row(cEncerrada), enc);
  });

  it('versão ausente, inválida ou defasada: resposta segura e sem alteração', async () => {
    const b = await row(cConc);
    const noVersion = await closeInQueue(master, cConc, { queueReason: 'spam' });
    assert.equal(noVersion.statusCode, 400);
    assert.equal(noVersion.json().error.code, 'version_required');
    const stale = await closeInQueue(master, cConc, { queueReason: 'spam', expectedVersion: b.version + 5 });
    assert.equal(stale.statusCode, 409, stale.body);
    assert.equal(stale.json().error.code, 'version_conflict');
    assert.deepEqual(await row(cConc), b);
  });

  it('concorrência: duas requisições simultâneas com a mesma versão geram exatamente um encerramento', async () => {
    const b = await row(cConc);
    const [r1, r2] = await Promise.all([
      closeInQueue(master, cConc, { queueReason: 'spam', expectedVersion: b.version }),
      closeInQueue(comPerm, cConc, { queueReason: 'contato_engano', expectedVersion: b.version }),
    ]);
    // Perdedor: 409 (estado ou versão) ou 404 (após o encerramento o item sai da visão de quem não é o ator).
    const winner = r1.statusCode === 200 ? r1 : r2;
    const loser = r1.statusCode === 200 ? r2 : r1;
    assert.equal(winner.statusCode, 200, `${r1.body} | ${r2.body}`);
    assert.ok([404, 409].includes(loser.statusCode), `${r1.body} | ${r2.body}`);
    assert.ok(['conversation_not_available', 'version_conflict', 'not_found'].includes(loser.json().error.code));
    const after = await row(cConc);
    assert.equal(after.version, b.version + 1, 'uma única incrementação de versão');
    assert.equal(await count(`SELECT count(*) AS n FROM conversation_events WHERE conversation_id = $1 AND kind = 'encerrada'`, [cConc]), 1);
    assert.equal(after.queue_close_reason, winner.json().queueCloseReason.code, 'o motivo gravado é o do vencedor');
  });

  it('escopo: item de canal/fila fora da visão responde 404; visão "Só as minhas" não enxerga fila de entrada', async () => {
    const b = await row(cC2);
    const res = await closeInQueue(comPerm, cC2, { queueReason: 'spam', expectedVersion: b.version });
    assert.equal(res.statusCode, 404, res.body);
    assert.equal(res.json().error.code, 'not_found');
    assert.deepEqual(await row(cC2), b);

    const b2 = await row(cScopeMinha);
    const mine = await closeInQueue(minhaComPerm, cScopeMinha, { queueReason: 'spam', expectedVersion: b2.version });
    assert.equal(mine.statusCode, 404, mine.body);
    assert.deepEqual(await row(cScopeMinha), b2);
  });

  it('tenant: outra organização e identificador inexistente respondem 404 sem revelar o item', async () => {
    const b = await row(cScopeMinha);
    const other = await closeInQueue(masterB, cScopeMinha, { queueReason: 'spam', expectedVersion: b.version });
    assert.equal(other.statusCode, 404, other.body);
    assert.equal(other.json().error.code, 'not_found');
    const missing = await closeInQueue(master, '00000000-0000-4000-8000-00000000ffff', { queueReason: 'spam', expectedVersion: 1 });
    assert.equal(missing.statusCode, 404);
    assert.equal(missing.json().error.code, 'not_found');
    assert.deepEqual(await row(cScopeMinha), b);
  });

  it('sem sessão responde 401 e nada muda', async () => {
    const b = await row(cScopeMinha);
    const res = await closeInQueue({ ...master, cookie: '' }, cScopeMinha, { queueReason: 'spam', expectedVersion: b.version });
    assert.ok([401, 403].includes(res.statusCode), res.body);
    assert.deepEqual(await row(cScopeMinha), b);
  });

  it('aceite anterior (transferida de volta à fila) pode ser encerrado da Entrada, sem responsável', async () => {
    const b = await row(cAceitaAntes);
    const res = await closeInQueue(master, cAceitaAntes, { queueReason: 'resolvido_outro_canal', expectedVersion: b.version });
    assert.equal(res.statusCode, 200, res.body);
    const after = await row(cAceitaAntes);
    assert.equal(after.status, 'encerrada');
    assert.equal(after.assigned_user_id, null);
    assert.equal(after.queue_close_reason, 'resolvido_outro_canal');
  });

  it('Encerrados por visão: o ator enxerga o próprio encerramento; scope, mine e outro tenant não ganham acesso', async () => {
    const id = await conversation(orgA, queueEntrada, canalC1, 'fila', null);
    const b = await row(id);
    assert.equal((await closeInQueue(comPerm, id, { queueReason: 'spam', expectedVersion: b.version })).statusCode, 200);

    assert.ok((await listIds(comPerm, 'encerrados')).includes(id), 'ator vê no Encerrados');
    assert.ok((await listIds(master, 'encerrados')).includes(id), 'visão Todas (all) vê no Encerrados');
    assert.ok(!(await listIds(agenteA, 'encerrados')).includes(id), 'outro agente da mesma fila não vê (sem ampliar acesso)');
    assert.ok(!(await listIds(minhaComPerm, 'encerrados')).includes(id), 'visão "Só as minhas" de outro usuário não vê');
    assert.ok(!(await listIds(semPerm, 'encerrados')).includes(id), 'sem acesso à Entrada C1 não vê');
    assert.ok(!(await listIds(masterB, 'encerrados')).includes(id), 'outra organização não vê');
    assert.ok(!(await listIds(comPerm, 'entrada')).includes(id), 'sai da Entrada para todos');
    assert.ok(!(await listIds(comPerm, 'minhas')).includes(id), 'não vira "Minhas Conversas": o ator não é responsável');

    const listed = (await api(comPerm, 'GET', '/api/conversations?view=encerrados')).json().items.find((i: { id: string }) => i.id === id);
    assert.deepEqual(listed.queueCloseReason, { code: 'spam', label: 'Spam' });
    assert.equal(listed.assignedTo, null);
  });

  it('Encerrados: o ator perde a visão se o canal ou a fila deixarem de ser dele (o fechamento não sobrepõe o escopo)', async () => {
    const id = await conversation(orgA, queueEntrada, canalC1, 'fila', null);
    const b = await row(id);
    assert.equal((await closeInQueue(comPerm, id, { queueReason: 'spam', expectedVersion: b.version })).statusCode, 200);
    assert.ok((await listIds(comPerm, 'encerrados')).includes(id));
    await admin.query('DELETE FROM user_channels WHERE user_id = $1 AND channel_id = $2', [mCom, canalC1]);
    try {
      assert.ok(!(await listIds(comPerm, 'encerrados')).includes(id), 'sem o canal, não vê mais o item');
      const detail = await api(comPerm, 'GET', `/api/conversations/${id}`);
      assert.equal(detail.statusCode, 404, detail.body);
    } finally {
      await admin.query('INSERT INTO user_channels(organization_id, user_id, channel_id) VALUES($1,$2,$3)', [orgA, mCom, canalC1]);
    }
    assert.ok((await listIds(comPerm, 'encerrados')).includes(id), 'restaurada a concessão, volta a ver');
  });

  it('detalhe e histórico: o ator vê motivo próprio e a linha do tempo; outro agente recebe 404 genérico', async () => {
    const id = await conversation(orgA, queueEntrada, canalC1, 'fila', null);
    const b = await row(id);
    assert.equal((await closeInQueue(comPerm, id, { queueReason: 'contato_engano', expectedVersion: b.version })).statusCode, 200);

    const get = await api(comPerm, 'GET', `/api/conversations/${id}`);
    assert.equal(get.statusCode, 200, get.body);
    const detail = get.json();
    assert.equal(detail.status, 'encerrada');
    assert.equal(detail.assignedTo, null);
    assert.equal(detail.assignedToMe, false);
    assert.equal(detail.closeReason, null);
    assert.deepEqual(detail.queueCloseReason, { code: 'contato_engano', label: 'Contato por engano' });

    const tl = await api(comPerm, 'GET', `/api/conversations/${id}/timeline`);
    assert.equal(tl.statusCode, 200, tl.body);
    const events = tl.json().items;
    const closed = events.filter((e: { kind: string }) => e.kind === 'encerrada');
    assert.equal(closed.length, 1);
    assert.equal(closed[0].label, 'Encerrada na entrada, sem aceitar · Motivo: Contato por engano');
    assert.equal(closed[0].actorName, 'Usuário Sintético com', 'ator do encerramento aparece no histórico');
    assert.ok(events.every((e: { kind: string }) => !['aceita', 'atribuida', 'atribuída', 'transferida'].includes(e.kind)), 'sem evento de atendimento');
    assert.ok(events.every((e: { label: string }) => !/atribu|aceit|mensagem enviada/i.test(e.label) || /sem aceitar/.test(e.label)), 'sem atribuição nem aceite');

    const denied = await api(agenteA, 'GET', `/api/conversations/${id}`);
    assert.equal(denied.statusCode, 404);
    assert.equal(denied.json().error.code, 'not_found');
    assert.equal((await api(agenteA, 'GET', `/api/conversations/${id}/timeline`)).statusCode, 404);
  });

  it('o ator não consegue agir sobre o item encerrado: aceitar, encerrar e transferir são negados', async () => {
    const id = await conversation(orgA, queueEntrada, canalC1, 'fila', null);
    const b = await row(id);
    assert.equal((await closeInQueue(comPerm, id, { queueReason: 'spam', expectedVersion: b.version })).statusCode, 200);
    const before = await row(id);
    // O ator tem só conv.view e conv.close_in_queue: aceitar, encerrar e transferir são negados por permissão (403).
    const accept = await api(comPerm, 'POST', `/api/conversations/${id}/accept`);
    assert.equal(accept.statusCode, 403, accept.body);
    const close = await api(comPerm, 'POST', `/api/conversations/${id}/close`, { reasonId: reasonAtivo });
    assert.equal(close.statusCode, 403, close.body);
    const transfer = await api(comPerm, 'POST', `/api/conversations/${id}/transfer`, { to: 'user', userId: mAgenteA });
    assert.equal(transfer.statusCode, 403, transfer.body);
    // Com permissão de ação (agenteA), o item encerrado também não aceita aceite nem encerramento normal (404/409).
    const accepter = await api(agenteA, 'POST', `/api/conversations/${id}/accept`);
    assert.ok([404, 409].includes(accepter.statusCode), accepter.body);
    const closer = await api(agenteA, 'POST', `/api/conversations/${id}/close`, { reasonId: reasonAtivo });
    assert.ok([404, 409].includes(closer.statusCode), closer.body);
    assert.deepEqual(await row(id), before, 'nenhuma ação altera o encerramento');
  });

  it('regressão CONV-38: encerramento normal do agente atribuído segue com motivo CONV-38 e sem motivo de Entrada', async () => {
    const r = await api(agenteA, 'POST', `/api/conversations/${cAtribuida}/close`, { reasonId: reasonAtivo });
    assert.equal(r.statusCode, 200, r.body);
    const after = await row(cAtribuida);
    assert.equal(after.status, 'encerrada');
    assert.equal(after.assigned_user_id, mAgenteA, 'encerramento de conversa atribuída preserva o responsável');
    assert.equal(after.close_reason_id, reasonAtivo);
    assert.equal(after.queue_close_reason, null);
    assert.equal(after.queue_closed_by_user_id, null);
    const detail = (await api(agenteA, 'GET', `/api/conversations/${cAtribuida}`)).json();
    assert.equal(detail.queueCloseReason, null);
    assert.deepEqual(detail.closeReason, { id: reasonAtivo, name: 'Motivo Sintético Ativo' });
  });

  it('constraints do banco: motivo arbitrário, motivo sem ator, ator sem motivo, estado inconsistente e ator de outra organização são recusados', async () => {
    const enc = await conversation(orgA, queueEntrada, canalC1, 'fila', null);
    await assert.rejects(
      admin.query(`UPDATE conversations SET status='encerrada', closed_at=now(), queue_close_reason='arbitrario', queue_closed_by_user_id=$2 WHERE id=$1`, [enc, mPerm]),
      CHECK_REASON_ERROR,
    );
    await assert.rejects(
      admin.query(`UPDATE conversations SET status='encerrada', closed_at=now(), queue_close_reason='spam' WHERE id=$1`, [enc]),
      CHECK_ACTOR_ERROR,
    );
    await assert.rejects(
      admin.query(`UPDATE conversations SET queue_closed_by_user_id=$2 WHERE id=$1`, [enc, mPerm]),
      CHECK_ACTOR_ERROR,
    );
    // Motivo de Entrada com responsável, com motivo CONV-38 ou em fila: recusado.
    await assert.rejects(
      admin.query(`UPDATE conversations SET status='encerrada', closed_at=now(), queue_close_reason='spam', queue_closed_by_user_id=$2, assigned_user_id=$3, accepted_at=now() WHERE id=$1`, [enc, mPerm, mAgenteA]),
      CHECK_QSTATE_ERROR,
    );
    await assert.rejects(
      admin.query(`UPDATE conversations SET status='encerrada', closed_at=now(), queue_close_reason='spam', queue_closed_by_user_id=$2, close_reason_id=$3 WHERE id=$1`, [enc, mPerm, reasonAtivo]),
      CHECK_QSTATE_ERROR,
    );
    await assert.rejects(
      admin.query(`UPDATE conversations SET queue_close_reason='spam', queue_closed_by_user_id=$2 WHERE id=$1`, [enc, mPerm]),
      CHECK_QSTATE_ERROR,
    );
    // Ator de outra organização: a FK composta recusa.
    await assert.rejects(
      admin.query(`UPDATE conversations SET status='encerrada', closed_at=now(), queue_close_reason='spam', queue_closed_by_user_id=$2 WHERE id=$1`, [enc, masterB.userId]),
      FK_ACTOR_ERROR,
    );
    assert.equal((await row(enc)).status, 'fila', 'nenhuma tentativa alterou o registro');
    // Encerrada sem responsável e sem motivo de Entrada continua aceita (caso da 0046).
    const legado = await conversation(orgA, queueEntrada, canalC1, 'fila', null);
    await admin.query(`UPDATE conversations SET status = 'encerrada', closed_at = now(), close_reason_id = $2 WHERE id = $1`, [legado, reasonAtivo]);
    assert.equal((await row(legado)).queue_closed_by_user_id, null);
    // Em atendimento continua exigindo responsável e aceite.
    const emAt1 = await conversation(orgA, queueEntrada, canalC1, 'fila', null);
    await assert.rejects(
      admin.query(`UPDATE conversations SET status = 'em_atendimento', assigned_user_id = NULL, accepted_at = now() WHERE id = $1`, [emAt1]),
      CHECK_STATE_ERROR,
    );
    // Fila não pode ter responsável.
    const fila = await conversation(orgA, queueEntrada, canalC1, 'fila', null);
    await assert.rejects(
      admin.query(`UPDATE conversations SET assigned_user_id = $2 WHERE id = $1`, [fila, mAgenteA]),
      CHECK_STATE_ERROR,
    );
  });

  it('efeitos externos: o encerramento da Entrada não cria mensagem, Flow nem requisição', async () => {
    const flowsBefore = await count('SELECT count(*) AS n FROM flow_timeline_events');
    const outboundBefore = await count(`SELECT count(*) AS n FROM messages WHERE direction = 'saida'`);
    const requisitionsBefore = await count('SELECT count(*) AS n FROM requisitions');
    const target = await conversation(orgA, queueEntrada, canalC1, 'fila', null);
    const t = await row(target);
    const res = await closeInQueue(master, target, { queueReason: 'spam', expectedVersion: t.version });
    assert.equal(res.statusCode, 200, res.body);
    assert.equal(await count('SELECT count(*) AS n FROM flow_timeline_events'), flowsBefore, 'nenhum Flow');
    assert.equal(await count(`SELECT count(*) AS n FROM messages WHERE direction = 'saida'`), outboundBefore, 'nenhuma mensagem de saída');
    assert.equal(await count('SELECT count(*) AS n FROM requisitions'), requisitionsBefore, 'nenhuma requisição alterada');
  });

  it('auditoria: registra o código do motivo de Entrada (chave reason) e a versão, sem motivo CONV-38', async () => {
    const id = await conversation(orgA, queueEntrada, canalC1, 'fila', null);
    const t = await row(id);
    assert.equal((await closeInQueue(master, id, { queueReason: 'mensagem_duplicada', expectedVersion: t.version })).statusCode, 200);
    const audit = (await admin.query(`SELECT action, actor_user_id, detail FROM audit_events WHERE action = 'conversation_closed_in_queue' AND object_id = $1`, [id])).rows;
    assert.equal(audit.length, 1);
    assert.equal(audit[0].actor_user_id, mPerm);
    assert.equal(audit[0].detail.reason, 'mensagem_duplicada');
    assert.equal(audit[0].detail.reasonId, undefined);
  });
});
