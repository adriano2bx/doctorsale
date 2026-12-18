/**
 * Acesso efetivo de um usuário: perfil (GAP), visão de conversas e escopo de canais e filas.
 * Escopo = vínculo direto (user_channels/user_queues) ∪ vínculo por grupo ativo (group_channels/group_queues).
 * Perfil inativo não concede nenhuma permissão.
 */
import type pg from 'pg';
import { PERMISSION_CATALOG, type ContactView, type ConversationView, type Permission, isContactView, isConversationView, isPermission } from './permissions.js';

export interface UserAccess {
  userId: string;
  name: string;
  userActive: boolean;
  profileId: string;
  profileName: string;
  isMaster: boolean;
  profileActive: boolean;
  conversationView: ConversationView;
  contactView: ContactView;
  permissions: ReadonlySet<Permission>;
  channels: Array<{ id: string; name: string }>;
  queues: Array<{ id: string; name: string; channelId: string }>;
}

/** SQL compartilhado para limitar Contatos/Empresas por responsável, Equipe ou organização. */
export function contactVisibilitySql(alias: string, view: ContactView, organizationParam: number, userParam: number): string {
  if (!/^[a-z][a-z0-9_]*$/.test(alias) || !Number.isInteger(organizationParam) || !Number.isInteger(userParam)) {
    throw new Error('Parâmetros inválidos para escopo de contatos');
  }
  const organization = `$${organizationParam}::uuid`;
  const user = `$${userParam}::uuid`;
  const tenant = `${alias}.organization_id = ${organization}`;
  switch (view) {
    // Keep the highest placeholder bound in the predicate for every view. Call sites
    // pass both tenant and user parameters; omitting the user reference in `all` or
    // `none` makes PostgreSQL reject otherwise valid bindings (08P01).
    case 'all': return `(${tenant} AND ${user} IS NOT NULL)`;
    case 'mine': return `(${tenant} AND ${alias}.account_manager_id = ${user})`;
    case 'group': return `(${tenant} AND (${alias}.account_manager_id = ${user} OR ${alias}.account_manager_id IN (
      SELECT gm2.user_id FROM public.group_members gm1
      JOIN public.access_groups g ON g.id = gm1.group_id AND g.organization_id = ${organization} AND g.active AND g.is_equipe
      JOIN public.group_members gm2 ON gm2.group_id = gm1.group_id
      WHERE gm1.user_id = ${user}
    )))`;
    default: return `(${tenant} AND ${user} IS NOT NULL AND FALSE)`;
  }
}

type Client = Pick<pg.PoolClient, 'query'>;

/**
 * Serialize authorization-sensitive writes against profile/user/group scope
 * administration. Access updates take the exclusive transaction lock with this
 * exact key; business writes take its shared form and hold it through commit.
 */
export async function lockUserAccessForWrite(c: Client, organizationId: string): Promise<void> {
  await c.query(
    "SELECT pg_advisory_xact_lock_shared(hashtextextended('doctorsale:access-users:' || $1::text, 0))",
    [organizationId],
  );
}

/** Carrega o acesso efetivo. Retorna null se o usuário não existe na organização (RLS já limita ao tenant). */
export async function loadUserAccess(c: Client, userId: string): Promise<UserAccess | null> {
  const u = (await c.query<{
    id: string; full_name: string; status: string; profile_id: string; profile_name: string;
    is_master: boolean; profile_active: boolean; conversation_view: string; contact_view: string;
  }>(
    `SELECT u.id, u.full_name, u.status, p.id AS profile_id, p.name AS profile_name,
            p.is_master, p.active AS profile_active, p.conversation_view, p.contact_view
     FROM public.users u JOIN public.access_profiles p ON p.id = u.profile_id
     WHERE u.id = $1`, [userId])).rows[0];
  if (!u) return null;

  const perms = (await c.query<{ permission: string }>(
    'SELECT permission FROM public.access_profile_permissions WHERE profile_id = $1', [u.profile_id])).rows
    .map((r) => r.permission)
    .filter(isPermission)
    .filter((permission) => !PERMISSION_CATALOG[permission].masterOnly || u.is_master);

  const channels = (await c.query<{ id: string; name: string }>(
    `SELECT ch.id, ch.name FROM public.channels ch
     WHERE ch.id IN (
       SELECT uc.channel_id FROM public.user_channels uc WHERE uc.user_id = $1
       UNION
       SELECT gc.channel_id FROM public.group_channels gc
         JOIN public.access_groups g ON g.id = gc.group_id AND g.active
         JOIN public.group_members gm ON gm.group_id = g.id
       WHERE gm.user_id = $1)
     ORDER BY ch.name`, [userId])).rows;

  const queues = (await c.query<{ id: string; name: string; channel_id: string }>(
    `SELECT q.id, q.name, q.channel_id FROM public.queues q
     WHERE q.id IN (
       SELECT uq.queue_id FROM public.user_queues uq WHERE uq.user_id = $1
       UNION
       SELECT gq.queue_id FROM public.group_queues gq
         JOIN public.access_groups g ON g.id = gq.group_id AND g.active
         JOIN public.group_members gm ON gm.group_id = g.id
       WHERE gm.user_id = $1)
     ORDER BY q.name`, [userId])).rows;

  const profileActive = u.profile_active;
  return {
    userId: u.id,
    name: u.full_name,
    userActive: u.status === 'ativo',
    profileId: u.profile_id,
    profileName: u.profile_name,
    isMaster: u.is_master,
    profileActive,
    conversationView: profileActive && isConversationView(u.conversation_view) ? u.conversation_view : 'none',
    contactView: profileActive && u.is_master ? 'all'
      : profileActive && isContactView(u.contact_view) ? u.contact_view : 'none',
    // Perfil inativo: nenhuma permissão, mesmo que as linhas existam.
    permissions: new Set(profileActive ? perms : []),
    channels,
    queues: queues.map((q) => ({ id: q.id, name: q.name, channelId: q.channel_id })),
  };
}
