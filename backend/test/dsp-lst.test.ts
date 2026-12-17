import { createHash, randomUUID, randomBytes } from 'node:crypto';
/**
 * Testes focais LST/DSP (fatia local, sem provedor). Dados sintéticos apenas.
 * Requer DATABASE_APP_URL (papel doctorsale_app: RLS e grants ativos, usado pela aplicação) e DATABASE_URL
 * (privilegiado, usado só para fixtures e para checar a própria organização). Dados sintéticos apenas.
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.js';
import type { AppConfig } from '../src/config.js';
import { latestMigrationVersion } from '../src/migrations.js';
import { hashPassword } from '../src/security.js';
import { realSendBlockers, PROOF } from '../src/dsp-lst.js';
import { enableImplementationPermissions } from './implementation-permission-gates.js';

const PASSWORD = `senha-${randomBytes(12).toString('hex')}`;
const cfg: AppConfig = {
  env: 'development', deploymentMode: 'evaluation', port: 3000, publicOrigin: 'http://127.0.0.1:18090',
  cookieSecure: false, sessionTtlHours: 8, simulatedChannel: false,
  loginThrottleKey: Buffer.alloc(32, 7),
  db: { host: 'db', port: 5432, database: 'doctorsale', user: 'postgres', password: 'qa-only' },
};

interface Actor { cookie: string; userId: string }

describe('LST/DSP · autorização, tenant, transições e simulação sem envio', () => {
  let restoreImplementationPermissions = () => {};
  let app: FastifyInstance;
  let pool: pg.Pool;
  let admin: pg.Pool;
  let orgA: string;
  let orgB: string;
  let masterA: Actor;
  let masterB: Actor;
  let viewerA: Actor; // lst.view e dsp.view apenas
  let agenteA: Actor; // sem permissões LST/DSP (negação por padrão)
  let productA: string;
  let productInactiveA: string;
  let productB: string;
  let consentedActiveContact: string;
  let noConsentContact: string;
  let consentedInactiveContact: string;
  let launchedCampaignId = '';

  async function login(slug: string, email: string): Promise<string> {
    const res = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { orgSlug: slug, email, password: PASSWORD } });
    assert.equal(res.statusCode, 200, `login falhou: ${res.statusCode}`);
    return res.cookies.find((c) => c.name === 'ds_session')?.value ?? '';
  }

  async function makeUser(orgId: string, profileId: string, role: string, email: string): Promise<string> {
    const hash = await hashPassword(PASSWORD);
    const r = await admin.query(
      `INSERT INTO users(organization_id, email_norm, full_name, password_hash, role, profile_id, created_at)
       VALUES($1, $2, 'Usuário Sintético', $3, $4, $5, now()) RETURNING id`,
      [orgId, email, hash, role, profileId],
    );
    return r.rows[0].id;
  }

  async function makeOrg(slug: string): Promise<string> {
    const r = await admin.query('INSERT INTO organizations(slug, name, org_type) VALUES($1, $2, $3) RETURNING id', [slug, `Org ${slug}`, 'saude']);
    const orgId = r.rows[0].id;
    await admin.query('SELECT public.access_create_default_profiles($1)', [orgId]);
    return orgId;
  }

  async function profileId(orgId: string, name: string): Promise<string> {
    return (await admin.query('SELECT id FROM access_profiles WHERE organization_id = $1 AND name = $2', [orgId, name])).rows[0].id;
  }

  async function customProfile(orgId: string, name: string, perms: string[], contactView = 'none'): Promise<string> {
    const r = await admin.query(
      `INSERT INTO access_profiles(organization_id, name, conversation_view, contact_view) VALUES($1, $2, 'none', $3) RETURNING id`,
      [orgId, name, contactView],
    );
    for (const perm of perms) {
      await admin.query('INSERT INTO access_profile_permissions(organization_id, profile_id, permission) VALUES($1, $2, $3)', [orgId, r.rows[0].id, perm]);
    }
    return r.rows[0].id;
  }

  async function api(actor: Actor | null, method: string, url: string, payload?: unknown) {
    return app.inject({ method: method as any, url, cookies: actor ? { ds_session: actor.cookie } : undefined, payload: (payload ?? (method === 'GET' ? undefined : {})) as any });
  }

  async function createProduct(actor: Actor, name: string, valueCents: number): Promise<string> {
    const cat = await api(actor, 'POST', '/api/products/categories', { name: `Categoria ${name}`, description: 'sintética' });
    assert.equal(cat.statusCode, 201, `criação da categoria de ${name}: ${cat.body}`);
    const fam = await api(actor, 'POST', '/api/products/families', { categoryId: cat.json().id, name: `Família ${name}`, description: 'sintética' });
    assert.equal(fam.statusCode, 201, `criação da família de ${name}: ${fam.body}`);
    const res = await api(actor, 'POST', '/api/products', {
      type: 'service', categoryId: cat.json().id, familyId: fam.json().id, name, sku: `SVC${randomUUID().replace(/-/g, '').slice(0, 12).toUpperCase()}`, defaultValueCents: valueCents, capacityUnits: 10,
    });
    assert.equal(res.statusCode, 201, res.body);
    return res.json().id;
  }

  async function createContact(actor: Actor, label: string, phone: string, email: string | null): Promise<string> {
    const res = await api(actor, 'POST', '/api/contacts', { fullName: `${label}`, phone, email: email ?? undefined });
    assert.equal(res.statusCode, 201, res.body);
    return res.json().id;
  }

  async function grantConsent(actor: Actor, contactId: string): Promise<void> {
    const res = await api(actor, 'PUT', `/api/contacts/${contactId}/marketing-consent`, { granted: true, channel: 'manual' });
    assert.equal(res.statusCode, 200, res.body);
  }

  async function fullListPayload(name: string, productIds: string[], extra: Record<string, unknown> = {}) {
    return {
      name,
      title: 'Oferta sintética',
      presentation: 'Apresentação sintética',
      validUntil: '2099-12-31',
      channel: 'whatsapp',
      items: productIds.map((productId, i) => ({ productId, discountPercent: i === 0 ? 15 : 0 })),
      ...extra,
    };
  }

  async function countRows(sql: string, params: unknown[]): Promise<number> {
    return Number((await admin.query(sql, params)).rows[0].n);
  }

  before(async () => {
    restoreImplementationPermissions = enableImplementationPermissions(
      'lst.edit', 'dsp.pause', 'dsp.end', 'dsp.report', 'dsp.approve_volume', 'dsp.recipients.view',
    );
    if (!process.env.DATABASE_URL || !process.env.DATABASE_APP_URL) {
      throw new Error('DATABASE_URL e DATABASE_APP_URL devem estar definidas');
    }
    pool = new pg.Pool({ connectionString: process.env.DATABASE_APP_URL });
    admin = new pg.Pool({ connectionString: process.env.DATABASE_URL });
    app = await buildApp(cfg, pool, latestMigrationVersion(), await hashPassword('dummy-login-password'));

    const stamp = Date.now().toString(36);
    orgA = await makeOrg(`lst-a-${stamp}`);
    orgB = await makeOrg(`lst-b-${stamp}`);
    const masterProfileA = await profileId(orgA, 'Master');
    const masterProfileB = await profileId(orgB, 'Master');
    for (const profileId of [masterProfileA, masterProfileB]) {
      await admin.query(
        `INSERT INTO access_profile_permissions(organization_id, profile_id, permission)
         VALUES($1, $2, 'lst.edit') ON CONFLICT DO NOTHING`,
        [profileId === masterProfileA ? orgA : orgB, profileId],
      );
    }
    const viewerProfile = await customProfile(orgA, 'Consulta DSP', ['lst.view', 'dsp.view', 'contact.read']);
    const agenteProfile = await profileId(orgA, 'Agente');

    const emails = { masterA: `master-a-${stamp}@test.local`, masterB: `master-b-${stamp}@test.local`, viewer: `viewer-${stamp}@test.local`, agente: `agente-${stamp}@test.local` };
    await makeUser(orgA, masterProfileA, 'master', emails.masterA);
    await makeUser(orgB, masterProfileB, 'master', emails.masterB);
    await makeUser(orgA, viewerProfile, 'consulta', emails.viewer);
    const agenteId = await makeUser(orgA, agenteProfile, 'agente', emails.agente);

    masterA = { cookie: await login(`lst-a-${stamp}`, emails.masterA), userId: '' };
    masterB = { cookie: await login(`lst-b-${stamp}`, emails.masterB), userId: '' };
    viewerA = { cookie: await login(`lst-a-${stamp}`, emails.viewer), userId: '' };
    agenteA = { cookie: await login(`lst-a-${stamp}`, emails.agente), userId: agenteId };

    productA = await createProduct(masterA, 'Serviço sintético A', 10000);
    productInactiveA = await createProduct(masterA, 'Serviço sintético inativo', 5000);
    const inact = await api(masterA, 'PATCH', `/api/products/${productInactiveA}`, { active: false });
    if (inact.statusCode !== 200) {
      await admin.query('UPDATE products SET active = false WHERE id = $1', [productInactiveA]);
    }
    productB = await createProduct(masterB, 'Serviço sintético B', 7000);

    consentedActiveContact = await createContact(masterA, 'Alfa Teste', '11911112222', 'alfa.sintetico@example.test');
    noConsentContact = await createContact(masterA, 'Bravo Teste', '21933334444', 'bravo.sintetico@example.test');
    consentedInactiveContact = await createContact(masterA, 'Charlie Teste', '31955556666', 'charlie.sintetico@example.test');
    await grantConsent(masterA, consentedActiveContact);
    await grantConsent(masterA, consentedInactiveContact);
    const inactivate = await api(masterA, 'PATCH', `/api/contacts/${consentedInactiveContact}`, { status: 'Inativo', statusReason: 'Sintético de teste' });
    assert.equal(inactivate.statusCode, 200, inactivate.body);
  });

  after(async () => {
    if (app) await app.close();
    if (pool) await pool.end();
    if (admin) await admin.end();
    restoreImplementationPermissions();
  });

  describe('autorização', () => {
    it('sem sessão responde 401', async () => {
      const res = await api(null, 'GET', '/api/lst/lists');
      assert.equal(res.statusCode, 401);
    });

    it('perfil sem permissões LST/DSP recebe 403 (negação por padrão)', async () => {
      assert.equal((await api(agenteA, 'GET', '/api/lst/lists')).statusCode, 403);
      assert.equal((await api(agenteA, 'GET', '/api/dsp/campaigns')).statusCode, 403);
      assert.equal((await api(agenteA, 'POST', '/api/lst/lists', { name: 'Lista negada' })).statusCode, 403);
    });

    it('lst.view e dsp.view não permitem criar, publicar nem lançar', async () => {
      assert.equal((await api(viewerA, 'POST', '/api/lst/lists', { name: 'Lista negada' })).statusCode, 403);
      assert.equal((await api(viewerA, 'POST', '/api/dsp/launch', { listId: crypto.randomUUID(), channel: 'whatsapp', confirmNotSent: true })).statusCode, 403);
      assert.equal((await api(viewerA, 'POST', `/api/dsp/campaigns/${crypto.randomUUID()}/pause`)).statusCode, 403);
      assert.equal((await api(viewerA, 'GET', `/api/dsp/campaigns/${crypto.randomUUID()}/recipients`)).statusCode, 403);
    });

    it('fixture Master recebe as permissões de implementação somente para esta suíte', async () => {
      const n = await countRows(
        `SELECT count(*)::int AS n FROM access_profile_permissions ap JOIN access_profiles p ON p.id = ap.profile_id
          WHERE p.organization_id = $1 AND p.is_master AND (ap.permission LIKE 'lst.%' OR ap.permission LIKE 'dsp.%')`,
        [orgA],
      );
      assert.equal(n, 12);
    });
  });

  describe('rascunhos e validação', () => {
    let listId: string;

    it('cria rascunho com preço de/por calculado', async () => {
      const res = await api(masterA, 'POST', '/api/lst/lists', await fullListPayload('Lista interna A', [productA]));
      assert.equal(res.statusCode, 201, res.body);
      const body = res.json();
      listId = body.id;
      assert.equal(body.status, 'draft');
      assert.equal(body.revision, 1);
      assert.equal(body.items[0].priceCents, 10000);
      assert.equal(body.items[0].offerPriceCents, 8500);
      assert.equal(body.totalOfferCents, 8500);
      assert.equal(body.metrics, null);
    });

    it('rejeita entradas inválidas com 400 sem gravar', async () => {
      const before = await countRows('SELECT count(*)::int AS n FROM lst_lists WHERE organization_id = $1', [orgA]);
      const cases: Array<Record<string, unknown>> = [
        { name: 'A' },
        { name: 'Lista', items: [{ productId: productA, discountPercent: 91 }] },
        { name: 'Lista', validUntil: '2099-02-30' },
        { name: 'Lista', channel: 'sms' },
        { name: 'Lista', audience: { statuses: ['Desconhecido'] } },
        { name: 'Lista', items: [{ productId: crypto.randomUUID(), discountPercent: 0 }] },
      ];
      for (const payload of cases) {
        const res = await api(masterA, 'POST', '/api/lst/lists', payload);
        assert.equal(res.statusCode, 400, JSON.stringify(payload));
        assert.equal(res.json().error.code, 'validation_error');
      }
      assert.equal(await countRows('SELECT count(*)::int AS n FROM lst_lists WHERE organization_id = $1', [orgA]), before);
    });

    it('item de outro tenant é tratado como validação, não como vínculo', async () => {
      const res = await api(masterA, 'POST', '/api/lst/lists', { name: 'Lista cruzada', items: [{ productId: productB, discountPercent: 0 }] });
      assert.equal(res.statusCode, 400);
    });

    it('item inativo é recusado ao salvar', async () => {
      const res = await api(masterA, 'POST', '/api/lst/lists', { name: 'Lista inativa', items: [{ productId: productInactiveA, discountPercent: 0 }] });
      assert.equal(res.statusCode, 409);
      assert.equal(res.json().error.code, 'product_inactive');
    });

    it('PUT com revisão antiga responde 409 version_conflict e não altera nada', async () => {
      const res = await api(masterA, 'PUT', `/api/lst/lists/${listId}`, { ...(await fullListPayload('Lista editada', [productA])), expectedRevision: 9 });
      assert.equal(res.statusCode, 409);
      assert.equal(res.json().error.code, 'version_conflict');
      const got = await api(masterA, 'GET', `/api/lst/lists/${listId}`);
      assert.equal(got.json().name, 'Lista interna A');
      assert.equal(got.json().revision, 1);
    });

    it('PUT com revisão atual atualiza e incrementa revisão', async () => {
      const res = await api(masterA, 'PUT', `/api/lst/lists/${listId}`, { ...(await fullListPayload('Lista interna A v2', [productA])), expectedRevision: 1 });
      assert.equal(res.statusCode, 200, res.body);
      assert.equal(res.json().revision, 2);
      assert.equal(res.json().name, 'Lista interna A v2');
    });

    it('listagem filtra por status e busca literal sem curinga', async () => {
      const res = await api(masterA, 'GET', '/api/lst/lists?status=draft&q=%25%25');
      assert.equal(res.statusCode, 200);
      assert.equal(res.json().items.length, 0);
      const ok = await api(masterA, 'GET', '/api/lst/lists?status=draft&q=v2');
      assert.equal(ok.json().items.length, 1);
    });

    it('paginação fora da faixa é 400', async () => {
      assert.equal((await api(masterA, 'GET', '/api/lst/lists?limit=0')).statusCode, 400);
      assert.equal((await api(masterA, 'GET', '/api/lst/lists?offset=-1')).statusCode, 400);
    });

    it('paginação: exatamente 20 correspondências em uma página, hasMore falso', async () => {
      // Cria exatamente 20 listas
      for (let i = 0; i < 20; i++) {
        await api(masterA, 'POST', '/api/lst/lists', await fullListPayload(`Teste paginação 20 itens ${String(i).padStart(2, '0')}`, [productA]));
      }
      const res = await api(masterA, 'GET', '/api/lst/lists?q=Teste%20paginação%2020&limit=20&offset=0');
      assert.equal(res.statusCode, 200, res.body);
      assert.equal(res.json().items.length, 20);
      assert.equal(res.json().hasMore, false, 'não pode haver página seguinte vazia com exatamente 20 itens');
    });

    it('paginação: 21 correspondências produzem 20 + 1 com hasMore coerente', async () => {
      // Cria exatamente 21 listas
      for (let i = 0; i < 21; i++) {
        await api(masterA, 'POST', '/api/lst/lists', await fullListPayload(`Teste paginação 21 itens ${String(i).padStart(2, '0')}`, [productA]));
      }
      const first = await api(masterA, 'GET', '/api/lst/lists?q=Teste%20paginação%2021&limit=20&offset=0');
      assert.equal(first.statusCode, 200, first.body);
      assert.equal(first.json().items.length, 20);
      assert.equal(first.json().hasMore, true, 'com 21 itens, primeira página deve ter hasMore=true');
      const second = await api(masterA, 'GET', '/api/lst/lists?q=Teste%20paginação%2021&limit=20&offset=20');
      assert.equal(second.json().items.length, 1);
      assert.equal(second.json().hasMore, false, 'segunda página com 1 item deve ter hasMore=false');
      const ids = [...first.json().items, ...second.json().items].map((i: any) => i.id);
      assert.equal(new Set(ids).size, 21, 'sem repetição entre páginas');
    });

    it('filtros que reduzem o total a 20 não geram página seguinte vazia', async () => {
      // Cria 23 listas total: 20 published (que ficarão após filtro) + 3 draft (que serão excluídas pelo filtro status=published)
      const baseName = `Teste paginação filtro ${Date.now().toString(36)}`;
      const pubTag = `${baseName} pub`;
      const draftTag = `${baseName} draft`;

      // 20 listas publicadas
      for (let i = 0; i < 20; i++) {
        const res = await api(masterA, 'POST', '/api/lst/lists', await fullListPayload(`${pubTag} ${String(i).padStart(2, '0')}`, [productA], { validUntil: '2099-12-31', channel: 'whatsapp', title: 'Teste' }));
        await api(masterA, 'POST', `/api/lst/lists/${res.json().id}/publish`);
      }

      // 3 listas draft (excluídas quando filtra por status=published)
      for (let i = 0; i < 3; i++) {
        await api(masterA, 'POST', '/api/lst/lists', await fullListPayload(`${draftTag} ${String(i).padStart(2, '0')}`, [productA]));
      }

      // Sem filtro: 23 correspondências totais (20 pub + 3 draft), primeira página tem 20 e hasMore=true
      const all = await api(masterA, 'GET', `/api/lst/lists?q=${encodeURIComponent(baseName)}&limit=20&offset=0`);
      assert.equal(all.json().items.length, 20);
      assert.equal(all.json().hasMore, true, '23 correspondências totais: há mais');

      // Com filtro status=published: exatamente 20 correspondências, hasMore=false (não há página vazia)
      const pubOnly = await api(masterA, 'GET', `/api/lst/lists?q=${encodeURIComponent(pubTag)}&status=published&limit=20&offset=0`);
      assert.equal(pubOnly.json().items.length, 20, 'filtro reduz a 20 publicadas');
      assert.equal(pubOnly.json().hasMore, false, '20 publicadas: não há página seguinte vazia');
    });

    it('busca ocorre antes de LIMIT/OFFSET: página cheia de correspondências', async () => {
      const tag = `Teste paginação busca ${Date.now().toString(36)}`;
      for (let i = 0; i < 5; i++) {
        await api(masterA, 'POST', '/api/lst/lists', await fullListPayload(`${tag} ${String(i).padStart(2, '0')}`, [productA]));
      }
      const res = await api(masterA, 'GET', `/api/lst/lists?q=${encodeURIComponent(tag)}&limit=2&offset=0`);
      assert.equal(res.json().items.length, 2);
      assert.ok(res.json().items.every((i: any) => i.name.includes(tag)));
    });

    it('isolamento tenant em paginação: orgA não vê listas de orgB', async () => {
      // Cria 25 listas em orgA com tag específica
      const tagA = `Paginação isolamento A ${Date.now().toString(36)}`;
      for (let i = 0; i < 25; i++) {
        await api(masterA, 'POST', '/api/lst/lists', await fullListPayload(`${tagA} ${String(i).padStart(2, '0')}`, [productA]));
      }

      // Cria 10 listas em orgB com tag similar (sem o " A")
      const tagB = `Paginação isolamento ${Date.now().toString(36)}`;
      for (let i = 0; i < 10; i++) {
        await api(masterB, 'POST', '/api/lst/lists', await fullListPayload(`${tagB} ${String(i).padStart(2, '0')}`, [productB]));
      }

      // orgA busca por seu tag específico: vê apenas 20 (primeira página) e hasMore=true (25 total)
      const resA = await api(masterA, 'GET', `/api/lst/lists?q=${encodeURIComponent(tagA)}&limit=20&offset=0`);
      assert.equal(resA.json().items.length, 20, 'orgA vê 20 no limit');
      assert.equal(resA.json().hasMore, true, 'orgA tem 25 total: hasMore=true');
      assert.ok(resA.json().items.every((i: any) => i.name.includes(tagA)), 'todas são de orgA');

      // orgB busca por seu tag: vê apenas 10 (menos que limit) e hasMore=false
      const resB = await api(masterB, 'GET', `/api/lst/lists?q=${encodeURIComponent(tagB)}&limit=20&offset=0`);
      assert.equal(resB.json().items.length, 10, 'orgB vê 10');
      assert.equal(resB.json().hasMore, false, 'orgB tem 10 total: hasMore=false');
      assert.ok(resB.json().items.every((i: any) => i.name.includes(tagB)), 'todas são de orgB');

      // orgA não vê nada de orgB mesmo buscando por tag parcial
      const noViolation = await api(masterA, 'GET', `/api/lst/lists?q=${encodeURIComponent('isolamento')}&limit=100`);
      assert.ok(noViolation.json().items.every((i: any) => i.name.includes(tagA)), 'orgA só vê suas próprias');
    });
  });

  describe('publicação, duplicação e encerramento', () => {
    let listId: string;

    before(async () => {
      const res = await api(masterA, 'POST', '/api/lst/lists', await fullListPayload('Lista publicável', [productA]));
      listId = res.json().id;
    });

    it('publicar sem título, validade, canal ou itens responde 409 com lista de faltantes', async () => {
      const incomplete = await api(masterA, 'POST', '/api/lst/lists', { name: 'Incompleta', items: [] });
      const res = await api(masterA, 'POST', `/api/lst/lists/${incomplete.json().id}/publish`);
      assert.equal(res.statusCode, 409);
      assert.equal(res.json().error.code, 'list_incomplete');
      assert.deepEqual(res.json().error.details.missing.sort(), ['channel', 'items', 'title', 'validUntil']);
    });

    it('publica com snapshot privado; link só fica disponível após emissão explícita', async () => {
      const res = await api(masterA, 'POST', `/api/lst/lists/${listId}/publish`);
      assert.equal(res.statusCode, 201, res.body);
      assert.equal(res.json().list.status, 'published');
      const publication = res.json().publication;
      assert.equal('publicToken' in publication, false, 'publicToken não pode ser devolvido sem rota pública');
      assert.match(publication.note, /Snapshot imutável registrado/);
      const snap = (await admin.query('SELECT payload::text AS payload, public_token_hash FROM lst_list_snapshots WHERE list_id = $1', [listId])).rows[0];
      assert.ok(snap);
      assert.match(snap.public_token_hash, /^[0-9a-f]{64}$/);
      assert.ok(!res.body.includes(snap.public_token_hash), 'o hash não pode aparecer na resposta');
      assert.ok(!snap.payload.includes('Lista publicável'), 'nome interno não pode estar no snapshot público');
    });

    it('emite token de uso único e entrega somente o snapshot público sem sessão', async () => {
      assert.equal((await api(viewerA, 'POST', `/api/lst/lists/${listId}/public-link`)).statusCode, 403);
      const issued = await api(masterA, 'POST', `/api/lst/lists/${listId}/public-link`);
      assert.equal(issued.statusCode, 201, issued.body);
      const token = issued.json().publicToken;
      assert.match(token, /^[A-Za-z0-9_-]{43}$/);
      assert.equal(issued.headers['cache-control'], 'no-store');
      const saved = (await admin.query('SELECT token_hash FROM lst_list_public_links WHERE list_id = $1 AND revoked_at IS NULL', [listId])).rows[0];
      assert.equal(saved.token_hash, createHash('sha256').update(token).digest('hex'));
      assert.ok(!JSON.stringify(saved).includes(token), 'token bruto não pode persistir');

      const missing = await app.inject({ method: 'GET', url: '/api/public/lst/offer' });
      assert.equal(missing.statusCode, 404);
      assert.equal(missing.headers['cache-control'], 'no-store, private');
      const valid = await app.inject({ method: 'GET', url: '/api/public/lst/offer', headers: { authorization: `Bearer ${token}`, cookie: 'ds_session=ignored' } });
      assert.equal(valid.statusCode, 200, valid.body);
      assert.equal(valid.headers['referrer-policy'], 'no-referrer');
      assert.equal(valid.headers['x-robots-tag'], 'noindex, nofollow');
      const publicBody = valid.json().offer;
      assert.equal(publicBody.title, 'Oferta sintética');
      assert.equal(publicBody.items[0].name, 'Serviço sintético A');
      for (const forbidden of ['id', 'organizationId', 'listId', 'audience', 'contacts', 'name']) assert.equal(forbidden in publicBody, false);
    });

    it('reemitir revoga o token anterior e a consulta pública não revela estado do token', async () => {
      const first = await api(masterA, 'POST', `/api/lst/lists/${listId}/public-link`);
      const second = await api(masterA, 'POST', `/api/lst/lists/${listId}/public-link`);
      const oldRead = await app.inject({ method: 'GET', url: '/api/public/lst/offer', headers: { authorization: `Bearer ${first.json().publicToken}` } });
      const newRead = await app.inject({ method: 'GET', url: '/api/public/lst/offer', headers: { authorization: `Bearer ${second.json().publicToken}` } });
      assert.equal(oldRead.statusCode, 404);
      assert.equal(newRead.statusCode, 200);
      assert.equal((await countRows('SELECT count(*)::int AS n FROM lst_list_public_links WHERE list_id = $1 AND revoked_at IS NULL', [listId])), 1);
    });

    it('segunda publicação e edição de lista publicada respondem 409', async () => {
      assert.equal((await api(masterA, 'POST', `/api/lst/lists/${listId}/publish`)).json().error.code, 'list_not_draft');
      const put = await api(masterA, 'PUT', `/api/lst/lists/${listId}`, { ...(await fullListPayload('Alterada', [productA])), expectedRevision: 1 });
      assert.equal(put.statusCode, 409);
      assert.equal(put.json().error.code, 'list_not_draft');
    });

    it('trigger impede alterar lista publicada mesmo fora da API', async () => {
      const c = await pool.connect();
      try {
        await c.query('BEGIN');
        await c.query("SELECT set_config('app.org_id', $1, true)", [orgA]);
        await assert.rejects(c.query('UPDATE lst_lists SET name = $2 WHERE id = $1', [listId, 'Mudança indevida']), /não pode ser alterada/);
        await c.query('ROLLBACK');
      } finally {
        c.release();
      }
      assert.equal((await api(masterA, 'GET', `/api/lst/lists/${listId}`)).json().name, 'Lista publicável');
    });

    it('duas instruções SQL não voltam lista publicada a rascunho nem alteram o conteúdo', async () => {
      const c = await pool.connect();
      try {
        await c.query('BEGIN');
        await c.query("SELECT set_config('app.org_id', $1, true)", [orgA]);
        // Instrução 1: publicada -> rascunho. Antes da 0039 era aceita; agora é recusada.
        await assert.rejects(c.query("UPDATE lst_lists SET status = 'draft' WHERE id = $1", [listId]), /só pode ser encerrada/);
        // Instrução 2 (mesma transação, já abortada): a alteração de conteúdo também não pode ser gravada.
        await assert.rejects(c.query("UPDATE lst_lists SET title = 'Título indevido' WHERE id = $1", [listId]));
        await c.query('ROLLBACK');
      } finally {
        c.release();
      }
      const after = (await api(masterA, 'GET', `/api/lst/lists/${listId}`)).json();
      assert.equal(after.status, 'published');
      assert.equal(after.name, 'Lista publicável');
      assert.notEqual(after.title, 'Título indevido');
    });

    it('a única transição após publicação é published -> ended', async () => {
      const created = await api(masterA, 'POST', '/api/lst/lists', await fullListPayload('Lista transição', [productA]));
      const id = created.json().id;
      assert.equal((await api(masterA, 'POST', `/api/lst/lists/${id}/publish`)).statusCode, 201);
      const publicToken = (await api(masterA, 'POST', `/api/lst/lists/${id}/public-link`)).json().publicToken;
      assert.equal((await app.inject({ method: 'GET', url: '/api/public/lst/offer', headers: { authorization: `Bearer ${publicToken}` } })).statusCode, 200);
      const c = await pool.connect();
      try {
        await c.query('BEGIN');
        await c.query("SELECT set_config('app.org_id', $1, true)", [orgA]);
        await assert.rejects(c.query("UPDATE lst_lists SET status = 'paused' WHERE id = $1", [id]), /só pode ser encerrada/);
        await c.query('ROLLBACK');
      } finally {
        c.release();
      }
      const c2 = await pool.connect();
      try {
        await c2.query('BEGIN');
        await c2.query("SELECT set_config('app.org_id', $1, true)", [orgA]);
        await c2.query("UPDATE lst_lists SET status = 'ended', ended_at = now() WHERE id = $1", [id]);
        await c2.query('COMMIT');
      } finally {
        c2.release();
      }
      assert.equal((await api(masterA, 'GET', `/api/lst/lists/${id}`)).json().status, 'ended');
      assert.equal((await app.inject({ method: 'GET', url: '/api/public/lst/offer', headers: { authorization: `Bearer ${publicToken}` } })).statusCode, 404);
    });

    it('duplicar cria rascunho com itens copiados e preserva a original', async () => {
      const res = await api(masterA, 'POST', `/api/lst/lists/${listId}/duplicate`);
      assert.equal(res.statusCode, 201, res.body);
      assert.equal(res.json().status, 'draft');
      assert.equal(res.json().items.length, 1);
      assert.equal(res.json().name, 'Lista publicável (cópia)');
      const original = await api(masterA, 'GET', `/api/lst/lists/${listId}`);
      assert.equal(original.json().status, 'published');
    });

    it('encerrar é idempotente; encerrar rascunho responde 409', async () => {
      const first = await api(masterA, 'POST', `/api/lst/lists/${listId}/end`);
      assert.equal(first.statusCode, 200);
      assert.equal(first.json().status, 'ended');
      const second = await api(masterA, 'POST', `/api/lst/lists/${listId}/end`);
      assert.equal(second.statusCode, 200);
      assert.equal(second.json().status, 'ended');
      const draft = await api(masterA, 'POST', '/api/lst/lists', { name: 'Rascunho para encerrar' });
      assert.equal((await api(masterA, 'POST', `/api/lst/lists/${draft.json().id}/end`)).json().error.code, 'list_not_published');
    });

    it('snapshot e evento são imutáveis para o papel de runtime', async () => {
      const c = await pool.connect();
      try {
        await c.query('BEGIN');
        await c.query("SELECT set_config('app.org_id', $1, true)", [orgA]);
        await assert.rejects(c.query('UPDATE lst_list_snapshots SET revision = revision WHERE list_id = $1', [listId]), /permission denied|insufficient/);
        await c.query('ROLLBACK');
      } finally {
        c.release();
      }
    });
  });

  describe('público agregado sem PII', () => {
    let listId: string;

    before(async () => {
      const res = await api(masterA, 'POST', '/api/lst/lists', await fullListPayload('Lista para público', [productA], { audience: { statuses: ['Ativo', 'Inativo'] } }));
      listId = res.json().id;
    });

    it('separa candidatos locais de bloqueios de envio real e nunca declara elegibilidade', async () => {
      const res = await api(masterA, 'GET', `/api/lst/lists/${listId}/audience`);
      assert.equal(res.statusCode, 200, res.body);
      const body = res.json();
      assert.equal(body.matched, 3);
      assert.equal(body.excluded.withoutPromotionalConsent, 1);
      assert.equal(body.excluded.inactiveOrLostStatus, 1);
      assert.equal(body.localCandidates, 1);
      assert.equal(body.eligible, undefined);
      assert.ok(body.realSendBlockedBy.includes('consentimento_canal_destino_nao_comprovado'));
      assert.ok(body.realSendBlockedBy.includes('janela_7_dias_real_nao_comprovavel'));
      assert.ok(body.realSendBlockedBy.includes('aprovacao_volume_nao_configurada'));
    });

    it('resposta de público não contém telefone, e-mail, nome ou ID de contato', async () => {
      const text = (await api(masterA, 'GET', `/api/lst/lists/${listId}/audience`)).body;
      for (const forbidden of ['11911112222', '21933334444', 'alfa.sintetico@example.test', 'Alfa Teste', 'Bravo Teste', 'Charlie Teste', consentedActiveContact, noConsentContact]) {
        assert.ok(!text.includes(forbidden), `vazou: ${forbidden}`);
      }
    });

    it('contatos de outro tenant não entram na contagem', async () => {
      assert.equal((await api(masterB, 'GET', `/api/lst/lists/${listId}/audience`)).statusCode, 404);
    });

    it('prévia exige lst.view e contact.read (perfil sem lst.view recebe 403)', async () => {
      assert.equal((await api(viewerA, 'GET', `/api/lst/lists/${listId}/audience`)).statusCode, 200);
      assert.equal((await api(viewerA, 'GET', `/api/lst/lists/${listId}/audience`)).json().matched, 0, 'contact_view=none não revela contagens do tenant');
      assert.equal((await api(agenteA, 'GET', `/api/lst/lists/${listId}/audience`)).statusCode, 403);
    });

    it('prévia e simulação limitam o público aos contatos visíveis ao gestor', async () => {
      const stamp = `${Date.now().toString(36)}scope`;
      const slug = `lst-${stamp}`;
      const scopeOrg = await makeOrg(slug);
      const scopeMasterProfile = await profileId(scopeOrg, 'Master');
      await admin.query(
        `INSERT INTO access_profile_permissions(organization_id, profile_id, permission)
         VALUES($1, $2, 'lst.edit') ON CONFLICT DO NOTHING`, [scopeOrg, scopeMasterProfile],
      );
      const scopeMasterEmail = `master-${stamp}@test.local`;
      const scopeMasterId = await makeUser(scopeOrg, scopeMasterProfile, 'master', scopeMasterEmail);
      const scopeMaster: Actor = { cookie: await login(slug, scopeMasterEmail), userId: scopeMasterId };
      const managerProfile = await customProfile(scopeOrg, `Gestor de escopo ${stamp}`, ['lst.view', 'contact.read', 'dsp.launch'], 'mine');
      const managerEmail = `gestor-${stamp}@test.local`;
      const managerId = await makeUser(scopeOrg, managerProfile, 'consulta', managerEmail);
      const scopedManager: Actor = { cookie: await login(slug, managerEmail), userId: managerId };
      const scopedProductId = await createProduct(scopeMaster, `Serviço de escopo ${stamp}`, 12000);
      const visibleContactId = await createContact(scopeMaster, 'Alvo visível sintético', '41977778888', 'alvo.visivel@example.test');
      const hiddenContactId = await createContact(scopeMaster, 'Alvo externo sintético', '51988889999', 'alvo.externo@example.test');
      await admin.query('UPDATE contacts SET account_manager_id = $2 WHERE organization_id = $1 AND id = $3', [scopeOrg, managerId, visibleContactId]);
      await admin.query('UPDATE contacts SET account_manager_id = $2 WHERE organization_id = $1 AND id = $3', [scopeOrg, scopeMasterId, hiddenContactId]);
      await grantConsent(scopeMaster, visibleContactId);
      await grantConsent(scopeMaster, hiddenContactId);

      const created = await api(scopeMaster, 'POST', '/api/lst/lists', await fullListPayload('Lista com escopo sintético', [scopedProductId], { audience: { statuses: ['Ativo'] } }));
      assert.equal(created.statusCode, 201, created.body);
      const scopedListId = created.json().id as string;
      assert.equal((await api(scopeMaster, 'POST', `/api/lst/lists/${scopedListId}/publish`)).statusCode, 201);

      const preview = await api(scopedManager, 'GET', `/api/lst/lists/${scopedListId}/audience`);
      assert.equal(preview.statusCode, 200, preview.body);
      assert.equal(preview.json().matched, 1);
      assert.equal(preview.json().localCandidates, 1);
      assert.doesNotMatch(preview.body, /Alvo visível sintético|Alvo externo sintético|41977778888|51988889999/);

      const campaign = await api(scopeMaster, 'POST', '/api/dsp/campaigns', { listId: scopedListId, channel: 'whatsapp', name: 'Simulação com escopo sintético' });
      assert.equal(campaign.statusCode, 201, campaign.body);
      const campaignId = campaign.json().id as string;
      const simulated = await api(scopedManager, 'POST', `/api/dsp/campaigns/${campaignId}/simulate`, { confirmNotSent: true });
      assert.equal(simulated.statusCode, 200, simulated.body);
      assert.equal(simulated.json().audienceSize, 1);
      const candidateIds = (await admin.query('SELECT contact_id FROM dsp_campaign_candidates WHERE organization_id=$1 AND campaign_id=$2', [scopeOrg, campaignId])).rows.map((row) => row.contact_id);
      assert.deepEqual(candidateIds, [visibleContactId]);
      assert.ok(!candidateIds.includes(hiddenContactId));
    });

    it('bloqueios de envio real são constantes documentadas', () => {
      assert.deepEqual(realSendBlockers(), [
        'consentimento_canal_destino_nao_comprovado', 'janela_7_dias_real_nao_comprovavel',
        'aprovacao_volume_nao_configurada', 'envio_externo_nao_configurado',
      ]);
      assert.equal(PROOF.localCandidateRule, 'local_only');
    });
  });

  describe('CTT-27 · contatos manuais em rascunho de lista', () => {
    it('complementa filtros sem contornar consentimento, status ativo ou imutabilidade após publicar', async () => {
      const listRes=await api(masterA,'POST','/api/lst/lists',await fullListPayload('Lista manual sintética',[productA],{audience:{statuses:['Perdido']}}));
      assert.equal(listRes.statusCode,201,listRes.body);const listId=listRes.json().id;
      assert.equal((await api(masterA,'GET',`/api/lst/lists/${listId}/audience`)).json().matched,0);
      const add=await api(masterA,'POST','/api/contacts/bulk',{contactIds:[consentedActiveContact,noConsentContact,consentedInactiveContact],action:'add_to_list',listId});
      assert.equal(add.statusCode,200,add.body);assert.equal(add.json().count,3);
      const list=await api(masterA,'GET',`/api/lst/lists/${listId}`);assert.equal(list.json().revision,2);
      const audience=(await api(masterA,'GET',`/api/lst/lists/${listId}/audience`)).json();
      assert.equal(audience.matched,3);assert.equal(audience.localCandidates,1);
      assert.equal(audience.excluded.withoutPromotionalConsent,1);assert.equal(audience.excluded.inactiveOrLostStatus,1);
      for(const forbidden of [consentedActiveContact,noConsentContact,consentedInactiveContact,'Alfa Teste','Bravo Teste','Charlie Teste','11911112222'])assert.ok(!JSON.stringify(audience).includes(forbidden));
      const crossTenant=await api(masterB,'POST','/api/contacts/bulk',{contactIds:[consentedActiveContact],action:'add_to_list',listId});
      assert.equal(crossTenant.statusCode,404);
      const remove=await api(masterA,'POST','/api/contacts/bulk',{contactIds:[noConsentContact],action:'remove_from_list',listId});
      assert.equal(remove.statusCode,200,remove.body);assert.equal(remove.json().count,1);
      assert.equal((await api(masterA,'GET',`/api/lst/lists/${listId}`)).json().revision,3);
      assert.equal((await api(masterA,'POST',`/api/lst/lists/${listId}/publish`)).statusCode,201);
      const immutable=await api(masterA,'POST','/api/contacts/bulk',{contactIds:[noConsentContact],action:'add_to_list',listId});
      assert.equal(immutable.statusCode,409);assert.equal(immutable.json().error.code,'list_not_draft');
      const denied=await api(viewerA,'POST','/api/contacts/bulk',{contactIds:[consentedActiveContact],action:'add_to_list',listId});
      assert.equal(denied.statusCode,403);
    });
  });

  describe('lançamento local (simulação, não envio)', () => {
    let listId: string;
    let launchKey = '';

    before(async () => {
      const res = await api(masterA, 'POST', '/api/lst/lists', await fullListPayload('Lista para lançar', [productA]));
      listId = res.json().id;
      await api(masterA, 'POST', `/api/lst/lists/${listId}/publish`);
    });

    it('sem confirmNotSent responde 400 e não cria campanha', async () => {
      const before = await countRows('SELECT count(*)::int AS n FROM dsp_campaigns WHERE organization_id = $1', [orgA]);
      assert.equal((await api(masterA, 'POST', '/api/dsp/launch', { listId, channel: 'whatsapp', clientRequestId: crypto.randomUUID() })).statusCode, 400);
      assert.equal(await countRows('SELECT count(*)::int AS n FROM dsp_campaigns WHERE organization_id = $1', [orgA]), before);
    });

    it('canal diferente da lista responde 409 channel_mismatch', async () => {
      const res = await api(masterA, 'POST', '/api/dsp/launch', { listId, channel: 'telegram', confirmNotSent: true, clientRequestId: crypto.randomUUID() });
      assert.equal(res.json().error.code, 'channel_mismatch');
    });

    it('telegram fica bloqueado com motivo e sem escrita', async () => {
      const tg = await api(masterA, 'POST', '/api/lst/lists', await fullListPayload('Lista telegram', [productA], { channel: 'telegram' }));
      await api(masterA, 'POST', `/api/lst/lists/${tg.json().id}/publish`);
      const before = await countRows('SELECT count(*)::int AS n FROM dsp_campaigns WHERE organization_id = $1', [orgA]);
      const res = await api(masterA, 'POST', '/api/dsp/launch', { listId: tg.json().id, channel: 'telegram', confirmNotSent: true, clientRequestId: crypto.randomUUID() });
      assert.equal(res.statusCode, 409);
      assert.equal(res.json().error.code, 'channel_blocked');
      assert.equal(res.json().error.details.reason, 'telegram_conversa_com_bot_nao_comprovavel');
      assert.equal(await countRows('SELECT count(*)::int AS n FROM dsp_campaigns WHERE organization_id = $1', [orgA]), before);
    });

    it('e-mail em massa fica para a fase 2', async () => {
      const emailList = await api(masterA, 'POST', '/api/lst/lists', await fullListPayload('Lista e-mail', [productA], { channel: 'email' }));
      await api(masterA, 'POST', `/api/lst/lists/${emailList.json().id}/publish`);
      const res = await api(masterA, 'POST', '/api/dsp/launch', { listId: emailList.json().id, channel: 'email', confirmNotSent: true, clientRequestId: crypto.randomUUID() });
      assert.equal(res.json().error.code, 'channel_not_available');
    });

    it('lista não publicada não é lançada', async () => {
      const draft = await api(masterA, 'POST', '/api/lst/lists', { name: 'Rascunho sem lançar' });
      const res = await api(masterA, 'POST', '/api/dsp/launch', { listId: draft.json().id, channel: 'whatsapp', confirmNotSent: true, clientRequestId: crypto.randomUUID() });
      assert.equal(res.json().error.code, 'list_not_published');
    });

    it('lançamento válido: 201 simulated, notSent, candidatos locais gravados', async () => {
      launchKey = crypto.randomUUID();
      const res = await api(masterA, 'POST', '/api/dsp/launch', { listId, channel: 'whatsapp', confirmNotSent: true, clientRequestId: launchKey });
      assert.equal(res.statusCode, 201, res.body);
      const body = res.json();
      assert.equal(body.status, 'simulated');
      assert.equal(body.notSent, true);
      assert.equal(body.automaticDispatch, false);
      assert.equal(body.audienceSize, 1);
      launchedCampaignId = body.id;
      assert.equal(await countRows("SELECT count(*)::int AS n FROM dsp_campaign_candidates WHERE campaign_id = $1 AND state = 'simulated_not_sent'", [launchedCampaignId]), 1);
      assert.equal(await countRows("SELECT count(*)::int AS n FROM dsp_campaign_events WHERE campaign_id = $1 AND event_type = 'simulated'", [launchedCampaignId]), 1);
    });

    it('clientRequestId ausente, malformado ou não UUID responde 400 sem gravar', async () => {
      const before = await countRows('SELECT count(*)::int AS n FROM dsp_launch_requests WHERE organization_id = $1', [orgA]);
      const campaignsBefore = await countRows('SELECT count(*)::int AS n FROM dsp_campaigns WHERE organization_id = $1', [orgA]);
      for (const clientRequestId of [undefined, '', 'abc', 42, '00000000-0000-4000-8000-00000000000g']) {
        const res = await api(masterA, 'POST', '/api/dsp/launch', { listId, channel: 'whatsapp', confirmNotSent: true, clientRequestId });
        assert.equal(res.statusCode, 400, JSON.stringify(clientRequestId));
        assert.equal(res.json().error.code, 'validation_error');
      }
      assert.equal(await countRows('SELECT count(*)::int AS n FROM dsp_launch_requests WHERE organization_id = $1', [orgA]), before);
      assert.equal(await countRows('SELECT count(*)::int AS n FROM dsp_campaigns WHERE organization_id = $1', [orgA]), campaignsBefore);
    });

    it('repetir o lançamento com a mesma chave e o mesmo payload devolve a mesma campanha (200) sem nova escrita', async () => {
      const before = {
        campaigns: await countRows('SELECT count(*)::int AS n FROM dsp_campaigns WHERE organization_id = $1', [orgA]),
        candidates: await countRows('SELECT count(*)::int AS n FROM dsp_campaign_candidates WHERE organization_id = $1', [orgA]),
        events: await countRows('SELECT count(*)::int AS n FROM dsp_campaign_events WHERE organization_id = $1', [orgA]),
        audit: await countRows("SELECT count(*)::int AS n FROM audit_events WHERE organization_id = $1 AND action = 'dsp_campaign_simulated'", [orgA]),
      };
      const first = await api(masterA, 'GET', `/api/dsp/campaigns/${launchedCampaignId}`);
      const res = await api(masterA, 'POST', '/api/dsp/launch', { listId, channel: 'whatsapp', confirmNotSent: true, clientRequestId: launchKey });
      assert.equal(res.statusCode, 200, res.body);
      assert.equal(res.json().id, launchedCampaignId);
      assert.equal(res.json().status, 'simulated');
      // A resposta de lançamento acrescenta só a mensagem de "não enviado" ao detalhe da campanha.
      const { message: _message, ...replayed } = res.json();
      assert.match(String(_message), /Nenhuma mensagem foi enviada/);
      assert.deepEqual(replayed, first.json());
      assert.deepEqual(
        {
          campaigns: await countRows('SELECT count(*)::int AS n FROM dsp_campaigns WHERE organization_id = $1', [orgA]),
          candidates: await countRows('SELECT count(*)::int AS n FROM dsp_campaign_candidates WHERE organization_id = $1', [orgA]),
          events: await countRows('SELECT count(*)::int AS n FROM dsp_campaign_events WHERE organization_id = $1', [orgA]),
          audit: await countRows("SELECT count(*)::int AS n FROM audit_events WHERE organization_id = $1 AND action = 'dsp_campaign_simulated'", [orgA]),
        },
        before,
      );
    });

    it('mesma chave com outro payload responde 409 idempotency_conflict e não grava nada', async () => {
      const campaignsBefore = await countRows('SELECT count(*)::int AS n FROM dsp_campaigns WHERE organization_id = $1', [orgA]);
      const res = await api(masterA, 'POST', '/api/dsp/launch', { listId, channel: 'whatsapp', confirmNotSent: true, clientRequestId: launchKey, name: 'Outro nome de campanha' });
      assert.equal(res.statusCode, 409, res.body);
      assert.equal(res.json().error.code, 'idempotency_conflict');
      assert.ok(!res.body.includes(launchKey), 'a chave não deve aparecer na resposta de erro');
      assert.equal(await countRows('SELECT count(*)::int AS n FROM dsp_campaigns WHERE organization_id = $1', [orgA]), campaignsBefore);
      const audit = await countRows(
        "SELECT count(*)::int AS n FROM audit_events WHERE organization_id = $1 AND detail::text LIKE '%' || $2 || '%'", [orgA, launchKey]);
      assert.equal(audit, 0, 'a chave não pode ser gravada na auditoria');
    });

    it('lista publicada vencida não é lançada (list_expired) e não grava nada', async () => {
      const expired = (await admin.query(
        `INSERT INTO lst_lists(organization_id, name, title, valid_until, channel, audience_statuses, status, published_at)
         VALUES ($1, 'Lista vencida sintética', 'Oferta vencida', '2000-01-01', 'whatsapp', '{Ativo}', 'published', now()) RETURNING id`,
        [orgA],
      )).rows[0].id;
      const before = await countRows('SELECT count(*)::int AS n FROM dsp_campaigns WHERE organization_id = $1', [orgA]);
      const res = await api(masterA, 'POST', '/api/dsp/launch', { listId: expired, channel: 'whatsapp', confirmNotSent: true, clientRequestId: crypto.randomUUID() });
      assert.equal(res.statusCode, 409);
      assert.equal(res.json().error.code, 'list_expired');
      assert.equal(await countRows('SELECT count(*)::int AS n FROM dsp_campaigns WHERE organization_id = $1', [orgA]), before);
    });

    it('repetir a simulação de campanha já simulada é idempotente', async () => {
      const res = await api(masterA, 'POST', `/api/dsp/campaigns/${launchedCampaignId}/simulate`, { confirmNotSent: true });
      assert.equal(res.statusCode, 200);
      assert.equal(res.json().status, 'simulated');
      assert.equal(await countRows('SELECT count(*)::int AS n FROM dsp_campaign_candidates WHERE campaign_id = $1', [launchedCampaignId]), 1);
      assert.equal(await countRows('SELECT count(*)::int AS n FROM dsp_campaign_events WHERE campaign_id = $1', [launchedCampaignId]), 1);
    });

    it('mesmo público dentro da janela de 7 dias: 409 audience_empty e nenhuma escrita', async () => {
      const campaignsBefore = await countRows('SELECT count(*)::int AS n FROM dsp_campaigns WHERE organization_id = $1', [orgA]);
      const candidatesBefore = await countRows('SELECT count(*)::int AS n FROM dsp_campaign_candidates WHERE organization_id = $1', [orgA]);
      const res = await api(masterA, 'POST', '/api/dsp/launch', { listId, channel: 'whatsapp', confirmNotSent: true, clientRequestId: crypto.randomUUID() });
      assert.equal(res.statusCode, 409);
      assert.equal(res.json().error.code, 'audience_empty');
      assert.equal(await countRows('SELECT count(*)::int AS n FROM dsp_campaigns WHERE organization_id = $1', [orgA]), campaignsBefore);
      assert.equal(await countRows('SELECT count(*)::int AS n FROM dsp_campaign_candidates WHERE organization_id = $1', [orgA]), candidatesBefore);
    });
  });

  describe('campanhas: estados, idempotência e métricas', () => {
    let campaignId: string;
    let simulatedId: string;

    before(async () => {
      // Fixtures diretas para estados que a API ainda não cria sozinha (agendada sem simulação).
      const r = await admin.query(
        `INSERT INTO dsp_campaigns(organization_id, name, channel, status, audience_size, scheduled_at) VALUES ($1, 'Campanha sintética', 'whatsapp', 'scheduled', 2, now() + interval '1 day') RETURNING id`,
        [orgA],
      );
      campaignId = r.rows[0].id;
      const s = await admin.query(
        `INSERT INTO dsp_campaigns(organization_id, name, channel, status, audience_size, simulated_at) VALUES ($1, 'Simulada sintética', 'whatsapp', 'simulated', 1, now()) RETURNING id`,
        [orgA],
      );
      simulatedId = s.rows[0].id;
      await admin.query(`INSERT INTO dsp_campaign_events(organization_id, campaign_id, event_type) VALUES ($1, $2, 'simulated')`, [orgA, simulatedId]);
    });

    it('detalhe e lista mostram "não enviado" e nunca status de envio', async () => {
      const res = await api(masterA, 'GET', `/api/dsp/campaigns/${campaignId}`);
      assert.equal(res.statusCode, 200);
      assert.equal(res.json().notSent, true);
      assert.equal(res.json().automaticDispatch, false);
      assert.ok(!['sent', 'delivered', 'read', 'enviada', 'entregue'].includes(res.json().status));
      const list = await api(masterA, 'GET', '/api/dsp/campaigns?status=scheduled');
      assert.ok(list.json().items.some((i: any) => i.id === campaignId));
    });

    it('métricas: somente fatos persistidos; entrega, leitura, clique, resposta, conversão e custo são nulos', async () => {
      const res = await api(masterA, 'GET', `/api/dsp/campaigns/${simulatedId}/metrics`);
      assert.equal(res.statusCode, 200);
      const m = res.json();
      assert.equal(m.notSent, true);
      assert.equal(m.simulatedRuns, 1);
      for (const k of ['delivered', 'read', 'clicks', 'responses', 'conversions', 'failures', 'costCents']) {
        assert.equal(m[k], null, k);
      }
    });

    it('destinatários exigem dsp.recipients.view e contact.read; sem elas, 403', async () => {
      assert.equal((await api(viewerA, 'GET', `/api/dsp/campaigns/${launchedCampaignId}/recipients`)).statusCode, 403);
    });

    it('pausar é idempotente; retomar e encerrar seguem a máquina de estados', async () => {
      const p1 = await api(masterA, 'POST', `/api/dsp/campaigns/${campaignId}/pause`);
      assert.equal(p1.json().status, 'paused');
      const p2 = await api(masterA, 'POST', `/api/dsp/campaigns/${campaignId}/pause`);
      assert.equal(p2.statusCode, 200);
      assert.equal(p2.json().status, 'paused');
      assert.equal((await api(masterA, 'POST', `/api/dsp/campaigns/${campaignId}/resume`)).json().status, 'scheduled');
      const e1 = await api(masterA, 'POST', `/api/dsp/campaigns/${campaignId}/end`);
      assert.equal(e1.json().status, 'ended');
      assert.ok(e1.json().endedAt);
      assert.equal((await api(masterA, 'POST', `/api/dsp/campaigns/${campaignId}/end`)).json().status, 'ended');
      const bad = await api(masterA, 'POST', `/api/dsp/campaigns/${campaignId}/resume`);
      assert.equal(bad.statusCode, 409);
      assert.equal(bad.json().error.code, 'campaign_state_invalid');
      assert.equal((await admin.query('SELECT status FROM dsp_campaigns WHERE id = $1', [campaignId])).rows[0].status, 'ended');
    });

    it('campanha simulada é estado final: pausar responde 409 sem alterar', async () => {
      assert.equal((await api(masterA, 'POST', `/api/dsp/campaigns/${simulatedId}/pause`)).statusCode, 409);
      assert.equal((await admin.query('SELECT status FROM dsp_campaigns WHERE id = $1', [simulatedId])).rows[0].status, 'simulated');
    });

    it('pausar exige dsp.pause: visualizador recebe 403', async () => {
      const fresh = (await admin.query(
        `INSERT INTO dsp_campaigns(organization_id, name, channel, status, scheduled_at) VALUES ($1, 'Outra sintética', 'whatsapp', 'scheduled', now() + interval '1 day') RETURNING id`, [orgA])).rows[0].id;
      assert.equal((await api(viewerA, 'POST', `/api/dsp/campaigns/${fresh}/pause`)).statusCode, 403);
      assert.equal((await admin.query('SELECT status FROM dsp_campaigns WHERE id = $1', [fresh])).rows[0].status, 'scheduled');
    });

    it('eventos de simulação são append-only para o papel de runtime', async () => {
      const c = await pool.connect();
      try {
        await c.query('BEGIN');
        await c.query("SELECT set_config('app.org_id', $1, true)", [orgA]);
        await assert.rejects(c.query('DELETE FROM dsp_campaign_events WHERE campaign_id = $1', [simulatedId]), /permission denied/);
        await c.query('ROLLBACK');
      } finally {
        c.release();
      }
    });

    it('campanha de outro tenant responde 404 em todas as ações', async () => {
      assert.equal((await api(masterB, 'GET', `/api/dsp/campaigns/${campaignId}`)).statusCode, 404);
      assert.equal((await api(masterB, 'POST', `/api/dsp/campaigns/${simulatedId}/end`)).statusCode, 404);
      assert.equal((await api(masterB, 'GET', `/api/dsp/campaigns/${campaignId}/metrics`)).statusCode, 404);
    });

    it('modo customer bloqueia gravação e leitura de simulações locais', async () => {
      const customerApp = await buildApp(
        { ...cfg, deploymentMode: 'customer' }, pool, latestMigrationVersion(), await hashPassword('dummy-login-password'),
      );
      const customerApi = (method: string, url: string, payload?: unknown) => customerApp.inject({
        method: method as any,
        url,
        cookies: { ds_session: masterA.cookie },
        payload: payload as any,
      });
      try {
        const listId = (await admin.query('SELECT list_id FROM dsp_campaigns WHERE id = $1', [launchedCampaignId])).rows[0].list_id as string;
        const campaignsBefore = await countRows('SELECT count(*)::int AS n FROM dsp_campaigns WHERE organization_id = $1', [orgA]);
        const candidatesBefore = await countRows('SELECT count(*)::int AS n FROM dsp_campaign_candidates WHERE organization_id = $1', [orgA]);
        const eventsBefore = await countRows('SELECT count(*)::int AS n FROM dsp_campaign_events WHERE organization_id = $1', [orgA]);

        const blockedLaunch = await customerApi('POST', '/api/dsp/launch', {
          listId, channel: 'whatsapp', confirmNotSent: true, clientRequestId: crypto.randomUUID(),
        });
        assert.equal(blockedLaunch.statusCode, 409);
        assert.equal(blockedLaunch.json().error.code, 'simulation_unavailable');
        const blockedSimulation = await customerApi('POST', `/api/dsp/campaigns/${launchedCampaignId}/simulate`, { confirmNotSent: true });
        assert.equal(blockedSimulation.statusCode, 409);
        assert.equal(blockedSimulation.json().error.code, 'simulation_unavailable');

        const audience = await customerApi('GET', `/api/lst/lists/${listId}/audience`);
        assert.equal(audience.statusCode, 200);
        assert.equal(audience.json().localCandidates, null);
        assert.equal(audience.json().simulationBlockedBy, null);
        assert.ok(!Object.hasOwn(audience.json().excluded, 'localCooldown7d'));
        assert.ok(!audience.json().note.includes('simulação'));

        const channelMetrics = await customerApi('GET', '/api/dsp/metrics/by-channel');
        assert.equal(channelMetrics.statusCode, 409);
        assert.equal(channelMetrics.json().error.code, 'provider_metrics_unavailable');
        const campaignMetrics = await customerApi('GET', `/api/dsp/campaigns/${campaignId}/metrics`);
        assert.equal(campaignMetrics.statusCode, 409);
        assert.equal(campaignMetrics.json().error.code, 'provider_metrics_unavailable');

        const list = await customerApi('GET', '/api/dsp/campaigns?bucket=active');
        assert.equal(list.statusCode, 200);
        assert.ok(list.json().items.every((campaign: { status: string }) => campaign.status !== 'simulated'));
        const detail = await customerApi('GET', `/api/dsp/campaigns/${launchedCampaignId}`);
        assert.equal(detail.statusCode, 404);
        assert.equal(await countRows('SELECT count(*)::int AS n FROM dsp_campaigns WHERE organization_id = $1', [orgA]), campaignsBefore);
        assert.equal(await countRows('SELECT count(*)::int AS n FROM dsp_campaign_candidates WHERE organization_id = $1', [orgA]), candidatesBefore);
        assert.equal(await countRows('SELECT count(*)::int AS n FROM dsp_campaign_events WHERE organization_id = $1', [orgA]), eventsBefore);
      } finally {
        await customerApp.close();
      }
    });
  });

  describe('ciclo de campanha local: rascunho, agendamento, simulação e janela de 7 dias', () => {
    let orgC: string;
    let masterC: Actor;
    let viewerC: Actor;
    let recipientsOnlyC: Actor;
    let productC: string;
    let listW: string;
    let listT: string;
    let listE: string;
    let delta: string;
    let echo: string;
    let foxtrot: string;
    let golf: string;
    let draftId: string;
    let duplicateId: string;
    let otherDraftId: string;

    async function counts() {
      return {
        campaigns: await countRows('SELECT count(*)::int AS n FROM dsp_campaigns WHERE organization_id = $1', [orgC]),
        candidates: await countRows('SELECT count(*)::int AS n FROM dsp_campaign_candidates WHERE organization_id = $1', [orgC]),
        events: await countRows('SELECT count(*)::int AS n FROM dsp_campaign_events WHERE organization_id = $1', [orgC]),
      };
    }

    before(async () => {
      const stamp = Date.now().toString(36) + 'c';
      orgC = await makeOrg(`lst-c-${stamp}`);
      const masterEmail = `master-c-${stamp}@test.local`;
      await makeUser(orgC, await profileId(orgC, 'Master'), 'master', masterEmail);
      masterC = { cookie: await login(`lst-c-${stamp}`, masterEmail), userId: '' };

      const recEmail = `rec-c-${stamp}@test.local`;
      await makeUser(orgC, await customProfile(orgC, 'Destinatários sem contato', ['dsp.view', 'dsp.recipients.view', 'lst.view']), 'consulta', recEmail);
      recipientsOnlyC = { cookie: await login(`lst-c-${stamp}`, recEmail), userId: '' };

      const viewEmail = `view-c-${stamp}@test.local`;
      await makeUser(orgC, await customProfile(orgC, 'Visualizar DSP', ['dsp.view', 'lst.view']), 'consulta', viewEmail);
      viewerC = { cookie: await login(`lst-c-${stamp}`, viewEmail), userId: '' };

      productC = await createProduct(masterC, 'Serviço sintético C', 9000);
      delta = await createContact(masterC, 'Delta Teste', '41977771111', 'quartz.ab@example.test');
      echo = await createContact(masterC, 'Echo Teste', '51966662222', 'nimbus.zz@example.test');
      foxtrot = await createContact(masterC, 'Foxtrot Teste', '61955553333', 'violet.kk@example.test');
      golf = await createContact(masterC, 'Golf Teste', '71944444444', 'harbor.qq@example.test');
      await grantConsent(masterC, delta);
      await grantConsent(masterC, echo);
      await grantConsent(masterC, golf);
      const inact = await api(masterC, 'PATCH', `/api/contacts/${golf}`, { status: 'Inativo', statusReason: 'Sintético de teste' });
      assert.equal(inact.statusCode, 200, inact.body);

      // Simulação antiga (8 dias): candidato de Echo fora da janela não bloqueia nova simulação.
      const old = await admin.query(
        `INSERT INTO dsp_campaigns(organization_id, name, channel, status, audience_size, simulated_at) VALUES ($1, 'Antiga sintética', 'whatsapp', 'simulated', 1, now() - interval '8 days') RETURNING id`,
        [orgC],
      );
      await admin.query(
        `INSERT INTO dsp_campaign_candidates(organization_id, campaign_id, contact_id, channel, state) VALUES ($1, $2, $3, 'whatsapp', 'simulated_not_sent')`,
        [orgC, old.rows[0].id, echo],
      );

      const w = await api(masterC, 'POST', '/api/lst/lists', await fullListPayload('Lista ciclo WhatsApp', [productC], { audience: { statuses: ['Ativo', 'Inativo'] } }));
      listW = w.json().id;
      assert.equal((await api(masterC, 'POST', `/api/lst/lists/${listW}/publish`)).statusCode, 201);
      const t = await api(masterC, 'POST', '/api/lst/lists', await fullListPayload('Lista ciclo Telegram', [productC], { channel: 'telegram' }));
      listT = t.json().id;
      assert.equal((await api(masterC, 'POST', `/api/lst/lists/${listT}/publish`)).statusCode, 201);
      const e = await api(masterC, 'POST', '/api/lst/lists', await fullListPayload('Lista ciclo e-mail', [productC], { channel: 'email' }));
      listE = e.json().id;
      assert.equal((await api(masterC, 'POST', `/api/lst/lists/${listE}/publish`)).statusCode, 201);
    });

    it('rascunho: cria vinculado à lista, valida entrada e não grava em falha ou sem permissão', async () => {
      const before = await counts();
      assert.equal((await api(masterC, 'POST', '/api/dsp/campaigns', { listId: listW, channel: 'sms' })).statusCode, 400);
      assert.equal((await api(masterC, 'POST', '/api/dsp/campaigns', { channel: 'whatsapp' })).statusCode, 400);
      assert.equal((await api(masterC, 'POST', '/api/dsp/campaigns', { listId: crypto.randomUUID(), channel: 'whatsapp' })).statusCode, 404);
      const mismatch = await api(masterC, 'POST', '/api/dsp/campaigns', { listId: listW, channel: 'telegram' });
      assert.equal(mismatch.json().error.code, 'channel_mismatch');
      assert.equal((await api(recipientsOnlyC, 'POST', '/api/dsp/campaigns', { listId: listW, channel: 'whatsapp' })).statusCode, 403);
      assert.deepEqual(await counts(), before);

      const ok = await api(masterC, 'POST', '/api/dsp/campaigns', { listId: listW, channel: 'whatsapp', name: 'Campanha ciclo' });
      assert.equal(ok.statusCode, 201, ok.body);
      assert.equal(ok.json().status, 'draft');
      assert.equal(ok.json().revision, 1);
      assert.equal(ok.json().automaticDispatch, false);
      assert.equal(ok.json().audienceSize, 0);
      draftId = ok.json().id;
    });

    it('edição versionada: conflito, validação e alteração apenas do rascunho', async () => {
      assert.equal((await api(masterC, 'PUT', `/api/dsp/campaigns/${draftId}`, { name: 'Xy', expectedRevision: 9 })).json().error.code, 'version_conflict');
      assert.equal((await api(masterC, 'PUT', `/api/dsp/campaigns/${draftId}`, { name: 'A', expectedRevision: 1 })).statusCode, 400);
      const ok = await api(masterC, 'PUT', `/api/dsp/campaigns/${draftId}`, { name: 'Rascunho editado', expectedRevision: 1 });
      assert.equal(ok.statusCode, 200, ok.body);
      assert.equal(ok.json().revision, 2);
      assert.equal(ok.json().name, 'Rascunho editado');
    });

    it('duplicação cria novo rascunho e não altera a original', async () => {
      const res = await api(masterC, 'POST', `/api/dsp/campaigns/${draftId}/duplicate`);
      assert.equal(res.statusCode, 201, res.body);
      assert.equal(res.json().status, 'draft');
      assert.equal(res.json().sourceCampaignId, draftId);
      assert.equal(res.json().name, 'Rascunho editado (cópia)');
      duplicateId = res.json().id;
      const original = (await api(masterC, 'GET', `/api/dsp/campaigns/${draftId}`)).json();
      assert.equal(original.name, 'Rascunho editado');
      assert.equal(original.revision, 2);
    });

    it('agendamento é metadado: fuso explícito, futuro, sem candidatos nem eventos', async () => {
      const before = await counts();
      assert.equal((await api(masterC, 'POST', `/api/dsp/campaigns/${draftId}/schedule`, { scheduledAt: '2099-06-01T10:00:00' })).statusCode, 400);
      assert.equal((await api(masterC, 'POST', `/api/dsp/campaigns/${draftId}/schedule`, { scheduledAt: '2000-01-01T10:00:00Z' })).statusCode, 400);
      assert.equal((await api(masterC, 'POST', `/api/dsp/campaigns/${draftId}/schedule`, {})).statusCode, 400);
      const res = await api(masterC, 'POST', `/api/dsp/campaigns/${draftId}/schedule`, { scheduledAt: '2099-06-01T10:00:00-03:00' });
      assert.equal(res.statusCode, 200, res.body);
      assert.equal(res.json().status, 'scheduled');
      assert.equal(res.json().scheduledAt, '2099-06-01T13:00:00.000Z');
      assert.equal(res.json().automaticDispatch, false);
      assert.match(res.json().message, /não dispara automaticamente/);
      const again = await api(masterC, 'POST', `/api/dsp/campaigns/${draftId}/schedule`, { scheduledAt: '2099-06-01T13:00:00Z' });
      assert.equal(again.statusCode, 200);
      assert.equal(again.json().revision, res.json().revision);
      assert.deepEqual(await counts(), { ...before, campaigns: before.campaigns });
      assert.equal((await api(masterC, 'PUT', `/api/dsp/campaigns/${draftId}`, { name: 'Tentativa', expectedRevision: 3 })).json().error.code, 'campaign_not_draft');
    });

    it('simulação de canal bloqueado ou sem permissão não grava nada', async () => {
      const t = await api(masterC, 'POST', '/api/dsp/campaigns', { listId: listT, channel: 'telegram' });
      const tDraft = t.json().id;
      const blocked = await api(masterC, 'POST', `/api/dsp/campaigns/${tDraft}/simulate`, { confirmNotSent: true });
      assert.equal(blocked.statusCode, 409);
      assert.equal(blocked.json().error.code, 'channel_blocked');
      assert.equal((await api(masterC, 'GET', `/api/dsp/campaigns/${tDraft}`)).json().status, 'draft');

      const e = await api(masterC, 'POST', '/api/dsp/campaigns', { listId: listE, channel: 'email' });
      const eRes = await api(masterC, 'POST', `/api/dsp/campaigns/${e.json().id}/simulate`, { confirmNotSent: true });
      assert.equal(eRes.json().error.code, 'channel_not_available');

      const before = await counts();
      assert.equal((await api(masterC, 'POST', `/api/dsp/campaigns/${draftId}/simulate`, {})).statusCode, 400);
      assert.equal((await api(viewerC, 'POST', `/api/dsp/campaigns/${draftId}/simulate`, { confirmNotSent: true })).statusCode, 403);
      assert.deepEqual(await counts(), before);
    });

    it('simulação válida grava candidatos Ativo com consentimento vigente, sem inativos nem sem consentimento', async () => {
      const res = await api(masterC, 'POST', `/api/dsp/campaigns/${draftId}/simulate`, { confirmNotSent: true });
      assert.equal(res.statusCode, 200, res.body);
      assert.equal(res.json().status, 'simulated');
      assert.equal(res.json().notSent, true);
      assert.equal(res.json().automaticDispatch, false);
      assert.equal(res.json().audienceSize, 2);
      const rows = (await admin.query(
        `SELECT contact_id, state FROM dsp_campaign_candidates WHERE campaign_id = $1 ORDER BY contact_id`, [draftId])).rows;
      assert.equal(rows.length, 2);
      assert.ok(rows.every((r) => r.state === 'simulated_not_sent'));
      const ids = rows.map((r) => r.contact_id).sort();
      assert.deepEqual(ids, [delta, echo].sort());
      assert.equal(await countRows("SELECT count(*)::int AS n FROM dsp_campaign_events WHERE campaign_id = $1 AND event_type = 'simulated'", [draftId]), 1);
      assert.equal(await countRows("SELECT count(*)::int AS n FROM audit_events WHERE organization_id = $1 AND action = 'dsp_campaign_simulated' AND object_id = $2", [orgC, draftId]), 1);
    });

    it('simular de novo a mesma campanha é idempotente', async () => {
      const before = await counts();
      const res = await api(masterC, 'POST', `/api/dsp/campaigns/${draftId}/simulate`, { confirmNotSent: true });
      assert.equal(res.statusCode, 200);
      assert.equal(res.json().audienceSize, 2);
      assert.deepEqual(await counts(), before);
    });

    it('janela local de 7 dias: nova campanha do mesmo público vira audience_empty sem escrita', async () => {
      const created = await api(masterC, 'POST', '/api/dsp/campaigns', { listId: listW, channel: 'whatsapp' });
      otherDraftId = created.json().id;
      const before = await counts();
      const res = await api(masterC, 'POST', `/api/dsp/campaigns/${otherDraftId}/simulate`, { confirmNotSent: true });
      assert.equal(res.statusCode, 409);
      assert.equal(res.json().error.code, 'audience_empty');
      assert.deepEqual(res.json().error.details.excluded, { withoutPromotionalConsent: 1, inactiveOrLostStatus: 1, localCooldown7d: 2 });
      assert.equal((await api(masterC, 'GET', `/api/dsp/campaigns/${otherDraftId}`)).json().status, 'draft');
      assert.deepEqual(await counts(), before);
    });

    it('prévia distingue candidatos locais atuais dos bloqueios de envio real', async () => {
      const listRes = (await api(masterC, 'GET', `/api/lst/lists/${listW}/audience`)).json();
      assert.equal(listRes.matched, 4);
      assert.equal(listRes.localCandidates, 0);
      assert.equal(listRes.excluded.localCooldown7d, 2);
      assert.equal(listRes.excluded.inactiveOrLostStatus, 1);
      assert.equal(listRes.excluded.withoutPromotionalConsent, 1);
      assert.ok(listRes.realSendBlockedBy.length > 0);
      assert.equal(listRes.eligible, undefined);
    });

    it('destinatários: campos mínimos, mascarados, paginados e filtrados', async () => {
      const res = await api(masterC, 'GET', `/api/dsp/campaigns/${draftId}/recipients`);
      assert.equal(res.statusCode, 200, res.body);
      const body = res.json();
      assert.equal(body.count, 2);
      assert.equal(body.items.length, 2);
      for (const item of body.items) {
        // Sem relationship: "Paciente" revelaria contexto de Saúde (decisão local de 2026-12-09).
        assert.deepEqual(Object.keys(item).sort(), ['category', 'channel', 'name', 'phoneMasked', 'state']);
        assert.equal(item.state, 'simulated_not_sent');
        assert.equal(item.channel, 'whatsapp');
        assert.ok(item.phoneMasked.includes('*'));
      }
      assert.ok(!res.body.includes('quartz.ab@example.test'));
      assert.ok(!res.body.includes('41977771111'));
      assert.ok(!res.body.includes(delta));
      const page1 = (await api(masterC, 'GET', `/api/dsp/campaigns/${draftId}/recipients?limit=1&offset=0`)).json();
      const page2 = (await api(masterC, 'GET', `/api/dsp/campaigns/${draftId}/recipients?limit=1&offset=1`)).json();
      assert.equal(page1.items.length, 1);
      assert.equal(page2.items.length, 1);
      assert.notEqual(page1.items[0].name, page2.items[0].name);
      assert.equal((await api(masterC, 'GET', `/api/dsp/campaigns/${draftId}/recipients?state=simulated_not_sent`)).json().count, 2);
      assert.equal((await api(masterC, 'GET', `/api/dsp/campaigns/${draftId}/recipients?state=delivered`)).statusCode, 400);
      assert.equal((await api(recipientsOnlyC, 'GET', `/api/dsp/campaigns/${draftId}/recipients`)).statusCode, 403);
      assert.equal((await api(viewerC, 'GET', `/api/dsp/campaigns/${draftId}/recipients`)).statusCode, 403);
    });

    it('métricas contam apenas o snapshot simulated; o restante é nulo', async () => {
      const m = (await api(masterC, 'GET', `/api/dsp/campaigns/${draftId}/metrics`)).json();
      assert.equal(m.simulatedRuns, 1);
      assert.equal(m.audienceSize, 2);
      assert.equal(m.candidateStates.simulated_not_sent, 2);
      for (const k of ['delivered', 'read', 'clicks', 'responses', 'conversions', 'failures', 'costCents']) assert.equal(m[k], null, k);
    });

    it('simulada é estado final: pausar, agendar, editar e encerrar respondem 409; trigger bloqueia alteração direta', async () => {
      assert.equal((await api(masterC, 'POST', `/api/dsp/campaigns/${draftId}/pause`)).json().error.code, 'campaign_state_invalid');
      assert.equal((await api(masterC, 'POST', `/api/dsp/campaigns/${draftId}/schedule`, { scheduledAt: '2099-06-01T10:00:00Z' })).json().error.code, 'campaign_state_invalid');
      assert.equal((await api(masterC, 'PUT', `/api/dsp/campaigns/${draftId}`, { name: 'Tentativa', expectedRevision: 3 })).json().error.code, 'campaign_not_draft');
      assert.equal((await api(masterC, 'POST', `/api/dsp/campaigns/${draftId}/end`)).json().error.code, 'campaign_state_invalid');
      const c = await pool.connect();
      try {
        await c.query('BEGIN');
        await c.query("SELECT set_config('app.org_id', $1, true)", [orgC]);
        await assert.rejects(c.query("UPDATE dsp_campaigns SET name = 'Alterada' WHERE id = $1", [draftId]), /conteúdo alterado/);
        await c.query('ROLLBACK');
      } finally {
        c.release();
      }
    });

    it('agendada pode ser encerrada e não retoma depois', async () => {
      const d = (await api(masterC, 'POST', '/api/dsp/campaigns', { listId: listW, channel: 'whatsapp' })).json().id;
      await api(masterC, 'POST', `/api/dsp/campaigns/${d}/schedule`, { scheduledAt: '2099-07-01T10:00:00Z' });
      assert.equal((await api(masterC, 'POST', `/api/dsp/campaigns/${d}/end`)).json().status, 'ended');
      assert.equal((await api(masterC, 'POST', `/api/dsp/campaigns/${d}/resume`)).json().error.code, 'campaign_state_invalid');
    });

    it('isolamento: outra organização não lê, simula, lista destinatários nem duplica', async () => {
      assert.equal((await api(masterA, 'GET', `/api/dsp/campaigns/${draftId}`)).statusCode, 404);
      assert.equal((await api(masterA, 'POST', `/api/dsp/campaigns/${draftId}/simulate`, { confirmNotSent: true })).statusCode, 404);
      assert.equal((await api(masterA, 'GET', `/api/dsp/campaigns/${draftId}/recipients`)).statusCode, 404);
      assert.equal((await api(masterB, 'POST', `/api/dsp/campaigns/${duplicateId}/duplicate`)).statusCode, 404);
      assert.equal((await api(masterA, 'POST', '/api/dsp/campaigns', { listId: listW, channel: 'whatsapp' })).statusCode, 404);
    });
  });

  describe('isolamento tenant em listas', () => {
    let listIdA: string;

    before(async () => {
      listIdA = (await api(masterA, 'POST', '/api/lst/lists', { name: 'Lista do tenant A' })).json().id;
    });

    it('outra organização não lê, edita, publica nem duplica a lista', async () => {
      assert.equal((await api(masterB, 'GET', `/api/lst/lists/${listIdA}`)).statusCode, 404);
      assert.equal((await api(masterB, 'PUT', `/api/lst/lists/${listIdA}`, { name: 'Invasão', expectedRevision: 1 })).statusCode, 404);
      assert.equal((await api(masterB, 'POST', `/api/lst/lists/${listIdA}/publish`)).statusCode, 404);
      assert.equal((await api(masterB, 'POST', `/api/lst/lists/${listIdA}/duplicate`)).statusCode, 404);
    });

    it('produto de outro tenant não entra em lista de outro tenant', async () => {
      const res = await api(masterB, 'POST', '/api/lst/lists', { name: 'Lista B com produto A', items: [{ productId: productA, discountPercent: 0 }] });
      assert.equal(res.statusCode, 400);
    });

    it('rota com UUID inválido responde 404', async () => {
      assert.equal((await api(masterA, 'GET', '/api/lst/lists/nao-e-uuid')).statusCode, 404);
    });
  });

  describe('permissões negativas: lst.publish, dsp.report, dsp.end e ausência de lst.view', () => {
    let semLstView: Actor;
    let listaSemPublicar: Actor;
    let pausaSemEncerrar: Actor;
    let publishedId = '';
    let draftListId = '';
    let draftCampaignId = '';
    let scheduledId = '';

    before(async () => {
      const slug = (await admin.query('SELECT slug FROM organizations WHERE id = $1', [orgA])).rows[0].slug as string;
      const stamp = Date.now().toString(36) + 'n';
      const mk = async (label: string, perms: string[]): Promise<Actor> => {
        const email = `${label}-${stamp}@test.local`;
        await makeUser(orgA, await customProfile(orgA, `Perfil ${label} ${stamp}`, perms), 'consulta', email);
        return { cookie: await login(slug, email), userId: '' };
      };
      semLstView = await mk('sem-lst-view', ['dsp.view', 'dsp.manage', 'dsp.launch', 'dsp.pause', 'dsp.end', 'dsp.report', 'dsp.recipients.view', 'lst.manage', 'lst.publish', 'contact.read']);
      listaSemPublicar = await mk('lista-sem-publicar', ['lst.view', 'lst.manage', 'dsp.view']);
      pausaSemEncerrar = await mk('pausa-sem-encerrar', ['dsp.view', 'dsp.pause', 'lst.view']);

      const pub = await api(masterA, 'POST', '/api/lst/lists', await fullListPayload('Lista permissões negativas', [productA]));
      publishedId = pub.json().id;
      assert.equal((await api(masterA, 'POST', `/api/lst/lists/${publishedId}/publish`)).statusCode, 201);
      const draft = await api(masterA, 'POST', '/api/lst/lists', await fullListPayload('Lista rascunho negativa', [productA]));
      draftListId = draft.json().id;

      const camp = await api(masterA, 'POST', '/api/dsp/campaigns', { listId: publishedId, channel: 'whatsapp', name: 'Campanha rascunho negativa' });
      assert.equal(camp.statusCode, 201, camp.body);
      draftCampaignId = camp.json().id;

      scheduledId = (await admin.query(
        `INSERT INTO dsp_campaigns(organization_id, name, channel, status, scheduled_at) VALUES ($1, 'Agendada negativa', 'whatsapp', 'scheduled', now() + interval '1 day') RETURNING id`,
        [orgA],
      )).rows[0].id;
    });

    it('lst.publish: perfil só com lst.manage recebe 403 ao publicar e ao encerrar; estado não muda', async () => {
      assert.equal((await api(listaSemPublicar, 'POST', `/api/lst/lists/${draftListId}/publish`)).statusCode, 403);
      assert.equal((await admin.query('SELECT status FROM lst_lists WHERE id = $1', [draftListId])).rows[0].status, 'draft');
      assert.equal((await api(listaSemPublicar, 'POST', `/api/lst/lists/${publishedId}/end`)).statusCode, 403);
      assert.equal((await admin.query('SELECT status FROM lst_lists WHERE id = $1', [publishedId])).rows[0].status, 'published');
    });

    it('dsp.report: sem a permissão, métricas respondem 403 (o responsável ainda vê o detalhe)', async () => {
      assert.equal((await api(viewerA, 'GET', `/api/dsp/campaigns/${scheduledId}/metrics`)).statusCode, 403);
      assert.equal((await api(masterA, 'GET', `/api/dsp/campaigns/${scheduledId}/metrics`)).statusCode, 200);
    });

    it('DSP-02: agrega indicadores locais por canal, sem confundir simulação com envio e isolando tenant', async () => {
      assert.equal((await api(viewerA, 'GET', '/api/dsp/metrics/by-channel')).statusCode, 403);
      for (const actor of [masterA, masterB]) {
        const response = await api(actor, 'GET', '/api/dsp/metrics/by-channel');
        assert.equal(response.statusCode, 200);
        const body = response.json();
        assert.equal(body.scope, 'organization_all_time');
        assert.equal(body.notSent, true);
        assert.deepEqual(body.items.map((item: any) => item.channel), ['whatsapp', 'telegram', 'email']);
        assert.ok(body.items.every((item: any) => [item.delivered, item.read, item.clicks, item.responses, item.conversions, item.failures, item.costCents].every((v: unknown) => v === null)));
        const orgId = actor === masterA ? orgA : orgB;
        const expected = Number((await admin.query("SELECT count(*)::int AS n FROM dsp_campaigns WHERE organization_id = $1 AND channel = 'whatsapp'", [orgId])).rows[0].n);
        assert.equal(body.items[0].campaigns, expected);
      }
    });

    it('dsp.end: sem a permissão, encerrar responde 403 e a campanha permanece agendada', async () => {
      assert.equal((await api(pausaSemEncerrar, 'POST', `/api/dsp/campaigns/${scheduledId}/end`)).statusCode, 403);
      assert.equal((await admin.query('SELECT status FROM dsp_campaigns WHERE id = $1', [scheduledId])).rows[0].status, 'scheduled');
    });

    it('sem lst.view: rotas de lista respondem 403 antes de qualquer leitura', async () => {
      assert.equal((await api(semLstView, 'GET', '/api/lst/lists')).statusCode, 403);
      assert.equal((await api(semLstView, 'GET', `/api/lst/lists/${publishedId}`)).statusCode, 403);
      assert.equal((await api(semLstView, 'GET', `/api/lst/lists/${publishedId}/audience`)).statusCode, 403);
    });

    it('sem lst.view: criar campanha, lançar, simular e trocar lista ou canal respondem 403', async () => {
      const before = await countRows('SELECT count(*)::int AS n FROM dsp_campaigns WHERE organization_id = $1', [orgA]);
      assert.equal((await api(semLstView, 'POST', '/api/dsp/campaigns', { listId: publishedId, channel: 'whatsapp' })).statusCode, 403);
      assert.equal((await api(semLstView, 'POST', '/api/dsp/launch', { listId: publishedId, channel: 'whatsapp', confirmNotSent: true, clientRequestId: crypto.randomUUID() })).statusCode, 403);
      assert.equal((await api(semLstView, 'POST', `/api/dsp/campaigns/${draftCampaignId}/simulate`, { confirmNotSent: true })).statusCode, 403);
      assert.equal((await api(semLstView, 'PUT', `/api/dsp/campaigns/${draftCampaignId}`, { listId: draftListId, expectedRevision: 1 })).statusCode, 403);
      assert.equal((await api(semLstView, 'PUT', `/api/dsp/campaigns/${draftCampaignId}`, { channel: 'telegram', expectedRevision: 1 })).statusCode, 403);
      assert.equal(await countRows('SELECT count(*)::int AS n FROM dsp_campaigns WHERE organization_id = $1', [orgA]), before);
      assert.equal((await admin.query('SELECT revision, list_id FROM dsp_campaigns WHERE id = $1', [draftCampaignId])).rows[0].revision, 1);
    });

    it('sem lst.view: editar só o nome do rascunho continua permitido (não lê a lista)', async () => {
      const res = await api(semLstView, 'PUT', `/api/dsp/campaigns/${draftCampaignId}`, { name: 'Nome editado sem lst.view', expectedRevision: 1 });
      assert.equal(res.statusCode, 200, res.body);
      assert.equal(res.json().name, 'Nome editado sem lst.view');
    });

    it('lista inexistente e lista de outro tenant respondem igual (404, sem revelar existência)', async () => {
      const listB = (await api(masterB, 'POST', '/api/lst/lists', { name: 'Lista do tenant B' })).json().id;
      const missing = crypto.randomUUID();
      const cases = [listB, missing];
      const bodies: unknown[] = [];
      for (const listId of cases) {
        const created = await api(masterA, 'POST', '/api/dsp/campaigns', { listId, channel: 'whatsapp' });
        assert.equal(created.statusCode, 404, `criação: ${created.body}`);
        bodies.push(created.json());
        const launched = await api(masterA, 'POST', '/api/dsp/launch', { listId, channel: 'whatsapp', confirmNotSent: true, clientRequestId: crypto.randomUUID() });
        assert.equal(launched.statusCode, 404, `lançamento: ${launched.body}`);
        bodies.push(launched.json());
      }
      assert.deepEqual(bodies[0], bodies[2]);
      assert.deepEqual(bodies[1], bodies[3]);
      assert.deepEqual(bodies[0], { error: { code: 'not_found', message: 'Lista não encontrada' } });
    });
  });

  describe('público e status: a prévia usa audience.statuses; a simulação exige Ativo', () => {
    let perdidoListId = '';

    before(async () => {
      const perdido = await createContact(masterA, 'Perdido Teste', '11900000002', null);
      await grantConsent(masterA, perdido);
      const inact = await api(masterA, 'PATCH', `/api/contacts/${perdido}`, { status: 'Perdido', statusReason: 'Sintético de teste' });
      assert.equal(inact.statusCode, 200, inact.body);
      const created = await api(masterA, 'POST', '/api/lst/lists', await fullListPayload('Lista só perdidos', [productA], { audience: { statuses: ['Perdido'] } }));
      perdidoListId = created.json().id;
      assert.equal((await api(masterA, 'POST', `/api/lst/lists/${perdidoListId}/publish`)).statusCode, 201);
    });

    it('prévia conta só os status escolhidos e explica a exclusão de não ativos', async () => {
      const body = (await api(masterA, 'GET', `/api/lst/lists/${perdidoListId}/audience`)).json();
      assert.equal(body.matched, 1);
      assert.equal(body.excluded.inactiveOrLostStatus, 1);
      assert.equal(body.excluded.withoutPromotionalConsent, 0);
      assert.equal(body.localCandidates, 0);
    });

    it('selecionar somente status não ativo gera 409 audience_empty com exclusões e nada gravado', async () => {
      const before = await countRows('SELECT count(*)::int AS n FROM dsp_campaigns WHERE organization_id = $1', [orgA]);
      const res = await api(masterA, 'POST', '/api/dsp/launch', { listId: perdidoListId, channel: 'whatsapp', confirmNotSent: true, clientRequestId: crypto.randomUUID() });
      assert.equal(res.statusCode, 409, res.body);
      assert.equal(res.json().error.code, 'audience_empty');
      assert.deepEqual(res.json().error.details.excluded, { withoutPromotionalConsent: 0, inactiveOrLostStatus: 1, localCooldown7d: 0 });
      assert.equal(await countRows('SELECT count(*)::int AS n FROM dsp_campaigns WHERE organization_id = $1', [orgA]), before);
    });

    it('contato referenciado por candidato de simulação não pode ser excluído (FK sem cascata)', async () => {
      await assert.rejects(admin.query('DELETE FROM contacts WHERE id = $1', [consentedActiveContact]), /foreign key/i);
      assert.equal(await countRows('SELECT count(*)::int AS n FROM contacts WHERE id = $1', [consentedActiveContact]), 1);
    });
  });

  describe('concorrência em PostgreSQL descartável (tenants isolados por cenário)', () => {
    interface Tenant { orgId: string; master: Actor; productId: string; contacts: string[] }

    async function newTenant(tag: string): Promise<Tenant> {
      const stamp = `${tag}${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;
      const slug = `lst-cc-${stamp}`;
      const orgId = await makeOrg(slug);
      const email = `master-${stamp}@test.local`;
      const masterProfile = await profileId(orgId, 'Master');
      await admin.query(
        `INSERT INTO access_profile_permissions(organization_id, profile_id, permission)
         VALUES($1, $2, 'lst.edit') ON CONFLICT DO NOTHING`, [orgId, masterProfile],
      );
      await makeUser(orgId, masterProfile, 'master', email);
      const master: Actor = { cookie: await login(slug, email), userId: '' };
      const productId = await createProduct(master, `Serviço ${tag}`, 9000);
      const contacts: string[] = [];
      // Telefones sintéticos distintos: o cadastro recusa contatos com celular parecido (similar_contact).
      const phones = ['11987301452', '11965824710', '11943290168'];
      for (let i = 0; i < 3; i++) {
        const id = await createContact(master, `Contato ${tag} ${i}`, phones[i], null);
        await grantConsent(master, id);
        contacts.push(id);
      }
      return { orgId, master, productId, contacts };
    }

    async function publishedList(tn: Tenant, name: string): Promise<string> {
      const created = await api(tn.master, 'POST', '/api/lst/lists', await fullListPayload(name, [tn.productId]));
      assert.equal(created.statusCode, 201, created.body);
      const pub = await api(tn.master, 'POST', `/api/lst/lists/${created.json().id}/publish`);
      assert.equal(pub.statusCode, 201, pub.body);
      return created.json().id;
    }

    async function draftCampaign(tn: Tenant, listId: string): Promise<string> {
      const res = await api(tn.master, 'POST', '/api/dsp/campaigns', { listId, channel: 'whatsapp' });
      assert.equal(res.statusCode, 201, res.body);
      return res.json().id;
    }

    async function simulate(tn: Tenant, campaignId: string) {
      return api(tn.master, 'POST', `/api/dsp/campaigns/${campaignId}/simulate`, { confirmNotSent: true });
    }

    async function tenantCounts(orgId: string) {
      return {
        campaigns: await countRows('SELECT count(*)::int AS n FROM dsp_campaigns WHERE organization_id = $1', [orgId]),
        events: await countRows('SELECT count(*)::int AS n FROM dsp_campaign_events WHERE organization_id = $1', [orgId]),
        candidates: await countRows('SELECT count(*)::int AS n FROM dsp_campaign_candidates WHERE organization_id = $1', [orgId]),
        launchRequests: await countRows('SELECT count(*)::int AS n FROM dsp_launch_requests WHERE organization_id = $1', [orgId]),
      };
    }

    it('duas repetições simultâneas do lançamento com a mesma chave geram 1 campanha, 1 evento e 1 conjunto de candidatos', async (ctx) => {
      const tn = await newTenant('la');
      const listId = await publishedList(tn, 'Lista concorrente lançamento');
      const body = { listId, channel: 'whatsapp', confirmNotSent: true, clientRequestId: crypto.randomUUID() };
      const [r1, r2] = await Promise.all([
        api(tn.master, 'POST', '/api/dsp/launch', body),
        api(tn.master, 'POST', '/api/dsp/launch', body),
      ]);
      assert.deepEqual([r1.statusCode, r2.statusCode].sort(), [200, 201], `${r1.body} | ${r2.body}`);
      assert.equal(r1.json().id, r2.json().id);
      const campaignId = r1.json().id;
      const counts = await tenantCounts(tn.orgId);
      assert.deepEqual(counts, { campaigns: 1, events: 1, candidates: 3, launchRequests: 1 });
      assert.equal(await countRows('SELECT count(*)::int AS n FROM dsp_campaign_events WHERE campaign_id = $1', [campaignId]), 1);
      ctx.diagnostic(`lançamento concorrente: respostas ${r1.statusCode}/${r2.statusCode}; contagens ${JSON.stringify(counts)}`);
    });

    it('duas simulações simultâneas da mesma campanha deixam 1 evento e 1 conjunto de candidatos', async (ctx) => {
      const tn = await newTenant('sc');
      const listId = await publishedList(tn, 'Lista concorrente simulação');
      const campaignId = await draftCampaign(tn, listId);
      const [a, b] = await Promise.all([simulate(tn, campaignId), simulate(tn, campaignId)]);
      assert.deepEqual([a.statusCode, b.statusCode], [200, 200], `${a.body} | ${b.body}`);
      assert.equal(a.json().audienceSize, 3);
      assert.equal(b.json().audienceSize, 3);
      assert.equal(await countRows('SELECT count(*)::int AS n FROM dsp_campaign_events WHERE campaign_id = $1', [campaignId]), 1);
      assert.equal(await countRows('SELECT count(*)::int AS n FROM dsp_campaign_candidates WHERE campaign_id = $1', [campaignId]), 3);
      assert.equal(await countRows("SELECT count(*)::int AS n FROM audit_events WHERE organization_id = $1 AND action = 'dsp_campaign_simulated'", [tn.orgId]), 1);
      ctx.diagnostic(`simulação concorrente da mesma campanha: respostas ${a.statusCode}/${b.statusCode}; eventos 1; candidatos 3`);
    });

    it('duas campanhas com o mesmo público não ultrapassam o cooldown de 7 dias', async (ctx) => {
      const tn = await newTenant('cd');
      const listId = await publishedList(tn, 'Lista concorrente cooldown');
      const c1 = await draftCampaign(tn, listId);
      const c2 = await draftCampaign(tn, listId);
      const [a, b] = await Promise.all([simulate(tn, c1), simulate(tn, c2)]);
      assert.deepEqual([a.statusCode, b.statusCode].sort(), [200, 409], `${a.body} | ${b.body}`);
      const loser = a.statusCode === 409 ? a : b;
      assert.equal(loser.json().error.code, 'audience_empty');
      assert.equal(await countRows('SELECT count(*)::int AS n FROM dsp_campaign_events WHERE organization_id = $1', [tn.orgId]), 1);
      assert.equal(await countRows('SELECT count(*)::int AS n FROM dsp_campaign_candidates WHERE organization_id = $1', [tn.orgId]), 3);
      ctx.diagnostic(`cooldown concorrente: respostas ${a.statusCode}/${b.statusCode}; eventos 1; candidatos 3`);
    });

    it('publicação concorrente com PUT não muta o snapshot nem a publicação (5 rodadas)', async (ctx) => {
      const outcomes: string[] = [];
      for (let round = 0; round < 5; round++) {
        const tn = await newTenant(`pp${round}`);
        const created = await api(tn.master, 'POST', '/api/lst/lists', await fullListPayload('Lista original concorrente', [tn.productId]));
        const listId = created.json().id;
        const putPayload = { ...(await fullListPayload('Lista alterada concorrente', [tn.productId], { title: 'Título alterado' })), expectedRevision: 1 };
        const [pub, put] = await Promise.all([
          api(tn.master, 'POST', `/api/lst/lists/${listId}/publish`),
          api(tn.master, 'PUT', `/api/lst/lists/${listId}`, putPayload),
        ]);
        assert.equal(pub.statusCode, 201, pub.body);
        assert.ok([200, 409].includes(put.statusCode), put.body);
        if (put.statusCode === 409) assert.equal(put.json().error.code, 'list_not_draft');
        const list = (await admin.query('SELECT title, status, revision FROM lst_lists WHERE id = $1', [listId])).rows[0];
        const snaps = (await admin.query("SELECT revision, payload->>'title' AS title FROM lst_list_snapshots WHERE list_id = $1", [listId])).rows;
        assert.equal(list.status, 'published');
        assert.equal(snaps.length, 1);
        assert.equal(snaps[0].title, list.title, 'snapshot e lista devem ter o mesmo conteúdo');
        assert.equal(snaps[0].revision, list.revision);
        if (put.statusCode === 200) {
          assert.equal(list.title, 'Título alterado');
          assert.equal(list.revision, 2);
        } else {
          assert.equal(list.title, 'Oferta sintética');
          assert.equal(list.revision, 1);
        }
        outcomes.push(`${pub.statusCode}/${put.statusCode}->revisão ${list.revision}`);
      }
      ctx.diagnostic(`publicação x PUT, 5 rodadas: ${outcomes.join(' | ')}`);
    });

    it('pausa concorrente com simulação termina em estado válido e sem contagem falsa (5 rodadas)', async (ctx) => {
      const outcomes: string[] = [];
      for (let round = 0; round < 5; round++) {
        const tn = await newTenant(`ps${round}`);
        const listId = await publishedList(tn, 'Lista concorrente pausa');
        const campaignId = await draftCampaign(tn, listId);
        const scheduled = await api(tn.master, 'POST', `/api/dsp/campaigns/${campaignId}/schedule`, { scheduledAt: '2099-06-01T10:00:00Z' });
        assert.equal(scheduled.statusCode, 200, scheduled.body);
        // Alterna a ordem de disparo entre rodadas para cobrir as duas ordens de chegada.
        const pauseCall = () => api(tn.master, 'POST', `/api/dsp/campaigns/${campaignId}/pause`);
        const simCall = () => simulate(tn, campaignId);
        const [first, second] = await Promise.all(round % 2 === 0 ? [pauseCall(), simCall()] : [simCall(), pauseCall()]);
        const pause = round % 2 === 0 ? first : second;
        const sim = round % 2 === 0 ? second : first;
        const paused = pause.statusCode === 200;
        const simulated = sim.statusCode === 200;
        assert.ok(paused !== simulated, `exatamente uma ação deve ter efeito: ${pause.statusCode}/${sim.statusCode}`);
        if (!paused) assert.equal(pause.json().error.code, 'campaign_state_invalid');
        if (!simulated) assert.equal(sim.json().error.code, 'campaign_state_invalid');
        const row = (await admin.query('SELECT status, audience_size FROM dsp_campaigns WHERE id = $1', [campaignId])).rows[0];
        assert.equal(row.status, simulated ? 'simulated' : 'paused');
        const events = await countRows('SELECT count(*)::int AS n FROM dsp_campaign_events WHERE campaign_id = $1', [campaignId]);
        const candidates = await countRows('SELECT count(*)::int AS n FROM dsp_campaign_candidates WHERE campaign_id = $1', [campaignId]);
        assert.equal(events, simulated ? 1 : 0);
        assert.equal(candidates, simulated ? 3 : 0);
        assert.equal(Number(row.audience_size), candidates, 'audience_size deve bater com os candidatos gravados');
        outcomes.push(`${pause.statusCode}/${sim.statusCode}->${row.status}(eventos ${events}, candidatos ${candidates})`);
      }
      ctx.diagnostic(`pausa x simulação, 5 rodadas: ${outcomes.join(' | ')}`);
    });
  });
  describe('campanhas: buckets Ativas/Encerradas, busca literal por nome e paginação (DSP-03)', () => {
    // Tag exclusiva deste bloco: só letras minúsculas e dígitos, para não colidir com outros testes.
    const tag = `dspq${Date.now().toString(36)}`;
    const ACTIVE = ['draft', 'scheduled', 'simulated', 'paused'];
    const ENDED = ['ended', 'cancelled', 'failed'];

    async function insertCampaign(orgId: string, name: string, channel: string, status: string): Promise<string> {
      const extra: Record<string, string> = {
        scheduled: `scheduled_at`,
        simulated: `simulated_at`,
        ended: `ended_at`,
      };
      const col = extra[status];
      const sql = col
        ? `INSERT INTO dsp_campaigns(organization_id, name, channel, status, audience_size, ${col}) VALUES ($1, $2, $3, $4, 1, now() + ${status === 'scheduled' ? "interval '1 day'" : 'interval \'0 seconds\''}) RETURNING id`
        : `INSERT INTO dsp_campaigns(organization_id, name, channel, status, audience_size) VALUES ($1, $2, $3, $4, 1) RETURNING id`;
      const r = await admin.query(sql, [orgId, name, channel, status]);
      return r.rows[0].id;
    }

    async function list(actor: Actor | null, query: string) {
      return api(actor, 'GET', `/api/dsp/campaigns?${query}`);
    }

    before(async () => {
      // Um registro por situação, todos com o mesmo tag (grupo de referência).
      for (const status of [...ACTIVE, ...ENDED]) {
        await insertCampaign(orgA, `${tag} situação ${status}`, 'whatsapp', status);
      }
      // Nome com caracteres especiais para provar busca literal, canal diferente e caixa mista.
      await insertCampaign(orgA, `${tag} Email 100% Promo`, 'email', 'draft');
      // Paginação: exatamente 20 correspondências (sem filtro extra).
      for (let i = 0; i < 20; i++) await insertCampaign(orgA, `${tag}v ${String(i).padStart(2, '0')}`, 'whatsapp', 'draft');
      // Paginação: 21 correspondências, em grupo separado.
      for (let i = 0; i < 21; i++) await insertCampaign(orgA, `${tag}p ${String(i).padStart(2, '0')}`, 'whatsapp', 'scheduled');
      // Filtros que reduzem 23 correspondências a 20 pausadas.
      for (let i = 0; i < 20; i++) await insertCampaign(orgA, `${tag}w paus ${String(i).padStart(2, '0')}`, 'whatsapp', 'paused');
      for (let i = 0; i < 3; i++) await insertCampaign(orgA, `${tag}w rasc ${i}`, 'whatsapp', 'draft');
      // Outra organização, com o mesmo tag: não pode aparecer para a orgA.
      await insertCampaign(orgB, `${tag} isolamento B`, 'whatsapp', 'draft');
    });

    it('bucket=active devolve somente rascunho, agendada, simulada e pausada', async () => {
      const res = await list(masterA, `q=${tag}&bucket=active&limit=100`);
      assert.equal(res.statusCode, 200, res.body);
      const statuses = [...new Set(res.json().items.map((i: any) => i.status as string))].sort();
      assert.deepEqual(statuses, ['draft', 'paused', 'scheduled', 'simulated']);
      for (const s of statuses) assert.ok(ACTIVE.includes(s), `situação fora do grupo ativo: ${s}`);
    });

    it('bucket=ended devolve somente encerrada, cancelada e falhou', async () => {
      const res = await list(masterA, `q=${tag}&bucket=ended&limit=100`);
      assert.equal(res.statusCode, 200, res.body);
      const statuses = res.json().items.map((i: any) => i.status).sort();
      for (const s of statuses) assert.ok(ENDED.includes(s), `situação fora do grupo encerrado: ${s}`);
      assert.deepEqual(statuses, ['cancelled', 'ended', 'failed']);
    });

    it('sem bucket mantém a listagem completa (compatibilidade)', async () => {
      const res = await list(masterA, `q=${tag}%20situa%C3%A7%C3%A3o&limit=100`);
      assert.equal(res.statusCode, 200, res.body);
      assert.equal(res.json().items.length, ACTIVE.length + ENDED.length);
    });

    it('bucket vazio é tratado como ausente; bucket inválido recebe validation_error', async () => {
      const empty = await list(masterA, `q=${tag}%20situa%C3%A7%C3%A3o&bucket=&limit=100`);
      assert.equal(empty.statusCode, 200);
      assert.equal(empty.json().items.length, ACTIVE.length + ENDED.length);
      const bad = await list(masterA, `bucket=arquivada`);
      assert.equal(bad.statusCode, 400);
      assert.equal(bad.json().error.code, 'validation_error');
      assert.match(bad.json().error.message, /bucket/);
    });

    it('busca é literal, case-insensitive e com trim; curingas % e _ não são padrões', async () => {
      const mixed = await list(masterA, `q=${encodeURIComponent(`  ${tag.toUpperCase()} email 100%  `)}`);
      assert.equal(mixed.statusCode, 200, mixed.body);
      assert.equal(mixed.json().items.length, 1);
      assert.equal(mixed.json().items[0].channel, 'email');
      const pct = await list(masterA, `q=${encodeURIComponent('%')}&limit=100`);
      assert.ok(pct.json().items.every((i: any) => i.name.includes('%')), 'só nomes que contêm % literal');
      const underscore = await list(masterA, `q=${encodeURIComponent(`${tag}_`)}&limit=100`);
      assert.equal(underscore.json().items.length, 0, '_ não é curinga: nenhum nome do grupo contém _');
    });

    it('q em branco é ausente; q longo ou repetido recebe validation_error', async () => {
      const blank = await list(masterA, `q=%20%20%20&limit=100`);
      const none = await list(masterA, `limit=100`);
      assert.equal(blank.statusCode, 200);
      assert.equal(blank.json().items.length, none.json().items.length);
      const long = await list(masterA, `q=${'x'.repeat(81)}`);
      assert.equal(long.statusCode, 400);
      assert.equal(long.json().error.code, 'validation_error');
      const repeated = await list(masterA, `q=a&q=b`);
      assert.equal(repeated.statusCode, 400);
      assert.equal(repeated.json().error.code, 'validation_error');
    });

    it('combinações impossíveis devolvem vazio correto, sem erro', async () => {
      const res = await list(masterA, `q=${tag}&bucket=ended&status=draft`);
      assert.equal(res.statusCode, 200, res.body);
      assert.deepEqual(res.json().items, []);
      assert.equal(res.json().hasMore, false);
    });

    it('filtros combinados: canal, bucket e busca juntos', async () => {
      const res = await list(masterA, `q=${tag}&bucket=active&channel=email&limit=100`);
      assert.equal(res.statusCode, 200, res.body);
      assert.equal(res.json().items.length, 1);
      assert.equal(res.json().items[0].channel, 'email');
    });

    it('paginação: exatamente 20 correspondências em uma página, hasMore falso', async () => {
      const res = await list(masterA, `q=${tag}v%20&limit=20&offset=0`);
      assert.equal(res.statusCode, 200, res.body);
      assert.equal(res.json().items.length, 20);
      assert.equal(res.json().hasMore, false, 'não pode haver página seguinte vazia');
    });

    it('paginação: 21 correspondências produzem 20 + 1 com hasMore coerente', async () => {
      const first = await list(masterA, `q=${tag}p%20&limit=20&offset=0`);
      assert.equal(first.statusCode, 200, first.body);
      assert.equal(first.json().items.length, 20);
      assert.equal(first.json().hasMore, true);
      const second = await list(masterA, `q=${tag}p%20&limit=20&offset=20`);
      assert.equal(second.json().items.length, 1);
      assert.equal(second.json().hasMore, false);
      const ids = [...first.json().items, ...second.json().items].map((i: any) => i.id);
      assert.equal(new Set(ids).size, 21, 'sem repetição entre páginas');
    });

    it('filtros que reduzem o total a 20 não geram página seguinte vazia', async () => {
      const all = await list(masterA, `q=${tag}w&limit=20&offset=0`);
      assert.equal(all.json().items.length, 20);
      assert.equal(all.json().hasMore, true, '23 correspondências: há mais');
      const paused = await list(masterA, `q=${tag}w&status=paused&limit=20&offset=0`);
      assert.equal(paused.json().items.length, 20);
      assert.equal(paused.json().hasMore, false, '20 pausadas: não há mais');
    });

    it('busca ocorre antes de LIMIT/OFFSET: página cheia de correspondências', async () => {
      const res = await list(masterA, `q=${tag}p%20&limit=2&offset=0`);
      assert.equal(res.json().items.length, 2);
      assert.ok(res.json().items.every((i: any) => i.name.startsWith(`${tag}p `)));
    });

    it('isolamento: buckets e busca não cruzam organizações', async () => {
      const aSeesB = await list(masterA, `q=${tag}%20isolamento&limit=100`);
      assert.equal(aSeesB.json().items.length, 0, 'orgA não vê campanha da orgB');
      const bSeesB = await list(masterB, `q=${tag}%20isolamento&bucket=active&limit=100`);
      assert.equal(bSeesB.json().items.length, 1);
      const bSeesA = await list(masterB, `q=${tag}v%20&limit=100`);
      assert.equal(bSeesA.json().items.length, 0, 'orgB não vê campanhas da orgA com o mesmo tag');
    });

    it('permissão dsp.view continua exigida para a listagem com bucket e busca', async () => {
      const res = await list(agenteA, `q=${tag}&bucket=active`);
      assert.equal(res.statusCode, 403);
    });

    it('limites de entrada: q de 80 caracteres é aceito; status, bucket em caixa alta, limit e offset inválidos recebem validation_error', async () => {
      const eighty = await list(masterA, `q=${encodeURIComponent('x'.repeat(80))}&limit=100`);
      assert.equal(eighty.statusCode, 200, eighty.body);
      assert.deepEqual(eighty.json().items, []);
      for (const query of ['status=arquivada', 'bucket=ACTIVE', 'limit=0', 'limit=101', 'offset=-1']) {
        const res = await list(masterA, query);
        assert.equal(res.statusCode, 400, `${query}: ${res.body}`);
        assert.equal(res.json().error.code, 'validation_error', query);
      }
    });

    it('busca com acentos é case-insensitive; página além do fim devolve vazio sem hasMore', async () => {
      const accented = await list(masterA, `q=${tag}%20SITUA%C3%87%C3%83O&limit=100`);
      assert.equal(accented.statusCode, 200, accented.body);
      assert.equal(accented.json().items.length, ACTIVE.length + ENDED.length);
      const beyond = await list(masterA, `q=${tag}&limit=20&offset=1000`);
      assert.equal(beyond.statusCode, 200, beyond.body);
      assert.deepEqual(beyond.json().items, []);
      assert.equal(beyond.json().hasMore, false);
    });
  });
});

// ---------- LST-05 · filtros de empresas no público (contatos vinculados às empresas selecionadas) ----------
// Dados sintéticos apenas. Cada organização recebe o mesmo conjunto de contatos k1..k6 e empresas c1..c3:
//   c1 Cliente / 10 a 20 funcionários / gerente m1;  c2 Parceiro / Acima de 200 funcionários / gerente m2;  c3 Cliente / sem porte / gerente m1.
//   k1→c1 consentido · k2→c2 consentido · k3→c3 consentido · k4 sem empresa, consentido · k5→c1 sem consentimento · k6→c2 consentido e Inativo.
describe('LST-05 · filtros de empresas no público', () => {
  // Exercita a implementação atrás do gate de proposta. A negação real de produção
  // permanece coberta por tests/e2e/proposal-permissions.test.mjs.
  let restoreImplementationPermissions = () => {};
  let app5: FastifyInstance;
  let pool5: pg.Pool;
  let admin5: pg.Pool;
  const stamp5 = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  let phoneSeq = 0;

  interface Org5 {
    id: string; slug: string; master: Actor; m1: string; m2: string; inactive: string;
    c1: string; c2: string; c3: string; k1: string; k2: string; k3: string; k4: string; k5: string; k6: string;
  }
  const ALL_STATUSES = ['Ativo'];

  const api5 = (actor: Actor | null, method: string, url: string, payload?: unknown) =>
    app5.inject({ method: method as any, url, cookies: actor ? { ds_session: actor.cookie } : undefined, payload: (payload ?? (method === 'GET' ? undefined : {})) as any });

  async function login5(slug: string, email: string): Promise<string> {
    const res = await app5.inject({ method: 'POST', url: '/api/auth/login', payload: { orgSlug: slug, email, password: PASSWORD } });
    assert.equal(res.statusCode, 200, `login falhou: ${res.statusCode}`);
    return res.cookies.find((c) => c.name === 'ds_session')?.value ?? '';
  }

  async function user5(orgId: string, profileId: string, role: string, email: string): Promise<string> {
    const hash = await hashPassword(PASSWORD);
    const r = await admin5.query(
      `INSERT INTO users(organization_id, email_norm, full_name, password_hash, role, profile_id, created_at)
       VALUES($1, $2, 'Gerente Sintético', $3, $4, $5, now()) RETURNING id`,
      [orgId, email, hash, role, profileId],
    );
    return r.rows[0].id;
  }

  async function profile5(orgId: string, name: string): Promise<string> {
    return (await admin5.query('SELECT id FROM access_profiles WHERE organization_id = $1 AND name = $2', [orgId, name])).rows[0].id;
  }

  /** CNPJ sintético com dígitos verificadores válidos (mesma regra de contact-companies.ts). */
  function cnpjFromSeed(seed: number): string {
    const base = `${String(seed).padStart(8, '0')}0001`;
    const dv = (digits: string, weights: number[]) => {
      const sum = [...digits].reduce((n, d, i) => n + Number(d) * weights[i], 0);
      const r = sum % 11;
      return r < 2 ? 0 : 11 - r;
    };
    const d1 = dv(base, [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
    const d2 = dv(`${base}${d1}`, [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
    return `${base}${d1}${d2}`;
  }

  async function company5(master: Actor, name: string, relationship: string, size: string | undefined, managerId: string, seed: number): Promise<string> {
    const res = await api5(master, 'POST', '/api/companies', {
      name, legalName: `${name} Sintética Ltda`, cnpj: cnpjFromSeed(seed), relationship,
      ...(size ? { companySize: size } : {}), accountManagerId: managerId,
    });
    assert.equal(res.statusCode, 201, res.body);
    return res.json().id;
  }

  async function contact5(master: Actor, label: string, companyId?: string): Promise<string> {
    phoneSeq += 1;
    // confirmSimilar: fixtures sintéticos têm nomes parecidos de propósito; a API pede confirmação explícita.
    const res = await api5(master, 'POST', '/api/contacts', { fullName: label, phone: `11${900000000 + phoneSeq}`, confirmSimilar: true, ...(companyId ? { companyId } : {}) });
    assert.equal(res.statusCode, 201, res.body);
    return res.json().id;
  }

  async function seedOrg5(label: string): Promise<Org5> {
    const slug = `lst5-${label}-${stamp5}`;
    const orgId = (await admin5.query("INSERT INTO organizations(slug, name, org_type) VALUES($1, $2, 'saude') RETURNING id", [slug, `Org ${slug}`])).rows[0].id;
    await admin5.query('SELECT public.access_create_default_profiles($1)', [orgId]);
    const masterEmail = `master-${slug}@test.local`;
    const masterId = await user5(orgId, await profile5(orgId, 'Master'), 'master', masterEmail);
    const masterProfileId = await profile5(orgId, 'Master');
    await admin5.query(
      `INSERT INTO access_profile_permissions(organization_id, profile_id, permission)
       VALUES($1, $2, 'lst.edit'), ($1, $2, 'dsp.recipients.view') ON CONFLICT DO NOTHING`,
      [orgId, masterProfileId],
    );
    const agenteProfile = await profile5(orgId, 'Agente');
    const m1 = await user5(orgId, agenteProfile, 'agente', `gerente-a-${slug}@test.local`);
    const m2 = await user5(orgId, agenteProfile, 'agente', `gerente-b-${slug}@test.local`);
    const inactive = await user5(orgId, agenteProfile, 'agente', `gerente-off-${slug}@test.local`);
    await admin5.query("UPDATE users SET status = 'inativo' WHERE id = $1", [inactive]);
    const master: Actor = { cookie: await login5(slug, masterEmail), userId: masterId };

    const seed = Math.floor(Math.random() * 90_000_000) + 10_000_000;
    const c1 = await company5(master, 'Empresa Sintética Um', 'Cliente', '10 a 20 funcionários', m1, seed + 1);
    const c2 = await company5(master, 'Empresa Sintética Dois', 'Parceiro', 'Acima de 200 funcionários', m2, seed + 2);
    const c3 = await company5(master, 'Empresa Sintética Três', 'Cliente', undefined, m1, seed + 3);
    const k1 = await contact5(master, 'Contato Sintético Alfa', c1);
    const k2 = await contact5(master, 'Contato Sintético Bravo', c2);
    const k3 = await contact5(master, 'Contato Sintético Charlie', c3);
    const k4 = await contact5(master, 'Contato Sintético Delta');
    const k5 = await contact5(master, 'Contato Sintético Echo', c1);
    const k6 = await contact5(master, 'Contato Sintético Foxtrot', c2);
    for (const id of [k1, k2, k3, k4, k6]) {
      const r = await api5(master, 'PUT', `/api/contacts/${id}/marketing-consent`, { granted: true, channel: 'manual' });
      assert.equal(r.statusCode, 200, r.body);
    }
    const off = await api5(master, 'PATCH', `/api/contacts/${k6}`, { status: 'Inativo', statusReason: 'Sintético de teste' });
    assert.equal(off.statusCode, 200, off.body);
    return { id: orgId, slug, master, m1, m2, inactive, c1, c2, c3, k1, k2, k3, k4, k5, k6 };
  }

  async function createProduct5(actor: Actor, name: string, valueCents: number): Promise<string> {
    const cat = await api5(actor, 'POST', '/api/products/categories', { name: `Categoria ${name}`, description: 'sintética' });
    const fam = await api5(actor, 'POST', '/api/products/families', { categoryId: cat.json().id, name: `Família ${name}`, description: 'sintética' });
    const res = await api5(actor, 'POST', '/api/products', {
      type: 'service', categoryId: cat.json().id, familyId: fam.json().id, name, sku: `SVC${randomUUID().replace(/-/g, '').slice(0, 12).toUpperCase()}`, defaultValueCents: valueCents, capacityUnits: 10,
    });
    assert.equal(res.statusCode, 201, res.body);
    return res.json().id;
  }

  /** Corpo de lista com filtro de empresa. `companies` omitido = campo ausente no payload. */
  const listBody5 = (name: string, companies?: unknown, productId?: string) => ({
    name,
    title: 'Oferta sintética LST-05',
    presentation: 'Apresentação sintética',
    validUntil: '2099-12-31',
    channel: 'whatsapp',
    ...(companies === undefined ? {} : { audience: { companies } }),
    items: productId ? [{ productId, discountPercent: 0 }] : [],
  });

  async function createList5(actor: Actor, body: Record<string, unknown>): Promise<any> {
    const res = await api5(actor, 'POST', '/api/lst/lists', body);
    assert.equal(res.statusCode, 201, res.body);
    return res.json();
  }

  async function preview5(actor: Actor, listId: string): Promise<any> {
    const res = await api5(actor, 'GET', `/api/lst/lists/${listId}/audience`);
    assert.equal(res.statusCode, 200, res.body);
    return res.json();
  }

  async function countLists5(orgId: string): Promise<number> {
    return Number((await admin5.query('SELECT count(*)::int AS n FROM lst_lists WHERE organization_id = $1', [orgId])).rows[0].n);
  }

  /** Executa instrução como papel de runtime, com o tenant de `orgId` (RLS ativo), e desfaz ao final. */
  async function asRuntime5(orgId: string, sql: string, params: unknown[]): Promise<void> {
    const c = await pool5.connect();
    try {
      await c.query('BEGIN');
      await c.query("SELECT set_config('app.org_id', $1, true)", [orgId]);
      await c.query(sql, params);
      await c.query('COMMIT');
    } catch (err) {
      await c.query('ROLLBACK').catch(() => undefined);
      throw err;
    } finally {
      c.release();
    }
  }

  let orgP: Org5; // prévia, validação e contrato
  let orgS: Org5; // simulação, lançamento, publicação e duplicação
  let orgX: Org5; // outro tenant com o mesmo cadastro
  let productS: string;

  before(async () => {
    restoreImplementationPermissions = enableImplementationPermissions('lst.edit', 'dsp.end', 'dsp.recipients.view');
    if (!process.env.DATABASE_URL || !process.env.DATABASE_APP_URL) {
      throw new Error('DATABASE_URL e DATABASE_APP_URL devem estar definidas');
    }
    pool5 = new pg.Pool({ connectionString: process.env.DATABASE_APP_URL });
    admin5 = new pg.Pool({ connectionString: process.env.DATABASE_URL });
    app5 = await buildApp(cfg, pool5, latestMigrationVersion(), await hashPassword('dummy-login-password'));
    orgP = await seedOrg5('prev');
    orgS = await seedOrg5('sim');
    orgX = await seedOrg5('other');
    productS = await createProduct5(orgS.master, 'Serviço sintético LST-05', 10000);
  });

  after(async () => {
    if (app5) await app5.close();
    if (pool5) await pool5.end();
    if (admin5) await admin5.end();
    restoreImplementationPermissions();
  });

  describe('contrato: persistência, validação e compatibilidade', () => {
    it('payload sem filtro de empresa equivale a listas vazias e mantém o padrão de status Ativo', async () => {
      const created = await createList5(orgP.master, listBody5('Lista sem filtro de empresa'));
      assert.deepEqual(created.audience, { statuses: ALL_STATUSES, companies: { relationships: [], accountManagerIds: [], sizes: [] } });
      const legacy = await createList5(orgP.master, { ...listBody5('Lista audience antigo'), audience: { statuses: ['Ativo'] } });
      assert.deepEqual(legacy.audience.companies, { relationships: [], accountManagerIds: [], sizes: [] });
    });

    it('filtros de empresa persistem no rascunho, voltam no detalhe e são normalizados sem duplicatas', async () => {
      const body = listBody5('Lista com filtros de empresa', {
        relationships: ['Cliente', 'Parceiro', 'Cliente'],
        sizes: ['10 a 20 funcionários'],
        accountManagerIds: [orgP.m1, orgP.m1.toUpperCase()],
      });
      const created = await createList5(orgP.master, body);
      assert.deepEqual(created.audience.companies, {
        relationships: ['Cliente', 'Parceiro'],
        sizes: ['10 a 20 funcionários'],
        accountManagerIds: [orgP.m1],
      });
      const detail = await api5(orgP.master, 'GET', `/api/lst/lists/${created.id}`);
      assert.deepEqual(detail.json().audience.companies, created.audience.companies);
    });

    it('PUT altera filtros do rascunho e incrementa a revisão; o detalhe reflete a mudança', async () => {
      const created = await createList5(orgP.master, listBody5('Lista para editar filtros', { relationships: ['Cliente'] }));
      const res = await api5(orgP.master, 'PUT', `/api/lst/lists/${created.id}`, {
        ...listBody5('Lista para editar filtros', { sizes: ['Acima de 200 funcionários'] }), expectedRevision: created.revision,
      });
      assert.equal(res.statusCode, 200, res.body);
      assert.equal(res.json().revision, created.revision + 1);
      assert.deepEqual(res.json().audience.companies, { relationships: [], accountManagerIds: [], sizes: ['Acima de 200 funcionários'] });
    });

    it('valores fora do catálogo, tipos errados e listas acima do limite recebem 400 e nada é gravado', async () => {
      const before = await countLists5(orgP.id);
      const tooManyManagers = Array.from({ length: 51 }, () => randomUUID());
      const cases: Array<[string, unknown]> = [
        ['relacionamento fora do catálogo', { relationships: ['Lead'] }],
        ['relacionamento não é lista', { relationships: 'Cliente' }],
        ['porte fora do catálogo', { sizes: ['Gigante'] }],
        ['porte não é lista', { sizes: 'Acima de 200 funcionários' }],
        ['relacionamento acima do limite de 5', { relationships: Array(6).fill('Cliente') }],
        ['porte acima do limite de 7', { sizes: Array(8).fill('Acima de 200 funcionários') }],
        ['gerente acima do limite de 50', { accountManagerIds: tooManyManagers }],
        ['gerente não é UUID', { accountManagerIds: ['nao-e-uuid'] }],
        ['companies não é objeto', ['Cliente']],
        ['companies é texto', 'Cliente'],
      ];
      for (const [label, companies] of cases) {
        const res = await api5(orgP.master, 'POST', '/api/lst/lists', listBody5(`Inválida ${label}`, companies));
        assert.equal(res.statusCode, 400, `${label}: ${res.body}`);
        assert.equal(res.json().error.code, 'validation_error', label);
        assert.match(res.json().error.message, /^Campo inválido: audience\.companies/, label);
      }
      assert.equal(await countLists5(orgP.id), before, 'nenhuma lista deve ser gravada por payload inválido');
    });

    it('listas vazias e companies nulo são aceitos como ausência de filtro', async () => {
      const empty = await createList5(orgP.master, listBody5('Lista vazia de filtros', { relationships: [], sizes: [], accountManagerIds: [] }));
      assert.deepEqual(empty.audience.companies, { relationships: [], accountManagerIds: [], sizes: [] });
      const nulo = await createList5(orgP.master, { ...listBody5('Lista companies nulo'), audience: { statuses: ['Ativo'], companies: null } });
      assert.deepEqual(nulo.audience.companies, { relationships: [], accountManagerIds: [], sizes: [] });
    });

    it('gerente de outra organização, ID inexistente e gerente inativo recebem a mesma resposta 400', async () => {
      const inexistente = randomUUID();
      const outraOrg = await api5(orgP.master, 'POST', '/api/lst/lists', listBody5('Gerente de outro tenant', { accountManagerIds: [orgX.m1] }));
      const naoExiste = await api5(orgP.master, 'POST', '/api/lst/lists', listBody5('Gerente inexistente', { accountManagerIds: [inexistente] }));
      const inativo = await api5(orgP.master, 'POST', '/api/lst/lists', listBody5('Gerente inativo', { accountManagerIds: [orgP.inactive] }));
      for (const res of [outraOrg, naoExiste, inativo]) {
        assert.equal(res.statusCode, 400, res.body);
        assert.deepEqual(res.json(), { error: { code: 'validation_error', message: 'Campo inválido: audience.companies.accountManagerIds' } });
      }
      assert.ok(!outraOrg.body.includes(orgX.m1), 'resposta não pode ecoar o ID de outro tenant');
    });

    it('PUT com gerente de outro tenant não altera o rascunho', async () => {
      const created = await createList5(orgP.master, listBody5('Lista protegida contra gerente cruzado', { relationships: ['Cliente'] }));
      const res = await api5(orgP.master, 'PUT', `/api/lst/lists/${created.id}`, {
        ...listBody5('Lista protegida contra gerente cruzado', { relationships: ['Cliente'], accountManagerIds: [orgX.m1] }),
        expectedRevision: created.revision,
      });
      assert.equal(res.statusCode, 400, res.body);
      const after = await api5(orgP.master, 'GET', `/api/lst/lists/${created.id}`);
      assert.equal(after.json().revision, created.revision);
      assert.deepEqual(after.json().audience.companies.accountManagerIds, []);
    });

    it('trigger de banco recusa gerente de outra organização mesmo fora da API (defesa em profundidade)', async () => {
      const c = await pool5.connect();
      try {
        await c.query('BEGIN');
        await c.query("SELECT set_config('app.org_id', $1, true)", [orgP.id]);
        await assert.rejects(
          c.query(
            `INSERT INTO lst_lists (organization_id, name, audience_company_manager_ids) VALUES ($1, 'Trigger cruzado', $2::uuid[])`,
            [orgP.id, [orgX.m1]],
          ),
          /indisponível para a organização/,
        );
        await c.query('ROLLBACK');
      } finally {
        c.release();
      }
    });

    it('duplicar copia o público de empresa; gerente desativado depois da origem responde 400 limpo', async () => {
      const gone = await user5(orgP.id, await profile5(orgP.id, 'Agente'), 'agente', `gerente-saiu-${stamp5}@test.local`);
      const origin = await createList5(orgP.master, listBody5('Origem com gerente que sai', { relationships: ['Cliente'], accountManagerIds: [gone] }));
      const copy = await api5(orgP.master, 'POST', `/api/lst/lists/${origin.id}/duplicate`);
      assert.equal(copy.statusCode, 201, copy.body);
      assert.deepEqual(copy.json().audience.companies, { relationships: ['Cliente'], accountManagerIds: [gone], sizes: [] });
      await admin5.query("UPDATE users SET status = 'inativo' WHERE id = $1", [gone]);
      const before = await countLists5(orgP.id);
      const late = await api5(orgP.master, 'POST', `/api/lst/lists/${origin.id}/duplicate`);
      assert.equal(late.statusCode, 400, late.body);
      assert.equal(late.json().error.code, 'validation_error');
      assert.equal(await countLists5(orgP.id), before, 'duplicação recusada não grava lista');
    });
  });

  describe('prévia agregada: combinações de status e filtros de empresa', () => {
    // Expectativas derivadas da tabela fixa k1..k6 descrita acima. matched = status + filtros de empresa.
    const scenarios: Array<{ name: string; statuses?: string[]; companies: Record<string, unknown> | null; matched: number; candidates: number; withoutConsent: number; inactive: number }> = [
      { name: 'sem filtro de empresa: contato sem empresa segue incluído', companies: null, matched: 5, candidates: 4, withoutConsent: 1, inactive: 0 },
      { name: 'relacionamento Cliente', companies: { relationships: ['Cliente'] }, matched: 3, candidates: 2, withoutConsent: 1, inactive: 0 },
      { name: 'OR entre relacionamentos', companies: { relationships: ['Cliente', 'Parceiro'] }, matched: 4, candidates: 3, withoutConsent: 1, inactive: 0 },
      { name: 'porte 10 a 20', companies: { sizes: ['10 a 20 funcionários'] }, matched: 2, candidates: 1, withoutConsent: 1, inactive: 0 },
      { name: 'gerente m2', companies: { accountManagerIds: ['M2'] }, matched: 1, candidates: 1, withoutConsent: 0, inactive: 0 },
      { name: 'AND: Cliente e porte acima de 200 não coincidem', companies: { relationships: ['Cliente'], sizes: ['Acima de 200 funcionários'] }, matched: 0, candidates: 0, withoutConsent: 0, inactive: 0 },
      { name: 'AND: gerente m1 e relacionamento Parceiro não coincidem', companies: { relationships: ['Parceiro'], accountManagerIds: ['M1'] }, matched: 0, candidates: 0, withoutConsent: 0, inactive: 0 },
      { name: 'status Inativo com filtro Parceiro conta o contato inativo como excluído', statuses: ['Inativo'], companies: { relationships: ['Parceiro'] }, matched: 1, candidates: 0, withoutConsent: 0, inactive: 1 },
      { name: 'dois status e dois gerentes', statuses: ['Ativo', 'Inativo'], companies: { accountManagerIds: ['M1', 'M2'] }, matched: 5, candidates: 3, withoutConsent: 1, inactive: 1 },
    ];

    for (const s of scenarios) {
      it(`prévia: ${s.name}`, async () => {
        const companies = s.companies === null ? undefined : JSON.parse(JSON.stringify(s.companies)
          .replace(/"M1"/g, `"${orgP.m1}"`).replace(/"M2"/g, `"${orgP.m2}"`));
        const body = listBody5(`Prévia ${s.name}`.slice(0, 110), companies);
        if (s.statuses) (body as any).audience = { ...(body as any).audience, statuses: s.statuses };
        const list = await createList5(orgP.master, body);
        const p = await preview5(orgP.master, list.id);
        assert.equal(p.matched, s.matched, 'matched');
        assert.equal(p.localCandidates, s.candidates, 'localCandidates');
        assert.equal(p.excluded.withoutPromotionalConsent, s.withoutConsent, 'sem consentimento');
        assert.equal(p.excluded.inactiveOrLostStatus, s.inactive, 'status inativo');
        assert.equal(p.excluded.localCooldown7d, 0, 'sem simulações nesta organização');
        assert.equal(p.companyFilterActive, s.companies !== null);
        assert.equal(p.realSendBlockedBy.length, 4);
      });
    }

    it('resposta da prévia é agregada: sem IDs de contato ou gerente, nomes, telefones ou e-mails', async () => {
      const list = await createList5(orgP.master, listBody5('Prévia sem PII', { relationships: ['Cliente'], accountManagerIds: [orgP.m1] }));
      const raw = (await api5(orgP.master, 'GET', `/api/lst/lists/${list.id}/audience`)).body;
      for (const forbidden of [orgP.m1, orgP.k1, orgP.k3, orgP.c1, 'Contato Sintético', '11900000']) {
        assert.ok(!raw.includes(forbidden), `vazamento de ${forbidden}`);
      }
    });

    it('filtros de empresa não cruzam tenants: a contagem de outra organização com o mesmo cadastro não entra', async () => {
      const list = await createList5(orgP.master, listBody5('Prévia isolada entre tenants', { relationships: ['Cliente'] }));
      const p = await preview5(orgP.master, list.id);
      assert.equal(p.matched, 3, 'orgP vê apenas os próprios contatos vinculados a Cliente');
      const foreign = await api5(orgX.master, 'GET', `/api/lst/lists/${list.id}/audience`);
      assert.equal(foreign.statusCode, 404, 'lista de outro tenant responde 404, sem revelar existência');
    });
  });

  describe('simulação, lançamento e prévia usam o mesmo público', () => {
    let lc: string; // Cliente, publicada e simulada
    let lp: string; // Parceiro, lançada pelo atalho
    let lc2: string; // Cliente, mesmo público de lc; deve falhar pela janela de 7 dias

    it('prévia antes da simulação: 2 candidatos para Cliente (k1 e k3), sem o contato sem empresa', async () => {
      const created = await createList5(orgS.master, listBody5('Lista Cliente simulada', { relationships: ['Cliente'] }, productS));
      lc = created.id;
      const p = await preview5(orgS.master, lc);
      assert.equal(p.localCandidates, 2);
      assert.equal(p.matched, 3);
      const pub = await api5(orgS.master, 'POST', `/api/lst/lists/${lc}/publish`);
      assert.equal(pub.statusCode, 201, pub.body);
    });

    it('simulação de campanha grava exatamente os candidatos da prévia; destinatários são k1 e k3', async () => {
      const camp = await api5(orgS.master, 'POST', '/api/dsp/campaigns', { listId: lc, channel: 'whatsapp', name: 'Campanha Cliente sintética' });
      assert.equal(camp.statusCode, 201, camp.body);
      const sim = await api5(orgS.master, 'POST', `/api/dsp/campaigns/${camp.json().id}/simulate`, { confirmNotSent: true });
      assert.equal(sim.statusCode, 200, sim.body);
      assert.equal(sim.json().audienceSize, 2);
      const recipients = await api5(orgS.master, 'GET', `/api/dsp/campaigns/${camp.json().id}/recipients`);
      assert.equal(recipients.statusCode, 200, recipients.body);
      assert.deepEqual(recipients.json().items.map((r: any) => r.name).sort(), ['Contato Sintético Alfa', 'Contato Sintético Charlie']);
    });

    it('depois da simulação, a prévia do mesmo público mostra o bloqueio local de 7 dias', async () => {
      const p = await preview5(orgS.master, lc);
      assert.equal(p.localCandidates, 0);
      assert.equal(p.excluded.localCooldown7d, 2);
      assert.equal(p.matched, 3);
    });

    it('lançamento pelo atalho com filtro Parceiro: 201 com 1 candidato (k2), igual à prévia', async () => {
      const created = await createList5(orgS.master, listBody5('Lista Parceiro lançada', { relationships: ['Parceiro'] }, productS));
      lp = created.id;
      const before = await preview5(orgS.master, lp);
      assert.equal(before.localCandidates, 1);
      assert.equal((await api5(orgS.master, 'POST', `/api/lst/lists/${lp}/publish`)).statusCode, 201);
      const launch = await api5(orgS.master, 'POST', '/api/dsp/launch', {
        listId: lp, channel: 'whatsapp', confirmNotSent: true, clientRequestId: randomUUID(),
      });
      assert.equal(launch.statusCode, 201, launch.body);
      assert.equal(launch.json().audienceSize, 1);
      assert.equal(launch.json().notSent, true);
      const recipients = await api5(orgS.master, 'GET', `/api/dsp/campaigns/${launch.json().id}/recipients`);
      assert.deepEqual(recipients.json().items.map((r: any) => r.name), ['Contato Sintético Bravo']);
    });

    it('lançamento com o mesmo público de Cliente falha com o mesmo detalhe da prévia e nada é gravado', async () => {
      const created = await createList5(orgS.master, listBody5('Lista Cliente repetida', { relationships: ['Cliente'] }, productS));
      lc2 = created.id;
      const p = await preview5(orgS.master, lc2);
      assert.equal(p.localCandidates, 0);
      assert.equal(p.matched, 3);
      assert.equal((await api5(orgS.master, 'POST', `/api/lst/lists/${lc2}/publish`)).statusCode, 201);
      const campaignsBefore = Number((await admin5.query('SELECT count(*)::int AS n FROM dsp_campaigns WHERE organization_id = $1', [orgS.id])).rows[0].n);
      const launch = await api5(orgS.master, 'POST', '/api/dsp/launch', {
        listId: lc2, channel: 'whatsapp', confirmNotSent: true, clientRequestId: randomUUID(),
      });
      assert.equal(launch.statusCode, 409, launch.body);
      assert.equal(launch.json().error.code, 'audience_empty');
      assert.deepEqual(launch.json().error.details.excluded, p.excluded, 'exclusões da simulação = prévia');
      assert.equal(launch.json().error.details.matched, p.matched, 'matched da simulação = prévia');
      const campaignsAfter = Number((await admin5.query('SELECT count(*)::int AS n FROM dsp_campaigns WHERE organization_id = $1', [orgS.id])).rows[0].n);
      assert.equal(campaignsAfter, campaignsBefore, 'falha não grava campanha');
    });

    it('lista sem filtro de empresa na mesma organização usa os demais contatos sem duplicar a janela de 7 dias', async () => {
      const created = await createList5(orgS.master, listBody5('Lista sem empresa após simulações', undefined, productS));
      const p = await preview5(orgS.master, created.id);
      // k1 e k3 (simulação Cliente) e k2 (lançamento Parceiro) já estão na janela local de 7 dias; só k4, sem empresa, entra.
      assert.equal(p.localCandidates, 1);
      assert.equal(p.excluded.localCooldown7d, 3);
    });
  });

  describe('publicação congela os filtros de empresa', () => {
    let published: string;

    it('lista publicada não aceita PUT com outro filtro (409 list_not_draft)', async () => {
      const created = await createList5(orgS.master, listBody5('Lista publicada imutável', { relationships: ['Cliente'] }, productS));
      published = created.id;
      assert.equal((await api5(orgS.master, 'POST', `/api/lst/lists/${published}/publish`)).statusCode, 201);
      const res = await api5(orgS.master, 'PUT', `/api/lst/lists/${published}`, {
        ...listBody5('Lista publicada imutável', { relationships: ['Parceiro'] }, productS), expectedRevision: created.revision,
      });
      assert.equal(res.statusCode, 409, res.body);
      assert.equal(res.json().error.code, 'list_not_draft');
    });

    it('trigger impede alterar qualquer filtro de empresa depois da publicação, pelo papel de runtime', async () => {
      const before = (await api5(orgS.master, 'GET', `/api/lst/lists/${published}`)).json().audience.companies;
      await assert.rejects(asRuntime5(orgS.id, 'UPDATE lst_lists SET audience_company_relationships = $2 WHERE id = $1', [published, ['Parceiro']]), /não pode ser alterada/);
      await assert.rejects(asRuntime5(orgS.id, 'UPDATE lst_lists SET audience_company_sizes = $2 WHERE id = $1', [published, ['Acima de 200 funcionários']]), /não pode ser alterada/);
      await assert.rejects(asRuntime5(orgS.id, 'UPDATE lst_lists SET audience_company_manager_ids = $2::uuid[] WHERE id = $1', [published, [orgS.m2]]), /não pode ser alterada/);
      const after = (await api5(orgS.master, 'GET', `/api/lst/lists/${published}`)).json().audience.companies;
      assert.deepEqual(after, before);
    });

    it('duplicar lista publicada copia os filtros congelados; a original não muda', async () => {
      const copy = await api5(orgS.master, 'POST', `/api/lst/lists/${published}/duplicate`);
      assert.equal(copy.statusCode, 201, copy.body);
      assert.deepEqual(copy.json().audience.companies, { relationships: ['Cliente'], accountManagerIds: [], sizes: [] });
      const original = await api5(orgS.master, 'GET', `/api/lst/lists/${published}`);
      assert.deepEqual(original.json().audience.companies.relationships, ['Cliente']);
      assert.equal(original.json().status, 'published');
    });

    it('encerrar continua permitido e não altera o público', async () => {
      const res = await api5(orgS.master, 'POST', `/api/lst/lists/${published}/end`);
      assert.equal(res.statusCode, 200, res.body);
      assert.equal(res.json().status, 'ended');
      assert.deepEqual(res.json().audience.companies.relationships, ['Cliente']);
    });
  });

  describe('permissões e tenant com filtros de empresa', () => {
    it('lista de outro tenant com filtros de empresa responde 404 igual a ID inexistente', async () => {
      const list = await createList5(orgP.master, listBody5('Lista de referência para tenant', { relationships: ['Cliente'] }));
      const cross = await api5(orgX.master, 'GET', `/api/lst/lists/${list.id}`);
      const missing = await api5(orgX.master, 'GET', `/api/lst/lists/${randomUUID()}`);
      assert.equal(cross.statusCode, 404);
      assert.deepEqual(cross.json(), missing.json());
    });

    it('PUT de lista de outro tenant com filtros de empresa responde 404 e não altera nada', async () => {
      const list = await createList5(orgP.master, listBody5('Lista do tenant P', { relationships: ['Cliente'] }));
      const res = await api5(orgX.master, 'PUT', `/api/lst/lists/${list.id}`, {
        ...listBody5('Tentativa cruzada', { relationships: ['Parceiro'] }), expectedRevision: list.revision,
      });
      assert.equal(res.statusCode, 404);
      const after = await api5(orgP.master, 'GET', `/api/lst/lists/${list.id}`);
      assert.deepEqual(after.json().audience.companies.relationships, ['Cliente']);
    });
  });
});
