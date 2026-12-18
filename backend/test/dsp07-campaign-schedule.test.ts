import { randomUUID, randomBytes } from 'node:crypto';
/**
 * DSP-07 (fatia local): tipo de campanha (pontual, recorrente, permanente) e frequência da recorrência.
 * Testes de API contra PostgreSQL descartável (papel doctorsale_app: RLS e grants ativos; DATABASE_URL só para fixtures).
 * Não cobre categoria nem validade (lacunas registradas em docs/contracts/LOCAL-DSP-LST.md §10.3).
 * Dados sintéticos apenas; nenhum envio, provedor, agendador ou worker.
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.js';
import type { AppConfig } from '../src/config.js';
import { latestMigrationVersion } from '../src/migrations.js';
import { hashPassword } from '../src/security.js';

const PASSWORD = `senha-${randomBytes(12).toString('hex')}`;
const cfg: AppConfig = {
  env: 'development', deploymentMode: 'evaluation', port: 3000, publicOrigin: 'http://127.0.0.1:18090',
  cookieSecure: false, sessionTtlHours: 8, simulatedChannel: false,
  loginThrottleKey: Buffer.alloc(32, 7),
  db: { host: 'db', port: 5432, database: 'doctorsale', user: 'postgres', password: 'qa-only' },
};

interface Actor { cookie: string }

/** Campos que jamais podem aparecer na resposta de campanha (contato e identificação de destinatário). */
const CONTACT_KEYS = ['phone', 'phoneMasked', 'email', 'fullName', 'cpf', 'contactId', 'recipients', 'candidates'];

describe('DSP-07 · tipo e recorrência de campanha (API, PostgreSQL, fatia local sem envio)', () => {
  let app: FastifyInstance;
  let pool: pg.Pool;
  let admin: pg.Pool;
  let orgA: string;
  let orgB: string;
  let masterA: Actor;
  let masterB: Actor;
  let viewerA: Actor; // dsp.view e lst.view: lê, não edita
  let listA: string;

  async function login(slug: string, email: string): Promise<string> {
    const res = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { orgSlug: slug, email, password: PASSWORD } });
    assert.equal(res.statusCode, 200, `login falhou: ${res.statusCode}`);
    return res.cookies.find((c) => c.name === 'ds_session')?.value ?? '';
  }

  async function makeUser(orgId: string, profileId: string, role: string, email: string): Promise<void> {
    const hash = await hashPassword(PASSWORD);
    await admin.query(
      `INSERT INTO users(organization_id, email_norm, full_name, password_hash, role, profile_id, created_at)
       VALUES($1, $2, 'Usuário Sintético', $3, $4, $5, now())`,
      [orgId, email, hash, role, profileId],
    );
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

  async function customProfile(orgId: string, name: string, perms: string[]): Promise<string> {
    const r = await admin.query(`INSERT INTO access_profiles(organization_id, name, conversation_view) VALUES($1, $2, 'none') RETURNING id`, [orgId, name]);
    for (const perm of perms) {
      await admin.query('INSERT INTO access_profile_permissions(organization_id, profile_id, permission) VALUES($1, $2, $3)', [orgId, r.rows[0].id, perm]);
    }
    return r.rows[0].id;
  }

  async function api(actor: Actor | null, method: string, url: string, payload?: unknown) {
    return app.inject({ method: method as any, url, cookies: actor ? { ds_session: actor.cookie } : undefined, payload: (payload ?? (method === 'GET' ? undefined : {})) as any });
  }

  async function createProduct(actor: Actor, name: string): Promise<string> {
    const cat = await api(actor, 'POST', '/api/products/categories', { name: `Categoria ${name}`, description: 'sintética' });
    const fam = await api(actor, 'POST', '/api/products/families', { categoryId: cat.json().id, name: `Família ${name}`, description: 'sintética' });
    const res = await api(actor, 'POST', '/api/products', {
      type: 'service', categoryId: cat.json().id, familyId: fam.json().id, name, sku: `SVC${randomUUID().replace(/-/g, '').slice(0, 12).toUpperCase()}`, defaultValueCents: 10000, capacityUnits: 10,
    });
    assert.equal(res.statusCode, 201, res.body);
    return res.json().id;
  }

  async function publishedList(actor: Actor, productId: string, name: string): Promise<string> {
    const created = await api(actor, 'POST', '/api/lst/lists', {
      name, title: 'Oferta sintética', presentation: 'Apresentação sintética', validUntil: '2099-12-31', channel: 'whatsapp',
      items: [{ productId, discountPercent: 0 }],
    });
    assert.equal(created.statusCode, 201, created.body);
    const pub = await api(actor, 'POST', `/api/lst/lists/${created.json().id}/publish`);
    assert.equal(pub.statusCode, 201, pub.body);
    return created.json().id;
  }

  /** Cada simulação local consome os candidatos (janela local de 7 dias por contato/canal): cria contatos novos. */
  async function freshConsentedContact(actor: Actor): Promise<void> {
    const n = randomUUID().slice(0, 8);
    const created = await api(actor, 'POST', '/api/contacts', { fullName: `Contato sintético ${n}`, phone: `11${Math.floor(900000000 + Math.random() * 99999999)}`, email: `sintetico-${n}@example.test` });
    assert.equal(created.statusCode, 201, created.body);
    const consent = await api(actor, 'PUT', `/api/contacts/${created.json().id}/marketing-consent`, { granted: true, channel: 'manual' });
    assert.equal(consent.statusCode, 200, consent.body);
  }

  async function createDraft(actor: Actor, extra: Record<string, unknown> = {}) {
    return api(actor, 'POST', '/api/dsp/campaigns', { listId: listA, channel: 'whatsapp', name: 'Campanha DSP-07', ...extra });
  }

  before(async () => {
    if (!process.env.DATABASE_URL || !process.env.DATABASE_APP_URL) {
      throw new Error('DATABASE_URL e DATABASE_APP_URL devem estar definidas');
    }
    pool = new pg.Pool({ connectionString: process.env.DATABASE_APP_URL });
    admin = new pg.Pool({ connectionString: process.env.DATABASE_URL });
    app = await buildApp(cfg, pool, latestMigrationVersion(), await hashPassword('dummy-login-password'));

    const stamp = Date.now().toString(36);
    orgA = await makeOrg(`dsp07-a-${stamp}`);
    orgB = await makeOrg(`dsp07-b-${stamp}`);
    const masterProfileA = await profileId(orgA, 'Master');
    const masterProfileB = await profileId(orgB, 'Master');
    const viewerProfile = await customProfile(orgA, `Consulta DSP-07 ${stamp}`, ['lst.view', 'dsp.view']);
    const emails = { masterA: `master-a-${stamp}@test.local`, masterB: `master-b-${stamp}@test.local`, viewer: `viewer-${stamp}@test.local` };
    await makeUser(orgA, masterProfileA, 'master', emails.masterA);
    await makeUser(orgB, masterProfileB, 'master', emails.masterB);
    await makeUser(orgA, viewerProfile, 'consulta', emails.viewer);
    masterA = { cookie: await login(`dsp07-a-${stamp}`, emails.masterA) };
    masterB = { cookie: await login(`dsp07-b-${stamp}`, emails.masterB) };
    viewerA = { cookie: await login(`dsp07-a-${stamp}`, emails.viewer) };

    const productA = await createProduct(masterA, `Serviço sintético DSP-07 ${stamp}`);
    listA = await publishedList(masterA, productA, `Lista DSP-07 ${stamp}`);
  });

  after(async () => {
    if (app) await app.close();
    if (pool) await pool.end();
    if (admin) await admin.end();
  });

  describe('criação e validação do catálogo', () => {
    it('sem tipo informado cria rascunho pontual sem frequência, com metadados e sem campos de contato', async () => {
      const res = await createDraft(masterA);
      assert.equal(res.statusCode, 201, res.body);
      const body = res.json();
      assert.equal(body.scheduleType, 'pontual');
      assert.equal(body.recurrenceFrequency, null);
      assert.equal(body.status, 'draft');
      assert.equal(body.notSent, true);
      assert.equal(body.automaticDispatch, false);
      for (const key of CONTACT_KEYS) assert.equal(key in body, false, `campo de contato exposto: ${key}`);
    });

    it('recorrente exige frequência do catálogo (semanal, quinzenal ou mensal)', async () => {
      const sem = await createDraft(masterA, { scheduleType: 'recorrente' });
      assert.equal(sem.statusCode, 400, sem.body);
      assert.equal(sem.json().error.code, 'validation_error');
      assert.match(sem.json().error.message, /recurrenceFrequency/);

      const nula = await createDraft(masterA, { scheduleType: 'recorrente', recurrenceFrequency: null });
      assert.equal(nula.statusCode, 400, nula.body);

      const fora = await createDraft(masterA, { scheduleType: 'recorrente', recurrenceFrequency: 'diaria' });
      assert.equal(fora.statusCode, 400, fora.body);

      const ok = await createDraft(masterA, { scheduleType: 'recorrente', recurrenceFrequency: 'quinzenal' });
      assert.equal(ok.statusCode, 201, ok.body);
      assert.equal(ok.json().scheduleType, 'recorrente');
      assert.equal(ok.json().recurrenceFrequency, 'quinzenal');
    });

    it('valores fora do catálogo de tipo são recusados com 400 e nada é criado', async () => {
      const before = Number((await admin.query('SELECT count(*)::int AS n FROM dsp_campaigns WHERE organization_id = $1', [orgA])).rows[0].n);
      for (const scheduleType of ['diario', 'Pontual', '', 7, null]) {
        const res = await createDraft(masterA, { scheduleType });
        assert.equal(res.statusCode, 400, `scheduleType=${JSON.stringify(scheduleType)}: ${res.body}`);
        assert.equal(res.json().error.code, 'validation_error');
      }
      const after = Number((await admin.query('SELECT count(*)::int AS n FROM dsp_campaigns WHERE organization_id = $1', [orgA])).rows[0].n);
      assert.equal(after, before);
    });

    it('frequência informada para pontual é recusada (400)', async () => {
      const res = await createDraft(masterA, { scheduleType: 'pontual', recurrenceFrequency: 'mensal' });
      assert.equal(res.statusCode, 400, res.body);
      assert.match(res.json().error.message, /recurrenceFrequency/);
    });

    it('permanente é recusado com 409 porque só existe para cobrança por integração (ausente localmente)', async () => {
      const before = Number((await admin.query('SELECT count(*)::int AS n FROM dsp_campaigns WHERE organization_id = $1', [orgA])).rows[0].n);
      const res = await createDraft(masterA, { scheduleType: 'permanente' });
      assert.equal(res.statusCode, 409, res.body);
      assert.equal(res.json().error.code, 'schedule_type_unavailable');
      const after = Number((await admin.query('SELECT count(*)::int AS n FROM dsp_campaigns WHERE organization_id = $1', [orgA])).rows[0].n);
      assert.equal(after, before);
    });
  });

  describe('edição enquanto rascunho, revisão e imutabilidade', () => {
    it('edita tipo e frequência de rascunho com revisão, incrementando a revisão', async () => {
      const draft = (await createDraft(masterA, { scheduleType: 'pontual' })).json();
      const res = await api(masterA, 'PUT', `/api/dsp/campaigns/${draft.id}`, { expectedRevision: draft.revision, scheduleType: 'recorrente', recurrenceFrequency: 'mensal' });
      assert.equal(res.statusCode, 200, res.body);
      assert.equal(res.json().scheduleType, 'recorrente');
      assert.equal(res.json().recurrenceFrequency, 'mensal');
      assert.equal(res.json().revision, draft.revision + 1);

      const back = await api(masterA, 'PUT', `/api/dsp/campaigns/${draft.id}`, { expectedRevision: res.json().revision, scheduleType: 'pontual' });
      assert.equal(back.statusCode, 200, back.body);
      assert.equal(back.json().scheduleType, 'pontual');
      assert.equal(back.json().recurrenceFrequency, null, 'trocar para pontual limpa a frequência');
    });

    it('edição sem tipo preserva tipo e frequência existentes', async () => {
      const draft = (await createDraft(masterA, { scheduleType: 'recorrente', recurrenceFrequency: 'semanal' })).json();
      const res = await api(masterA, 'PUT', `/api/dsp/campaigns/${draft.id}`, { expectedRevision: draft.revision, name: 'Nome novo sintético' });
      assert.equal(res.statusCode, 200, res.body);
      assert.equal(res.json().scheduleType, 'recorrente');
      assert.equal(res.json().recurrenceFrequency, 'semanal');
    });

    it('PUT recorrente sem frequência, com tipo atual pontual, é recusado com 400', async () => {
      const draft = (await createDraft(masterA)).json();
      const res = await api(masterA, 'PUT', `/api/dsp/campaigns/${draft.id}`, { expectedRevision: draft.revision, scheduleType: 'recorrente' });
      assert.equal(res.statusCode, 400, res.body);
      const latest = (await api(masterA, 'GET', `/api/dsp/campaigns/${draft.id}`)).json();
      assert.equal(latest.revision, draft.revision, 'nada foi gravado');
      assert.equal(latest.scheduleType, 'pontual');
    });

    it('PUT permanente é recusado com 409 e não altera revisão, tipo nem frequência gravados', async () => {
      const draft = (await createDraft(masterA, { scheduleType: 'recorrente', recurrenceFrequency: 'mensal' })).json();
      const put = await api(masterA, 'PUT', `/api/dsp/campaigns/${draft.id}`, { expectedRevision: draft.revision, scheduleType: 'permanente' });
      assert.equal(put.statusCode, 409, put.body);
      assert.equal(put.json().error.code, 'schedule_type_unavailable');

      const latest = (await api(masterA, 'GET', `/api/dsp/campaigns/${draft.id}`)).json();
      assert.equal(latest.revision, draft.revision, 'revisão não mudou');
      assert.equal(latest.scheduleType, 'recorrente');
      assert.equal(latest.recurrenceFrequency, 'mensal');
      const row = (await admin.query('SELECT revision, schedule_type, recurrence_frequency FROM dsp_campaigns WHERE id = $1', [draft.id])).rows[0];
      assert.deepEqual({ ...row, revision: Number(row.revision) }, { revision: draft.revision, schedule_type: 'recorrente', recurrence_frequency: 'mensal' }, 'banco não mudou');
    });

    it('revisão antiga recebe 409 version_conflict e o tipo não muda', async () => {
      const draft = (await createDraft(masterA, { scheduleType: 'pontual' })).json();
      const stale = await api(masterA, 'PUT', `/api/dsp/campaigns/${draft.id}`, { expectedRevision: draft.revision + 5, scheduleType: 'recorrente', recurrenceFrequency: 'mensal' });
      assert.equal(stale.statusCode, 409, stale.body);
      assert.equal(stale.json().error.code, 'version_conflict');
      const latest = (await api(masterA, 'GET', `/api/dsp/campaigns/${draft.id}`)).json();
      assert.equal(latest.scheduleType, 'pontual');
    });

    it('campanha simulada: a API recusa edição do tipo (409) e o banco recusa a alteração direta', async () => {
      const draft = (await createDraft(masterA, { scheduleType: 'recorrente', recurrenceFrequency: 'mensal' })).json();
      await freshConsentedContact(masterA);
      const sim = await api(masterA, 'POST', `/api/dsp/campaigns/${draft.id}/simulate`, { confirmNotSent: true });
      assert.equal(sim.statusCode, 200, sim.body);
      assert.equal(sim.json().status, 'simulated');
      assert.equal(sim.json().scheduleType, 'recorrente', 'simular não altera o tipo');

      const put = await api(masterA, 'PUT', `/api/dsp/campaigns/${draft.id}`, { expectedRevision: sim.json().revision, scheduleType: 'pontual' });
      assert.equal(put.statusCode, 409, put.body);
      assert.equal(put.json().error.code, 'campaign_not_draft');

      await assert.rejects(
        admin.query(`UPDATE public.dsp_campaigns SET schedule_type = 'pontual', recurrence_frequency = NULL WHERE id = $1`, [draft.id]),
        (err: any) => err.code === '42501' && /rascunho/.test(err.message),
      );
    });

    it('campanha agendada mantém tipo e recorrência como metadado, sem disparo automático', async () => {
      const draft = (await createDraft(masterA, { scheduleType: 'recorrente', recurrenceFrequency: 'quinzenal' })).json();
      const when = new Date(Date.now() + 3 * 86400_000).toISOString();
      const sched = await api(masterA, 'POST', `/api/dsp/campaigns/${draft.id}/schedule`, { scheduledAt: when, expectedRevision: draft.revision });
      assert.equal(sched.statusCode, 200, sched.body);
      assert.equal(sched.json().status, 'scheduled');
      assert.equal(sched.json().automaticDispatch, false);
      assert.equal(sched.json().scheduleType, 'recorrente');
      assert.equal(sched.json().recurrenceFrequency, 'quinzenal');

      const put = await api(masterA, 'PUT', `/api/dsp/campaigns/${draft.id}`, { expectedRevision: sched.json().revision, scheduleType: 'pontual' });
      assert.equal(put.statusCode, 409, put.body);
      assert.equal(put.json().error.code, 'campaign_not_draft');
    });

    it('o gatilho bloqueia alteração de tipo fora de rascunho mesmo sem passar pela API', async () => {
      const r = await admin.query(
        `INSERT INTO dsp_campaigns (organization_id, name, channel, status, schedule_type, recurrence_frequency)
         VALUES ($1, 'Gatilho sintético', 'whatsapp', 'ended', 'recorrente', 'mensal') RETURNING id`,
        [orgA],
      );
      await assert.rejects(
        admin.query(`UPDATE public.dsp_campaigns SET recurrence_frequency = 'semanal' WHERE id = $1`, [r.rows[0].id]),
        (err: any) => err.code === '42501',
      );
    });
  });

  describe('duplicação, lançamento simulado e isolamento', () => {
    it('duplicar copia tipo e frequência do rascunho de origem', async () => {
      const src = (await createDraft(masterA, { scheduleType: 'recorrente', recurrenceFrequency: 'mensal' })).json();
      const dup = await api(masterA, 'POST', `/api/dsp/campaigns/${src.id}/duplicate`);
      assert.equal(dup.statusCode, 201, dup.body);
      assert.equal(dup.json().scheduleType, 'recorrente');
      assert.equal(dup.json().recurrenceFrequency, 'mensal');
      assert.equal(dup.json().sourceCampaignId, src.id);
    });

    it('lançamento local cria rascunho pontual e registra apenas simulação (não enviado)', async () => {
      await freshConsentedContact(masterA);
      const res = await api(masterA, 'POST', '/api/dsp/launch', { listId: listA, channel: 'whatsapp', confirmNotSent: true, clientRequestId: randomUUID() });
      assert.equal(res.statusCode, 201, res.body);
      const body = res.json();
      assert.equal(body.status, 'simulated');
      assert.equal(body.scheduleType, 'pontual');
      assert.equal(body.recurrenceFrequency, null);
      assert.equal(body.notSent, true);
      assert.equal(body.scheduledAt, null);
      assert.equal(body.automaticDispatch, false);
    });

    it('lista e detalhe devolvem tipo e frequência; leitura exige dsp.view e é tenant-scoped', async () => {
      const draft = (await createDraft(masterA, { scheduleType: 'recorrente', recurrenceFrequency: 'semanal' })).json();
      const viewer = await api(viewerA, 'GET', `/api/dsp/campaigns/${draft.id}`);
      assert.equal(viewer.statusCode, 200, viewer.body);
      assert.equal(viewer.json().scheduleType, 'recorrente');
      const list = await api(viewerA, 'GET', '/api/dsp/campaigns?bucket=active');
      assert.equal(list.statusCode, 200, list.body);
      const item = list.json().items.find((i: any) => i.id === draft.id);
      assert.ok(item, 'campanha aparece na listagem');
      assert.equal(item.recurrenceFrequency, 'semanal');
      assert.equal(item.scheduleType, 'recorrente');

      assert.equal((await api(masterB, 'GET', `/api/dsp/campaigns/${draft.id}`)).statusCode, 404);
      assert.equal((await api(masterB, 'PUT', `/api/dsp/campaigns/${draft.id}`, { expectedRevision: draft.revision, scheduleType: 'pontual' })).statusCode, 404);
      assert.equal((await api(masterB, 'POST', `/api/dsp/campaigns/${draft.id}/duplicate`)).statusCode, 404);
    });

    it('visualizador (dsp.view) não edita tipo: 403, sem alteração', async () => {
      const draft = (await createDraft(masterA, { scheduleType: 'pontual' })).json();
      const res = await api(viewerA, 'PUT', `/api/dsp/campaigns/${draft.id}`, { expectedRevision: draft.revision, scheduleType: 'recorrente', recurrenceFrequency: 'mensal' });
      assert.equal(res.statusCode, 403, res.body);
      assert.equal((await api(masterA, 'GET', `/api/dsp/campaigns/${draft.id}`)).json().scheduleType, 'pontual');
    });

    it('auditoria registra o tipo na criação e na edição sem conteúdo de contato', async () => {
      const draft = (await createDraft(masterA, { scheduleType: 'recorrente', recurrenceFrequency: 'mensal' })).json();
      await api(masterA, 'PUT', `/api/dsp/campaigns/${draft.id}`, { expectedRevision: draft.revision, scheduleType: 'pontual' });
      const rows = (await admin.query(
        `SELECT action, detail FROM audit_events WHERE object_id = $1 AND action IN ('dsp_campaign_created', 'dsp_campaign_updated') ORDER BY created_at`,
        [draft.id],
      )).rows;
      assert.equal(rows.length, 2, JSON.stringify(rows));
      assert.equal(rows[0].detail.scheduleType, 'recorrente');
      assert.equal(rows[1].detail.scheduleType, 'pontual');
      for (const r of rows) assert.equal(JSON.stringify(r.detail).includes('@'), false);
    });
  });
});
