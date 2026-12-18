import { test } from 'node:test';
import assert from 'node:assert/strict';
import type pg from 'pg';
import { lockUserAccessForWrite } from '../src/access-scope.js';

test('protected writes take the shared access-configuration transaction lock', async () => {
  const queries: Array<{ sql: string; values: unknown[] }> = [];
  const client = {
    async query(sql: string, values: unknown[] = []) {
      queries.push({ sql, values });
      return { rows: [], rowCount: 0 };
    },
  } as unknown as pg.PoolClient;

  await lockUserAccessForWrite(client, 'org-synthetic');
  assert.equal(queries.length, 1);
  assert.match(queries[0].sql, /pg_advisory_xact_lock_shared/);
  assert.match(queries[0].sql, /doctorsale:access-users:/);
  assert.deepEqual(queries[0].values, ['org-synthetic']);
});
