import { test } from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import { registerContactPhotoRoutes } from '../src/contact-photos.js';
import { HttpError } from '../src/db.js';
import type { Principal } from '../src/app.js';

const orgId = '00000000-0000-4000-8000-000000000001';
const userId = '00000000-0000-4000-8000-000000000002';
const contactId = '00000000-0000-4000-8000-000000000003';
const principal = { orgId, userId, contactView: 'all' } as unknown as Principal;
const png = Buffer.alloc(33);
Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).copy(png, 0);
png.writeUInt32BE(13, 8); png.write('IHDR', 12, 'ascii'); png.writeUInt32BE(1, 16); png.writeUInt32BE(1, 20);

function harness(options: { authenticated?: boolean; permitted?: boolean; visible?: boolean; disappearsAfterPreparse?: boolean } = {}) {
  let bodyParses = 0; let contactChecks = 0; let scannerCalls = 0; let storageCalls = 0;
  const db = {
    async connect() {
      return {
        async query(sql: string) {
          if (sql.includes('FROM public.users u JOIN public.access_profiles p')) return { rows: [{ id: userId, full_name: 'Synthetic user', status: 'ativo', profile_id: 'synthetic-profile', profile_name: 'Synthetic', is_master: false, profile_active: true, conversation_view: 'all', contact_view: 'all' }], rowCount: 1 };
          if (sql.includes('FROM public.access_profile_permissions')) return { rows: [{ permission: 'contact.write' }], rowCount: 1 };
          if (sql.startsWith('SELECT id FROM public.contacts ct')) {
            contactChecks++;
            const missing = options.visible === false || (options.disappearsAfterPreparse === true && contactChecks > 1);
            return missing ? { rows: [], rowCount: 0 } : { rows: [{ id: contactId }], rowCount: 1 };
          }
          return { rows: [], rowCount: 1 };
        },
        release() {},
      };
    },
  } as any;
  const app = Fastify();
  app.addContentTypeParser('image/png', { parseAs: 'buffer' }, (_req, body, done) => { bodyParses++; done(null, body); });
  app.setErrorHandler((error, _req, reply) => reply.code(error instanceof HttpError ? error.status : 500).send({ code: error instanceof HttpError ? error.code : 'unexpected' }));
  registerContactPhotoRoutes(app, {
    pool: db,
    requireAuth: async () => {
      if (options.authenticated === false) throw new HttpError(401, 'unauthorized', 'Não autenticado');
      return principal;
    },
    need: () => { if (options.permitted === false) throw new HttpError(403, 'forbidden', 'Sem permissão'); },
    storageDir: '/tmp/unused-doctorsale-photo-storage',
    objectStore: { async put() { storageCalls++; }, async get() { return Buffer.alloc(0); }, async delete() {} },
    malwareScanner: { async scan() { scannerCalls++; } },
    allowLocalStorage: false,
  });
  return { app, get bodyParses() { return bodyParses; }, get scannerCalls() { return scannerCalls; }, get storageCalls() { return storageCalls; } };
}

async function upload(app: Fastify.FastifyInstance) {
  return app.inject({ method: 'PUT', url: `/api/contacts/${contactId}/photo`, headers: { 'content-type': 'image/png' }, payload: png });
}

for (const scenario of [
  { name: 'sessão ausente', options: { authenticated: false }, status: 401 },
  { name: 'grant ausente', options: { permitted: false }, status: 403 },
  { name: 'contato invisível ou de outro tenant', options: { visible: false }, status: 404 },
] as const) {
  test(`CTT-13 upload de foto: ${scenario.name} bloqueado antes do parse`, async () => {
    const h = harness(scenario.options);
    try {
      const response = await upload(h.app);
      assert.equal(response.statusCode, scenario.status, response.body);
      assert.equal(h.bodyParses, 0); assert.equal(h.scannerCalls, 0); assert.equal(h.storageCalls, 0);
    } finally { await h.app.close(); }
  });
}

test('CTT-13 upload de foto: contato removido do escopo após parse não chega ao scanner', async () => {
  const h = harness({ disappearsAfterPreparse: true });
  try {
    const response = await upload(h.app);
    assert.equal(response.statusCode, 404, response.body);
    assert.equal(h.bodyParses, 1); assert.equal(h.scannerCalls, 0); assert.equal(h.storageCalls, 0);
  } finally { await h.app.close(); }
});
