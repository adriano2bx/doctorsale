import { test } from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { type FastifyInstance } from 'fastify';
import type pg from 'pg';
import { HttpError } from '../src/db.ts';
import { registerContactCompanyRoutes } from '../src/contact-companies.ts';
import type { Permission } from '../src/permissions.ts';
import type { Principal } from '../src/app.ts';

// Dados totalmente sintéticos: nenhum banco, rede, fixture persistida ou dado real.
const ORG_ID = '11111111-1111-4111-8111-111111111111';
const USER_ID = '33333333-3333-4333-8333-333333333333';
const COMPANY_ID = '22222222-2222-4222-8222-222222222222';
const CURSOR = Buffer.from(COMPANY_ID, 'utf8').toString('base64url'); // 48 caracteres, formato canônico

function principal(permissions: Permission[]): Principal {
  return {
    sessionId: 'sessao-sintetica',
    orgId: ORG_ID,
    orgName: 'Organização sintética',
    orgSlug: 'organizacao-sintetica',
    orgType: 'negocios',
    userId: USER_ID,
    userName: 'Usuário sintético',
    profile: { id: 'perfil-sintetico', name: 'Perfil sintético', isMaster: false },
    conversationView: 'none',
    contactView: 'all',
    permissions: new Set(permissions),
    channelIds: [],
    queueIds: [],
    scope: { channels: [], queues: [] },
  } as unknown as Principal;
}

// Mesmo contrato de app.ts: falta de permissão lança HttpError 403.
function need(p: Principal, perm: Permission): void {
  if (!p.permissions.has(perm)) throw new HttpError(403, 'forbidden', 'Permissão insuficiente');
}

// Pool falso: qualquer tentativa de leitura (connect ou query) é registrada e falha.
function guardedPool() {
  const reached: string[] = [];
  const refuse = (op: string) => async () => {
    reached.push(op);
    throw new Error('consulta alcançada');
  };
  const pool = { connect: refuse('connect'), query: refuse('query') } as unknown as pg.Pool;
  return { pool, reached };
}

async function buildApp(p: Principal, pool: pg.Pool): Promise<FastifyInstance> {
  const app = Fastify({ logger: false });
  // Mesmo mapeamento de HttpError usado em app.ts (status + código), sem detalhes internos.
  app.setErrorHandler((err, _req, reply) => {
    if (err instanceof HttpError) {
      return reply.code(err.status).send({ error: { code: err.code, message: err.message } });
    }
    return reply.code(500).send({ error: { code: 'internal_error', message: 'Erro interno' } });
  });
  registerContactCompanyRoutes(app, { pool, requireAuth: async () => p, need });
  await app.ready();
  return app;
}

test('GET /api/companies/:id nega com 403 sem contact.read antes de qualquer leitura', async () => {
  const { pool, reached } = guardedPool();
  const app = await buildApp(principal(['access.view']), pool);
  try {
    const res = await app.inject({ method: 'GET', url: `/api/companies/${COMPANY_ID}` });
    assert.equal(res.statusCode, 403);
    assert.equal(res.json().error.code, 'forbidden');
    assert.deepEqual(reached, [], 'nenhuma consulta pode ser alcançada sem permissão');
  } finally {
    await app.close();
  }
});

test('GET /api/companies/:id/contacts nega com 403 sem contact.read, mesmo com cursor válido', async () => {
  const { pool, reached } = guardedPool();
  const app = await buildApp(principal([]), pool);
  try {
    // Cursor válido: um 400 indicaria que o cursor foi decodificado antes da autorização.
    const res = await app.inject({ method: 'GET', url: `/api/companies/${COMPANY_ID}/contacts?cursor=${CURSOR}` });
    assert.equal(res.statusCode, 403);
    assert.equal(res.json().error.code, 'forbidden');
    assert.deepEqual(reached, [], 'nenhuma consulta pode ser alcançada sem permissão');
  } finally {
    await app.close();
  }
});

test('card da empresa mascara telefone dos contatos vinculados', async () => {
  const fullPhone = '11987654321';
  const client = {
    query: async (sql: string) => {
      if (sql.includes('FROM public.users u JOIN public.access_profiles p')) return { rows: [{ id: USER_ID, full_name: 'Usuário sintético', status: 'ativo', profile_id: 'perfil-sintetico', profile_name: 'Perfil sintético', is_master: false, profile_active: true, conversation_view: 'none', contact_view: 'all' }], rowCount: 1 };
      if (sql.includes('FROM public.access_profile_permissions')) return { rows: [{ permission: 'contact.read' }], rowCount: 1 };
      if (sql.startsWith('SELECT co.*,u.full_name AS manager_name')) return { rows: [{
        id: COMPANY_ID, name: 'Empresa sintética', legal_name: 'Empresa sintética LTDA', cnpj_digits: '87654321000195',
        state_registration: null, municipal_registration: null, company_size: null, phone_digits: null,
        email_norm: null, email_type: 'Individual', address: null, website: null, linkedin: null,
        instagram: null, facebook: null, status: 'Ativa', relationship: 'Cliente', account_manager_id: null,
        manager_name: null, created_at: new Date('2026-01-01T00:00:00Z'), updated_at: new Date('2026-01-01T00:00:00Z'),
      }], rowCount: 1 };
      if (sql.startsWith('SELECT ct.id,ct.full_name,cp.job_title,ct.phone_digits,ct.status')) return { rows: [{
        id: '44444444-4444-4444-8444-444444444444', full_name: 'Contato sintético', job_title: null,
        phone_digits: fullPhone, status: 'Ativo',
      }], rowCount: 1 };
      return { rows: [], rowCount: 1 };
    },
    release: () => undefined,
  };
  const pool = { connect: async () => client } as unknown as pg.Pool;
  const app = await buildApp(principal(['contact.read']), pool);
  try {
    const res = await app.inject({ method: 'GET', url: `/api/companies/${COMPANY_ID}` });
    assert.equal(res.statusCode, 200, res.body);
    const body = res.json();
    assert.equal(body.contacts[0].phoneMasked, '*********21');
    assert.equal(Object.hasOwn(body.contacts[0], 'phone'), false);
    assert.equal(res.body.includes(fullPhone), false);
  } finally {
    await app.close();
  }
});

test('controle: com contact.read a rota alcança o pool, provando que a sonda funciona', async () => {
  const { pool, reached } = guardedPool();
  const app = await buildApp(principal(['contact.read']), pool);
  try {
    const res = await app.inject({ method: 'GET', url: `/api/companies/${COMPANY_ID}/contacts?cursor=${CURSOR}` });
    assert.equal(res.statusCode, 500);
    assert.deepEqual(reached, ['connect'], 'com permissão, a leitura deve ser tentada e bloqueada pela sonda');
  } finally {
    await app.close();
  }
});

test('GET /api/account-manager-options exige contact.manager.edit antes de consultar usuários', async () => {
  const { pool, reached } = guardedPool();
  const app = await buildApp(principal(['contact.read']), pool);
  try {
    const res = await app.inject({ method: 'GET', url: '/api/account-manager-options' });
    assert.equal(res.statusCode, 403);
    assert.deepEqual(reached, []);
  } finally { await app.close(); }
});

test('GET /api/contact-assignment-options preserva o contrato para responsáveis com contact.read', async () => {
  const { pool, reached } = guardedPool();
  const app = await buildApp(principal(['contact.read']), pool);
  try {
    const res = await app.inject({ method: 'GET', url: '/api/contact-assignment-options' });
    assert.equal(res.statusCode, 500, 'a permissão existente deve alcançar a leitura');
    assert.deepEqual(reached, ['connect']);
  } finally { await app.close(); }
});

test('PATCH /api/companies/:id/account-manager exige contact.manager.edit antes de consultar a empresa', async () => {
  const { pool, reached } = guardedPool();
  const app = await buildApp(principal(['contact.read']), pool);
  try {
    const res = await app.inject({ method: 'PATCH', url: `/api/companies/${COMPANY_ID}/account-manager`, payload: { accountManagerId: null } });
    assert.equal(res.statusCode, 403);
    assert.deepEqual(reached, []);
  } finally { await app.close(); }
});

test('contact.manager.edit altera gerente de empresa sem contact.write', async () => {
  const statements: string[] = [];
  const client = {
    query: async (sql: string) => {
      statements.push(sql);
      if (sql.startsWith('SELECT 1 FROM public.users u')) return { rows: [{ '?column?': 1 }], rowCount: 1 };
      if (sql.startsWith('UPDATE public.companies')) return { rows: [{ id: COMPANY_ID }], rowCount: 1 };
      return { rows: [], rowCount: 1 };
    },
    release: () => undefined,
  };
  const pool = { connect: async () => client } as unknown as pg.Pool;
  const app = await buildApp(principal(['contact.manager.edit']), pool);
  try {
    const res = await app.inject({ method: 'PATCH', url: `/api/companies/${COMPANY_ID}/account-manager`, payload: { accountManagerId: USER_ID } });
    assert.equal(res.statusCode, 200, res.body);
    assert.deepEqual(res.json(), { id: COMPANY_ID, accountManagerId: USER_ID });
    assert.ok(statements.some(sql => sql.startsWith('UPDATE public.companies')));
    assert.ok(statements.some(sql => sql.includes('audit_events')));
  } finally { await app.close(); }
});
