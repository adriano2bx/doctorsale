import { randomBytes } from 'node:crypto';
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { buildApp } from '../src/app.js';
import type { AppConfig } from '../src/config.js';
import { latestMigrationVersion } from '../src/migrations.js';
import { hashPassword } from '../src/security.js';
import type { FastifyInstance } from 'fastify';

describe('Produtos e Serviços · Bloqueios corrigidos', () => {
  let instance: FastifyInstance;
  let pool: pg.Pool;
  let orgId: string;
  let userId: string;
  let token: string;
  let catalogExporterToken: string;
  let otherOrgToken: string;
  let categoryId: string;
  let familyId: string;
  let stockProductId: string;
  let crossSellSourceId: string;
  let crossSellTargetId: string;

  const TEST_PASSWORD = `senha-${randomBytes(12).toString('hex')}`;
  const cfg: AppConfig = {
    env: 'development', port: 3000, publicOrigin: 'http://127.0.0.1:18090',
    cookieSecure: false, sessionTtlHours: 8, simulatedChannel: false,
    loginThrottleKey: Buffer.alloc(32, 7),
    db: { host: 'db', port: 5432, database: 'doctorsale', user: 'postgres', password: 'qa-only' },
  };

  before(async () => {
    try {
      if (!process.env.DATABASE_URL) {
        throw new Error('DATABASE_URL environment variable must be set');
      }
      pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
      instance = await buildApp(cfg, pool, latestMigrationVersion(), await hashPassword('dummy-login-password'));

      // Criar org e usuário para testes
      const client = await pool.connect();
      try {
        const slug = `test-prd-products-${Date.now().toString(36)}`;
        const email = 'test-prd-products@test.local';
        const orgRes = await client.query(
          'INSERT INTO organizations(slug, name, org_type) VALUES($1, $2, $3) RETURNING id',
          [slug, 'Test PRD Org', 'saude']
        );
        orgId = orgRes.rows[0].id;

        const exporterProfile = (await client.query(
          "INSERT INTO access_profiles(organization_id, name, conversation_view) VALUES($1, 'CSV export reader', 'none') RETURNING id",
          [orgId],
        )).rows[0].id;
        await client.query(
          `INSERT INTO access_profile_permissions(organization_id, profile_id, permission)
           VALUES($1, $2, 'products.view'), ($1, $2, 'products.export')`,
          [orgId, exporterProfile],
        );
        await client.query(
          `INSERT INTO users(organization_id, email_norm, full_name, password_hash, role, profile_id, created_at)
           VALUES($1, $2, 'Catalog Export Reader', $3, 'agente', $4, now())`,
          [orgId, `exporter-${slug}@test.local`, await hashPassword(TEST_PASSWORD), exporterProfile],
        );

        const otherOrg = (await client.query(
          'INSERT INTO organizations(slug, name, org_type) VALUES($1, $2, $3) RETURNING id',
          [`${slug}-other`, 'Test PRD Other Org', 'saude']
        )).rows[0];
        await client.query('SELECT public.access_create_default_profiles($1)', [otherOrg.id]);
        const otherMasterProfileId = (await client.query(
          'SELECT id FROM access_profiles WHERE organization_id = $1 AND is_master = true', [otherOrg.id]
        )).rows[0].id;
        await client.query(
          'INSERT INTO users(organization_id, email_norm, full_name, password_hash, role, profile_id, created_at) VALUES($1, $2, $3, $4, $5, $6, now())',
          [otherOrg.id, `master-${slug}@test.local`, 'Other Test Master', await hashPassword(TEST_PASSWORD), 'master', otherMasterProfileId]
        );

        // Criar perfis padrão (incluindo Master com permissions)
        await client.query('SELECT public.access_create_default_profiles($1)', [orgId]);

        // Obter o profile_id do Master antes de inserir o usuário
        const masterRes = await client.query(
          'SELECT id FROM access_profiles WHERE organization_id = $1 AND is_master = true',
          [orgId]
        );
        const masterProfileId = masterRes.rows[0].id;

        const passwordHash = await hashPassword(TEST_PASSWORD);
        const userRes = await client.query(
          'INSERT INTO users(organization_id, email_norm, full_name, password_hash, role, profile_id, created_at) VALUES($1, $2, $3, $4, $5, $6, now()) RETURNING id',
          [orgId, email, 'Test User', passwordHash, 'master', masterProfileId]
        );
        userId = userRes.rows[0].id;

        // Login e pegar token
        const loginRes = await instance.inject({
          method: 'POST',
          url: '/api/auth/login',
          payload: { orgSlug: slug, email: email, password: TEST_PASSWORD }
        });
        const cookie = loginRes.cookies.find(c => c.name === 'ds_session');
        token = cookie?.value || '';

        const exporterLogin = await instance.inject({
          method: 'POST', url: '/api/auth/login',
          payload: { orgSlug: slug, email: `exporter-${slug}@test.local`, password: TEST_PASSWORD },
        });
        catalogExporterToken = exporterLogin.cookies.find(c => c.name === 'ds_session')?.value || '';

        const otherLogin = await instance.inject({
          method: 'POST', url: '/api/auth/login',
          payload: { orgSlug: `${slug}-other`, email: `master-${slug}@test.local`, password: TEST_PASSWORD }
        });
        otherOrgToken = otherLogin.cookies.find(c => c.name === 'ds_session')?.value || '';

        // Criar categoria e família
        const catRes = await instance.inject({
          method: 'POST',
          url: '/api/products/categories',
          cookies: { ds_session: token },
          payload: { name: 'Test Category', description: 'Test' }
        });
        const catData = catRes.json() as any;
        categoryId = catData.id;

        const famRes = await instance.inject({
          method: 'POST',
          url: '/api/products/families',
          cookies: { ds_session: token },
          payload: { categoryId, name: 'Test Family', description: 'Test' }
        });
        const famData = famRes.json() as any;
        familyId = famData.id;
      } finally {
        client.release();
      }
    } catch (err) {
      // Cleanup if before hook fails
      if (instance) await instance.close();
      if (pool) await pool.end();
      throw err;
    }
  });

  after(async () => {
    if (pool) await pool.end();
    if (instance) await instance.close();
  });

  describe('PRD-07 · Estoque com lock transacional e balance_after', () => {
    it('cria produto com estoque inicial', async () => {
      const res = await instance.inject({
        method: 'POST',
        url: '/api/products',
        cookies: { ds_session: token },
        payload: {
          type: 'product',
          categoryId,
          familyId,
          name: 'Test Product Stock',
          sku: 'TSP001',
          defaultValueCents: 10000,
          stockUnits: 100,
          stockLowThreshold: 10
        }
      });
      assert.strictEqual(res.statusCode, 201);
      const data = JSON.parse(res.body);
      stockProductId = data.id;
      assert.strictEqual(data.stockUnits, 100);
    });

    it('PUT persiste todos os campos editáveis e responde 409 para SKU duplicado', async () => {
      const catRes = await instance.inject({
        method: 'POST', url: '/api/products/categories', cookies: { ds_session: token },
        payload: { name: 'Categoria Sintética Editada' }
      });
      assert.strictEqual(catRes.statusCode, 201);
      const nextCategoryId = (catRes.json() as any).id;
      const famRes = await instance.inject({
        method: 'POST', url: '/api/products/families', cookies: { ds_session: token },
        payload: { categoryId: nextCategoryId, name: 'Família Sintética Editada' }
      });
      assert.strictEqual(famRes.statusCode, 201);
      const nextFamilyId = (famRes.json() as any).id;
      const update = await instance.inject({
        method: 'PUT', url: `/api/products/${stockProductId}`, cookies: { ds_session: token },
        payload: {
          type: 'product', sku: 'TSP001-EDIT', categoryId: nextCategoryId, familyId: nextFamilyId,
          name: 'Produto Sintético Editado', description: 'Descrição editada', defaultValueCents: 23456,
          stockUnits: 100, stockLowThreshold: 8
        }
      });
      assert.strictEqual(update.statusCode, 200);
      const item = update.json() as any;
      assert.deepEqual({ sku: item.sku, categoryId: item.categoryId, familyId: item.familyId, name: item.name,
        description: item.description, defaultValueCents: item.defaultValueCents, stockUnits: item.stockUnits,
        stockLowThreshold: item.stockLowThreshold }, {
        sku: 'TSP001-EDIT', categoryId: nextCategoryId, familyId: nextFamilyId, name: 'Produto Sintético Editado',
        description: 'Descrição editada', defaultValueCents: 23456, stockUnits: 100, stockLowThreshold: 8
      });

      const duplicate = await instance.inject({
        method: 'POST', url: '/api/products', cookies: { ds_session: token },
        payload: { type: 'product', categoryId: nextCategoryId, familyId: nextFamilyId, name: 'Outro item sintético',
          sku: 'TSP001-EDIT', defaultValueCents: 100, stockUnits: 0, stockLowThreshold: 0 }
      });
      assert.strictEqual(duplicate.statusCode, 409);
      assert.deepEqual(duplicate.json(), { error: { code: 'duplicate_sku', message: 'SKU já cadastrado nesta organização' } });
    });

    it('aceita ajuste negativo de estoque (redução)', async () => {
      const res = await instance.inject({
        method: 'POST',
        url: `/api/products/${stockProductId}/stock-adjustment`,
        cookies: { ds_session: token },
        payload: { quantityChange: -15, reason: 'Venda teste' }
      });
      assert.strictEqual(res.statusCode, 201);
      const data = JSON.parse(res.body);
      assert.strictEqual(data.newStock, 85);
    });

    it('rejeita ajuste que resultaria em saldo negativo', async () => {
      const res = await instance.inject({
        method: 'POST',
        url: `/api/products/${stockProductId}/stock-adjustment`,
        cookies: { ds_session: token },
        payload: { quantityChange: -100, reason: 'Deve falhar' }
      });
      assert.strictEqual(res.statusCode, 400);
      const data = res.json() as any;
      assert.strictEqual(data.error.code, 'validation_error');
      assert(data.error.message.includes('Estoque insuficiente'));
    });

    it('registra balance_after em movimentação', async () => {
      // Fazer ajuste e verificar que balance_after foi registrado
      const res = await instance.inject({
        method: 'POST',
        url: `/api/products/${stockProductId}/stock-adjustment`,
        cookies: { ds_session: token },
        payload: { quantityChange: 10, reason: 'Recebimento' }
      });
      assert.strictEqual(res.statusCode, 201);
      const data = res.json() as any;
      assert.strictEqual(data.newStock, 95);

      // Verificar no banco que balance_after está preenchido
      const client = await pool.connect();
      try {
        const movRes = await client.query(
          'SELECT balance_after FROM product_stock_movements WHERE product_id = $1 AND organization_id = $2 ORDER BY created_at DESC LIMIT 1',
          [stockProductId, orgId]
        );
        assert.ok(movRes.rows[0]);
        assert.strictEqual(movRes.rows[0].balance_after, 95);
      } finally {
        client.release();
      }
    });

    it('trata concorrência com FOR UPDATE', async () => {
      // Simular duas requisições simultâneas
      const promises = [
        instance.inject({
          method: 'POST',
          url: `/api/products/${stockProductId}/stock-adjustment`,
          cookies: { ds_session: token },
          payload: { quantityChange: -10, reason: 'Concorrência 1' }
        }),
        instance.inject({
          method: 'POST',
          url: `/api/products/${stockProductId}/stock-adjustment`,
          cookies: { ds_session: token },
          payload: { quantityChange: -10, reason: 'Concorrência 2' }
        })
      ];

      const results = await Promise.all(promises);
      assert.ok(results.some(r => r.statusCode === 201));
      // Ambas devem ser aceitas (ou uma pode falhar se não houver estoque)
      const successes = results.filter(r => r.statusCode === 201);
      assert.ok(successes.length > 0);
    });
  });

  describe('PRD-04 · Simulador Price com juros corretos', () => {
    it('calcula parcelas sem juros corretamente', async () => {
      const res = await instance.inject({
        method: 'POST',
        url: '/api/products/payment-simulator',
        cookies: { ds_session: token },
        payload: {
          totalCents: 10000,
          parcels: 3,
          monthlyInterestPercent: 0,
          ratePercent: 0
        }
      });
      assert.strictEqual(res.statusCode, 200);
      const data = JSON.parse(res.body);
      assert.strictEqual(data.installments.length, 3);

      // Sem juros: cada parcela deve ter interest = 0
      data.installments.forEach((inst: any) => {
        assert.strictEqual(inst.interest, 0);
      });

      // Total final deve ser igual ao total original
      assert.strictEqual(data.totalFinalCents, 10000);
    });

    it('calcula juros compostos com amortização Price', async () => {
      const res = await instance.inject({
        method: 'POST',
        url: '/api/products/payment-simulator',
        cookies: { ds_session: token },
        payload: {
          totalCents: 10000,
          parcels: 12,
          monthlyInterestPercent: 2.5,
          ratePercent: 0
        }
      });
      assert.strictEqual(res.statusCode, 200);
      const data = JSON.parse(res.body);
      assert.strictEqual(data.installments.length, 12);

      // Com juros: cada parcela deve ter interest > 0 (exceto últimas que podem ser 0)
      let hasInterest = false;
      data.installments.forEach((inst: any, idx: number) => {
        assert.ok(inst.total > 0);
        assert.ok(inst.principal > 0);
        if (inst.interest > 0) hasInterest = true;
      });
      assert.strictEqual(hasInterest, true);

      // Total final deve ser maior que o original (por causa dos juros)
      assert.ok(data.totalFinalCents > 10000);
    });

    it('fecha centavos na última parcela', async () => {
      const res = await instance.inject({
        method: 'POST',
        url: '/api/products/payment-simulator',
        cookies: { ds_session: token },
        payload: {
          totalCents: 12345,
          parcels: 7,
          monthlyInterestPercent: 1.8,
          ratePercent: 2
        }
      });
      assert.strictEqual(res.statusCode, 200);
      const data = JSON.parse(res.body);

      // Verificar que a soma das parcelas bate com o total final
      const sum = data.installments.reduce((acc: number, inst: any) => acc + inst.total, 0);
      assert.strictEqual(sum, data.totalFinalCents);
    });
  });

  describe('PRD-03 · defaultValueCents sempre aparece', () => {
    it('inclui defaultValueCents em GET /api/products', async () => {
      const res = await instance.inject({
        method: 'GET',
        url: '/api/products',
        cookies: { ds_session: token }
      });
      assert.strictEqual(res.statusCode, 200);
      const data = JSON.parse(res.body);
      data.items.forEach((item: any) => {
        assert.ok('defaultValueCents' in item);
        assert.strictEqual(typeof item.defaultValueCents, 'number');
      });
    });

    it('inclui defaultValueCents em POST /api/products', async () => {
      const res = await instance.inject({
        method: 'POST',
        url: '/api/products',
        cookies: { ds_session: token },
        payload: {
          type: 'product',
          categoryId,
          familyId,
          name: 'Product Default Value Test',
          sku: 'PDV001',
          defaultValueCents: 25000,
          stockUnits: 50,
          stockLowThreshold: 0
        }
      });
      assert.strictEqual(res.statusCode, 201);
      const data = JSON.parse(res.body);
      assert.strictEqual(data.defaultValueCents, 25000);
    });
  });

  describe('PRD-04 · capacityUnits pode ser null para serviços', () => {
    it('cria serviço com capacidade ilimitada (null)', async () => {
      const res = await instance.inject({
        method: 'POST',
        url: '/api/products',
        cookies: { ds_session: token },
        payload: {
          type: 'service',
          categoryId,
          familyId,
          name: 'Unlimited Service',
          sku: 'TSU001',
          defaultValueCents: 15000,
          capacityUnits: null
        }
      });
      assert.strictEqual(res.statusCode, 201);
      const data = JSON.parse(res.body);
      assert.strictEqual(data.capacityUnits, null);
    });

    it('cria serviço com capacidade limitada', async () => {
      const res = await instance.inject({
        method: 'POST',
        url: '/api/products',
        cookies: { ds_session: token },
        payload: {
          type: 'service',
          categoryId,
          familyId,
          name: 'Limited Service',
          sku: 'TSL001',
          defaultValueCents: 20000,
          capacityUnits: 10
        }
      });
      assert.strictEqual(res.statusCode, 201);
      const data = JSON.parse(res.body);
      assert.strictEqual(data.capacityUnits, 10);
    });
  });

  describe('PRD-02 · Validação de filtros', () => {
    it('rejeita tipo inválido no filtro', async () => {
      const res = await instance.inject({
        method: 'GET',
        url: '/api/products?type=invalid',
        cookies: { ds_session: token }
      });
      assert.strictEqual(res.statusCode, 400);
      const data = JSON.parse(res.body);
      assert.strictEqual(data.error.code, 'validation_error');
    });

    it('rejeita status inválido no filtro', async () => {
      const res = await instance.inject({
        method: 'GET',
        url: '/api/products?status=unknown',
        cookies: { ds_session: token }
      });
      assert.strictEqual(res.statusCode, 400);
      const data = JSON.parse(res.body);
      assert.strictEqual(data.error.code, 'validation_error');
    });

    it('aceita filtros válidos', async () => {
      const res = await instance.inject({
        method: 'GET',
        url: '/api/products?type=product&status=active',
        cookies: { ds_session: token }
      });
      assert.strictEqual(res.statusCode, 200);
    });
  });

  describe('PRD-Export · CSV tenant-scoped e sensível por permissão', () => {
    it('exporta os filtros solicitados, neutraliza fórmulas e exclui custo sem grant', async () => {
      const sku = `CSV-EXP-${Date.now()}`;
      const created = await instance.inject({
        method: 'POST', url: '/api/products', cookies: { ds_session: token },
        payload: {
          type: 'product', categoryId, familyId, name: '=2+2', sku,
          description: '  @SUM(1,1)', defaultValueCents: 12345, costCents: 4321,
        },
      });
      assert.equal(created.statusCode, 201);

      const denied = await instance.inject({ method: 'GET', url: '/api/products/export.csv' });
      assert.equal(denied.statusCode, 401);

      const withoutCost = await instance.inject({
        method: 'GET', url: `/api/products/export.csv?type=product&categoryId=${categoryId}&familyId=${familyId}&search=${encodeURIComponent(sku)}&status=active`,
        cookies: { ds_session: catalogExporterToken },
      });
      assert.equal(withoutCost.statusCode, 200);
      assert.match(withoutCost.headers['content-type'] || '', /text\/csv/i);
      assert.match(withoutCost.headers['content-disposition'] || '', /attachment; filename="doctorsale-produtos-/);
      assert.equal(withoutCost.headers['x-exported-count'], '1');
      assert.match(withoutCost.body, /'\=2\+2/);
      assert.match(withoutCost.body, /'@SUM/);
      assert.doesNotMatch(withoutCost.body, /Custo \(centavos\)|"4321"/);

      const withCost = await instance.inject({
        method: 'GET', url: `/api/products/export.csv?search=${encodeURIComponent(sku)}`,
        cookies: { ds_session: token },
      });
      assert.equal(withCost.statusCode, 200);
      assert.match(withCost.body, /Custo \(centavos\)/);
      assert.match(withCost.body, /4321/);
    });
  });

  describe('PRD-Import · CSV create-only e tenant-scoped', () => {
    it('pré-valida o arquivo, ignora custo/estoque exportados e cria o item somente após confirmação', async () => {
      const sku = `CSV-IMP-${Date.now()}`;
      const csv = [
        'Tipo,SKU,Nome,Descrição,Categoria,Família,Valor padrão (centavos),Ativo,Criado em,Custo (centavos),Estoque (unidades),Capacidade (vagas)',
        `product,${sku},"'=2+2","Descrição, ""com aspas""",Test Category,Test Family,12345,Não,2026-01-01,999,77,55`,
      ].join('\r\n');
      const denied = await instance.inject({
        method: 'POST', url: '/api/products/import.csv?preview=true', payload: { csv }, cookies: { ds_session: catalogExporterToken },
      });
      assert.equal(denied.statusCode, 403);

      const preview = await instance.inject({
        method: 'POST', url: '/api/products/import.csv?preview=true', payload: { csv }, cookies: { ds_session: token },
      });
      assert.equal(preview.statusCode, 200, preview.body);
      assert.deepEqual(preview.json(), { count: 1, preview: true });
      assert.equal((await pool.query('SELECT count(*)::integer AS n FROM products WHERE organization_id = $1 AND sku = $2', [orgId, sku])).rows[0].n, 0);

      const committed = await instance.inject({
        method: 'POST', url: '/api/products/import.csv', payload: { csv }, cookies: { ds_session: token },
      });
      assert.equal(committed.statusCode, 201, committed.body);
      assert.deepEqual(committed.json(), { count: 1, preview: false });
      const stored = (await pool.query('SELECT name, description, default_value_cents, cost_cents, stock_units, stock_initialized, active FROM products WHERE organization_id = $1 AND sku = $2', [orgId, sku])).rows[0];
      assert.equal(stored.name, '=2+2');
      assert.equal(stored.description, 'Descrição, "com aspas"');
      assert.equal(stored.default_value_cents, 12345);
      assert.equal(stored.cost_cents, null);
      assert.equal(stored.stock_units, null);
      assert.equal(stored.stock_initialized, false);
      assert.equal(stored.active, true);
    });

    it('recusa duplicidade e não grava nenhuma linha do arquivo', async () => {
      const duplicateSku = `CSV-DUP-${Date.now()}`;
      const newSku = `CSV-NEW-${Date.now()}`;
      const create = await instance.inject({
        method: 'POST', url: '/api/products', cookies: { ds_session: token },
        payload: { type: 'product', categoryId, familyId, name: 'Existing item', sku: duplicateSku, defaultValueCents: 1 },
      });
      assert.equal(create.statusCode, 201);
      const row = (sku: string, name: string) => `product,${sku},${name},,Test Category,Test Family,100`;
      const csv = ['Tipo,SKU,Nome,Descrição,Categoria,Família,Valor padrão (centavos)', row(newSku, 'New item'), row(duplicateSku, 'Duplicate item')].join('\n');
      const res = await instance.inject({
        method: 'POST', url: '/api/products/import.csv', payload: { csv }, cookies: { ds_session: token },
      });
      assert.equal(res.statusCode, 409);
      assert.equal((await pool.query('SELECT count(*)::integer AS n FROM products WHERE organization_id = $1 AND sku = $2', [orgId, newSku])).rows[0].n, 0);
    });
  });

  describe('PRD-06 · Cross-selling de itens', () => {
    before(async () => {
      // Criar dois produtos para cross-selling
      const prod1Res = await instance.inject({
        method: 'POST',
        url: '/api/products',
        cookies: { ds_session: token },
        payload: {
          type: 'product',
          categoryId,
          familyId,
          name: 'Product A',
          sku: 'PA',
          defaultValueCents: 10000,
          stockUnits: 50,
          stockLowThreshold: 0
        }
      });
      const prod1 = JSON.parse(prod1Res.body);

      const prod2Res = await instance.inject({
        method: 'POST',
        url: '/api/products',
        cookies: { ds_session: token },
        payload: {
          type: 'product',
          categoryId,
          familyId,
          name: 'Product B',
          sku: 'PB',
          defaultValueCents: 15000,
          stockUnits: 30,
          stockLowThreshold: 0
        }
      });
      const prod2 = JSON.parse(prod2Res.body);

      crossSellSourceId = prod1.id;
      crossSellTargetId = prod2.id;
    });

    it('adiciona cross-selling entre itens', async () => {
      const res = await instance.inject({
        method: 'POST',
        url: `/api/products/${crossSellSourceId}/cross-selling`,
        cookies: { ds_session: token },
        payload: { targetProductId: crossSellTargetId, displayOrder: 0 }
      });
      assert.strictEqual(res.statusCode, 201);
      const data = JSON.parse(res.body);
      assert.strictEqual(data.sourceProductId, crossSellSourceId);
      assert.strictEqual(data.targetProductId, crossSellTargetId);
    });

    it('lista cross-selling de um produto', async () => {
      const res = await instance.inject({
        method: 'GET',
        url: `/api/products/${crossSellSourceId}/cross-selling`,
        cookies: { ds_session: token }
      });
      assert.strictEqual(res.statusCode, 200);
      const data = JSON.parse(res.body);
      assert.ok(data.items.length > 0);
      assert.ok('name' in data.items[0].product);
    });

    it('rejeita autopromoção (produto com si mesmo)', async () => {
      const res = await instance.inject({
        method: 'POST',
        url: `/api/products/${crossSellSourceId}/cross-selling`,
        cookies: { ds_session: token },
        payload: { targetProductId: crossSellSourceId, displayOrder: 0 }
      });
      assert.strictEqual(res.statusCode, 400);
      const data = JSON.parse(res.body);
      assert.strictEqual(data.error.code, 'validation_error');
      assert.ok(data.error.message.includes('não pode fazer cross-selling com ele mesmo'));
    });

    it('atualiza ordem de cross-selling', async () => {
      // Primeiro, obter o ID do cross-selling
      const listRes = await instance.inject({
        method: 'GET',
        url: `/api/products/${crossSellSourceId}/cross-selling`,
        cookies: { ds_session: token }
      });
      const listData = JSON.parse(listRes.body);
      const crossSellId = listData.items[0].id;

      const res = await instance.inject({
        method: 'PUT',
        url: `/api/products/cross-selling/${crossSellId}`,
        cookies: { ds_session: token },
        payload: { displayOrder: 5 }
      });
      assert.strictEqual(res.statusCode, 200);
      const data = JSON.parse(res.body);
      assert.strictEqual(data.displayOrder, 5);
    });

    it('remove cross-selling', async () => {
      const listRes = await instance.inject({
        method: 'GET',
        url: `/api/products/${crossSellSourceId}/cross-selling`,
        cookies: { ds_session: token }
      });
      const listData = JSON.parse(listRes.body);
      const crossSellId = listData.items[0].id;

      const res = await instance.inject({
        method: 'DELETE',
        url: `/api/products/cross-selling/${crossSellId}`,
        cookies: { ds_session: token }
      });
      assert.strictEqual(res.statusCode, 204);
    });

    it('rejeita cross-selling com origem inativa e não lista sugestões dela', async () => {
      const inactivate = await instance.inject({
        method: 'PATCH', url: `/api/products/${crossSellSourceId}/status`,
        cookies: { ds_session: token }, payload: { active: false }
      });
      assert.strictEqual(inactivate.statusCode, 200);

      const add = await instance.inject({
        method: 'POST', url: `/api/products/${crossSellSourceId}/cross-selling`,
        cookies: { ds_session: token }, payload: { targetProductId: crossSellTargetId, displayOrder: 0 }
      });
      assert.strictEqual(add.statusCode, 400);
      assert.strictEqual(JSON.parse(add.body).error.code, 'inactive_product');

      const list = await instance.inject({
        method: 'GET', url: `/api/products/${crossSellSourceId}/cross-selling`, cookies: { ds_session: token }
      });
      assert.deepEqual(JSON.parse(list.body).items, []);

      const reactivate = await instance.inject({
        method: 'PATCH', url: `/api/products/${crossSellSourceId}/status`,
        cookies: { ds_session: token }, payload: { active: true }
      });
      assert.strictEqual(reactivate.statusCode, 200);
    });

    it('mantém isolamento entre organizações na leitura e escrita', async () => {
      const read = await instance.inject({
        method: 'GET', url: `/api/products/${crossSellSourceId}/cross-selling`, cookies: { ds_session: otherOrgToken }
      });
      assert.strictEqual(read.statusCode, 404);
      const add = await instance.inject({
        method: 'POST', url: `/api/products/${crossSellSourceId}/cross-selling`, cookies: { ds_session: otherOrgToken },
        payload: { targetProductId: crossSellTargetId, displayOrder: 0 }
      });
      assert.strictEqual(add.statusCode, 404);
    });

    it('rejeita cross-selling com destino inativo e não lista esse destino', async () => {
      const add = await instance.inject({
        method: 'POST', url: `/api/products/${crossSellSourceId}/cross-selling`,
        cookies: { ds_session: token }, payload: { targetProductId: crossSellTargetId, displayOrder: 0 }
      });
      assert.strictEqual(add.statusCode, 201);

      const inactivate = await instance.inject({
        method: 'PATCH', url: `/api/products/${crossSellTargetId}/status`,
        cookies: { ds_session: token }, payload: { active: false }
      });
      assert.strictEqual(inactivate.statusCode, 200);

      const duplicateInactive = await instance.inject({
        method: 'POST', url: `/api/products/${crossSellSourceId}/cross-selling`,
        cookies: { ds_session: token }, payload: { targetProductId: crossSellTargetId, displayOrder: 1 }
      });
      assert.strictEqual(duplicateInactive.statusCode, 400);
      assert.strictEqual(JSON.parse(duplicateInactive.body).error.code, 'inactive_product');

      const list = await instance.inject({
        method: 'GET', url: `/api/products/${crossSellSourceId}/cross-selling`, cookies: { ds_session: token }
      });
      assert.deepEqual(JSON.parse(list.body).items, []);

      const reactivate = await instance.inject({
        method: 'PATCH', url: `/api/products/${crossSellTargetId}/status`,
        cookies: { ds_session: token }, payload: { active: true }
      });
      assert.strictEqual(reactivate.statusCode, 200);
      const remove = await instance.inject({
        method: 'DELETE', url: `/api/products/cross-selling/${JSON.parse(add.body).id}`, cookies: { ds_session: token }
      });
      assert.strictEqual(remove.statusCode, 204);
    });
  });
});
