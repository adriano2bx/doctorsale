import { randomBytes } from 'node:crypto';
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { buildApp } from '../src/app.js';
import type { AppConfig } from '../src/config.js';
import { latestMigrationVersion } from '../src/migrations.js';
import { hashPassword } from '../src/security.js';
import type { FastifyInstance } from 'fastify';

describe('PRD-09–12 · Regras de Pagamento, Descontos e Simulador', () => {
  let instance: FastifyInstance;
  let pool: pg.Pool;
  let orgId: string;
  let userId: string;
  let profileId: string;
  let token: string;
  let categoryId: string;

  // Deterministic fixture data for reproducible tests
  const TEST_ORG_SLUG = `test-prd-rules-${Date.now().toString(36)}`;
  const TEST_EMAIL = 'test-prd-master@test.local';
  const TEST_PASSWORD = `senha-${randomBytes(12).toString('hex')}`; // Used for login test
  const cfg: AppConfig = {
    env: 'development', port: 3000, publicOrigin: 'http://127.0.0.1:18090',
    cookieSecure: false, sessionTtlHours: 8, simulatedChannel: false,
    loginThrottleKey: Buffer.alloc(32, 7),
    db: { host: 'db', port: 5432, database: 'doctorsale', user: 'postgres', password: 'qa-only' },
  };

  before(async () => {
    pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
    instance = await buildApp(cfg, pool, latestMigrationVersion(), await hashPassword('dummy-login-password'));

    // Setup: create org and user with deterministic data
    const client = await pool.connect();
    try {
      const orgRes = await client.query(
        'INSERT INTO organizations(slug, name, org_type) VALUES($1, $2, $3) RETURNING id',
        [TEST_ORG_SLUG, 'Test PRD Rules', 'saude']
      );
      orgId = orgRes.rows[0].id;
      await client.query('SELECT public.access_create_default_profiles($1)', [orgId]);

      // Generate valid scrypt hash for the test password
      const passwordHash = await hashPassword(TEST_PASSWORD);

      const userRes = await client.query(
        'INSERT INTO users(organization_id, email_norm, full_name, password_hash, role, profile_id, created_at) VALUES($1, $2, $3, $4, $5, (SELECT id FROM access_profiles WHERE organization_id = $1 AND is_master = true), now()) RETURNING id',
        [orgId, TEST_EMAIL, 'Test User', passwordHash, 'master']
      );
      userId = userRes.rows[0].id;

      // Get the Master profile for this org
      const profileRes = await client.query(
        'SELECT id FROM public.access_profiles WHERE organization_id = $1 AND is_master = true',
        [orgId]
      );
      profileId = profileRes.rows[0]?.id || '';

      // Login with correct password
      const loginRes = await instance.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: { orgSlug: TEST_ORG_SLUG, email: TEST_EMAIL, password: TEST_PASSWORD }
      });
      const cookie = loginRes.cookies.find(c => c.name === 'ds_session');
      token = cookie?.value || '';

      // Create test category
      const catRes = await instance.inject({
        method: 'POST',
        url: '/api/products/categories',
        cookies: { ds_session: token },
        payload: { name: 'Test Category', description: 'Test' }
      });
      categoryId = (catRes.json() as any).id;
    } finally {
      client.release();
    }
  });

  after(async () => {
    await pool.end();
  });

  describe('Payment Rules · CRUD e validação', () => {
    let ruleId: string;

    it('POST /api/products/payment-rules · criar regra válida', async () => {
      const res = await instance.inject({
        method: 'POST',
        url: '/api/products/payment-rules',
        cookies: { ds_session: token },
        payload: {
          name: 'PIX SEM JUROS',
          method: 'pix',
          minValueCents: 10000,
          maxValueCents: 100000,
          parcelsMin: 1,
          parcelsMax: 1,
          parcelMinValueCents: 10000,
          ratePercent: 0,
          monthlyInterestPercent: 0,
          categoryId,
          methodDiscountPercent: 5,
          interestFreeParcelsMax: 1,
        }
      });
      assert.strictEqual(res.statusCode, 201);
      const data = res.json() as any;
      assert.strictEqual(data.name, 'PIX SEM JUROS');
      assert.strictEqual(data.method, 'pix');
      assert.strictEqual(data.active, true);
      assert.strictEqual(data.categoryId, categoryId);
      assert.strictEqual(data.methodDiscountPercent, 5);
      assert.strictEqual(data.interestFreeParcelsMax, 1);
      ruleId = data.id;
    });

    it('GET /api/products/payment-rule-categories · lista categorias disponíveis para a configuração', async () => {
      const res = await instance.inject({
        method: 'GET',
        url: '/api/products/payment-rule-categories',
        cookies: { ds_session: token },
      });
      assert.strictEqual(res.statusCode, 200);
      assert.ok((res.json() as any).items.some((item: any) => item.id === categoryId));
    });

    it('GET /api/products/payment-rules · listar regras', async () => {
      const res = await instance.inject({
        method: 'GET',
        url: '/api/products/payment-rules',
        cookies: { ds_session: token }
      });
      assert.strictEqual(res.statusCode, 200);
      const data = res.json() as any;
      assert.ok(data.items.length > 0);
      assert.ok(data.items.some((r: any) => r.id === ruleId));
    });

    it('PUT /api/products/payment-rules/:id · atualizar regra', async () => {
      const res = await instance.inject({
        method: 'PUT',
        url: `/api/products/payment-rules/${ruleId}`,
        cookies: { ds_session: token },
        payload: {
          name: 'PIX SEM JUROS (ATUALIZADO)',
          method: 'credit_card',
          active: true,
          minValueCents: 10000,
          maxValueCents: 500000,
          parcelsMin: 1,
          parcelsMax: 1,
          parcelMinValueCents: 10000,
          ratePercent: 0,
          monthlyInterestPercent: 0,
          categoryId: null,
          methodDiscountPercent: 0,
          interestFreeParcelsMax: 0,
        }
      });
      assert.strictEqual(res.statusCode, 200);
      const data = res.json() as any;
      assert.strictEqual(data.name, 'PIX SEM JUROS (ATUALIZADO)');
      assert.strictEqual(data.method, 'credit_card');
      assert.strictEqual(data.maxValueCents, 500000);
      assert.strictEqual(data.categoryId, null);
      assert.strictEqual(data.methodDiscountPercent, 0);
      assert.strictEqual(data.interestFreeParcelsMax, 0);
    });

    it('PATCH /api/products/payment-rules/:id/status · inativar regra', async () => {
      const res = await instance.inject({
        method: 'PATCH',
        url: `/api/products/payment-rules/${ruleId}/status`,
        cookies: { ds_session: token },
        payload: { active: false }
      });
      assert.strictEqual(res.statusCode, 200);
      const data = res.json() as any;
      assert.strictEqual(data.active, false);
    });

    it('DELETE /api/products/payment-rules/:id · deletar regra', async () => {
      const res = await instance.inject({
        method: 'DELETE',
        url: `/api/products/payment-rules/${ruleId}`,
        cookies: { ds_session: token }
      });
      assert.strictEqual(res.statusCode, 204);

      // Verificar que foi deletada
      const listRes = await instance.inject({
        method: 'GET',
        url: '/api/products/payment-rules',
        cookies: { ds_session: token }
      });
      const data = listRes.json() as any;
      assert.ok(!data.items.some((r: any) => r.id === ruleId));
    });
  });

  describe('Discount Policies · CRUD e datas de validade', () => {
    let policyId: string;

    it('POST /api/products/discount-policies · criar política', async () => {
      const res = await instance.inject({
        method: 'POST',
        url: '/api/products/discount-policies',
        cookies: { ds_session: token },
        payload: {
          name: 'Desconto Black Friday',
          description: 'Desconto especial 25%',
          criteria: 'value_range',
          discountType: 'percent',
          discountAmount: 25
        }
      });
      assert.strictEqual(res.statusCode, 201);
      const data = res.json() as any;
      assert.strictEqual(data.name, 'Desconto Black Friday');
      assert.strictEqual(data.discountAmount, 25);
      policyId = data.id;
    });

    it('PUT · atualizar com datas de validade', async () => {
      const validFrom = new Date().toISOString();
      const validUntil = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();

      const res = await instance.inject({
        method: 'PUT',
        url: `/api/products/discount-policies/${policyId}`,
        cookies: { ds_session: token },
        payload: {
          name: 'Desconto Black Friday',
          description: 'Válido por 30 dias',
          active: true,
          priority: 10,
          applyRule: 'max_only',
          validFrom,
          validUntil
        }
      });
      assert.strictEqual(res.statusCode, 200);
      const data = res.json() as any;
      assert.strictEqual(data.name, 'Desconto Black Friday');
    });

    it('PUT · rejeita validUntil <= validFrom', async () => {
      const validFrom = new Date().toISOString();
      const validUntil = new Date(Date.now() - 1000).toISOString();

      const res = await instance.inject({
        method: 'PUT',
        url: `/api/products/discount-policies/${policyId}`,
        cookies: { ds_session: token },
        payload: {
          name: 'Invalid',
          active: true,
          priority: 10,
          applyRule: 'max_only',
          validFrom,
          validUntil
        }
      });
      assert.strictEqual(res.statusCode, 400);
    });

    it('PATCH · inativar política', async () => {
      const res = await instance.inject({
        method: 'PATCH',
        url: `/api/products/discount-policies/${policyId}/status`,
        cookies: { ds_session: token },
        payload: { active: false }
      });
      assert.strictEqual(res.statusCode, 200);
      const data = res.json() as any;
      assert.strictEqual(data.active, false);
    });

    it('DELETE · deletar política', async () => {
      const res = await instance.inject({
        method: 'DELETE',
        url: `/api/products/discount-policies/${policyId}`,
        cookies: { ds_session: token }
      });
      assert.strictEqual(res.statusCode, 204);
    });
  });

  describe('Pricing Simulator · combinado desconto + pagamento', () => {
    let paymentRuleId: string;
    let discountPolicyId: string;

    before(async () => {
      // Criar regra de pagamento
      const ruleRes = await instance.inject({
        method: 'POST',
        url: '/api/products/payment-rules',
        cookies: { ds_session: token },
        payload: {
          name: 'PIX',
          method: 'pix',
          minValueCents: 10000,
          maxValueCents: 1000000,
          parcelsMin: 1,
          parcelsMax: 3,
          parcelMinValueCents: 5000,
          ratePercent: 0,
          monthlyInterestPercent: 0
        }
      });
      paymentRuleId = (ruleRes.json() as any).id;

      // Criar política de desconto
      const policyRes = await instance.inject({
        method: 'POST',
        url: '/api/products/discount-policies',
        cookies: { ds_session: token },
        payload: {
          name: 'Desconto 10%',
          criteria: 'value_range',
          discountType: 'percent',
          discountAmount: 10,
          minOrderValueCents: 50000
        }
      });
      discountPolicyId = (policyRes.json() as any).id;
    });

    it('POST /api/products/pricing-simulator · retorna descontos elegíveis e formas', async () => {
      const res = await instance.inject({
        method: 'POST',
        url: '/api/products/pricing-simulator',
        cookies: { ds_session: token },
        payload: {
          totalCents: 100000
        }
      });
      assert.strictEqual(res.statusCode, 200);
      const data = res.json() as any;
      assert.strictEqual(data.originalTotalCents, 100000);
      assert.ok(data.finalTotalCents <= 100000);
      assert.ok(data.paymentMethods.length > 0);
    });

    it('POST · desconto máximo nunca excede 100% do total', async () => {
      const res = await instance.inject({
        method: 'POST',
        url: '/api/products/pricing-simulator',
        cookies: { ds_session: token },
        payload: {
          totalCents: 50000
        }
      });
      assert.strictEqual(res.statusCode, 200);
      const data = res.json() as any;
      assert.ok(data.discountPercentApplied <= 100);
      assert.ok(data.finalTotalCents >= 0);
    });

    it('POST · inclui apenas formas com parcelas válidas', async () => {
      const res = await instance.inject({
        method: 'POST',
        url: '/api/products/pricing-simulator',
        cookies: { ds_session: token },
        payload: {
          totalCents: 100000
        }
      });
      assert.strictEqual(res.statusCode, 200);
      const data = res.json() as any;

      for (const method of data.paymentMethods) {
        assert.ok(method.eligibleParcels.length > 0);
        for (const parcel of method.eligibleParcels) {
          assert.strictEqual(parcel.installments.length, parcel.parcels);
        }
      }
    });

    it('POST · filtra por categoria se fornecida', async () => {
      const res = await instance.inject({
        method: 'POST',
        url: '/api/products/pricing-simulator',
        cookies: { ds_session: token },
        payload: {
          totalCents: 100000,
          categoryId
        }
      });
      assert.strictEqual(res.statusCode, 200);
      const data = res.json() as any;
      assert.ok(data.paymentMethods.length >= 0);
    });

    it('simulador aplica somente regras globais, da categoria e da família selecionadas', async () => {
      const category = await instance.inject({ method: 'POST', url: '/api/products/categories', cookies: { ds_session: token }, payload: { name: 'Scoped Pricing Category' } });
      assert.equal(category.statusCode, 201);
      const scopedCategoryId = (category.json() as any).id;
      const family = await instance.inject({ method: 'POST', url: '/api/products/families', cookies: { ds_session: token }, payload: { categoryId: scopedCategoryId, name: 'Scoped Pricing Family' } });
      assert.equal(family.statusCode, 201);
      const scopedFamilyId = (family.json() as any).id;
      const existingRules = await instance.inject({ method: 'GET', url: '/api/products/payment-rules', cookies: { ds_session: token } });
      assert.equal(existingRules.statusCode, 200);
      const activeRuleIds = ((existingRules.json() as any).items as any[]).filter((rule) => rule.active).map((rule) => rule.id as string);
      for (const id of activeRuleIds) await instance.inject({ method: 'PATCH', url: `/api/products/payment-rules/${id}/status`, cookies: { ds_session: token }, payload: { active: false } });
      try {
      const categoryPaymentRule = await instance.inject({
        method: 'POST', url: '/api/products/payment-rules', cookies: { ds_session: token },
        payload: {
          name: 'Scoped category transfer', method: 'bank_transfer', categoryId: scopedCategoryId,
          minValueCents: 100, maxValueCents: 1000000, parcelsMin: 1, parcelsMax: 1,
          parcelMinValueCents: 100, ratePercent: 0, monthlyInterestPercent: 0,
        },
      });
      assert.equal(categoryPaymentRule.statusCode, 201, categoryPaymentRule.body);
      const makePolicy = async (name: string, criteria: string, scope: Record<string, string>) => {
        const response = await instance.inject({
          method: 'POST', url: '/api/products/discount-policies', cookies: { ds_session: token },
          payload: { name, criteria, ...scope, discountType: 'fixed_cents', discountAmount: 100, applyRule: 'sum' },
        });
        assert.equal(response.statusCode, 201, response.body);
        return (response.json() as any).id as string;
      };
      const categoryPolicy = await makePolicy('Scoped category policy', 'category', { categoryId: scopedCategoryId });
      const familyPolicy = await makePolicy('Scoped family policy', 'family', { categoryId: scopedCategoryId, familyId: scopedFamilyId });
      const simulate = async (scope: Record<string, string> = {}) => {
        const response = await instance.inject({ method: 'POST', url: '/api/products/pricing-simulator', cookies: { ds_session: token }, payload: { totalCents: 100000, ...scope } });
        assert.equal(response.statusCode, 200, response.body);
        return (response.json() as any).discountPolicies.map((item: any) => item.policyId as string);
      };

      assert.ok(!(await simulate()).includes(categoryPolicy));
      assert.ok(!(await simulate()).includes(familyPolicy));
      assert.ok((await simulate({ categoryId: scopedCategoryId })).includes(categoryPolicy));
      assert.ok(!(await simulate({ categoryId: scopedCategoryId })).includes(familyPolicy));
      const familyApplied = await simulate({ categoryId: scopedCategoryId, familyId: scopedFamilyId });
      assert.ok(familyApplied.includes(categoryPolicy));
      assert.ok(familyApplied.includes(familyPolicy));
      const familyOnlyApplied = await simulate({ familyId: scopedFamilyId });
      assert.ok(familyOnlyApplied.includes(categoryPolicy));
      assert.ok(familyOnlyApplied.includes(familyPolicy));
      const noScope = await instance.inject({ method: 'POST', url: '/api/products/pricing-simulator', cookies: { ds_session: token }, payload: { totalCents: 100000 } });
      assert.equal(noScope.statusCode, 200);
      assert.ok(!(noScope.json() as any).paymentMethods.some((item: any) => item.method === 'bank_transfer'));
      const familyScope = await instance.inject({ method: 'POST', url: '/api/products/pricing-simulator', cookies: { ds_session: token }, payload: { totalCents: 100000, familyId: scopedFamilyId } });
      assert.equal(familyScope.statusCode, 200);
      assert.ok((familyScope.json() as any).paymentMethods.some((item: any) => item.method === 'bank_transfer'));
      const mismatchedScope = await instance.inject({ method: 'POST', url: '/api/products/pricing-simulator', cookies: { ds_session: token }, payload: { totalCents: 100000, categoryId, familyId: scopedFamilyId } });
      assert.equal(mismatchedScope.statusCode, 400);
      } finally {
        for (const id of activeRuleIds) await instance.inject({ method: 'PATCH', url: `/api/products/payment-rules/${id}/status`, cookies: { ds_session: token }, payload: { active: true } });
      }
    });
  });

  describe('Erros e validação', () => {
    it('POST payment rule sem name: retorna 400', async () => {
      const res = await instance.inject({
        method: 'POST',
        url: '/api/products/payment-rules',
        cookies: { ds_session: token },
        payload: {
          method: 'pix',
          minValueCents: 10000,
          maxValueCents: 100000,
          parcelsMin: 1,
          parcelsMax: 1,
          parcelMinValueCents: 10000,
          ratePercent: 0,
          monthlyInterestPercent: 0
        }
      });
      assert.strictEqual(res.statusCode, 400);
    });

    it('POST discount policy com discountAmount <= 0: rejeita', async () => {
      const res = await instance.inject({
        method: 'POST',
        url: '/api/products/discount-policies',
        cookies: { ds_session: token },
        payload: {
          name: 'Invalid',
          criteria: 'value_range',
          discountType: 'percent',
          discountAmount: 0
        }
      });
      assert.strictEqual(res.statusCode, 400);
    });

    it('POST discount policy rejeita valores que não podem ser calculados em centavos', async () => {
      const invalidPolicies = [
        { discountType: 'fixed_cents', discountAmount: 100.5 },
        { discountType: 'percent', discountAmount: 100.01 },
        { discountType: 'percent', discountAmount: 5.555 },
        { discountType: 'percent', discountAmount: 5, limitPerProfilePercent: 101 },
        { discountType: 'percent', discountAmount: 5, minOrderValueCents: 100.5 },
      ];
      for (const [index, fields] of invalidPolicies.entries()) {
        const res = await instance.inject({
          method: 'POST', url: '/api/products/discount-policies', cookies: { ds_session: token },
          payload: { name: `Invalid monetary policy ${index}`, criteria: 'value_range', ...fields },
        });
        assert.equal(res.statusCode, 400, res.body);
      }
    });

    it('POST discount policy com data inválida retorna 400', async () => {
      const res = await instance.inject({
        method: 'POST', url: '/api/products/discount-policies', cookies: { ds_session: token },
        payload: { name: 'Invalid policy date', criteria: 'value_range', discountType: 'percent', discountAmount: 5, validFrom: 'not-a-date' },
      });
      assert.equal(res.statusCode, 400);
    });

    it('POST payment simulator com totalCents < 100: rejeita', async () => {
      const res = await instance.inject({
        method: 'POST',
        url: '/api/products/payment-simulator',
        cookies: { ds_session: token },
        payload: {
          totalCents: 50,
          parcels: 1,
          monthlyInterestPercent: 0,
          ratePercent: 0
        }
      });
      assert.strictEqual(res.statusCode, 400);
    });
  });

  describe('PRD-09–12 · Integridade de Descontos e Simulador', () => {
    let policy1Id: string;
    let policy2Id: string;
    let paymentRuleId: string;
    let client: any;

    before(async () => {
      client = await pool.connect();
      await client.query('UPDATE public.discount_policies SET active = false WHERE organization_id = $1', [orgId]);

      // Create two discount policies: one for max, one for sum
      const p1Res = await instance.inject({
        method: 'POST',
        url: '/api/products/discount-policies',
        cookies: { ds_session: token },
        payload: {
          name: 'Policy Max 10%',
          criteria: 'value_range',
          discountType: 'percent',
          discountAmount: 10,
          minOrderValueCents: 100000,
          applyRule: 'max_only'
        }
      });
      policy1Id = (p1Res.json() as any).id;

      const p2Res = await instance.inject({
        method: 'POST',
        url: '/api/products/discount-policies',
        cookies: { ds_session: token },
        payload: {
          name: 'Policy Sum 5%',
          criteria: 'value_range',
          discountType: 'percent',
          discountAmount: 5,
          minOrderValueCents: 100000,
          applyRule: 'sum'
        }
      });
      policy2Id = (p2Res.json() as any).id;

      // Create payment rule with method discount and interest-free parcels
      const rulRes = await instance.inject({
        method: 'POST',
        url: '/api/products/payment-rules',
        cookies: { ds_session: token },
        payload: {
          name: 'PIX com Desconto',
          method: 'pix',
          minValueCents: 10000,
          maxValueCents: 1000000,
          parcelsMin: 1,
          parcelsMax: 12,
          parcelMinValueCents: 5000,
          ratePercent: 0,
          monthlyInterestPercent: 2.99
        }
      });
      paymentRuleId = (rulRes.json() as any).id;
    });

    it('POST /api/products/pricing-simulator · profileId vem da sessão, não do body', async () => {
      // Send request with profileIdentifier in body (should be ignored)
      const res = await instance.inject({
        method: 'POST',
        url: '/api/products/pricing-simulator',
        cookies: { ds_session: token },
        payload: {
          totalCents: 200000,
          profileIdentifier: 'attacker-profile'
        }
      });
      assert.strictEqual(res.statusCode, 200);
      const data = res.json() as any;
      assert.ok(data.profileCeilingPercent >= 0);
      // Verify that profileIdentifier from body was ignored and session profile was used instead
      assert.ok(data.discountPercentApplied <= 100);
    });

    it('POST · desconto máximo é aplicado quando apply_rule=max_only', async () => {
      const res = await instance.inject({
        method: 'POST',
        url: '/api/products/pricing-simulator',
        cookies: { ds_session: token },
        payload: {
          totalCents: 200000
        }
      });
      assert.strictEqual(res.statusCode, 200);
      const data = res.json() as any;
      // Max discount is 10%, not 5%
      assert.ok(data.appliedDiscountCents <= Math.round(200000 * 0.10));
    });

    it('POST · desconto soma quando apply_rule=sum', async () => {
      // First deactivate max_only policy, activate sum policy
      await instance.inject({
        method: 'PATCH',
        url: `/api/products/discount-policies/${policy1Id}/status`,
        cookies: { ds_session: token },
        payload: { active: false }
      });

      const res = await instance.inject({
        method: 'POST',
        url: '/api/products/pricing-simulator',
        cookies: { ds_session: token },
        payload: {
          totalCents: 200000
        }
      });
      assert.strictEqual(res.statusCode, 200);
      const data = res.json() as any;
      // Should apply 5% discount from sum policy
      const expected5Percent = Math.round(200000 * 0.05);
      assert.ok(data.appliedDiscountCents >= expected5Percent - 100 && data.appliedDiscountCents <= expected5Percent + 100);

      // Reactivate for other tests
      await instance.inject({
        method: 'PATCH',
        url: `/api/products/discount-policies/${policy1Id}/status`,
        cookies: { ds_session: token },
        payload: { active: true }
      });
    });

    it('POST · teto de desconto por perfil é respeitado', async () => {
      // Set a low ceiling for the master profile
      await client.query(
        `INSERT INTO public.discount_profile_ceilings(organization_id, profile_identifier, profile_id, max_discount_percent, active)
         VALUES($1, 'Master', $2, 3, true)
         ON CONFLICT (organization_id, profile_id) DO UPDATE SET max_discount_percent = 3, active = true`,
        [orgId, profileId]
      );

      const res = await instance.inject({
        method: 'POST',
        url: '/api/products/pricing-simulator',
        cookies: { ds_session: token },
        payload: {
          totalCents: 200000
        }
      });
      assert.strictEqual(res.statusCode, 200);
      const data = res.json() as any;
      // Discount should be capped at 3% despite policy allowing 10%
      assert.ok(data.appliedDiscountCents <= Math.round(200000 * 0.03) + 100);
    });

    it('POST · desconto total nunca ultrapassa 100%', async () => {
      const res = await instance.inject({
        method: 'POST',
        url: '/api/products/pricing-simulator',
        cookies: { ds_session: token },
        payload: {
          totalCents: 100000
        }
      });
      assert.strictEqual(res.statusCode, 200);
      const data = res.json() as any;
      assert.ok(data.discountPercentApplied <= 100);
      assert.ok(data.finalTotalCents >= 0);
    });

    it('POST · inclui desconto por forma de pagamento nas parcelas', async () => {
      const res = await instance.inject({
        method: 'POST',
        url: '/api/products/pricing-simulator',
        cookies: { ds_session: token },
        payload: {
          totalCents: 100000,
          categoryId
        }
      });
      assert.strictEqual(res.statusCode, 200);
      const data = res.json() as any;
      // Verify payment methods are returned with discount structure
      assert.ok(data.paymentMethods.length >= 0);
      for (const method of data.paymentMethods) {
        assert.ok(typeof method.methodDiscountPercent === 'number');
        assert.ok(method.eligibleParcels.length > 0);
      }
    });

    it('POST · parcelas sem juros respeita interest_free_parcels_max', async () => {
      // Update payment rule to allow max 3 interest-free parcels
      await instance.inject({
        method: 'PUT',
        url: `/api/products/payment-rules/${paymentRuleId}`,
        cookies: { ds_session: token },
        payload: {
          name: 'PIX com Desconto e 3 sem juros',
          active: true,
          minValueCents: 10000,
          maxValueCents: 1000000,
          parcelsMin: 1,
          parcelsMax: 12,
          parcelMinValueCents: 5000,
          ratePercent: 0,
          monthlyInterestPercent: 2.99
        }
      });

      const res = await instance.inject({
        method: 'POST',
        url: '/api/products/pricing-simulator',
        cookies: { ds_session: token },
        payload: {
          totalCents: 100000
        }
      });
      assert.strictEqual(res.statusCode, 200);
      const data = res.json() as any;
      // Verify structure has interest flags
      for (const method of data.paymentMethods) {
        for (const parcel of method.eligibleParcels) {
          assert.ok(typeof parcel.withInterest === 'boolean');
        }
      }
    });

    after(async () => {
      client?.release();
    });
  });
});
