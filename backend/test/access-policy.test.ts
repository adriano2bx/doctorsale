/**
 * Access Policy Validation Tests
 * Tests the shared access-policy module for PRM-R6 and scope restrictions.
 * Uses synthetic data - no database required.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HttpError } from '../src/db.js';
import type { Permission, ConversationView } from '../src/permissions.js';
import { contactVisibilitySql } from '../src/access-scope.js';
import {
  CONVERSATION_VIEW_ORDER,
  viewLevelAllowed,
  validatePermissionGrant,
  validateGrantablePermissions,
  validateMasterOnlyPermissionGrants,
  assertPermissionAvailable,
  validateViewGrant,
  validateContactViewGrant,
  validateScopeAssignment,
  validateNoInvisibleMembersExpansion,
} from '../src/access-policy.js';

function codeOf(fn: () => unknown): string {
  try {
    fn();
  } catch (err) {
    if (err instanceof HttpError) return `${err.status}:${err.code}`;
    throw err;
  }
  return 'ok';
}

test('Conversation view hierarchy: none < mine < group < scope < all', () => {
  assert.strictEqual(CONVERSATION_VIEW_ORDER['none'], 0);
  assert.strictEqual(CONVERSATION_VIEW_ORDER['mine'], 1);
  assert.strictEqual(CONVERSATION_VIEW_ORDER['group'], 2);
  assert.strictEqual(CONVERSATION_VIEW_ORDER['scope'], 3);
  assert.strictEqual(CONVERSATION_VIEW_ORDER['all'], 4);
});

test('viewLevelAllowed: granted <= actor view', () => {
  assert.ok(viewLevelAllowed('none', 'all'));
  assert.ok(viewLevelAllowed('mine', 'scope'));
  assert.ok(viewLevelAllowed('scope', 'scope'));
  assert.ok(!viewLevelAllowed('all', 'scope'));
  assert.ok(!viewLevelAllowed('scope', 'mine'));
});

test('contact view grants cannot exceed the actor view', () => {
  assert.equal(codeOf(() => validateContactViewGrant('all', true, 'none')), 'ok');
  assert.equal(codeOf(() => validateContactViewGrant('group', false, 'mine')), '403:forbidden');
  assert.equal(codeOf(() => validateContactViewGrant('mine', false, 'group')), 'ok');
});

test('contact visibility SQL is tenant scoped and encodes mine/group/all/none', () => {
  const all=contactVisibilitySql('ct','all',1,2);
  const mine=contactVisibilitySql('ct','mine',1,2);
  const group=contactVisibilitySql('ct','group',1,2);
  assert.match(all,/ct\.organization_id = \$1::uuid/);
  assert.match(mine,/ct\.account_manager_id = \$2::uuid/);
  assert.match(group,/g\.active AND g\.is_equipe/);
  assert.match(contactVisibilitySql('ct','all',1,2),/\$2::uuid IS NOT NULL/);
  assert.match(contactVisibilitySql('ct','none',1,2),/\$2::uuid IS NOT NULL AND FALSE/);
  assert.throws(()=>contactVisibilitySql('ct; DROP TABLE contacts','all',1,2),/Parâmetros inválidos/);
});

test('validatePermissionGrant: Master can grant any permission', () => {
  const perms = new Set<Permission>(['access.manage']);
  assert.equal(codeOf(() => validatePermissionGrant(['org.manage', 'products.export'], true, perms)), 'ok');
});

test('validatePermissionGrant: non-Master cannot grant permission they lack', () => {
  const perms = new Set<Permission>(['access.manage', 'contact.read']);
  assert.equal(codeOf(() => validatePermissionGrant(['org.manage'], false, perms)), '403:forbidden');
});

test('validatePermissionGrant: non-Master can grant subset of permissions', () => {
  const perms = new Set<Permission>(['access.manage', 'contact.read', 'contact.write']);
  assert.equal(codeOf(() => validatePermissionGrant(['contact.read'], false, perms)), 'ok');
});

test('validateGrantablePermissions: blocks a proposal without an implemented action', () => {
  assert.equal(codeOf(() => validateGrantablePermissions(['dsp.approve_volume'], [])), '400:permission_unavailable');
  assert.equal(codeOf(() => validateGrantablePermissions(['conv.chat'], [])), '400:permission_unavailable');
  assert.equal(codeOf(() => validateGrantablePermissions(['lst.edit'], [])), '400:permission_unavailable');
  assert.equal(codeOf(() => validateGrantablePermissions(['products.discount.approve'], [])), '400:permission_unavailable');
  assert.equal(codeOf(() => validateGrantablePermissions([
    'dsp.pause', 'dsp.end', 'dsp.report', 'dsp.recipients.view',
    'flow.view_global', 'flow.edit', 'flow.assign', 'flow.move', 'flow.close', 'flow.task.assign', 'flow.value.view',
  ], [])), '400:permission_unavailable');
  assert.equal(codeOf(() => validateGrantablePermissions(['products.export'], [])), 'ok');
  assert.equal(codeOf(() => validateGrantablePermissions(['products.import'], [])), 'ok');
  assert.equal(codeOf(() => validateGrantablePermissions(['products.cost.view'], [])), 'ok');
});

test('assertPermissionAvailable: legacy grants cannot activate suggested actions', () => {
  for (const permission of [
    'conv.chat', 'lst.edit', 'dsp.pause', 'dsp.end', 'dsp.report', 'dsp.recipients.view',
    'flow.view_global', 'flow.edit', 'flow.assign', 'flow.move', 'flow.close', 'flow.task.assign', 'flow.value.view',
    'products.discount.approve',
  ] as const) {
    assert.equal(codeOf(() => assertPermissionAvailable(permission)), '403:permission_unavailable', permission);
  }
  assert.equal(codeOf(() => assertPermissionAvailable('lst.manage')), 'ok');
  assert.equal(codeOf(() => assertPermissionAvailable('products.discount.manage')), 'ok');
});

test('products.delete: somente Master executa e nenhuma permissão nova é delegável', () => {
  assert.equal(codeOf(() => assertPermissionAvailable('products.delete', false)), '403:permission_master_only');
  assert.equal(codeOf(() => assertPermissionAvailable('products.delete', true)), 'ok');
  assert.equal(codeOf(() => validateMasterOnlyPermissionGrants(['products.delete'], [])), '400:permission_master_only');
  assert.equal(codeOf(() => validateMasterOnlyPermissionGrants(['products.delete'], ['products.delete'])), 'ok');
});

test('validateGrantablePermissions: preserves an existing unavailable grant but does not allow new assignment', () => {
  assert.equal(codeOf(() => validateGrantablePermissions(['dsp.approve_volume'], ['dsp.approve_volume'])), 'ok');
  assert.equal(codeOf(() => validateGrantablePermissions(['dsp.approve_volume'], [])), '400:permission_unavailable');
  assert.equal(codeOf(() => validateGrantablePermissions(['products.export'], [])), 'ok');
});

test('validateViewGrant: Master can grant any view level', () => {
  assert.equal(codeOf(() => validateViewGrant('all', true, 'mine')), 'ok');
});

test('validateViewGrant: non-Master cannot grant higher view', () => {
  assert.equal(codeOf(() => validateViewGrant('all', false, 'scope')), '403:forbidden');
});

test('validateViewGrant: non-Master can grant equal or lower view', () => {
  assert.equal(codeOf(() => validateViewGrant('scope', false, 'scope')), 'ok');
  assert.equal(codeOf(() => validateViewGrant('mine', false, 'scope')), 'ok');
});

test('validateScopeAssignment: actor has view_all gets full access', () => {
  assert.equal(codeOf(() => validateScopeAssignment(['new-id'], [], ['existing-id'], true, 'canais')), 'ok');
});

test('validateScopeAssignment: new assignments must be in actor scope or already assigned', () => {
  const actorIds = ['ch-1', 'ch-2'];
  assert.equal(codeOf(() => validateScopeAssignment(['ch-1', 'ch-2'], [], actorIds, false, 'canais')), 'ok');
  assert.equal(codeOf(() => validateScopeAssignment(['ch-3'], [], actorIds, false, 'canais')), '403:forbidden');
});

test('validateScopeAssignment: retains invisible links (not in actor scope but already assigned)', () => {
  const currentIds = ['invisible-id'];
  const actorIds = ['visible-id'];
  assert.equal(codeOf(() => validateScopeAssignment(['visible-id', 'invisible-id'], currentIds, actorIds, false, 'canais')), 'ok');
});

test('validateNoInvisibleMembersExpansion: no new members allowed', () => {
  // No error when not adding new members
  assert.equal(
    codeOf(() => validateNoInvisibleMembersExpansion(['m1'], ['m1', 'm2'], ['ch1'], [], ['ch1'], [], false, false)),
    'ok'
  );
});

test('validateNoInvisibleMembersExpansion: allows new members when resulting resources are visible', () => {
  const result = codeOf(() => validateNoInvisibleMembersExpansion(
    ['m1', 'm2', 'm3'], // requested members: m1, m2 (new)
    ['m1'],            // current: m1
    ['ch1'],           // channels after update (all visible)
    ['q1'],            // queues after update (all visible)
    ['ch1'],           // actor channels
    ['q1'],            // actor queues
    false,
    false
  ));
  // Should be ok because resources are visible
  assert.equal(result, 'ok');
});

test('validateNoInvisibleMembersExpansion: blocks new members if result includes invisible channels', () => {
  assert.equal(
    codeOf(() => validateNoInvisibleMembersExpansion(
      ['m1', 'm2'],     // m2 is new
      ['m1'],           // current
      ['ch-visible', 'ch-invisible'], // ch-invisible outside actor scope
      [],
      ['ch-visible'],   // actor channels
      [],
      false,
      false
    )),
    '403:forbidden'
  );
});

test('validateNoInvisibleMembersExpansion: allows maintaining current members when removing invisible resources', () => {
  // Current state: has invisible-ch. After update: removes it, keeps only visible-ch
  // Result has no invisible channels, so adding members is OK
  assert.equal(
    codeOf(() => validateNoInvisibleMembersExpansion(
      ['m1', 'm2'],     // m2 is new (but allowed because result is clean)
      ['m1'],           // current
      ['ch-visible'],   // result: only visible channels
      [],
      ['ch-visible'],
      [],
      false,
      false
    )),
    'ok'
  );
});
