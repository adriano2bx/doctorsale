// PRD-03 follow-up · jornada integrada de cadastro com foto: navegador real → app real (backend/src via tsx)
// → PostgreSQL 16 descartável (container próprio, sem volume) → diretório de armazenamento temporário.
// Nada aqui usa o Compose principal, volumes nomeados, secrets do repositório, dados reais ou rede externa.
// Todos os segredos são gerados por execução em um diretório temporário, que é removido no final.
// Evidências: artifacts/qa/products-prd03-create-photo-followup-20261210/integration-results.json e screenshots/.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFile } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { createServer as createHttpServer, request as httpRequest } from 'node:http';
import { createServer as createNetServer, connect as netConnect } from 'node:net';
import { mkdtemp, mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32, deflateSync } from 'node:zlib';
import { assertDistBuilt, launchChrome, openDirectPage } from './ui-harness.mjs';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const BACKEND = path.join(ROOT, 'backend');
const DIST = fileURLToPath(new URL('../../frontend/dist/', import.meta.url));
const OUT = path.join(ROOT, 'artifacts/qa/products-prd03-create-photo-followup-20261210/');
const PG_IMAGE = 'postgres:16-alpine';
const SUFFIX = randomBytes(3).toString('hex');
const PG_CONTAINER = `ds-prd03-fu-pg-${SUFFIX}`;
const ORG_SLUG = 'clinica-demo';
const MASTER_EMAIL = 'coordenacao@clinica-demo.example.test';
const DRAWER = '.prd-drawer';
const SKU_OK = `FUOK${SUFFIX.toUpperCase()}`;
const SKU_FAIL = `FUFAIL${SUFFIX.toUpperCase()}`;
const NAME_OK = `Produto Sintético Foto ${SUFFIX}`;
const NAME_FAIL = `Produto Sintético Falha ${SUFFIX}`;

const evidence = {
  task: 'followup-prd03-photo-reliability-integration-20261210',
  started: new Date().toISOString(),
  isolation: { postgresContainer: PG_CONTAINER, postgresImage: PG_IMAGE, volumes: 'nenhum (tmpfs)', composeMain: 'não usado', network: 'loopback 127.0.0.1' },
  steps: [],
  journeyOk: null,
  journeyFail: null,
  storage: {},
  cleanup: null,
};
const state = { tmp: null, pgHostPort: null, appPort: null, proxyPort: null, proxy: null, app: null, pg: false, chrome: null, page: null };

function step(name, data = {}) { evidence.steps.push({ at: new Date().toISOString(), name, ...data }); }
function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

function run(cmd, args, opts = {}) {
  return new Promise((resolve) => {
    execFile(cmd, args, { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, ...opts }, (error, stdout, stderr) => {
      resolve({ code: error ? (typeof error.code === 'number' ? error.code : 1) : 0, stdout: stdout ?? '', stderr: stderr ?? '' });
    });
  });
}

async function freePort() {
  return new Promise((resolve, reject) => {
    const s = createNetServer();
    s.on('error', reject);
    s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); });
  });
}

async function waitUntil(fn, label, timeout = 90000) {
  const end = Date.now() + timeout;
  let last;
  while (Date.now() < end) {
    try { last = await fn(); if (last) return last; } catch (err) { last = err; }
    await sleep(300);
  }
  throw new Error(`Tempo esgotado aguardando: ${label}${last instanceof Error ? ` (${last.message})` : ''}`);
}

function listening(port) {
  return new Promise((resolve) => {
    const s = netConnect({ host: '127.0.0.1', port });
    s.once('connect', () => { s.destroy(); resolve(true); });
    s.once('error', () => resolve(false));
    s.setTimeout(1000, () => { s.destroy(); resolve(false); });
  });
}

function syntheticPng(size) {
  const rows = Buffer.alloc((size * 3 + 1) * size);
  for (let y = 0; y < size; y += 1) {
    const base = y * (size * 3 + 1);
    for (let x = 0; x < size; x += 1) {
      rows[base + 1 + x * 3] = x * 4;
      rows[base + 2 + x * 3] = y * 4;
      rows[base + 3 + x * 3] = 150;
    }
  }
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
    return Buffer.concat([len, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
}
const PHOTO = syntheticPng(64);
const sha = (b) => createHash('sha256').update(b).digest('hex');

// Chamada HTTP à origem pública (mesma origem do navegador: proxy → app). Mutações enviam Origin da própria origem.
async function api(method, p, { cookie, body, raw, headers = {} } = {}) {
  const h = { ...headers };
  if (cookie) h.cookie = cookie;
  if (method !== 'GET') { h.origin = `http://127.0.0.1:${state.proxyPort}`; h['sec-fetch-site'] = 'same-origin'; }
  if (body !== undefined && !raw) h['content-type'] = 'application/json';
  const res = await fetch(`http://127.0.0.1:${state.proxyPort}${p}`, { method, headers: h, body: raw ?? (body !== undefined ? JSON.stringify(body) : undefined) });
  const buf = Buffer.from(await res.arrayBuffer());
  let data = null;
  try { data = buf.length ? JSON.parse(buf.toString('utf8')) : null; } catch { data = null; }
  const sessionLine = (res.headers.getSetCookie?.() ?? []).find((c) => c.startsWith('ds_session=')) ?? null;
  return { status: res.status, data, buf, contentType: res.headers.get('content-type'), cookie: sessionLine ? sessionLine.split(';')[0] : null };
}

/** Proxy de loopback: serve frontend/dist e encaminha /api/* ao app, na mesma origem que o navegador vê. */
function startProxy(port, appPort) {
  const server = createHttpServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://local');
    if (url.pathname.startsWith('/api/')) {
      const up = httpRequest({ host: '127.0.0.1', port: appPort, method: req.method, path: req.url, headers: { ...req.headers, host: `127.0.0.1:${appPort}` } }, (ures) => {
        res.writeHead(ures.statusCode ?? 502, ures.headers);
        ures.pipe(res);
      });
      up.on('error', () => { if (!res.headersSent) res.writeHead(502, { 'content-type': 'application/json' }); res.end('{"error":{"code":"proxy_unavailable"}}'); });
      req.pipe(up);
      return;
    }
    (async () => {
      const decoded = decodeURIComponent(url.pathname);
      let file = path.join(DIST, decoded);
      if (!file.startsWith(DIST) || decoded === '/' || !(await stat(file).then((s) => s.isFile(), () => false))) file = path.join(DIST, 'index.html');
      const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png' }[path.extname(file)] ?? 'application/octet-stream';
      res.writeHead(200, { 'content-type': mime });
      res.end(await readFile(file));
    })().catch(() => { res.writeHead(404).end(); });
  });
  return new Promise((resolve) => server.listen(port, '127.0.0.1', () => resolve(server)));
}

function appEnv(extra) {
  return {
    PATH: process.env.PATH,
    HOME: process.env.HOME,
    NODE_ENV: 'development',
    ...extra,
  };
}

async function writeTmpFiles() {
  const secrets = path.join(state.tmp, 'secrets');
  await mkdir(secrets, { recursive: true, mode: 0o700 });
  const gen = () => randomBytes(24).toString('base64url');
  const files = {
    postgres_password: gen(), db_migrator_password: gen(), db_app_password: gen(), seed_password: gen(),
    login_throttle_key: randomBytes(32).toString('hex'),
  };
  for (const [name, value] of Object.entries(files)) await writeFile(path.join(secrets, name), value + '\n', { mode: 0o600 });
  // Preload de teste: força o app a escutar só em loopback (o código de produção usa 0.0.0.0).
  await writeFile(path.join(state.tmp, 'loopback-only.mjs'), `import net from 'node:net';
const original = net.Server.prototype.listen;
net.Server.prototype.listen = function (...args) {
  if (args[0] && typeof args[0] === 'object' && args[0].host === '0.0.0.0') args[0] = { ...args[0], host: '127.0.0.1' };
  else if (args[1] === '0.0.0.0') args[1] = '127.0.0.1';
  return original.apply(this, args);
};
`);
  return { secrets, files };
}

function dbEnv() {
  return {
    DB_HOST: '127.0.0.1',
    DB_PORT: String(state.pgHostPort),
    DB_NAME: 'doctorsale',
    DB_APP_USER: 'doctorsale_app',
    POSTGRES_PASSWORD_FILE: path.join(state.tmp, 'secrets/postgres_password'),
    DB_MIGRATOR_PASSWORD_FILE: path.join(state.tmp, 'secrets/db_migrator_password'),
    DB_APP_PASSWORD_FILE: path.join(state.tmp, 'secrets/db_app_password'),
  };
}

async function psql(sql) {
  const r = await run('docker', ['exec', PG_CONTAINER, 'psql', '-U', 'postgres', '-d', 'doctorsale', '-At', '-v', 'ON_ERROR_STOP=1', '-c', sql]);
  if (r.code !== 0) throw new Error(`psql falhou (exit ${r.code})`);
  return r.stdout.trim();
}

before(async () => {
  assertDistBuilt();
  await mkdir(OUT, { recursive: true });
  await mkdir(path.join(OUT, 'screenshots'), { recursive: true });
  state.tmp = await mkdtemp(path.join(tmpdir(), 'ds-prd03-followup-'));
  step('tmp-created', { dirName: path.basename(state.tmp) });
  await mkdir(path.join(state.tmp, 'product-files'), { recursive: true, mode: 0o700 });
  const { files } = await writeTmpFiles();

  // 1) PostgreSQL descartável: container próprio, dados em tmpfs (sem volume), porta de host aleatória em loopback.
  const started = await run('docker', ['run', '-d', '--rm', '--name', PG_CONTAINER, '--label', 'ds-task=prd03-followup-20261210',
    '--tmpfs', '/var/lib/postgresql/data', '-e', 'POSTGRES_DB=doctorsale', '-e', 'POSTGRES_USER=postgres', '-e', `POSTGRES_PASSWORD=${files.postgres_password}`,
    '-p', '127.0.0.1::5432', PG_IMAGE]);
  step('docker-run-postgres', { exit: started.code, container: PG_CONTAINER, image: PG_IMAGE });
  assert.equal(started.code, 0, 'container PostgreSQL descartável deve subir');
  state.pg = true;
  await waitUntil(async () => (await run('docker', ['exec', PG_CONTAINER, 'pg_isready', '-U', 'postgres', '-d', 'doctorsale'])).code === 0, 'pg_isready no container');
  const port = await run('docker', ['port', PG_CONTAINER, '5432/tcp']);
  state.pgHostPort = Number(port.stdout.trim().split('\n')[0].split(':').pop());
  step('postgres-port', { exit: port.code, hostPortAssigned: Number.isInteger(state.pgHostPort) });
  await waitUntil(async () => {
    const r = await run('docker', ['exec', PG_CONTAINER, 'psql', '-h', '127.0.0.1', '-U', 'postgres', '-d', 'doctorsale', '-At', '-c', 'select 1']);
    return r.code === 0;
  }, 'PostgreSQL aceitando conexão TCP interna');

  // 2) Migrações e seed sintético com o código do backend (tsx local, sem dependências novas).
  const env = { ...appEnv(dbEnv()), DOCTORSALE_SEED: '1', SEED_PASSWORD_FILE: path.join(state.tmp, 'secrets/seed_password') };
  const mig = await run(process.execPath, ['--import', 'tsx', 'src/migrate.ts'], { cwd: BACKEND, env });
  step('migrate', { exit: mig.code, stdoutTail: mig.stdout.trim().split('\n').slice(-1)[0] ?? '' });
  assert.equal(mig.code, 0, `migrações devem aplicar: ${mig.stderr.slice(-300)}`);
  const seed = await run(process.execPath, ['--import', 'tsx', 'src/seed.ts'], { cwd: BACKEND, env });
  step('seed', { exit: seed.code, stdoutTail: seed.stdout.trim().split('\n').slice(-1)[0] ?? '' });
  assert.equal(seed.code, 0, `seed sintético deve aplicar: ${seed.stderr.slice(-300)}`);

  // 3) App real (backend/src) em porta livre, armazenamento em diretório temporário, origem pública = proxy.
  state.appPort = await freePort();
  state.proxyPort = await freePort();
  const appLog = [];
  state.app = spawn(process.execPath, ['--import', 'tsx', '--import', path.join(state.tmp, 'loopback-only.mjs'), 'src/server.ts'], {
    cwd: BACKEND,
    env: appEnv({
      ...dbEnv(),
      PORT: String(state.appPort),
      PUBLIC_ORIGIN: `http://127.0.0.1:${state.proxyPort}`,
      SIMULATED_CHANNEL: '1',
      DB_APP_PASSWORD_FILE: path.join(state.tmp, 'secrets/db_app_password'),
      LOGIN_THROTTLE_KEY_FILE: path.join(state.tmp, 'secrets/login_throttle_key'),
      PRODUCT_FILES_DIR: path.join(state.tmp, 'product-files'),
    }),
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  state.app.stdout.on('data', (d) => appLog.push(String(d)));
  state.app.stderr.on('data', (d) => appLog.push(String(d)));
  state.appExit = new Promise((r) => state.app.once('exit', (code, signal) => r({ code, signal })));
  state.proxy = await startProxy(state.proxyPort, state.appPort);
  await waitUntil(async () => (await api('GET', '/api/health/live')).status === 200, 'health do app', 120000);
  step('app-up', { appPort: state.appPort, proxyPort: state.proxyPort, listenHost: '127.0.0.1 (preload de teste)' });
  evidence.appLogTail = appLog.join('').split('\n').filter(Boolean).slice(-3).map((l) => l.slice(0, 200));
  state.appLog = appLog;

  // 4) Navegador real (sem interceptação) e dados de referência criados pela API (categoria e família sintéticas).
  const login = await api('POST', '/api/auth/login', { body: { orgSlug: ORG_SLUG, email: MASTER_EMAIL, password: await readFile(path.join(state.tmp, 'secrets/seed_password'), 'utf8').then((s) => s.trim()) } });
  assert.equal(login.status, 200, 'login do master sintético deve funcionar');
  state.cookie = login.cookie;
  const cat = await api('POST', '/api/products/categories', { cookie: state.cookie, body: { name: `Categoria Foto ${SUFFIX}` } });
  assert.equal(cat.status, 201, 'categoria sintética');
  const fam = await api('POST', '/api/products/families', { cookie: state.cookie, body: { categoryId: cat.data.id, name: `Família Foto ${SUFFIX}` } });
  assert.equal(fam.status, 201, 'família sintética');
  state.category = cat.data;
  state.family = fam.data;
  step('reference-data', { categoryCreated: true, familyCreated: true });
  state.chrome = await launchChrome();
});

after(async () => {
  const cleanup = { steps: [] };
  const mark = (name, ok, detail = {}) => cleanup.steps.push({ name, ok, ...detail });
  try { await state.chrome?.close(); mark('chrome-closed', true); } catch (err) { mark('chrome-closed', false, { error: String(err.message) }); }
  try { await new Promise((r) => state.proxy?.close(r)); mark('proxy-closed', true); } catch (err) { mark('proxy-closed', false, { error: String(err.message) }); }
  if (state.app) {
    state.app.kill('SIGTERM');
    const timer = setTimeout(() => state.app.kill('SIGKILL'), 5000);
    const exit = await state.appExit;
    clearTimeout(timer);
    mark('app-stopped', exit.code !== undefined || exit.signal !== null, { exitCode: exit.code, signal: exit.signal });
  }
  if (state.pg) {
    const rm1 = await run('docker', ['rm', '-f', PG_CONTAINER]);
    mark('docker-rm-postgres', rm1.code === 0 || /No such container/.test(rm1.stderr), { exit: rm1.code });
  }
  const ps = await run('docker', ['ps', '-a', '--filter', `name=${PG_CONTAINER}`, '--format', '{{.Names}}']);
  mark('container-absent', ps.code === 0 && ps.stdout.trim() === '', { remaining: ps.stdout.trim() });
  const ports = {};
  for (const [label, p] of [['appPort', state.appPort], ['proxyPort', state.proxyPort], ['postgresHostPort', state.pgHostPort]]) {
    if (p) ports[label] = { port: p, listening: await listening(p) };
  }
  mark('listeners-absent', Object.values(ports).every((x) => x.listening === false), { ports });
  if (state.tmp) {
    await rm(state.tmp, { recursive: true, force: true });
    const exists = await stat(state.tmp).then(() => true, () => false);
    mark('tmp-dir-absent', !exists, { dirName: path.basename(state.tmp) });
  }
  cleanup.allOk = cleanup.steps.every((s) => s.ok);
  evidence.cleanup = cleanup;
  evidence.finished = new Date().toISOString();
  await writeFile(path.join(OUT, 'integration-results.json'), JSON.stringify(evidence, null, 2) + '\n');
  assert.equal(cleanup.allOk, true, 'cleanup deve remover container, listeners e diretório temporário');
});

async function openProductsAsMaster() {
  const page = await openDirectPage(state.chrome);
  state.page = page;
  page.cdp.on('Runtime.consoleAPICalled', (p) => {
    if (p.type === 'error') page.consoleErrors = [...(page.consoleErrors ?? []), String((p.args || []).map((a) => a.value ?? a.description ?? '').join(' ')).slice(0, 200)];
  });
  page.netLog = [];
  page.cdp.on('Network.requestWillBeSent', (p) => {
    const u = new URL(p.request.url);
    if (u.pathname.startsWith('/api/products') && u.pathname !== '/api/products/stock-settings') {
      page.netLog.push({ t: p.timestamp, requestId: p.requestId, method: p.request.method, path: u.pathname });
    }
  });
  page.cdp.on('Network.responseReceived', (p) => {
    const entry = page.netLog.find((e) => e.requestId === p.requestId);
    if (entry) entry.status = p.response.status;
  });
  await page.cdp.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await page.goto(`http://127.0.0.1:${state.proxyPort}/`);
  await page.waitFor('!!document.querySelector(".login")', { label: 'formulário de login' });
  await page.setFieldByLabel('Código da organização', ORG_SLUG);
  await page.setFieldByLabel('E-mail', MASTER_EMAIL);
  await page.setFieldByLabel('Senha', await readFile(path.join(state.tmp, 'secrets/seed_password'), 'utf8').then((s) => s.trim()));
  await page.click('button.primary', 'Entrar');
  await page.waitFor('[...document.querySelectorAll(".nav")].some((b) => b.textContent.includes("Produtos e Serviços"))', { label: 'navegação autenticada' });
  await page.click('.nav', 'Produtos e Serviços', { exact: false });
  await page.waitFor('[...document.querySelectorAll("button")].some((b) => b.textContent.trim() === "+ Novo Produto")', { label: 'botão Novo Produto' });
  return page;
}

async function fillAndSave(page, { sku, name, filePath }) {
  await page.click('button', '+ Novo Produto');
  await page.waitFor(`!!document.querySelector("${DRAWER}")`, { label: 'cadastro lateral aberto' });
  await page.setFieldByLabel('Categoria *', state.category.id, { within: DRAWER });
  await page.setFieldByLabel('Família *', state.family.id, { within: DRAWER });
  await page.setFieldByLabel('SKU *', sku, { within: DRAWER });
  await page.setFieldByLabel('Nome *', name, { within: DRAWER });
  await page.setFiles(`${DRAWER} input[type="file"]`, [filePath]);
  await page.waitFor(`!!document.querySelector("${DRAWER} .prd-file-preview img")`, { label: 'prévia da foto antes de salvar' });
  await page.click('button', 'Criar', { within: DRAWER });
}

async function shot(page, name) {
  const { data } = await page.cdp.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  await writeFile(path.join(OUT, 'screenshots', name), Buffer.from(data, 'base64'));
}

test('jornada real: produto criado pela UI com foto; POST do produto antes do upload; um vínculo de arquivo; conteúdo recuperável pela API', { timeout: 240000 }, async () => {
  const photoPath = path.join(state.tmp, 'synthetic-photo.png');
  await writeFile(photoPath, PHOTO);
  const page = await openProductsAsMaster();
  await fillAndSave(page, { sku: SKU_OK, name: NAME_OK, filePath: photoPath });
  await page.waitFor(`!document.querySelector("${DRAWER}") && document.querySelector(".prd-banner-success span")?.textContent.trim() === "Produto criado"`, { timeout: 15000, label: 'sucesso "Produto criado" sem aviso de foto' });
  await shot(page, 'journey-ok-after-save.png');

  const posts = page.netLog.filter((e) => e.method === 'POST');
  const productPost = posts.find((e) => e.path === '/api/products');
  const filePosts = posts.filter((e) => /^\/api\/products\/[^/]+\/files$/.test(e.path));
  assert.equal(productPost?.status, 201, 'POST do produto deve responder 201');
  assert.equal(filePosts.length, 1, 'exatamente um POST de arquivo');
  assert.ok(productPost.t < filePosts[0].t, 'POST do produto antes do upload da foto');
  assert.equal(filePosts[0].status, 201, 'upload deve responder 201');

  // Leitura pela API (sessão independente da UI): item persistido, um vínculo, conteúdo idêntico.
  const list = await api('GET', '/api/products', { cookie: state.cookie });
  const item = list.data.items.filter((i) => i.sku === SKU_OK);
  assert.equal(item.length, 1, 'exatamente um produto com o SKU criado');
  const productId = item[0].id;
  assert.equal(filePosts[0].path, `/api/products/${productId}/files`, 'upload foi para o ID retornado pelo POST do produto');
  const files = await api('GET', `/api/products/${productId}/files`, { cookie: state.cookie });
  assert.equal(files.status, 200);
  assert.equal(files.data.items.length, 1, 'exatamente um vínculo de arquivo');
  const meta = files.data.items[0];
  assert.equal(meta.mimeType, 'image/png');
  assert.equal(meta.sizeBytes, PHOTO.length);
  const content = await api('GET', `/api/products/files/${meta.id}/content`, { cookie: state.cookie });
  assert.equal(content.status, 200, 'conteúdo recuperável pela API');
  assert.equal(content.contentType, 'image/png');
  assert.equal(sha(content.buf), sha(PHOTO), 'bytes devolvidos iguais aos enviados');

  // Persistência no PostgreSQL (consulta de verificação; não altera dados).
  const dbProducts = await psql(`select count(*) from public.products where sku='${SKU_OK}'`);
  const dbFiles = await psql(`select count(*) from public.product_files where product_id='${productId}'`);
  assert.equal(dbProducts, '1');
  assert.equal(dbFiles, '1', 'exatamente um vínculo de arquivo no banco');
  const storedDir = await readdir(path.join(state.tmp, 'product-files'));
  assert.equal(storedDir.length, 1, 'exatamente um arquivo no armazenamento temporário');
  evidence.storage.afterOk = { storedFiles: storedDir.length };

  evidence.journeyOk = {
    productPostStatus: productPost.status, uploadStatus: filePosts[0].status, uploadsAttempted: filePosts.length,
    productsWithSku: item.length, filesLinked: files.data.items.length, fileMime: meta.mimeType, fileSizeBytes: meta.sizeBytes,
    contentSha256Matches: true, dbProductRows: Number(dbProducts), dbFileRows: Number(dbFiles),
    requestOrder: page.netLog.map((e) => ({ t: e.t, method: e.method, path: e.path.replace(productId, ':id'), status: e.status })),
    pageErrors: page.pageErrors, consoleErrors: page.consoleErrors ?? [],
  };
  assert.deepEqual(page.pageErrors, [], 'sem erros JS na jornada');
});

test('falha real de upload (conteúdo recusado pelo servidor): produto preservado, retry sem novo produto, "Continuar sem foto" sem duplicar', { timeout: 240000 }, async () => {
  // Arquivo com extensão .png e conteúdo que não é PNG: a UI aceita pelo nome; o servidor recusa (415 file_content_mismatch).
  const badPath = path.join(state.tmp, 'synthetic-fake.png');
  await writeFile(badPath, 'conteúdo sintético que não é PNG');
  const page = state.page;
  const startIdx = page.netLog.length;
  await fillAndSave(page, { sku: SKU_FAIL, name: NAME_FAIL, filePath: badPath });
  await page.waitFor('!!document.querySelector(".prd-photo-alert[role=alert]")', { timeout: 15000, label: 'aviso de foto não enviada' });
  await shot(page, 'journey-fail-retry-available.png');
  const alertText = await page.evaluate('document.querySelector(".prd-photo-alert[role=alert]").textContent');
  assert.match(alertText, /não foi enviada/);

  await page.click('button', 'Tentar enviar a foto novamente', { within: DRAWER });
  // Espera a resposta do retry (segunda tentativa de arquivo com status) e os botões voltarem a ficar habilitados.
  await waitUntil(async () => {
    const attempts = page.netLog.slice(startIdx).filter((e) => /^\/api\/products\/[^/]+\/files$/.test(e.path) && e.method === 'POST' && e.status !== undefined);
    const enabled = await page.evaluate('!!document.querySelector(".prd-photo-alert") && ![...document.querySelectorAll(".prd-photo-alert button")].some((b) => b.disabled)');
    return attempts.length === 2 && enabled;
  }, 'retry respondeu e botões liberados', 15000);
  await shot(page, 'journey-fail-retry-failed.png');

  const dbAfterRetry = await psql(`select count(*) from public.products where sku='${SKU_FAIL}'`);
  assert.equal(dbAfterRetry, '1', 'falha de upload não cria novo produto (retry)');

  await page.click('button', 'Continuar sem foto', { within: DRAWER });
  await page.waitFor('document.querySelector(".prd-banner-success span")?.textContent.trim() === "Produto criado sem foto. Anexe a foto pela edição do item."', { timeout: 15000, label: 'aviso de produto sem foto' });
  await page.click('button', 'Cancelar', { within: DRAWER }).catch(() => undefined);
  await page.waitFor('!document.querySelector(".prd-drawer")', { timeout: 15000, label: 'cadastro fechado' });
  await shot(page, 'journey-fail-continue-without-photo.png');

  const posts = page.netLog.slice(startIdx).filter((e) => e.method === 'POST');
  const productPosts = posts.filter((e) => e.path === '/api/products');
  const filePosts = posts.filter((e) => /^\/api\/products\/[^/]+\/files$/.test(e.path));
  assert.equal(productPosts.length, 1, 'um único POST de produto em todo o cenário');
  assert.equal(filePosts.length, 2, 'uma tentativa inicial e um retry, ambos recusados');
  assert.ok(filePosts.every((e) => e.status === 415), 'servidor recusou o conteúdo nas duas tentativas');

  const list = await api('GET', '/api/products', { cookie: state.cookie });
  const item = list.data.items.filter((i) => i.sku === SKU_FAIL);
  assert.equal(item.length, 1, 'produto preservado sem duplicata');
  const files = await api('GET', `/api/products/${item[0].id}/files`, { cookie: state.cookie });
  assert.equal(files.data.items.length, 0, 'nenhum vínculo de arquivo após falha');
  assert.equal(await psql(`select count(*) from public.product_files where product_id='${item[0].id}'`), '0');
  const storedDir = await readdir(path.join(state.tmp, 'product-files'));
  assert.equal(storedDir.length, 1, 'falha não deixa bytes órfãos: só o arquivo da jornada OK');
  evidence.storage.afterFail = { storedFiles: storedDir.length };

  await page.cdp.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  evidence.journeyFail = {
    productPosts: productPosts.length, uploadAttempts: filePosts.length, uploadStatuses: filePosts.map((e) => e.status),
    productRowsWithSku: item.length, filesLinked: files.data.items.length, storedFilesAfter: storedDir.length,
    finalNotice: 'Produto criado sem foto. Anexe a foto pela edição do item.', pageErrors: page.pageErrors, consoleErrors: page.consoleErrors ?? [],
  };
  assert.deepEqual(page.pageErrors, [], 'sem erros JS na falha');
  page.cdp.close();
});
