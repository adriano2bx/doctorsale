import type pg from 'pg';
import { audit } from './audit.js';

/**
 * Tenta atribuir uma conversa de fila automaticamente conforme CONV-08.
 * A transação do chamador é mantida: mensagem, eventos e atribuição são atômicos.
 */
export async function distributeInbound(
  c: pg.PoolClient,
  input: { organizationId: string; conversationId: string; channelId: string; queueId: string; defaultQueueId?: string },
): Promise<string | null> {
  // Serializa a escolha dentro da fila; locks dos agentes também protegem capacidade
  // quando filas diferentes tentam atribuir ao mesmo usuário ao mesmo tempo.
  let queueId = input.queueId;
  const readSettings = async (id: string) => (await c.query<{ channel_enabled: boolean; queue_enabled: boolean; queue_active: boolean }>(
    `SELECT ch.distribution_enabled AS channel_enabled,
            q.distribution_enabled AS queue_enabled, q.active AS queue_active
       FROM public.channels ch JOIN public.queues q ON q.channel_id=ch.id
      WHERE ch.id=$1 AND q.id=$2`, [input.channelId, id])).rows[0];
  let settings = await readSettings(queueId);
  if ((!settings?.channel_enabled || !settings.queue_enabled || !settings.queue_active)
      && input.defaultQueueId && input.defaultQueueId !== queueId) {
    queueId = input.defaultQueueId;
    settings = await readSettings(queueId);
  }
  if (!settings?.channel_enabled || !settings.queue_enabled || !settings.queue_active) return null;
  await c.query(
    "SELECT pg_advisory_xact_lock(hashtextextended('doctorsale:distribution:' || $1::text, 0))",
    [queueId],
  );

  // CONV-10 (regra local): gerente de contas do contato tem prioridade somente se cumprir todos os
  // critérios de elegibilidade abaixo. Caso contrário, segue a distribuição atual (CONV-08) sem alteração.
  const managerId = (await c.query<{ account_manager_id: string | null }>(
    `SELECT ct.account_manager_id
       FROM public.conversations cv
       JOIN public.contacts ct ON ct.id=cv.contact_id AND ct.organization_id=cv.organization_id
      WHERE cv.id=$1 AND cv.organization_id=$2`, [input.conversationId, input.organizationId])).rows[0]?.account_manager_id ?? null;
  if (managerId) {
    const manager = (await c.query<{ status: string; availability: string | null; channel_authorized: boolean; queue_authorized: boolean }>(
      `SELECT u.status, presence.availability,
              (EXISTS (SELECT 1 FROM public.user_channels uc WHERE uc.organization_id=u.organization_id AND uc.user_id=u.id AND uc.channel_id=$3)
               OR EXISTS (SELECT 1 FROM public.group_members gm JOIN public.group_channels gc ON gc.organization_id=gm.organization_id AND gc.group_id=gm.group_id
                         WHERE gm.organization_id=u.organization_id AND gm.user_id=u.id AND gc.channel_id=$3)
               OR EXISTS (SELECT 1 FROM public.access_profile_permissions pp WHERE pp.profile_id=u.profile_id AND pp.permission='channels.view_all')) AS channel_authorized,
              (EXISTS (SELECT 1 FROM public.user_queues uq WHERE uq.organization_id=u.organization_id AND uq.user_id=u.id AND uq.queue_id=$4)
               OR EXISTS (SELECT 1 FROM public.group_members gm JOIN public.group_queues gq ON gq.organization_id=gm.organization_id AND gq.group_id=gm.group_id
                         WHERE gm.organization_id=u.organization_id AND gm.user_id=u.id AND gq.queue_id=$4)
               OR EXISTS (SELECT 1 FROM public.access_profile_permissions pp WHERE pp.profile_id=u.profile_id AND pp.permission='queues.view_all')) AS queue_authorized
         FROM public.users u
       LEFT JOIN public.agent_presence presence ON presence.user_id=u.id AND presence.organization_id=u.organization_id
       WHERE u.id=$1 AND u.organization_id=$2`, [managerId, input.organizationId, input.channelId, queueId])).rows[0];
    // CONV-09/10 delegated rule: an unavailable named account manager leaves the conversation in its
    // compatible queue. Do not silently substitute another manager/agent.
    if (manager?.status === 'ativo' && manager.availability !== 'available'
        && manager.channel_authorized && manager.queue_authorized) return null;
  }
  const pickCandidate = async (onlyUserId: string | null): Promise<{ id: string } | undefined> => (await c.query<{ id: string }>(
    `SELECT u.id
       FROM public.users u
       JOIN public.access_profiles profile ON profile.id=u.profile_id AND profile.organization_id=u.organization_id
       JOIN public.agent_presence presence ON presence.user_id=u.id AND presence.organization_id=u.organization_id
       JOIN public.organizations org ON org.id=u.organization_id
       LEFT JOIN public.user_conversation_capacities capacity
         ON capacity.user_id=u.id AND capacity.organization_id=u.organization_id
      WHERE u.organization_id=$1 AND u.status='ativo'
        AND ($4::uuid IS NULL OR u.id=$4::uuid)
        AND profile.active AND profile.conversation_view <> 'none'
        AND presence.availability='available'
        AND EXISTS (SELECT 1 FROM public.access_profile_permissions pp WHERE pp.profile_id=profile.id AND pp.permission='conv.view')
        AND EXISTS (SELECT 1 FROM public.access_profile_permissions pp WHERE pp.profile_id=profile.id AND pp.permission='conv.message')
        AND EXISTS (
          SELECT 1 FROM public.group_members gm
          JOIN public.access_groups ag ON ag.id=gm.group_id AND ag.organization_id=gm.organization_id
          WHERE gm.organization_id=u.organization_id AND gm.user_id=u.id
            AND ag.active AND ag.distribution_enabled
        )
        AND (
          EXISTS (SELECT 1 FROM public.user_channels uc WHERE uc.organization_id=u.organization_id AND uc.user_id=u.id AND uc.channel_id=$2)
          OR EXISTS (SELECT 1 FROM public.group_members gm JOIN public.group_channels gc
               ON gc.organization_id=gm.organization_id AND gc.group_id=gm.group_id
             WHERE gm.organization_id=u.organization_id AND gm.user_id=u.id AND gc.channel_id=$2)
          OR EXISTS (SELECT 1 FROM public.access_profile_permissions pp WHERE pp.profile_id=profile.id AND pp.permission='channels.view_all')
        )
        AND (
          EXISTS (SELECT 1 FROM public.user_queues uq WHERE uq.organization_id=u.organization_id AND uq.user_id=u.id AND uq.queue_id=$3)
          OR EXISTS (SELECT 1 FROM public.group_members gm JOIN public.group_queues gq
               ON gq.organization_id=gm.organization_id AND gq.group_id=gm.group_id
             WHERE gm.organization_id=u.organization_id AND gm.user_id=u.id AND gq.queue_id=$3)
          OR EXISTS (SELECT 1 FROM public.access_profile_permissions pp WHERE pp.profile_id=profile.id AND pp.permission='queues.view_all')
        )
        AND (
          COALESCE(capacity.capacity, org.distribution_capacity) IS NULL
          OR (SELECT count(*) FROM public.conversations open
               WHERE open.organization_id=u.organization_id AND open.assigned_user_id=u.id
                 AND open.status IN ('fila','em_atendimento')) < COALESCE(capacity.capacity, org.distribution_capacity)
        )
      ORDER BY
        (SELECT count(*) FROM public.conversations open
          WHERE open.organization_id=u.organization_id AND open.assigned_user_id=u.id
            AND open.status IN ('fila','em_atendimento')) ASC,
        presence.last_received_at ASC NULLS FIRST,
        u.id ASC
      FOR UPDATE OF u, presence SKIP LOCKED
      LIMIT 1`, [input.organizationId, input.channelId, queueId, onlyUserId])).rows[0];

  // Gerente bloqueado por outra transação (SKIP LOCKED) ou não elegível cai na distribuição atual.
  const preferredQueueId = queueId;
  let managerCandidate = managerId ? await pickCandidate(managerId) : undefined;
  if (!managerCandidate && managerId && input.defaultQueueId && input.defaultQueueId !== queueId) {
    const fallbackSettings = await readSettings(input.defaultQueueId);
    if (fallbackSettings?.channel_enabled && fallbackSettings.queue_enabled && fallbackSettings.queue_active) {
      await c.query("SELECT pg_advisory_xact_lock(hashtextextended('doctorsale:distribution:' || $1::text, 0))", [input.defaultQueueId]);
      queueId = input.defaultQueueId;
      managerCandidate = await pickCandidate(managerId);
      if (managerCandidate) await c.query(
        'UPDATE public.conversations SET queue_id=$2 WHERE id=$1 AND organization_id=$3 AND status=\'fila\'',
        [input.conversationId, queueId, input.organizationId]);
      else queueId = preferredQueueId;
    }
  }
  const candidate = managerCandidate ?? await pickCandidate(null);
  if (!candidate) return null;
  const distribution = managerCandidate ? 'account_manager' : 'least_open';

  const assigned = await c.query(
    `UPDATE public.conversations
        SET status='em_atendimento', assigned_user_id=$2, accepted_at=now(), updated_at=now(), version=version+1
      WHERE id=$1 AND organization_id=$3 AND status='fila'`,
    [input.conversationId, candidate.id, input.organizationId],
  );
  if (assigned.rowCount !== 1) return null;
  await c.query(
    `UPDATE public.agent_presence SET last_received_at=now(), updated_at=now()
      WHERE organization_id=$1 AND user_id=$2`, [input.organizationId, candidate.id]);
  await c.query(
    `INSERT INTO public.conversation_events (organization_id, conversation_id, kind, actor_user_id, label)
     VALUES ($1,$2,'distribuida',NULL,'Conversa distribuída automaticamente')`,
    [input.organizationId, input.conversationId],
  );
  await audit(c, {
    orgId: input.organizationId, actorId: null, action: 'conversation_auto_assigned',
    objectType: 'conversation', objectId: input.conversationId, detail: { distribution },
  });
  return candidate.id;
}
