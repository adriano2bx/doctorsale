/**
 * Test-only switch for implementation suites that exercise paths currently gated by proposal permissions.
 * Production behavior is covered separately by tests/e2e/proposal-permissions.test.mjs; never import this from src/.
 */
import { PERMISSION_CATALOG, type Permission } from '../src/permissions.js';

export function enableImplementationPermissions(...permissions: Permission[]): () => void {
  const previous = new Map<Permission, boolean | undefined>();
  for (const permission of permissions) {
    previous.set(permission, PERMISSION_CATALOG[permission].grantable);
    PERMISSION_CATALOG[permission].grantable = true;
  }
  return () => {
    for (const [permission, grantable] of previous) {
      if (grantable === undefined) delete PERMISSION_CATALOG[permission].grantable;
      else PERMISSION_CATALOG[permission].grantable = grantable;
    }
  };
}

export function disableImplementationPermissions(...permissions: Permission[]): () => void {
  const previous = new Map<Permission, boolean | undefined>();
  for (const permission of permissions) {
    previous.set(permission, PERMISSION_CATALOG[permission].grantable);
    PERMISSION_CATALOG[permission].grantable = false;
  }
  return () => {
    for (const [permission, grantable] of previous) {
      if (grantable === undefined) delete PERMISSION_CATALOG[permission].grantable;
      else PERMISSION_CATALOG[permission].grantable = grantable;
    }
  };
}
