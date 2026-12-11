/**
 * Acesso efetivo de um usuário: perfil (GAP), visão de conversas e escopo de canais e filas.
 * Escopo = vínculo direto (user_channels/user_queues) ∪ vínculo por grupo ativo (group_channels/group_queues).
 * Perfil inativo não concede nenhuma permissão.
 */
import type pg from 'pg';
import { type ConversationView, type Permission, isConversationView, isPermission } from './permissions.js';

export interface UserAccess {
  userId: string;
  name: string;
  userActive: boolean;
  profileId: string;
  profileName: string;
  isMaster: boolean;
  profileActive: boolean;
  conversationView: ConversationView;
  permissions: ReadonlySet<Permission>;
  channels: Array<{ id: string; name: string }>;
  queues: Array<{ id: string; name: string; channelId: string }>;
}

type Client = Pick<pg.PoolClient, 'query'>;

/** Carrega o acesso efetivo. Retorna null se o usuário não existe na organização (RLS já limita ao tenant). */
export async function loadUserAccess(c: Client, userId: string): Promise<UserAccess | null> {
  const u = (await c.query<{
    id: string; full_name: string; status: string; profile_id: string; profile_name: string;
    is_master: boolean; profile_active: boolean; conversation_view: string;
  }>(
    `SELECT u.id, u.full_name, u.status, p.id AS profile_id, p.name AS profile_name,
            p.is_master, p.active AS profile_active, p.conversation_view
     FROM public.users u JOIN public.access_profiles p ON p.id = u.profile_id
     WHERE u.id = $1`, [userId])).rows[0];
  if (!u) return null;

  const perms = (await c.query<{ permission: string }>(
    'SELECT permission FROM public.access_profile_permissions WHERE profile_id = $1', [u.profile_id])).rows
    .map((r) => r.permission)
    .filter(isPermission);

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
    // Perfil inativo: nenhuma permissão, mesmo que as linhas existam.
    permissions: new Set(profileActive ? perms : []),
    channels,
    queues: queues.map((q) => ({ id: q.id, name: q.name, channelId: q.channel_id })),
  };
}
