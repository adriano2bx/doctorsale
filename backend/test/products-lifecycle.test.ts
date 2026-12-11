import { randomBytes } from 'node:crypto';
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { buildApp } from '../src/app.js';
import type { AppConfig } from '../src/config.js';
import { latestMigrationVersion } from '../src/migrations.js';
import { hashPassword } from '../src/security.js';
import type { FastifyInstance } from 'fastify';

// PRD-08 · Descontinuar, reativar e excluir somente item nunca usado.
// Testes com app.inject contra PostgreSQL descartável (DATABASE_URL). Dados sintéticos.
const PASSWORD = `senha-${randomBytes(12).toString('hex')}`;
const stamp = Date.now().toString(36);
const cfg: AppConfig = {
  env: 'development', port: 3000, publicOrigin: 'http://127.0.0.1:18090',
  cookieSecure: false, sessionTtlHours: 8, simulatedChannel: false,
  loginThrottleKey: Buffer.alloc(32, 9),
  db: { host: 'db', port: 5432, database: 'doctorsale', user: 'postgres', password: 'qa-only' },
};

describe('PRD-08 · ciclo de vida de Produtos (descontinuar, reativar, excluir)', () => {
  let app: FastifyInstance;
  let pool: pg.Pool;
  const A = { slug: `prd08-a-${stamp}`, master: `master-a-${stamp}@test.local`, agent: `agente-a-${stamp}@test.local` };
  const B = { slug: `prd08-b-${stamp}`, master: `master-b-${stamp}@test.local` };
  let orgA = '';
  let orgB = '';
  let masterUserA = '';
  let categoryA = '';
  let familyA = '';
  let categoryB = '';
  let familyB = '';
  let tokenMasterA = '';
  let tokenAgentA = '';
  let tokenMasterB = '';

  async function login(slug: string, email: string): Promise<string> {
    const res = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { orgSlug: slug, email, password: PASSWORD } });
    assert.equal(res.statusCode, 200, `login ${email}: ${res.body}`);
    return res.cookies.find((c) => c.name === 'ds_session')?.value ?? '';
  }

  async function createOrgWithMaster(c: pg.PoolClient, slug: string, email: string) {
    await c.query(`INSERT INTO organizations(slug, name, org_type) VALUES($1, $2, 'saude')`, [slug, `Org ${slug}`]);
    const org = (await c.query<{ id: string }>(`SELECT id FROM organizations WHERE slug = $1`, [slug])).rows[0].id;
    await c.query('SELECT public.access_create_default_profiles($1)', [org]);
    const profileId = (await c.query<{ id: string }>(`SELECT id FROM access_profiles WHERE organization_id = $1 AND is_master = true`, [org])).rows[0].id;
    const hash = await hashPassword(PASSWORD);
    const user = (await c.query<{ id: string }>(
      `INSERT INTO users(organization_id, email_norm, full_name, password_hash, role, profile_id) VALUES($1, $2, $3, $4, 'master', $5) RETURNING id`,
      [org, email, 'Usuario Sintetico', hash, profileId])).rows[0].id;
    return { org, user };
  }

  before(async () => {
    pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
    app = await buildApp(cfg, pool, latestMigrationVersion(), await hashPassword('dummy-login-password'));
    const c = await pool.connect();
    try {
      const a = await createOrgWithMaster(c, A.slug, A.master);
      orgA = a.org; masterUserA = a.user;
      const b = await createOrgWithMaster(c, B.slug, B.master);
      orgB = b.org;

      // Perfil sem products.delete: operação de descontinuar/reativar e edição, sem exclusão.
      const agentProfile = (await c.query<{ id: string }>(
        `INSERT INTO access_profiles(organization_id, name, is_master, conversation_view) VALUES($1, 'Produtos sem exclusao', false, 'scope') RETURNING id`,
        [orgA])).rows[0].id;
      for (const perm of ['products.view', 'products.create', 'products.edit', 'products.inactivate', 'products.stock.view', 'products.stock.adjust']) {
        await c.query(`INSERT INTO access_profile_permissions(organization_id, profile_id, permission) VALUES($1, $2, $3)`, [orgA, agentProfile, perm]);
      }
      await c.query(
        `INSERT INTO users(organization_id, email_norm, full_name, password_hash, role, profile_id) VALUES($1, $2, 'Agente Sintetico', $3, 'agente', $4)`,
        [orgA, A.agent, await hashPassword(PASSWORD), agentProfile]);
    } finally {
      c.release();
    }
    tokenMasterA = await login(A.slug, A.master);
    tokenAgentA = await login(A.slug, A.agent);
    tokenMasterB = await login(B.slug, B.master);

    const cat = await app.inject({ method: 'POST', url: '/api/products/categories', cookies: { ds_session: tokenMasterA }, payload: { name: 'Categoria Sintetica' } });
    categoryA = (cat.json() as any).id;
    const fam = await app.inject({ method: 'POST', url: '/api/products/families', cookies: { ds_session: tokenMasterA }, payload: { categoryId: categoryA, name: 'Familia Sintetica' } });
    familyA = (fam.json() as any).id;
    const catB = await app.inject({ method: 'POST', url: '/api/products/categories', cookies: { ds_session: tokenMasterB }, payload: { name: 'Categoria B' } });
    categoryB = (catB.json() as any).id;
    const famB = await app.inject({ method: 'POST', url: '/api/products/families', cookies: { ds_session: tokenMasterB }, payload: { categoryId: categoryB, name: 'Familia B' } });
    familyB = (famB.json() as any).id;
    assert.ok(categoryA && familyA && categoryB && familyB, 'fixture de categoria/família');
  });

  after(async () => {
    await app?.close();
    await pool.end();
  });

  let skuSeq = 0;
  async function createProduct(token: string, cat: string, fam: string, name: string, stockUnits = 0): Promise<string> {
    const sku = `SKU-${stamp.toUpperCase()}-${++skuSeq}`;
    const res = await app.inject({
      method: 'POST', url: '/api/products', cookies: { ds_session: token },
      payload: { type: 'product', categoryId: cat, familyId: fam, name, sku, defaultValueCents: 1000, stockUnits, stockLowThreshold: 0 },
    });
    assert.equal(res.statusCode, 201, res.body);
    return (res.json() as any).id;
  }

  async function listItem(token: string, id: string): Promise<any | undefined> {
    const res = await app.inject({ method: 'GET', url: '/api/products', cookies: { ds_session: token } });
    assert.equal(res.statusCode, 200, res.body);
    return (res.json() as any).items.find((x: any) => x.id === id);
  }

  async function rowExists(id: string): Promise<boolean> {
    return (await pool.query(`SELECT 1 FROM public.products WHERE id = $1`, [id])).rowCount === 1;
  }

  describe('Permissões e isolamento', () => {
    it('sem sessão, DELETE é recusado (401) e nada é apagado', async () => {
      const id = await createProduct(tokenMasterA, categoryA, familyA, 'Item Sem Sessao');
      const res = await app.inject({ method: 'DELETE', url: `/api/products/${id}` });
      assert.equal(res.statusCode, 401);
      assert.ok(await rowExists(id));
    });

    it('perfil sem products.delete recebe 403 e o item permanece', async () => {
      const id = await createProduct(tokenMasterA, categoryA, familyA, 'Item Agente Sem Exclusao');
      const res = await app.inject({ method: 'DELETE', url: `/api/products/${id}`, cookies: { ds_session: tokenAgentA } });
      assert.equal(res.statusCode, 403);
      assert.ok(await rowExists(id));
    });

    it('perfil sem products.delete continua podendo descontinuar e reativar (products.inactivate)', async () => {
      const id = await createProduct(tokenMasterA, categoryA, familyA, 'Item Agente Descontinua');
      const off = await app.inject({ method: 'PATCH', url: `/api/products/${id}/status`, cookies: { ds_session: tokenAgentA }, payload: { active: false } });
      assert.equal(off.statusCode, 200, off.body);
      assert.equal((off.json() as any).active, false);
      const on = await app.inject({ method: 'PATCH', url: `/api/products/${id}/status`, cookies: { ds_session: tokenAgentA }, payload: { active: true } });
      assert.equal(on.statusCode, 200);
      assert.equal((on.json() as any).active, true);
    });

    it('tenant: Master de outra organização recebe 404 e o item de A permanece', async () => {
      const id = await createProduct(tokenMasterA, categoryA, familyA, 'Item Tenant A');
      const res = await app.inject({ method: 'DELETE', url: `/api/products/${id}`, cookies: { ds_session: tokenMasterB } });
      assert.equal(res.statusCode, 404);
      assert.ok(await rowExists(id));
    });

    it('ID malformado recebe 404 sem consulta', async () => {
      const res = await app.inject({ method: 'DELETE', url: '/api/products/nao-e-uuid', cookies: { ds_session: tokenMasterA } });
      assert.equal(res.statusCode, 404);
    });

    it('a Master da organização tem products.delete na lista de permissões da sessão', async () => {
      const res = await app.inject({ method: 'GET', url: '/api/me', cookies: { ds_session: tokenMasterA } });
      assert.equal(res.statusCode, 200, res.body);
      assert.ok((res.json() as any).permissions.includes('products.delete'));
    });

    it('perfil sem exclusão não vê products.delete na sessão', async () => {
      const res = await app.inject({ method: 'GET', url: '/api/me', cookies: { ds_session: tokenAgentA } });
      assert.equal(res.statusCode, 200, res.body);
      assert.ok(!(res.json() as any).permissions.includes('products.delete'));
    });
  });

  describe('Descontinuar preserva o histórico', () => {
    it('item com saldo inicial fica marcado como usado e não pode ser excluído (409), mas pode ser descontinuado', async () => {
      const id = await createProduct(tokenMasterA, categoryA, familyA, 'Item Com Saldo', 5);
      const item = await listItem(tokenMasterA, id);
      assert.equal(item.everUsed, true);

      const del = await app.inject({ method: 'DELETE', url: `/api/products/${id}`, cookies: { ds_session: tokenMasterA } });
      assert.equal(del.statusCode, 409);
      assert.equal((del.json() as any).error.code, 'product_in_use');
      assert.ok(await rowExists(id), 'item usado não pode sumir');

      const off = await app.inject({ method: 'PATCH', url: `/api/products/${id}/status`, cookies: { ds_session: tokenMasterA }, payload: { active: false } });
      assert.equal(off.statusCode, 200);
      const still = await listItem(tokenMasterA, id);
      assert.ok(still, 'item descontinuado continua listado (histórico)');
      assert.equal(still.active, false);

      const on = await app.inject({ method: 'PATCH', url: `/api/products/${id}/status`, cookies: { ds_session: tokenMasterA }, payload: { active: true } });
      assert.equal(on.statusCode, 200);
      assert.equal((await listItem(tokenMasterA, id)).active, true);
    });

    it('histórico de estoque não é apagado por tentativa de exclusão', async () => {
      const id = await createProduct(tokenMasterA, categoryA, familyA, 'Item Historico', 3);
      const before = (await pool.query(`SELECT count(*)::int n FROM product_stock_movements WHERE product_id = $1`, [id])).rows[0].n;
      await app.inject({ method: 'DELETE', url: `/api/products/${id}`, cookies: { ds_session: tokenMasterA } });
      const after = (await pool.query(`SELECT count(*)::int n FROM product_stock_movements WHERE product_id = $1`, [id])).rows[0].n;
      assert.equal(after, before);
      assert.ok(before > 0);
    });
  });

  describe('Exclusão de item nunca usado', () => {
    it('item sem uso é excluído (204), some da listagem e fica auditado', async () => {
      const id = await createProduct(tokenMasterA, categoryA, familyA, 'Item Nunca Usado');
      assert.equal((await listItem(tokenMasterA, id)).everUsed, false);
      const res = await app.inject({ method: 'DELETE', url: `/api/products/${id}`, cookies: { ds_session: tokenMasterA } });
      assert.equal(res.statusCode, 204, res.body);
      assert.equal(await listItem(tokenMasterA, id), undefined);
      assert.equal(await rowExists(id), false);
      const audit = (await pool.query(`SELECT count(*)::int n FROM audit_events WHERE organization_id = $1 AND object_id::text = $2 AND action = 'product_deleted'`, [orgA, id])).rows[0].n;
      assert.equal(audit, 1, 'exclusão auditada');
    });

    it('item sem uso mas com arquivo recebe 409 product_has_files e o arquivo permanece referenciado', async () => {
      const id = await createProduct(tokenMasterA, categoryA, familyA, 'Item Com Arquivo');
      const user = masterUserA;
      await pool.query(
        `INSERT INTO product_files(organization_id, product_id, original_name, stored_name, mime_type, size_bytes, file_type, updated_by_id)
         VALUES($1, $2, 'ficha-sintetica.pdf', $3, 'application/pdf', 1024, 'other', $4)`,
        [orgA, id, 'a'.repeat(40) + '.pdf', user]);
      const res = await app.inject({ method: 'DELETE', url: `/api/products/${id}`, cookies: { ds_session: tokenMasterA } });
      assert.equal(res.statusCode, 409);
      assert.equal((res.json() as any).error.code, 'product_has_files');
      assert.ok(await rowExists(id));
    });

    it('item referenciado por venda cruzada (origem ou destino) é marcado como usado e não é excluído', async () => {
      const source = await createProduct(tokenMasterA, categoryA, familyA, 'Item Origem Cruzada');
      const target = await createProduct(tokenMasterA, categoryA, familyA, 'Item Destino Cruzada');
      const link = await app.inject({
        method: 'POST', url: `/api/products/${source}/cross-selling`, cookies: { ds_session: tokenMasterA },
        payload: { targetProductId: target, displayOrder: 1 },
      });
      assert.ok(link.statusCode === 201 || link.statusCode === 200, link.body);
      assert.equal((await listItem(tokenMasterA, target)).everUsed, true, 'destino marcado pelo trigger');
      const res = await app.inject({ method: 'DELETE', url: `/api/products/${target}`, cookies: { ds_session: tokenMasterA } });
      assert.equal(res.statusCode, 409);
      assert.ok(await rowExists(target));
    });
  });

  describe('Uso simultâneo', () => {
    it('movimento de estoque que chega durante a exclusão vence: a exclusão espera e responde 409', async () => {
      const id = await createProduct(tokenMasterA, categoryA, familyA, 'Item Corrida');
      const client = await pool.connect();
      try {
        // Transação concorrente registra uso (movimento) e ainda não confirmou.
        await client.query('BEGIN');
        await client.query(`SELECT set_config('app.org_id', $1, true)`, [orgA]);
        await client.query(
          `INSERT INTO product_stock_movements(organization_id, product_id, quantity_change, balance_after, reason, actor_id) VALUES($1, $2, 1, 1, 'corrida', $3)`,
          [orgA, id, masterUserA]);
        // A exclusão começa e precisa esperar o commit do movimento.
        const del = app.inject({ method: 'DELETE', url: `/api/products/${id}`, cookies: { ds_session: tokenMasterA } });
        await new Promise((r) => setTimeout(r, 300));
        await client.query('COMMIT');
        const res = await del;
        assert.equal(res.statusCode, 409, `exclusão deveria ver o uso confirmado: ${res.body}`);
        assert.ok(await rowExists(id), 'item referenciado não pode ser apagado');
      } finally {
        client.release();
      }
    });
  });
});
