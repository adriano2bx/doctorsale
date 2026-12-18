import { test } from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import type pg from 'pg';
import { createActivityReminderScheduler, registerActivityReminderRoutes } from '../src/contact-activity-reminders.js';
import type { Principal } from '../src/app.js';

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

test('notifications inbox uses grants reloaded after the reminder scheduler runs', async () => {
  const app = Fastify();
  const sql: string[] = [];
  let currentPermissions = ['contact.read', 'contact.sensitive.read'];
  const pool = {
    async connect() {
      return {
        async query(statement: string) {
          sql.push(statement);
          if (statement.includes('SELECT u.id, u.full_name')) {
            return { rows: [{
              id: '22222222-2222-4222-8222-222222222222', full_name: 'Conta de QA', status: 'ativo',
              profile_id: '33333333-3333-4333-8333-333333333333', profile_name: 'Agente',
              is_master: false, profile_active: true, conversation_view: 'none', contact_view: 'all',
            }], rowCount: 1 };
          }
          if (statement.includes('FROM public.access_profile_permissions')) {
            return { rows: currentPermissions.map((permission) => ({ permission })), rowCount: currentPermissions.length };
          }
          return { rows: [], rowCount: 1 };
        },
        release() {},
      };
    },
  } as unknown as pg.Pool;
  const principal = {
    sessionId: 'session-qa', orgId: ORG_ID, orgName: 'Organização de QA', orgSlug: 'org-qa', orgType: 'saude',
    userId: '22222222-2222-4222-8222-222222222222', userName: 'Conta de QA',
    profile: { id: '33333333-3333-4333-8333-333333333333', name: 'Agente', isMaster: false },
    conversationView: 'none', contactView: 'all', permissions: new Set(['contact.read', 'contact.sensitive.read']),
    channelIds: [], queueIds: [], scope: { channels: [], queues: [] },
  } as unknown as Principal;

  registerActivityReminderRoutes(app, {
    pool,
    requireAuth: async () => principal,
    need: (_p, permission) => assert.ok(principal.permissions.has(permission)),
    scheduler: {
      async ensureOrganization() {},
      async runNow() {
        // Model a grant revocation after requireAuth captured its session principal.
        currentPermissions = ['contact.read'];
        return 0;
      },
      close() {},
    },
  });

  try {
    const response = await app.inject({ method: 'GET', url: '/api/notifications' });
    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.json(), { unreadCount: 0, items: [] });
    const lockIndex = sql.findIndex((statement) => statement.includes('pg_advisory_xact_lock_shared'));
    const accessIndex = sql.findIndex((statement) => statement.includes('SELECT u.id, u.full_name'));
    assert.ok(lockIndex >= 0 && accessIndex > lockIndex, 'current grants must be reloaded after taking the shared access lock');
    assert.ok(!sql.some((statement) => statement.includes('FROM public.contact_activity_notifications')),
      'notification rows must not be queried after sensitive access was revoked');
  } finally {
    await app.close();
  }
});
