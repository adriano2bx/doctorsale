import { randomBytes } from 'node:crypto';
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { buildApp } from '../src/app.js';
import type { AppConfig } from '../src/config.js';
import { latestMigrationVersion } from '../src/migrations.js';
import { hashPassword } from '../src/security.js';
import type { FastifyInstance } from 'fastify';

// PRD-07 · Configuração organizacional de estoque e vagas.
// app.inject contra PostgreSQL descartável. ADMIN_DATABASE_URL (superusuário) prepara o cenário;
// DATABASE_APP_URL (ou DATABASE_URL em execução focal) é o pool da aplicação com RLS. Dados sintéticos.
const PASSWORD = `senha-${randomBytes(12).toString('hex')}`;
const stamp = Date.now().toString(36);
const cfg: AppConfig = {
  env: 'development', port: 3000, publicOrigin: 'http://127.0.0.1:18090',
  cookieSecure: false, sessionTtlHours: 8, simulatedChannel: false,
  loginThrottleKey: Buffer.alloc(32, 9),
  db: { host: 'db', port: 5432, database: 'doctorsale', user: 'postgres', password: 'qa-only' },
};

describe('PRD-07 · estoque e vagas configuráveis por organização', () => {
  let app: FastifyInstance;
  let pool: pg.Pool;
  let admin: pg.Pool;
  const A = { slug: `prd07-a-${stamp}`, master: `master-a-${stamp}@test.local`, agent: `agente-a-${stamp}@test.local`, viewer: `viewer-a-${stamp}@test.local`, adjuster: `adjuster-a-${stamp}@test.local` };
  const B = { slug: `prd07-b-${stamp}`, master: `master-b-${stamp}@test.local` };
  let orgA = '';
  let orgB = '';
  let categoryA = '';
  let familyA = '';
  let categoryB = '';
  let familyB = '';
  let tokenMasterA = '';
  let tokenAgentA = '';
  let tokenViewerA = '';
  let tokenAdjusterA = '';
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
    await c.query(
      `INSERT INTO users(organization_id, email_norm, full_name, password_hash, role, profile_id) VALUES($1, $2, $3, $4, 'master', $5)`,
      [org, email, 'Usuario Sintetico', hash, profileId]);
    return { org };
  }

  async function profileUser(c: pg.PoolClient, org: string, name: string, email: string, perms: string[]) {
    const profile = (await c.query<{ id: string }>(
      `INSERT INTO access_profiles(organization_id, name, is_master, conversation_view) VALUES($1, $2, false, 'scope') RETURNING id`,
      [org, `Perfil ${name} ${stamp}`])).rows[0].id;
    for (const perm of perms) {
      await c.query(`INSERT INTO access_profile_permissions(organization_id, profile_id, permission) VALUES($1, $2, $3)`, [org, profile, perm]);
    }
    await c.query(
      `INSERT INTO users(organization_id, email_norm, full_name, password_hash, role, profile_id) VALUES($1, $2, $3, $4, 'agente', $5)`,
      [org, email, `Usuario ${name}`, await hashPassword(PASSWORD), profile]);
  }

  before(async () => {
    admin = new pg.Pool({ connectionString: process.env.ADMIN_DATABASE_URL ?? process.env.DATABASE_URL });
    pool = new pg.Pool({ connectionString: process.env.DATABASE_APP_URL ?? process.env.DATABASE_URL });
    app = await buildApp(cfg, pool, latestMigrationVersion(), await hashPassword('dummy-login-password'));
    const c = await admin.connect();
    try {
      const a = await createOrgWithMaster(c, A.slug, A.master);
      orgA = a.org;
      const b = await createOrgWithMaster(c, B.slug, B.master);
      orgB = b.org;
      await profileUser(c, orgA, 'Agente Sem Ajuste', A.agent, ['products.view', 'products.create', 'products.edit', 'products.inactivate', 'products.stock.view']);
      await profileUser(c, orgA, 'Visualizador Sem Estoque', A.viewer, ['products.view', 'products.edit']);
      await profileUser(c, orgA, 'Ajuste Sem Leitura de Estoque', A.adjuster, ['products.view', 'products.edit', 'products.stock.adjust']);
    } finally {
      c.release();
    }
    tokenMasterA = await login(A.slug, A.master);
    tokenAgentA = await login(A.slug, A.agent);
    tokenViewerA = await login(A.slug, A.viewer);
    tokenAdjusterA = await login(A.slug, A.adjuster);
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
    await pool?.end();
    await admin?.end();
  });

  let skuSeq = 0;
  async function call(method: 'GET' | 'POST' | 'PUT' | 'PATCH', url: string, token: string, payload?: unknown) {
    return app.inject({ method, url, cookies: { ds_session: token }, payload: payload as any });
  }
  async function setSettings(token: string, body: Record<string, unknown>) {
    const res = await call('PUT', '/api/products/stock-settings', token, body);
    assert.equal(res.statusCode, 200, res.body);
    return res.json() as any;
  }
  async function createProduct(token: string, fields: Record<string, unknown>, cat = categoryA, fam = familyA): Promise<{ status: number; body: any }> {
    const sku = `SKU-${stamp.toUpperCase()}-${++skuSeq}`;
    const res = await call('POST', '/api/products', token, { type: 'product', categoryId: cat, familyId: fam, name: `Item ${skuSeq} ${stamp}`, sku, defaultValueCents: 1000, ...fields });
    return { status: res.statusCode, body: res.json() };
  }
  async function listItems(token: string, type: 'product' | 'service' = 'product'): Promise<any[]> {
    const res = await call('GET', `/api/products?type=${type}`, token);
    assert.equal(res.statusCode, 200, res.body);
    return (res.json() as any).items;
  }
  const HIDDEN_KEYS = ['stockUnits', 'capacityUnits', 'stockLowThreshold', 'stockLowThresholdEffective', 'stockLow', 'stockInitialized'];
  async function restoreDefaults() {
    await setSettings(tokenMasterA, { useProductStock: true, useServiceCapacity: true, defaultLowThreshold: 10 });
  }

  describe('Configuração persistida por organização', () => {
    it('sem linha salva, a leitura devolve defaults true/true/10', async () => {
      const res = await call('GET', '/api/products/stock-settings', tokenMasterA);
      assert.equal(res.statusCode, 200);
      const body = res.json() as any;
      assert.equal(body.useProductStock, true);
      assert.equal(body.useServiceCapacity, true);
      assert.equal(body.defaultLowThreshold, 10);
    });

    it('toggles são independentes: desligar produtos não altera serviços', async () => {
      const r1 = await setSettings(tokenMasterA, { useProductStock: false });
      assert.deepEqual([r1.useProductStock, r1.useServiceCapacity, r1.defaultLowThreshold], [false, true, 10]);
      const r2 = await setSettings(tokenMasterA, { useServiceCapacity: false });
      assert.deepEqual([r2.useProductStock, r2.useServiceCapacity], [false, false]);
      const r3 = await setSettings(tokenMasterA, { useProductStock: true });
      assert.deepEqual([r3.useProductStock, r3.useServiceCapacity], [true, false]);
      await restoreDefaults();
    });

    it('configuração é carregada do banco (não do navegador): valor gravado aparece na leitura seguinte', async () => {
      await setSettings(tokenMasterA, { defaultLowThreshold: 42 });
      const res = await call('GET', '/api/products/stock-settings', tokenMasterA);
      assert.equal((res.json() as any).defaultLowThreshold, 42);
      await restoreDefaults();
    });

    it('validação: campo inválido ou corpo vazio são recusados sem gravar', async () => {
      assert.equal((await call('PUT', '/api/products/stock-settings', tokenMasterA, {})).statusCode, 400);
      assert.equal((await call('PUT', '/api/products/stock-settings', tokenMasterA, { useProductStock: 'nao' })).statusCode, 400);
      assert.equal((await call('PUT', '/api/products/stock-settings', tokenMasterA, { defaultLowThreshold: -1 })).statusCode, 400);
      assert.equal((await call('PUT', '/api/products/stock-settings', tokenMasterA, { defaultLowThreshold: 1.5 })).statusCode, 400);
      assert.equal((await call('PUT', '/api/products/stock-settings', tokenMasterA, { defaultLowThreshold: '' })).statusCode, 400);
      assert.equal((await call('PUT', '/api/products/stock-settings', tokenMasterA, { defaultLowThreshold: 100001 })).statusCode, 400);
      const body = (await call('GET', '/api/products/stock-settings', tokenMasterA)).json() as any;
      assert.equal(body.defaultLowThreshold, 10);
    });

    it('aceita zero explícito como alerta padrão', async () => {
      try {
        assert.equal((await setSettings(tokenMasterA, { defaultLowThreshold: 0 })).defaultLowThreshold, 0);
        assert.equal((await call('GET', '/api/products/stock-settings', tokenMasterA)).json().defaultLowThreshold, 0);
      } finally {
        await restoreDefaults();
      }
    });

    it('negação: sem products.stock.adjust não altera configuração (403); com products.view lê', async () => {
      const denied = await call('PUT', '/api/products/stock-settings', tokenAgentA, { useProductStock: false });
      assert.equal(denied.statusCode, 403);
      assert.equal((await call('GET', '/api/products/stock-settings', tokenAgentA)).json().useProductStock, true);
      assert.equal((await call('GET', '/api/products/stock-settings', tokenViewerA)).statusCode, 200);
    });

    it('duas organizações: alterar A não altera B', async () => {
      await setSettings(tokenMasterA, { useProductStock: false, defaultLowThreshold: 5 });
      const b = (await call('GET', '/api/products/stock-settings', tokenMasterB)).json() as any;
      assert.deepEqual([b.useProductStock, b.useServiceCapacity, b.defaultLowThreshold], [true, true, 10]);
      await restoreDefaults();
    });
  });

  describe('Limite de alerta: item > padrão da organização', () => {
    it('novo produto sem limite herda o padrão 10 (override nulo, efetivo 10)', async () => {
      const r = await createProduct(tokenMasterA, { stockUnits: 50 });
      assert.equal(r.status, 201, JSON.stringify(r.body));
      assert.equal(r.body.stockLowThreshold, null);
      assert.equal(r.body.stockLowThresholdEffective, 10);
      assert.equal(r.body.stockLow, false);
    });

    it('limite por item substitui o padrão; alterar o padrão não muda o item que tem override', async () => {
      const withOverride = await createProduct(tokenMasterA, { stockUnits: 4, stockLowThreshold: 3 });
      assert.equal(withOverride.status, 201);
      assert.equal(withOverride.body.stockLowThresholdEffective, 3);
      assert.equal(withOverride.body.stockLow, false, '4 > 3 não é baixo');
      await setSettings(tokenMasterA, { defaultLowThreshold: 20 });
      const list = await listItems(tokenMasterA);
      const item = list.find((x) => x.id === withOverride.body.id);
      assert.equal(item.stockLowThresholdEffective, 3, 'override preservado');
      const inherit = await createProduct(tokenMasterA, { stockUnits: 15 });
      assert.equal(inherit.body.stockLowThresholdEffective, 20);
      assert.equal(inherit.body.stockLow, true, '15 <= 20 é baixo');
      await restoreDefaults();
    });

    it('selo Baixo só quando saldo <= limite efetivo; zero com limite zero não é baixo se o limite não for atingido', async () => {
      const low = await createProduct(tokenMasterA, { stockUnits: 10 });
      assert.equal(low.body.stockLow, true, '10 <= 10');
      const ok = await createProduct(tokenMasterA, { stockUnits: 11 });
      assert.equal(ok.body.stockLow, false, '11 > 10');
    });
  });

  describe('Produto com posição desligada: não inicializado, sem falso zero', () => {
    it('cadastro com posição desligada não aceita saldo nem limite e não devolve valores ocultos', async () => {
      await setSettings(tokenMasterA, { useProductStock: false });
      const r = await createProduct(tokenMasterA, {});
      assert.equal(r.status, 201, JSON.stringify(r.body));
      for (const k of HIDDEN_KEYS) assert.ok(!(k in r.body), `${k} não deve ser serializado`);

      const rejected = await createProduct(tokenMasterA, { stockUnits: 5 });
      assert.equal(rejected.status, 400, 'saldo enviado com posição desligada é recusado');
      await restoreDefaults();
    });

    it('ao reativar, item sem saldo aparece como não informado e não é classificado como baixo', async () => {
      await setSettings(tokenMasterA, { useProductStock: false });
      const created = await createProduct(tokenMasterA, {});
      await restoreDefaults();
      const item = (await listItems(tokenMasterA)).find((x) => x.id === created.body.id);
      assert.equal(item.stockInitialized, false);
      assert.equal(item.stockUnits, null);
      assert.equal(item.stockLow, false);
    });

    it('ajuste de saldo não é aceito antes do saldo inicial; saldo inicial explícito libera o ajuste', async () => {
      await setSettings(tokenMasterA, { useProductStock: false });
      const created = await createProduct(tokenMasterA, {});
      await restoreDefaults();
      const id = created.body.id;
      const before = await call('POST', `/api/products/${id}/stock-adjustment`, tokenMasterA, { quantityChange: 3, reason: 'Entrada sintetica' });
      assert.equal(before.statusCode, 409);
      assert.equal((before.json() as any).error.code, 'stock_not_initialized');

      const init = await call('PUT', `/api/products/${id}`, tokenMasterA, { ...sameFields(created.body), stockUnits: 6, stockLowThreshold: null });
      assert.equal(init.statusCode, 200, init.body);
      assert.equal(init.json().stockInitialized, true);
      assert.equal(init.json().stockUnits, 6);
      const movements = await admin.query(`SELECT quantity_change, balance_after, reason FROM public.product_stock_movements WHERE product_id = $1`, [id]);
      assert.equal(movements.rows.length, 1);
      assert.equal(movements.rows[0].reason, 'Saldo inicial informado pelo cadastro');
      assert.equal(movements.rows[0].balance_after, 6);

      const adj = await call('POST', `/api/products/${id}/stock-adjustment`, tokenMasterA, { quantityChange: -2, reason: 'Saida sintetica' });
      assert.equal(adj.statusCode, 201, adj.body);
      assert.equal(adj.json().newStock, 4);
    });

    it('saldo inicial zero após não informado conta como saldo conhecido (baixo), não como placeholder', async () => {
      await setSettings(tokenMasterA, { useProductStock: false });
      const created = await createProduct(tokenMasterA, {});
      await restoreDefaults();
      const init = await call('PUT', `/api/products/${created.body.id}`, tokenMasterA, { ...sameFields(created.body), stockUnits: 0, stockLowThreshold: null });
      assert.equal(init.statusCode, 200, init.body);
      assert.equal(init.json().stockInitialized, true);
      assert.equal(init.json().stockLow, true);
    });
  });

  describe('Desligar preserva valores; religar recupera', () => {
    it('saldo e limite somem da API ao desligar e voltam ao religar, sem alteração no banco', async () => {
      const created = await createProduct(tokenMasterA, { stockUnits: 7, stockLowThreshold: 2 });
      const id = created.body.id;
      await setSettings(tokenMasterA, { useProductStock: false });
      const hidden = await listItems(tokenMasterA);
      const item = hidden.find((x) => x.id === id);
      for (const k of HIDDEN_KEYS) assert.ok(!(k in item), `${k} oculto quando desligado`);
      const raw = await admin.query(`SELECT stock_units, stock_low_threshold FROM public.products WHERE id = $1`, [id]);
      assert.deepEqual([raw.rows[0].stock_units, raw.rows[0].stock_low_threshold], [7, 2]);

      const edit = await call('PUT', `/api/products/${id}`, tokenMasterA, { ...sameFields(created.body), stockUnits: 99 });
      assert.equal(edit.statusCode, 400, 'ajuste com posição desligada é recusado');
      const adjust = await call('POST', `/api/products/${id}/stock-adjustment`, tokenMasterA, { quantityChange: 1, reason: 'Teste' });
      assert.equal(adjust.statusCode, 409);
      assert.equal((adjust.json() as any).error.code, 'stock_setting_disabled');
      const stillRaw = await admin.query(`SELECT stock_units FROM public.products WHERE id = $1`, [id]);
      assert.equal(stillRaw.rows[0].stock_units, 7);

      await restoreDefaults();
      const back = (await listItems(tokenMasterA)).find((x) => x.id === id);
      assert.equal(back.stockUnits, 7);
      assert.equal(back.stockLowThreshold, 2);
      assert.equal(back.stockLow, false);
    });

    it('capacidade de serviço: ilimitado (null) é preservado ao desligar e religar; vagas limitadas viram baixas', async () => {
      const unlimited = await call('POST', '/api/products', tokenMasterA, { type: 'service', categoryId: categoryA, familyId: familyA, name: `Servico Ilimitado ${stamp}`, defaultValueCents: 500, capacityUnits: null });
      assert.equal(unlimited.statusCode, 201, unlimited.body);
      const limited = await call('POST', '/api/products', tokenMasterA, { type: 'service', categoryId: categoryA, familyId: familyA, name: `Servico Limitado ${stamp}`, defaultValueCents: 500, capacityUnits: 5, stockLowThreshold: 8 });
      assert.equal(limited.statusCode, 201, limited.body);
      assert.equal(limited.json().stockLow, true, '5 vagas <= limite 8');
      assert.equal(limited.json().stockLowThresholdEffective, 8);

      await setSettings(tokenMasterA, { useServiceCapacity: false });
      const hidden = (await listItems(tokenMasterA, 'service')).find((x) => x.id === unlimited.json().id);
      for (const k of ['capacityUnits', 'stockLow', 'stockInitialized']) assert.ok(!(k in hidden), `${k} oculto`);
      await restoreDefaults();
      const back = (await listItems(tokenMasterA, 'service')).find((x) => x.id === unlimited.json().id);
      assert.equal(back.capacityUnits, null, 'ilimitado preservado');
      assert.equal(back.stockInitialized, true);
      assert.equal(back.stockLow, false);
    });

    it('serviço criado com capacidade desligada fica não informado e aparece assim ao religar', async () => {
      await setSettings(tokenMasterA, { useServiceCapacity: false });
      const created = await call('POST', '/api/products', tokenMasterA, { type: 'service', categoryId: categoryA, familyId: familyA, name: `Servico Sem Vaga ${stamp}`, defaultValueCents: 500 });
      assert.equal(created.statusCode, 201, created.body);
      await restoreDefaults();
      const item = (await listItems(tokenMasterA, 'service')).find((x) => x.id === created.json().id);
      assert.equal(item.stockInitialized, false);
      assert.equal(item.capacityUnits, null);
      assert.equal(item.stockLow, false);
    });
  });

  describe('Revisão independente · cadastro em branco, zero explícito e ilimitado', () => {
    it('F-02: saldo ausente na criação gera não informado (sem selo, sem movimento)', async () => {
      const res = await call('POST', '/api/products', tokenMasterA, { type: 'product', categoryId: categoryA, familyId: familyA, name: `Item Em Branco ${stamp}`, sku: `SKU-BLANK-${stamp.toUpperCase()}`, defaultValueCents: 100 });
      assert.equal(res.statusCode, 201, res.body);
      assert.equal(res.json().stockInitialized, false);
      assert.equal(res.json().stockUnits, null);
      assert.equal(res.json().stockLow, false);
      const mv = await admin.query(`SELECT count(*)::int n FROM public.product_stock_movements WHERE product_id = $1`, [res.json().id]);
      assert.equal(mv.rows[0].n, 0);
    });

    it('F-02: saldo zero explícito é valor conhecido, selo Baixo, auditoria de inicialização sem movimento', async () => {
      const created = await createProduct(tokenMasterA, { stockUnits: 0 });
      assert.equal(created.status, 201, JSON.stringify(created.body));
      assert.equal(created.body.stockInitialized, true);
      assert.equal(created.body.stockUnits, 0);
      assert.equal(created.body.stockLow, true);
      const mv = await admin.query(`SELECT count(*)::int n FROM public.product_stock_movements WHERE product_id = $1`, [created.body.id]);
      assert.equal(mv.rows[0].n, 0, 'CHECK de movimento exige quantidade diferente de zero');
      const audit = await admin.query(`SELECT count(*)::int n FROM public.audit_events WHERE object_id = $1 AND action = 'product_stock_initialized'`, [created.body.id]);
      assert.equal(audit.rows[0].n, 1);
    });

    it('F-03: serviço sem vagas informadas fica não informado; só null explícito é ilimitado', async () => {
      const blank = await call('POST', '/api/products', tokenMasterA, { type: 'service', categoryId: categoryA, familyId: familyA, name: `Servico Em Branco ${stamp}`, defaultValueCents: 100 });
      assert.equal(blank.statusCode, 201, blank.body);
      assert.equal(blank.json().stockInitialized, false);
      assert.equal(blank.json().capacityUnits, null);
      assert.equal(blank.json().stockLow, false);
      const unlimited = await call('POST', '/api/products', tokenMasterA, { type: 'service', categoryId: categoryA, familyId: familyA, name: `Servico Ilimitado Exp ${stamp}`, defaultValueCents: 100, capacityUnits: null });
      assert.equal(unlimited.statusCode, 201, unlimited.body);
      assert.equal(unlimited.json().stockInitialized, true);
      assert.equal(unlimited.json().capacityUnits, null);
    });

    it('F-04: esvaziar saldo já informado é recusado (400) e o saldo permanece', async () => {
      const created = await createProduct(tokenMasterA, { stockUnits: 5 });
      const res = await call('PUT', `/api/products/${created.body.id}`, tokenMasterA, { ...sameFields(created.body), stockUnits: null });
      assert.equal(res.statusCode, 400);
      const raw = await admin.query(`SELECT stock_units FROM public.products WHERE id = $1`, [created.body.id]);
      assert.equal(raw.rows[0].stock_units, 5);
    });

    it('F-04: edição sem campo de saldo de item não inicializado mantém não informado', async () => {
      const blank = await call('POST', '/api/products', tokenMasterA, { type: 'product', categoryId: categoryA, familyId: familyA, name: `Item Edita Branco ${stamp}`, sku: `SKU-EB-${stamp.toUpperCase()}`, defaultValueCents: 100 });
      const res = await call('PUT', `/api/products/${blank.json().id}`, tokenMasterA, { ...sameFields(blank.json()), name: 'Item Edita Branco Nome Novo' });
      assert.equal(res.statusCode, 200, res.body);
      assert.equal(res.json().stockInitialized, false);
    });

    it('F-07: GET de configuração devolve somente toggles e padrão, nunca valores de item', async () => {
      const body = (await call('GET', '/api/products/stock-settings', tokenViewerA)).json() as Record<string, unknown>;
      assert.deepEqual(Object.keys(body).sort(), ['defaultLowThreshold', 'updatedAt', 'useProductStock', 'useServiceCapacity']);
    });
  });

  it('F-10: edição com ajuste sem leitura preserva saldo, vagas e limites omitidos', async () => {
    const product = await createProduct(tokenMasterA, { stockUnits: 7, stockLowThreshold: 3 });
    const service = await call('POST', '/api/products', tokenMasterA, {
      type: 'service', categoryId: categoryA, familyId: familyA, name: 'Servico Sintetico Limitado',
      defaultValueCents: 100, capacityUnits: 5, stockLowThreshold: 8,
    });
    assert.equal(product.status, 201);
    assert.equal(service.statusCode, 201, service.body);
    for (const original of [product.body, service.json()]) {
      const visibleItem = (await listItems(tokenAdjusterA, original.type)).find((item) => item.id === original.id);
      assert.ok(visibleItem);
      for (const key of HIDDEN_KEYS) assert.ok(!(key in visibleItem), `GET omite ${key}`);
      const name = `${original.name} editado`;
      const saved = await call('PUT', `/api/products/${original.id}`, tokenAdjusterA, { ...sameFields(visibleItem), name });
      assert.equal(saved.statusCode, 200, saved.body);
      assert.equal(saved.json().name, name);
      for (const key of HIDDEN_KEYS) assert.ok(!(key in saved.json()), `PUT omite ${key}`);
      const persisted = (await listItems(tokenMasterA, original.type)).find((item) => item.id === original.id);
      assert.equal(persisted.name, name);
      for (const key of HIDDEN_KEYS) assert.equal(persisted[key], original[key], `preserva ${key}`);
    }
    try {
      // A configuração global continua gravável com stock.adjust.
      assert.equal((await setSettings(tokenAdjusterA, { defaultLowThreshold: 16 })).defaultLowThreshold, 16);
    } finally {
      await restoreDefaults();
    }
  });

  describe('F-11: confirmação transacional dos PUTs', () => {
    for (const table of ['products', 'product_stock_settings'] as const) {
      it(`PUT em ${table} retorna 500 se o COMMIT falha e permite repetir após rollback`, async () => {
        const product = await createProduct(tokenMasterA, { stockUnits: 7, stockLowThreshold: 3 });
        assert.equal(product.status, 201);
        const isProduct = table === 'products';
        const url = isProduct ? `/api/products/${product.body.id}` : '/api/products/stock-settings';
        const payload = isProduct ? { ...sameFields(product.body), stockUnits: 12 } : { defaultLowThreshold: 19 };
        const auditAction = isProduct ? 'product_updated' : 'product_stock_settings_updated';
        const auditCount = async () => (await admin.query(
          'SELECT count(*)::int AS n FROM public.audit_events WHERE organization_id = $1 AND action = $2',
          [orgA, auditAction],
        )).rows[0].n;
        const readValue = async () => isProduct
          ? (await listItems(tokenMasterA)).find((item) => item.id === product.body.id).stockUnits
          : (await call('GET', url, tokenMasterA)).json().defaultLowThreshold;
        const previous = await readValue();
        const auditBefore = await auditCount();
        const movementCount = async () => (await admin.query(
          'SELECT count(*)::int AS n FROM public.product_stock_movements WHERE product_id = $1',
          [product.body.id],
        )).rows[0].n;
        const movementsBefore = await movementCount();

        // PostgreSQL agenda o disparo para o COMMIT, após o UPDATE/INSERT e a auditoria.
        await admin.query(`CREATE FUNCTION public.prd07_fail_commit() RETURNS trigger LANGUAGE plpgsql AS $$
          BEGIN RAISE EXCEPTION 'Falha sintética no COMMIT'; END; $$`);
        try {
          await admin.query(`CREATE CONSTRAINT TRIGGER prd07_fail_commit AFTER INSERT OR UPDATE ON public.${table}
            DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (NEW.organization_id = '${orgA}'::uuid)
            EXECUTE FUNCTION public.prd07_fail_commit()`);
          const failed = await call('PUT', url, tokenMasterA, payload);
          assert.equal(failed.statusCode, 500, failed.body);
          assert.equal(failed.json().error.code, 'internal_error');
          assert.equal(await readValue(), previous, 'valor anterior preservado após rollback');
          assert.equal(await auditCount(), auditBefore, 'auditoria revertida');
          assert.equal(await movementCount(), movementsBefore, 'movimento revertido');
        } finally {
          await admin.query('DROP FUNCTION public.prd07_fail_commit() CASCADE');
        }

        try {
          const saved = await call('PUT', url, tokenMasterA, payload);
          assert.equal(saved.statusCode, 200, saved.body);
          const expected = isProduct ? 12 : 19;
          assert.equal(saved.json()[isProduct ? 'stockUnits' : 'defaultLowThreshold'], expected);
          assert.equal(await readValue(), expected, 'leitura logo após o 200 vê o valor confirmado');
          assert.equal(await auditCount(), auditBefore + 1);
          assert.equal(await movementCount(), movementsBefore + Number(isProduct));
        } finally {
          if (!isProduct) await restoreDefaults();
        }
      });
    }
  });

  describe('Permissões e visibilidade', () => {
    for (const quantityChange of [4, -3]) {
      it(`F-12: ajuste ${quantityChange > 0 ? 'positivo' : 'negativo'} sem leitura confirma sem saldo e mantém movimento e auditoria`, async () => {
        const created = await createProduct(tokenMasterA, { stockUnits: 17 });
        assert.equal(created.status, 201);
        const id = created.body.id;
        const expectedStock = 17 + quantityChange;
        const reason = 'Ajuste sintético sem leitura';
        const res = await call('POST', `/api/products/${id}/stock-adjustment`, tokenAdjusterA, { quantityChange, reason });
        assert.equal(res.statusCode, 201, res.body);
        assert.deepEqual(res.json(), { message: 'Ajuste registrado' });

        const hiddenItem = (await listItems(tokenAdjusterA)).find((item) => item.id === id);
        assert.ok(hiddenItem);
        for (const key of HIDDEN_KEYS) assert.ok(!(key in hiddenItem), `GET omite ${key}`);
        const visibleItem = (await listItems(tokenMasterA)).find((item) => item.id === id);
        assert.equal(visibleItem.stockUnits, expectedStock);

        const movements = await admin.query(
          `SELECT m.quantity_change, m.balance_after, m.reason, u.email_norm AS actor
             FROM public.product_stock_movements m JOIN public.users u ON u.id = m.actor_id
            WHERE m.product_id = $1 AND m.organization_id = $2 AND u.email_norm = $3`,
          [id, orgA, A.adjuster],
        );
        assert.deepEqual(movements.rows, [{ quantity_change: quantityChange, balance_after: expectedStock, reason, actor: A.adjuster }]);
        const events = await admin.query(
          `SELECT e.action, e.object_type, e.detail, u.email_norm AS actor
             FROM public.audit_events e JOIN public.users u ON u.id = e.actor_user_id
            WHERE e.object_id = $1 AND e.organization_id = $2 AND e.action = 'stock_adjusted'`,
          [id, orgA],
        );
        assert.deepEqual(events.rows, [{ action: 'stock_adjusted', object_type: 'product', detail: { reason }, actor: A.adjuster }]);
      });
    }

    it('F-12: tentativa de saldo negativo sem leitura retorna erro estático e não grava', async () => {
      const created = await createProduct(tokenMasterA, { stockUnits: 17 });
      assert.equal(created.status, 201);
      const id = created.body.id;
      const res = await call('POST', `/api/products/${id}/stock-adjustment`, tokenAdjusterA, { quantityChange: -24, reason: 'Excesso sintético' });
      assert.equal(res.statusCode, 400);
      assert.deepEqual(res.json(), { error: { code: 'validation_error', message: 'Estoque insuficiente para a redução solicitada' } });
      const saved = (await listItems(tokenMasterA)).find((item) => item.id === id);
      assert.equal(saved.stockUnits, 17);
      const movements = await admin.query('SELECT quantity_change, balance_after FROM public.product_stock_movements WHERE product_id = $1', [id]);
      assert.deepEqual(movements.rows, [{ quantity_change: 17, balance_after: 17 }]);
      const events = await admin.query("SELECT action FROM public.audit_events WHERE object_id = $1 AND action = 'stock_adjusted'", [id]);
      assert.equal(events.rowCount, 0);
    });

    it('F-12: posição de estoque desligada bloqueia ajuste mesmo com products.stock.adjust', async () => {
      const created = await createProduct(tokenMasterA, { stockUnits: 17 });
      assert.equal(created.status, 201);
      const id = created.body.id;
      try {
        await setSettings(tokenMasterA, { useProductStock: false });
        const res = await call('POST', `/api/products/${id}/stock-adjustment`, tokenAdjusterA, { quantityChange: 2, reason: 'Posição desativada' });
        assert.equal(res.statusCode, 409);
        assert.equal(res.json().error.code, 'stock_setting_disabled');
        const saved = await admin.query('SELECT stock_units FROM public.products WHERE id = $1', [id]);
        assert.equal(saved.rows[0].stock_units, 17);
        const movements = await admin.query('SELECT quantity_change FROM public.product_stock_movements WHERE product_id = $1', [id]);
        assert.deepEqual(movements.rows, [{ quantity_change: 17 }]);
      } finally {
        await restoreDefaults();
      }
    });

    it('F-12: o papel do runtime não pode consultar detalhes de auditoria', async () => {
      await assert.rejects(pool.query('SELECT detail FROM public.audit_events LIMIT 1'), { code: '42501' });
    });

    it('ajuste de saldo sem products.stock.adjust é recusado (403) e não grava', async () => {
      const created = await createProduct(tokenMasterA, { stockUnits: 3 });
      const res = await call('POST', `/api/products/${created.body.id}/stock-adjustment`, tokenAgentA, { quantityChange: 1, reason: 'Sem permissao' });
      assert.equal(res.statusCode, 403);
      const raw = await admin.query(`SELECT stock_units FROM public.products WHERE id = $1`, [created.body.id]);
      assert.equal(raw.rows[0].stock_units, 3);
    });

    it('perfil com stock.view mas sem stock.adjust edita nome sem enviar estoque e recebe 200 preservando saldo', async () => {
      const created = await createProduct(tokenMasterA, { stockUnits: 9, stockLowThreshold: 4 });
      const res = await call('PUT', `/api/products/${created.body.id}`, tokenAgentA, { ...sameFields(created.body), name: 'Nome novo sintetico' });
      assert.equal(res.statusCode, 200, res.body);
      assert.equal(res.json().stockUnits, 9);
      const forbidden = await call('PUT', `/api/products/${created.body.id}`, tokenAgentA, { ...sameFields(created.body), stockUnits: 1 });
      assert.equal(forbidden.statusCode, 403);
    });

    it('perfil sem products.stock.view não recebe nenhum campo de estoque, mesmo com a posição ligada', async () => {
      const created = await createProduct(tokenMasterA, { stockUnits: 2, stockLowThreshold: 5 });
      const item = (await listItems(tokenViewerA)).find((x) => x.id === created.body.id);
      assert.ok(item, 'item visível');
      for (const k of HIDDEN_KEYS) assert.ok(!(k in item), `${k} omitido sem permissão de leitura`);
    });

    it('item de outra organização não aparece nem é ajustado (tenant)', async () => {
      const created = await createProduct(tokenMasterA, { stockUnits: 2 });
      const fromB = await call('POST', `/api/products/${created.body.id}/stock-adjustment`, tokenMasterB, { quantityChange: 1, reason: 'Outra org' });
      assert.equal(fromB.statusCode, 404);
      const listB = await listItems(tokenMasterB);
      assert.ok(!listB.some((x) => x.id === created.body.id));
    });

    it('ajuste de zero e saldo negativo são recusados sem gravar', async () => {
      const created = await createProduct(tokenMasterA, { stockUnits: 2 });
      const zero = await call('POST', `/api/products/${created.body.id}/stock-adjustment`, tokenMasterA, { quantityChange: 0, reason: 'Zero' });
      assert.equal(zero.statusCode, 400);
      const neg = await call('POST', `/api/products/${created.body.id}/stock-adjustment`, tokenMasterA, { quantityChange: -5, reason: 'Excesso' });
      assert.equal(neg.statusCode, 400);
      assert.equal(neg.json().error.message, 'Estoque insuficiente: saldo atual 2 não permite redução de 5');
      const raw = await admin.query(`SELECT stock_units FROM public.products WHERE id = $1`, [created.body.id]);
      assert.equal(raw.rows[0].stock_units, 2);
    });

    it('auditoria: alteração de configuração grava evento sem valores numéricos no detalhe', async () => {
      await setSettings(tokenMasterA, { defaultLowThreshold: 12 });
      const rows = (await admin.query(
        `SELECT detail FROM public.audit_events WHERE organization_id = $1 AND action = 'product_stock_settings_updated' ORDER BY created_at DESC LIMIT 1`,
        [orgA],
      )).rows;
      await restoreDefaults();
      assert.equal(rows.length, 1, 'evento gravado');
      assert.equal(rows[0].detail.fields, 'defaultLowThreshold');
      assert.ok(!JSON.stringify(rows[0].detail).includes('12'), 'valor não entra no detalhe');
    });
  });
});

/** Campos editáveis atuais de um item, para o PUT sem alterar nada além do que o teste quer mudar. */
function sameFields(item: any) {
  return {
    type: item.type, categoryId: item.categoryId, familyId: item.familyId, name: item.name,
    sku: item.sku ?? undefined, description: item.description ?? undefined, defaultValueCents: item.defaultValueCents,
  };
}
