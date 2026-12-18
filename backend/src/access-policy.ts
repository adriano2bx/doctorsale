/**
 * Access control policy validation for PRM-R6 and scope restrictions.
 * Shared module for both app and tests to ensure consistency.
 */

import { PERMISSION_CATALOG, type ContactView, type Permission, type ConversationView } from './permissions.js';
import { HttpError } from './db.js';

export const CONVERSATION_VIEW_ORDER: Record<ConversationView, number> = {
  none: 0,
  mine: 1,
  group: 2,
  scope: 3,
  all: 4,
};

const CONTACT_VIEW_ORDER: Record<ContactView, number> = { none: 0, mine: 1, group: 2, all: 3 };

/** PRM-R6: actor não concede visão de Contatos superior à sua própria. */
export function validateContactViewGrant(grantedView: ContactView, actorIsMaster: boolean, actorView: ContactView): void {
  if (!actorIsMaster && CONTACT_VIEW_ORDER[grantedView] > CONTACT_VIEW_ORDER[actorView]) {
    throw new HttpError(403, 'forbidden', 'Não é possível conceder nível de visão de contatos superior ao seu próprio');
  }
}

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

/** A permission without an implemented action remains visible for traceability but cannot be newly granted. */
export function validateGrantablePermissions(requested: readonly Permission[], existing: readonly Permission[]): void {
  const current = new Set(existing);
  for (const permission of requested) {
    if (PERMISSION_CATALOG[permission].grantable === false && !current.has(permission)) {
      throw new HttpError(400, 'permission_unavailable', PERMISSION_CATALOG[permission].availabilityNote ?? 'Permissão indisponível');
    }
  }
}

/** Runtime gate: an old grant never activates a permission still marked as a proposal. */
export function assertPermissionAvailable(permission: Permission, actorIsMaster = false): void {
  if (PERMISSION_CATALOG[permission].grantable === false) {
    throw new HttpError(403, 'permission_unavailable', PERMISSION_CATALOG[permission].availabilityNote ?? 'Permissão indisponível');
  }
  if (PERMISSION_CATALOG[permission].masterOnly && !actorIsMaster) {
    throw new HttpError(403, 'permission_master_only', PERMISSION_CATALOG[permission].availabilityNote ?? 'Permissão restrita ao perfil Master');
  }
}

/** Não permite colocar direitos Master-only em perfis comuns; mantém grants legados sem efetivá-los. */
export function validateMasterOnlyPermissionGrants(requested: readonly Permission[], existing: readonly Permission[]): void {
  const current = new Set(existing);
  for (const permission of requested) {
    if (PERMISSION_CATALOG[permission].masterOnly && !current.has(permission)) {
      throw new HttpError(400, 'permission_master_only', PERMISSION_CATALOG[permission].availabilityNote ?? 'Permissão restrita ao perfil Master');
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
