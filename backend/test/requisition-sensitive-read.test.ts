import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Writable } from 'node:stream';
import type pg from 'pg';
import { buildApp } from '../src/app.ts';
import type { AppConfig } from '../src/config.ts';

const ORIGIN = 'http://127.0.0.1:18080';
const ORG_ID = '11111111-1111-4111-8111-111111111111';
const USER_ID = '22222222-2222-4222-8222-222222222222';
const SESSION_ID = '33333333-3333-4333-8333-333333333333';
const CONVERSATION_ID = '55555555-5555-4555-8555-555555555555';
const TOKEN = 'synthetic-requisition-session-token';
const CFG: AppConfig = {
  env: 'development', port: 3000, publicOrigin: ORIGIN, cookieSecure: false,
  sessionTtlHours: 8, simulatedChannel: false,
  db: { host: 'db', port: 5432, database: 'doctorsale', user: 'doctorsale_app', password: 'unused' },
};

function capture() {
  const chunks: string[] = [];
  const stream = new Writable({ write(chunk, _enc, cb) { chunks.push(chunk.toString()); cb(); } });
  return { stream, text: () => chunks.join('') };
}

function fakePool(permissions: string[]) {
  const calls: Array<{ sql: string; values: unknown[] }> = [];
  const client = {
    async query(sql: string, values: unknown[] = []) {
      calls.push({ sql, values });
      if (sql.includes('session_resolve')) return { rows: [{ session_id: SESSION_ID, org_id: ORG_ID, user_id: USER_ID }], rowCount: 1 };
      if (sql.includes('FROM public.users u JOIN public.access_profiles p')) return { rows: [{
        id: USER_ID, full_name: 'Usuário Sintético', status: 'ativo', profile_id: '44444444-4444-4444-8444-444444444444',
        profile_name: 'Perfil QA', is_master: false, profile_active: true, conversation_view: 'all', contact_view: 'all',
      }], rowCount: 1 };
      if (sql.includes('access_profile_permissions')) return { rows: permissions.map((permission) => ({ permission })), rowCount: permissions.length };
      if (sql.includes('FROM public.organizations')) return { rows: [{ name: 'Organização Sintética', slug: 'qa-sintetica', org_type: 'saude' }], rowCount: 1 };
      if (sql.startsWith('SELECT 1 FROM public.conversations c')) return { rows: [{ '?column?': 1 }], rowCount: 1 };
      if (sql.includes('FROM public.requisitions WHERE conversation_id')) return { rows: [{
        id: '66666666-6666-4666-8666-666666666666', version: 1, convenio: 'Convênio Sintético', plano: 'Plano Sintético',
        updated_at: new Date('2026-12-01T00:00:00.000Z'),
      }], rowCount: 1 };
      if (sql.includes('FROM public.requisition_items')) return { rows: [{
        position: 1, description: 'Procedimento sintético', tuss_text: 'TUSS-SINTETICO', quantity: 1, validation_status: 'manual',
      }], rowCount: 1 };
      return { rows: [], rowCount: 0 };
    },
    release() {},
  };
  const pool = {
    connect: async () => client,
    query: client.query.bind(client),
    on() { return this; },
  } as unknown as pg.Pool;
  return { pool, calls };
}

async function request(permissions: string[]) {
  const { pool, calls } = fakePool(permissions);
  const app = buildApp(CFG, pool, 'x', 'unused-hash', capture().stream);
  try {
    const response = await app.inject({
      method: 'GET', url: `/api/conversations/${CONVERSATION_ID}/requisition`,
      headers: { origin: ORIGIN, cookie: `ds_session=${TOKEN}` },
    });
    return { response, calls };
  } finally {
    await app.close();
  }
}

test('requisição sem contact.sensitive.read não seleciona campos nem itens de saúde', async () => {
  const { response, calls } = await request(['requisition.read', 'channels.view_all', 'queues.view_all']);
  assert.equal(response.statusCode, 200, response.body);
  assert.deepEqual(response.json(), {
    exists: true, version: 1, sensitiveHidden: true, convenio: null, plano: null,
    updatedAt: '2026-12-01T00:00:00.000Z', items: [],
  });
  const requisition = calls.find((call) => call.sql.includes('FROM public.requisitions WHERE conversation_id'));
  assert.ok(requisition);
  assert.match(requisition.sql, /NULL::text AS convenio, NULL::text AS plano/);
  assert.doesNotMatch(requisition.sql, /SELECT id, version, convenio, plano/);
  assert.equal(calls.some((call) => call.sql.includes('FROM public.requisition_items')), false);
});

test('requisição com contact.sensitive.read seleciona e devolve campos autorizados', async () => {
  const { response, calls } = await request(['requisition.read', 'contact.sensitive.read', 'channels.view_all', 'queues.view_all']);
  assert.equal(response.statusCode, 200, response.body);
  assert.equal(response.json().convenio, 'Convênio Sintético');
  assert.equal(response.json().plano, 'Plano Sintético');
  assert.equal(response.json().items[0].tussText, 'TUSS-SINTETICO');
  const requisition = calls.find((call) => call.sql.includes('FROM public.requisitions WHERE conversation_id'));
  assert.ok(requisition);
  assert.match(requisition.sql, /SELECT id, version, convenio, plano/);
  assert.equal(calls.some((call) => call.sql.includes('FROM public.requisition_items')), true);
});
