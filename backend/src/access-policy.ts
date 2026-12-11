/**
 * Access control policy validation for PRM-R6 and scope restrictions.
 * Shared module for both app and tests to ensure consistency.
 */

import type { Permission, ConversationView } from './permissions.js';
import { HttpError } from './db.js';

export const CONVERSATION_VIEW_ORDER: Record<ConversationView, number> = {
  none: 0,
  mine: 1,
  group: 2,
  scope: 3,
  all: 4,
};

/** Conversation view hierarchy: none < mine < group < scope < all */
export function viewLevelAllowed(grantedView: ConversationView, actorView: ConversationView): boolean {
  return CONVERSATION_VIEW_ORDER[grantedView] <= CONVERSATION_VIEW_ORDER[actorView];
}

/** PRM-R6: Validate that actor can grant all requested permissions. */
export function validatePermissionGrant(
  requestedPerms: Permission[],
  actorIsMaster: boolean,
  actorPerms: ReadonlySet<Permission>
): void {
  if (actorIsMaster) return;
  for (const perm of requestedPerms) {
    if (!actorPerms.has(perm)) {
      throw new HttpError(403, 'forbidden', 'Não é possível conceder permissão que você não possui');
    }
  }
}

/** PRM-R6: Validate that actor can grant requested conversation view level. */
export function validateViewGrant(
  grantedView: ConversationView,
  actorIsMaster: boolean,
  actorView: ConversationView
): void {
  if (actorIsMaster) return;
  if (!viewLevelAllowed(grantedView, actorView)) {
    throw new HttpError(403, 'forbidden', 'Não é possível conceder nível de visão superior ao seu próprio');
  }
}

/** Scope validation: Check that assigned resources are either current (retain invisible) or in actor's scope. */
export function validateScopeAssignment(
  requestedIds: string[],
  currentIds: string[],
  actorIds: string[],
  actorHasViewAll: boolean,
  fieldName: string
): void {
  if (actorHasViewAll) return;
  const currentSet = new Set(currentIds);
  const actorSet = new Set(actorIds);
  for (const id of requestedIds) {
    if (!currentSet.has(id) && !actorSet.has(id)) {
      throw new HttpError(403, 'forbidden', `Não é possível atribuir ${fieldName} fora do seu escopo`);
    }
  }
}

/** Scope validation: Prevent adding NEW members if resulting group has resources invisible to manager. */
export function validateNoInvisibleMembersExpansion(
  requestedMemberIds: string[],
  currentMemberIds: string[],
  resultingChannelIds: string[],
  resultingQueueIds: string[],
  actorChannelIds: string[],
  actorQueueIds: string[],
  actorHasChannelViewAll: boolean,
  actorHasQueueViewAll: boolean
): void {
  // Only check if adding NEW members (not retaining/removing existing ones)
  const newMembers = requestedMemberIds.filter(mid => !currentMemberIds.includes(mid));
  if (newMembers.length === 0) return;

  // Check if resulting group has invisible resources
  const invisibleChannels = resultingChannelIds.filter(
    id => !actorChannelIds.includes(id) && !actorHasChannelViewAll
  );
  const invisibleQueues = resultingQueueIds.filter(
    id => !actorQueueIds.includes(id) && !actorHasQueueViewAll
  );

  if (invisibleChannels.length > 0 || invisibleQueues.length > 0) {
    throw new HttpError(403, 'forbidden', 'Não é possível adicionar membros a grupo que resultaria em recursos invisíveis');
  }
}
