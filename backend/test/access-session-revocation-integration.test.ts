/**
 * Integração real de PRM-R8: migration 0061, grants de doctorsale_app e revogação por rota.
 * Usa somente organizações, usuários e tokens sintéticos, com cleanup explícito por IDs aleatórios.
 * Requer DATABASE_URL (papel de migração) e DATABASE_APP_URL (doctorsale_app), apontados a QA descartável.
 */
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { Writable } from 'node:stream';
import pg from 'pg';
import { buildApp } from '../src/app.ts';
import type { AppConfig } from '../src/config.ts';
import { hashToken } from '../src/security.ts';

const READY = Boolean(process.env.DATABASE_URL && process.env.DATABASE_APP_URL);
const ORIGIN = 'http://127.0.0.1:18080';
const TAG = randomUUID().replaceAll('-', '').slice(0, 12);
const internalErrors: Array<{ route?: string; errName?: string; errCode?: string; errConstraint?: string }> = [];
const quiet = () => new Writable({ write(chunk, _encoding, callback) {
  try {
    const event = JSON.parse(chunk.toString());
    if (event.msg === 'internal_error') internalErrors.push({
      route: event.route, errName: event.errName, errCode: event.errCode, errConstraint: event.errConstraint,
    });
  } catch { /* logs non-JSON não são necessários para este teste */ }
  callback();
} });

describe('PRM-R6/R8/R9 · acesso, revogação, redistribuição e onboarding (PostgreSQL + doctorsale_app)', { skip: !READY && 'defina DATABASE_URL e DATABASE_APP_URL para PostgreSQL descartável' }, () => {
  let admin: pg.Pool;
  let runtime: pg.Pool;
  let app: Awaited<ReturnType<typeof buildApp>>;
  let orgA: string;
  let orgB: string;
  let masterId: string;
  let managerId: string;
  let targetId: string;
  let guestId: string;
  let flowReplacementId: string;
  let flowBlockedId: string;
  let crossTenantTargetId: string;
  let elevatedProfileId: string;
  let elevatedContactViewProfileId: string;
  let masterToken: string;
  let managerToken: string;
  let guestToken: string;
  let targetTokens: string[];
  let expiredToken: string;

  const createOrg = async (slug: string): Promise<string> => (await admin.query<{ id: string }>(
    `INSERT INTO public.organizations (slug, name, org_type)
     VALUES ($1, $2, 'negocios') RETURNING id`, [slug, `Organização Sintética ${slug}`])).rows[0].id;

  const createUser = async (orgId: string, profileId: string, name: string, role: 'master' | 'agente') =>
    (await admin.query<{ id: string }>(
      `INSERT INTO public.users (organization_id,email_norm,full_name,role,password_hash,profile_id)
       VALUES ($1,$2,$3,$4,'hash sintético não autenticável',$5) RETURNING id`,
      [orgId, `${name.toLowerCase().replaceAll(' ', '.')}+${TAG}@example.invalid`, name, role, profileId])).rows[0].id;

  const createSession = async (orgId: string, userId: string, token: string, expires: string) => {
    await admin.query(
      `INSERT INTO public.sessions (organization_id,user_id,token_hash,expires_at)
       VALUES ($1,$2,$3,$4)`, [orgId, userId, hashToken(token), expires]);
  };

  const createOpenFlow = async (ownerId: string) => {
    const definitionId = (await admin.query<{ id: string }>(
      `INSERT INTO public.flow_definitions (organization_id,kind,name,active)
       VALUES ($1,'opportunity',$2,true) RETURNING id`, [orgA, `Funil handoff ${randomUUID()}`])).rows[0].id;
    const stageId = (await admin.query<{ id: string }>(
      `INSERT INTO public.flow_stages (organization_id,definition_id,definition_kind,name,position,percent,role)
       VALUES ($1,$2,'opportunity','Aberto',1,0,'open') RETURNING id`, [orgA, definitionId])).rows[0].id;
    const flowId = (await admin.query<{ id: string }>(
      `INSERT INTO public.flows (organization_id,kind,definition_id,stage_id,title,status,responsible_user_id,created_by_user_id)
       VALUES ($1,'opportunity',$2,$3,$4,'open',$5,$6) RETURNING id`,
      [orgA, definitionId, stageId, `Flow sintético ${TAG}`, ownerId, masterId])).rows[0].id;
    return { definitionId, stageId, flowId };
  };

  const createOpenConversation = async (status: 'em_atendimento' | 'pendente') => {
    const channelId = (await admin.query<{ id: string }>(
      `INSERT INTO public.channels (organization_id,name,kind) VALUES ($1,$2,'simulado') RETURNING id`,
      [orgA, `Canal handoff ${randomUUID()}`])).rows[0].id;
    const queueId = (await admin.query<{ id: string }>(
      `INSERT INTO public.queues (organization_id,channel_id,name,kind) VALUES ($1,$2,$3,'entrada') RETURNING id`,
      [orgA, channelId, `Fila handoff ${randomUUID()}`])).rows[0].id;
    const contactId = (await admin.query<{ id: string }>(
      `INSERT INTO public.contacts (organization_id,full_name,phone_digits,status,relationship,category)
       VALUES ($1,$2,$3,'Ativo','Paciente','Contato Frio') RETURNING id`,
      [orgA, `Contato sintético ${randomUUID()}`, `9${Date.now().toString().slice(-10)}`])).rows[0].id;
    const conversationId = (await admin.query<{ id: string }>(
      `INSERT INTO public.conversations
         (organization_id,contact_id,channel_id,queue_id,status,assigned_user_id,accepted_at,pending_visibility)
       VALUES ($1,$2,$3,$4,$5,$6,now(),$7) RETURNING id`,
      [orgA, contactId, channelId, queueId, status, targetId, status === 'pendente' ? 'agente' : null])).rows[0].id;
    if (status === 'pendente') {
      await admin.query(
        `INSERT INTO public.conversation_pendencies (organization_id,conversation_id,visibility,note,created_by_user_id)
         VALUES ($1,$2,'agente','Nota sintética de teste',$3)`, [orgA, conversationId, targetId]);
    }
    return { conversationId, contactId, channelId, queueId };
  };

  before(async () => {
    admin = new pg.Pool({ connectionString: process.env.DATABASE_URL });
    runtime = new pg.Pool({ connectionString: process.env.DATABASE_APP_URL });

    orgA = await createOrg(`r8-a-${TAG}`);
    orgB = await createOrg(`r8-b-${TAG}`);
    await admin.query('SELECT public.access_create_default_profiles($1::uuid)', [orgA]);
    await admin.query('SELECT public.access_create_default_profiles($1::uuid)', [orgB]);

    const profilesA = (await admin.query<{ id: string; is_master: boolean; canonical_profile_kind: string | null }>(
      `SELECT id,is_master,canonical_profile_kind FROM public.access_profiles WHERE organization_id=$1`, [orgA])).rows;
    const masterProfile = profilesA.find((p) => p.is_master);
    assert.ok(masterProfile, 'perfil Master sintético ausente');
    const guestProfile = (await admin.query<{ id: string }>(
      `INSERT INTO public.access_profiles (organization_id,name,conversation_view)
       VALUES ($1,$2,'none') RETURNING id`, [orgA, `Sem gestão ${TAG}`])).rows[0];
    await admin.query(
      `INSERT INTO public.access_profile_permissions (organization_id,profile_id,permission)
       VALUES ($1,$2,'access.view')`, [orgA, guestProfile.id]);
    const managerProfile = (await admin.query<{ id: string }>(
      `INSERT INTO public.access_profiles (organization_id,name,conversation_view,contact_view)
       VALUES ($1,$2,'mine','mine') RETURNING id`, [orgA, `Gestão limitada ${TAG}`])).rows[0];
    await admin.query(
      `INSERT INTO public.access_profile_permissions (organization_id,profile_id,permission)
       SELECT $1,$2,unnest($3::text[])`, [orgA, managerProfile.id, ['access.view', 'access.manage', 'contact.read']]);
    elevatedContactViewProfileId = (await admin.query<{ id: string }>(
      `INSERT INTO public.access_profiles (organization_id,name,conversation_view,contact_view)
       VALUES ($1,$2,'mine','all') RETURNING id`, [orgA, `Visão de Contatos escalonada ${TAG}`])).rows[0].id;
    await admin.query(
      `INSERT INTO public.access_profile_permissions (organization_id,profile_id,permission)
       SELECT $1,$2,unnest($3::text[])`, [orgA, elevatedContactViewProfileId, ['access.view', 'access.manage', 'contact.read']]);
    const flowReplacementProfile = (await admin.query<{ id: string }>(
      `INSERT INTO public.access_profiles (organization_id,name,conversation_view)
       VALUES ($1,$2,'mine') RETURNING id`, [orgA, `Destino de flows ${TAG}`])).rows[0];
    await admin.query(
      `INSERT INTO public.access_profile_permissions (organization_id,profile_id,permission)
       VALUES ($1,$2,'flow.view')`, [orgA, flowReplacementProfile.id]);
    elevatedProfileId = (await admin.query<{ id: string }>(
      `INSERT INTO public.access_profiles (organization_id,name,conversation_view)
       VALUES ($1,$2,'all') RETURNING id`, [orgA, `Escalonado ${TAG}`])).rows[0].id;
    await admin.query(
      `INSERT INTO public.access_profile_permissions (organization_id,profile_id,permission)
       VALUES ($1,$2,'org.manage')`, [orgA, elevatedProfileId]);
    const targetProfile = profilesA.find((p) => p.canonical_profile_kind === 'agent') ?? profilesA.find((p) => !p.is_master);
    assert.ok(targetProfile, 'perfil Agente sintético ausente');
    const profilesB = (await admin.query<{ id: string; is_master: boolean }>(
      `SELECT id,is_master FROM public.access_profiles WHERE organization_id=$1`, [orgB])).rows;
    const masterProfileB = profilesB.find((p) => p.is_master);
    assert.ok(masterProfileB, 'perfil Master do segundo tenant ausente');

    masterId = await createUser(orgA, masterProfile.id, `Master Sintético ${TAG}`, 'master');
    managerId = await createUser(orgA, managerProfile.id, `Gestor Sintético ${TAG}`, 'agente');
    targetId = await createUser(orgA, targetProfile.id, `Alvo Sintético ${TAG}`, 'agente');
    guestId = await createUser(orgA, guestProfile.id, `Consulta Sintética ${TAG}`, 'agente');
    flowReplacementId = await createUser(orgA, flowReplacementProfile.id, `Destino Sintético ${TAG}`, 'agente');
    crossTenantTargetId = await createUser(orgB, masterProfileB.id, `Outro Tenant ${TAG}`, 'master');

    masterToken = randomBytes(32).toString('base64url');
    managerToken = randomBytes(32).toString('base64url');
    guestToken = randomBytes(32).toString('base64url');
    targetTokens = [randomBytes(32).toString('base64url'), randomBytes(32).toString('base64url')];
    expiredToken = randomBytes(32).toString('base64url');
    await createSession(orgA, masterId, masterToken, new Date(Date.now() + 60 * 60_000).toISOString());
    await createSession(orgA, managerId, managerToken, new Date(Date.now() + 60 * 60_000).toISOString());
    await createSession(orgA, guestId, guestToken, new Date(Date.now() + 60 * 60_000).toISOString());
    for (const token of targetTokens) await createSession(orgA, targetId, token, new Date(Date.now() + 60 * 60_000).toISOString());
    await createSession(orgA, targetId, expiredToken, new Date(Date.now() - 60_000).toISOString());
    await createSession(orgB, crossTenantTargetId, randomBytes(32).toString('base64url'), new Date(Date.now() + 60 * 60_000).toISOString());

    const appUrl = new URL(process.env.DATABASE_APP_URL!);
    const cfg: AppConfig = {
      env: 'development', port: 3000, publicOrigin: ORIGIN, cookieSecure: false, sessionTtlHours: 8,
      simulatedChannel: false, loginThrottleKey: randomBytes(32),
      db: { host: appUrl.hostname, port: Number(appUrl.port || 5432), database: appUrl.pathname.slice(1),
        user: decodeURIComponent(appUrl.username), password: decodeURIComponent(appUrl.password) },
    };
    app = buildApp(cfg, runtime, 'x', 'unused synthetic secret', quiet());
    await app.ready();
  });

  after(async () => {
    await app?.close();
    if (admin) {
      if (orgA && orgB) {
        const orgIds = [orgA, orgB];
        await admin.query('ALTER TABLE public.flow_timeline_events DISABLE TRIGGER flow_timeline_events_immutable');
        await admin.query('DELETE FROM public.flow_timeline_events WHERE organization_id = ANY($1::uuid[])', [orgIds]);
        await admin.query('DELETE FROM public.flow_tasks WHERE organization_id = ANY($1::uuid[])', [orgIds]);
        await admin.query('DELETE FROM public.flow_assignments WHERE organization_id = ANY($1::uuid[])', [orgIds]);
        await admin.query('DELETE FROM public.flows WHERE organization_id = ANY($1::uuid[])', [orgIds]);
        await admin.query('DELETE FROM public.flow_stages WHERE organization_id = ANY($1::uuid[])', [orgIds]);
        await admin.query('DELETE FROM public.flow_definitions WHERE organization_id = ANY($1::uuid[])', [orgIds]);
        await admin.query('ALTER TABLE public.flow_timeline_events ENABLE TRIGGER flow_timeline_events_immutable');
        await admin.query('DELETE FROM public.conversation_pendencies WHERE organization_id = ANY($1::uuid[])', [orgIds]);
        await admin.query('DELETE FROM public.conversation_events WHERE organization_id = ANY($1::uuid[])', [orgIds]);
        await admin.query('DELETE FROM public.conversations WHERE organization_id = ANY($1::uuid[])', [orgIds]);
        await admin.query('DELETE FROM public.contacts WHERE organization_id = ANY($1::uuid[])', [orgIds]);
        await admin.query('DELETE FROM public.queues WHERE organization_id = ANY($1::uuid[])', [orgIds]);
        await admin.query('DELETE FROM public.channels WHERE organization_id = ANY($1::uuid[])', [orgIds]);
        await admin.query('DELETE FROM public.audit_events WHERE organization_id = ANY($1::uuid[])', [orgIds]);
        await admin.query('DELETE FROM public.sessions WHERE organization_id = ANY($1::uuid[])', [orgIds]);
        await admin.query('DELETE FROM public.user_invitations WHERE organization_id = ANY($1::uuid[])', [orgIds]);
        // Regressions may create Equipe/group links; remove them before principals and tenants.
        await admin.query('DELETE FROM public.access_groups WHERE organization_id = ANY($1::uuid[])', [orgIds]);
        await admin.query('DELETE FROM public.users WHERE organization_id = ANY($1::uuid[])', [orgIds]);
        await admin.query('DELETE FROM public.access_profile_permissions WHERE organization_id = ANY($1::uuid[])', [orgIds]);
        await admin.query('DELETE FROM public.access_profiles WHERE organization_id = ANY($1::uuid[])', [orgIds]);
        await admin.query('DELETE FROM public.organizations WHERE id = ANY($1::uuid[])', [orgIds]);
      }
      await admin.end();
    }
    await runtime?.end();
  });

  it('revoga apenas sessões ativas do alvo, audita a contagem e torna tokens inválidos', async () => {
    const response = await app.inject({
      method: 'POST', url: `/api/access/users/${targetId}/revoke-sessions`,
      headers: { origin: ORIGIN, cookie: `ds_session=${masterToken}` }, payload: {},
    });
    assert.equal(response.statusCode, 200, response.body);
    assert.deepEqual(response.json(), { revokedCount: 2 });
    const rows = (await admin.query<{ revoked_at: Date | null }>(
      `SELECT revoked_at FROM public.sessions WHERE user_id=$1 ORDER BY expires_at`, [targetId])).rows;
    assert.equal(rows.filter((r) => r.revoked_at !== null).length, 2);
    assert.equal(rows.filter((r) => r.revoked_at === null).length, 1, 'a sessão expirada não foi alterada');

    for (const token of targetTokens) {
      const denied = await app.inject({ method: 'GET', url: '/api/me', headers: { cookie: `ds_session=${token}` } });
      assert.equal(denied.statusCode, 401);
    }
    const audit = (await admin.query<{ action: string; detail: Record<string, unknown> }>(
      `SELECT action,detail FROM public.audit_events WHERE organization_id=$1 AND object_id=$2 ORDER BY id DESC LIMIT 1`,
      [orgA, targetId])).rows[0];
    assert.equal(audit.action, 'access_user_sessions_revoked');
    assert.deepEqual(audit.detail, { count: 2 });
  });

  it('ação repetida retorna zero e não produz atualização de tabela pelo runtime', async () => {
    const response = await app.inject({
      method: 'POST', url: `/api/access/users/${targetId}/revoke-sessions`,
      headers: { origin: ORIGIN, cookie: `ds_session=${masterToken}` }, payload: {},
    });
    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.json(), { revokedCount: 0 });
    const privileges = (await admin.query<{ update_allowed: boolean; execute_allowed: boolean }>(
      `SELECT has_any_column_privilege('doctorsale_app','public.sessions','UPDATE') AS update_allowed,
              has_function_privilege('doctorsale_app','public.session_revoke_user_sessions(uuid,uuid)','EXECUTE') AS execute_allowed`)).rows[0];
    assert.equal(privileges.update_allowed, false);
    assert.equal(privileges.execute_allowed, true);
  });

  it('nega revogação sem access.manage e aplica perda de permissão na sessão aberta', async () => {
    const response = await app.inject({
      method: 'POST', url: `/api/access/users/${targetId}/revoke-sessions`,
      headers: { origin: ORIGIN, cookie: `ds_session=${guestToken}` }, payload: {},
    });
    assert.equal(response.statusCode, 403);
    assert.equal((await admin.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM public.sessions WHERE user_id=$1 AND revoked_at IS NULL AND expires_at>now()`, [targetId])).rows[0].n, 0);

    const usersUrl = { method: 'GET' as const, url: '/api/access/users', headers: { cookie: `ds_session=${guestToken}` } };
    assert.equal((await app.inject(usersUrl)).statusCode, 200, 'a sessão tem a permissão de leitura antes da alteração');
    await admin.query(
      `DELETE FROM public.access_profile_permissions WHERE organization_id=$1 AND profile_id=(SELECT profile_id FROM public.users WHERE id=$2) AND permission='access.view'`,
      [orgA, guestId]);
    assert.equal((await app.inject(usersUrl)).statusCode, 403, 'a mudança de perfil vale na próxima requisição');
    assert.equal((await app.inject({ method: 'GET', url: '/api/me', headers: { cookie: `ds_session=${guestToken}` } })).statusCode, 200,
      'a sessão continua ativa; somente a permissão mudou');
  });

  it('alvo de outro tenant permanece oculto e a função recusa org diferente do contexto', async () => {
    const response = await app.inject({
      method: 'POST', url: `/api/access/users/${crossTenantTargetId}/revoke-sessions`,
      headers: { origin: ORIGIN, cookie: `ds_session=${masterToken}` }, payload: {},
    });
    assert.equal(response.statusCode, 404);

    const client = await runtime.connect();
    try {
      await client.query('BEGIN');
      await client.query("SELECT set_config('app.org_id',$1,true)", [orgA]);
      await assert.rejects(
        client.query('SELECT public.session_revoke_user_sessions($1,$2)', [orgB,crossTenantTargetId]),
        (error: unknown) => (error as { code?: string }).code === '42501',
      );
      await client.query('ROLLBACK');
    } finally {
      client.release();
    }
    assert.equal((await admin.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM public.sessions WHERE user_id=$1 AND revoked_at IS NULL AND expires_at>now()`,
      [crossTenantTargetId])).rows[0].n, 1);
  });

  it('PRM-R6: gestor não cria perfil com permissão ou visão acima das próprias', async () => {
    const permissionResponse = await app.inject({
      method: 'POST', url: '/api/access/profiles',
      headers: { origin: ORIGIN, cookie: `ds_session=${managerToken}` },
      payload: { name: `Tentativa permissão ${TAG}`, conversationView: 'mine', active: true, permissions: ['org.manage'] },
    });
    assert.equal(permissionResponse.statusCode, 403);

    const viewResponse = await app.inject({
      method: 'POST', url: '/api/access/profiles',
      headers: { origin: ORIGIN, cookie: `ds_session=${managerToken}` },
      payload: { name: `Tentativa visão ${TAG}`, conversationView: 'all', active: true, permissions: ['contact.read'] },
    });
    assert.equal(viewResponse.statusCode, 403);
    assert.equal((await admin.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM public.access_profiles WHERE organization_id=$1 AND name IN ($2,$3)`,
      [orgA, `Tentativa permissão ${TAG}`, `Tentativa visão ${TAG}`])).rows[0].n, 0);
  });

  it('PRM-R6: gestor não amplia perfil existente nem atribui perfil com capacidade superior', async () => {
    const originalProfileId = (await admin.query<{ profile_id: string }>(
      'SELECT profile_id FROM public.users WHERE id=$1', [targetId])).rows[0].profile_id;
    const editResponse = await app.inject({
      method: 'PUT', url: `/api/access/profiles/${originalProfileId}`,
      headers: { origin: ORIGIN, cookie: `ds_session=${managerToken}` },
      payload: { name: `Alvo Sintético ${TAG}`, conversationView: 'all', active: true, permissions: ['org.manage'] },
    });
    assert.equal(editResponse.statusCode, 403);

    const assignmentResponse = await app.inject({
      method: 'PUT', url: `/api/access/users/${targetId}`,
      headers: { origin: ORIGIN, cookie: `ds_session=${managerToken}` },
      payload: { profileId: elevatedProfileId, status: 'ativo', groupIds: [], channelIds: [], queueIds: [] },
    });
    assert.equal(assignmentResponse.statusCode, 403);
    const after = (await admin.query<{ profile_id: string; has_org_manage: boolean; conversation_view: string }>(
      `SELECT u.profile_id,
              EXISTS (SELECT 1 FROM public.access_profile_permissions pp WHERE pp.profile_id=u.profile_id AND pp.permission='org.manage') AS has_org_manage,
              pr.conversation_view::text
         FROM public.users u JOIN public.access_profiles pr ON pr.id=u.profile_id WHERE u.id=$1`, [targetId])).rows[0];
    assert.equal(after.profile_id, originalProfileId);
    assert.equal(after.has_org_manage, false);
    assert.notEqual(after.conversation_view, 'all');
  });

  it('PRM-R6: gestor não atribui nem convida perfil com visão de Contatos superior', async () => {
    const originalProfileId = (await admin.query<{ profile_id: string }>(
      'SELECT profile_id FROM public.users WHERE id=$1', [targetId])).rows[0].profile_id;
    const assignment = await app.inject({
      method: 'PUT', url: `/api/access/users/${targetId}`,
      headers: { origin: ORIGIN, cookie: `ds_session=${managerToken}` },
      payload: { profileId: elevatedContactViewProfileId, status: 'ativo', groupIds: [], channelIds: [], queueIds: [] },
    });
    assert.equal(assignment.statusCode, 403);
    assert.equal((await admin.query<{ profile_id: string }>(
      'SELECT profile_id FROM public.users WHERE id=$1', [targetId])).rows[0].profile_id, originalProfileId);

    const inviteEmail = `contact-view-${TAG}@example.invalid`;
    const invitation = await app.inject({
      method: 'POST', url: '/api/access/invitations',
      headers: { origin: ORIGIN, cookie: `ds_session=${managerToken}` },
      payload: { fullName: 'Convidado Sintético', email: inviteEmail, profileId: elevatedContactViewProfileId },
    });
    assert.equal(invitation.statusCode, 403);
    assert.equal((await admin.query<{ n: number }>(
      'SELECT count(*)::int AS n FROM public.user_invitations WHERE organization_id=$1 AND email_norm=$2',
      [orgA, inviteEmail])).rows[0].n, 0);
  });

  it('PRM-R6: somente perfil com visão global mantém grupos Equipe que definem contact_view=group', async () => {
    const groupName = `Equipe sintética ${TAG}`;
    const deniedCreate = await app.inject({
      method: 'POST', url: '/api/access/groups',
      headers: { origin: ORIGIN, cookie: `ds_session=${managerToken}` },
      payload: { name: groupName, isEquipe: true, active: true, memberIds: [], channelIds: [], queueIds: [] },
    });
    assert.equal(deniedCreate.statusCode, 403);
    assert.equal((await admin.query<{ n: number }>(
      'SELECT count(*)::int AS n FROM public.access_groups WHERE organization_id=$1 AND name=$2', [orgA, groupName])).rows[0].n, 0);

    const createdByMaster = await app.inject({
      method: 'POST', url: '/api/access/groups',
      headers: { origin: ORIGIN, cookie: `ds_session=${masterToken}` },
      payload: { name: groupName, isEquipe: true, active: true, memberIds: [], channelIds: [], queueIds: [] },
    });
    assert.equal(createdByMaster.statusCode, 201);
    const group = createdByMaster.json<{ id: string; isEquipe: boolean }>();
    assert.equal(group.isEquipe, true);

    const deniedExpansion = await app.inject({
      method: 'PUT', url: `/api/access/groups/${group.id}`,
      headers: { origin: ORIGIN, cookie: `ds_session=${managerToken}` },
      payload: { name: groupName, isEquipe: true, active: true, memberIds: [managerId, targetId], channelIds: [], queueIds: [] },
    });
    assert.equal(deniedExpansion.statusCode, 403);
    const unchanged = (await admin.query<{ is_equipe: boolean; member_count: number }>(
      `SELECT g.is_equipe, count(gm.user_id)::int AS member_count
         FROM public.access_groups g LEFT JOIN public.group_members gm ON gm.group_id=g.id
        WHERE g.id=$1 GROUP BY g.id`, [group.id])).rows[0];
    assert.equal(unchanged.is_equipe, true);
    assert.equal(unchanged.member_count, 0);
  });

  it('PRM-R6: gestor com visão de grupo não pode incluir usuário em Equipe fora de seu próprio escopo', async () => {
    const groupProfile = (await admin.query<{ id: string }>(
      `INSERT INTO public.access_profiles (organization_id,name,conversation_view,contact_view)
       VALUES ($1,$2,'mine','group') RETURNING id`, [orgA, `Visão de grupo limitada ${TAG}`])).rows[0].id;
    await admin.query(
      `INSERT INTO public.access_profile_permissions (organization_id,profile_id,permission)
       SELECT $1,$2,unnest($3::text[])`, [orgA, groupProfile, ['access.view', 'access.manage', 'contact.read']]);
    const scopedManagerId = await createUser(orgA, groupProfile, `Gestor Equipe A ${TAG}`, 'agente');
    const scopedTargetId = await createUser(orgA, groupProfile, `Destino Equipe ${TAG}`, 'agente');
    const defaultAgentProfileId = (await admin.query<{ profile_id: string }>(
      'SELECT profile_id FROM public.users WHERE id=$1', [targetId])).rows[0].profile_id;
    const teamBMemberId = await createUser(orgA, defaultAgentProfileId, `Membro Equipe B ${TAG}`, 'agente');
    const scopedToken = randomUUID();
    await createSession(orgA, scopedManagerId, scopedToken, new Date(Date.now() + 60_000).toISOString());
    const teamA = (await admin.query<{ id: string }>(
      `INSERT INTO public.access_groups (organization_id,name,is_equipe,active) VALUES ($1,$2,true,true) RETURNING id`,
      [orgA, `Equipe A ${TAG}`])).rows[0].id;
    const teamB = (await admin.query<{ id: string }>(
      `INSERT INTO public.access_groups (organization_id,name,is_equipe,active) VALUES ($1,$2,true,true) RETURNING id`,
      [orgA, `Equipe B ${TAG}`])).rows[0].id;
    await admin.query('INSERT INTO public.group_members (organization_id,group_id,user_id) VALUES ($1,$2,$3)', [orgA, teamA, scopedManagerId]);
    await admin.query('INSERT INTO public.group_members (organization_id,group_id,user_id) VALUES ($1,$2,$3)', [orgA, teamB, teamBMemberId]);

    const headers = { origin: ORIGIN, cookie: `ds_session=${scopedToken}` };
    const outside = await app.inject({
      method: 'PUT', url: `/api/access/users/${scopedTargetId}`, headers,
      payload: { profileId: groupProfile, status: 'ativo', groupIds: [teamB], channelIds: [], queueIds: [] },
    });
    assert.equal(outside.statusCode, 403);
    assert.equal(outside.json().error.code, 'forbidden');
    assert.equal((await admin.query<{ n: number }>(
      'SELECT count(*)::int AS n FROM public.group_members WHERE organization_id=$1 AND group_id=$2 AND user_id=$3',
      [orgA, teamB, scopedTargetId])).rows[0].n, 0);

    const inside = await app.inject({
      method: 'PUT', url: `/api/access/users/${scopedTargetId}`, headers,
      payload: { profileId: groupProfile, status: 'ativo', groupIds: [teamA], channelIds: [], queueIds: [] },
    });
    assert.equal(inside.statusCode, 200, inside.body);
    assert.equal((await admin.query<{ n: number }>(
      'SELECT count(*)::int AS n FROM public.group_members WHERE organization_id=$1 AND group_id=$2 AND user_id=$3',
      [orgA, teamA, scopedTargetId])).rows[0].n, 1);
  });

  it('PRM-R6: gestor não altera usuário Master nem troca seu perfil', async () => {
    const before = (await admin.query<{ profile_id: string; status: string }>(
      'SELECT profile_id,status FROM public.users WHERE id=$1', [masterId])).rows[0];
    const replacementProfile = (await admin.query<{ id: string }>(
      'SELECT id FROM public.access_profiles WHERE organization_id=$1 AND NOT is_master ORDER BY id LIMIT 1', [orgA])).rows[0].id;
    const response = await app.inject({
      method: 'PUT', url: `/api/access/users/${masterId}`,
      headers: { origin: ORIGIN, cookie: `ds_session=${managerToken}` },
      payload: { profileId: replacementProfile, status: 'ativo', groupIds: [], channelIds: [], queueIds: [] },
    });
    assert.equal(response.statusCode, 403);
    const after = (await admin.query<{ profile_id: string; status: string }>(
      'SELECT profile_id,status FROM public.users WHERE id=$1', [masterId])).rows[0];
    assert.deepEqual(after, before);
  });

  it('PRM-R9: recusa inativação sem destino e mantém o trabalho intacto', async () => {
    const flow = await createOpenFlow(targetId);
    flowBlockedId = flow.flowId;
    const body = { profileId: (await admin.query<{ profile_id: string }>('SELECT profile_id FROM public.users WHERE id=$1', [targetId])).rows[0].profile_id,
      status: 'inativo', groupIds: [], channelIds: [], queueIds: [] };
    const response = await app.inject({
      method: 'PUT', url: `/api/access/users/${targetId}`,
      headers: { origin: ORIGIN, cookie: `ds_session=${masterToken}` },
      payload: body,
    });
    assert.equal(response.statusCode, 409);
    assert.equal(response.json().error.code, 'flow_reassignment_required');
    assert.equal((await admin.query<{ status: string }>('SELECT status FROM public.users WHERE id=$1', [targetId])).rows[0].status, 'ativo');
    assert.equal((await admin.query<{ responsible_user_id: string }>('SELECT responsible_user_id FROM public.flows WHERE id=$1', [flow.flowId])).rows[0].responsible_user_id, targetId);

    const invalidTarget = await app.inject({
      method: 'PUT', url: `/api/access/users/${targetId}`,
      headers: { origin: ORIGIN, cookie: `ds_session=${masterToken}` },
      payload: { ...body, flowReplacementUserId: guestId },
    });
    assert.equal(invalidTarget.statusCode, 400);
    assert.equal(invalidTarget.json().error.code, 'flow_reassignment_target_invalid');
    assert.equal((await admin.query<{ status: string }>('SELECT status FROM public.users WHERE id=$1', [targetId])).rows[0].status, 'ativo');
    assert.equal((await admin.query<{ responsible_user_id: string }>('SELECT responsible_user_id FROM public.flows WHERE id=$1', [flow.flowId])).rows[0].responsible_user_id, targetId);
  });

  it('PRM-R9: devolve conversas à fila e transfere flows/tarefas com histórico atômico', async () => {
    const activeConversation = await createOpenConversation('em_atendimento');
    const pendingConversation = await createOpenConversation('pendente');
    const flow = await createOpenFlow(targetId);
    const taskId = (await admin.query<{ id: string }>(
      `INSERT INTO public.flow_tasks
         (organization_id,created_by_user_id,assignee_user_id,flow_id,activity_type,title,due_at)
       VALUES ($1,$2,$3,$4,'E-mail','Tarefa sintética',now()) RETURNING id`,
      [orgA, masterId, targetId, flow.flowId])).rows[0].id;
    await admin.query(
      'INSERT INTO public.flow_assignments (organization_id,flow_id,user_id) VALUES ($1,$2,$3)',
      [orgA, flow.flowId, targetId]);
    const profileBefore = (await admin.query<{ id: string; name: string; conversation_view: string; permissions: string[] }>(
      `SELECT pr.id,pr.name,pr.conversation_view,
              COALESCE(array_agg(pp.permission::text) FILTER (WHERE pp.permission IS NOT NULL),'{}') AS permissions
         FROM public.access_profiles pr LEFT JOIN public.access_profile_permissions pp ON pp.profile_id=pr.id
        WHERE pr.id=(SELECT profile_id FROM public.users WHERE id=$1)
        GROUP BY pr.id`, [targetId])).rows[0];
    const profileDeactivation = await app.inject({
      method: 'PUT', url: `/api/access/profiles/${profileBefore.id}`,
      headers: { origin: ORIGIN, cookie: `ds_session=${masterToken}` },
      payload: { name: profileBefore.name, conversationView: profileBefore.conversation_view,
        active: false, permissions: profileBefore.permissions },
    });
    assert.equal(profileDeactivation.statusCode, 409);
    assert.equal(profileDeactivation.json().error.code, 'profile_work_reassignment_required');
    assert.equal((await admin.query<{ active: boolean }>('SELECT active FROM public.access_profiles WHERE id=$1', [profileBefore.id])).rows[0].active, true);
    const activeToken = randomBytes(32).toString('base64url');
    await createSession(orgA, targetId, activeToken, new Date(Date.now() + 60 * 60_000).toISOString());
    const profileId = (await admin.query<{ profile_id: string }>('SELECT profile_id FROM public.users WHERE id=$1', [targetId])).rows[0].profile_id;

    const response = await app.inject({
      method: 'PUT', url: `/api/access/users/${targetId}`,
      headers: { origin: ORIGIN, cookie: `ds_session=${masterToken}` },
      payload: { profileId, status: 'inativo', groupIds: [], channelIds: [], queueIds: [], flowReplacementUserId: flowReplacementId },
    });
    assert.equal(response.statusCode, 200, JSON.stringify({ body: response.json(), internalError: internalErrors.at(-1) }));
    assert.equal(response.json().status, 'inativo');
    const inactiveSession = await app.inject({ method: 'GET', url: '/api/me', headers: { cookie: `ds_session=${activeToken}` } });
    assert.equal(inactiveSession.statusCode, 401, 'sessões existentes perdem acesso na próxima requisição');
    assert.ok((await admin.query<{ revoked_at: Date | null }>(
      'SELECT revoked_at FROM public.sessions WHERE token_hash=$1', [hashToken(activeToken)])).rows[0].revoked_at,
    'inativação revoga o token persistido, não só o bloqueia pelo status');
    const reactivated = await app.inject({
      method: 'PUT', url: `/api/access/users/${targetId}`,
      headers: { origin: ORIGIN, cookie: `ds_session=${masterToken}` },
      payload: { profileId, status: 'ativo', groupIds: [], channelIds: [], queueIds: [] },
    });
    assert.equal(reactivated.statusCode, 200, reactivated.body);
    const oldSessionAfterReactivation = await app.inject({
      method: 'GET', url: '/api/me', headers: { cookie: `ds_session=${activeToken}` },
    });
    assert.equal(oldSessionAfterReactivation.statusCode, 401, 'reativação não restaura credenciais anteriores');
    const userUpdateAudit = (await admin.query<{ detail: Record<string, number> }>(
      `SELECT detail FROM public.audit_events WHERE organization_id=$1 AND object_id=$2 AND action='access_user_updated'
         AND detail ? 'revokedSessions' ORDER BY id DESC LIMIT 1`,
      [orgA, targetId])).rows[0];
    assert.equal(userUpdateAudit.detail.revokedSessions, 1);

    const conversations = (await admin.query<{ id: string; status: string; assigned_user_id: string | null; pending_visibility: string | null }>(
      `SELECT id,status,assigned_user_id,pending_visibility FROM public.conversations WHERE id=ANY($1::uuid[]) ORDER BY id`,
      [[activeConversation.conversationId, pendingConversation.conversationId]])).rows;
    assert.equal(conversations.length, 2);
    for (const conversation of conversations) {
      assert.equal(conversation.status, 'fila');
      assert.equal(conversation.assigned_user_id, null);
      assert.equal(conversation.pending_visibility, null);
    }
    const resolvedPending = (await admin.query<{ note: string | null; resolved_by_user_id: string | null }>(
      `SELECT note,resolved_by_user_id FROM public.conversation_pendencies WHERE conversation_id=$1`, [pendingConversation.conversationId])).rows[0];
    assert.equal(resolvedPending.note, null);
    assert.equal(resolvedPending.resolved_by_user_id, masterId);
    assert.equal((await admin.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM public.conversation_events WHERE conversation_id=ANY($1::uuid[]) AND kind='transferida'`,
      [[activeConversation.conversationId, pendingConversation.conversationId]])).rows[0].n, 2);

    assert.equal((await admin.query<{ responsible_user_id: string }>(
      'SELECT responsible_user_id FROM public.flows WHERE id=$1', [flow.flowId])).rows[0].responsible_user_id, flowReplacementId);
    assert.equal((await admin.query<{ responsible_user_id: string }>(
      'SELECT responsible_user_id FROM public.flows WHERE id=$1', [flowBlockedId])).rows[0].responsible_user_id, flowReplacementId);
    assert.equal((await admin.query<{ assignee_user_id: string }>(
      'SELECT assignee_user_id FROM public.flow_tasks WHERE id=$1', [taskId])).rows[0].assignee_user_id, flowReplacementId);
    const timeline = (await admin.query<{ actor_user_id: string; event_type: string; changed_fields: string[] }>(
      `SELECT actor_user_id,event_type,changed_fields FROM public.flow_timeline_events WHERE flow_id=$1`, [flow.flowId])).rows[0];
    assert.equal(timeline.actor_user_id, masterId);
    assert.equal(timeline.event_type, 'assigned');
    assert.deepEqual(timeline.changed_fields, ['responsible']);
    const audit = (await admin.query<{ detail: Record<string, number> }>(
      `SELECT detail FROM public.audit_events WHERE organization_id=$1 AND object_id=$2 AND action='access_user_work_redistributed' ORDER BY id DESC LIMIT 1`,
      [orgA, targetId])).rows[0];
    assert.deepEqual(audit.detail, { conversations: 2, flows: 2, tasks: 1 });
  });

  it('convida sem persistir o token, aceita uma vez e permite revogar pendentes', async () => {
    const profileId = (await admin.query<{ profile_id: string }>(
      'SELECT profile_id FROM public.users WHERE id=$1', [targetId])).rows[0].profile_id;
    const headers = { origin: ORIGIN, cookie: `ds_session=${masterToken}` };
    const created = await app.inject({ method: 'POST', url: '/api/access/invitations', headers, payload: {
      fullName: 'Usuária Sintética Convite', email: `invite+${TAG}@example.invalid`, profileId,
    } });
    assert.equal(created.statusCode, 201, created.body);
    const invitation = created.json<{ id: string; token: string }>();
    assert.match(invitation.token, /^[A-Za-z0-9_-]{43}$/);
    const stored = (await admin.query<{ token_hash: string }>(
      'SELECT token_hash FROM public.user_invitations WHERE id=$1', [invitation.id])).rows[0];
    assert.equal(stored.token_hash, hashToken(invitation.token));
    const listed = await app.inject({ method: 'GET', url: '/api/access/invitations', headers: { cookie: `ds_session=${masterToken}` } });
    assert.equal(listed.statusCode, 200, listed.body);
    assert.equal(listed.body.includes(invitation.token), false);
    assert.equal(listed.body.includes(stored.token_hash), false);

    const redeemed = await app.inject({ method: 'POST', url: '/api/auth/invitations/redeem', headers: { origin: ORIGIN }, payload: {
      token: invitation.token, password: 'senha-sintetica-longa-exclusiva-2026',
    } });
    assert.equal(redeemed.statusCode, 200, redeemed.body);
    const sessionCookie = redeemed.headers['set-cookie'];
    assert.ok(sessionCookie);
    const active = await app.inject({ method: 'GET', url: '/api/me', headers: { cookie: String(sessionCookie).split(';')[0] } });
    assert.equal(active.statusCode, 200, active.body);
    assert.equal(active.json().user.name, 'Usuária Sintética Convite');
    const replay = await app.inject({ method: 'POST', url: '/api/auth/invitations/redeem', headers: { origin: ORIGIN }, payload: {
      token: invitation.token, password: 'senha-sintetica-longa-exclusiva-2026',
    } });
    assert.equal(replay.statusCode, 400);

    const pending = await app.inject({ method: 'POST', url: '/api/access/invitations', headers, payload: {
      fullName: 'Segundo Convite Sintético', email: `revoke+${TAG}@example.invalid`, profileId,
    } });
    assert.equal(pending.statusCode, 201, pending.body);
    const revoked = pending.json<{ id: string; token: string }>();
    const revokeResponse = await app.inject({ method: 'POST', url: `/api/access/invitations/${revoked.id}/revoke`, headers, payload: {} });
    assert.equal(revokeResponse.statusCode, 200, revokeResponse.body);
    const refused = await app.inject({ method: 'POST', url: '/api/auth/invitations/redeem', headers: { origin: ORIGIN }, payload: {
      token: revoked.token, password: 'senha-sintetica-longa-exclusiva-2026',
    } });
    assert.equal(refused.statusCode, 400);

    const limited = await app.inject({ method: 'POST', url: '/api/access/invitations', headers, payload: {
      fullName: 'Terceiro Convite Sintético', email: `limit+${TAG}@example.invalid`, profileId,
    } });
    assert.equal(limited.statusCode, 201, limited.body);
    const limitedInvite = limited.json<{ token: string }>();
    for (let attempt = 0; attempt < 5; attempt++) {
      assert.equal((await runtime.query<{ allowed: boolean }>(
        'SELECT public.user_invitation_reserve_redeem($1) AS allowed', [hashToken(limitedInvite.token)])).rows[0].allowed, true);
    }
    assert.equal((await runtime.query<{ allowed: boolean }>(
      'SELECT public.user_invitation_reserve_redeem($1) AS allowed', [hashToken(limitedInvite.token)])).rows[0].allowed, false);
    const limitedRedeem = await app.inject({ method: 'POST', url: '/api/auth/invitations/redeem', headers: { origin: ORIGIN }, payload: {
      token: limitedInvite.token, password: 'senha-sintetica-longa-exclusiva-2026',
    } });
    assert.equal(limitedRedeem.statusCode, 400);
  });
});
