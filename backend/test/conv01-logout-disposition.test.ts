/**
 * CONV-01 · destino das conversas abertas ao sair (API + PostgreSQL descartável).
 * Dados sintéticos apenas. Requer DATABASE_URL (privilegiado, fixtures e verificações) e DATABASE_APP_URL
 * (papel doctorsale_app, RLS e grants ativos). Sem as duas, o bloco é pulado.
 * Fonte: docs/product/recursos-e-configuracoes.md (CONV-01, CONV-12 como ausente), AGENTS.md (sem dados reais).
 * Cobertura: zero conversas sai direto; uma e muitas conversas exigem escolha (409 recuperável, sessão ativa);
 * 'manter' preserva atribuições; 'devolver_fila' move para fila atomicamente, preserva queue_id e audita por conversa;
 * repetição e logout concorrente não duplicam trilha; sessão adicional do mesmo usuário permanece ativa;
 * tenant isolado; falha antes do commit mantém sessão e conversas; destino de pendentes e valores inválidos são rejeitados.
 * Follow-up: devolver grava um evento 'logout_returned_to_queue' por conversa na linha do tempo (lida por supervisor
 * autenticado, com ator e rótulo genérico); manter não cria evento; rollback e tenant diferente não veem nem gravam evento.
 */
import { randomBytes } from 'node:crypto';
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { Writable } from 'node:stream';
import pg from 'pg';
import type { FastifyInstance } from 'fastify';
import { buildApp, type Principal } from '../src/app.js';
import type { AppConfig } from '../src/config.js';
import { latestMigrationVersion } from '../src/migrations.js';
import type { Permission } from '../src/permissions.js';
import { hashPassword, hashToken } from '../src/security.js';

const PASSWORD = `senha-${randomBytes(12).toString('hex')}`;
const cfg: AppConfig = {
  env: 'development', port: 3000, publicOrigin: 'http://127.0.0.1:18093',
  cookieSecure: false, sessionTtlHours: 8, simulatedChannel: false,
  loginThrottleKey: Buffer.alloc(32, 7),
  db: { host: 'db', port: 5432, database: 'doctorsale', user: 'postgres', password: 'qa-only' },
};

interface Actor { cookie: string; userId: string; orgId: string; slug: string; email: string; name: string }

describe('CONV-01 · destino das conversas abertas ao sair (API + PostgreSQL)', { skip: !(process.env.DATABASE_URL && process.env.DATABASE_APP_URL) && 'defina DATABASE_URL e DATABASE_APP_URL' }, () => {
  let app: FastifyInstance;
  let pool: pg.Pool;
  let admin: pg.Pool;
  let logs = '';
  let orgA = '';
  let orgB = '';
  let canal = '';
  let fila = '';
  let filaOutra = '';
  let slugA = '';
  let slugB = '';
  let contactSeq = 0;
  let userSeq = 0;
  let staleLogoutPrincipal: Principal | null = null;
  let revokeTransferBeforeLogoutHandler = false;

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

  async function makeAgent(orgId: string, slug: string, profileName = 'Agente'): Promise<Actor> {
    userSeq += 1;
    const profile = (await admin.query('SELECT id FROM access_profiles WHERE organization_id = $1 AND name = $2', [orgId, profileName])).rows[0].id;
    const email = `agente-${userSeq}-${orgId.slice(0, 8)}@test.local`;
    const r = await admin.query(
      `INSERT INTO users(organization_id, email_norm, full_name, password_hash, role, profile_id, status, created_at)
       VALUES($1, $2, $3, $4, 'agente', $5, 'ativo', now()) RETURNING id`,
      [orgId, email, `Agente Sintético ${userSeq}`, await hashPassword(PASSWORD), profile]);
    const userId = r.rows[0].id;
    await admin.query(`INSERT INTO agent_presence(organization_id, user_id, availability) VALUES($1, $2, 'available')`, [orgId, userId]);
    if (profileName !== 'Agente' && profileName !== 'Sem leitura CONV-01') {
      // Escopo sintético de supervisão: todos os canais e filas do próprio tenant (sem permissão nova).
      await admin.query('INSERT INTO user_channels(organization_id, user_id, channel_id) SELECT organization_id, $2, id FROM channels WHERE organization_id = $1', [orgId, userId]);
      await admin.query('INSERT INTO user_queues(organization_id, user_id, queue_id) SELECT organization_id, $2, id FROM queues WHERE organization_id = $1', [orgId, userId]);
    }
    return { cookie: await login(slug, email), userId, orgId, slug, email, name: `Agente Sintético ${userSeq}` };
  }

  async function conversation(orgId: string, queue: string, status: 'fila' | 'em_atendimento', assigned: string | null): Promise<string> {
    contactSeq += 1;
    const phone = `5511966${String(100000 + contactSeq + Math.floor(Math.random() * 800000)).padStart(6, '0')}`;
    const cid = (await admin.query(
      `INSERT INTO contacts(organization_id, full_name, phone_digits, email_norm, status, relationship, category)
       VALUES($1, $2, $3, NULL, 'Ativo', 'Cliente', 'Cliente') RETURNING id`,
      [orgId, `Contato Sintético ${contactSeq}`, phone])).rows[0].id;
    const r = await admin.query(
      `INSERT INTO conversations(organization_id, contact_id, channel_id, queue_id, status, assigned_user_id, accepted_at)
       VALUES($1, $2, $3, $4, $5, $6, CASE WHEN $7 = 'em_atendimento' THEN now() END) RETURNING id`,
      [orgId, cid, canal, queue, status, assigned, status]);
    return r.rows[0].id;
  }

  async function me(cookie: string): Promise<number> {
    return (await app.inject({ method: 'GET', url: '/api/me', cookies: { ds_session: cookie } })).statusCode;
  }

  async function logout(cookie: string, body?: unknown) {
    return app.inject({ method: 'POST', url: '/api/auth/logout', cookies: { ds_session: cookie }, payload: (body ?? {}) as any });
  }

  async function convRow(id: string) {
    return (await admin.query('SELECT status, assigned_user_id, queue_id, version, accepted_at FROM conversations WHERE id = $1', [id])).rows[0];
  }

  async function returnedAudits(orgId: string, ids: string[]): Promise<number> {
    return (await admin.query(
      `SELECT count(*)::int AS n FROM audit_events WHERE organization_id = $1 AND action = 'conversation_returned_to_queue' AND object_id = ANY($2::text[])`,
      [orgId, ids])).rows[0].n;
  }

  async function timeline(cookie: string, id: string) {
    return app.inject({ method: 'GET', url: `/api/conversations/${id}/timeline`, cookies: { ds_session: cookie } });
  }

  async function returnEvents(ids: string[]): Promise<number> {
    return (await admin.query(
      `SELECT count(*)::int AS n FROM conversation_events WHERE kind = 'logout_returned_to_queue' AND conversation_id = ANY($1::uuid[])`,
      [ids])).rows[0].n;
  }

  before(async () => {
    pool = new pg.Pool({ connectionString: process.env.DATABASE_APP_URL });
    admin = new pg.Pool({ connectionString: process.env.DATABASE_URL });
    const logStream = new Writable({ write(chunk, _enc, cb) { logs += chunk.toString(); cb(); } });
    app = await buildApp(cfg, pool, latestMigrationVersion(), await hashPassword('dummy-login-password'), logStream);
    app.addHook('preHandler', async (req) => {
      const principal = staleLogoutPrincipal;
      if (req.url.split('?', 1)[0] !== '/api/auth/logout' || !revokeTransferBeforeLogoutHandler || !principal) return;
      req.principal = principal;
      revokeTransferBeforeLogoutHandler = false;
      await admin.query(
        `DELETE FROM public.access_profile_permissions WHERE organization_id=$1 AND profile_id=$2 AND permission='conv.transfer'`,
        [principal.orgId, principal.profile.id],
      );
    });

    const stamp = Date.now().toString(36) + Math.floor(Math.random() * 1000).toString(36);
    orgA = await makeOrg(`conv01-a-${stamp}`);
    orgB = await makeOrg(`conv01-b-${stamp}`);
    slugA = `conv01-a-${stamp}`;
    slugB = `conv01-b-${stamp}`;
    canal = (await admin.query(`INSERT INTO channels(organization_id, name, kind) VALUES($1, 'Canal Sintético', 'simulado') RETURNING id`, [orgA])).rows[0].id;
    fila = (await admin.query(`INSERT INTO queues(organization_id, channel_id, name, kind) VALUES($1, $2, 'Entrada Sintética', 'entrada') RETURNING id`, [orgA, canal])).rows[0].id;
    filaOutra = (await admin.query(`INSERT INTO queues(organization_id, channel_id, name, kind) VALUES($1, $2, 'Entrada Sintética 2', 'entrada') RETURNING id`, [orgA, canal])).rows[0].id;
    const canalB = (await admin.query(`INSERT INTO channels(organization_id, name, kind) VALUES($1, 'Canal Sintético B', 'simulado') RETURNING id`, [orgB])).rows[0].id;
    await admin.query(`INSERT INTO queues(organization_id, channel_id, name, kind) VALUES($1, $2, 'Entrada Sintética B', 'entrada')`, [orgB, canalB]);
  });

  after(async () => {
    await app?.close();
    await pool?.end();
    await admin?.end();
  });

  it('zero conversas abertas: logout sai direto e revoga a sessão', async () => {
    const a = await makeAgent(orgA, slugA);
    assert.equal(await me(a.cookie), 200);
    const r = await logout(a.cookie);
    assert.equal(r.statusCode, 204);
    assert.equal(await me(a.cookie), 401, 'sessão deve estar revogada');
    const pres = (await admin.query('SELECT availability FROM agent_presence WHERE user_id=$1', [a.userId])).rows[0].availability;
    assert.equal(pres, 'offline', 'sem outra sessão, presença vai a offline (regra anterior mantida)');
  });

  it('uma conversa sem escolha: 409 recuperável, sessão ativa, nada gravado; "manter" revoga e preserva atribuição', async () => {
    const a = await makeAgent(orgA, slugA);
    const c1 = await conversation(orgA, fila, 'em_atendimento', a.userId);
    const before1 = await convRow(c1);

    const first = await logout(a.cookie);
    assert.equal(first.statusCode, 409);
    const body = first.json() as any;
    assert.equal(body.error.code, 'logout_disposition_required');
    assert.equal(body.error.details.openConversations, 1);
    assert.deepEqual(body.error.details.options, ['manter', 'devolver_fila', 'pendentes']);
    assert.equal(await me(a.cookie), 200, 'sessão continua ativa após pedido sem escolha');
    assert.deepEqual(await convRow(c1), before1, 'nada alterado sem escolha');
    assert.equal(await returnEvents([c1]), 0, 'nenhum evento de linha do tempo em resposta 409');

    // Contagem enviada pelo browser não tem efeito: o servidor recalcula.
    const spoof = await logout(a.cookie, { openConversations: 0 });
    assert.equal(spoof.statusCode, 409, 'valor de contagem do cliente é ignorado');

    const kept = await logout(a.cookie, { disposition: 'manter' });
    assert.equal(kept.statusCode, 204);
    assert.equal(await me(a.cookie), 401);
    const after1 = await convRow(c1);
    assert.equal(after1.status, 'em_atendimento');
    assert.equal(after1.assigned_user_id, a.userId);
    const trail = (await admin.query(
      `SELECT detail->>'reason' AS reason, detail->>'count' AS count FROM audit_events WHERE organization_id=$1 AND action='logout' AND object_id=$2 ORDER BY created_at DESC LIMIT 1`,
      [orgA, a.userId])).rows[0];
    assert.equal(trail.reason, 'logout_manter');
    assert.equal(trail.count, '1');
    assert.equal(await returnEvents([c1]), 0, 'manter não cria evento na linha do tempo');
    const supervisor = await makeAgent(orgA, slugA, 'Supervisor');
    const tl = await timeline(supervisor.cookie, c1);
    assert.equal(tl.statusCode, 200);
    assert.equal((tl.json() as any).items.filter((i: any) => i.kind === 'logout_returned_to_queue').length, 0, 'linha do tempo sem devolução');
  });

  it('muitas conversas com "devolver à fila": todas vão para fila, sem responsável, queue_id preservado, auditoria por conversa', async () => {
    const a = await makeAgent(orgA, slugA);
    const other = await makeAgent(orgA, slugA);
    const sup = await makeAgent(orgA, slugA, 'Supervisor');
    const supB = await makeAgent(orgB, slugB, 'Supervisor');
    const mine = [
      await conversation(orgA, fila, 'em_atendimento', a.userId),
      await conversation(orgA, filaOutra, 'em_atendimento', a.userId),
      await conversation(orgA, fila, 'em_atendimento', a.userId),
    ];
    const notMine = await conversation(orgA, fila, 'em_atendimento', other.userId);
    const queued = await conversation(orgA, fila, 'fila', null);
    const before = await Promise.all(mine.map(convRow));

    const r = await logout(a.cookie, { disposition: 'devolver_fila' });
    assert.equal(r.statusCode, 204);
    assert.equal(await me(a.cookie), 401);
    for (const [i, id] of mine.entries()) {
      const row = await convRow(id);
      assert.equal(row.status, 'fila');
      assert.equal(row.assigned_user_id, null);
      assert.equal(row.queue_id, before[i].queue_id, 'queue_id preservado');
      assert.equal(row.version, before[i].version + 1);
      assert.ok(row.accepted_at, 'aceite anterior preservado');
    }
    assert.equal((await convRow(notMine)).assigned_user_id, other.userId, 'conversa de outro agente intocada');
    assert.equal((await convRow(queued)).status, 'fila', 'fila intocada');
    assert.equal(await returnedAudits(orgA, mine), 3, 'uma trilha por conversa devolvida');
    assert.equal(await returnEvents(mine), 3, 'um evento de linha do tempo por conversa devolvida');
    for (const id of mine) {
      const tl = await timeline(sup.cookie, id);
      assert.equal(tl.statusCode, 200, 'leitura autenticada da linha do tempo');
      const items = (tl.json() as any).items.filter((i: any) => i.kind === 'logout_returned_to_queue');
      assert.equal(items.length, 1, 'exatamente um evento visível por conversa');
      assert.equal(items[0].actorName, a.name, 'ator é o usuário que escolheu devolver');
      assert.equal(items[0].label, 'Devolvida à fila ao sair', 'rótulo genérico, sem conteúdo pessoal');
      assert.equal(await timeline(supB.cookie, id).then((r) => r.statusCode), 404, 'tenant diferente não vê a linha do tempo');
    }
    assert.equal(await me(other.cookie), 200, 'outro agente do mesmo tenant não é afetado');
  });

  it('repetição do mesmo destino (segunda sessão do agente, sem conversas restantes) não cria trilha nem atribuição extra', async () => {
    const a = await makeAgent(orgA, slugA);
    const second = await login(slugA, a.email);
    const c = await conversation(orgA, fila, 'em_atendimento', a.userId);
    const r1 = await logout(a.cookie, { disposition: 'devolver_fila' });
    assert.equal(r1.statusCode, 204);
    assert.equal(await returnedAudits(orgA, [c]), 1);
    // Segunda sessão repete o mesmo destino: o servidor já não encontra conversas atribuídas e só revoga a sessão.
    const r2 = await logout(second, { disposition: 'devolver_fila' });
    assert.equal(r2.statusCode, 204);
    assert.equal(await returnedAudits(orgA, [c]), 1, 'nenhuma trilha extra na repetição');
    assert.equal(await returnEvents([c]), 1, 'nenhum evento extra na repetição');
    const row = await convRow(c);
    assert.equal(row.status, 'fila');
    assert.equal(row.assigned_user_id, null, 'nenhuma atribuição contraditória');
    assert.equal(row.version, 2, 'versão incrementada uma única vez');
  });

  it('logout concorrente com a mesma sessão: um sai, o outro recebe 401 e nada é duplicado', async () => {
    const slug = slugA;
    const a = await makeAgent(orgA, slug);
    const ids = [
      await conversation(orgA, fila, 'em_atendimento', a.userId),
      await conversation(orgA, fila, 'em_atendimento', a.userId),
    ];
    const results = await Promise.all([
      logout(a.cookie, { disposition: 'devolver_fila' }),
      logout(a.cookie, { disposition: 'devolver_fila' }),
    ]);
    assert.deepEqual(results.map((r) => r.statusCode).sort(), [204, 401]);
    assert.equal(await returnedAudits(orgA, ids), 2, 'trilha de cada conversa gravada uma única vez');
    assert.equal(await returnEvents(ids), 2, 'um evento por conversa, sem duplicar no concorrente');
    for (const id of ids) {
      const row = await convRow(id);
      assert.equal(row.status, 'fila');
      assert.equal(row.assigned_user_id, null);
    }
  });

  it('sessão adicional do mesmo usuário permanece ativa; presença não cai enquanto ela existir', async () => {
    const slug = slugA;
    const a = await makeAgent(orgA, slug);
    const second = await login(slug, a.email);
    const c = await conversation(orgA, fila, 'em_atendimento', a.userId);
    const pre = await logout(a.cookie);
    assert.equal(pre.statusCode, 409);
    assert.equal((pre.json() as any).error.details.otherActiveSessions, 1, 'servidor informa a outra sessão');
    const r = await logout(a.cookie, { disposition: 'manter' });
    assert.equal(r.statusCode, 204);
    assert.equal(await me(a.cookie), 401);
    assert.equal(await me(second), 200, 'outra sessão continua válida');
    assert.equal((await admin.query('SELECT availability FROM agent_presence WHERE user_id=$1', [a.userId])).rows[0].availability, 'available');
    assert.equal((await convRow(c)).assigned_user_id, a.userId);
  });

  it('tenant: agente de outra organização não altera conversas da organização A', async () => {
    const b = await makeAgent(orgB, slugB);
    const a = await makeAgent(orgA, slugA);
    const cA = await conversation(orgA, fila, 'em_atendimento', a.userId);
    const r = await logout(b.cookie, { disposition: 'devolver_fila' });
    assert.equal(r.statusCode, 204, 'agente B sem conversas abertas sai direto');
    assert.equal((await convRow(cA)).assigned_user_id, a.userId, 'conversa de outro tenant intocada');
  });

  it('falha antes do commit: sessão e atribuições permanecem; resposta é erro genérico, sem efeito parcial', async () => {
    const slug = slugA;
    const a = await makeAgent(orgA, slug);
    const ids = [await conversation(orgA, fila, 'em_atendimento', a.userId), await conversation(orgA, fila, 'em_atendimento', a.userId)];
    // Falha injetada após as atualizações de conversa e antes do commit: trigger temporário na trilha de logout.
    await admin.query(`CREATE OR REPLACE FUNCTION conv01_fail_logout() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN IF NEW.action = 'logout' THEN RAISE EXCEPTION 'falha sintética'; END IF; RETURN NEW; END $$`);
    await admin.query('CREATE TRIGGER conv01_fail_logout BEFORE INSERT ON audit_events FOR EACH ROW EXECUTE FUNCTION conv01_fail_logout()');
    try {
      const r = await logout(a.cookie, { disposition: 'devolver_fila' });
      assert.equal(r.statusCode, 500);
      assert.equal(await me(a.cookie), 200, 'sessão continua válida após falha');
      for (const id of ids) {
        const row = await convRow(id);
        assert.equal(row.status, 'em_atendimento');
        assert.equal(row.assigned_user_id, a.userId);
      }
      assert.equal(await returnedAudits(orgA, ids), 0, 'nenhuma trilha parcial');
      assert.equal(await returnEvents(ids), 0, 'nenhum evento de linha do tempo parcial (rollback)');
    } finally {
      await admin.query('DROP TRIGGER IF EXISTS conv01_fail_logout ON audit_events');
      await admin.query('DROP FUNCTION IF EXISTS conv01_fail_logout()');
    }
    const ok = await logout(a.cookie, { disposition: 'devolver_fila' });
    assert.equal(ok.statusCode, 204, 'nova tentativa após a falha conclui');
  });

  it('destino "pendentes" cria pendência privada para cada conversa antes de revogar sessão', async () => {
    const a = await makeAgent(orgA, slugA);
    const ids = [await conversation(orgA, fila, 'em_atendimento', a.userId), await conversation(orgA, filaOutra, 'em_atendimento', a.userId)];
    const before = await Promise.all(ids.map(convRow));
    const r = await logout(a.cookie, { disposition: 'pendentes' });
    assert.equal(r.statusCode, 204);
    assert.equal(await me(a.cookie), 401);
    for (const [i, id] of ids.entries()) {
      const row = await convRow(id);
      assert.equal(row.status, 'pendente');
      assert.equal(row.assigned_user_id, a.userId, 'pendência permanece com o agente que vai retomá-la');
      assert.equal(row.queue_id, before[i].queue_id, 'fila de origem preservada');
      assert.equal(row.version, before[i].version + 1);
      const pending = (await admin.query(
        `SELECT visibility, note, created_by_user_id FROM conversation_pendencies WHERE conversation_id=$1 AND resolved_at IS NULL`, [id])).rows[0];
      assert.deepEqual(pending, { visibility: 'agente', note: null, created_by_user_id: a.userId });
    }
    assert.equal((await admin.query(`SELECT count(*)::int AS n FROM conversation_events WHERE conversation_id=ANY($1::uuid[]) AND kind='pendente'`, [ids])).rows[0].n, 2);
    assert.equal((await admin.query(`SELECT count(*)::int AS n FROM audit_events WHERE organization_id=$1 AND action='conversation_pending' AND object_id=ANY($2::text[]) AND detail->>'reason'='logout_pendentes'`, [orgA, ids])).rows[0].n, 2);
  });

  it('destino "pendentes" exige conv.transfer e mantém sessão/conversa em 403', async () => {
    await admin.query(`INSERT INTO access_profiles(organization_id, name, conversation_view) VALUES($1, 'Sem transferência', 'all')`, [orgA]);
    await admin.query(
      `INSERT INTO access_profile_permissions(organization_id, profile_id, permission)
       SELECT $1, id, 'conv.view' FROM access_profiles WHERE organization_id=$1 AND name='Sem transferência'`, [orgA]);
    const a = await makeAgent(orgA, slugA, 'Sem transferência');
    const id = await conversation(orgA, fila, 'em_atendimento', a.userId);
    const before = await convRow(id);
    const r = await logout(a.cookie, { disposition: 'pendentes' });
    assert.equal(r.statusCode, 403);
    assert.equal(await me(a.cookie), 200, 'sessão continua ativa após negação de permissão');
    assert.deepEqual(await convRow(id), before, 'conversa permanece inalterada');
    assert.equal((await admin.query(`SELECT count(*)::int AS n FROM conversation_pendencies WHERE conversation_id=$1`, [id])).rows[0].n, 0);
  });

  it('revalida conv.transfer se o grant for revogado depois do principal autenticado', async () => {
    const a = await makeAgent(orgA, slugA);
    const id = await conversation(orgA, fila, 'em_atendimento', a.userId);
    const sessionId = (await admin.query<{ session_id: string }>(
      'SELECT session_id FROM public.session_resolve($1)', [hashToken(a.cookie)],
    )).rows[0]?.session_id;
    assert.ok(sessionId, 'sessão sintética precisa estar ativa');
    const profile = (await admin.query<{ id: string; name: string; is_master: boolean }>(
      `SELECT p.id,p.name,p.is_master FROM public.users u JOIN public.access_profiles p ON p.id=u.profile_id WHERE u.id=$1`,
      [a.userId],
    )).rows[0];
    assert.ok(profile, 'perfil sintético precisa existir');
    staleLogoutPrincipal = {
      sessionId, orgId: a.orgId, orgName: `Org ${a.slug}`, orgSlug: a.slug, orgType: 'negocios',
      userId: a.userId, userName: a.name,
      profile: { id: profile.id, name: profile.name, isMaster: profile.is_master },
      conversationView: 'all', contactView: 'all', permissions: new Set<Permission>(['conv.transfer']),
      channelIds: [], queueIds: [], scope: { channels: [], queues: [] },
    };
    revokeTransferBeforeLogoutHandler = true;
    try {
      const r = await logout(a.cookie, { disposition: 'pendentes' });
      assert.equal(r.statusCode, 403, 'grant revogado deve negar a operação');
      assert.equal(await me(a.cookie), 200, 'a negação de permissão não deve encerrar a sessão');
      assert.equal((await convRow(id)).status, 'em_atendimento', 'conversa deve permanecer intacta');
      assert.equal((await admin.query(`SELECT count(*)::int AS n FROM conversation_pendencies WHERE conversation_id=$1`, [id])).rows[0].n, 0);
    } finally {
      staleLogoutPrincipal = null;
      revokeTransferBeforeLogoutHandler = false;
    }
  });

  it('valores inválidos são rejeitados sem efeito', async () => {
    const slug = slugA;
    const a = await makeAgent(orgA, slug);
    const c = await conversation(orgA, fila, 'em_atendimento', a.userId);
    for (const disposition of ['pendente', 'enviar_pendentes', 'DEVOLVER_FILA', 42, null]) {
      const r = await logout(a.cookie, { disposition });
      assert.equal(r.statusCode, 400, `destino ${String(disposition)} deve ser rejeitado`);
    }
    assert.equal(await me(a.cookie), 200);
    assert.equal((await convRow(c)).status, 'em_atendimento');
    const status = (await admin.query(`SELECT pg_get_constraintdef(oid) AS d FROM pg_constraint WHERE conrelid='conversations'::regclass AND contype='c' AND pg_get_constraintdef(oid) LIKE '%status%'`)).rows.map((r) => r.d).join(' ');
    // CONV-12 (migração 0054) acrescentou o estado 'pendente' ao contrato de status.
    assert.ok(/pendente/.test(status), 'CONV-12: o estado pendente faz parte do contrato de status');
  });

  it('409 sem escolha com conversa aberta: nenhum evento, e a linha do tempo mostra só o que já existia', async () => {
    const a = await makeAgent(orgA, slugA);
    const c = await conversation(orgA, fila, 'em_atendimento', a.userId);
    const r = await logout(a.cookie);
    assert.equal(r.statusCode, 409);
    assert.equal(await returnEvents([c]), 0, 'nenhum evento em resposta 409');
    const sup = await makeAgent(orgA, slugA, 'Supervisor');
    const tl = await timeline(sup.cookie, c);
    assert.equal(tl.statusCode, 200);
    assert.equal((tl.json() as any).items.filter((i: any) => i.kind === 'logout_returned_to_queue').length, 0, 'timeline sem devolução');
  });

  it('timeline sem conv.view: 403 e nenhum item, mesmo com evento de devolução já gravado', async () => {
    await admin.query(`INSERT INTO access_profiles(organization_id, name, conversation_view) VALUES($1, 'Sem leitura CONV-01', 'none')`, [orgA]);
    const a = await makeAgent(orgA, slugA);
    const c = await conversation(orgA, fila, 'em_atendimento', a.userId);
    assert.equal((await logout(a.cookie, { disposition: 'devolver_fila' })).statusCode, 204);
    assert.equal(await returnEvents([c]), 1, 'evento gravado na devolução');
    const reader = await makeAgent(orgA, slugA, 'Sem leitura CONV-01');
    const r = await timeline(reader.cookie, c);
    assert.equal(r.statusCode, 403, 'sem conv.view a rota recusa a leitura');
    assert.equal((r.json() as any).items, undefined, 'nenhum item da linha do tempo retornado');
  });

  it('duas sessões válidas do mesmo usuário com devolução simultânea: ambas saem, um evento e uma trilha por conversa', async () => {
    const a = await makeAgent(orgA, slugA);
    const second = await login(slugA, a.email);
    const ids = [
      await conversation(orgA, fila, 'em_atendimento', a.userId),
      await conversation(orgA, filaOutra, 'em_atendimento', a.userId),
    ];
    const before = await Promise.all(ids.map(convRow));
    const results = await Promise.all([
      logout(a.cookie, { disposition: 'devolver_fila' }),
      logout(second, { disposition: 'devolver_fila' }),
    ]);
    assert.deepEqual(results.map((r) => r.statusCode), [204, 204], 'as duas sessões válidas saem');
    assert.equal(await me(a.cookie), 401);
    assert.equal(await me(second), 401);
    assert.equal(await returnEvents(ids), 2, 'um evento por conversa, sem duplicar entre sessões');
    assert.equal(await returnedAudits(orgA, ids), 2, 'uma trilha por conversa, sem duplicar entre sessões');
    for (const [i, id] of ids.entries()) {
      const row = await convRow(id);
      assert.equal(row.status, 'fila');
      assert.equal(row.assigned_user_id, null);
      assert.equal(row.version, before[i].version + 1, 'versão incrementada uma única vez');
    }
    assert.equal((await admin.query('SELECT availability FROM agent_presence WHERE user_id=$1', [a.userId])).rows[0].availability, 'offline');
  });

  it('corrida logout × transferência do mesmo agente: só estados consistentes; ordens observadas reportadas', async (t) => {
    const outcomes = { devolvida: 0, transferida: 0 };
    // Perfil sintético com conv.view e conv.transfer (o padrão não concede conv.transfer). Só para este teste.
    await admin.query(`INSERT INTO access_profiles(organization_id, name, conversation_view) VALUES($1, 'Transferência CONV-01', 'all')`, [orgA]);
    await admin.query(
      `INSERT INTO access_profile_permissions(organization_id, profile_id, permission)
       SELECT $1, id, perm FROM access_profiles, unnest(ARRAY['conv.view', 'conv.transfer']) AS perm
        WHERE organization_id = $1 AND name = 'Transferência CONV-01'`, [orgA]);
    for (let i = 0; i < 10; i += 1) {
      const a = await makeAgent(orgA, slugA, 'Transferência CONV-01');
      const target = await makeAgent(orgA, slugA, 'Supervisor');
      const c = await conversation(orgA, fila, 'em_atendimento', a.userId);
      const [lo, tr] = await Promise.all([
        logout(a.cookie, { disposition: 'devolver_fila' }),
        app.inject({ method: 'POST', url: `/api/conversations/${c}/transfer`, cookies: { ds_session: a.cookie }, payload: { to: 'user', userId: target.userId } }),
      ]);
      const row = await convRow(c);
      const devolucao = await returnEvents([c]);
      const transferencias = (await admin.query(`SELECT count(*)::int AS n FROM conversation_events WHERE conversation_id = $1 AND kind = 'transferida'`, [c])).rows[0].n;
      assert.equal(lo.statusCode, 204, `logout conclui em qualquer ordem (rodada ${i})`);
      if (row.status === 'fila') {
        outcomes.devolvida += 1;
        assert.equal(row.assigned_user_id, null, 'devolvida não tem responsável');
        assert.equal(devolucao, 1, 'devolução gravou seu evento');
        assert.ok([401, 409].includes(tr.statusCode), `transferência recusada após devolução (rodada ${i}, status ${tr.statusCode})`);
        assert.equal(transferencias, 0, 'nenhuma transferência gravada após devolução');
      } else {
        outcomes.transferida += 1;
        assert.equal(row.status, 'em_atendimento');
        assert.equal(row.assigned_user_id, target.userId, 'transferida ao destino');
        assert.equal(tr.statusCode, 200, `transferência concluiu antes do logout (rodada ${i})`);
        assert.equal(devolucao, 0, 'sem evento de devolução quando a conversa saiu do agente antes');
        assert.equal(transferencias, 1, 'uma transferência gravada');
      }
    }
    t.diagnostic(`ordens observadas em 10 rodadas (não forçadas): ${JSON.stringify(outcomes)}`);
  });
});
