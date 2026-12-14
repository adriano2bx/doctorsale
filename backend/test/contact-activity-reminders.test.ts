import { test } from 'node:test';
import assert from 'node:assert/strict';
import type pg from 'pg';
import { createActivityReminderScheduler } from '../src/contact-activity-reminders.js';

const ORG_ID = '11111111-1111-4111-8111-111111111111';

function recordingPool(): { pool: pg.Pool; sql: string[] } {
  const sql: string[] = [];
  const client = {
    async query(statement: string) {
      sql.push(statement);
      return { rows: [], rowCount: 1 };
    },
    release() {},
  };
  const pool = {
    async connect() { return client; },
    async query() { return { rows: [], rowCount: 0 }; },
    on() { return this; },
  } as unknown as pg.Pool;
  return { pool, sql };
}

test('notifications inbox waits for the active reminder sweep lock before reading', async () => {
  const { pool, sql } = recordingPool();
  const scheduler = createActivityReminderScheduler(pool);
  try {
    assert.equal(await scheduler.runNow(ORG_ID), 0);
    assert.ok(sql.some(q => q.includes('pg_advisory_xact_lock(')), 'inbox sweep must wait for a concurrent scheduler transaction');
    assert.ok(!sql.some(q => q.includes('pg_try_advisory_xact_lock(')), 'inbox sweep must not return early when another worker holds the lock');
  } finally {
    scheduler.close();
  }
});
