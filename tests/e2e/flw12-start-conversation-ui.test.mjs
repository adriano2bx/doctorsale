// FLW-12 em Chrome headless, API real, PostgreSQL descartável e fixtures sintéticas.
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, request as httpRequest } from 'node:http';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Writable } from 'node:stream';
import { createRequire } from 'node:module';
import { launchChrome, openDirectPage } from './ui-harness.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
// pg vem de backend/node_modules (sem dependência nova na raiz de tests/).
const pg = createRequire(path.join(ROOT, 'backend', 'package.json'))('pg');
const DIST = path.resolve(process.env.FLW12_DIST ?? path.join(ROOT, 'frontend', 'dist'));
const ROUND = path.join(ROOT, 'artifacts', 'qa', 'flw12-start-conversation-20261210', 'round-3');
const BLOCKED = 'Iniciar conversa aguarda aprovação da permissão. A criação de protocolos por esta ação está indisponível.';
const VIEWPORTS = [
  { label: 'desktop', width: 1440, height: 900, mobile: false },
  { label: 'mobile', width: 390, height: 844, mobile: true },
];
const PROFILES = ['completo', 'parcial', 'master'];
const OLD_ACTION_PERMS = ['flow.view', 'conv.view', 'conv.accept', 'contact.read'];
const PASSWORD = `senha-${randomBytes(12).toString('hex')}`; // gerada por execução; não armazenada como literal
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.woff2': 'font/woff2', '.ico': 'image/x-icon' };

const results = [];

let chrome;
let front;
let api;
let admin;
let appPool;
let BASE;
let apiPort;
let hashPassword;
let out;
let shots;

// ---------- Pilha: front estático + /api repassado ao backend real ----------
function startFront(port0 = 0) {
  return new Promise((resolve) => {
    const server = createServer(async (req, res) => {
      if (req.url.startsWith('/api/')) {
        const up = httpRequest({ host: '127.0.0.1', port: apiPort, path: req.url, method: req.method, headers: { ...req.headers, host: `127.0.0.1:${apiPort}` } }, (r) => {
          res.writeHead(r.statusCode ?? 502, r.headers);
          r.pipe(res);
        });
        up.on('error', () => { res.writeHead(502); res.end(); });
        req.pipe(up);
        return;
      }
      const clean = decodeURIComponent(req.url.split('?')[0]);
      let file = path.join(DIST, clean === '/' ? 'index.html' : clean);
      if (!file.startsWith(DIST) || !existsSync(file)) file = path.join(DIST, 'index.html');
      try {
        const body = await readFile(file);
        res.writeHead(200, { 'content-type': MIME[path.extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
        res.end(body);
      } catch {
        res.writeHead(404); res.end();
      }
    });
    server.listen(port0, '127.0.0.1', () => resolve(server));
  });
}

async function apiCall(method, url, { cookie, body } = {}) {
  const headers = { origin: BASE, 'sec-fetch-site': 'same-origin' };
  if (cookie) headers.cookie = cookie;
  if (body !== undefined) headers['content-type'] = 'application/json';
  const res = await fetch(`${BASE}${url}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  return { status: res.status, json: text ? JSON.parse(text) : null, setCookie: res.headers.getSetCookie?.() ?? [] };
}

async function login(orgSlug, email) {
  const r = await apiCall('POST', '/api/auth/login', { body: { orgSlug, email, password: PASSWORD } });
  assert.equal(r.status, 200, `login ${email}: ${r.status}`);
  const raw = r.setCookie.find((c) => c.startsWith('ds_session='));
  return raw.split(';')[0];
}

// Cada cenário tem um tenant, um Flow editável e uma conversa existente no banco descartável.
async function seedFor(label, kind) {
  const stamp = `${label}-${kind}-${Date.now().toString(36)}`;
  const slug = `flw12-ui-${stamp}`;
  const org = (await admin.query('INSERT INTO organizations(slug, name, org_type) VALUES($1, $2, $3) RETURNING id',
    [slug, `Org FLW12 ${label} ${kind}`, 'negocios'])).rows[0].id;
  await admin.query('SELECT public.access_create_default_profiles($1)', [org]);

  let profile;
  if (kind === 'master') {
    profile = (await admin.query('SELECT id FROM access_profiles WHERE organization_id = $1 AND is_master', [org])).rows[0].id;
  } else {
    const perms = [...OLD_ACTION_PERMS, 'flow.edit', 'channels.view_all', 'queues.view_all']
      .filter((perm) => kind !== 'parcial' || perm !== 'conv.accept');
    profile = (await admin.query("INSERT INTO access_profiles(organization_id, name, conversation_view) VALUES($1, $2, 'all') RETURNING id",
      [org, `FLW12 UI ${kind}`])).rows[0].id;
    for (const permission of perms) {
      await admin.query('INSERT INTO access_profile_permissions(organization_id, profile_id, permission) VALUES($1, $2, $3)',
        [org, profile, permission]);
    }
  }

  const email = `${stamp}@teste.local`;
  const user = (await admin.query(
    `INSERT INTO users(organization_id, email_norm, full_name, password_hash, role, profile_id, status)
     VALUES($1, $2, $3, $4, $5, $6, 'ativo') RETURNING id`,
    [org, email, `Usuário Sintético ${kind}`, await hashPassword(PASSWORD), kind === 'master' ? 'master' : 'agente', profile])).rows[0].id;
  const channel = (await admin.query("INSERT INTO channels(organization_id, name, kind) VALUES($1, 'Canal Sintético UI', 'simulado') RETURNING id",
    [org])).rows[0].id;
  const queue = (await admin.query("INSERT INTO queues(organization_id, channel_id, name, kind) VALUES($1, $2, 'Fila Sintética UI', 'entrada') RETURNING id",
    [org, channel])).rows[0].id;
  await admin.query('INSERT INTO user_channels(organization_id, user_id, channel_id) VALUES($1, $2, $3)', [org, user, channel]);
  await admin.query('INSERT INTO user_queues(organization_id, user_id, queue_id) VALUES($1, $2, $3)', [org, user, queue]);
  const definition = (await admin.query("INSERT INTO flow_definitions(organization_id, kind, name, active) VALUES($1, 'opportunity', 'Funil Sintético UI', true) RETURNING id",
    [org])).rows[0].id;
  const stage = (await admin.query(`INSERT INTO flow_stages(organization_id, definition_id, definition_kind, name, position, percent, role)
    VALUES($1, $2, 'opportunity', 'Novo sintético', 1, 10, 'open') RETURNING id`, [org, definition])).rows[0].id;
  const contactName = `Contato Sintético ${kind}`;
  const contact = (await admin.query(`INSERT INTO contacts(organization_id, full_name, phone_digits, status, relationship, category)
    VALUES($1, $2, '5511000000000', 'Ativo', 'Cliente', 'Cliente') RETURNING id`, [org, contactName])).rows[0].id;
  const title = `Oportunidade Sintética ${label} ${kind}`;
  const flow = (await admin.query(`INSERT INTO flows(organization_id, kind, definition_id, stage_id, title, responsible_user_id, created_by_user_id, contact_id)
    VALUES($1, 'opportunity', $2, $3, $4, $5, $5, $6) RETURNING id`, [org, definition, stage, title, user, contact])).rows[0].id;
  const conversation = (await admin.query(`INSERT INTO conversations(organization_id, contact_id, channel_id, queue_id, assigned_user_id, status, accepted_at, origin_flow_id)
    VALUES($1, $2, $3, $4, $5, 'em_atendimento', now(), $6) RETURNING id`, [org, contact, channel, queue, user, flow])).rows[0].id;
  const cookie = await login(slug, email);
  return { org, flow, title, contactName, conversation, cookie };
}

describe('FLW-12 · card bloqueado e conversa existente · navegador e API real', {
  skip: !(process.env.DATABASE_URL && process.env.DATABASE_APP_URL) && 'defina DATABASE_URL e DATABASE_APP_URL',
}, () => {
  before(async () => {
    assert.ok(existsSync(path.join(DIST, 'index.html')), 'frontend compilado ausente');
    mkdirSync(ROUND, { recursive: true });
    out = mkdtempSync(path.join(ROUND, 'e2e-'));
    shots = path.join(out, 'screenshots');
    mkdirSync(shots);
    admin = new pg.Pool({ connectionString: process.env.DATABASE_URL });
    appPool = new pg.Pool({ connectionString: process.env.DATABASE_APP_URL });
    front = await startFront(0);
    const frontPort = front.address().port;
    BASE = `http://127.0.0.1:${frontPort}`;
    // Backend real na mesma base pública (Origin do navegador = publicOrigin).
    const { buildApp } = await import('../../backend/src/app.ts');
    const { latestMigrationVersion } = await import('../../backend/src/migrations.ts');
    ({ hashPassword } = await import('../../backend/src/security.ts'));
    const cfg = {
      env: 'development', port: 0, publicOrigin: BASE, cookieSecure: false, sessionTtlHours: 8, simulatedChannel: false,
      loginThrottleKey: Buffer.alloc(32, 11),
      db: { host: 'db', port: 5432, database: 'doctorsale', user: 'postgres', password: 'qa-only' },
    };
    const logStream = new Writable({ write(_c, _e, cb) { cb(); } });
    api = await buildApp(cfg, appPool, latestMigrationVersion(), await hashPassword('dummy-login-password'), logStream);
    await api.listen({ port: 0, host: '127.0.0.1' });
    apiPort = api.server.address().port;
    chrome = await launchChrome();
  });

  after(async () => {
    await chrome?.close();
    await api?.close();
    front?.close();
    await appPool?.end();
    await admin?.end();
    if (out) writeFileSync(path.join(out, 'results.json'), JSON.stringify({ generatedAt: new Date().toISOString(), results }, null, 2));
  });

  for (const vp of VIEWPORTS) {
    for (const kind of PROFILES) {
      it(`${vp.label} ${vp.width}×${vp.height} · ${kind} · status sem GET/POST e navegação preservada`, async () => {
        const seed = await seedFor(vp.label, kind);
        const page = await openDirectPage(chrome);
        const requests = [];
        page.cdp.on('Network.requestWillBeSent', ({ request }) => {
          const url = new URL(request.url);
          if (url.origin === BASE && url.pathname.startsWith('/api/')) {
            requests.push({ method: request.method, path: url.pathname });
          }
        });
        const section = `.fl-detail section[aria-labelledby="fl-conv-sec-${seed.flow}"]`;
        const headingIs = (title) => `document.querySelector('.fl-detail h2')?.textContent === ${JSON.stringify(title)}`;
        const assertBlocked = async () => {
          await page.waitFor(`document.querySelector(${JSON.stringify(section + ' [role="status"]')})?.textContent.trim() === ${JSON.stringify(BLOCKED)}`,
            { label: 'status acessível do card' });
          assert.equal(await page.text(section + ' [role="status"]'), BLOCKED);
          assert.equal(await page.evaluate(`document.querySelector(${JSON.stringify(section)})?.querySelector('button, a, form, [tabindex], [role="button"]') === null`), true);
          const detail = await page.text('.fl-detail');
          assert.doesNotMatch(detail, /Abre um protocolo|Protocolo aberto|exige ver conversas|aguardando canal|nenhuma mensagem é enviada/i);
          assert.equal(await page.evaluate(`[...document.querySelectorAll('.fl-detail button, .fl-detail [role="button"], .fl-detail a')].some((el) =>
            /iniciar conversa/i.test(el.getAttribute('aria-label') || el.textContent))`), false);
          assert.equal(await page.evaluate(`document.querySelector('.fl-conv-modal') === null`), true);
        };

        try {
          await page.cdp.send('Emulation.setDeviceMetricsOverride', { width: vp.width, height: vp.height, deviceScaleFactor: 1, mobile: vp.mobile });
          await page.cdp.send('Network.setCookie', { name: 'ds_session', value: seed.cookie.slice(seed.cookie.indexOf('=') + 1), url: BASE, path: '/', httpOnly: true });
          await page.goto(`${BASE}/`);
          await page.waitFor(`!!document.querySelector('nav.nav-list')`, { label: 'menu' });

          const me = await apiCall('GET', '/api/me', { cookie: seed.cookie });
          assert.equal(me.status, 200);
          assert.equal(me.json.user.profile.isMaster, kind === 'master');
          for (const perm of OLD_ACTION_PERMS) {
            assert.equal(me.json.permissions.includes(perm), kind !== 'parcial' || perm !== 'conv.accept', perm);
          }

          await page.click('button[aria-label="Flows"]');
          await page.waitFor(`[...document.querySelectorAll('button.fl-row')].some((row) => row.textContent.includes(${JSON.stringify(seed.title)}))`,
            { label: 'Flow na lista' });
          await page.click('button.fl-row', seed.title, { exact: false });
          await page.waitFor(headingIs(seed.title), { label: 'detalhe do Flow' });
          await assertBlocked();
          await page.evaluate(`document.querySelector(${JSON.stringify(section)}).scrollIntoView({ block: 'center' })`);
          assert.equal(await page.evaluate(`(() => {
            const status = document.querySelector(${JSON.stringify(section + ' [role="status"]')});
            const r = status.getBoundingClientRect();
            return r.width > 0 && r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth;
          })()`), true, 'status cabe no viewport');
          const screenshot = await page.cdp.send('Page.captureScreenshot', { format: 'png' });
          writeFileSync(path.join(shots, `${vp.label}-${kind}-card-bloqueado.png`), Buffer.from(screenshot.data, 'base64'));

          const updatedTitle = `${seed.title} editada`;
          await page.setField('input[minlength="3"]', updatedTitle, { within: '.fl-detail' });
          await page.click('button', 'Salvar dados', { within: '.fl-detail' });
          await page.waitFor(headingIs(updatedTitle), { label: 'título salvo' });
          await assertBlocked();

          await page.click('button[aria-label="Conversas & Atendimentos"]');
          await page.waitFor(`!!document.querySelector('.q-tabs')`, { label: 'Atendimento' });
          await page.click('button[role="tab"]', 'Minhas Conversas');
          await page.waitFor(`[...document.querySelectorAll('.q-list .qc')].some((item) => item.textContent.includes(${JSON.stringify(seed.contactName)}))`,
            { label: 'conversa existente' });
          await page.click('.q-list .qc', seed.contactName, { exact: false });
          await page.waitFor(`!!document.querySelector('.ch-origin button')`, { label: 'vínculo ao Flow de origem' });
          assert.match(await page.text('.ch-origin'), /Conversa iniciada a partir do flow/);
          await page.click('button', 'Abrir flow', { within: '.ch-origin' });
          await page.waitFor(headingIs(updatedTitle), { label: 'retorno ao detalhe do Flow de origem' });
          await assertBlocked();

          assert.deepEqual(requests.filter((r) => /^\/api\/flows\/[^/]+\/conversation-start\/?$/.test(r.path)), []);
          assert.ok(requests.some((r) => r.method === 'GET' && r.path === `/api/flows/${seed.flow}`), 'monitor observou leitura do Flow');
          assert.ok(requests.some((r) => r.method === 'PATCH' && r.path === `/api/flows/${seed.flow}`), 'monitor observou edição do Flow');
          assert.ok(requests.some((r) => r.method === 'GET' && r.path === `/api/conversations/${seed.conversation}`), 'monitor observou conversa existente');
          const records = (await admin.query(`SELECT
            (SELECT array_agg(id) FROM conversations WHERE organization_id = $1) AS conversations,
            (SELECT count(*)::int FROM flow_conversation_starts WHERE organization_id = $1) AS starts`, [seed.org])).rows[0];
          assert.deepEqual(records, { conversations: [seed.conversation], starts: 0 });
          assert.deepEqual(page.pageErrors, []);
          results.push({ viewport: vp.label, width: vp.width, height: vp.height, profile: kind,
            roleStatus: BLOCKED, conversationStartRequests: { GET: 0, POST: 0 },
            recordedApiRequests: requests.length, flowEdit: true, existingConversationAndReturn: true, newProtocols: 0 });
        } finally {
          await page.close();
        }
      });
    }
  }
});
