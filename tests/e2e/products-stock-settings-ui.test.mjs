// PRD-07 · Estoque e vagas configuráveis: lista, cadastro e Configurações › Produtos e Serviços › Estoque.
// Fixture de navegador: a API é mockada pelo harness CDP (ui-harness.mjs). Não é prova de regra de negócio:
// a regra real está em backend/test/products-stock-settings.test.ts (app.inject + PostgreSQL descartável).
// Dados sintéticos. Requer frontend/dist construído. Capturas e resultados em
// artifacts/qa/products-stock-settings-prd07-20261210/.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { assertDistBuilt, launchChrome, openPage, serveDist } from './ui-harness.mjs';

const RUN = process.env.PRD07_RUN ?? 'round2';

const OUT = fileURLToPath(new URL('../../artifacts/qa/products-stock-settings-prd07-20261210/', import.meta.url));
const SHOTS = path.join(OUT, 'screenshots');
const DESKTOP = { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false };
const MOBILE = { width: 390, height: 844, deviceScaleFactor: 1, mobile: true };
const TS = '2026-12-10T12:00:00Z';
const ALL = ['products.view', 'products.create', 'products.edit', 'products.inactivate', 'products.stock.view', 'products.stock.adjust'];
const READ_ONLY = ['products.view', 'products.edit', 'products.stock.view'];
const NO_STOCK_VIEW = ['products.view', 'products.edit'];
const ADJUST_WITHOUT_VIEW = [...NO_STOCK_VIEW, 'products.stock.adjust'];
const DEFAULT_SETTINGS = { useProductStock: true, useServiceCapacity: true, defaultLowThreshold: 10 };

const meWith = (permissions) => ({
  user: { id: 'u-prd07-ui', name: 'QA Sintetico', profile: { id: 'p-prd07-ui', name: 'Coordenacao', isMaster: true } },
  conversationView: 'none',
  org: { id: 'org-prd07-ui', name: 'Organizacao Sintetica', slug: 'org-prd07-ui', orgType: 'saude' },
  permissions,
  features: { simulatedChannel: false },
  scope: { channels: [], queues: [] },
});
const CATEGORY = { id: 'cat-prd07', name: 'Categoria Sintetica', description: '', active: true, createdAt: TS };
const FAMILY = { id: 'fam-prd07', categoryId: CATEGORY.id, name: 'Familia Sintetica', description: '', active: true, createdAt: TS };

// Itens sintéticos. A forma serializada segue o contrato: campos ocultos não são enviados (ver shapeItem).
const RAW = [
  { id: 'prd07-com-saldo', type: 'product', name: 'Item Sintetico Com Saldo', sku: 'SYN-001', stockUnits: 4, stockLowThreshold: null, stockLowThresholdEffective: 10, stockInitialized: true, stockLow: true, active: true },
  { id: 'prd07-sem-saldo', type: 'product', name: 'Item Sintetico Sem Saldo', sku: 'SYN-002', stockUnits: null, stockLowThreshold: null, stockLowThresholdEffective: 10, stockInitialized: false, stockLow: false, active: true },
  { id: 'prd07-servico-vagas', type: 'service', name: 'Servico Sintetico Vagas', sku: 'SYN-S01', capacityUnits: 5, stockLowThreshold: 8, stockLowThresholdEffective: 8, stockInitialized: true, stockLow: true, active: true },
];
const STOCK_KEYS = ['stockUnits', 'capacityUnits', 'stockLowThreshold', 'stockLowThresholdEffective', 'stockLow', 'stockInitialized'];

/** Serializa como a API: sem permissão de leitura ou com posição desligada, nenhum campo de estoque sai. */
function shapeItem(raw, { canView, settings }) {
  const on = raw.type === 'product' ? settings.useProductStock : settings.useServiceCapacity;
  const base = { id: raw.id, type: raw.type, name: raw.name, sku: raw.sku, description: '', categoryId: CATEGORY.id, familyId: FAMILY.id, defaultValueCents: 5000, active: raw.active, everUsed: false, createdAt: TS };
  if (!canView || !on) return base;
  const out = { ...base };
  for (const k of STOCK_KEYS) if (k in raw) out[k] = raw[k];
  return out;
}

const ok = (json) => ({ status: 200, json });
const results = {};
let chrome;
let dist;

before(async () => {
  assertDistBuilt();
  await mkdir(SHOTS, { recursive: true });
  dist = await serveDist();
  chrome = await launchChrome();
});

after(async () => {
  await chrome?.close();
  await dist?.close();
  // Rodada 2: nomes com sufixo para não sobrescrever evidência da rodada 1 (PRD07_RUN, padrão round2)
  await writeFile(path.join(OUT, `browser-results-${RUN}.json`), JSON.stringify(results, null, 2) + '\n');
});

const settle = (ms = 300) => new Promise((r) => setTimeout(r, ms));
async function until(fn, label, timeout = 8000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try { if (await fn()) return; } catch { /* atualizando */ }
    await settle(60);
  }
  throw new Error(`Tempo esgotado aguardando: ${label}`);
}
async function shot(page, name) {
  await page.evaluate(`Promise.all((document.querySelector(".prd-drawer")?.getAnimations() ?? [])
    .map((animation) => animation.finished.catch(() => {})))`);
  const { data } = await page.cdp.send('Page.captureScreenshot', { format: 'png' });
  const file = name.replace(/\.png$/, `-${RUN}.png`);
  await writeFile(path.join(SHOTS, file), Buffer.from(data, 'base64'));
}

/** Abre Produtos com API sintética; os status opcionais simulam falhas de gravação. */
async function openProducts(viewport, { permissions, settings, putStatus = 200, productPutStatus = 200 }) {
  const state = { settings: { ...settings }, items: RAW.map((item) => ({ ...item })), puts: [], posts: [], productPuts: [] };
  const serialize = (item) => shapeItem(item, { canView: permissions.includes('products.stock.view'), settings: state.settings });
  const page = await openPage(chrome, async (req) => {
    const { method, path: p } = req;
    if (method === 'GET' && p === '/api/me') return ok(meWith(permissions));
    if (method === 'GET' && p === '/api/products') {
      return ok({ items: state.items.map(serialize) });
    }
    if (method === 'GET' && p === '/api/products/stock-settings') return ok({ ...state.settings, updatedAt: TS });
    if (method === 'PUT' && p === '/api/products/stock-settings') {
      state.puts.push(req.body);
      if (putStatus !== 200) return { status: putStatus, json: { error: { code: 'fixture_error', message: 'Falha simulada ao salvar' } } };
      state.settings = { ...state.settings, ...req.body };
      return ok({ ...state.settings, updatedAt: TS });
    }
    if (method === 'GET' && p === '/api/products/categories') return ok({ items: [CATEGORY] });
    if (method === 'GET' && p === '/api/products/families') return ok({ items: [FAMILY] });
    if (method === 'GET' && p === '/api/products/payment-rules') return ok({ items: [] });
    if (method === 'GET' && p === '/api/products/discount-policies') return ok({ items: [] });
    if (method === 'GET' && /\/cross-selling$/.test(p)) return ok({ items: [] });
    if (method === 'POST' && p === '/api/products') {
      state.posts.push(req.body);
      const position = req.body.type === 'product' ? 'stockUnits' : 'capacityUnits';
      const created = {
        [position]: null, stockLowThreshold: null, stockInitialized: Object.hasOwn(req.body, position),
        stockLow: false, sku: null, ...req.body, id: `new-${state.posts.length}`, active: true,
      };
      state.items.push(created);
      return { status: 201, json: serialize(created) };
    }
    if (method === 'PUT' && /^\/api\/products\/[^/]+$/.test(p)) {
      state.productPuts.push(req.body);
      if (productPutStatus !== 200) return { status: productPutStatus, json: { error: { message: 'Falha simulada ao atualizar item' } } };
      const item = state.items.find(({ id }) => p.endsWith(`/${id}`));
      Object.assign(item, req.body);
      return ok(serialize(item));
    }
    if (method === 'GET' && p === '/api/conversations') return ok({ items: [], total: 0 });
    return { status: 404, json: { error: { code: 'fixture_not_found', message: 'Fixture sintetica ausente' } } };
  });
  await page.cdp.send('Emulation.setDeviceMetricsOverride', viewport);
  await settle(250);
  await page.goto(`${dist.url}/`);
  await page.waitFor('[...document.querySelectorAll(".nav")].some((b) => b.textContent.includes("Produtos e Serviços"))', { label: 'menu Produtos' });
  await page.click('.nav', 'Produtos e Serviços', { exact: false });
  await until(() => page.evaluate(`[...document.querySelectorAll("tr")].some((r) => r.textContent.includes("Item Sintetico"))`), 'linhas de produtos');
  return { page, state };
}

/** Abre Configurações › Produtos e Serviços (painel de estoque). */
async function openStockSettings(page) {
  await page.click('.nav', 'Configurações', { exact: false });
  await page.waitFor('!!document.querySelector(".cfg-nav")', { label: 'Configurações' });
  await page.evaluate(`[...document.querySelectorAll(".cfg-item")].find((b) => b.getAttribute("aria-label").startsWith("Produtos e Serviços")).click()`);
  // Espera a configuração carregada (o cabeçalho aparece antes dos controles)
  await page.waitFor('!!document.querySelector(".prd-settings-body")', { label: 'configuração de estoque carregada' });
}

const headers = (page) => page.evaluate(`[...document.querySelectorAll(".prd-table thead th")].map((th) => th.textContent.trim())`);
const kpis = (page) => page.evaluate(`[...document.querySelectorAll(".prd-kpi")].map((k) => k.textContent.trim())`);

async function pressKey(page, key, windowsVirtualKeyCode, text = key === 'Enter' ? '\r' : undefined) {
  const code = /^[0-9]$/.test(key) ? `Digit${key}` : key;
  const event = { key, code, windowsVirtualKeyCode };
  await page.cdp.send('Input.dispatchKeyEvent', { ...event, type: 'keyDown', text });
  await page.cdp.send('Input.dispatchKeyEvent', { ...event, type: 'keyUp' });
}

async function openItemDrawer(page, name) {
  await page.click('.prd-table tbody tr', name, { exact: false });
  await page.waitFor('!!document.querySelector(".prd-drawer")', { label: 'cadastro aberto' });
}

test('Desktop: com posição ligada, lista mostra coluna Estoque, KPI e selo Baixo', async () => {
  const { page } = await openProducts(DESKTOP, { permissions: ALL, settings: { useProductStock: true, useServiceCapacity: true, defaultLowThreshold: 10 } });
  try {
    const h = await headers(page);
    assert.ok(h.includes('Estoque'), `coluna Estoque: ${h}`);
    const k = await kpis(page);
    assert.ok(k.some((t) => t.includes('Estoque baixo')), `KPI Estoque baixo: ${k}`);
    const body = await page.bodyText();
    assert.ok(body.includes('Baixo'), 'selo Baixo presente');
    assert.ok(body.includes('Saldo não informado'), 'saldo não informado, não zero');
    results.desktopOn = { headers: h, kpis: k };
    await shot(page, 'desktop-1440x900-lista-ligada.png');
  } finally { await page.close(); }
});

test('Desktop: com produtos desligados, coluna, KPI e selos somem; serviços continuam com vagas', async () => {
  const { page } = await openProducts(DESKTOP, { permissions: ALL, settings: { useProductStock: false, useServiceCapacity: true, defaultLowThreshold: 10 } });
  try {
    const h = await headers(page);
    assert.ok(!h.includes('Estoque'), `sem coluna Estoque: ${h}`);
    const k = await kpis(page);
    assert.ok(!k.some((t) => t.includes('Estoque baixo')), `sem KPI de estoque: ${k}`);
    const body = await page.bodyText();
    assert.ok(!body.includes('Baixo'), 'sem selo Baixo de produto');
    await page.click('.prd-tab', 'Serviços', { exact: false });
    await until(() => page.evaluate(`[...document.querySelectorAll("tr")].some((r) => r.textContent.includes("Servico Sintetico"))`), 'serviço');
    const hs = await headers(page);
    assert.ok(hs.includes('Posição de estoque'), `serviços mantêm posição de estoque: ${hs}`);
    await shot(page, 'desktop-1440x900-produtos-desligados.png');
    results.desktopProductsOff = { headers: h, kpis: k, servicesHeaders: hs };
  } finally { await page.close(); }
});

test('Desktop: com capacidade de serviços desligada, coluna de vagas e KPI somem na aba Serviços', async () => {
  const { page } = await openProducts(DESKTOP, { permissions: ALL, settings: { useProductStock: true, useServiceCapacity: false, defaultLowThreshold: 10 } });
  try {
    await page.click('.prd-tab', 'Serviços', { exact: false });
    await until(() => page.evaluate(`[...document.querySelectorAll("tr")].some((r) => r.textContent.includes("Servico Sintetico"))`), 'serviço');
    const hs = await headers(page);
    assert.ok(!hs.includes('Posição de estoque'), `sem coluna de posição de estoque: ${hs}`);
    const k = await kpis(page);
    assert.ok(!k.some((t) => t.includes('Vagas baixas')), `sem KPI de vagas: ${k}`);
    assert.ok(!(await page.bodyText()).includes('vagas'), 'nenhum valor de vagas visível');
  } finally { await page.close(); }
});

test('Configurações: alternar com teclado (Espaço) envia PUT e confirma só após 200', async () => {
  const { page, state } = await openProducts(DESKTOP, { permissions: ALL, settings: { useProductStock: true, useServiceCapacity: true, defaultLowThreshold: 10 } });
  try {
    await openStockSettings(page);
    await page.evaluate(`document.querySelector('[role=switch][aria-labelledby="prd-use-product-label"]').focus()`);
    await page.cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: ' ', code: 'Space', windowsVirtualKeyCode: 32, text: ' ' });
    await page.cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: ' ', code: 'Space', windowsVirtualKeyCode: 32 });
    await until(() => page.evaluate(`!!document.querySelector('[role=status]') && document.querySelector('[role=status]').textContent.includes('desativada para produtos')`), 'confirmação');
    assert.deepEqual(state.puts, [{ useProductStock: false }]);
    const checked = await page.evaluate(`document.querySelector('[role=switch][aria-labelledby="prd-use-product-label"]').getAttribute('aria-checked')`);
    assert.equal(checked, 'false');
    await shot(page, 'desktop-1440x900-configuracoes-estoque.png');
    results.keyboardToggle = { puts: state.puts, ariaChecked: checked };
  } finally { await page.close(); }
});

test('Configurações: falha ao salvar mostra erro, não confirma e mantém o estado anterior', async () => {
  const { page } = await openProducts(DESKTOP, { permissions: ALL, settings: { useProductStock: true, useServiceCapacity: true, defaultLowThreshold: 10 }, putStatus: 500 });
  try {
    await openStockSettings(page);
    await page.evaluate(`document.querySelector('[role=switch][aria-labelledby="prd-use-service-label"]').click()`);
    await until(() => page.evaluate(`!!document.querySelector('[role=alert]') && document.querySelector('[role=alert]').textContent.includes('Falha simulada')`), 'erro visível');
    const status = await page.evaluate(`!!document.querySelector('[role=status]')`);
    assert.equal(status, false, 'nenhuma confirmação de sucesso');
    const checked = await page.evaluate(`document.querySelector('[role=switch][aria-labelledby="prd-use-service-label"]').getAttribute('aria-checked')`);
    assert.equal(checked, 'true', 'estado anterior mantido');
    results.saveError = { checked, successShown: status };
  } finally { await page.close(); }
});

test('Configurações: perfil sem products.stock.adjust não vê controles de alteração (omitidos, não desabilitados)', async () => {
  const { page, state } = await openProducts(DESKTOP, { permissions: READ_ONLY, settings: { useProductStock: true, useServiceCapacity: true, defaultLowThreshold: 10 } });
  try {
    await openStockSettings(page);
    const switches = await page.evaluate(`document.querySelectorAll('[role=switch]').length`);
    assert.equal(switches, 0, 'nenhum switch renderizado');
    const hasInput = await page.evaluate(`!!document.querySelector('.prd-settings-threshold input')`);
    assert.equal(hasInput, false, 'sem campo de alerta sem permissão de ajuste');
    const summary = await page.bodyText();
    assert.ok(summary.includes('Alerta padrão: 10 unidades'), 'valor padrão apenas como leitura');
    assert.deepEqual(state.puts, []);
    results.readOnlySettings = { switches, thresholdInput: hasInput };
  } finally { await page.close(); }
});

test('F-01 · Desktop: sem products.stock.view, com posição ligada, nenhum valor, KPI, coluna ou selo de estoque aparece', async () => {
  const { page } = await openProducts(DESKTOP, { permissions: NO_STOCK_VIEW, settings: { useProductStock: true, useServiceCapacity: true, defaultLowThreshold: 10 } });
  try {
    const h = await headers(page);
    assert.ok(!h.some((t) => /Estoque|Posição|Capacidade/.test(t)), `sem coluna de estoque: ${h}`);
    const k = await kpis(page);
    assert.ok(!k.some((t) => /baixo|Vagas/.test(t)), `sem KPI derivado: ${k}`);
    const body = await page.bodyText();
    assert.ok(!/\d+ un\b/.test(body), 'nenhuma quantidade em unidades');
    assert.ok(!body.includes('Baixo'), 'nenhum selo Baixo');
    await page.click('.prd-tab', 'Serviços', { exact: false });
    await until(() => page.evaluate(`[...document.querySelectorAll("tr")].some((r) => r.textContent.includes("Servico Sintetico"))`), 'serviço');
    const hs = await headers(page);
    assert.ok(!hs.some((t) => /Capacidade|Posição/.test(t)), `serviços sem coluna de vagas: ${hs}`);
    const bodyS = await page.bodyText();
    assert.ok(!bodyS.includes('Ilimitado'), 'sem "Ilimitado" falso');
    assert.ok(!/\d+ vagas/.test(bodyS), 'sem quantidade de vagas');
    await shot(page, 'desktop-1440x900-sem-permissao-estoque.png');
    results.noStockView = { headers: h, kpis: k, servicesHeaders: hs };
  } finally { await page.close(); }
});

test('F-02 · Cadastro de produto: saldo em branco não envia saldo; zero numérico explícito envia 0', async () => {
  const { page, state } = await openProducts(DESKTOP, { permissions: ALL, settings: { useProductStock: true, useServiceCapacity: true, defaultLowThreshold: 10 } });
  try {
    await until(() => page.evaluate(`[...document.querySelectorAll("button")].some((b) => b.textContent.includes("Novo Produto"))`), 'botão Novo Produto');
    await page.click('button', '+ Novo Produto', { exact: false });
    await page.waitFor('!!document.querySelector(".prd-drawer")', { label: 'cadastro' });
    await page.setFieldByLabel('Nome', 'Item Sintetico Novo');
    await page.setFieldByLabel('SKU', 'SYN-NEW-1');
    await page.setFieldByLabel('Categoria', CATEGORY.id);
    await settle(150);
    await page.setFieldByLabel('Família', FAMILY.id);
    await settle(150);
    await page.click('button', 'Criar', { exact: true });
    await until(() => state.posts.length === 1, 'POST sem saldo');
    assert.ok(!('stockUnits' in state.posts[0]), 'saldo em branco não é enviado');
    results.blankProductCreate = { keys: Object.keys(state.posts[0]) };

    // Após salvar, a lista recarrega (a barra fica oculta enquanto carrega): espera o cadastro fechar e o botão voltar.
    await until(() => page.evaluate(`!document.querySelector(".prd-drawer") && [...document.querySelectorAll("button")].some((b) => b.textContent.includes("Novo Produto") && !b.disabled)`), 'lista recarregada');
    await page.click('button', '+ Novo Produto', { exact: false });
    await page.waitFor('!!document.querySelector(".prd-drawer")', { label: 'cadastro 2' });
    await page.setFieldByLabel('Nome', 'Item Sintetico Zero');
    await page.setFieldByLabel('SKU', 'SYN-NEW-2');
    await page.setFieldByLabel('Categoria', CATEGORY.id);
    await settle(150);
    await page.setFieldByLabel('Família', FAMILY.id);
    await settle(150);
    await page.setFieldByLabel('Estoque (unidades)', '0');
    await page.click('button', 'Criar', { exact: true });
    await until(() => state.posts.length === 2, 'POST com zero');
    assert.equal(state.posts[1].stockUnits, 0, 'zero explícito é enviado como saldo conhecido');
    results.explicitZeroCreate = { stockUnits: state.posts[1].stockUnits };
  } finally { await page.close(); }
});

test('F-03 · Cadastro de serviço: "Não informada" não envia vagas; "Ilimitado" explícito envia null', async () => {
  const { page, state } = await openProducts(DESKTOP, { permissions: ALL, settings: { useProductStock: true, useServiceCapacity: true, defaultLowThreshold: 10 } });
  try {
    await page.click('.prd-tab', 'Serviços', { exact: false });
    await until(() => page.evaluate(`[...document.querySelectorAll("button")].some((b) => b.textContent.includes("Novo Serviço"))`), 'botão Novo Serviço');
    await until(() => page.evaluate(`[...document.querySelectorAll("button")].some((b) => b.textContent.includes("Novo Serviço"))`), 'botão Novo Serviço');
    await page.click('button', '+ Novo Serviço', { exact: false });
    await page.waitFor('!!document.querySelector(".prd-drawer")', { label: 'cadastro serviço' });
    await page.setFieldByLabel('Nome', 'Servico Sintetico Novo');
    await page.setFieldByLabel('Categoria', CATEGORY.id);
    await settle(150);
    await page.setFieldByLabel('Família', FAMILY.id);
    await settle(150);
    await page.click('button', 'Criar', { exact: true });
    await until(() => state.posts.length === 1, 'POST serviço sem vagas');
    assert.ok(!('capacityUnits' in state.posts[0]), 'vagas não informadas não são enviadas');

    // Após salvar, a lista recarrega (a barra fica oculta enquanto carrega): espera o cadastro fechar e o botão voltar.
    await until(() => page.evaluate(`!document.querySelector(".prd-drawer") && [...document.querySelectorAll("button")].some((b) => b.textContent.includes("Novo Serviço") && !b.disabled)`), 'lista recarregada');
    await page.click('button', '+ Novo Serviço', { exact: false });
    await page.waitFor('!!document.querySelector(".prd-drawer")', { label: 'cadastro serviço 2' });
    await page.setFieldByLabel('Nome', 'Servico Sintetico Ilimitado');
    await page.setFieldByLabel('Categoria', CATEGORY.id);
    await settle(150);
    await page.setFieldByLabel('Família', FAMILY.id);
    await settle(150);
    await page.setFieldByLabel('Posição de estoque (vagas)', 'unlimited');
    await page.click('button', 'Criar', { exact: true });
    await until(() => state.posts.length === 2, 'POST serviço ilimitado');
    assert.equal(state.posts[1].capacityUnits, null, 'ilimitado explícito é null');
    results.serviceCapacity = { blankKeys: Object.keys(state.posts[0]), unlimited: state.posts[1].capacityUnits };
  } finally { await page.close(); }
});

test('F-04 · Edição: apagar saldo já informado mostra erro, não envia alteração e não confirma sucesso', async () => {
  const { page, state } = await openProducts(DESKTOP, { permissions: ALL, settings: { useProductStock: true, useServiceCapacity: true, defaultLowThreshold: 10 } });
  try {
    await page.evaluate(`(() => { const r=[...document.querySelectorAll("tr")].find((t)=>t.textContent.includes("Item Sintetico Com Saldo")); r && r.click(); })()`);
    await page.waitFor('!!document.querySelector(".prd-drawer")', { label: 'edição' });
    await page.setFieldByLabel('Estoque (unidades)', '');
    await page.click('button', 'Atualizar', { exact: true });
    await until(() => page.evaluate(`document.body.textContent.includes("Informe o saldo")`), 'erro de saldo');
    assert.equal(state.productPuts.length, 0, 'nenhum PUT enviado');
    const success = await page.evaluate(`!!document.querySelector('.prd-banner-success')`);
    assert.equal(success, false, 'sem falso sucesso');
    results.clearedBalance = { putCount: state.productPuts.length, successShown: success };
  } finally { await page.close(); }
});

test('Mobile 390px · teclado: Espaço no switch envia PUT e confirma só após 200', async () => {
  const { page, state } = await openProducts(MOBILE, { permissions: ALL, settings: { useProductStock: true, useServiceCapacity: true, defaultLowThreshold: 10 } });
  try {
    await openStockSettings(page);
    await page.evaluate(`document.querySelector('[role=switch][aria-labelledby="prd-use-service-label"]').focus()`);
    await page.cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: ' ', code: 'Space', windowsVirtualKeyCode: 32, text: ' ' });
    await page.cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: ' ', code: 'Space', windowsVirtualKeyCode: 32 });
    await until(() => page.evaluate(`!!document.querySelector('[role=status]') && document.querySelector('[role=status]').textContent.includes('desativada para serviços')`), 'confirmação mobile');
    assert.deepEqual(state.puts, [{ useServiceCapacity: false }]);
    results.mobileKeyboard = { puts: state.puts };
  } finally { await page.close(); }
});

for (const { tab, button, name, field, key, label } of [
  { tab: 'Produtos', button: 'Produto', name: 'Item Sintetico Com Saldo', field: 'Estoque (unidades)', key: 'stockUnits', label: 'Saldo não informado' },
  { tab: 'Serviços', button: 'Serviço', name: 'Servico Sintetico Vagas', field: 'Posição de estoque (vagas)', key: 'capacityUnits', label: 'Vagas não informadas' },
]) {
  test(`Mobile 390px · ${tab}: criar com posição em branco mantém estado não informado`, async () => {
    const { page, state } = await openProducts(MOBILE, { permissions: ALL, settings: DEFAULT_SETTINGS });
    try {
      assert.equal(await page.evaluate('innerWidth'), 390);
      await page.click('.prd-tab', tab, { exact: false });
      await page.click('button', `+ Novo ${button}`, { exact: false });
      await page.waitFor('!!document.querySelector(".prd-drawer")');
      const value = await page.evaluate(`[...document.querySelectorAll(".prd-drawer label")]
        .find((label) => label.textContent.trim().startsWith(${JSON.stringify(field)})).control.value`);
      assert.equal(value, '');
      await page.setFieldByLabel('Nome', `${name} Novo Mobile`);
      if (key === 'stockUnits') await page.setFieldByLabel('SKU', 'SYN-MOBILE-BLANK');
      await page.setFieldByLabel('Categoria', CATEGORY.id);
      await page.waitFor(`!!document.querySelector('option[value="${FAMILY.id}"]')`);
      await page.setFieldByLabel('Família', FAMILY.id);
      await page.evaluate('document.querySelector(".prd-drawer-f .primary").focus()');
      await pressKey(page, 'Enter', 13);
      await page.waitFor(`!!document.querySelector(".prd-banner-success") && !document.querySelector(".prd-drawer")`);
      assert.equal(state.posts.length, 1);
      assert.ok(!Object.hasOwn(state.posts[0], key), 'posição em branco omitida do POST');
      const createdRow = `[...document.querySelectorAll(".prd-table tbody tr")]
        .find((row) => row.textContent.includes("Novo Mobile"))?.textContent`;
      await page.waitFor(createdRow, { label: 'item criado na lista recarregada' });
      const row = await page.evaluate(createdRow);
      assert.ok(row?.includes(label), `posição não informada na lista: ${row}`);
      assert.doesNotMatch(row, /Baixo|Ilimitado/);
      await shot(page, `mobile-390x844-criacao-em-branco-${key}.png`);
      results[`mobileBlank-${key}`] = { postKeys: Object.keys(state.posts[0]), row };
      if (key === 'capacityUnits') {
        await openItemDrawer(page, `${name} Novo Mobile`);
        await page.evaluate(`[...document.querySelectorAll(".prd-drawer label")]
          .find((label) => label.textContent.includes("Posição de estoque (vagas)")).control.focus()`);
        await pressKey(page, 'ArrowDown', 40);
        assert.equal(await page.evaluate('document.activeElement.value'), 'unlimited');
        await pressKey(page, 'Tab', 9);
        assert.match(await page.evaluate('document.activeElement.labels[0].textContent'), /Alerta de estoque baixo/);
        await page.evaluate('document.querySelector(".prd-drawer-f .primary").focus()');
        await pressKey(page, 'Enter', 13);
        await until(() => state.productPuts.length === 1, 'PUT da capacidade escolhida pelo teclado');
        assert.equal(state.productPuts[0].capacityUnits, null);
        results.mobileCapacityKeyboard = { explicitUnlimited: state.productPuts[0].capacityUnits };
      }
    } finally { await page.close(); }
  });

  test(`F-10 · Mobile 390px · ${tab}: ajustar sem visualizar permite editar sem enviar valores ocultos`, async () => {
    const { page, state } = await openProducts(MOBILE, { permissions: ADJUST_WITHOUT_VIEW, settings: DEFAULT_SETTINGS });
    try {
      assert.equal(await page.evaluate('innerWidth'), 390);
      await page.click('.prd-tab', tab, { exact: false });
      await openItemDrawer(page, name);
      const hiddenContent = await page.evaluate('document.querySelector(".prd-drawer").textContent');
      assert.ok(!hiddenContent.includes(field));
      assert.doesNotMatch(hiddenContent, /Alerta de estoque baixo|Ilimitado|\d+ vagas|\d+ unidades/);
      await page.setFieldByLabel('Nome', `${name} Editado Mobile`);
      await shot(page, `mobile-390x844-ajuste-sem-leitura-${key}.png`);
      await page.evaluate('document.querySelector(".prd-drawer-f .primary").focus()');
      await pressKey(page, 'Enter', 13);
      await until(() => state.productPuts.length === 1, 'PUT sem dados ocultos (sem erro invisível)');
      for (const stockKey of STOCK_KEYS) assert.ok(!Object.hasOwn(state.productPuts[0], stockKey), `PUT omite ${stockKey}`);
      assert.deepEqual(state.items.map(({ stockUnits, capacityUnits, stockLowThreshold }) =>
        [stockUnits, capacityUnits, stockLowThreshold]), RAW.map(({ stockUnits, capacityUnits, stockLowThreshold }) =>
        [stockUnits, capacityUnits, stockLowThreshold]));
      await page.waitFor('!!document.querySelector(".prd-banner-success") && !document.querySelector(".prd-drawer")');
      assert.equal(await page.evaluate('document.querySelector("[role=alert]")?.textContent ?? null'), null);
      results[`mobileAdjustWithoutView-${key}`] = { putKeys: Object.keys(state.productPuts[0]), saved: true };
    } finally { await page.close(); }
  });
}

test('Mobile 390px · teclado no saldo e no alerta por item, validação com foco e falha dentro do cadastro', async () => {
  const { page, state } = await openProducts(MOBILE, { permissions: ALL, settings: DEFAULT_SETTINGS, productPutStatus: 500 });
  try {
    assert.equal(await page.evaluate('innerWidth'), 390);
    await openItemDrawer(page, 'Item Sintetico Com Saldo');
    await page.evaluate(`[...document.querySelectorAll(".prd-drawer label")]
      .find((label) => label.textContent.includes("Estoque (unidades)")).control.focus()`);
    await pressKey(page, 'End', 35);
    await pressKey(page, 'Backspace', 8);
    assert.equal(await page.evaluate('document.activeElement.value'), '');
    await pressKey(page, 'Tab', 9);
    assert.match(await page.evaluate('document.activeElement.labels[0].textContent'), /Alerta de estoque baixo/);
    await pressKey(page, 'ArrowUp', 38);
    const threshold = await page.evaluate('Number(document.activeElement.value)');
    assert.ok(threshold > 0);
    await page.evaluate('document.querySelector(".prd-drawer-f .primary").focus()');
    await pressKey(page, 'Enter', 13);
    await page.waitFor('document.activeElement.getAttribute("aria-describedby") === "prd-err-stock"');
    assert.match(await page.evaluate('document.querySelector("#prd-err-stock[role=alert]").textContent'), /Informe o saldo/);
    assert.equal(state.productPuts.length, 0);
    assert.equal(await page.evaluate('!!document.querySelector(".prd-banner-success")'), false);
    await shot(page, 'mobile-390x844-validacao-saldo.png');
    await pressKey(page, '5', 53, '5');
    await page.evaluate('document.querySelector(".prd-drawer-f .primary").focus()');
    await pressKey(page, 'Enter', 13);
    await page.waitFor(`[...document.querySelectorAll(".prd-drawer [role=alert]")].some((el) =>
      el.textContent.includes("Falha simulada ao atualizar item") && !el.closest("[inert]") && el.checkVisibility())`,
    { label: 'erro de servidor visível no diálogo' });
    assert.equal(state.productPuts.length, 1);
    assert.equal(state.productPuts[0].stockUnits, 5);
    assert.equal(state.productPuts[0].stockLowThreshold, threshold);
    assert.equal(await page.evaluate('!!document.querySelector(".prd-banner-success")'), false);
    await shot(page, 'mobile-390x844-falha-cadastro.png');
    results.mobileDrawerValidation = { localErrorFocused: true, serverErrorInDialog: true, stockUnits: 5, threshold, successShown: false };
  } finally { await page.close(); }
});

test('Mobile 390px · alerta padrão editado por teclado, erro anunciado e sem falso sucesso', async () => {
  const { page, state } = await openProducts(MOBILE, { permissions: ADJUST_WITHOUT_VIEW, settings: DEFAULT_SETTINGS, putStatus: 500 });
  try {
    assert.equal(await page.evaluate('innerWidth'), 390);
    await openStockSettings(page);
    await page.evaluate('document.querySelectorAll(".prd-settings [role=switch]")[1].focus()');
    await pressKey(page, 'Tab', 9);
    assert.match(await page.evaluate('document.activeElement.labels[0].textContent'), /Alerta de estoque baixo \(padrão\)/);
    await page.setField('.prd-settings input[type=number]', '100000');
    await pressKey(page, 'ArrowUp', 38);
    await pressKey(page, 'End', 35);
    await pressKey(page, '1', 49, '1');
    await pressKey(page, 'Enter', 13);
    await page.waitFor('document.querySelector(".prd-settings [role=alert]")?.textContent.includes("entre 0 e 100000")');
    assert.equal(await page.evaluate('document.activeElement.getAttribute("aria-invalid")'), 'true');
    assert.equal(state.puts.length, 0);
    assert.equal(await page.evaluate('!!document.querySelector(".prd-settings [role=status]")'), false);
    await shot(page, 'mobile-390x844-validacao-alerta-padrao.png');
    await page.setField('.prd-settings input[type=number]', '10');
    await pressKey(page, 'ArrowUp', 38);
    await pressKey(page, 'Enter', 13);
    await page.waitFor('document.querySelector(".prd-settings [role=alert]")?.textContent.includes("Falha simulada ao salvar")');
    assert.deepEqual(state.puts, [{ defaultLowThreshold: 11 }]);
    assert.equal(state.settings.defaultLowThreshold, 10);
    assert.equal(await page.evaluate('!!document.querySelector(".prd-settings [role=status]")'), false);
    results.mobileSettingsValidation = { localErrorFocused: true, rejectedPatch: state.puts[0], persistedThreshold: 10, successShown: false };
  } finally { await page.close(); }
});

for (const [label, viewport] of [['Desktop', DESKTOP], ['Mobile 390px', MOBILE]]) {
  test(`${label} · alerta padrão vazio rejeitado por Enter, zero explícito aceito`, async () => {
    const { page, state } = await openProducts(viewport, { permissions: ADJUST_WITHOUT_VIEW, settings: DEFAULT_SETTINGS });
    try {
      assert.equal(await page.evaluate('innerWidth'), viewport.width);
      await openStockSettings(page);
      const input = '.prd-settings input[type=number]';
      await page.evaluate(`document.querySelector('${input}').focus()`);
      await pressKey(page, 'End', 35);
      await pressKey(page, 'Backspace', 8);
      await pressKey(page, 'Backspace', 8);
      assert.equal(await page.evaluate('document.activeElement.value'), '');
      await pressKey(page, 'Enter', 13);
      await page.waitFor('!!document.querySelector(".prd-settings [role=alert], .prd-settings [role=status]")');
      await shot(page, `alerta-padrao-vazio-${viewport.width}px.png`);
      assert.deepEqual(state.puts, [], 'campo vazio não envia PUT');
      assert.equal(state.settings.defaultLowThreshold, DEFAULT_SETTINGS.defaultLowThreshold);
      assert.equal(await page.evaluate('!!document.querySelector(".prd-settings [role=status]")'), false);
      const validation = await page.evaluate(`(() => {
        const field = document.activeElement;
        const alert = document.getElementById(field.getAttribute('aria-describedby'));
        return { focused: field.matches('${input}'), invalid: field.getAttribute('aria-invalid'),
          role: alert?.getAttribute('role'), message: alert?.textContent };
      })()`);
      assert.deepEqual(validation, { focused: true, invalid: 'true', role: 'alert', message: 'Informe um número inteiro entre 0 e 100000.' });

      await pressKey(page, '0', 48, '0');
      assert.equal(await page.evaluate('document.activeElement.value'), '0');
      await pressKey(page, 'Enter', 13);
      await page.waitFor('document.querySelector(".prd-settings [role=status]")?.textContent.includes("padrão atualizado")');
      assert.deepEqual(state.puts, [{ defaultLowThreshold: 0 }]);
      assert.equal(state.settings.defaultLowThreshold, 0);
      assert.equal(await page.evaluate('!!document.querySelector(".prd-settings [role=alert]")'), false);
      results[`blankDefaultThreshold-${viewport.width}`] = { blankPutCount: 0, validation, explicitPatch: state.puts[0] };
    } finally { await page.close(); }
  });
}

test('Mobile 390px · sem leitura nem ajuste: omite dados e controles de estoque', async () => {
  const { page, state } = await openProducts(MOBILE, { permissions: NO_STOCK_VIEW, settings: DEFAULT_SETTINGS });
  try {
    assert.equal(await page.evaluate('innerWidth'), 390);
    assert.ok(!(await headers(page)).includes('Estoque'));
    assert.ok(!(await kpis(page)).some((kpi) => /estoque|baixo/i.test(kpi)));
    await openItemDrawer(page, 'Item Sintetico Com Saldo');
    assert.doesNotMatch(await page.evaluate('document.querySelector(".prd-drawer").textContent'), /Estoque \(unidades\)|Alerta de estoque baixo/);
    await pressKey(page, 'Escape', 27);
    await page.waitFor('!document.querySelector(".prd-drawer")');
    await openStockSettings(page);
    assert.equal(await page.evaluate('document.querySelectorAll(".prd-settings [role=switch], .prd-settings input, .prd-settings button").length'), 0);
    assert.match(await page.evaluate('document.querySelector(".prd-settings-body").textContent'), /Alerta padrão: 10 unidades/);
    assert.equal(state.puts.length, 0);
    await shot(page, 'mobile-390x844-sem-permissao-ajuste.png');
    results.mobileNoStockPermissions = { settingsControls: 0, puts: 0 };
  } finally { await page.close(); }
});

test('Cadastro: com produtos desligados, o campo de estoque não aparece e a edição não envia saldo', async () => {
  const { page, state } = await openProducts(DESKTOP, { permissions: ALL, settings: { useProductStock: false, useServiceCapacity: true, defaultLowThreshold: 10 } });
  try {
    await page.evaluate(`(() => { const r=[...document.querySelectorAll("tr")].find((t)=>t.textContent.includes("Item Sintetico Com Saldo")); r && r.click(); })()`);
    await page.waitFor('!!document.querySelector(".prd-drawer")', { label: 'cadastro' });
    const labels = await page.evaluate(`[...document.querySelectorAll(".prd-drawer label")].map((l) => l.textContent.trim())`);
    assert.ok(!labels.some((t) => t.includes('Estoque (unidades)')), `sem campo de estoque: ${labels}`);
    assert.ok(!labels.some((t) => t.includes('Alerta de estoque baixo')), 'sem campo de alerta');
    await page.click('button', 'Atualizar', { exact: true });
    await until(() => state.productPuts.length === 1, 'PUT do produto');
    assert.ok(!('stockUnits' in state.productPuts[0]), 'PUT não envia saldo com posição desligada');
    assert.ok(!('stockLowThreshold' in state.productPuts[0]), 'PUT não envia limite com posição desligada');
    results.drawerOff = { labels, putKeys: Object.keys(state.productPuts[0]) };
  } finally { await page.close(); }
});

test('Mobile 390px: lista e painel de Configurações mantêm conteúdo sem sobreposição de largura', async () => {
  const { page } = await openProducts(MOBILE, { permissions: ALL, settings: { useProductStock: true, useServiceCapacity: true, defaultLowThreshold: 10 } });
  try {
    await shot(page, 'mobile-390x844-lista.png');
    await openStockSettings(page);
    const overflow = await page.evaluate(`document.documentElement.scrollWidth - document.documentElement.clientWidth`);
    await shot(page, 'mobile-390x844-configuracoes-estoque.png');
    assert.ok(overflow <= 2, `sem rolagem horizontal da página (excesso ${overflow}px)`);
    results.mobile = { horizontalOverflowPx: overflow };
  } finally { await page.close(); }
});

test('Erros de carga não geram falso sucesso', async () => {
  const page = await openPage(chrome, async (req) => {
    if (req.method === 'GET' && req.path === '/api/me') return ok(meWith(ALL));
    if (req.method === 'GET' && req.path === '/api/products/stock-settings') return { status: 500, json: { error: { code: 'fixture_error', message: 'x' } } };
    return { status: 404, json: { error: { code: 'fixture_not_found', message: 'x' } } };
  });
  try {
    await page.cdp.send('Emulation.setDeviceMetricsOverride', DESKTOP);
    await settle(200);
    await page.goto(`${dist.url}/`);
    await page.waitFor('[...document.querySelectorAll(".nav")].some((b) => b.textContent.includes("Configurações"))', { label: 'menu Configurações' });
    await page.click('.nav', 'Configurações', { exact: false });
    await page.waitFor('!!document.querySelector(".cfg-nav")', { label: 'Configurações' });
    await page.evaluate(`[...document.querySelectorAll(".cfg-item")].find((b) => b.getAttribute("aria-label").startsWith("Produtos e Serviços")).click()`);
    await until(() => page.evaluate(`!!document.querySelector('[role=alert]')`), 'erro de carga');
    assert.equal(await page.evaluate(`!!document.querySelector('[role=switch]')`), false, 'sem controles sem configuração carregada');
  } finally { await page.close(); }
});
