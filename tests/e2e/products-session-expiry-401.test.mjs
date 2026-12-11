// Produtos · 401 global nas chamadas diretas (fetch via authFetch) · fixtures sintéticos, sem backend, banco ou dados reais.
// /api/* é interceptado no Chrome pelo ui-harness. Cenários:
//  - JSON (lista de arquivos do produto) com 401: volta ao login e descarta o shell.
//  - Binário com 401: download (GET /content) e upload (POST octet-stream) voltam ao login.
//  - JSON de mutação (PUT de categoria) com 401: volta ao login e envia application/json com o corpo esperado.
//  - Binário com sucesso: download 200 devolve bytes e Content-Type reais; upload envia bytes, X-File-Name e Content-Type.
//  - 403 na lista de arquivos e 403 em download, e erro de rede em download: a sessão permanece e a mensagem aparece na tela de Produtos.
// Pré-requisitos: frontend/dist construído ("npm run build" em frontend/) e Chrome instalado (CHROME_BIN ou /usr/bin/google-chrome).
// Evidência: artifacts/qa/products-401-session-signal-20261211/ (resultados em JSON e uma captura sem dados reais).
// PRODUCTS_401_OUT (opcional) redireciona as saídas, usado nas reexecuções de follow-up sem sobrescrever a evidência anterior.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertDistBuilt, launchChrome, openPage, serveDist } from './ui-harness.mjs';

const OUT = process.env.PRODUCTS_401_OUT
  ? path.resolve(process.env.PRODUCTS_401_OUT)
  : fileURLToPath(new URL('../../artifacts/qa/products-401-session-signal-20261211/', import.meta.url));
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l3sAAAAASUVORK5CYII=', 'base64');
const UPLOAD_NAME = 'synthetic-upload.png';
const UPLOAD_PATH = path.join(OUT, UPLOAD_NAME);
const TS = '2026-12-11T12:00:00Z';
const ALL = ['products.view', 'products.create', 'products.edit', 'products.inactivate', 'products.files.manage', 'products.stock.view', 'products.categories.manage'];

const ME = {
  user: { id: 'u-prod401', name: 'QA Sintetico', profile: { id: 'p-prod401', name: 'Coordenacao', isMaster: true } },
  conversationView: 'none',
  org: { id: 'org-prod401', name: 'Organizacao Sintetica', slug: 'org-prod401', orgType: 'saude' },
  permissions: ALL,
  features: { simulatedChannel: false },
  scope: { channels: [], queues: [] },
};
const CATEGORY = { id: 'cat-prod401', name: 'Categoria Sintetica', description: '', active: true, createdAt: TS };
const FAMILY = { id: 'fam-prod401', categoryId: CATEGORY.id, name: 'Familia Sintetica', description: '', active: true, createdAt: TS };
const PRODUCT = {
  id: 'prod-prod401', type: 'product', name: 'Item Sintetico 401', sku: 'SYN-401', description: '', categoryId: CATEGORY.id, familyId: FAMILY.id,
  defaultValueCents: 5000, active: true, everUsed: false, createdAt: TS, stockUnits: null, stockLowThreshold: null, stockInitialized: false, stockLow: false,
};
const FILE = { id: 'file-prod401', name: 'arquivo-sintetico.png', mimeType: 'image/png', sizeBytes: PNG.length, fileType: 'image', createdAt: TS };
const ok = (json) => ({ status: 200, json });
const fail = (status, message) => ({ status, json: { error: { code: 'fixture_error', message } } });

let chrome;
let dist;
const results = [];

before(async () => {
  assertDistBuilt();
  await mkdir(OUT, { recursive: true });
  await writeFile(UPLOAD_PATH, PNG);
  dist = await serveDist();
  chrome = await launchChrome();
});

after(async () => {
  await chrome?.close();
  await dist?.close();
  await writeFile(path.join(OUT, 'products-401-ui.results.json'), JSON.stringify({ suite: 'products-401-session-signal', cases: results }, null, 2) + '\n');
});

const settle = (ms = 300) => new Promise((r) => setTimeout(r, ms));
const loginVisible = (page) => page.evaluate('!!document.querySelector(".login-wrap")');
const shellVisible = (page) => page.evaluate('!!document.querySelector(".shell")');
/** Cabeçalho pelo nome, sem diferença de caixa. */
const header = (headers, name) => Object.entries(headers ?? {}).find(([k]) => k.toLowerCase() === name.toLowerCase())?.[1];

/** Estado do servidor simulado. Cada `*Status` define a resposta da rota (200 por padrão). */
function newState() {
  return {
    filesListStatus: 200, contentStatus: 200, uploadStatus: 200, categoryPutStatus: 200, lastCategoryPut: null,
    calls: { content: 0, upload: 0, filesList: 0, categoryPut: 0 },
  };
}

function makeMock(s) {
  return async ({ method, path: p, body }) => {
    if (method === 'GET' && p === '/api/me') return ok(ME);
    if (method === 'GET' && p === '/api/products') return ok({ items: [PRODUCT] });
    if (method === 'GET' && p === '/api/products/categories') return ok({ items: [CATEGORY] });
    if (method === 'GET' && p === '/api/products/families') return ok({ items: [FAMILY] });
    if (method === 'GET' && p === '/api/products/payment-rules') return ok({ items: [] });
    if (method === 'GET' && p === '/api/products/discount-policies') return ok({ items: [] });
    if (method === 'GET' && p === '/api/products/stock-settings') return ok({ useProductStock: true, useServiceCapacity: true, defaultLowThreshold: 10, updatedAt: TS });
    if (method === 'GET' && /\/cross-selling$/.test(p)) return ok({ items: [] });
    if (method === 'GET' && p === `/api/products/${PRODUCT.id}/files`) {
      s.calls.filesList += 1;
      return s.filesListStatus === 200 ? ok({ items: [FILE] }) : fail(s.filesListStatus, 'Falha simulada ao listar arquivos');
    }
    if (method === 'GET' && p === `/api/products/files/${FILE.id}/content`) {
      s.calls.content += 1;
      return s.contentStatus === 200
        ? { status: 200, body: PNG, headers: { 'content-type': 'image/png' } }
        : fail(s.contentStatus, 'Falha simulada ao baixar arquivo');
    }
    if (method === 'POST' && p === `/api/products/${PRODUCT.id}/files`) {
      s.calls.upload += 1;
      return s.uploadStatus === 201 || s.uploadStatus === 200 ? { status: 201, json: FILE } : fail(s.uploadStatus, 'Falha simulada ao anexar arquivo');
    }
    if (method === 'PUT' && p === `/api/products/categories/${CATEGORY.id}`) {
      s.calls.categoryPut += 1;
      s.lastCategoryPut = body ?? null;
      return s.categoryPutStatus === 200 ? ok({ ...CATEGORY, active: body?.active }) : fail(s.categoryPutStatus, 'Falha simulada ao alterar categoria');
    }
    return { status: 404, json: { error: { code: 'fixture_not_found', message: 'Fixture sintetica ausente' } } };
  };
}

/** Abre Produtos com sessão válida e o item sintético com um arquivo listado. */
async function openProductWithFile(s) {
  const page = await openPage(chrome, makeMock(s));
  await page.cdp.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await page.goto(`${dist.url}/`);
  await page.waitFor('[...document.querySelectorAll(".nav")].some((b) => b.textContent.includes("Produtos e Serviços"))', { label: 'menu Produtos' });
  await page.click('.nav', 'Produtos e Serviços', { exact: false });
  await page.waitFor(`document.body.textContent.includes(${JSON.stringify(PRODUCT.name)})`, { label: 'produto sintético visível' });
  return page;
}

async function openDrawer(page) {
  await page.click('.prd-table tbody tr', PRODUCT.name, { exact: false });
  await page.waitFor('!!document.querySelector(".prd-product-files") && document.body.textContent.includes(' + JSON.stringify(FILE.name) + ')', { label: 'arquivo sintético listado' });
}

/**
 * Registra, na página, as requisições de escrita à API (com cabeçalhos e bytes do corpo), os Blobs criados para download
 * e os cliques em links de download. O clique em link não é executado: nada é gravado em disco.
 */
async function installRecorder(page) {
  await page.evaluate(`(() => {
    window.__writes = [];
    window.__blobs = [];
    window.__anchorClicks = [];
    const toB64 = (buf) => btoa(Array.from(new Uint8Array(buf), (b) => String.fromCharCode(b)).join(''));
    const origFetch = window.fetch.bind(window);
    window.fetch = (input, init) => {
      const method = String(init?.method || 'GET').toUpperCase();
      if (String(input).includes('/api/products/') && method !== 'GET') {
        const blob = init?.body instanceof Blob ? init.body : null;
        const rec = { method, url: String(input), headers: { ...(init?.headers || {}) }, bodyType: blob ? blob.type : null, bodySize: blob ? blob.size : null, base64: null };
        if (blob) blob.arrayBuffer().then((buf) => { rec.base64 = toB64(buf); });
        window.__writes.push(rec);
      }
      return origFetch(input, init);
    };
    const origCreate = URL.createObjectURL.bind(URL);
    URL.createObjectURL = (obj) => {
      if (obj instanceof Blob) {
        const rec = { type: obj.type, size: obj.size, base64: null };
        window.__blobs.push(rec);
        obj.arrayBuffer().then((buf) => { rec.base64 = toB64(buf); });
      }
      return origCreate(obj);
    };
    HTMLAnchorElement.prototype.click = function () { window.__anchorClicks.push({ download: this.download, blobUrl: this.href.startsWith('blob:') }); };
  })()`);
}

/** Espera uma condição verificada no servidor simulado (Node), com o mesmo prazo do harness. */
async function until(fn, label, timeout = 8000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    if (fn()) return;
    await settle(60);
  }
  throw new Error(`Tempo esgotado aguardando: ${label}`);
}

/** Espera a tela de login após o 401 e confirma que o shell autenticado saiu. */
async function assertBackToLogin(page) {
  await page.waitFor('!!document.querySelector(".login-wrap")', { label: 'retorno ao login após 401' });
  assert.equal(await shellVisible(page), false, 'o shell autenticado não deveria permanecer');
}

/** Confirma que a sessão permanece: sem login, shell visível e a mensagem de erro da operação na tela. */
async function assertSessionKept(page, message) {
  await settle(500);
  assert.equal(await loginVisible(page), false, 'o erro não deveria encerrar a sessão');
  assert.equal(await shellVisible(page), true, 'o shell deveria permanecer');
  await page.waitFor(`document.body.textContent.includes(${JSON.stringify(message)})`, { label: 'mensagem de erro na tela de Produtos' });
}

async function record(name, fn) {
  try {
    await fn();
    results.push({ name, status: 'PASS' });
  } catch (err) {
    results.push({ name, status: 'FAIL', detail: String(err?.message ?? err) });
    throw err;
  }
}

test('JSON 401 (lista de arquivos do produto) volta ao login e descarta o shell', async () => {
  const s = newState();
  const page = await openProductWithFile(s);
  await record('JSON 401: lista de arquivos encerra a sessão', async () => {
    s.filesListStatus = 401;
    await page.click('.prd-table tbody tr', PRODUCT.name, { exact: false });
    await assertBackToLogin(page);
    assert.ok(s.calls.filesList >= 1, 'a lista de arquivos deveria ter sido consultada');
  });
  assert.deepEqual(page.pageErrors, [], `erros de página: ${page.pageErrors.join(' | ')}`);
  await page.close();
});

test('binário 401 no download volta ao login e descarta o shell', async () => {
  const s = newState();
  const page = await openProductWithFile(s);
  await record('download 401: retorno ao login', async () => {
    await openDrawer(page);
    s.contentStatus = 401;
    await page.click('button', 'Baixar', { within: '.prd-file-row' });
    await assertBackToLogin(page);
    assert.equal(s.calls.content, 1, 'o download deveria ter chegado ao servidor simulado uma vez');
    await page.cdp.send('Page.captureScreenshot', { format: 'png' }).then(({ data }) =>
      writeFile(path.join(OUT, 'products-401-download-login.png'), Buffer.from(data, 'base64')));
  });
  assert.deepEqual(page.pageErrors, [], `erros de página: ${page.pageErrors.join(' | ')}`);
  await page.close();
});

test('binário 401 no upload volta ao login e descarta o shell', async () => {
  const s = newState();
  const page = await openProductWithFile(s);
  await record('upload 401: retorno ao login', async () => {
    await openDrawer(page);
    s.uploadStatus = 401;
    await page.setFiles('input[type=file][aria-label="Selecionar PDF ou imagem"]', [UPLOAD_PATH]);
    await assertBackToLogin(page);
    assert.equal(s.calls.upload, 1, 'o upload deveria ter chegado ao servidor simulado uma vez');
  });
  assert.deepEqual(page.pageErrors, [], `erros de página: ${page.pageErrors.join(' | ')}`);
  await page.close();
});

test('403 no download mantém a sessão e mostra o erro na tela de Produtos', async () => {
  const s = newState();
  const page = await openProductWithFile(s);
  await record('download 403: sessão mantida', async () => {
    await openDrawer(page);
    s.contentStatus = 403;
    await page.click('button', 'Baixar', { within: '.prd-file-row' });
    await assertSessionKept(page, 'Falha simulada ao baixar arquivo');
  });
  assert.deepEqual(page.pageErrors, [], `erros de página: ${page.pageErrors.join(' | ')}`);
  await page.close();
});

test('erro de rede no download mantém a sessão', async () => {
  const s = newState();
  const page = await openProductWithFile(s);
  await record('download com erro de rede: sessão mantida', async () => {
    await openDrawer(page);
    // Falha de rede: a requisição de conteúdo rejeita antes de chegar ao servidor simulado.
    await page.evaluate(`(() => {
      window.__origFetch = window.fetch;
      window.__contentAttempts = 0;
      window.fetch = (input, init) => {
        if (!String(input).includes('/content')) return window.__origFetch(input, init);
        window.__contentAttempts += 1;
        return Promise.reject(new TypeError('Failed to fetch'));
      };
    })()`);
    await page.click('button', 'Baixar', { within: '.prd-file-row' });
    await page.waitFor('window.__contentAttempts >= 1', { label: 'download com falha de rede' });
    await settle(500);
    assert.equal(await loginVisible(page), false, 'erro de rede não deveria encerrar a sessão');
    assert.equal(await shellVisible(page), true, 'o shell deveria permanecer');
  });
  assert.deepEqual(page.pageErrors, [], `erros de página: ${page.pageErrors.join(' | ')}`);
  await page.close();
});

test('403 na lista de arquivos mantém a sessão e mostra o erro na tela de Produtos', async () => {
  const s = newState();
  const page = await openProductWithFile(s);
  await record('lista 403: sessão mantida', async () => {
    s.filesListStatus = 403;
    await page.click('.prd-table tbody tr', PRODUCT.name, { exact: false });
    await assertSessionKept(page, 'Falha simulada ao listar arquivos');
    assert.ok(s.calls.filesList >= 1, 'a lista de arquivos deveria ter sido consultada');
  });
  assert.deepEqual(page.pageErrors, [], `erros de página: ${page.pageErrors.join(' | ')}`);
  await page.close();
});

test('JSON 401 em mutação (PUT de categoria) volta ao login e descarta o shell', async () => {
  const s = newState();
  const page = await openProductWithFile(s);
  await record('mutação JSON 401: inativar categoria volta ao login', async () => {
    await page.click('.prd-tab', 'Categorias', { exact: false });
    await page.waitFor(`document.body.textContent.includes(${JSON.stringify(CATEGORY.name)})`, { label: 'categoria sintética visível' });
    s.categoryPutStatus = 401;
    await page.click('button', 'Inativar', { exact: true });
    await assertBackToLogin(page);
    assert.equal(s.calls.categoryPut, 1, 'a mutação deveria ter chegado ao servidor simulado uma vez');
    assert.equal(s.lastCategoryPut?.active, false, 'o corpo JSON deveria pedir active=false');
    const put = page.requests.find((r) => r.method === 'PUT' && r.path === `/api/products/categories/${CATEGORY.id}`);
    assert.ok(put, 'a requisição PUT deveria aparecer no harness');
    assert.equal(header(put.headers, 'Content-Type'), 'application/json', 'a mutação deveria enviar application/json');
  });
  assert.deepEqual(page.pageErrors, [], `erros de página: ${page.pageErrors.join(' | ')}`);
  await page.close();
});

test('download 200 binário devolve os bytes e o Content-Type do arquivo', async () => {
  const s = newState();
  const page = await openProductWithFile(s);
  await record('download 200 binário: bytes e Content-Type', async () => {
    await openDrawer(page);
    await installRecorder(page);
    await page.click('button', 'Baixar', { within: '.prd-file-row' });
    await page.waitFor('window.__blobs.length >= 1 && window.__blobs[0].base64 !== null && window.__anchorClicks.length >= 1', { label: 'download binário capturado' });
    const [blob] = await page.evaluate('window.__blobs');
    assert.equal(s.calls.content, 1, 'o download deveria ter chegado ao servidor simulado uma vez');
    assert.equal(blob.type, 'image/png', 'o Content-Type do Blob deveria vir da resposta');
    assert.equal(blob.size, PNG.length, 'o tamanho do Blob deveria ser o do fixture');
    assert.ok(Buffer.from(blob.base64, 'base64').equals(PNG), 'os bytes baixados diferem do fixture');
    assert.deepEqual(await page.evaluate('window.__anchorClicks'), [{ download: FILE.name, blobUrl: true }], 'o download deveria ser disparado com o nome do arquivo');
    assert.equal(await loginVisible(page), false, 'sucesso não deveria encerrar a sessão');
    assert.equal(await shellVisible(page), true, 'o shell deveria permanecer');
  });
  assert.deepEqual(page.pageErrors, [], `erros de página: ${page.pageErrors.join(' | ')}`);
  await page.close();
});

test('upload envia os bytes, X-File-Name e Content-Type do arquivo', async () => {
  const s = newState();
  const page = await openProductWithFile(s);
  await record('upload: bytes, X-File-Name e Content-Type', async () => {
    await openDrawer(page);
    await installRecorder(page);
    await page.setFiles('input[type=file][aria-label="Selecionar PDF ou imagem"]', [UPLOAD_PATH]);
    await until(() => s.calls.upload === 1, 'upload chegar ao servidor simulado');
    await page.waitFor('window.__writes.some((w) => w.method === "POST" && w.base64 !== null)', { label: 'bytes do upload capturados' });
    const writes = await page.evaluate('window.__writes');
    const write = writes.find((w) => w.method === 'POST');
    // A URL chega como a página a montou (relativa à origem); o base evita que new URL rejeite o caminho.
    assert.equal(new URL(write.url, 'http://local').pathname, `/api/products/${PRODUCT.id}/files`);
    assert.equal(header(write.headers, 'Content-Type'), 'application/octet-stream', 'o upload deveria enviar application/octet-stream');
    assert.equal(header(write.headers, 'X-File-Name'), UPLOAD_NAME, 'X-File-Name deveria trazer o nome codificado do arquivo');
    assert.equal(write.bodyType, 'image/png', 'o corpo deveria ser o arquivo selecionado');
    assert.equal(write.bodySize, PNG.length, 'o tamanho do corpo deveria ser o do fixture');
    assert.ok(Buffer.from(write.base64, 'base64').equals(PNG), 'os bytes enviados diferem do fixture');
    // Confere também os cabeçalhos como o Chrome os emitiu, pelo harness (Fetch.requestPaused).
    const harnessReq = page.requests.find((r) => r.method === 'POST' && r.path === `/api/products/${PRODUCT.id}/files`);
    assert.ok(harnessReq, 'a requisição de upload deveria aparecer no harness');
    assert.equal(header(harnessReq.headers, 'X-File-Name'), UPLOAD_NAME, 'harness: X-File-Name');
    assert.equal(header(harnessReq.headers, 'Content-Type'), 'application/octet-stream', 'harness: Content-Type');
    assert.equal(await shellVisible(page), true, 'o shell deveria permanecer após o upload');
  });
  assert.deepEqual(page.pageErrors, [], `erros de página: ${page.pageErrors.join(' | ')}`);
  await page.close();
});
