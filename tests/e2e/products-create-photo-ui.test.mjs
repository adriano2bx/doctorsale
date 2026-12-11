// PRD-03 (foto no cadastro novo de produto): seleção e prévia antes de salvar, envio após o POST com o ID criado,
// falha e retry do upload sem duplicar o produto, cadastro sem foto, teclado e viewport 390×844.
// Todas as respostas de API são MOCKADAS (fixtures sintéticas) pelo harness CDP; sem backend, banco ou rede externa.
// Requer frontend/dist construído ("npm run build" em frontend/). Capturas e medições em
// artifacts/qa/products-prd03-create-photo-20261210/.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { crc32, deflateSync } from 'node:zlib';
import path from 'node:path';
import { assertDistBuilt, launchChrome, openPage, serveDist } from './ui-harness.mjs';

// PRD_UI_EVIDENCE_DIR permite reexecutar a suíte em outro pacote de evidências sem sobrescrever o original.
const OUT = process.env.PRD_UI_EVIDENCE_DIR ?? fileURLToPath(new URL('../../artifacts/qa/products-prd03-create-photo-20261210/', import.meta.url));
// PNG sintético 64×64 gerado em memória (gradiente sem dados reais), para prévia e capturas legíveis.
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
const PNG = syntheticPng(64);
const DESKTOP = { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false };
const MOBILE = { width: 390, height: 844, deviceScaleFactor: 1, mobile: true };
const TS = '2026-12-10T12:00:00Z';
const PHOTO_PATH = path.join(OUT, 'synthetic-photo.png');
const UNSUPPORTED_PATH = path.join(OUT, 'synthetic-unsupported.gif');

const ME = {
  user: { id: 'u-photo-ui', name: 'QA Sintético', profile: { id: 'p-photo-ui', name: 'Coordenação', isMaster: true } },
  conversationView: 'none',
  org: { id: 'org-photo-ui', name: 'Organização Sintética', slug: 'org-photo-ui', orgType: 'saude' },
  permissions: ['products.view', 'products.create', 'products.edit', 'products.files.manage'],
  features: { simulatedChannel: false },
  scope: { channels: [], queues: [] },
};
const CATEGORY = { id: 'cat-photo-a', name: 'Categoria Sintética Foto', description: '', active: true, createdAt: TS };
const FAMILY = { id: 'fam-photo-a', categoryId: CATEGORY.id, name: 'Família Sintética Foto', description: '', active: true, createdAt: TS };
const ok = (json) => ({ status: 200, json });
const created = (json) => ({ status: 201, json });
const results = {};
let chrome;
let dist;

before(async () => {
  assertDistBuilt();
  await mkdir(path.join(OUT, 'screenshots'), { recursive: true });
  await writeFile(PHOTO_PATH, PNG);
  await writeFile(UNSUPPORTED_PATH, Buffer.from('GIF89a synthetic'));
  dist = await serveDist();
  chrome = await launchChrome();
});

after(async () => {
  await chrome?.close();
  await dist?.close();
  await writeFile(path.join(OUT, 'browser-results.json'), JSON.stringify(results, null, 2) + '\n');
});

async function shot(page, name) {
  const { data } = await page.cdp.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  await writeFile(path.join(OUT, 'screenshots', name), Buffer.from(data, 'base64'));
}

function settle(ms = 300) {
  return new Promise((r) => setTimeout(r, ms));
}

async function until(fn, label, timeout = 8000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try { if (await fn()) return; } catch { /* ainda atualizando */ }
    await settle(60);
  }
  throw new Error(`Tempo esgotado aguardando: ${label}`);
}

/** Abre Produtos com API mockada. `uploadFailures` força falhas sintéticas nos próximos envios de foto. */
async function openProductsPage(viewport, { uploadFailures = 0 } = {}) {
  const state = { items: [], nextId: 1, uploadFailures, uploadAttempts: 0, attached: [] };
  const unmatched = [];
  const page = await openPage(chrome, async (req) => {
    const { method, path: p } = req;
    if (method === 'GET' && p === '/api/me') return ok(ME);
    if (method === 'GET' && p === '/api/products') return ok({ items: state.items });
    if (method === 'GET' && p === '/api/products/categories') return ok({ items: [CATEGORY] });
    if (method === 'GET' && p === '/api/products/families') return ok({ items: [FAMILY] });
    if (method === 'GET' && p === '/api/products/payment-rules') return ok({ items: [] });
    if (method === 'GET' && p === '/api/products/discount-policies') return ok({ items: [] });
    if (method === 'GET' && /^\/api\/products\/[^/]+\/cross-selling$/.test(p)) return ok({ items: [] });
    if (method === 'GET' && /^\/api\/products\/[^/]+\/files$/.test(p)) {
      const productId = p.split('/')[3];
      return ok({ items: state.attached.filter((a) => a.productId === productId).map((a) => a.file) });
    }
    if (method === 'POST' && p === '/api/products') {
      // Fixture sintética: cria o item em memória e devolve o ID, como a API real faria.
      const item = { id: `prod-photo-${state.nextId++}`, ...req.body, active: true, createdAt: TS };
      state.items.push(item);
      return created(item);
    }
    const upload = p.match(/^\/api\/products\/([^/]+)\/files$/);
    if (method === 'POST' && upload) {
      state.uploadAttempts += 1;
      if (state.uploadFailures > 0) {
        state.uploadFailures -= 1;
        return { status: 500, json: { error: { code: 'fixture_storage_failure', message: 'Falha sintética no armazenamento' } } };
      }
      const file = { id: `file-photo-${state.nextId++}`, name: 'synthetic-photo.png', mimeType: 'image/png', sizeBytes: PNG.length, fileType: 'photo', createdAt: TS };
      state.attached.push({ productId: upload[1], file });
      return created(file);
    }
    if (method === 'GET' && p === '/api/conversations') return ok({ items: [], total: 0 });
    // Sem permissão de estoque nesta fixture: a configuração de estoque não é carregada (resposta sintética de ausência).
    if (method === 'GET' && p === '/api/products/stock-settings') return { status: 404, json: { error: { code: 'fixture_no_stock_settings', message: 'Configuração sintética ausente' } } };
    unmatched.push(`${method} ${p}`);
    return { status: 404, json: { error: { code: 'fixture_not_found', message: 'Fixture sintética ausente' } } };
  });
  await page.cdp.send('Emulation.setDeviceMetricsOverride', viewport);
  await settle(250);
  await page.goto(`${dist.url}/`);
  await page.waitFor('[...document.querySelectorAll(".nav")].some((b) => b.textContent.includes("Produtos e Serviços"))', { label: 'menu Produtos e Serviços' });
  await page.click('.nav', 'Produtos e Serviços', { exact: false });
  await page.waitFor('[...document.querySelectorAll("button")].some((b) => b.textContent.trim() === "+ Novo Produto")', { label: 'botão Novo Produto' });
  return { page, state, unmatched };
}

const DRAWER = '.prd-drawer';
const productPosts = (page) => page.requests.filter((r) => r.method === 'POST' && r.path === '/api/products');
const filePosts = (page) => page.requests.filter((r) => r.method === 'POST' && /^\/api\/products\/[^/]+\/files$/.test(r.path));

async function openNewProduct(page) {
  await page.click('button', '+ Novo Produto');
  await page.waitFor(`!!document.querySelector("${DRAWER}")`, { label: 'cadastro lateral aberto' });
}

async function fillRequiredFields(page, { sku, name }) {
  await page.setFieldByLabel('Categoria *', CATEGORY.id, { within: DRAWER });
  await page.setFieldByLabel('Família *', FAMILY.id, { within: DRAWER });
  await page.setFieldByLabel('SKU *', sku, { within: DRAWER });
  await page.setFieldByLabel('Nome *', name, { within: DRAWER });
}

async function attachPhoto(page, file = PHOTO_PATH) {
  await page.setFiles(`${DRAWER} input[type="file"]`, [file]);
}

async function drawerTitle(page) {
  return page.evaluate('document.getElementById("prd-drawer-title") && document.getElementById("prd-drawer-title").textContent.trim()');
}

test('seleção e prévia antes do salvamento: nenhum envio de foto antes de haver ID', async () => {
  const { page, state } = await openProductsPage(DESKTOP);
  try {
    await openNewProduct(page);
    assert.equal(await page.text('#prd-files-title'), 'Foto do item (opcional)', 'seção de foto no cadastro novo');
    assert.equal(await page.evaluate(`document.querySelector("${DRAWER} input[type=file]").accept.includes("image/webp")`), true, 'aceita somente imagens no cadastro novo');
    assert.equal(await page.evaluate(`document.querySelector("${DRAWER} input[type=file]").accept.includes("pdf")`), false, 'PDF fica para a edição (tipos atuais preservados)');

    await attachPhoto(page);
    await page.waitFor(`!!document.querySelector("${DRAWER} .prd-file-preview img")`, { label: 'prévia da foto' });
    const src = await page.evaluate(`document.querySelector("${DRAWER} .prd-file-preview img").src`);
    assert.ok(src.startsWith('blob:'), 'prévia local via blob, sem envio');
    assert.equal(await page.evaluate(`document.querySelector("${DRAWER} .prd-file-preview img").alt`), 'Pré-visualização da foto synthetic-photo.png');
    assert.equal(filePosts(page).length, 0, 'nenhum POST de arquivo ao escolher a foto');
    assert.equal(state.uploadAttempts, 0);
    await settle(300);
    await shot(page, 'desktop-photo-preview-before-save.png');

    // Tipo não suportado: rejeitado no navegador, sem prévia e sem envio
    await setPhotoAndCheckError(page);
    results['seleção-prévia'] = { previewSrcScheme: 'blob', uploadsBeforeSave: 0, unsupportedRejected: true, pageErrors: page.pageErrors, unmatchedApi: [] };
    assert.deepEqual(page.pageErrors, [], 'sem erros JS');
  } finally {
    await page.close();
  }
});

async function setPhotoAndCheckError(page) {
  await page.setFiles(`${DRAWER} input[type="file"]`, [UNSUPPORTED_PATH]);
  await page.waitFor(`document.querySelector("${DRAWER} [role=alert]") && document.querySelector("${DRAWER} [role=alert]").textContent.includes("PNG, JPEG ou WebP")`, { label: 'erro de tipo não suportado' });
  assert.equal(await page.evaluate(`!!document.querySelector("${DRAWER} .prd-file-preview img")`), false, 'arquivo rejeitado não gera prévia');
}

test('criação com foto: o POST cria o produto e a foto segue para o ID devolvido', async () => {
  const { page, state, unmatched } = await openProductsPage(DESKTOP);
  try {
    await openNewProduct(page);
    await fillRequiredFields(page, { sku: 'SKU-PHOTO-001', name: 'Produto Sintético com Foto' });
    await attachPhoto(page);
    await page.waitFor(`!!document.querySelector("${DRAWER} .prd-file-preview img")`, { label: 'prévia antes de salvar' });
    await page.click('button', 'Criar', { within: DRAWER });
    await until(() => filePosts(page).length === 1, 'envio da foto após criação');
    await until(async () => !(await page.evaluate(`!!document.querySelector("${DRAWER}")`)), 'fechamento do cadastro');
    await settle(200);

    assert.equal(productPosts(page).length, 1, 'um único POST de produto');
    const postIdx = page.requests.indexOf(productPosts(page)[0]);
    const fileIdx = page.requests.indexOf(filePosts(page)[0]);
    assert.ok(fileIdx > postIdx, 'envio da foto só depois do POST do produto');
    assert.equal(filePosts(page)[0].path, `/api/products/${state.items[0].id}/files`, 'foto associada ao ID criado');
    assert.equal(productPosts(page)[0].body.sku, 'SKU-PHOTO-001');
    assert.equal(state.uploadAttempts, 1);
    assert.equal(state.items.length, 1);
    assert.equal(await page.evaluate('document.querySelector(".prd-banner-success span") && document.querySelector(".prd-banner-success span").textContent.trim()'), 'Produto criado');
    assert.deepEqual(unmatched, [], 'sem chamadas sem fixture');
    assert.deepEqual(page.pageErrors, [], 'sem erros JS');
    results['criação-com-foto'] = { productPosts: 1, filePosts: 1, fileAfterPost: fileIdx > postIdx, fileTargetIsCreatedId: true, unmatchedApi: unmatched, pageErrors: page.pageErrors };
  } finally {
    await page.close();
  }
});

test('falha no upload: produto preservado, retry só reenvia a foto e não cria outro produto', async () => {
  const { page, state, unmatched } = await openProductsPage(DESKTOP, { uploadFailures: 2 });
  try {
    await openNewProduct(page);
    await fillRequiredFields(page, { sku: 'SKU-PHOTO-002', name: 'Produto Sintético Retry' });
    await attachPhoto(page);
    await page.waitFor(`!!document.querySelector("${DRAWER} .prd-file-preview img")`, { label: 'prévia antes de salvar' });
    await page.click('button', 'Criar', { within: DRAWER });

    await until(async () => (await page.evaluate(`!!document.querySelector("${DRAWER} .prd-photo-alert[role=alert]")`)), 'aviso de foto não enviada');
    assert.equal(await drawerTitle(page), 'Editar produto', 'cadastro permanece aberto em modo edição do produto criado');
    const alert = await page.text(`${DRAWER} .prd-photo-alert[role=alert]`);
    assert.match(alert, /Produto criado, mas a foto não foi enviada: Falha sintética no armazenamento/);
    assert.match(alert, /não cria outro produto/);
    assert.equal(productPosts(page).length, 1, 'produto criado uma única vez');
    const createdId = state.items[0].id;
    assert.equal(filePosts(page)[0].path, `/api/products/${createdId}/files`);

    // Retry 1: falha de novo; continua sem duplicar o produto
    await page.click('button', 'Tentar enviar a foto novamente', { within: DRAWER });
    await until(() => filePosts(page).length === 2, 'segunda tentativa de foto');
    await until(async () => (await page.text(`${DRAWER} .prd-photo-alert[role=alert] button`)) === 'Tentar enviar a foto novamente', 'botão de retry liberado após nova falha');
    assert.match(await page.text(`${DRAWER} .prd-photo-alert[role=alert]`), /Falha sintética no armazenamento/);
    assert.equal(productPosts(page).length, 1, 'retry não faz POST de produto');
    assert.equal(filePosts(page)[1].path, `/api/products/${createdId}/files`, 'retry aponta ao mesmo ID');
    await shot(page, 'desktop-upload-failed-retry-available.png');

    // Retry 2: sucesso; aviso some e a lista de arquivos do item passa a mostrar a foto
    await page.click('button', 'Tentar enviar a foto novamente', { within: DRAWER });
    await until(() => filePosts(page).length === 3, 'terceira tentativa de foto');
    await until(async () => (await page.evaluate(`!document.querySelector("${DRAWER} .prd-photo-alert[role=alert]")`)), 'aviso removido após sucesso');
    await until(async () => (await page.bodyText()).includes('Foto enviada ao produto'), 'confirmação do envio');
    assert.equal(productPosts(page).length, 1, 'continua um único produto após sucesso');
    assert.equal(state.items.length, 1);
    assert.equal(state.uploadAttempts, 3);
    await settle(200);
    await shot(page, 'desktop-upload-retry-success.png');
    assert.deepEqual(unmatched, [], 'sem chamadas sem fixture');
    assert.deepEqual(page.pageErrors, [], 'sem erros JS');
    results['falha-e-retry'] = { productPosts: 1, filePosts: 3, sameIdOnRetry: true, uploadAttemptsSynthetic: 3, unmatchedApi: unmatched, pageErrors: page.pageErrors };
  } finally {
    await page.close();
  }
});

test('falha no upload com "Continuar sem foto": fechar mostra que o produto ficou sem foto', async () => {
  const { page, state } = await openProductsPage(DESKTOP, { uploadFailures: 1 });
  try {
    await openNewProduct(page);
    await fillRequiredFields(page, { sku: 'SKU-PHOTO-003', name: 'Produto Sintético Sem Foto Final' });
    await attachPhoto(page);
    await page.waitFor(`!!document.querySelector("${DRAWER} .prd-file-preview img")`, { label: 'prévia antes de salvar' });
    await page.click('button', 'Criar', { within: DRAWER });
    await until(async () => (await page.evaluate(`!!document.querySelector("${DRAWER} .prd-photo-alert[role=alert]")`)), 'aviso de foto não enviada');
    await page.click('button', 'Continuar sem foto', { within: DRAWER });
    await settle(300);
    assert.equal(await page.evaluate(`!!document.querySelector("${DRAWER} .prd-photo-alert[role=alert]")`), false, 'aviso de retry some ao continuar sem foto');
    assert.equal(await drawerTitle(page), 'Editar produto');
    await page.click('button', 'Cancelar', { within: DRAWER });
    await until(async () => !(await page.evaluate(`!!document.querySelector("${DRAWER}")`)), 'fechamento do cadastro');
    await until(async () => (await page.bodyText()).includes('Produto criado sem foto'), 'aviso de produto sem foto');
    assert.equal(state.items.length, 1, 'produto existe, sem duplicata');
    assert.equal(productPosts(page).length, 1);
    assert.equal(filePosts(page).length, 1, 'nenhum envio extra após desistir da foto');
    assert.deepEqual(page.pageErrors, [], 'sem erros JS');
    results['continuar-sem-foto'] = { productPosts: 1, filePosts: 1, closeNotice: 'Produto criado sem foto. Anexe a foto pela edição do item.' };
  } finally {
    await page.close();
  }
});

test('sem foto: o cadastro continua funcional e não envia arquivo', async () => {
  const { page, state, unmatched } = await openProductsPage(DESKTOP);
  try {
    await openNewProduct(page);
    assert.equal(await page.evaluate(`!!document.querySelector("${DRAWER} .prd-file-preview img")`), false, 'sem prévia ao abrir');
    await fillRequiredFields(page, { sku: 'SKU-PHOTO-004', name: 'Produto Sintético Sem Foto' });
    await page.click('button', 'Criar', { within: DRAWER });
    await until(async () => !(await page.evaluate(`!!document.querySelector("${DRAWER}")`)), 'fechamento após criar sem foto');
    assert.equal(productPosts(page).length, 1);
    assert.equal(filePosts(page).length, 0, 'nenhum POST de arquivo sem foto');
    assert.equal(state.items.length, 1);
    assert.deepEqual(unmatched, [], 'sem chamadas sem fixture');
    assert.deepEqual(page.pageErrors, [], 'sem erros JS');
    results['sem-foto'] = { productPosts: 1, filePosts: 0, unmatchedApi: unmatched, pageErrors: page.pageErrors };
  } finally {
    await page.close();
  }
});

test('teclado: botão de foto alcançável e acionável por Enter; Escape fecha sem gravar', async () => {
  const { page, state } = await openProductsPage(DESKTOP);
  try {
    await openNewProduct(page);
    await page.evaluate(`(() => { window.__photoPickerClicks = 0; const i = document.querySelector("${DRAWER} input[type=file]"); i.addEventListener('click', (e) => { window.__photoPickerClicks++; e.preventDefault(); }); })()`);
    const btn = 'Escolher foto';
    await page.evaluate(`[...document.querySelectorAll("${DRAWER} button")].find((b) => b.textContent.trim() === "${btn}").focus()`);
    assert.equal(await page.evaluate(`document.activeElement.textContent.trim()`), btn, 'botão recebe foco pelo teclado');
    assert.equal(await page.evaluate(`document.activeElement.tagName`), 'BUTTON', 'controle nativo');
    await page.cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' });
    await page.cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
    await until(async () => (await page.evaluate('window.__photoPickerClicks')) >= 1, 'Enter aciona o seletor de arquivo');
    await page.cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await page.cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await until(async () => !(await page.evaluate(`!!document.querySelector("${DRAWER}")`)), 'Escape fecha o cadastro');
    assert.equal(productPosts(page).length, 0, 'Escape não grava produto');
    assert.equal(state.items.length, 0);
    results['teclado'] = { enterOpensPicker: true, escapeClosesWithoutWrite: true, pageErrors: page.pageErrors };
    assert.deepEqual(page.pageErrors, [], 'sem erros JS');
  } finally {
    await page.close();
  }
});

test('mobile 390×844: prévia e ações da foto cabem na largura, sem overflow horizontal', async () => {
  const { page, state } = await openProductsPage(MOBILE, { uploadFailures: 1 });
  try {
    await openNewProduct(page);
    await settle(300);
    const docOverflow = await page.evaluate('document.documentElement.scrollWidth - window.innerWidth');
    assert.ok(docOverflow <= 0, `sem overflow horizontal da página (${docOverflow}px)`);
    const drawerFits = await page.evaluate(`(() => { const d = document.querySelector("${DRAWER}"); return d.scrollWidth <= d.clientWidth + 1; })()`);
    assert.equal(drawerFits, true, 'cadastro sem overflow interno');
    const pickerBox = await page.evaluate(`(() => { const b = [...document.querySelectorAll("${DRAWER} button")].find((x) => x.textContent.trim() === "Escolher foto"); const r = b.getBoundingClientRect(); return { left: r.left, right: r.right, width: r.width, height: r.height }; })()`);
    assert.ok(pickerBox.left >= 0 && pickerBox.right <= 390, `botão Escolher foto dentro da viewport (${JSON.stringify(pickerBox)})`);
    assert.ok(pickerBox.height >= 28, 'alvo de toque com altura legível');

    await fillRequiredFields(page, { sku: 'SKU-PHOTO-005', name: 'Produto Sintético Mobile' });
    await attachPhoto(page);
    await page.waitFor(`!!document.querySelector("${DRAWER} .prd-file-preview img")`, { label: 'prévia no celular' });
    const imgBox = await page.evaluate(`(() => { const r = document.querySelector("${DRAWER} .prd-file-preview img").getBoundingClientRect(); return { right: r.right, width: r.width }; })()`);
    assert.ok(imgBox.right <= 391, `prévia dentro da largura (${JSON.stringify(imgBox)})`);
    await settle(200);
    await shot(page, 'mobile-photo-preview-before-save.png');

    await page.click('button', 'Criar', { within: DRAWER });
    await until(async () => (await page.evaluate(`!!document.querySelector("${DRAWER} .prd-photo-alert[role=alert]")`)), 'aviso de foto não enviada no celular');
    await settle(250);
    const alertBox = await page.evaluate(`(() => { const r = document.querySelector("${DRAWER} .prd-photo-alert[role=alert]").getBoundingClientRect(); return { left: r.left, right: r.right }; })()`);
    assert.ok(alertBox.left >= 0 && alertBox.right <= 391, `aviso de retry dentro da viewport (${JSON.stringify(alertBox)})`);
    assert.equal(await page.evaluate(`(() => { const r = document.querySelector("${DRAWER} .prd-photo-alert[role=alert] button").getBoundingClientRect(); return r.right <= 391; })()`), true, 'botão de retry visível no celular');
    assert.equal(state.items.length, 1, 'produto criado uma vez no celular');
    await shot(page, 'mobile-upload-failed-retry.png');
    results['mobile-390'] = { docOverflowPx: docOverflow, drawerFits, pickerBox, previewRight: imgBox.right, retryAlertBox: alertBox, pageErrors: page.pageErrors };
    assert.deepEqual(page.pageErrors, [], 'sem erros JS');
  } finally {
    await page.close();
  }
});
