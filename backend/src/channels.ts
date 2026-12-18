/** Configuração local de Canais e Atendimento. Nenhuma rotina deste módulo acessa provedores. */
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type pg from 'pg';
import { HttpError, withTenant } from './db.js';
import { audit } from './audit.js';
import type { Principal } from './app.js';
import type { Permission } from './permissions.js';
import { loadUserAccess, lockUserAccessForWrite } from './access-scope.js';

interface Deps { pool: pg.Pool; requireAuth: (r: FastifyRequest) => Promise<Principal>; need: (p: Principal, perm: Permission) => void; simulationEnabled: boolean }
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const providers = [
  { key: 'meta_cloud', label: 'WhatsApp · Meta Cloud' }, { key: 'gupshup', label: 'WhatsApp · Gupshup' },
  { key: 'z_api', label: 'WhatsApp · Z-API' }, { key: 'zernio', label: 'Instagram, Facebook, Telegram e E-mail · Zernio' },
  { key: 'sip', label: 'Voz · SIP/PABX' }, { key: 'webchat', label: 'Chatbot web' },
] as const;
const providerStatus = { connectionState: 'not_configured', possibleStates: ['not_configured','credentials_missing','disconnected'], configured: false, credentialsCollected: false };

function fail(field: string): never { throw new HttpError(400, 'validation_error', `Campo inválido: ${field}`); }
function object(value: unknown, field: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail(field);
  return value as Record<string, unknown>;
}
function id(value: unknown, field: string): string {
  if (typeof value !== 'string' || !UUID.test(value)) fail(field);
  return value;
}
function name(value: unknown): string {
  if (typeof value !== 'string' || [...value.trim()].length < 3 || [...value.trim()].length > 80) fail('name');
  return value.trim();
}
export function validateHoursConfig(value: unknown, field = 'hours'): { intervals: Array<{ day: number; start: string; end: string }> } | null {
  if (value === null) return null;
  const v = object(value, field);
  if (!Array.isArray(v.intervals) || v.intervals.length > 70) fail(field);
  for (const raw of v.intervals) {
    const item = object(raw, field);
    if (!Number.isInteger(item.day) || Number(item.day) < 0 || Number(item.day) > 6 ||
        typeof item.start !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(item.start) ||
        typeof item.end !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(item.end) || item.start >= item.end) fail(field);
  }
  return { intervals: v.intervals as Array<{ day: number; start: string; end: string }> };
}
export function validateQueueCapacity(value: unknown): number | null {
  if (value === null) return null;
  if (!Number.isInteger(value) || Number(value) < 1 || Number(value) > 500) fail('simultaneousCapacity');
  return Number(value);
}
export function resolveEffectiveHours(channelHours: { intervals: Array<{ day: number; start: string; end: string }> } | null,
  queueHours: { intervals: Array<{ day: number; start: string; end: string }> } | null,
  generalHours: { intervals: Array<{ day: number; start: string; end: string }> } | null): {
    effectiveHours: typeof channelHours; hoursSource: 'canal' | 'fila' | 'geral' | 'sem horário configurado';
  } {
  if (channelHours) return { effectiveHours: channelHours, hoursSource: 'canal' };
  if (queueHours) return { effectiveHours: queueHours, hoursSource: 'fila' };
  if (generalHours) return { effectiveHours: generalHours, hoursSource: 'geral' };
  return { effectiveHours: null, hoursSource: 'sem horário configurado' };
}
function listIds(value: unknown, field: string): string[] {
  if (!Array.isArray(value) || value.length > 300) fail(field);
  const values = value.map((v) => id(v, field));
  if (new Set(values).size !== values.length) fail(field);
  return values;
}
function param(req: FastifyRequest): string {
  const value = (req.params as { id?: unknown }).id;
  if (typeof value !== 'string' || !UUID.test(value)) throw new HttpError(404, 'not_found', 'Recurso não encontrado');
  return value;
}
function conflict(err: unknown): never {
  const code = (err as { code?: string }).code;
  if (code === '23505') throw new HttpError(409, 'duplicate_name', 'Já existe um item com este nome');
  if (code === '23503' || code === '23514') throw new HttpError(409, 'invalid_association', 'A associação solicitada não é válida');
  throw err;
}

/** Tabelas de vínculo por recurso (canal ou fila): usuários diretos, grupos e a coluna do recurso. */
const LINK_TABLES = {
  channels: { users: 'user_channels', groups: 'group_channels', column: 'channel_id' },
  queues: { users: 'user_queues', groups: 'group_queues', column: 'queue_id' },
} as const;

/**
 * Administração de canal/fila limitada ao escopo do ator (PRM-R1/R2, negação padrão).
 * Master e a permissão *.view_all não são limitados pela lista do ator; qualquer outro ator
 * recebe 403 genérico, sem distinguir recurso inexistente de recurso fora do escopo.
 */
function requireResourceScope(p: Principal, kind: keyof typeof LINK_TABLES, resourceId: string): void {
  if (p.profile.isMaster) return;
  const viewAll: Permission = kind === 'channels' ? 'channels.view_all' : 'queues.view_all';
  if (p.permissions.has(viewAll)) return;
  const scope = kind === 'channels' ? p.channelIds : p.queueIds;
  if (!scope.includes(resourceId)) throw new HttpError(403, 'forbidden', 'Recurso fora do seu escopo');
}

/** Hold authorization steady through configuration writes and use current scopes. */
async function lockAndReloadChannelAccess(c: pg.PoolClient, p: Principal, need: Deps['need'], permission: Permission): Promise<Principal> {
  await lockUserAccessForWrite(c, p.orgId);
  const access = await loadUserAccess(c, p.userId);
  if (!access?.userActive) throw new HttpError(401, 'unauthenticated', 'Sessão inválida');
  if (!access.profileActive) throw new HttpError(403, 'forbidden', 'Permissão insuficiente');
  const current: Principal = {
    ...p,
    profile: { ...p.profile, isMaster: access.isMaster },
    permissions: access.permissions,
    channelIds: access.channels.map((channel) => channel.id),
    queueIds: access.queues.map((queue) => queue.id),
    scope: { channels: access.channels, queues: access.queues },
  };
  need(current, permission);
  return current;
}

/**
 * Entidades (usuários ou grupos) com pelo menos um canal ou fila, direto ou por grupo ativo,
 * fora do escopo do ator. Espelha validateNoInvisibleMembersExpansion: entidade com recurso
 * invisível não é visível ao ator. Consulta dentro da transação do tenant.
 */
async function outOfScopeOwners(c: pg.PoolClient, p: Principal, owners: 'users' | 'groups', ids: string[]): Promise<Set<string>> {
  const outside = `(e.channel_id IS NOT NULL AND NOT $3::boolean AND NOT (e.channel_id = ANY($4::uuid[])))
     OR (e.queue_id IS NOT NULL AND NOT $5::boolean AND NOT (e.queue_id = ANY($6::uuid[])))`;
  const activeGroup = 'JOIN public.access_groups g ON g.id = gm.group_id AND g.organization_id = gm.organization_id AND g.active';
  const sql = owners === 'users'
    ? `SELECT DISTINCT e.owner_id AS id FROM (
         SELECT uc.user_id AS owner_id, uc.channel_id, NULL::uuid AS queue_id FROM public.user_channels uc
          WHERE uc.organization_id = $1 AND uc.user_id = ANY($2::uuid[])
         UNION ALL
         SELECT gm.user_id, gc.channel_id, NULL::uuid FROM public.group_members gm ${activeGroup}
          JOIN public.group_channels gc ON gc.group_id = g.id AND gc.organization_id = g.organization_id
          WHERE gm.organization_id = $1 AND gm.user_id = ANY($2::uuid[])
         UNION ALL
         SELECT uq.user_id, NULL::uuid, uq.queue_id FROM public.user_queues uq
          WHERE uq.organization_id = $1 AND uq.user_id = ANY($2::uuid[])
         UNION ALL
         SELECT gm.user_id, NULL::uuid, gq.queue_id FROM public.group_members gm ${activeGroup}
          JOIN public.group_queues gq ON gq.group_id = g.id AND gq.organization_id = g.organization_id
          WHERE gm.organization_id = $1 AND gm.user_id = ANY($2::uuid[])
       ) e WHERE ${outside}`
    : `SELECT DISTINCT e.owner_id AS id FROM (
         SELECT gc.group_id AS owner_id, gc.channel_id, NULL::uuid AS queue_id FROM public.group_channels gc
          WHERE gc.organization_id = $1 AND gc.group_id = ANY($2::uuid[])
         UNION ALL
         SELECT gq.group_id, NULL::uuid, gq.queue_id FROM public.group_queues gq
          WHERE gq.organization_id = $1 AND gq.group_id = ANY($2::uuid[])
       ) e WHERE ${outside}`;
  const rows = (await c.query<{ id: string }>(sql, [
    p.orgId, ids, p.permissions.has('channels.view_all'), p.channelIds,
    p.permissions.has('queues.view_all'), p.queueIds,
  ])).rows;
  return new Set(rows.map((r) => r.id));
}

/**
 * Preserva no servidor as associações fora da visão do ator, sem expor seus UUIDs no payload.
 * Uma associação oculta nova continua recusada; associações visíveis seguem editáveis.
 */
async function preserveOutOfScopeLinks(c: pg.PoolClient, p: Principal, kind: keyof typeof LINK_TABLES, resourceId: string,
  userIds: string[], groupIds: string[]): Promise<{ userIds: string[]; groupIds: string[] }> {
  if (p.profile.isMaster) return { userIds, groupIds };
  const t = LINK_TABLES[kind];
  const currentUsers = (await c.query<{ id: string }>(`SELECT user_id AS id FROM public.${t.users} WHERE ${t.column} = $1`, [resourceId])).rows.map((r) => r.id);
  const currentGroups = (await c.query<{ id: string }>(`SELECT group_id AS id FROM public.${t.groups} WHERE ${t.column} = $1`, [resourceId])).rows.map((r) => r.id);
  const [hiddenCurrentUsers, hiddenCurrentGroups, hiddenRequestedUsers, hiddenRequestedGroups] = await Promise.all([
    currentUsers.length ? outOfScopeOwners(c, p, 'users', currentUsers) : new Set<string>(),
    currentGroups.length ? outOfScopeOwners(c, p, 'groups', currentGroups) : new Set<string>(),
    userIds.length ? outOfScopeOwners(c, p, 'users', userIds) : new Set<string>(),
    groupIds.length ? outOfScopeOwners(c, p, 'groups', groupIds) : new Set<string>(),
  ]);
  const currentUserSet = new Set(currentUsers); const currentGroupSet = new Set(currentGroups);
  const attemptsToAddHiddenUser = userIds.some((ownerId) => hiddenRequestedUsers.has(ownerId) && !currentUserSet.has(ownerId));
  const attemptsToAddHiddenGroup = groupIds.some((ownerId) => hiddenRequestedGroups.has(ownerId) && !currentGroupSet.has(ownerId));
  if (attemptsToAddHiddenUser || attemptsToAddHiddenGroup) {
    throw new HttpError(403, 'forbidden', 'Vínculo de usuário ou grupo fora do seu escopo');
  }
  return {
    userIds: [...new Set([...userIds.filter((ownerId) => !hiddenRequestedUsers.has(ownerId)), ...currentUsers.filter((ownerId) => hiddenCurrentUsers.has(ownerId))])],
    groupIds: [...new Set([...groupIds.filter((ownerId) => !hiddenRequestedGroups.has(ownerId)), ...currentGroups.filter((ownerId) => hiddenCurrentGroups.has(ownerId))])],
  };
}

export function registerChannelRoutes(app: FastifyInstance, deps: Deps): void {
  const { pool, requireAuth, need, simulationEnabled } = deps;
  app.get('/api/settings/channels', async (req) => {
    const p = await requireAuth(req);
    if (!p.permissions.has('channels.manage') && !p.permissions.has('queues.manage')) throw new HttpError(403, 'forbidden', 'Permissão insuficiente');
    const managesQueues = p.permissions.has('queues.manage');
    const allChannels = p.profile.isMaster || p.permissions.has('channels.view_all');
    const allQueues = p.profile.isMaster || p.permissions.has('queues.view_all');
    return withTenant(pool, p.orgId, async (c) => {
      const channels = (await c.query(`SELECT ch.id,ch.name,ch.kind,ch.provider,ch.connection_state,
        ch.distribution_enabled,ch.default_queue_id,ch.hours_override,
        COALESCE((SELECT json_agg(x.user_id) FROM public.user_channels x WHERE x.channel_id=ch.id),'[]') user_ids,
        COALESCE((SELECT json_agg(x.group_id) FROM public.group_channels x WHERE x.channel_id=ch.id),'[]') group_ids,
          COALESCE((SELECT json_agg(row_to_json(q)) FROM (SELECT id,name,kind,active,distribution_enabled,hours_override,
          COALESCE((SELECT json_agg(x.user_id) FROM public.user_queues x WHERE x.queue_id=queues.id),'[]') user_ids,
          COALESCE((SELECT json_agg(x.group_id) FROM public.group_queues x WHERE x.queue_id=queues.id),'[]') group_ids
          FROM public.queues WHERE channel_id=ch.id AND ($3::boolean OR id=ANY($4::uuid[])) ORDER BY name) q),'[]') queues
        FROM public.channels ch
        WHERE $1::boolean OR ch.id=ANY($2::uuid[]) OR EXISTS (
          SELECT 1 FROM public.queues q_scope WHERE q_scope.channel_id=ch.id AND ($3::boolean OR q_scope.id=ANY($4::uuid[])))
        ORDER BY ch.name`, [allChannels, p.channelIds, allQueues, p.queueIds])).rows;
      const org = (await c.query('SELECT hours_config,distribution_capacity FROM public.organizations WHERE id=$1', [p.orgId])).rows[0];
      const general = org?.hours_config ?? null;
      const allUsers = (await c.query<{id:string;name:string;active:boolean}>("SELECT id,full_name name,status='ativo' active FROM public.users WHERE organization_id=$1 ORDER BY full_name", [p.orgId])).rows;
      const allGroups = (await c.query<{id:string;name:string;active:boolean;distribution_enabled:boolean}>(
        'SELECT id,name,active,distribution_enabled FROM public.access_groups WHERE organization_id=$1 ORDER BY name', [p.orgId])).rows;
      const hiddenUsers = p.profile.isMaster ? new Set<string>() : await outOfScopeOwners(c, p, 'users', allUsers.map((x) => x.id));
      const hiddenGroups = p.profile.isMaster ? new Set<string>() : await outOfScopeOwners(c, p, 'groups', allGroups.map((x) => x.id));
      const users = allUsers.filter((x) => !hiddenUsers.has(x.id));
      const groups = allGroups.filter((x) => !hiddenGroups.has(x.id)).map((g) => ({
        ...g, distribution_enabled: managesQueues ? g.distribution_enabled : null,
      }));
      const visibleUserIds = users.map((x) => x.id);
      const visibleUserIdSet = new Set(visibleUserIds);
      const visibleGroupIdSet = new Set(groups.map((x) => x.id));
      const userCapacities = managesQueues
        ? (await c.query('SELECT user_id,capacity FROM public.user_conversation_capacities WHERE organization_id=$1 AND user_id=ANY($2::uuid[]) ORDER BY user_id',[p.orgId,visibleUserIds])).rows
        : [];
      const resolvedChannels = channels.map((ch: any) => {
        const channelConfigurable = allChannels || p.channelIds.includes(ch.id);
        const defaultQueueVisible = !ch.default_queue_id || allQueues || p.queueIds.includes(ch.default_queue_id);
        return {
          ...ch,
          channelConfigurable,
          defaultQueueVisible: channelConfigurable && defaultQueueVisible,
          ...(!channelConfigurable ? { provider: null, connection_state: null, distribution_enabled: false,
            default_queue_id: null, hours_override: null, user_ids: [], group_ids: [] } : {}),
          ...(channelConfigurable && !defaultQueueVisible ? { default_queue_id: null } : {}),
          ...(channelConfigurable ? {
            user_ids: (ch.user_ids as string[]).filter((ownerId) => visibleUserIdSet.has(ownerId)),
            group_ids: (ch.group_ids as string[]).filter((ownerId) => visibleGroupIdSet.has(ownerId)),
          } : {}),
          queues: (ch.queues as any[]).map((q) => ({
            ...q,
            user_ids: (q.user_ids as string[]).filter((ownerId) => visibleUserIdSet.has(ownerId)),
            group_ids: (q.group_ids as string[]).filter((ownerId) => visibleGroupIdSet.has(ownerId)),
            ...resolveEffectiveHours(ch.hours_override, q.hours_override, general),
          })),
        };
      });
      return { simulatedChannel: simulationEnabled ? { label: 'Canal simulado local', noExternalConnection: true } : null, channels: resolvedChannels, users, groups,
        providers: providers.map((x) => ({ ...x, ...providerStatus })), generalHours: managesQueues ? general : null,
        distributionCapacity: managesQueues ? org?.distribution_capacity ?? null : null, userCapacities };
    });
  });

  app.patch('/api/settings/distribution-groups/:id', async (req) => {
    const p = await requireAuth(req); need(p, 'queues.manage');
    const groupId = param(req); const b = object(req.body ?? {}, 'body');
    if (typeof b.distributionEnabled !== 'boolean') fail('distributionEnabled');
    return withTenant(pool, p.orgId, async (c) => {
      const authorized = await lockAndReloadChannelAccess(c, p, need, 'queues.manage');
      if (!authorized.profile.isMaster && (await outOfScopeOwners(c, authorized, 'groups', [groupId])).has(groupId)) {
        throw new HttpError(403, 'forbidden', 'Grupo fora do seu escopo');
      }
      const row = (await c.query(
        `UPDATE public.access_groups SET distribution_enabled=$3
          WHERE id=$1 AND organization_id=$2 AND active
          RETURNING id,name,distribution_enabled`,
        [groupId,p.orgId,b.distributionEnabled],
      )).rows[0];
      if (!row) throw new HttpError(404,'not_found','Grupo não encontrado ou inativo');
      await audit(c,{orgId:p.orgId,actorId:p.userId,action:'distribution_group_updated',objectType:'group',objectId:groupId,detail:{distribution:b.distributionEnabled === true}});
      return row;
    });
  });

  app.patch('/api/settings/channels/general-hours', async (req) => {
    const p = await requireAuth(req); need(p, 'queues.manage');
    const cfg = validateHoursConfig(object(req.body ?? {}, 'body').hours, 'hours');
    return withTenant(pool, p.orgId, async (c) => {
      await lockAndReloadChannelAccess(c, p, need, 'queues.manage');
      await c.query('UPDATE public.organizations SET hours_config=$2::jsonb WHERE id=$1', [p.orgId, JSON.stringify(cfg)]);
      await audit(c, { orgId: p.orgId, actorId: p.userId, action: 'general_hours_updated', objectType: 'organization', objectId: p.orgId });
      return { hours: cfg };
    });
  });

  app.patch('/api/settings/distribution-capacity', async (req) => {
    const p=await requireAuth(req); need(p,'queues.manage'); const b=object(req.body ?? {},'body');
    const global=validateQueueCapacity(b.globalCapacity);
    if(!Array.isArray(b.userCapacities)||b.userCapacities.length>300) fail('userCapacities');
    const overrides=(b.userCapacities as unknown[]).map((raw)=>{const r=object(raw,'userCapacities');return {userId:id(r.userId,'userId'),capacity:validateQueueCapacity(r.capacity)}});
    if(overrides.some(x=>x.capacity===null)||new Set(overrides.map(x=>x.userId)).size!==overrides.length) fail('userCapacities');
    return withTenant(pool,p.orgId,async(c)=>{
      const authorized=await lockAndReloadChannelAccess(c,p,need,'queues.manage');
      const ids=overrides.map(x=>x.userId);
      const found=(await c.query('SELECT count(*)::int n FROM public.users WHERE organization_id=$1 AND id=ANY($2::uuid[]) AND status=\'ativo\'',[p.orgId,ids])).rows[0].n;
      if(found!==ids.length) fail('userCapacities');
      const activeUserIds=(await c.query<{id:string}>("SELECT id FROM public.users WHERE organization_id=$1 AND status='ativo'",[p.orgId])).rows.map((x)=>x.id);
      const hiddenUsers=authorized.profile.isMaster?new Set<string>():await outOfScopeOwners(c,authorized,'users',activeUserIds);
      if(ids.some((userId)=>hiddenUsers.has(userId))) fail('userCapacities');
      const visibleUserIds=activeUserIds.filter((userId)=>!hiddenUsers.has(userId));
      await c.query('UPDATE public.organizations SET distribution_capacity=$2 WHERE id=$1',[p.orgId,global]);
      await c.query('DELETE FROM public.user_conversation_capacities WHERE organization_id=$1 AND user_id=ANY($2::uuid[])',[p.orgId,visibleUserIds]);
      if(overrides.length) await c.query('INSERT INTO public.user_conversation_capacities(organization_id,user_id,capacity) SELECT $1,x.user_id,x.capacity FROM jsonb_to_recordset($2::jsonb) x(user_id uuid,capacity integer)',[p.orgId,JSON.stringify(overrides.map(x=>({user_id:x.userId,capacity:x.capacity})))]);
      await audit(c,{orgId:p.orgId,actorId:p.userId,action:'distribution_capacity_updated',objectType:'organization',objectId:p.orgId,detail:{count:overrides.length}});
      return {globalCapacity:global,userCapacities:overrides};
    });
  });

  app.patch('/api/settings/channels/:id', async (req) => {
    const p = await requireAuth(req); need(p, 'channels.manage');
    const channelId = param(req); const b = object(req.body ?? {}, 'body');
    const distribution = b.distributionEnabled;
    if (typeof distribution !== 'boolean') fail('distributionEnabled');
    const requestedQueueId = b.defaultQueueId === undefined ? undefined
      : b.defaultQueueId === null ? null : id(b.defaultQueueId, 'defaultQueueId');
    const schedule = validateHoursConfig(b.hoursOverride, 'hoursOverride');
    const userIds = listIds(b.userIds, 'userIds'); const groupIds = listIds(b.groupIds, 'groupIds');
    try { return await withTenant(pool, p.orgId, async (c) => {
      const authorized = await lockAndReloadChannelAccess(c, p, need, 'channels.manage');
      requireResourceScope(authorized, 'channels', channelId);
      const channel = (await c.query<{ default_queue_id: string | null }>('SELECT default_queue_id FROM public.channels WHERE id=$1 FOR UPDATE', [channelId])).rows[0];
      const currentDefault = channel?.default_queue_id ?? null;
      if (requestedQueueId !== undefined && requestedQueueId !== currentDefault) {
        // Trocar ou remover a fila padrão exige ver a nova e a atual: nada muda em silêncio.
        if (requestedQueueId) requireResourceScope(authorized, 'queues', requestedQueueId);
        if (currentDefault) requireResourceScope(authorized, 'queues', currentDefault);
      }
      const queueId = requestedQueueId === undefined ? currentDefault : requestedQueueId;
      if (queueId && !(await c.query('SELECT id FROM public.queues WHERE id=$1 AND channel_id=$2', [queueId, channelId])).rowCount) throw new HttpError(400, 'invalid_association', 'A fila padrão precisa pertencer ao canal');
      if ((await c.query('SELECT count(*)::int n FROM public.users WHERE organization_id=$1 AND id=ANY($2::uuid[])', [p.orgId,userIds])).rows[0].n !== userIds.length ||
          (await c.query('SELECT count(*)::int n FROM public.access_groups WHERE organization_id=$1 AND id=ANY($2::uuid[]) AND active', [p.orgId,groupIds])).rows[0].n !== groupIds.length) fail('access');
      const links = await preserveOutOfScopeLinks(c, authorized, 'channels', channelId, userIds, groupIds);
      const updated = (await c.query(`UPDATE public.channels SET distribution_enabled=$3,default_queue_id=$4,hours_override=$5::jsonb
        WHERE id=$1 AND organization_id=$2 RETURNING id,name,kind,provider,connection_state,distribution_enabled,default_queue_id,hours_override`,
        [channelId,p.orgId,distribution,queueId,JSON.stringify(schedule)])).rows[0];
      if (!updated) throw new HttpError(404,'not_found','Canal não encontrado');
      await c.query('DELETE FROM public.user_channels WHERE channel_id=$1',[channelId]);
      await c.query('DELETE FROM public.group_channels WHERE channel_id=$1',[channelId]);
      if (links.userIds.length) await c.query('INSERT INTO public.user_channels(organization_id,user_id,channel_id) SELECT $1,unnest($2::uuid[]),$3',[p.orgId,links.userIds,channelId]);
      if (links.groupIds.length) await c.query('INSERT INTO public.group_channels(organization_id,group_id,channel_id) SELECT $1,unnest($2::uuid[]),$3',[p.orgId,links.groupIds,channelId]);
      await audit(c,{orgId:p.orgId,actorId:p.userId,action:'channel_configuration_updated',objectType:'channel',objectId:channelId,detail:{distribution,users:links.userIds.length,groups:links.groupIds.length}});
      const defaultQueueVisible = !updated.default_queue_id || authorized.profile.isMaster || authorized.permissions.has('queues.view_all') || authorized.queueIds.includes(updated.default_queue_id);
      return { ...updated, default_queue_id: defaultQueueVisible ? updated.default_queue_id : null,
        defaultQueueVisible, channelConfigurable: true };
    }); } catch (err) { conflict(err); }
  });

  app.post('/api/settings/channels/:id/queues', async (req, reply) => {
    const p = await requireAuth(req); need(p, 'queues.manage');
    const channelId = param(req);
    const b = object(req.body ?? {}, 'body'); const queueName = name(b.name);
    const kind = b.kind === undefined ? 'restrita' : b.kind;
    if (kind !== 'entrada' && kind !== 'restrita') fail('kind');
    try { const row = await withTenant(pool,p.orgId,async (c) => {
      const authorized = await lockAndReloadChannelAccess(c, p, need, 'queues.manage');
      requireResourceScope(authorized, 'channels', channelId);
      const channel = (await c.query('SELECT id FROM public.channels WHERE id=$1 AND organization_id=$2 FOR UPDATE',[channelId,p.orgId])).rows[0];
      if (!channel) throw new HttpError(404,'not_found','Canal não encontrado');
      const q = (await c.query(`INSERT INTO public.queues(organization_id,channel_id,name,kind) VALUES($1,$2,$3,$4)
        RETURNING id,name,kind,active,distribution_enabled,hours_override`,[p.orgId,channelId,queueName,kind])).rows[0];
      await audit(c,{orgId:p.orgId,actorId:p.userId,action:'queue_created',objectType:'queue',objectId:q.id,detail:{channelId}}); return q;
    }); return reply.code(201).send(row); } catch (err) { conflict(err); }
  });

  app.put('/api/settings/queues/:id', async (req) => {
    const p = await requireAuth(req); need(p, 'queues.manage');
    const queueId=param(req);
    const b=object(req.body ?? {},'body'); const queueName=name(b.name);
    if (typeof b.active !== 'boolean' || typeof b.distributionEnabled !== 'boolean') fail('queue settings');
    const schedule=validateHoursConfig(b.hoursOverride,'hoursOverride');
    const userIds=listIds(b.userIds,'userIds'), groupIds=listIds(b.groupIds,'groupIds');
    try { return await withTenant(pool,p.orgId,async(c)=>{
      const authorized = await lockAndReloadChannelAccess(c, p, need, 'queues.manage');
      requireResourceScope(authorized, 'queues', queueId);
      await c.query('SELECT id FROM public.queues WHERE id=$1 FOR UPDATE',[queueId]);
      if ((await c.query('SELECT count(*)::int n FROM public.users WHERE organization_id=$1 AND id=ANY($2::uuid[])',[p.orgId,userIds])).rows[0].n !== userIds.length ||
          (await c.query('SELECT count(*)::int n FROM public.access_groups WHERE organization_id=$1 AND id=ANY($2::uuid[]) AND active',[p.orgId,groupIds])).rows[0].n !== groupIds.length) fail('access');
      const links = await preserveOutOfScopeLinks(c, authorized, 'queues', queueId, userIds, groupIds);
      const row=(await c.query(`UPDATE public.queues SET name=$3,active=$4,distribution_enabled=$5,hours_override=$6::jsonb
        WHERE id=$1 AND organization_id=$2 RETURNING id,channel_id,name,kind,active,distribution_enabled,hours_override`,
        [queueId,p.orgId,queueName,b.active,b.distributionEnabled,JSON.stringify(schedule)])).rows[0];
      if(!row) throw new HttpError(404,'not_found','Fila não encontrada');
      await c.query('DELETE FROM public.user_queues WHERE queue_id=$1',[queueId]); await c.query('DELETE FROM public.group_queues WHERE queue_id=$1',[queueId]);
      if(links.userIds.length) await c.query('INSERT INTO public.user_queues(organization_id,user_id,queue_id) SELECT $1,unnest($2::uuid[]),$3',[p.orgId,links.userIds,queueId]);
      if(links.groupIds.length) await c.query('INSERT INTO public.group_queues(organization_id,group_id,queue_id) SELECT $1,unnest($2::uuid[]),$3',[p.orgId,links.groupIds,queueId]);
      await audit(c,{orgId:p.orgId,actorId:p.userId,action:'queue_updated',objectType:'queue',objectId:queueId,detail:{active:b.active as boolean,distribution:b.distributionEnabled as boolean}}); return row;
    }); } catch(err){ conflict(err); }
  });
}
