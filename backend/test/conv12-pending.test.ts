/**
 * CONV-12 · Enviar conversa para pendentes (migração 0054, API e PostgreSQL descartável).
 * Contrato: docs/contracts/LOCAL-CONV-PENDING.md. Dados sintéticos apenas ("Sintético").
 * Requer DATABASE_URL (papel dono, fixtures e verificações) e DATABASE_APP_URL (papel doctorsale_app: RLS e grants ativos).
 * Sem as duas variáveis o bloco é pulado e o relatório registra o skip.
 *
 * Cobertura: schema e grants (0054), autorização (403), validação (400), tenant, canal e fila (404), visibilidade
 * "Do agente" (só remetente) e "Pública" (fila), janela de 24 h (gate 409 sem mensagem criada), retomada com aceite,
 * corrida (uma vitória e um conflito), regressão DSB-01 (metrics.pending conta só status='fila'), CONV-05 (um protocolo
 * aberto por contato enquanto houver pendente), e ausência da observação em logs, auditoria e linha do tempo.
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
import { PENDING_NOTE_MAX, parsePendingNote } from '../src/conv-pending.js';

const PASSWORD = `senha-${randomBytes(12).toString('hex')}`;
const cfg: AppConfig = {
  env: 'development', port: 3000, publicOrigin: 'http://127.0.0.1:18112',
  cookieSecure: false, sessionTtlHours: 8, simulatedChannel: true,
  loginThrottleKey: Buffer.alloc(32, 12),
  db: { host: 'db', port: 5432, database: 'doctorsale', user: 'postgres', password: 'qa-only' },
};
const TAG = randomUUID().slice(0, 8);
// Marcador de observação: se aparecer em logs, auditoria ou linha do tempo, o teste falha.
const NOTE_MARK = `OBS-SENSIVEL-${TAG}`;

/** E-mail normalizado (minúsculas), exigido por users_email_norm_check. */
function emailFor(label: string, orgId: string): string {
  return `${label.toLowerCase()}-${TAG}-${orgId.slice(0, 8)}@test.local`;
}

interface Actor { cookie: string; userId: string; orgId: string; label: string }

describe('CONV-12 · enviar para pendentes (migração 0054, API + PostgreSQL)', {
  skip: !(process.env.DATABASE_URL && process.env.DATABASE_APP_URL) && 'defina DATABASE_URL e DATABASE_APP_URL',
}, () => {
  let app: FastifyInstance;
  let pool: pg.Pool;
  let admin: pg.Pool;
  let logs = '';
  let orgA = '';
  let orgB = '';
  let master: Actor;
  let masterB: Actor;
  let agenteA: Actor;     // scope, C1 + Entrada C1, conv.transfer
  let agenteB: Actor;     // scope, C1 + Entrada C1, conv.transfer
  let visaoTotal: Actor;  // visão 'all', C1 + C2, conv.transfer (perfil de teste explícito, não é o Master padrão)
  let visaoTotal2: Actor; // segundo usuário do mesmo perfil: a corrida usa dois atores com a mesma visão
  let visaoTotalB: Actor; // mesmo perfil no tenant B
  let minha: Actor;       // visão mine, C1 + Entrada C1, conv.transfer
  let semTransfer: Actor; // scope, C1 + Entrada C1, sem conv.transfer
  let canalC2Only: Actor; // scope, só canal C2 (Entrada C2)
  let canalC1: string;
  let canalC2: string;
  let queueC1: string;
  let queueC2: string;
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
      [orgId, emailFor(label, orgId), `Usuário Sintético ${label}`, hash, profile]);
    return r.rows[0].id;
  }

  async function actorFor(slug: string, orgId: string, userId: string, label: string): Promise<Actor> {
    return { cookie: await login(slug, emailFor(label, orgId)), userId, orgId, label };
  }

  async function contact(orgId: string): Promise<string> {
    contactSeq += 1;
    const phone = `5511966${String(100000 + contactSeq + Math.floor(Math.random() * 800000)).padStart(6, '0')}`;
    const r = await admin.query(
      `INSERT INTO contacts(organization_id, full_name, phone_digits, email_norm, status, relationship, category)
       VALUES($1, $2, $3, NULL, 'Ativo', 'Cliente', 'Cliente') RETURNING id`,
      [orgId, `Contato Sintético ${contactSeq}`, phone]);
    return r.rows[0].id;
  }

  /** Conversa de fixture. Pendente exige visibilidade e registro de pendência, como a rota faz. */
  async function conversation(opts: {
    status: 'fila' | 'em_atendimento' | 'pendente';
    assigned?: string | null;
    visibility?: 'agente' | 'publica';
    channel?: string;
    queue?: string;
    note?: string | null;
    inboundHoursAgo?: number | null;
  }): Promise<string> {
    const orgId = orgA;
    const cid = await contact(orgId);
    const assigned = opts.status === 'fila' ? null : (opts.assigned ?? null);
    const r = await admin.query(
      `INSERT INTO conversations(organization_id, contact_id, channel_id, queue_id, status, assigned_user_id, accepted_at, pending_visibility)
       VALUES($1, $2, $3, $4, $5, $6, CASE WHEN $5 = 'fila' THEN NULL ELSE now() END, $7)
       RETURNING id`,
      [orgId, cid, opts.channel ?? canalC1, opts.queue ?? queueC1, opts.status, assigned, opts.status === 'pendente' ? opts.visibility : null]);
    const id = r.rows[0].id as string;
    if (opts.status === 'pendente') {
      await admin.query(
        `INSERT INTO conversation_pendencies(organization_id, conversation_id, visibility, note, created_by_user_id)
         VALUES($1, $2, $3, $4, $5)`, [orgId, id, opts.visibility, opts.note ?? null, assigned]);
    }
    if (opts.inboundHoursAgo !== null && opts.inboundHoursAgo !== undefined) {
      await admin.query(
        `INSERT INTO messages(organization_id, conversation_id, direction, body, created_at)
         VALUES($1, $2, 'entrada', 'Mensagem sintética de entrada', now() - ($3::int * interval '1 hour'))`,
        [orgId, id, opts.inboundHoursAgo]);
    }
    return id;
  }

  async function api(actor: Actor | null, method: string, url: string, payload?: unknown) {
    return app.inject({
      method: method as any,
      url,
      cookies: actor ? { ds_session: actor.cookie } : undefined,
      payload: (payload ?? (method === 'GET' ? undefined : {})) as any,
    });
  }

  async function row(id: string) {
    return (await admin.query(
      `SELECT status, version, assigned_user_id, accepted_at, pending_visibility FROM conversations WHERE id = $1`, [id])).rows[0];
  }

  async function count(sql: string, params: unknown[] = []): Promise<number> {
    return Number((await admin.query(sql, params)).rows[0].n);
  }

  async function sideEffects(id: string) {
    const st = await row(id);
    return {
      status: st.status,
      version: st.version,
      assigned: st.assigned_user_id,
      messages: await count('SELECT count(*) AS n FROM messages WHERE conversation_id = $1', [id]),
      events: await count('SELECT count(*) AS n FROM conversation_events WHERE conversation_id = $1', [id]),
      audit: await count('SELECT count(*) AS n FROM audit_events WHERE object_id = $1', [id]),
    };
  }

  async function pendingList(actor: Actor, query = ''): Promise<{ id: string; windowOpen: boolean; visibility: string }[]> {
    const res = await api(actor, 'GET', `/api/conversations/pendentes${query}`);
    assert.equal(res.statusCode, 200, res.body);
    return res.json().items;
  }

  before(async () => {
    pool = new pg.Pool({ connectionString: process.env.DATABASE_APP_URL });
    admin = new pg.Pool({ connectionString: process.env.DATABASE_URL });
    const logStream = new Writable({ write(chunk, _enc, cb) { logs += chunk.toString(); cb(); } });
    app = await buildApp(cfg, pool, latestMigrationVersion(), await hashPassword('dummy-login-password'), logStream);

    const stamp = Date.now().toString(36) + Math.floor(Math.random() * 1000).toString(36);
    orgA = await makeOrg(`conv12-a-${stamp}`);
    orgB = await makeOrg(`conv12-b-${stamp}`);

    canalC1 = (await admin.query(`INSERT INTO channels(organization_id, name, kind) VALUES($1, 'Canal Sintético C1', 'simulado') RETURNING id`, [orgA])).rows[0].id;
    canalC2 = (await admin.query(`INSERT INTO channels(organization_id, name, kind) VALUES($1, 'Canal Sintético C2', 'simulado') RETURNING id`, [orgA])).rows[0].id;
    queueC1 = (await admin.query(`INSERT INTO queues(organization_id, channel_id, name, kind) VALUES($1, $2, 'Entrada Sintética C1', 'entrada') RETURNING id`, [orgA, canalC1])).rows[0].id;
    queueC2 = (await admin.query(`INSERT INTO queues(organization_id, channel_id, name, kind) VALUES($1, $2, 'Entrada Sintética C2', 'entrada') RETURNING id`, [orgA, canalC2])).rows[0].id;

    const pAgente = await customProfile(orgA, 'Agente CONV-12', 'scope', ['conv.view', 'conv.transfer', 'conv.accept', 'conv.message', 'conv.simulate', 'contact.read']);
    const pMinha = await customProfile(orgA, 'Só minhas CONV-12', 'mine', ['conv.view', 'conv.transfer', 'conv.accept', 'contact.read']);
    const pSemTransfer = await customProfile(orgA, 'Sem transferir CONV-12', 'scope', ['conv.view', 'conv.accept', 'contact.read']);

    const uMaster = await makeUser(orgA, await profileId(orgA, 'Master'), 'master');
    const uA = await makeUser(orgA, pAgente, 'agenteA');
    const uB = await makeUser(orgA, pAgente, 'agenteB');
    const uMinha = await makeUser(orgA, pMinha, 'minha');
    const uSem = await makeUser(orgA, pSemTransfer, 'semtransfer');
    const uC2 = await makeUser(orgA, pAgente, 'so-c2');
    const uMasterB = await makeUser(orgB, await customProfile(orgB, 'Visão total CONV-12 B', 'all', ['conv.view', 'conv.transfer', 'conv.simulate']), 'masterb');
    const pVisaoTotal = await customProfile(orgA, 'Visão total CONV-12', 'all', ['conv.view', 'conv.transfer', 'conv.accept', 'contact.read']);
    const uVisaoTotal = await makeUser(orgA, pVisaoTotal, 'visaototal');
    const uVisaoTotal2 = await makeUser(orgA, pVisaoTotal, 'visaototal2');

    const grant = async (userId: string, channels: string[], queues: string[]) => {
      for (const ch of channels) await admin.query('INSERT INTO user_channels(organization_id, user_id, channel_id) VALUES($1,$2,$3)', [orgA, userId, ch]);
      for (const q of queues) await admin.query('INSERT INTO user_queues(organization_id, user_id, queue_id) VALUES($1,$2,$3)', [orgA, userId, q]);
    };
    await grant(uMaster, [canalC1, canalC2], [queueC1, queueC2]);
    await grant(uA, [canalC1], [queueC1]);
    await grant(uB, [canalC1], [queueC1]);
    await grant(uMinha, [canalC1], [queueC1]);
    await grant(uSem, [canalC1], [queueC1]);
    await grant(uC2, [canalC2], [queueC2]);
    await grant(uVisaoTotal, [canalC1, canalC2], [queueC1, queueC2]);
    await grant(uVisaoTotal2, [canalC1, canalC2], [queueC1, queueC2]);

    master = await actorFor(`conv12-a-${stamp}`, orgA, uMaster, 'master');
    agenteA = await actorFor(`conv12-a-${stamp}`, orgA, uA, 'agenteA');
    agenteB = await actorFor(`conv12-a-${stamp}`, orgA, uB, 'agenteB');
    minha = await actorFor(`conv12-a-${stamp}`, orgA, uMinha, 'minha');
    semTransfer = await actorFor(`conv12-a-${stamp}`, orgA, uSem, 'semtransfer');
    canalC2Only = await actorFor(`conv12-a-${stamp}`, orgA, uC2, 'so-c2');
    visaoTotal = await actorFor(`conv12-a-${stamp}`, orgA, uVisaoTotal, 'visaototal');
    visaoTotal2 = await actorFor(`conv12-a-${stamp}`, orgA, uVisaoTotal2, 'visaototal2');
    masterB = await actorFor(`conv12-b-${stamp}`, orgB, uMasterB, 'masterb');
  });

  after(async () => {
    await app?.close();
    await pool?.end();
    await admin?.end();
  });

  it('0054 · schema, RLS e grants: pendente no status, pendência com RLS, sem DELETE, UPDATE só em resolução', async () => {
    const st = await admin.query(`SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conname = 'conversations_status_check'`);
    assert.match(st.rows[0].def, /pendente/);
    const rls = await count(`SELECT count(*) AS n FROM pg_class WHERE relname = 'conversation_pendencies' AND relrowsecurity`);
    assert.equal(rls, 1, 'RLS ativa em conversation_pendencies');
    const del = await admin.query(`SELECT has_table_privilege('doctorsale_app', 'public.conversation_pendencies', 'DELETE') AS ok`);
    assert.equal(del.rows[0].ok, false, 'sem DELETE para o papel de runtime');
    const upd = await admin.query(`SELECT has_column_privilege('doctorsale_app', 'public.conversation_pendencies', 'visibility', 'UPDATE') AS ok`);
    assert.equal(upd.rows[0].ok, false, 'visibilidade não é editável pelo runtime');
    const updRes = await admin.query(`SELECT has_column_privilege('doctorsale_app', 'public.conversation_pendencies', 'resolved_at', 'UPDATE') AS ok`);
    assert.equal(updRes.rows[0].ok, true);
    const kinds = await admin.query(`SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conname = 'conversation_events_kind_check'`);
    assert.match(kinds.rows[0].def, /'pendente'/);
    assert.match(kinds.rows[0].def, /'retomada'/);
    // Estado inválido é recusado pelo banco: pendente sem responsável.
    const cid = await contact(orgA);
    await assert.rejects(admin.query(
      `INSERT INTO conversations(organization_id, contact_id, channel_id, queue_id, status, pending_visibility, accepted_at)
       VALUES($1,$2,$3,$4,'pendente','agente', now())`, [orgA, cid, canalC1, queueC1]), /conversations_state_close_in_queue/);
    // Visibilidade fora de pendente é recusada.
    const cid2 = await contact(orgA);
    await assert.rejects(admin.query(
      `INSERT INTO conversations(organization_id, contact_id, channel_id, queue_id, status, pending_visibility)
       VALUES($1,$2,$3,$4,'fila','publica')`, [orgA, cid2, canalC1, queueC1]), /conversations_pending_state_check/);
    // Observação acima do limite é recusada pelo banco.
    const cv = await conversation({ status: 'em_atendimento', assigned: agenteA.userId });
    await assert.rejects(admin.query(
      `INSERT INTO conversation_pendencies(organization_id, conversation_id, visibility, note, created_by_user_id)
       VALUES($1,$2,'agente',$3,$4)`, [orgA, cv, 'x'.repeat(PENDING_NOTE_MAX + 1), agenteA.userId]), /conversation_pendencies_note_check/);
  });

  it('envio · autorização, estado e validação: 403 sem conv.transfer, 409 de quem não é o responsável, 400 de entrada', async () => {
    const id = await conversation({ status: 'em_atendimento', assigned: agenteA.userId, inboundHoursAgo: 1 });
    const semPerm = await api(semTransfer, 'POST', `/api/conversations/${id}/pending`, { visibility: 'publica' });
    assert.equal(semPerm.statusCode, 403);
    const outro = await api(agenteB, 'POST', `/api/conversations/${id}/pending`, { visibility: 'publica' });
    assert.equal(outro.statusCode, 404, 'agente sem visão do responsável não enxerga a conversa');
    const semVis = await api(agenteA, 'POST', `/api/conversations/${id}/pending`, { visibility: 'tudo' });
    assert.equal(semVis.statusCode, 400);
    const longa = await api(agenteA, 'POST', `/api/conversations/${id}/pending`, { visibility: 'agente', note: 'z'.repeat(PENDING_NOTE_MAX + 1) });
    assert.equal(longa.statusCode, 400);
    assert.ok(!longa.body.includes('zzzz'), 'erro não ecoa a observação');
    assert.equal((await row(id)).status, 'em_atendimento', 'nada gravado com entrada inválida');
    // Observação exatamente no limite é aceita; a rota envia e a conversa muda de estado.
    const ok = await api(agenteA, 'POST', `/api/conversations/${id}/pending`, { visibility: 'publica', note: 'a'.repeat(PENDING_NOTE_MAX) });
    assert.equal(ok.statusCode, 200, ok.body);
    assert.equal(ok.json().status, 'pendente');
    assert.equal((await row(id)).status, 'pendente');
    // Segundo envio da mesma conversa: já não está em atendimento.
    const de2 = await api(agenteA, 'POST', `/api/conversations/${id}/pending`, { visibility: 'agente' });
    assert.equal(de2.statusCode, 409);
    assert.equal(parsePendingNote('   '), null, 'observação só com espaços vira ausência');
    assert.throws(() => parsePendingNote(12), /Observação inválida/);
  });

  it('visibilidade "Do agente": só o remetente lista, abre e retoma; Master e visão ampla não veem', async () => {
    const id = await conversation({ status: 'pendente', assigned: agenteA.userId, visibility: 'agente', note: null, inboundHoursAgo: 2 });
    const mine = await pendingList(agenteA, '?scope=meus&kind=agente');
    assert.ok(mine.some((i) => i.id === id), 'remetente vê a própria pendência');
    assert.ok(!(await pendingList(agenteB)).some((i) => i.id === id), 'outro agente não lista');
    assert.ok(!(await pendingList(master)).some((i) => i.id === id), 'Master não lista pendência Do agente de outro');
    assert.equal((await api(agenteB, 'GET', `/api/conversations/${id}`)).statusCode, 404);
    assert.equal((await api(master, 'GET', `/api/conversations/${id}`)).statusCode, 404);
    assert.equal((await api(agenteB, 'POST', `/api/conversations/${id}/resume`)).statusCode, 404);
    // Master recebe conv.transfer por padrão desde 0055; mesmo assim, a pendência "Do agente" alheia fica invisível (404).
    assert.equal((await api(master, 'POST', `/api/conversations/${id}/resume`)).statusCode, 404, 'Master tem conv.transfer (0055), mas não vê pendência Do agente alheia');
    assert.equal((await api(visaoTotal, 'POST', `/api/conversations/${id}/resume`)).statusCode, 404, 'visão total não retoma pendência Do agente alheia');
    assert.equal((await api(visaoTotal, 'GET', `/api/conversations/${id}`)).statusCode, 404, 'visão total não abre pendência Do agente alheia');
    assert.equal((await row(id)).status, 'pendente', 'estranhos não mudam a pendência');
    const det = await api(agenteA, 'GET', `/api/conversations/${id}`);
    assert.equal(det.statusCode, 200);
    assert.equal(det.json().status, 'pendente');
    assert.equal(det.json().pendency.visibility, 'agente');
    assert.equal(det.json().pendency.windowOpen, true);
  });

  it('visibilidade "Pública": agentes da fila e canal veem e retomam; visão "Só minhas", outro canal e tenant B não', async () => {
    const id = await conversation({ status: 'pendente', assigned: agenteA.userId, visibility: 'publica', inboundHoursAgo: 2 });
    assert.ok((await pendingList(agenteB, '?kind=publicas')).some((i) => i.id === id), 'agente da fila lista');
    assert.equal((await api(agenteB, 'GET', `/api/conversations/${id}`)).statusCode, 200, 'agente da fila abre');
    assert.ok(!(await pendingList(minha)).some((i) => i.id === id), 'visão "Só minhas" não recebe pública de outro');
    assert.equal((await api(canalC2Only, 'GET', `/api/conversations/${id}`)).statusCode, 404, 'outro canal não enxerga');
    assert.equal((await api(masterB, 'GET', `/api/conversations/${id}`)).statusCode, 404, 'outro tenant não enxerga');
    assert.equal((await api(masterB, 'POST', `/api/conversations/${id}/resume`)).statusCode, 404, 'tenant B não retoma');
    assert.equal((await api(canalC2Only, 'POST', `/api/conversations/${id}/resume`)).statusCode, 404);
    const filtros = await pendingList(master, '?kind=agente');
    assert.ok(!filtros.some((i) => i.id === id), 'filtro Do agente não mostra pública');
    assert.equal((await api(master, 'GET', '/api/conversations/pendentes?scope=x')).statusCode, 400);
    assert.equal((await api(master, 'GET', '/api/conversations/pendentes?kind=x')).statusCode, 400);
  });

  it('janela 24 h fechada: retomada bloqueada com gate claro, sem mensagem criada e pendência intacta', async () => {
    const id = await conversation({ status: 'pendente', assigned: agenteA.userId, visibility: 'publica', inboundHoursAgo: 30 });
    const msgsAntes = await count('SELECT count(*) AS n FROM messages WHERE conversation_id = $1', [id]);
    const det = await api(agenteB, 'GET', `/api/conversations/${id}`);
    assert.equal(det.json().pendency.windowOpen, false, 'detalhe informa janela fechada');
    const res = await api(agenteB, 'POST', `/api/conversations/${id}/resume`);
    assert.equal(res.statusCode, 409);
    assert.equal(res.json().error.code, 'window_closed');
    assert.match(res.json().error.message, /Nenhuma mensagem ou template foi criado/);
    assert.equal((await row(id)).status, 'pendente');
    assert.equal(await count('SELECT count(*) AS n FROM messages WHERE conversation_id = $1', [id]), msgsAntes, 'nenhuma mensagem criada');
    const sem = await conversation({ status: 'pendente', assigned: agenteA.userId, visibility: 'agente', inboundHoursAgo: null });
    assert.equal((await api(agenteA, 'POST', `/api/conversations/${sem}/resume`)).json().error.code, 'window_closed', 'sem entrada nas 24 h também fecha');
  });

  it('retomada com janela aberta: em_atendimento com retomador responsável, pendência resolvida, observação apagada e timeline sem conteúdo', async () => {
    const id = await conversation({ status: 'pendente', assigned: agenteA.userId, visibility: 'publica', note: NOTE_MARK, inboundHoursAgo: 3 });
    const res = await api(agenteB, 'POST', `/api/conversations/${id}/resume`);
    assert.equal(res.statusCode, 200, res.body);
    assert.equal(res.json().status, 'em_atendimento');
    const r = await row(id);
    assert.equal(r.status, 'em_atendimento');
    assert.equal(r.assigned_user_id, agenteB.userId, 'retomador é o responsável');
    assert.equal(r.pending_visibility, null);
    const pen = (await admin.query('SELECT resolved_at, resolved_by_user_id, note FROM conversation_pendencies WHERE conversation_id = $1', [id])).rows[0];
    assert.ok(pen.resolved_at);
    assert.equal(pen.resolved_by_user_id, agenteB.userId);
    assert.equal(pen.note, null, 'observação apagada na retomada');
    const ev = (await admin.query(`SELECT kind, label FROM conversation_events WHERE conversation_id = $1 AND kind = 'retomada'`, [id])).rows;
    assert.equal(ev.length, 1);
    assert.equal(ev[0].label, 'Retomada da pendência');
    assert.ok(!ev[0].label.includes(NOTE_MARK));
    // Depois da retomada a conversa segue as regras normais de atendimento.
    assert.equal((await api(agenteB, 'GET', `/api/conversations/${id}`)).json().assignedToMe, true);
    assert.equal((await api(agenteB, 'POST', `/api/conversations/${id}/resume`)).statusCode, 409, 'retomar de novo não passa');
  });

  it('corrida: duas retomadas concorrentes de pendência pública → uma vence (200) e a outra recebe conflito (409)', async () => {
    const id = await conversation({ status: 'pendente', assigned: agenteA.userId, visibility: 'publica', inboundHoursAgo: 1 });
    const [r1, r2] = await Promise.all([
      api(visaoTotal, 'POST', `/api/conversations/${id}/resume`),
      api(visaoTotal2, 'POST', `/api/conversations/${id}/resume`),
    ]);
    const codes = [r1.statusCode, r2.statusCode].sort();
    assert.deepEqual(codes, [200, 409], `esperado um vencedor e um conflito: ${codes.join(',')}`);
    const loser = r1.statusCode === 409 ? r1 : r2;
    assert.equal(loser.json().error.code, 'conversation_not_available');
    const winner = await row(id);
    assert.equal(winner.status, 'em_atendimento');
    assert.ok([visaoTotal.userId, visaoTotal2.userId].includes(winner.assigned_user_id), 'um único retomador');
    assert.equal(await count(`SELECT count(*) AS n FROM conversation_events WHERE conversation_id = $1 AND kind = 'retomada'`, [id]), 1, 'um só evento de retomada');
  });

  it('DSB-01 · regressão: metrics.pending conta só status fila; pendente não entra no contador', async () => {
    const period = `from=${encodeURIComponent(new Date(Date.now() - 86400000).toISOString())}&to=${encodeURIComponent(new Date(Date.now() + 86400000).toISOString())}`;
    const pendingOf = async () => {
      const res = await api(master, 'GET', `/api/dashboards/attendance?${period}`);
      assert.equal(res.statusCode, 200, res.body);
      return res.json().metrics.pending as number;
    };
    const base = await pendingOf();
    await conversation({ status: 'pendente', assigned: agenteA.userId, visibility: 'publica', inboundHoursAgo: 1 });
    assert.equal(await pendingOf(), base, 'pendente não aumenta DSB-01');
    await conversation({ status: 'fila' });
    assert.equal(await pendingOf(), base + 1, 'fila continua contando');
  });

  it('CONV-05 · enquanto houver pendente, o mesmo contato não ganha segundo protocolo aberto', async () => {
    const cid = await contact(orgA);
    await admin.query(
      `INSERT INTO conversations(organization_id, contact_id, channel_id, queue_id, status, assigned_user_id, accepted_at, pending_visibility)
       VALUES($1,$2,$3,$4,'pendente',$5, now(), 'publica')`, [orgA, cid, canalC1, queueC1, agenteA.userId]);
    await admin.query(`INSERT INTO conversation_pendencies(organization_id, conversation_id, visibility, created_by_user_id)
       SELECT organization_id, id, 'publica', assigned_user_id FROM conversations WHERE contact_id = $1`, [cid]);
    await assert.rejects(admin.query(
      `INSERT INTO conversations(organization_id, contact_id, channel_id, queue_id, status) VALUES($1,$2,$3,$4,'fila')`,
      [orgA, cid, canalC1, queueC1]), /conversations_one_open_per_contact/);
  });

  it('privacidade · observação ausente de logs, auditoria e linha do tempo; resposta só a quem vê a conversa', async () => {
    const id = await conversation({ status: 'em_atendimento', assigned: agenteA.userId, inboundHoursAgo: 1 });
    const envio = await api(agenteA, 'POST', `/api/conversations/${id}/pending`, { visibility: 'agente', note: `  ${NOTE_MARK}  ` });
    assert.equal(envio.statusCode, 200, envio.body);
    // A observação é guardada apenas na pendência (dado de negócio), nunca em auditoria, linha do tempo ou log.
    const audit = await count(`SELECT count(*) AS n FROM audit_events WHERE detail::text LIKE $1`, [`%${NOTE_MARK}%`]);
    assert.equal(audit, 0, 'auditoria não contém a observação');
    const ev = await count(`SELECT count(*) AS n FROM conversation_events WHERE label LIKE $1`, [`%${NOTE_MARK}%`]);
    assert.equal(ev, 0, 'linha do tempo não contém a observação');
    assert.ok(!logs.includes(NOTE_MARK), 'logs não contêm a observação');
    const det = await api(agenteA, 'GET', `/api/conversations/${id}`);
    assert.equal(det.json().pendency.note, NOTE_MARK.trim(), 'remetente vê a própria observação na pendência');
    assert.equal((await api(agenteB, 'GET', `/api/conversations/${id}`)).statusCode, 404, 'quem não vê a conversa não recebe a observação');
    const ev2 = await admin.query(`SELECT kind, label FROM conversation_events WHERE conversation_id = $1 AND kind = 'pendente'`, [id]);
    assert.equal(ev2.rows[0].label, 'Enviada para pendentes');
  });

  it('isolamento de contexto: observação só aparece para o remetente; Master e outro agente não a recebem na lista', async () => {
    const id = await conversation({ status: 'pendente', assigned: agenteA.userId, visibility: 'agente', note: NOTE_MARK, inboundHoursAgo: 1 });
    assert.ok(!(await pendingList(master, '?kind=agente')).some((i) => i.id === id), 'Master não lista pendência Do agente');
    assert.ok(!(await pendingList(agenteB)).some((i) => i.id === id), 'outro agente não lista pendência Do agente');
    const doRemetente = (await pendingList(agenteA, '?scope=meus')).find((i) => i.id === id) as { note?: string | null } | undefined;
    assert.ok(doRemetente, 'remetente lista a própria pendência');
    assert.equal(doRemetente?.note, NOTE_MARK, 'remetente recebe a observação dele');
  });

  // Corrida determinística (B2). Perdedor: agenteB (visão scope). Vencedor: visaoTotal (visão all).
  // Ordem 1: o perdedor passa a leitura de autorização com a conversa ainda pendente e fica bloqueado no FOR UPDATE;
  //   o vencedor commita (mesmas gravações da rota /resume) e, ao liberar o bloqueio, o perdedor vê "em atendimento".
  // Ordem 2: o vencedor commita pela rota real antes da chegada do perdedor; a visibilidade atual já não o inclui.
  type Resp = Awaited<ReturnType<typeof api>>;
  // Detecção: sessão do papel da aplicação aguardando bloqueio (pg_locks, visível ao papel dono). O texto da query
  // não serve de critério: pg_stat_activity mostra "<insufficient privilege>" para sessões de outro papel.
  const appUser = decodeURIComponent(new URL(process.env.DATABASE_APP_URL ?? 'postgres://invalid/').username);
  async function esperarBloqueioDoPerdedor(): Promise<void> {
    const limite = Date.now() + 10_000;
    for (;;) {
      const n = await count(`SELECT count(*)::int AS n FROM pg_locks l
         JOIN pg_stat_activity a ON a.pid = l.pid
         WHERE NOT l.granted AND a.datname = current_database() AND a.usename = $1`, [appUser]);
      if (n > 0) return;
      if (Date.now() > limite) throw new Error('perdedor não chegou ao bloqueio dentro de 10 s');
      await new Promise((r) => setTimeout(r, 25));
    }
  }
  async function corridaOrdemPerdedorAntesDoCommit(perdedor: Actor, id: string, vencedorId: string): Promise<Resp> {
    const segurando = await admin.connect();
    try {
      await segurando.query('BEGIN');
      await segurando.query('SELECT id FROM public.conversations WHERE id = $1 FOR UPDATE', [id]);
      const pedidoPerdedor = api(perdedor, 'POST', `/api/conversations/${id}/resume`);
      await esperarBloqueioDoPerdedor();
      // Mesmas gravações da retomada vencedora (rota /resume), commitadas antes de o perdedor liberar o bloqueio.
      await segurando.query(
        `UPDATE public.conversations SET status = 'em_atendimento', assigned_user_id = $2, pending_visibility = NULL,
                updated_at = now(), version = version + 1 WHERE id = $1`, [id, vencedorId]);
      await segurando.query(
        `UPDATE public.conversation_pendencies SET resolved_at = now(), resolved_by_user_id = $2, note = NULL
          WHERE conversation_id = $1 AND resolved_at IS NULL`, [id, vencedorId]);
      await segurando.query('COMMIT');
      return await pedidoPerdedor;
    } catch (err) {
      await segurando.query('ROLLBACK').catch(() => undefined);
      throw err;
    } finally {
      segurando.release();
    }
  }
  function afirmarPerdedor409(res: Resp, vencedorId: string): void {
    assert.equal(res.statusCode, 409, `perdedor deve receber 409, recebeu ${res.statusCode}`);
    assert.equal(res.json().error.code, 'conversation_not_available');
    // Sem vazamento: o corpo do erro não identifica o retomador nem traz a observação.
    assert.ok(!res.body.includes(vencedorId), 'corpo do 409 não identifica o retomador');
    assert.ok(!res.body.includes(NOTE_MARK), 'corpo do 409 sem observação');
  }

  it('B2 · corrida, ordem 1 (perdedor lê antes do commit do vencedor): perdedor com visão scope recebe 409', async () => {
    const id = await conversation({ status: 'pendente', assigned: agenteA.userId, visibility: 'publica', inboundHoursAgo: 1 });
    const perdedor = await corridaOrdemPerdedorAntesDoCommit(agenteB, id, visaoTotal.userId);
    afirmarPerdedor409(perdedor, visaoTotal.userId);
    const st = await row(id);
    assert.equal(st.status, 'em_atendimento');
    assert.equal(st.assigned_user_id, visaoTotal.userId, 'único retomador: o vencedor');
    assert.equal(await count(`SELECT count(*) AS n FROM conversation_events WHERE conversation_id = $1 AND kind = 'retomada'`, [id]), 0,
      'o perdedor não grava evento de retomada');
  });

  it('B2 · corrida, ordem 2 (vencedor commita antes da leitura do perdedor): perdedor com visão scope recebe 409, não 404', async () => {
    const id = await conversation({ status: 'pendente', assigned: agenteA.userId, visibility: 'publica', inboundHoursAgo: 1 });
    const vencedor = await api(visaoTotal, 'POST', `/api/conversations/${id}/resume`);
    assert.equal(vencedor.statusCode, 200, vencedor.body);
    const perdedor = await api(agenteB, 'POST', `/api/conversations/${id}/resume`);
    afirmarPerdedor409(perdedor, visaoTotal.userId);
    assert.equal((await row(id)).assigned_user_id, visaoTotal.userId);
  });

  it('B2 · sem vazamento: quem não enxergava o protocolo recebe 404 nas duas ordens (canal e visão mine)', async () => {
    // Ordem 2 (commit antes da leitura): canal C2 e visão "Só minhas" não enxergaram a pendência pública de agenteA.
    const depois = await conversation({ status: 'pendente', assigned: agenteA.userId, visibility: 'publica', inboundHoursAgo: 1 });
    assert.equal((await api(visaoTotal, 'POST', `/api/conversations/${depois}/resume`)).statusCode, 200);
    assert.equal((await api(canalC2Only, 'POST', `/api/conversations/${depois}/resume`)).statusCode, 404, 'outro canal: 404 após commit');
    assert.equal((await api(minha, 'POST', `/api/conversations/${depois}/resume`)).statusCode, 404, 'visão mine, não remetente: 404 após commit');
    // Ordem 1 (perdedor lê antes do commit): quem não enxergava não passa da leitura e recebe 404.
    const antes = await conversation({ status: 'pendente', assigned: agenteA.userId, visibility: 'publica', inboundHoursAgo: 1 });
    assert.equal((await api(canalC2Only, 'POST', `/api/conversations/${antes}/resume`)).statusCode, 404, 'outro canal: 404 antes do commit');
    assert.equal((await api(minha, 'POST', `/api/conversations/${antes}/resume`)).statusCode, 404, 'visão mine, não remetente: 404 antes do commit');
    assert.equal((await row(antes)).status, 'pendente', 'nenhum acesso indevido altera a pendência');
  });

  it('B2 · pendência atual não vaza: nova pendência "Do agente" de outro agente responde 404, não 409', async () => {
    // Pendência resolvida antes (visível a agenteB) e depois uma nova pendência privada de agenteA.
    const id = await conversation({ status: 'pendente', assigned: agenteA.userId, visibility: 'publica', inboundHoursAgo: 1 });
    assert.equal((await api(visaoTotal, 'POST', `/api/conversations/${id}/resume`)).statusCode, 200);
    await admin.query(`UPDATE conversations SET status = 'pendente', assigned_user_id = $2, pending_visibility = 'agente' WHERE id = $1`,
      [id, agenteA.userId]);
    await admin.query(`INSERT INTO conversation_pendencies(organization_id, conversation_id, visibility, created_by_user_id)
      VALUES($1, $2, 'agente', $3)`, [orgA, id, agenteA.userId]);
    const res = await api(agenteB, 'POST', `/api/conversations/${id}/resume`);
    assert.equal(res.statusCode, 404, 'pendência atual "Do agente" de outro agente: 404, não 409');
    assert.equal((await row(id)).status, 'pendente');
  });

  it('B3 (entrada em pendente): simulated-reply em pendente anexa a mensagem sem mudar estado', async () => {
    // Nota: Este teste requer simulatedChannel = true (cfg.simulatedChannel). Configurado para true no ambiente de teste.
    // Se cfg.simulatedChannel for false, o endpoint retorna 404 e o teste é pulado.
    if (!cfg.simulatedChannel) {
      console.log('SKIP: B3 requer simulatedChannel = true (não configurado neste ambiente)');
      return;
    }
    const id = await conversation({ status: 'pendente', assigned: agenteA.userId, visibility: 'publica', inboundHoursAgo: 1 });
    const beforeStatus = (await row(id)).status;
    assert.equal(beforeStatus, 'pendente', 'conversa começa em pendente');
    // Simulated reply em pendente deve funcionar e apenas adicionar uma mensagem (contrato §7)
    const res = await api(agenteA, 'POST', `/api/conversations/${id}/simulated-reply`, { body: 'Entrada simulada' });
    assert.equal(res.statusCode, 201, `entrada em pendente deveria retornar 201, retornou ${res.statusCode}: ${res.body}`);
    const afterStatus = (await row(id)).status;
    assert.equal(afterStatus, 'pendente', 'estado não muda após entrada');
    // Verificar que mensagem foi anexada
    const msgCount = await count(`SELECT count(*) AS n FROM messages WHERE conversation_id = $1 AND direction = 'entrada'`, [id]);
    assert.ok(msgCount > 0, 'entrada foi anexada');
  });

  it('A1 (risco): entrada com pendência privada de outro agente é recusada sem efeito colateral', async () => {
    const id = await conversation({ status: 'pendente', assigned: agenteA.userId, visibility: 'agente', inboundHoursAgo: 1 });
    const antes = await sideEffects(id);
    const res = await api(agenteB, 'POST', `/api/conversations/${id}/simulated-reply`, { body: 'Entrada' });
    assert.equal(res.statusCode, 409, `entrada em pendência privada de outro agente deve responder 409`);
    assert.equal(res.json().error.code, 'conversation_not_available');
    assert.deepEqual(await sideEffects(id), antes, 'recusa não anexa mensagem, evento nem auditoria e não muda estado');
  });

  it('A1 · regressão: 404 para cross-tenant, canal fora do permitido, oculta e visão none (sem revelar a pendência)', async () => {
    const id = await conversation({ status: 'pendente', assigned: agenteA.userId, visibility: 'agente', inboundHoursAgo: 1 });
    const antes = await sideEffects(id);
    const entrada = (a: Actor) => api(a, 'POST', `/api/conversations/${id}/simulated-reply`, { body: 'Entrada' });

    assert.equal((await entrada(masterB)).statusCode, 404, 'outro tenant recebe 404');
    assert.equal((await entrada(canalC2Only)).statusCode, 404, 'canal não permitido recebe 404');

    await admin.query('INSERT INTO conversation_hidden(organization_id, conversation_id, user_id) VALUES($1, $2, $3)', [orgA, id, agenteB.userId]);
    assert.equal((await entrada(agenteB)).statusCode, 404, 'conversa oculta para o ator recebe 404');
    await admin.query('DELETE FROM conversation_hidden WHERE conversation_id = $1 AND user_id = $2', [id, agenteB.userId]);

    const pNone = await customProfile(orgA, 'Sem visão CONV-12', 'none', ['conv.view', 'conv.simulate', 'contact.read']);
    const uNone = await makeUser(orgA, pNone, 'semvisao');
    await admin.query('INSERT INTO user_channels(organization_id, user_id, channel_id) VALUES($1,$2,$3)', [orgA, uNone, canalC1]);
    await admin.query('INSERT INTO user_queues(organization_id, user_id, queue_id) VALUES($1,$2,$3)', [orgA, uNone, queueC1]);
    const slugA = (await admin.query('SELECT slug FROM organizations WHERE id = $1', [orgA])).rows[0].slug;
    const semVisao = await actorFor(slugA, orgA, uNone, 'semvisao');
    assert.equal((await entrada(semVisao)).statusCode, 404, 'visão none recebe 404');

    assert.deepEqual(await sideEffects(id), antes, 'respostas 404 não têm efeito colateral');
  });
});
