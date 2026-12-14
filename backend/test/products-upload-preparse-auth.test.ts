import { test } from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import { registerProductRoutes } from '../src/products.js';
import { HttpError } from '../src/db.js';
import type { Principal } from '../src/app.js';

const orgId = '00000000-0000-4000-8000-000000000001';
const userId = '00000000-0000-4000-8000-000000000002';
const productId = '00000000-0000-4000-8000-000000000003';
const principal = { orgId, userId, permissions: new Set(['products.files.manage']) } as unknown as Principal;
const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0]);

function harness(options: { authenticated?: boolean; permitted?: boolean; productExists?: boolean; disappearsAfterPreparse?: boolean } = {}) {
  let bodyParses = 0;
  let scannerCalls = 0;
  let storageCalls = 0;
  let productChecks = 0;
  const db = {
    async connect() {
      return {
        async query(sql: string) {
          if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK' || sql.startsWith('SELECT set_config')) return { rows: [], rowCount: 0 };
          if (sql.startsWith('SELECT 1 FROM public.products')) {
            productChecks++;
            const missing = options.productExists === false || (options.disappearsAfterPreparse === true && productChecks > 1);
            return missing ? { rows: [], rowCount: 0 } : { rows: [{}], rowCount: 1 };
          }
          return { rows: [], rowCount: 0 };
        },
        release() {},
      };
    },
  } as any;
  const app = Fastify();
  app.addContentTypeParser('application/octet-stream', { parseAs: 'buffer' }, (_req, body, done) => { bodyParses++; done(null, body); });
  app.setErrorHandler((error, _req, reply) => reply.code(error instanceof HttpError ? error.status : 500).send({ code: error instanceof HttpError ? error.code : 'unexpected' }));
  registerProductRoutes(app, {
    pool: db,
    requireAuth: async () => {
      if (options.authenticated === false) throw new HttpError(401, 'unauthorized', 'Não autenticado');
      return principal;
    },
    need: () => { if (options.permitted === false) throw new HttpError(403, 'forbidden', 'Sem permissão'); },
    storageDir: '/tmp/unused-doctorsale-product-storage',
    objectStore: { async put() { storageCalls++; }, async get() { return Buffer.alloc(0); }, async delete() {} },
    malwareScanner: { async scan() { scannerCalls++; } },
    allowLocalStorage: false,
  });
  return { app, get bodyParses() { return bodyParses; }, get scannerCalls() { return scannerCalls; }, get storageCalls() { return storageCalls; } };
}

async function upload(app: Fastify.FastifyInstance, id = productId) {
  return app.inject({
    method: 'POST', url: `/api/products/${id}/files`,
    headers: { 'x-file-name': 'synthetic.png', 'content-type': 'application/octet-stream' }, payload: png,
  });
}

for (const scenario of [
  { name: 'sem sessão', options: { authenticated: false }, status: 401 },
  { name: 'sem grant', options: { permitted: false }, status: 403 },
  { name: 'produto ausente ou de outro tenant', options: { productExists: false }, status: 404 },
] as const) {
  test(`PRD-05 upload: ${scenario.name} é bloqueado antes de parse, scanner e storage`, async () => {
    const h = harness(scenario.options);
    try {
      const response = await upload(h.app);
      assert.equal(response.statusCode, scenario.status, response.body);
      assert.equal(h.bodyParses, 0);
      assert.equal(h.scannerCalls, 0);
      assert.equal(h.storageCalls, 0);
    } finally { await h.app.close(); }
  });
}

test('PRD-05 upload: alvo removido após parse não consome scanner nem storage', async () => {
  const h = harness({ disappearsAfterPreparse: true });
  try {
    const response = await upload(h.app);
    assert.equal(response.statusCode, 404, response.body);
    assert.equal(h.bodyParses, 1);
    assert.equal(h.scannerCalls, 0);
    assert.equal(h.storageCalls, 0);
  } finally { await h.app.close(); }
});
