/**
 * Testes do núcleo Flows e tarefas local (FLW, migração 0040). Dados sintéticos apenas ("… Sintético …").
 * Requer DATABASE_APP_URL (papel doctorsale_app: RLS e grants ativos, usado pela aplicação) e DATABASE_URL
 * (privilegiado, usado só para fixtures e verificações de schema). Banco descartável; nenhum dado real.
 * Contrato: docs/contracts/LOCAL-FLOWS.md.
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
import { disableImplementationPermissions, enableImplementationPermissions } from './implementation-permission-gates.js';
import { withTenant } from '../src/db.js';
import { bucketBounds, checklistExempt, REQUIRED_ROLES, ROLES_BY_KIND } from '../src/flows.js';
import { PERMISSIONS } from '../src/permissions.js';

const PASSWORD = `senha-${randomBytes(12).toString('hex')}`;
const SENTINEL = 'CONTEUDO-SENTINELA-FLOWS-NAO-LOGAR';
const FLOW_PERMS = PERMISSIONS.filter((p) => p.startsWith('flow.'));
const cfg: AppConfig = {
  env: 'development', port: 3000, publicOrigin: 'http://127.0.0.1:18091',
  cookieSecure: false, sessionTtlHours: 8, simulatedChannel: false,
  loginThrottleKey: Buffer.alloc(32, 7),
  db: { host: 'db', port: 5432, database: 'doctorsale', user: 'postgres', password: 'qa-only' },
};

interface Actor { cookie: string; userId: string; orgId: string; label: string }

describe('Flows e tarefas (FLW) · núcleo backend local · permissões, escopos, checklist, tarefas, privacidade', () => {
  let restoreImplementationPermissions = () => {};
  let app: FastifyInstance;
  let httpBase = '';
  let pool: pg.Pool;
  let admin: pg.Pool;
  let logs = '';
  let orgA = '';
  let orgB = '';
  let slugA = '';
  let master: Actor;
  let total: Actor;
  let grupo: Actor;
  let minha: Actor;
  let semFlow: Actor;
  let revog: Actor;
  let globalActor: Actor;
  let masterB: Actor;
  let inactiveId = '';
  let revogProfileId = '';
  let groupEquipe = '';
  let groupTotal = '';
  let groupInactive = '';
  let defOpp = '';
  let defProc = '';
  let stNovo = '';
  let stProposta = '';
  let stGanho = '';
  let stPerdido = '';
  let stCancelado = '';
  let stColeta = '';
  let stImplant = '';
  let stFinal = '';
  let itQualif = '';
  let itColeta1 = '';
  let itColeta2 = '';
  let itImplant1 = '';
  let reasonLoss = '';
  let reasonLossInactive = '';
  let reasonCancel = '';
  let contactA = '';
  let contactB = '';
  let tagFlow = '';
  let tagContact = '';
  let f1 = '';
  let f2 = '';
  let f4 = '';
  let o1 = '';
  let o2 = '';
  let p1 = '';
  let defProcOther = '';
  let stageOtherDef = '';
  let taskPersonal = '';
  let taskForUs = '';

  async function login(slug: string, email: string): Promise<string> {
    const res = await fetch(`${httpBase}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ orgSlug: slug, email, password: PASSWORD }) });
    assert.equal(res.status, 200, `login falhou: ${res.status}`);
    return res.headers.get('set-cookie')?.match(/ds_session=([^;]+)/)?.[1] ?? '';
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

  async function customProfile(orgId: string, name: string, perms: string[]): Promise<string> {
    const r = await admin.query(
      `INSERT INTO access_profiles(organization_id, name, conversation_view, contact_view) VALUES($1, $2, 'none', 'all') RETURNING id`, [orgId, name]);
    for (const perm of perms) {
      await admin.query('INSERT INTO access_profile_permissions(organization_id, profile_id, permission) VALUES($1, $2, $3)', [orgId, r.rows[0].id, perm]);
    }
    return r.rows[0].id;
  }

  async function makeUser(orgId: string, profile: string, label: string, status = 'ativo'): Promise<string> {
    const hash = await hashPassword(PASSWORD);
    const r = await admin.query(
      `INSERT INTO users(organization_id, email_norm, full_name, password_hash, role, profile_id, status, created_at)
       VALUES($1, $2, $3, $4, 'agente', $5, $6, now()) RETURNING id`,
      [orgId, `${label}-${orgId.slice(0, 8)}@test.local`, `Usuário Sintético ${label}`, hash, profile, status]);
    return r.rows[0].id;
  }

  async function makeGroup(orgId: string, name: string, equipe: boolean, active = true): Promise<string> {
    const r = await admin.query(
      'INSERT INTO access_groups(organization_id, name, is_equipe, active) VALUES($1, $2, $3, $4) RETURNING id', [orgId, name, equipe, active]);
    return r.rows[0].id;
  }

  async function addMember(groupId: string, userId: string, orgId: string): Promise<void> {
    await admin.query('INSERT INTO group_members(organization_id, group_id, user_id) VALUES($1, $2, $3)', [orgId, groupId, userId]);
  }

  async function actorFor(orgSlug: string, orgId: string, userId: string, label: string): Promise<Actor> {
    return { cookie: await login(orgSlug, `${label}-${orgId.slice(0, 8)}@test.local`), userId, orgId, label };
  }

  async function api(actor: Actor | null, method: string, url: string, payload?: unknown) {
    const headers: Record<string, string> = {};
    if (actor) headers.cookie = `ds_session=${actor.cookie}`;
    const body = payload ?? (method === 'GET' ? undefined : {});
    if (body !== undefined) headers['content-type'] = 'application/json';
    const response = await fetch(`${httpBase}${url}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await response.text();
    return { statusCode: response.status, body: text, json: () => JSON.parse(text) };
  }

  async function ok(actor: Actor, method: string, url: string, payload?: unknown, status = 200) {
    const res = await api(actor, method, url, payload);
    assert.equal(res.statusCode, status, `${method} ${url} (${actor.label}) → ${res.statusCode} ${res.body}`);
    return res.json();
  }

  async function denied(actor: Actor, method: string, url: string, status: number, code: string, payload?: unknown) {
    const res = await api(actor, method, url, payload);
    assert.equal(res.statusCode, status, `${method} ${url} (${actor.label}) → ${res.statusCode} ${res.body}`);
    assert.equal(res.json().error.code, code, res.body);
    return res.json();
  }

  async function flowVersion(actor: Actor, id: string): Promise<number> {
    return (await ok(actor, 'GET', `/api/flows/${id}`)).version;
  }

  async function countSql(sql: string, params: unknown[]): Promise<number> {
    return Number((await admin.query(sql, params)).rows[0].n);
  }

  before(async () => {
    restoreImplementationPermissions = enableImplementationPermissions(
      'flow.edit', 'flow.assign', 'flow.move', 'flow.close', 'flow.task.assign', 'flow.value.view', 'flow.view_global',
    );
    if (!process.env.DATABASE_URL || !process.env.DATABASE_APP_URL) {
      throw new Error('DATABASE_URL e DATABASE_APP_URL devem estar definidas');
    }
    pool = new pg.Pool({ connectionString: process.env.DATABASE_APP_URL });
    admin = new pg.Pool({ connectionString: process.env.DATABASE_URL });
    const logStream = new Writable({ write(chunk, _enc, cb) { logs += chunk.toString(); cb(); } });
    app = await buildApp(cfg, pool, latestMigrationVersion(), await hashPassword('dummy-login-password'), logStream);
    httpBase = await app.listen({ host: '127.0.0.1', port: 0 });

    const stamp = Date.now().toString(36);
    slugA = `flows-a-${stamp}`;
    orgA = await makeOrg(slugA);
    orgB = await makeOrg(`flows-b-${stamp}`);

    const masterProfile = await profileId(orgA, 'Master');
    const totalProfile = await customProfile(orgA, 'Flow equipe sintético', [
      'flow.view', 'flow.view_group', 'flow.create', 'flow.edit', 'flow.assign', 'flow.move',
      'flow.close', 'flow.config.manage', 'flow.task.manage', 'flow.task.assign', 'flow.value.view', 'contact.read']);
    const grupoProfile = await customProfile(orgA, 'Flow grupo sintético', [
      'flow.view', 'flow.view_group', 'flow.create', 'flow.move', 'flow.task.manage', 'contact.read']);
    const minhaProfile = await customProfile(orgA, 'Flow minha sintético', [
      'flow.view', 'flow.create', 'flow.edit', 'flow.move', 'flow.task.manage', 'contact.read']);
    const semProfile = await customProfile(orgA, 'Sem flow sintético', ['contact.read']);
    revogProfileId = await customProfile(orgA, 'Flow revogável sintético', ['flow.view', 'flow.create']);
    const globalProfile = await customProfile(orgA, 'Flow global sintético', ['flow.view', 'flow.view_global', 'contact.read']);

    const idMaster = await makeUser(orgA, masterProfile, 'master');
    const idTotal = await makeUser(orgA, totalProfile, 'total');
    const idGrupo = await makeUser(orgA, grupoProfile, 'grupo');
    const idMinha = await makeUser(orgA, minhaProfile, 'minha');
    const idSem = await makeUser(orgA, semProfile, 'sem');
    const idRevog = await makeUser(orgA, revogProfileId, 'revog');
    const idGlobal = await makeUser(orgA, globalProfile, 'global');
    inactiveId = await makeUser(orgA, minhaProfile, 'inativo', 'inativo');
    const idMasterB = await makeUser(orgB, await profileId(orgB, 'Master'), 'masterb');

    groupEquipe = await makeGroup(orgA, 'Equipe sintética flows', true);
    groupTotal = await makeGroup(orgA, 'Equipe sintética total', true);
    groupInactive = await makeGroup(orgA, 'Grupo sintético inativo', false, false);
    await addMember(groupEquipe, idGrupo, orgA);
    await addMember(groupEquipe, idMinha, orgA);
    await addMember(groupTotal, idTotal, orgA);
    await addMember(groupInactive, idSem, orgA);

    const cA = await admin.query(
      `INSERT INTO contacts(organization_id, full_name, phone_digits, email_norm, status, relationship, category) VALUES($1, 'Contato Sintético A', '5511900000001', NULL, 'Ativo', 'Cliente', 'Cliente') RETURNING id`, [orgA]);
    const cB = await admin.query(
      `INSERT INTO contacts(organization_id, full_name, phone_digits, email_norm, status, relationship, category) VALUES($1, 'Contato Sintético B', '5511900000002', NULL, 'Ativo', 'Cliente', 'Cliente') RETURNING id`, [orgB]);
    contactA = cA.rows[0].id;
    contactB = cB.rows[0].id;
    tagFlow = (await admin.query(`INSERT INTO tags(organization_id, name, tag_type, color) VALUES($1, 'Tag Flow sintética', 'flow', '#0F766E') RETURNING id`, [orgA])).rows[0].id;
    tagContact = (await admin.query(`INSERT INTO tags(organization_id, name, tag_type, color) VALUES($1, 'Tag Contato sintética', 'contact', '#7C3AED') RETURNING id`, [orgA])).rows[0].id;

    master = await actorFor(slugA, orgA, idMaster, 'master');
    total = await actorFor(slugA, orgA, idTotal, 'total');
    grupo = await actorFor(slugA, orgA, idGrupo, 'grupo');
    minha = await actorFor(slugA, orgA, idMinha, 'minha');
    semFlow = await actorFor(slugA, orgA, idSem, 'sem');
    revog = await actorFor(slugA, orgA, idRevog, 'revog');
    globalActor = await actorFor(slugA, orgA, idGlobal, 'global');
    masterB = await actorFor(`flows-b-${stamp}`, orgB, idMasterB, 'masterb');
    // Inativo: cookie emitido antes da inativação (o login de usuário inativo é recusado).
    void inactiveId;
  });

  after(async () => {
    await app?.close();
    await pool?.end();
    await admin?.end();
    restoreImplementationPermissions();
  });

  // ---------- Configuração (FLW-19) ----------

  it('configuração: definições nascem em rascunho e ativação exige estados obrigatórios e percentuais válidos', async () => {
    const opp = await ok(master, 'POST', '/api/flow-definitions', { kind: 'opportunity', name: 'Funil Sintético Vendas' }, 201);
    defOpp = opp.id;
    assert.equal(opp.active, false);
    await denied(master, 'POST', '/api/flow-definitions', 400, 'validation_error', { kind: 'opportunity', name: 'x' });
    await denied(master, 'POST', '/api/flow-definitions', 400, 'validation_error', { kind: 'other', name: 'Funil Sintético' });
    await denied(master, 'POST', '/api/flow-definitions', 400, 'validation_error', { kind: 'opportunity', name: 'Funil Sintético', extra: 1 });
    await denied(semFlow, 'POST', '/api/flow-definitions', 403, 'forbidden', { kind: 'opportunity', name: 'Funil Sintético Negado' });

    const novo = await ok(master, 'POST', `/api/flow-definitions/${defOpp}/stages`, { name: 'Novo lead', percent: 10, role: 'open' }, 201);
    stNovo = novo.id;
    const prop = await ok(master, 'POST', `/api/flow-definitions/${defOpp}/stages`, { name: 'Proposta enviada', percent: 50, role: 'open' }, 201);
    stProposta = prop.id;
    const ganho = await ok(master, 'POST', `/api/flow-definitions/${defOpp}/stages`, { name: 'Ganho', percent: 100, role: 'won' }, 201);
    stGanho = ganho.id;
    const perdido = await ok(master, 'POST', `/api/flow-definitions/${defOpp}/stages`, { name: 'Perdido', percent: 100, role: 'lost' }, 201);
    stPerdido = perdido.id;
    const canc = await ok(master, 'POST', `/api/flow-definitions/${defOpp}/stages`, { name: 'Cancelado', percent: 100, role: 'cancelled' }, 201);
    stCancelado = canc.id;

    // Papel inválido para oportunidade, estado terminal duplicado e percentual fora da faixa.
    await denied(master, 'POST', `/api/flow-definitions/${defOpp}/stages`, 400, 'validation_error', { name: 'Finalizado X', percent: 100, role: 'finished' });
    await denied(master, 'POST', `/api/flow-definitions/${defOpp}/stages`, 409, 'duplicate_role', { name: 'Ganho 2', percent: 100, role: 'won' });
    await denied(master, 'POST', `/api/flow-definitions/${defOpp}/stages`, 400, 'validation_error', { name: 'Fora faixa', percent: 101, role: 'open' });
    await denied(master, 'POST', `/api/flow-definitions/${defOpp}/stages`, 400, 'validation_error', { name: 'Decimal', percent: 10.5, role: 'open' });
    // Percentual decrescente pela ordem das etapas ativas é recusado.
    await denied(master, 'POST', `/api/flow-definitions/${defOpp}/stages`, 409, 'invalid_stage_config', { name: 'Negociação', percent: 5, role: 'open' });

    // Ativar sem estado aberto ou obrigatório falha; com a configuração completa, ativa.
    const ativa = await ok(master, 'PATCH', `/api/flow-definitions/${defOpp}`, { active: true });
    assert.equal(ativa.active, true);
    const processoIncompleto = await ok(master, 'POST', '/api/flow-definitions', { kind: 'process', name: 'Onboarding Sintético' }, 201);
    defProc = processoIncompleto.id;
    await denied(master, 'PATCH', `/api/flow-definitions/${defProc}`, 409, 'required_stage_missing', { active: true });
    const colStage = await ok(master, 'POST', `/api/flow-definitions/${defProc}/stages`, { name: 'Coleta de dados', percent: 10, role: 'open' }, 201);
    stColeta = colStage.id;
    const implStage = await ok(master, 'POST', `/api/flow-definitions/${defProc}/stages`, { name: 'Implantação', percent: 60, role: 'open' }, 201);
    stImplant = implStage.id;
    const finStage = await ok(master, 'POST', `/api/flow-definitions/${defProc}/stages`, { name: 'Finalizado', percent: 100, role: 'finished' }, 201);
    stFinal = finStage.id;
    await ok(master, 'POST', `/api/flow-definitions/${defProc}/stages`, { name: 'Perdido processo', percent: 100, role: 'lost' }, 201);
    await ok(master, 'POST', `/api/flow-definitions/${defProc}/stages`, { name: 'Cancelado processo', percent: 100, role: 'cancelled' }, 201);
    await denied(master, 'POST', `/api/flow-definitions/${defProc}/stages`, 400, 'validation_error', { name: 'Ganho processo', percent: 100, role: 'won' });
    await ok(master, 'PATCH', `/api/flow-definitions/${defProc}`, { active: true });
    // Modelo ativo: inativar o único estado Finalizado é recusado (estado obrigatório).
    await denied(master, 'PATCH', `/api/flow-definitions/${defProc}/stages/${stFinal}`, 409, 'required_stage_missing', { active: false });

    // Checklist padrão: itens sem responsável nem prazo; só em etapa aberta.
    itQualif = (await ok(master, 'POST', `/api/flow-definitions/${defOpp}/stages/${stNovo}/checklist-items`, { label: 'Qualificar contato' }, 201)).id;
    itColeta1 = (await ok(master, 'POST', `/api/flow-definitions/${defProc}/stages/${stColeta}/checklist-items`, { label: 'Coletar documentos básicos' }, 201)).id;
    itColeta2 = (await ok(master, 'POST', `/api/flow-definitions/${defProc}/stages/${stColeta}/checklist-items`, { label: 'Confirmar responsável' }, 201)).id;
    itImplant1 = (await ok(master, 'POST', `/api/flow-definitions/${defProc}/stages/${stImplant}/checklist-items`, { label: 'Configurar acesso inicial' }, 201)).id;
    await denied(master, 'POST', `/api/flow-definitions/${defProc}/stages/${stFinal}/checklist-items`, 409, 'not_open_stage', { label: 'Item final' });
    await denied(master, 'POST', `/api/flow-definitions/${defProc}/stages/${stColeta}/checklist-items`, 400, 'validation_error', { label: 'Responsável', assigneeUserId: randomUUID() });

    // Motivos de perda e de cancelamento.
    reasonLoss = (await ok(master, 'POST', '/api/flow-close-reasons', { kind: 'loss', name: 'Sem orçamento sintético' }, 201)).id;
    reasonLossInactive = (await ok(master, 'POST', '/api/flow-close-reasons', { kind: 'loss', name: 'Motivo inativo sintético' }, 201)).id;
    reasonCancel = (await ok(master, 'POST', '/api/flow-close-reasons', { kind: 'cancel', name: 'Desistência sintética' }, 201)).id;
    await ok(master, 'PATCH', `/api/flow-close-reasons/${reasonLossInactive}`, { active: false });
    await denied(master, 'POST', '/api/flow-close-reasons', 400, 'validation_error', { kind: 'win', name: 'Motivo inválido' });

    // Atribuição de etapa: usuário de outra organização é recusado.
    const foreignUser = (await admin.query('SELECT id FROM users WHERE organization_id = $1 LIMIT 1', [orgB])).rows[0].id;
    await denied(master, 'PATCH', `/api/flow-definitions/${defOpp}/stages/${stNovo}`, 400, 'validation_error', { userIds: [foreignUser] });
    const grupoOk = await ok(master, 'PATCH', `/api/flow-definitions/${defOpp}/stages/${stNovo}`, { groupIds: [groupTotal] });
    assert.equal(grupoOk.ok, true);
    await denied(master, 'PATCH', `/api/flow-definitions/${defOpp}/stages/${stNovo}`, 400, 'validation_error', { groupIds: [groupInactive] });

    // Configuração: leitura e escrita exigem permissão; sem exclusão.
    const cfgRes = await ok(total, 'GET', '/api/flows/config');
    assert.equal(cfgRes.definitions.length, 2);
    assert.equal(cfgRes.closeReasons.length, 3);
    // Não há rota de exclusão de definição: a requisição não casa com nenhuma rota.
    assert.equal((await api(total, 'DELETE', `/api/flow-definitions/${defOpp}`)).statusCode, 404);
    await denied(master, 'PATCH', `/api/flow-definitions/${defOpp}/stages/${stGanho}`, 409, 'invalid_stage_config', { percent: 5 });
    await denied(master, 'PATCH', `/api/flow-definitions/${defOpp}/stages/${stNovo}`, 400, 'validation_error', { name: '' });
    assert.ok(ROLES_BY_KIND.opportunity.includes('won'));
    assert.deepEqual([...REQUIRED_ROLES.process], ['finished', 'lost', 'cancelled']);
  });

  // ---------- Matriz de permissões ----------

  it('matriz: perfis não-Master não recebem flow.* por padrão; Master recebe as chaves locais', async () => {
    const rows = (await admin.query(
      `SELECT p.name, count(pp.permission) FILTER (WHERE pp.permission LIKE 'flow.%')::int AS n
       FROM access_profiles p LEFT JOIN access_profile_permissions pp ON pp.profile_id = p.id
       WHERE p.organization_id = $1 GROUP BY p.name`, [orgA])).rows;
    const master = rows.find((r) => r.name === 'Master');
    assert.equal(master.n, 12);
    for (const r of rows.filter((x) => x.name !== 'Master' && !x.name.includes('sintético') && !x.name.includes('sintetico'))) {
      assert.equal(r.n, 0, `perfil ${r.name} não deve ter flow.* por padrão`);
    }
    assert.equal(FLOW_PERMS.length, 12);
    const orgBMaster = (await admin.query(
      `SELECT count(*)::int AS n FROM access_profile_permissions pp JOIN access_profiles p ON p.id = pp.profile_id
       WHERE p.organization_id = $1 AND p.is_master AND pp.permission LIKE 'flow.%'`, [orgB])).rows[0].n;
    assert.equal(orgBMaster, 12);
    // Perfil sem permissão: 403 em todas as rotas de leitura e escrita de Flows.
    await denied(semFlow, 'GET', '/api/flows', 403, 'forbidden');
    const personalTasks = await ok(semFlow, 'GET', '/api/flow-tasks');
    assert.deepEqual(personalTasks.items, [], 'sem tarefas atribuídas nem flow.view, a lista pessoal fica vazia');
    await denied(semFlow, 'POST', '/api/flows', 403, 'forbidden', { kind: 'process', definitionId: defProc, title: 'Sem permissão' });
  });

  // ---------- Criação, atribuição e escopo ----------

  it('criação: nasce atribuída ao ator; atribuir a outro exige flow.assign; valor exige flow.value.view', async () => {
    await denied(minha, 'POST', '/api/flows', 403, 'forbidden', { kind: 'opportunity', definitionId: defOpp, title: 'Oportunidade com valor', valueCents: 1000 });
    const created = await ok(minha, 'POST', '/api/flows', {
      kind: 'opportunity', definitionId: defOpp, title: 'Oportunidade Sintética Minha', contactId: contactA,
      observations: SENTINEL,
    }, 201);
    o1 = created.id;
    assert.equal(created.stage.id, stNovo);
    assert.equal(created.responsible.userId, minha.userId);
    assert.equal(created.status, 'open');
    assert.equal(created.pendingChecklistItems, 1);
    assert.equal(created.contact.id, contactA);
    assert.equal('valueCents' in created, false, 'valor não aparece sem flow.value.view');
    assert.equal(created.observations, SENTINEL, 'observação aparece no card de quem tem flow.view');

    // Atribuição a outro usuário no momento da criação exige flow.assign.
    await denied(minha, 'POST', '/api/flows', 403, 'forbidden', { kind: 'opportunity', definitionId: defOpp, title: 'Atribuída a outro', responsibleUserId: total.userId });
    const f1Res = await ok(master, 'POST', '/api/flows', {
      kind: 'process', definitionId: defProc, title: 'Flow F1 do grupo', responsibleUserId: minha.userId, groupIds: [groupEquipe], contactId: contactA,
    }, 201);
    f1 = f1Res.id;
    assert.equal(f1Res.responsible.userId, minha.userId);
    const f2Res = await ok(master, 'POST', '/api/flows', {
      kind: 'opportunity', definitionId: defOpp, title: 'Oportunidade Global sintética', valueCents: 250000,
      responsibleUserId: globalActor.userId, groupIds: [groupTotal],
    }, 201);
    f2 = f2Res.id;
    assert.equal(f2Res.valueCents, 250000);
    const f4Res = await ok(total, 'POST', '/api/flows', { kind: 'opportunity', definitionId: defOpp, title: 'Oportunidade para atribuição' }, 201);
    f4 = f4Res.id;

    // Validações: modelo inativo, tipo incompatível, contato de outra organização, valor em processo.
    await denied(total, 'POST', '/api/flows', 400, 'validation_error', { kind: 'process', definitionId: defOpp, title: 'Tipo incompatível' });
    await denied(total, 'POST', '/api/flows', 404, 'not_found', { kind: 'opportunity', definitionId: defOpp, title: 'Contato fora do tenant', contactId: contactB });
    await denied(total, 'POST', '/api/flows', 400, 'validation_error', { kind: 'process', definitionId: defProc, title: 'Valor em processo', valueCents: 10 });
    await denied(total, 'POST', '/api/flows', 400, 'validation_error', { kind: 'process', definitionId: defProc, title: 'Usuário alheio', responsibleUserId: (await admin.query('SELECT id FROM users WHERE organization_id = $1 LIMIT 1', [orgB])).rows[0].id });
    await denied(grupo, 'POST', '/api/flows', 403, 'forbidden', { kind: 'opportunity', definitionId: defOpp, title: 'Grupo cria com valor', valueCents: 1 });
    // Definição ainda não ativa para outro modelo (rascunho) recusa novos flows.
    const draft = await ok(master, 'POST', '/api/flow-definitions', { kind: 'process', name: 'Rascunho sintético' }, 201);
    await denied(total, 'POST', '/api/flows', 409, 'definition_inactive', { kind: 'process', definitionId: draft.id, title: 'Modelo rascunho' });
    // Etapa de outro modelo não pode ser alvo de movimentação deste flow (testado no grupo de movimentação).
    stageOtherDef = stFinal;
    defProcOther = draft.id;
  });

  it('escopo: Minhas, Do grupo e Global; visão inexistente ou sem acesso responde 404 uniforme', async () => {
    // minha: responsável por o1 e f1 (mine). grupo: vê f1 pelo grupo compartilhado (Equipe) com minha.
    const mineMinha = await ok(minha, 'GET', '/api/flows');
    const idsMinha = mineMinha.items.map((i: any) => i.id);
    assert.ok(idsMinha.includes(o1) && idsMinha.includes(f1));
    assert.equal(idsMinha.includes(f2), false);
    assert.equal(idsMinha.includes(f4), false);

    const mineGrupo = await ok(grupo, 'GET', '/api/flows');
    assert.equal(mineGrupo.items.some((i: any) => i.id === f1), false, 'Minhas não inclui flow de outro responsável');
    const grupoGroup = await ok(grupo, 'GET', '/api/flows?scope=group');
    assert.ok(grupoGroup.items.some((i: any) => i.id === f1), 'grupo compartilhado enxerga o flow');
    assert.equal(grupoGroup.items.some((i: any) => i.id === f2), false, 'f2 atribuído a grupo sem o ator');
    await denied(grupo, 'GET', '/api/flows?scope=global', 403, 'forbidden');

    const globalProfileIdForLookup = await profileId(orgA, 'Flow global sintético');
    await admin.query("DELETE FROM access_profile_permissions WHERE organization_id=$1 AND profile_id=$2 AND permission='flow.view_global'", [orgA, globalProfileIdForLookup]);
    try {
      await denied(globalActor, 'GET', '/api/flows?scope=global', 403, 'forbidden');
    } finally {
      await admin.query("INSERT INTO access_profile_permissions(organization_id,profile_id,permission) VALUES($1,$2,'flow.view_global')", [orgA, globalProfileIdForLookup]);
    }
    await denied(minha, 'GET', '/api/flows?scope=global', 403, 'forbidden');
    await denied(minha, 'GET', '/api/flows?limit=101', 400, 'validation_error');
    await denied(minha, 'GET', '/api/flows?kind=other', 400, 'validation_error');

    // Filtro de vínculo com contato mantém a mesma visibilidade e exige leitura do contato.
    const mineByContact = await ok(minha, 'GET', `/api/flows?contactId=${contactA}`);
    assert.ok(mineByContact.items.some((i: any) => i.id === o1) && mineByContact.items.some((i: any) => i.id === f1));
    assert.equal(mineByContact.items.every((i: any) => [o1, f1].includes(i.id)), true);
    const groupByContact = await ok(grupo, 'GET', `/api/flows?scope=group&contactId=${contactA}`);
    assert.deepEqual(groupByContact.items.map((i: any) => i.id).sort(), [o1, f1].sort());
    await denied(globalActor, 'GET', `/api/flows?contactId=${contactB}`, 404, 'not_found');
    await denied(minha, 'GET', '/api/flows?contactId=not-a-uuid', 400, 'validation_error');
    await denied(revog, 'GET', `/api/flows?contactId=${contactA}`, 403, 'forbidden');

    // Detalhe fora do escopo, inexistente, malformado e de outra organização: mesma resposta 404.
    const notVisible = await api(minha, 'GET', `/api/flows/${f2}`);
    const missing = await api(minha, 'GET', `/api/flows/${randomUUID()}`);
    const malformed = await api(minha, 'GET', '/api/flows/nao-e-uuid');
    assert.equal(notVisible.statusCode, 404);
    assert.equal(missing.statusCode, 404);
    assert.equal(malformed.statusCode, 404);
    assert.equal(notVisible.json().error.message, missing.json().error.message);
    assert.equal(notVisible.json().error.code, missing.json().error.code);
    await denied(masterB, 'GET', `/api/flows/${o1}`, 404, 'not_found');
    await denied(masterB, 'PATCH', `/api/flows/${o1}`, 404, 'not_found', { title: 'Outra organização', expectedVersion: 1 });
    await denied(semFlow, 'GET', `/api/flows/${o1}`, 403, 'forbidden');

    // Uma permissão legada não amplia a visibilidade para flows de terceiros.
    const globalProfileId = await profileId(orgA, 'Flow global sintético');
    await admin.query("DELETE FROM access_profile_permissions WHERE organization_id=$1 AND profile_id=$2 AND permission='flow.view_global'", [orgA, globalProfileId]);
    try {
      await denied(globalActor, 'GET', `/api/flows/${f4}`, 404, 'not_found');
    } finally {
      await admin.query("INSERT INTO access_profile_permissions(organization_id,profile_id,permission) VALUES($1,$2,'flow.view_global')", [orgA, globalProfileId]);
    }
    // Resumo: sem flow.value.view não há soma financeira.
    const sumMinha = await ok(minha, 'GET', '/api/flows/summary?kind=opportunity');
    assert.equal(sumMinha.byStage.every((s: any) => !('valueCents' in s)), true);
    const sumTotal = await ok(total, 'GET', '/api/flows/summary?kind=opportunity&scope=group');
    assert.ok(sumTotal.byStage.some((s: any) => s.valueCents === '250000'));
    assert.ok(sumTotal.openCount >= 2);
    await denied(minha, 'GET', '/api/flows/summary?scope=global', 403, 'forbidden');
  });

  it('escopo Equipe (C-14): só participação em grupo Equipe ativo amplia a visão do grupo', async () => {
    const masterProfile = await profileId(orgA, 'Master');
    const idGrupoUser = (await admin.query('SELECT id FROM users WHERE organization_id = $1 AND email_norm = $2', [orgA, `grupo-${orgA.slice(0, 8)}@test.local`])).rows[0].id;
    const uNaoEq = await makeUser(orgA, masterProfile, 'c14-naoeq');
    const uEqInat = await makeUser(orgA, masterProfile, 'c14-eqinat');
    const uEqAt = await makeUser(orgA, masterProfile, 'c14-eqat');
    const uOut = await makeUser(orgA, masterProfile, 'c14-fora');
    const gNaoEq = await makeGroup(orgA, 'Grupo não-Equipe C14', false);
    const gEqInat = await makeGroup(orgA, 'Equipe inativa C14', true);
    const gEqAt = await makeGroup(orgA, 'Equipe ativa C14', true);
    await addMember(gNaoEq, idGrupoUser, orgA);
    await addMember(gNaoEq, uNaoEq, orgA);
    await addMember(gEqInat, idGrupoUser, orgA);
    await addMember(gEqInat, uEqInat, orgA);
    await addMember(gEqAt, idGrupoUser, orgA);
    await addMember(gEqAt, uEqAt, orgA);

    // Criados enquanto os grupos ainda estão ativos (a atribuição exige grupo ativo).
    const create = async (title: string, responsibleUserId: string, extra: Record<string, unknown> = {}) =>
      (await ok(master, 'POST', '/api/flows', { kind: 'opportunity', definitionId: defOpp, title, responsibleUserId, ...extra }, 201)).id as string;
    const fRespNaoEq = await create('C14 responsável em grupo não-Equipe', uNaoEq);
    const fRespEqInat = await create('C14 responsável em Equipe inativa', uEqInat);
    const fGrpNaoEq = await create('C14 atribuído a grupo não-Equipe', uOut, { groupIds: [gNaoEq] });
    const fGrpEqInat = await create('C14 atribuído a Equipe inativa', uOut, { groupIds: [gEqInat] });
    const fRespEqAt = await create('C14 responsável em Equipe ativa', uEqAt);
    const fGrpEqAt = await create('C14 atribuído a Equipe ativa', uOut, { groupIds: [gEqAt] });

    await admin.query('UPDATE access_groups SET active = false WHERE id = $1', [gEqInat]);

    const seen = (await ok(grupo, 'GET', '/api/flows?scope=group&limit=100')).items.map((i: any) => i.id);
    for (const id of [fRespNaoEq, fRespEqInat, fGrpNaoEq, fGrpEqInat]) {
      assert.equal(seen.includes(id), false, 'grupo não-Equipe ou Equipe inativa não revela flow');
    }
    for (const id of [fRespEqAt, fGrpEqAt]) {
      assert.ok(seen.includes(id), 'participação em Equipe ativa habilita a visão do grupo');
    }
    // Detalhe segue a mesma regra: fora da visão responde 404 uniforme.
    for (const id of [fRespNaoEq, fGrpEqInat]) {
      assert.equal((await api(grupo, 'GET', `/api/flows/${id}`)).statusCode, 404);
    }
    assert.equal((await ok(grupo, 'GET', `/api/flows/${fGrpEqAt}`)).id, fGrpEqAt);
    await denied(grupo, 'PUT', `/api/flows/${fGrpEqAt}/assignment`, 403, 'forbidden', {
      responsibleUserId: grupo.userId, userIds: [], groupIds: [], expectedVersion: await flowVersion(grupo, fGrpEqAt),
    });
    // Minhas não muda: o ator não é responsável nem atribuído direto nesses flows.
    const mine = (await ok(grupo, 'GET', '/api/flows?limit=100')).items.map((i: any) => i.id);
    assert.equal([fRespEqAt, fGrpEqAt].some((id) => mine.includes(id)), false);
  });

  it('visibilidade pela permissão de atribuição e revogação vale na próxima requisição', async () => {
    // Atribuir f4 a minha pelo total: passa a aparecer em Minhas da minha.
    await ok(total, 'PUT', `/api/flows/${f4}/assignment`, {
      responsibleUserId: total.userId, userIds: [minha.userId], groupIds: [], expectedVersion: await flowVersion(total, f4),
    });
    assert.ok((await ok(minha, 'GET', '/api/flows')).items.some((i: any) => i.id === f4));
    // Atribuição pela minha (sem flow.assign) é recusada.
    await denied(minha, 'PUT', `/api/flows/${f4}/assignment`, 403, 'forbidden', {
      responsibleUserId: minha.userId, userIds: [], groupIds: [], expectedVersion: await flowVersion(total, f4),
    });
    // Responsável inativo ou de outra organização é recusado.
    await denied(total, 'PUT', `/api/flows/${f4}/assignment`, 400, 'validation_error', {
      responsibleUserId: inactiveId, userIds: [], groupIds: [], expectedVersion: await flowVersion(total, f4),
    });
    // Versão defasada é conflito.
    await denied(total, 'PUT', `/api/flows/${f4}/assignment`, 409, 'version_conflict', {
      responsibleUserId: total.userId, userIds: [], groupIds: [], expectedVersion: 999,
    });

    // Revogação: o usuário perde flow.view na próxima chamada, sem novo login.
    assert.equal((await api(revog, 'GET', '/api/flows')).statusCode, 200);
    await admin.query(`DELETE FROM access_profile_permissions WHERE profile_id = $1 AND permission = 'flow.view'`, [revogProfileId]);
    await denied(revog, 'GET', '/api/flows', 403, 'forbidden');
  });

  // ---------- Edição, tags e atribuição ----------

  it('edição: flow.edit, valor só com flow.value.view, versão e encerramento', async () => {
    await denied(minha, 'PATCH', `/api/flows/${o1}`, 403, 'forbidden', { valueCents: 500, expectedVersion: await flowVersion(minha, o1) });
    const edited = await ok(minha, 'PATCH', `/api/flows/${o1}`, {
      title: 'Oportunidade Sintética Editada', expectedCloseOn: '2026-12-31', expectedVersion: await flowVersion(minha, o1),
    });
    assert.equal(edited.title, 'Oportunidade Sintética Editada');
    assert.equal(edited.expectedCloseOn, '2026-12-31');
    await denied(minha, 'PATCH', `/api/flows/${o1}`, 409, 'version_conflict', { title: 'Velha versão', expectedVersion: 1 });
    await denied(minha, 'PATCH', `/api/flows/${o1}`, 400, 'validation_error', { expectedCloseOn: '2026-02-31', expectedVersion: edited.version });
    await denied(minha, 'PATCH', `/api/flows/${o1}`, 400, 'validation_error', { stageId: stGanho, expectedVersion: edited.version });
    await denied(minha, 'PATCH', `/api/flows/${o1}`, 404, 'not_found', { contactId: contactB, expectedVersion: edited.version });

    // Tags do flow: somente tipo 'flow' ativo da mesma organização.
    const tagged = await ok(minha, 'PUT', `/api/flows/${o1}/tags`, { tagIds: [tagFlow] });
    assert.equal(tagged.tags.length, 1);
    await denied(minha, 'PUT', `/api/flows/${o1}/tags`, 400, 'validation_error', { tagIds: [tagContact] });
    await denied(grupo, 'PUT', `/api/flows/${o1}/tags`, 403, 'forbidden', { tagIds: [tagFlow] });
    const byTag = await ok(minha, 'GET', `/api/flows?tagId=${tagFlow}`);
    assert.ok(byTag.items.some((i: any) => i.id === o1));
    await denied(minha, 'GET', `/api/flows?tagId=nao-uuid`, 400, 'validation_error');
    // Remover tags funciona e registra evento.
    await ok(minha, 'PUT', `/api/flows/${o1}/tags`, { tagIds: [] });
  });

  // ---------- Checklist, movimentação e terminalidade ----------

  it('checklist: trava da etapa, exceções aprovadas, motivo obrigatório e encerramento com pendência', async () => {
    // O1 está em Novo com 1 item padrão pendente: sair para Proposta é bloqueado.
    const v1 = await flowVersion(minha, o1);
    await denied(minha, 'POST', `/api/flows/${o1}/move`, 409, 'checklist_pending', { stageId: stProposta, expectedVersion: v1 });
    // Item padrão concluído com observação; a observação não vai para a linha do tempo.
    const done = await ok(minha, 'POST', `/api/flows/${o1}/checklist/${itQualif}/complete`, { note: SENTINEL });
    assert.equal(done.done, true);
    await denied(minha, 'POST', `/api/flows/${o1}/checklist/${itQualif}/complete`, 409, 'already_done', {});
    await denied(minha, 'POST', `/api/flows/${o1}/checklist/${randomUUID()}/complete`, 404, 'not_found', {});
    // Item de outra etapa não pertence ao estágio atual.
    await denied(minha, 'POST', `/api/flows/${o1}/checklist/${itColeta1}/complete`, 404, 'not_found', {});
    // Versão defasada no movimento.
    const moved = await ok(minha, 'POST', `/api/flows/${o1}/move`, { stageId: stProposta, expectedVersion: v1 });
    assert.equal(moved.stageId, stProposta);
    // Reabrir o item de Novo não é possível: o item não pertence mais à etapa atual.
    await denied(minha, 'POST', `/api/flows/${o1}/checklist/${itQualif}/reopen`, 404, 'not_found', {});
    // Mover para ganho exige flow.close: minha não tem.
    await denied(minha, 'POST', `/api/flows/${o1}/move`, 403, 'forbidden', { stageId: stGanho, expectedVersion: moved.version });
    // Etapa de outro modelo não pode ser alvo.
    await denied(minha, 'POST', `/api/flows/${o1}/move`, 409, 'stage_unavailable', { stageId: stageOtherDef, expectedVersion: moved.version });

    // Oportunidade ganha: exceção aprovada; total tem flow.close e participa do grupo que enxerga o flow.
    await addMember(groupEquipe, total.userId, orgA);
    const won = await ok(total, 'POST', `/api/flows/${o1}/move`, { stageId: stGanho, expectedVersion: moved.version });
    assert.equal(won.status, 'won');
    await denied(total, 'POST', `/api/flows/${o1}/move`, 409, 'flow_closed', { stageId: stProposta, expectedVersion: won.version });
    await denied(minha, 'PATCH', `/api/flows/${o1}`, 409, 'flow_closed', { title: 'Depois de ganho', expectedVersion: won.version });
    await admin.query('DELETE FROM group_members WHERE organization_id=$1 AND group_id=$2 AND user_id=$3', [orgA, groupEquipe, total.userId]);

    // O2: oportunidade com valor; perda exige motivo de perda ativo.
    o2 = (await ok(total, 'POST', '/api/flows', { kind: 'opportunity', definitionId: defOpp, title: 'Oportunidade perdida sintética', valueCents: 9900 }, 201)).id;
    const v2 = await flowVersion(total, o2);
    await denied(total, 'POST', `/api/flows/${o2}/move`, 400, 'validation_error', { stageId: stPerdido, expectedVersion: v2 });
    await denied(total, 'POST', `/api/flows/${o2}/move`, 400, 'validation_error', { stageId: stPerdido, closeReasonId: reasonCancel, expectedVersion: v2 });
    await denied(total, 'POST', `/api/flows/${o2}/move`, 400, 'validation_error', { stageId: stPerdido, closeReasonId: reasonLossInactive, expectedVersion: v2 });
    // Perdido é exceção aprovada: a pendência padrão não bloqueia, mas gera evento de exceção.
    const lost = await ok(total, 'POST', `/api/flows/${o2}/move`, { stageId: stPerdido, closeReasonId: reasonLoss, expectedVersion: v2 });
    assert.equal(lost.status, 'lost');
    const tl2 = await ok(total, 'GET', `/api/flows/${o2}/timeline`);
    assert.ok(tl2.items.some((e: any) => e.eventType === 'checklist_bypassed'));
    assert.ok(tl2.items.some((e: any) => e.eventType === 'closed' && e.status === 'lost' && e.closeReasonId === reasonLoss));

    // Processo P1: coleta com 2 itens; implantação com 1 item; encerramento com pendência é exceção.
    p1 = (await ok(minha, 'POST', '/api/flows', {
      kind: 'process', definitionId: defProc, title: 'Processo Sintético P1', contactId: contactA,
    }, 201)).id;
    await denied(minha, 'POST', `/api/flows/${p1}/move`, 409, 'checklist_pending', { stageId: stImplant, expectedVersion: await flowVersion(minha, p1) });
    await ok(minha, 'POST', `/api/flows/${p1}/checklist/${itColeta1}/complete`, { note: SENTINEL });
    await ok(minha, 'POST', `/api/flows/${p1}/checklist/${itColeta2}/complete`, {});
    await ok(minha, 'POST', `/api/flows/${p1}/checklist/${itColeta2}/reopen`, {});
    await denied(minha, 'POST', `/api/flows/${p1}/checklist/${itColeta2}/reopen`, 409, 'not_done', {});
    await ok(minha, 'POST', `/api/flows/${p1}/checklist/${itColeta2}/complete`, {});
    const toImpl = await ok(minha, 'POST', `/api/flows/${p1}/move`, { stageId: stImplant, expectedVersion: await flowVersion(minha, p1) });
    assert.equal(toImpl.stageId, stImplant);
    const pending = await ok(minha, 'GET', `/api/flows/${p1}`);
    assert.equal(pending.pendingChecklistItems, 1);
    assert.equal(pending.checklist.length, 1);
    // Finalização normal bloqueada pela pendência; encerramento com pendência é exceção (somente processo).
    await denied(master, 'POST', `/api/flows/${p1}/move`, 409, 'checklist_pending', { stageId: stFinal, expectedVersion: toImpl.version });
    const procLostId = (await admin.query(`SELECT id FROM flow_stages WHERE organization_id = $1 AND definition_id = $2 AND role = 'lost'`, [orgA, defProc])).rows[0].id;
    await denied(master, 'POST', `/api/flows/${p1}/move`, 400, 'validation_error', { stageId: procLostId, closeWithPending: true, closeReasonId: reasonLoss, expectedVersion: toImpl.version });
    const finished = await ok(master, 'POST', `/api/flows/${p1}/move`, { stageId: stFinal, closeWithPending: true, expectedVersion: toImpl.version });
    assert.equal(finished.status, 'finished_pending');
    const tlP = await ok(master, 'GET', `/api/flows/${p1}/timeline`);
    assert.ok(tlP.items.some((e: any) => e.eventType === 'checklist_bypassed'));
    assert.ok(tlP.items.some((e: any) => e.eventType === 'checklist_completed'));
    // Linha do tempo não guarda observação nem corpo de texto.
    assert.equal(JSON.stringify(tlP).includes(SENTINEL), false);
    assert.equal(JSON.stringify(tlP).includes('Processo Sintético P1'), false);
  });

  it('processo cancelado exige motivo de cancelamento e encerra o flow', async () => {
    const p2 = (await ok(total, 'POST', '/api/flows', { kind: 'process', definitionId: defProc, title: 'Processo cancelado sintético' }, 201)).id;
    const v = await flowVersion(total, p2);
    // Cancelar sem motivo ou com motivo de perda é recusado.
    await denied(total, 'POST', `/api/flows/${p2}/move`, 400, 'validation_error', { stageId: (await admin.query(
      `SELECT id FROM flow_stages WHERE organization_id = $1 AND definition_id = $2 AND role = 'cancelled'`, [orgA, defProc])).rows[0].id, expectedVersion: v });
    const cancelStage = (await admin.query(`SELECT id FROM flow_stages WHERE organization_id = $1 AND definition_id = $2 AND role = 'cancelled'`, [orgA, defProc])).rows[0].id;
    await denied(total, 'POST', `/api/flows/${p2}/move`, 400, 'validation_error', { stageId: cancelStage, closeReasonId: reasonLoss, expectedVersion: v });
    const cancelled = await ok(total, 'POST', `/api/flows/${p2}/move`, { stageId: cancelStage, closeReasonId: reasonCancel, expectedVersion: v });
    assert.equal(cancelled.status, 'cancelled');
    const card = await ok(total, 'GET', `/api/flows/${p2}`);
    assert.ok(card.closedAt);
    assert.equal(card.closeReasonId, reasonCancel);
    // Encerrado: a trava no banco impede mudança de estado mesmo com SQL direto.
    await assert.rejects(withTenant(pool, orgA, (c) => c.query(
      `UPDATE flows SET status = 'open', closed_at = NULL WHERE id = $1`, [p2])));
  });

  it('checklist sem bypass: oportunidade cancelada e processo perdido exigem checklist concluído', async () => {
    // Oportunidade cancelada não tem exceção aprovada: pendência bloqueia e não gera checklist_bypassed.
    const oc = (await ok(total, 'POST', '/api/flows', { kind: 'opportunity', definitionId: defOpp, title: 'Oportunidade cancelada sintética' }, 201)).id;
    await denied(total, 'POST', `/api/flows/${oc}/move`, 409, 'checklist_pending', {
      stageId: stCancelado, closeReasonId: reasonCancel, expectedVersion: await flowVersion(total, oc) });
    await ok(total, 'POST', `/api/flows/${oc}/checklist/${itQualif}/complete`, {});
    const cancelledOpp = await ok(total, 'POST', `/api/flows/${oc}/move`, {
      stageId: stCancelado, closeReasonId: reasonCancel, expectedVersion: await flowVersion(total, oc) });
    assert.equal(cancelledOpp.status, 'cancelled');
    const tlOc = await ok(total, 'GET', `/api/flows/${oc}/timeline`);
    assert.equal(tlOc.items.some((e: any) => e.eventType === 'checklist_bypassed'), false);

    // Processo perdido não tem exceção aprovada: exige os dois itens de Coleta concluídos.
    const pl = (await ok(total, 'POST', '/api/flows', { kind: 'process', definitionId: defProc, title: 'Processo perdido sem bypass' }, 201)).id;
    const stLostProc = (await admin.query(`SELECT id FROM flow_stages WHERE organization_id = $1 AND definition_id = $2 AND role = 'lost'`, [orgA, defProc])).rows[0].id;
    const moveLost = async () => ok(total, 'POST', `/api/flows/${pl}/move`, {
      stageId: stLostProc, closeReasonId: reasonLoss, expectedVersion: await flowVersion(total, pl) });
    await denied(total, 'POST', `/api/flows/${pl}/move`, 409, 'checklist_pending', {
      stageId: stLostProc, closeReasonId: reasonLoss, expectedVersion: await flowVersion(total, pl) });
    await ok(total, 'POST', `/api/flows/${pl}/checklist/${itColeta1}/complete`, {});
    await denied(total, 'POST', `/api/flows/${pl}/move`, 409, 'checklist_pending', {
      stageId: stLostProc, closeReasonId: reasonLoss, expectedVersion: await flowVersion(total, pl) });
    await ok(total, 'POST', `/api/flows/${pl}/checklist/${itColeta2}/complete`, {});
    const lostProc = await moveLost();
    assert.equal(lostProc.status, 'lost');
    const tlPl = await ok(total, 'GET', `/api/flows/${pl}/timeline`);
    assert.equal(tlPl.items.some((e: any) => e.eventType === 'checklist_bypassed'), false);
  });

  it('linha do tempo: append-only para o runtime e sem corpo sensível', async () => {
    const tl = await ok(minha, 'GET', `/api/flows/${o1}/timeline?limit=50`);
    assert.ok(tl.items.length >= 4);
    assert.equal(JSON.stringify(tl).includes(SENTINEL), false);
    assert.equal(JSON.stringify(tl).includes('Oportunidade Sintética'), false);
    await denied(minha, 'GET', `/api/flows/${o1}/timeline?limit=0`, 400, 'validation_error');
    await denied(semFlow, 'GET', `/api/flows/${o1}/timeline`, 403, 'forbidden');
    await denied(grupo, 'GET', `/api/flows/${o2}/timeline`, 404, 'not_found');
    // Runtime não atualiza nem apaga eventos (privilégio e gatilho).
    await assert.rejects(withTenant(pool, orgA, (c) => c.query(
      `UPDATE flow_timeline_events SET status = NULL WHERE flow_id = $1`, [o1])));
    await assert.rejects(withTenant(pool, orgA, (c) => c.query(
      `DELETE FROM flow_timeline_events WHERE flow_id = $1`, [o1])));
    // Sem contexto de organização, nenhuma linha de flow aparece.
    const noCtx = await pool.connect();
    try {
      await noCtx.query('BEGIN');
      const n = (await noCtx.query('SELECT count(*)::int AS n FROM public.flows')).rows[0].n;
      await noCtx.query('ROLLBACK');
      assert.equal(n, 0);
    } finally {
      noCtx.release();
    }
  });

  // ---------- Tarefas internas (FLW-15 a 17) ----------

  it('tarefas: pessoal, atribuição a terceiro, conclusão com observação, reabertura e classificação por janela', async () => {
    const now = new Date();
    const b = bucketBounds(now);
    const yesterday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) - 12 * 3600_000).toISOString();
    const todayLate = new Date(new Date(b.today).getTime() + 3600_000).toISOString();
    const personal = await ok(minha, 'POST', '/api/flow-tasks', {
      title: 'Tarefa pessoal sintética', activityType: 'Reunião presencial', dueAt: yesterday, details: 'Detalhe sintético',
    }, 201);
    taskPersonal = personal.id;
    assert.equal(personal.flowId, null);
    await denied(minha, 'POST', '/api/flow-tasks', 403, 'forbidden', {
      title: 'Para outra pessoa', activityType: 'Evento', dueAt: todayLate, assigneeUserId: total.userId,
    });
    await denied(minha, 'POST', '/api/flow-tasks', 400, 'validation_error', {
      title: 'Canal inválido', activityType: 'SMS', dueAt: todayLate,
    });
    await denied(minha, 'POST', '/api/flow-tasks', 400, 'validation_error', {
      title: 'Sem fuso', activityType: 'Evento', dueAt: '2026-12-10T10:00:00',
    });
    await denied(semFlow, 'POST', '/api/flow-tasks', 403, 'forbidden', {
      title: 'Sem permissão', activityType: 'Evento', dueAt: todayLate,
    });
    // Atribuição a terceiro com flow.task.assign (total), tarefa de hoje.
    const forUs = await ok(master, 'POST', '/api/flow-tasks', {
      title: 'Tarefa para minha', activityType: 'Ligação', dueAt: todayLate, assigneeUserId: minha.userId, flowId: f1,
    }, 201);
    taskForUs = forUs.id;
    assert.equal(forUs.assigneeUserId, minha.userId);
    // Tarefa ligada a flow não visível para o ator: 404.
    await denied(minha, 'POST', '/api/flow-tasks', 404, 'not_found', {
      title: 'Flow alheio', activityType: 'Evento', dueAt: todayLate, flowId: f2,
    });

    const assigned = await ok(minha, 'GET', '/api/flow-tasks?assignment=assigned&status=open');
    const bucketOf = (id: string) => assigned.items.find((i: any) => i.id === id)?.bucket;
    assert.equal(bucketOf(taskPersonal), 'overdue');
    assert.equal(bucketOf(taskForUs), 'today');
    const onlyToday = await ok(minha, 'GET', '/api/flow-tasks?bucket=today');
    assert.ok(onlyToday.items.every((i: any) => i.bucket === 'today'));
    const created = await ok(minha, 'GET', '/api/flow-tasks?assignment=created');
    assert.ok(created.items.some((i: any) => i.id === taskPersonal));
    assert.equal(created.items.some((i: any) => i.id === taskForUs), false);
    await denied(minha, 'GET', '/api/flow-tasks?assignment=outra', 400, 'validation_error');
    await denied(minha, 'GET', '/api/flow-tasks?bucket=ano', 400, 'validation_error');

    // Janela por data: cada tarefa cai na janela esperada conforme os limites UTC.
    const later = await ok(minha, 'POST', '/api/flow-tasks', {
      title: 'Tarefa distante sintética', activityType: 'Evento', dueAt: new Date(now.getTime() + 120 * 86_400_000).toISOString(),
    }, 201);
    const listLater = await ok(minha, 'GET', '/api/flow-tasks?bucket=later');
    assert.ok(listLater.items.some((i: any) => i.id === later.id));

    // Conclusão com observação; reabertura; pessoas fora do vínculo não concluem.
    const completed = await ok(minha, 'POST', `/api/flow-tasks/${taskPersonal}/complete`, { note: SENTINEL });
    assert.equal(completed.status, 'done');
    await denied(minha, 'POST', `/api/flow-tasks/${taskPersonal}/complete`, 409, 'already_done', {});
    await denied(semFlow, 'POST', `/api/flow-tasks/${taskPersonal}/complete`, 403, 'forbidden', {});
    await denied(total, 'POST', `/api/flow-tasks/${taskPersonal}/complete`, 404, 'not_found', {});
    const doneList = await ok(minha, 'GET', '/api/flow-tasks?status=done');
    const doneTask = doneList.items.find((i: any) => i.id === taskPersonal);
    assert.ok(doneTask && doneTask.completedAt && doneTask.completionNote === SENTINEL, 'observação é devolvida ao ator da tarefa');
    const reopened = await ok(minha, 'POST', `/api/flow-tasks/${taskPersonal}/reopen`, {});
    assert.equal(reopened.status, 'open');
    await denied(minha, 'POST', `/api/flow-tasks/${taskPersonal}/reopen`, 409, 'not_done', {});

    // Tarefa ligada a flow gera evento na linha do tempo do flow, sem a observação.
    await ok(minha, 'POST', `/api/flow-tasks/${taskForUs}/complete`, { note: SENTINEL });
    const tlF1 = await ok(minha, 'GET', `/api/flows/${f1}/timeline`);
    assert.ok(tlF1.items.some((e: any) => e.eventType === 'task_completed' && e.taskId === taskForUs));
    assert.equal(JSON.stringify(tlF1).includes(SENTINEL), false);
    // Não há tarefa de contato: a tarefa não carrega contato próprio.
    assert.equal('contactId' in forUs, false);
  });

  it('checklist atribuído: usuário sem flow.view vê apenas o item atribuído e título do flow mascarado', async () => {
    // D-02/FLW-08/FLW-15: atribuição explícita dá acesso ao item em Minhas Tarefas,
    // sem ampliar a visibilidade geral do Flow nem revelar seu título.
    const privateFlow = await ok(master, 'POST', '/api/flows', {
      kind: 'opportunity', definitionId: defOpp, title: 'Flow confidencial sintético',
    }, 201);
    await admin.query(
      `INSERT INTO public.flow_checklist_assignments (organization_id, flow_id, stage_id, item_id, user_id)
       VALUES ($1, $2, $3, $4, $5) ON CONFLICT (flow_id, item_id, user_id) DO NOTHING`,
      [orgA, privateFlow.id, stNovo, itQualif, semFlow.userId],
    );
    const assigned = await ok(semFlow, 'GET', '/api/flow-tasks');
    const checklist = assigned.items.find((item: any) => item.id === `checklist:${privateFlow.id}:${itQualif}`);
    assert.ok(checklist, 'o item explicitamente atribuído aparece na lista pessoal');
    assert.equal(checklist.title, 'Qualificar contato');
    assert.equal(checklist.flowTitle, 'Flow atribuído');
    assert.equal(checklist.flowId, privateFlow.id);
    await denied(semFlow, 'GET', `/api/flows/${privateFlow.id}`, 403, 'forbidden');
    await ok(semFlow, 'POST', `/api/flows/${privateFlow.id}/checklist/${itQualif}/complete`, {});
    await ok(semFlow, 'POST', `/api/flows/${privateFlow.id}/checklist/${itQualif}/reopen`, {});
  });

  // ---------- Privacidade e logs ----------

  it('privacidade: valor só com permissão, observação de texto fora dos logs e da auditoria', async () => {
    const withValue = await ok(total, 'GET', `/api/flows/${o2}`);
    assert.equal(withValue.valueCents, 9900);
    const withoutValue = await ok(minha, 'GET', `/api/flows?kind=opportunity`);
    assert.equal(withoutValue.items.every((i: any) => !('valueCents' in i)), true);
    // Contato só aparece com contact.read; sem a permissão o nome não é lido.
    const semContato = await ok(master, 'GET', `/api/flows/${p1}`);
    assert.ok(semContato.contact, 'responsável tem contact.read');
    // Auditoria: somente ator, ação, objeto e detalhe permitido (nenhum texto livre).
    const audits = (await admin.query(
      `SELECT detail::text AS d FROM audit_events WHERE organization_id = $1 AND action LIKE 'flow%'`, [orgA])).rows;
    assert.ok(audits.length > 0);
    assert.equal(audits.some((a) => a.d.includes(SENTINEL)), false);
    // Logs da API: nenhum conteúdo de observação ou nota.
    assert.equal(logs.includes(SENTINEL), false, 'logs não contêm texto de observação');
    assert.equal(logs.includes('Oportunidade Sintética'), false, 'logs não contêm título de flow');
    assert.equal(await countSql(`SELECT count(*)::int AS n FROM flows WHERE organization_id = $1`, [orgA]) >= 5, true);
  });

  it('migração 0040: versão aplicada e permissões no CHECK do banco', async () => {
    const v = (await admin.query(`SELECT version FROM public.schema_migrations WHERE version = '0040_flows_core'`)).rowCount;
    assert.equal(v, 1);
    await assert.rejects(admin.query(
      `INSERT INTO access_profile_permissions(organization_id, profile_id, permission) VALUES($1, $2, 'flow.unknown')`,
      [orgA, await profileId(orgA, 'Agente')]));
  });

  // ---------- Automações entre flows (FLW-18): oportunidade ganha -> processo ----------

  const auto: Record<string, any> = {};

  async function makeOppDef(actor: Actor, label: string, activate = true): Promise<{ id: string; stageGanho: string; stageOpen: string }> {
    const d = await ok(actor, 'POST', '/api/flow-definitions', { kind: 'opportunity', name: `Funil FLW18 ${label}` }, 201);
    const open = await ok(actor, 'POST', `/api/flow-definitions/${d.id}/stages`, { name: `Novo FLW18 ${label}`, percent: 10, role: 'open' }, 201);
    const ganho = await ok(actor, 'POST', `/api/flow-definitions/${d.id}/stages`, { name: `Ganho FLW18 ${label}`, percent: 100, role: 'won' }, 201);
    await ok(actor, 'POST', `/api/flow-definitions/${d.id}/stages`, { name: `Perdido FLW18 ${label}`, percent: 100, role: 'lost' }, 201);
    await ok(actor, 'POST', `/api/flow-definitions/${d.id}/stages`, { name: `Cancelado FLW18 ${label}`, percent: 100, role: 'cancelled' }, 201);
    if (activate) await ok(actor, 'PATCH', `/api/flow-definitions/${d.id}`, { active: true });
    return { id: d.id, stageGanho: ganho.id, stageOpen: open.id };
  }

  async function makeProcDef(actor: Actor, label: string, activate: boolean): Promise<{ id: string; stageFirst: string }> {
    const d = await ok(actor, 'POST', '/api/flow-definitions', { kind: 'process', name: `Processo FLW18 ${label}` }, 201);
    const first = await ok(actor, 'POST', `/api/flow-definitions/${d.id}/stages`, { name: `Acolhimento FLW18 ${label}`, percent: 0, role: 'open' }, 201);
    await ok(actor, 'POST', `/api/flow-definitions/${d.id}/stages`, { name: `Andamento FLW18 ${label}`, percent: 50, role: 'open' }, 201);
    await ok(actor, 'POST', `/api/flow-definitions/${d.id}/stages`, { name: `Finalizado FLW18 ${label}`, percent: 100, role: 'finished' }, 201);
    await ok(actor, 'POST', `/api/flow-definitions/${d.id}/stages`, { name: `Perdido proc FLW18 ${label}`, percent: 100, role: 'lost' }, 201);
    await ok(actor, 'POST', `/api/flow-definitions/${d.id}/stages`, { name: `Cancelado proc FLW18 ${label}`, percent: 100, role: 'cancelled' }, 201);
    if (activate) await ok(actor, 'PATCH', `/api/flow-definitions/${d.id}`, { active: true });
    return { id: d.id, stageFirst: first.id };
  }

  async function newOppFlow(actor: Actor, title: string, withContact: boolean): Promise<string> {
    const body: Record<string, unknown> = { kind: 'opportunity', definitionId: auto.oppId, title };
    if (withContact) {
      body.contactId = contactA;
      body.companyId = auto.companyId;
    }
    return (await ok(actor, 'POST', '/api/flows', body, 201)).id;
  }

  async function winFlow(actor: Actor, id: string) {
    const v = await flowVersion(actor, id);
    return api(actor, 'POST', `/api/flows/${id}/move`, { stageId: auto.ganhoId, expectedVersion: v });
  }

  async function processesFrom(originId: string): Promise<any[]> {
    const page = await ok(master, 'GET', `/api/flows?kind=process&definitionId=${auto.procId}&scope=global&limit=100`);
    return page.items.filter((item: any) => item.title.endsWith(originId));
  }

  async function timelineOf(actor: Actor, flowId: string): Promise<any[]> {
    return (await ok(actor, 'GET', `/api/flows/${flowId}/timeline?limit=100`)).items;
  }

  it('FLW-18 · configuração: regra nasce inativa; criação exige flow.config.manage, tipos e tenant corretos', async () => {
    const stamp = Date.now().toString(36);
    const opp = await makeOppDef(master, `Vendas ${stamp}`);
    auto.oppId = opp.id;
    auto.ganhoId = opp.stageGanho;
    const proc = await makeProcDef(master, `Onboarding ${stamp}`, true);
    auto.procId = proc.id;
    auto.procFirst = proc.stageFirst;
    const procAlt = await makeProcDef(master, `Alternativo ${stamp}`, true);
    auto.procAltId = procAlt.id;
    const draft = await makeProcDef(master, `Rascunho ${stamp}`, false);
    auto.procDraftId = draft.id;

    auto.companyId = (await admin.query(
      `INSERT INTO companies(organization_id, name, legal_name, cnpj_digits) VALUES($1, 'Empresa Sintética FLW18', 'Empresa Sintética FLW18 Ltda', $2) RETURNING id`,
      [orgA, String(Date.now()).padStart(14, '7').slice(-14)])).rows[0].id;

    const rule = await ok(master, 'POST', '/api/flow-automations', { sourceDefinitionId: auto.oppId, targetDefinitionId: auto.procId }, 201);
    auto.rule = rule.id;
    assert.equal(rule.active, false, 'regra nasce inativa');
    assert.equal(rule.configRevision, 1);
    assert.equal(rule.source.kind, 'opportunity');
    assert.equal(rule.target.kind, 'process');

    await denied(master, 'POST', '/api/flow-automations', 409, 'duplicate', { sourceDefinitionId: auto.oppId, targetDefinitionId: auto.procId });
    await denied(master, 'POST', '/api/flow-automations', 400, 'validation_error', { sourceDefinitionId: auto.procId, targetDefinitionId: auto.procId });
    await denied(master, 'POST', '/api/flow-automations', 400, 'validation_error', { sourceDefinitionId: auto.oppId, targetDefinitionId: auto.oppId });
    await denied(master, 'POST', '/api/flow-automations', 400, 'validation_error', { sourceDefinitionId: auto.oppId, targetDefinitionId: auto.procId, extra: 1 });

    // Modelo de outra organização responde igual a identificador inexistente (não vaza existência).
    const defB = await ok(masterB, 'POST', '/api/flow-definitions', { kind: 'opportunity', name: 'Funil FLW18 Outra Org' }, 201);
    const crossRes = await api(master, 'POST', '/api/flow-automations', { sourceDefinitionId: defB.id, targetDefinitionId: auto.procId });
    const missRes = await api(master, 'POST', '/api/flow-automations', { sourceDefinitionId: randomUUID(), targetDefinitionId: auto.procId });
    assert.equal(crossRes.statusCode, 400);
    assert.equal(missRes.statusCode, 400);
    assert.deepEqual(crossRes.json().error, { code: missRes.json().error.code, message: missRes.json().error.message });

    // Sem flow.config.manage: 403 antes de qualquer leitura. Sem sessão: 401.
    await denied(minha, 'GET', '/api/flow-automations', 403, 'forbidden');
    await denied(minha, 'POST', '/api/flow-automations', 403, 'forbidden', { sourceDefinitionId: auto.oppId, targetDefinitionId: auto.procId });
    await denied(minha, 'GET', `/api/flow-automations/${auto.rule}/preview`, 403, 'forbidden');
    await denied(minha, 'POST', `/api/flow-automations/${auto.rule}/activate`, 403, 'forbidden', { reviewToken: '0'.repeat(64) });
    const sem = await api(null, 'GET', '/api/flow-automations');
    assert.equal(sem.statusCode, 401);

    const list = await ok(master, 'GET', '/api/flow-automations');
    assert.ok(list.items.some((i: any) => i.id === auto.rule && i.active === false));
  });

  it('FLW-18 · prévia é somente leitura: sem escrita, sem pessoas e com contagens e token de revisão', async () => {
    const counts = async () => ({
      rules: await countSql('SELECT count(*)::int AS n FROM public.flow_automation_rules WHERE organization_id = $1', [orgA]),
      execs: await countSql('SELECT count(*)::int AS n FROM public.flow_automation_executions WHERE organization_id = $1', [orgA]),
      flows: await countSql('SELECT count(*)::int AS n FROM public.flows WHERE organization_id = $1', [orgA]),
      timeline: await countSql('SELECT count(*)::int AS n FROM public.flow_timeline_events WHERE organization_id = $1', [orgA]),
      audit: await countSql(`SELECT count(*)::int AS n FROM public.audit_events WHERE organization_id = $1 AND action LIKE 'flow_automation%'`, [orgA]),
    });
    const before = await counts();
    const pv = await ok(master, 'GET', `/api/flow-automations/${auto.rule}/preview`);
    assert.deepEqual(await counts(), before, 'prévia não grava nada');
    assert.match(pv.reviewToken, /^[0-9a-f]{64}$/);
    assert.equal(pv.ready, true);
    assert.equal(pv.target.firstOpenStage.id, auto.procFirst);
    assert.deepEqual(pv.counts, { wonOpportunities: 0, wouldCreate: 0, skippedNoContact: 0, alreadyProcessed: 0 });
    assert.equal(pv.effect.retroactive, false);
    assert.ok(!JSON.stringify(pv).includes('Contato Sintético'), 'prévia não devolve pessoas');
    auto.token1 = pv.reviewToken;
  });

  it('FLW-18 · ativação exige prévia atual: token ausente, antigo ou divergente é recusado; config ativa é travada', async () => {
    await denied(master, 'POST', `/api/flow-automations/${auto.rule}/activate`, 400, 'validation_error', {});
    await denied(master, 'POST', `/api/flow-automations/${auto.rule}/activate`, 400, 'validation_error', { reviewToken: 'curto' });
    await denied(master, 'POST', `/api/flow-automations/${auto.rule}/activate`, 409, 'review_stale', { reviewToken: '0'.repeat(64) });

    // Trocar o destino com a regra inativa muda a revisão: o token da prévia anterior vira stale.
    const changed = await ok(master, 'PATCH', `/api/flow-automations/${auto.rule}`, { targetDefinitionId: auto.procAltId });
    assert.equal(changed.configRevision, 2);
    await denied(master, 'POST', `/api/flow-automations/${auto.rule}/activate`, 409, 'review_stale', { reviewToken: auto.token1 });
    await ok(master, 'PATCH', `/api/flow-automations/${auto.rule}`, { targetDefinitionId: auto.procId });
    const pv2 = await ok(master, 'GET', `/api/flow-automations/${auto.rule}/preview`);
    assert.equal(pv2.rule.configRevision, 3);
    // Destino inválido (tipo oportunidade) na troca é 400, tenant incompatível também.
    await denied(master, 'PATCH', `/api/flow-automations/${auto.rule}`, 400, 'validation_error', { targetDefinitionId: auto.oppId });

    const act = await ok(master, 'POST', `/api/flow-automations/${auto.rule}/activate`, { reviewToken: pv2.reviewToken });
    assert.equal(act.active, true);
    assert.equal(act.configRevision, 3);
    // Ativa: configuração travada; reativar é idempotente.
    await denied(master, 'PATCH', `/api/flow-automations/${auto.rule}`, 409, 'rule_active', { targetDefinitionId: auto.procAltId });
    assert.equal((await ok(master, 'POST', `/api/flow-automations/${auto.rule}/activate`, { reviewToken: pv2.reviewToken })).active, true);
  });

  it('FLW-18 · oportunidade ganha cria um processo com mesmo contato, empresa e responsável, primeira etapa, aberto e sem valor', async () => {
    const o1 = await newOppFlow(minha, 'Oportunidade FLW18 sucesso', true);
    auto.o1 = o1;
    const moved = await winFlow(master, o1);
    assert.equal(moved.statusCode, 200, moved.body);
    assert.equal(moved.json().status, 'won');
    assert.deepEqual(moved.json().automations, [{ ruleId: auto.rule, status: 'created', reasonCode: null }]);

    const procs = await processesFrom(o1);
    assert.equal(procs.length, 1, 'exatamente um processo');
    const p = procs[0];
    assert.equal(p.status, 'open');
    assert.equal(p.stage.id, auto.procFirst);
    assert.equal(p.contact.id, contactA);
    assert.equal(p.company.id, auto.companyId);
    assert.equal(p.responsible.userId, minha.userId, 'responsável copiado da origem');
    assert.equal(p.valueCents, null, 'processo sem valor');
    assert.ok(p.title.startsWith('Processo FLW18 Onboarding') && p.title.endsWith(`· ${o1}`), 'título rastreável ao modelo e à origem');

    const tl = await timelineOf(master, o1);
    const run = tl.find((e: any) => e.eventType === 'automation_run');
    assert.ok(run, 'origem registra execução na linha do tempo');
    assert.equal(run.origin, 'automation');
    assert.equal(run.automationRuleId, auto.rule);
    assert.equal(run.automationOutcome, 'created');
    const ctl = await timelineOf(master, p.id);
    const created = ctl.find((e: any) => e.eventType === 'created');
    assert.equal(created.origin, 'automation');
    assert.equal(created.automationRuleId, auto.rule);
  });

  it('FLW-18 · repetição e concorrência: dois ganhos simultâneos do mesmo flow geram um único processo', async () => {
    const o2 = await newOppFlow(minha, 'Oportunidade FLW18 concorrente', true);
    const v = await flowVersion(master, o2);
    const body = { stageId: auto.ganhoId, expectedVersion: v };
    const [a, b] = await Promise.all([
      api(master, 'POST', `/api/flows/${o2}/move`, body),
      api(master, 'POST', `/api/flows/${o2}/move`, body),
    ]);
    const codes = [a.statusCode, b.statusCode].sort();
    assert.deepEqual(codes, [200, 409], `um vence e outro é recusado: ${a.statusCode}/${b.statusCode}`);
    assert.equal((await processesFrom(o2)).length, 1);
    assert.equal(await countSql('SELECT count(*)::int AS n FROM public.flow_automation_executions WHERE organization_id = $1 AND rule_id = $2 AND source_flow_id = $3', [orgA, auto.rule, o2]), 1);
  });

  it('FLW-18 · sem contato na origem: resultado skipped com código, sem processo parcial, fechamento não bloqueado', async () => {
    const o3 = await newOppFlow(minha, 'Oportunidade FLW18 sem contato', false);
    auto.o3 = o3;
    const moved = await winFlow(master, o3);
    assert.equal(moved.statusCode, 200, moved.body);
    assert.equal(moved.json().status, 'won');
    assert.deepEqual(moved.json().automations, [{ ruleId: auto.rule, status: 'skipped', reasonCode: 'no_contact' }]);
    assert.equal((await processesFrom(o3)).length, 0, 'nenhum processo parcial');
    const row = (await admin.query(
      'SELECT status, reason_code, created_flow_id FROM public.flow_automation_executions WHERE organization_id = $1 AND rule_id = $2 AND source_flow_id = $3',
      [orgA, auto.rule, o3])).rows[0];
    assert.deepEqual(row, { status: 'skipped', reason_code: 'no_contact', created_flow_id: null });
    const run = (await timelineOf(master, o3)).find((e: any) => e.eventType === 'automation_run');
    assert.equal(run.automationOutcome, 'skipped');
    assert.equal(run.automationReason, 'no_contact');
  });

  it('FLW-18 · destino inativo: prévia indica não pronto e o ganho registra skipped target_inactive', async () => {
    await ok(master, 'PATCH', `/api/flow-definitions/${auto.procId}`, { active: false });
    const pv = await ok(master, 'GET', `/api/flow-automations/${auto.rule}/preview`);
    assert.equal(pv.ready, false);
    assert.equal(pv.target.active, false);
    // A regra continua ativa (inativar o destino não altera a configuração); o ganho registra o motivo.
    const o4 = await newOppFlow(minha, 'Oportunidade FLW18 destino inativo', true);
    const moved = await winFlow(master, o4);
    assert.equal(moved.statusCode, 200, moved.body);
    assert.deepEqual(moved.json().automations, [{ ruleId: auto.rule, status: 'skipped', reasonCode: 'target_inactive' }]);
    assert.equal((await processesFrom(o4)).length, 0);
    await ok(master, 'PATCH', `/api/flow-definitions/${auto.procId}`, { active: true });
  });

  it('FLW-18 · destino sem etapa aberta ativa: skipped no_open_stage, sem processo', async () => {
    await admin.query(`UPDATE public.flow_stages SET active = false WHERE definition_id = $1 AND role = 'open'`, [auto.procId]);
    try {
      const o5 = await newOppFlow(minha, 'Oportunidade FLW18 sem etapa', true);
      const moved = await winFlow(master, o5);
      assert.equal(moved.statusCode, 200, moved.body);
      assert.deepEqual(moved.json().automations, [{ ruleId: auto.rule, status: 'skipped', reasonCode: 'no_open_stage' }]);
      assert.equal((await processesFrom(o5)).length, 0);
    } finally {
      await admin.query(`UPDATE public.flow_stages SET active = true WHERE definition_id = $1 AND role = 'open'`, [auto.procId]);
    }
  });

  it('FLW-18 · falha durante a automação desfaz o ganho inteiro (transação única)', async () => {
    const o6 = await newOppFlow(minha, 'Oportunidade FLW18 rollback', true);
    const before = await ok(master, 'GET', `/api/flows/${o6}`);
    await admin.query(`CREATE OR REPLACE FUNCTION public.qa_block_flw18() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'falha sintética FLW18'; END $$`);
    await admin.query(`CREATE TRIGGER qa_block_flw18 BEFORE INSERT ON public.flow_automation_executions
      FOR EACH ROW WHEN (NEW.rule_id = '${auto.rule}'::uuid) EXECUTE FUNCTION public.qa_block_flw18()`);
    try {
      const moved = await winFlow(master, o6);
      assert.equal(moved.statusCode, 500, `falha sintética vira erro: ${moved.statusCode}`);
    } finally {
      await admin.query('DROP TRIGGER IF EXISTS qa_block_flw18 ON public.flow_automation_executions');
      await admin.query('DROP FUNCTION IF EXISTS public.qa_block_flw18()');
    }
    const after = await ok(master, 'GET', `/api/flows/${o6}`);
    assert.equal(after.status, 'open', 'o flow continua aberto');
    assert.equal(after.version, before.version, 'versão inalterada');
    assert.equal((await processesFrom(o6)).length, 0, 'nenhum processo parcial');
    assert.equal(await countSql('SELECT count(*)::int AS n FROM public.flow_automation_executions WHERE organization_id = $1 AND source_flow_id = $2', [orgA, o6]), 0);
    assert.equal((await timelineOf(master, o6)).filter((e: any) => e.eventType === 'closed' || e.eventType === 'automation_run').length, 0);
  });

  it('FLW-18 · tenant cruzado: regra de outra organização responde 404 igual a inexistente', async () => {
    const missing = randomUUID();
    const probes: Array<[string, string, unknown?]> = [
      ['GET', `/api/flow-automations/${auto.rule}/preview`],
      ['PATCH', `/api/flow-automations/${auto.rule}`, { targetDefinitionId: auto.procAltId }],
      ['POST', `/api/flow-automations/${auto.rule}/activate`, { reviewToken: '0'.repeat(64) }],
      ['POST', `/api/flow-automations/${auto.rule}/deactivate`, {}],
      ['GET', `/api/flow-automations/${auto.rule}/executions`],
    ];
    for (const [method, url, body] of probes) {
      const cross = await api(masterB, method, url, body);
      const none = await api(masterB, method, url.replace(auto.rule, missing), body);
      assert.equal(cross.statusCode, 404, `${method} ${url} de outra organização`);
      assert.equal(none.statusCode, 404);
      assert.deepEqual(cross.json().error, none.json().error, 'mesma resposta para existente e inexistente');
    }
    // Leitura da lista e do executions do tenant B não enxergam a regra A.
    const listB = await ok(masterB, 'GET', '/api/flow-automations');
    assert.ok(!listB.items.some((i: any) => i.id === auto.rule));
  });

  it('FLW-18 · execuções são auditáveis por código e contagem; auditoria e logs sem conteúdo de contato', async () => {
    const ex = await ok(master, 'GET', `/api/flow-automations/${auto.rule}/executions?limit=100`);
    const statuses = ex.items.map((i: any) => `${i.status}:${i.reasonCode ?? ''}`).sort();
    assert.ok(statuses.includes('created:'));
    assert.ok(statuses.includes('skipped:no_contact'));
    assert.ok(statuses.includes('skipped:target_inactive'));
    assert.ok(statuses.includes('skipped:no_open_stage'));
    assert.ok(ex.items.every((i: any) => !('contact' in i) && !('title' in i)), 'execução não carrega dados de contato ou título');
    const audits = (await admin.query(
      `SELECT detail FROM public.audit_events WHERE organization_id = $1 AND action = 'flow_automation_executed'`, [orgA])).rows;
    assert.ok(audits.length >= 4);
    for (const a of audits) {
      for (const key of Object.keys(a.detail)) assert.ok(['status', 'reason'].includes(key), `chave de auditoria inesperada: ${key}`);
    }
    assert.ok(!logs.includes('Contato Sintético A'), 'logs sem nome de contato');
    assert.ok(!logs.includes(SENTINEL));
  });

  it('FLW-18 · integridade no banco: regra ativa travada, execução só com processo correto e append-only', async () => {
    // Regra ativa não troca de destino, mesmo por papel administrativo (gatilho).
    await assert.rejects(admin.query(
      'UPDATE public.flow_automation_rules SET target_definition_id = $2 WHERE id = $1', [auto.rule, auto.procAltId]),
      (err: any) => err.code === '23514');
    // Ativação sem origem ou destino ativos é recusada pelo banco.
    const draftOpp = await makeOppDef(master, `Rascunho banco ${Date.now().toString(36)}`, false);
    const rascunho = await admin.query(
      `INSERT INTO flow_automation_rules(organization_id, source_definition_id, target_definition_id, created_by_user_id)
       VALUES($1, $2, $3, $4) RETURNING id`, [orgA, draftOpp.id, auto.procId, master.userId]);
    await assert.rejects(admin.query('UPDATE public.flow_automation_rules SET active = true WHERE id = $1', [rascunho.rows[0].id]),
      (err: any) => err.code === '23514');

    // Runtime: não apaga regra nem execução; não cria execução de processo de outro modelo.
    await assert.rejects(withTenant(pool, orgA, (c) => c.query('DELETE FROM public.flow_automation_rules WHERE id = $1', [auto.rule])),
      (err: any) => err.code === '42501');
    await assert.rejects(withTenant(pool, orgA, (c) => c.query('UPDATE public.flow_automation_executions SET status = status')),
      (err: any) => err.code === '42501');
    await assert.rejects(withTenant(pool, orgA, (c) => c.query('DELETE FROM public.flow_automation_executions')),
      (err: any) => err.code === '42501');
    const outro = await newOppFlow(minha, 'Oportunidade FLW18 integridade', true);
    // Processo "criado" que é uma oportunidade (não o destino da regra) é recusado pelo gatilho da execução.
    await assert.rejects(withTenant(pool, orgA, (c) => c.query(
      `INSERT INTO public.flow_automation_executions (organization_id, rule_id, source_flow_id, source_kind, status, created_flow_id, actor_user_id)
       VALUES ($1, $2, $3, 'opportunity', 'created', $4, $5)`,
      [orgA, auto.rule, auto.o1, outro, master.userId])),
      (err: any) => err.code === '23514');
    // RLS: a regra não aparece para outra organização mesmo com acesso direto.
    const rlsCount = await withTenant(pool, orgB, async (c) => (await c.query(
      'SELECT count(*)::int AS n FROM public.flow_automation_rules WHERE id = $1', [auto.rule])).rows[0].n);
    assert.equal(rlsCount, 0);
  });

  it('FLW-18 · desativar interrompe novos ganhos e preserva o histórico; reativar exige nova prévia', async () => {
    const deact = await ok(master, 'POST', `/api/flow-automations/${auto.rule}/deactivate`, {});
    assert.equal(deact.active, false);
    const o7 = await newOppFlow(minha, 'Oportunidade FLW18 regra inativa', true);
    const moved = await winFlow(master, o7);
    assert.equal(moved.statusCode, 200, moved.body);
    assert.deepEqual(moved.json().automations, [], 'regra inativa não executa');
    assert.equal((await processesFrom(o7)).length, 0);
    const ex = await ok(master, 'GET', `/api/flow-automations/${auto.rule}/executions?limit=100`);
    assert.ok(ex.items.some((i: any) => i.status === 'created'), 'histórico preservado');
    // Reativar com token antigo é recusado: a ativação exige prévia nova.
    await denied(master, 'POST', `/api/flow-automations/${auto.rule}/activate`, 409, 'review_stale', { reviewToken: auto.token1 });
  });

  it('CPB-27 / ORC-02 · categorias ligam funil de oportunidade e design de orçamento, com isolamento e gate', async () => {
    const initial = await ok(master, 'GET', '/api/settings/requisition-categories');
    assert.equal(initial.categories.length, 1);
    assert.equal(initial.categories[0].name, 'Padrão');
    assert.equal(initial.categories[0].isDefault, true);
    assert.equal(initial.categories[0].flowDefinitionId, null);
    assert.equal(initial.quoteCategories[0].name, 'Padrão');
    assert.equal(initial.quoteCategories[0].validityDays, 7);
    assert.ok(initial.quoteCategories[0].titleColor.startsWith('#'));
    assert.ok(initial.funnels.some((f: any) => f.id === defOpp && f.active));

    await denied(semFlow, 'GET', '/api/settings/requisition-categories', 403, 'forbidden');
    const tenantB = await ok(masterB, 'GET', '/api/settings/requisition-categories');
    assert.equal(tenantB.categories.length, 1);
    assert.ok(!tenantB.categories.some((c: any) => c.id === initial.categories[0].id));

    const design = await ok(master, 'POST', '/api/settings/quote-design-categories', {
      name: 'Oferta Clínica Sintética', title: 'Proposta de serviços', presentationMessage: 'Condição válida para avaliação.',
      titleStyle: 'gradient', titleBackgroundStart: '#123456', titleBackgroundEnd: '#654321',
      titleColor: '#FFFFFF', totalBandColor: '#112233', actionColor: '#116655', validityDays: 30,
    }, 201);
    const category = await ok(master, 'POST', '/api/settings/requisition-categories', {
      name: 'Serviços Sintéticos', flowDefinitionId: defOpp, quoteDesignCategoryId: design.id,
    }, 201);
    const configured = await ok(master, 'GET', '/api/settings/requisition-categories');
    const selected = configured.categories.find((c: any) => c.id === category.id);
    assert.equal(selected.flowName, (await admin.query('SELECT name FROM flow_definitions WHERE id=$1', [defOpp])).rows[0].name);
    assert.equal(selected.quoteDesignName, 'Oferta Clínica Sintética');
    assert.equal(configured.quoteCategories.find((q: any) => q.id === design.id).validityDays, 30);

    await denied(master, 'POST', '/api/settings/requisition-categories', 404, 'opportunity_funnel_not_found', {
      name: 'Funil de Processo Inválido', flowDefinitionId: defProc, quoteDesignCategoryId: design.id,
    });
    await denied(master, 'POST', '/api/settings/quote-design-categories', 400, 'validation_error', {
      name: 'Design Inválido', title: 'Título', presentationMessage: '', titleStyle: 'gradient',
      titleBackgroundStart: 'red', titleBackgroundEnd: '#654321', titleColor: '#FFFFFF',
      totalBandColor: '#112233', actionColor: '#116655', validityDays: 30,
    });
    await denied(master, 'PATCH', `/api/settings/requisition-categories/${initial.categories[0].id}`, 409, 'default_category_required', { active: false });
    await denied(master, 'PATCH', `/api/settings/quote-design-categories/${design.id}`, 409, 'quote_design_in_use', { active: false });

    // Race: deactivation checks for references, then pauses in a DB trigger while another
    // request tries to associate a new category. The organization lock must serialize both.
    const raceDesign = await ok(master, 'POST', '/api/settings/quote-design-categories', {
      name: 'Design Corrida Sintética', title: 'Oferta', presentationMessage: '', titleStyle: 'solid',
      titleBackgroundStart: '#123456', titleBackgroundEnd: '#654321', titleColor: '#FFFFFF',
      totalBandColor: '#112233', actionColor: '#116655', validityDays: 30,
    }, 201);
    const gateKey = '8242026121601';
    await admin.query(`CREATE OR REPLACE FUNCTION public.qa_pause_quote_design_deactivation() RETURNS trigger
      LANGUAGE plpgsql AS $$ BEGIN
        IF OLD.active AND NOT NEW.active THEN PERFORM pg_advisory_xact_lock(${gateKey}::bigint); END IF;
        RETURN NEW;
      END $$`);
    await admin.query(`CREATE TRIGGER qa_pause_quote_design_deactivation BEFORE UPDATE OF active
      ON public.quote_design_categories FOR EACH ROW WHEN (OLD.active AND NOT NEW.active)
      EXECUTE FUNCTION public.qa_pause_quote_design_deactivation()`);
    const raceGate = await admin.connect();
    await raceGate.query('BEGIN');
    await raceGate.query('SELECT pg_advisory_xact_lock($1::bigint)', [gateKey]);
    try {
      const deactivation = api(master, 'PATCH', `/api/settings/quote-design-categories/${raceDesign.id}`, { active: false });
      let triggerWaiting = false;
      for (let attempt = 0; attempt < 100; attempt++) {
        const waiting = await admin.query<{ count: string }>(
          `SELECT count(*)::text AS count FROM pg_stat_activity
            WHERE datname=current_database() AND wait_event_type='Lock'
              AND query ILIKE 'UPDATE public.quote_design_categories SET name=COALESCE%'`);
        if (Number(waiting.rows[0].count) > 0) { triggerWaiting = true; break; }
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
      const association = api(master, 'POST', '/api/settings/requisition-categories', {
        name: 'Categoria Corrida Sintética', flowDefinitionId: defOpp, quoteDesignCategoryId: raceDesign.id,
      });
      let associationWaiting = false;
      for (let attempt = 0; attempt < 100; attempt++) {
        const waiting = await admin.query<{ count: string }>(
          `SELECT count(*)::text AS count FROM pg_stat_activity
            WHERE datname=current_database() AND wait_event_type='Lock'
              AND query ILIKE 'SELECT pg_advisory_xact_lock(hashtextextended($1::text, 89027))%'`);
        if (Number(waiting.rows[0].count) > 0) { associationWaiting = true; break; }
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
      await raceGate.query('COMMIT');
      const [deactivated, associated] = await Promise.all([deactivation, association]);
      assert.ok(triggerWaiting, 'desativação chegou ao ponto de sincronização do banco');
      assert.ok(associationWaiting, 'associação aguardou o lock organizacional em curso');
      assert.equal(deactivated.statusCode, 200, deactivated.body);
      assert.equal(associated.statusCode, 404, associated.body);
      assert.equal(associated.json().error.code, 'quote_design_category_not_found');
      const invariant = await withTenant(pool, orgA, (c) => c.query<{ n: number }>(
        `SELECT count(*)::int AS n FROM public.requisition_categories r
           JOIN public.quote_design_categories q ON q.id=r.quote_design_category_id AND q.organization_id=r.organization_id
          WHERE r.organization_id=$1 AND r.active AND NOT q.active`, [orgA]));
      assert.equal(invariant.rows[0].n, 0, 'nenhuma categoria ativa ficou ligada a design inativo');
    } finally {
      try { await raceGate.query('ROLLBACK'); } catch {}
      raceGate.release();
      await admin.query('DROP TRIGGER IF EXISTS qa_pause_quote_design_deactivation ON public.quote_design_categories');
      await admin.query('DROP FUNCTION IF EXISTS public.qa_pause_quote_design_deactivation()');
    }

    const runtimeRead = await withTenant(pool, orgA, (c) => c.query<{ n: number }>(
      'SELECT count(*)::int AS n FROM public.requisition_categories'));
    assert.equal(runtimeRead.rows[0].n, 2);
    const otherTenantRead = await withTenant(pool, orgB, (c) => c.query<{ n: number }>(
      'SELECT count(*)::int AS n FROM public.requisition_categories'));
    assert.equal(otherTenantRead.rows[0].n, 1);
    await assert.rejects(withTenant(pool, orgA, (c) => c.query('DELETE FROM public.requisition_categories')),
      (err: any) => err.code === '42501');
  });
});
