// Produtos e Serviços · filtro de status aprovado (Todos, Ativos, Descontinuados) e rótulo "Descontinuado" (REC §8.8, PRD-02, PRD-08).
// Fixture de navegador: API mockada pelo harness CDP. Dados sintéticos. Não prova regra de backend.
// Requer frontend/dist construído. Capturas e resultados: artifacts/qa/products-discontinued-filter-ui-20261210/.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { assertDistBuilt, launchChrome, openPage, serveDist } from './ui-harness.mjs';

const OUT = fileURLToPath(new URL('../../artifacts/qa/products-discontinued-filter-ui-20261210/', import.meta.url));
const SHOTS = path.join(OUT, 'screenshots');
const DESKTOP = { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false };
const MOBILE = { width: 390, height: 844, deviceScaleFactor: 1, mobile: true };
const TS = '2026-12-10T12:00:00Z';
const FILTER = 'select[aria-label="Filtrar por status"]';

const perms = ['products.view', 'products.create', 'products.edit', 'products.inactivate', 'products.stock.view', 'products.stock.adjust', 'products.delete'];
const ME = {
  user: { id: 'u-disc-ui', name: 'QA Sintetico', profile: { id: 'p-disc-ui', name: 'Coordenacao', isMaster: true } },
  conversationView: 'none',
  org: { id: 'org-disc-ui', name: 'Organizacao Sintetica', slug: 'org-disc-ui', orgType: 'saude' },
  permissions: perms,
  features: { simulatedChannel: false },
  scope: { channels: [], queues: [] },
};
const CATEGORY = { id: 'cat-disc', name: 'Categoria Sintetica', description: '', active: true, createdAt: TS };
const FAMILY = { id: 'fam-disc', categoryId: CATEGORY.id, name: 'Familia Sintetica', description: '', active: true, createdAt: TS };
const base = { sku: null, description: '', categoryId: CATEGORY.id, familyId: FAMILY.id, defaultValueCents: 5000, stockLowThreshold: 0, createdAt: TS };
const PROD_ACTIVE = { ...base, id: 'disc-p-ativo', type: 'product', name: 'Item Sintetico Ativo', stockUnits: 4, active: true, everUsed: false };
const PROD_USED_INACTIVE = { ...base, id: 'disc-p-usado', type: 'product', name: 'Item Sintetico Usado Descontinuado', stockUnits: 2, active: false, everUsed: true };
const SERV_ACTIVE = { ...base, id: 'disc-s-ativo', type: 'service', name: 'Servico Sintetico Ativo', capacityUnits: null, active: true, everUsed: false };
const SERV_INACTIVE = { ...base, id: 'disc-s-inativo', type: 'service', name: 'Servico Sintetico Descontinuado', capacityUnits: null, active: false, everUsed: false };
const ALL = [PROD_ACTIVE, PROD_USED_INACTIVE, SERV_ACTIVE, SERV_INACTIVE];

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
  await writeFile(path.join(OUT, 'browser-results.json'), JSON.stringify(results, null, 2) + '\n');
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
  const { data } = await page.cdp.send('Page.captureScreenshot', { format: 'png' });
  await writeFile(path.join(SHOTS, name), Buffer.from(data, 'base64'));
}

async function openProducts(viewport) {
  const page = await openPage(chrome, async (req) => {
    const { method, path: p } = req;
    if (method === 'GET' && p === '/api/me') return ok(ME);
    if (method === 'GET' && p === '/api/products') return ok({ items: ALL });
    if (method === 'GET' && p === '/api/products/categories') return ok({ items: [CATEGORY] });
    if (method === 'GET' && p === '/api/products/families') return ok({ items: [FAMILY] });
    if (method === 'GET' && p === '/api/products/payment-rules') return ok({ items: [] });
    if (method === 'GET' && p === '/api/products/discount-policies') return ok({ items: [] });
    if (method === 'GET' && p === '/api/conversations') return ok({ items: [], total: 0 });
    return { status: 404, json: { error: { code: 'fixture_not_found', message: 'Fixture sintetica ausente' } } };
  });
  await page.cdp.send('Emulation.setDeviceMetricsOverride', viewport);
  await settle(250);
  await page.goto(`${dist.url}/`);
  await page.waitFor('[...document.querySelectorAll(".nav")].some((b) => b.textContent.includes("Produtos e Serviços"))', { label: 'menu Produtos' });
  await page.click('.nav', 'Produtos e Serviços', { exact: false });
  await until(() => page.evaluate(`[...document.querySelectorAll("tr")].some((r) => r.textContent.includes("Item Sintetico"))`), 'linhas de produtos');
  return page;
}

const optionLabels = (page) => page.evaluate(`[...document.querySelectorAll('${FILTER} option')].map((o) => o.textContent.trim())`);
const selectedValue = (page) => page.evaluate(`document.querySelector('${FILTER}').value`);

/** Linhas de dados visíveis (nome do item) na tabela atual. */
const visibleNames = (page) => page.evaluate(`[...document.querySelectorAll("tbody tr")].map((r) => r.querySelector("b")?.textContent.trim()).filter(Boolean)`);

function rowInfo(page, name) {
  return page.evaluate(`(() => {
    const row = [...document.querySelectorAll("tbody tr")].find((r) => r.textContent.includes(${JSON.stringify(name)}));
    if (!row) return null;
    const status = row.querySelector('.prd-status')?.textContent.trim() ?? null;
    const opacity = getComputedStyle(row.querySelector('td')).opacity;
    const buttons = [...row.querySelectorAll('button')].map((b) => b.textContent.trim());
    return { status, opacity, buttons };
  })()`);
}

async function clickTab(page, label) {
  await page.click('.prd-tab', label, { exact: false });
  await settle(300);
}

test('desktop: opções do filtro são Todos, Ativos e Descontinuados, e cada uma filtra a lista', async () => {
  const page = await openProducts(DESKTOP);
  assert.deepEqual(await optionLabels(page), ['Todos', 'Ativos', 'Descontinuados']);
  assert.equal(await selectedValue(page), 'all');
  assert.deepEqual((await visibleNames(page)).sort(), [PROD_ACTIVE.name, PROD_USED_INACTIVE.name].sort());

  await page.setField(FILTER, 'active');
  await until(async () => (await visibleNames(page)).length === 1, 'filtro Ativos');
  assert.deepEqual(await visibleNames(page), [PROD_ACTIVE.name]);

  await page.setField(FILTER, 'inactive');
  await until(async () => (await visibleNames(page)).length === 1 && (await visibleNames(page))[0] === PROD_USED_INACTIVE.name, 'filtro Descontinuados');
  assert.deepEqual(await visibleNames(page), [PROD_USED_INACTIVE.name]);

  await page.setField(FILTER, 'all');
  await until(async () => (await visibleNames(page)).length === 2, 'filtro Todos');
  results.opcoesProdutos = { labels: await optionLabels(page), listaTodos: await visibleNames(page) };
  await shot(page, 'desktop-1440x900-filtro-todos.png');
});

test('desktop: rótulo "Descontinuado", esmaecimento e ações do item descontinuado e do ativo', async () => {
  const page = await openProducts(DESKTOP);
  const inactive = await rowInfo(page, PROD_USED_INACTIVE.name);
  const active = await rowInfo(page, PROD_ACTIVE.name);
  assert.equal(inactive.status, '✕ Descontinuado');
  assert.equal(active.status, '✓ Ativo');
  assert.equal(inactive.opacity, '0.62', 'esmaecimento .prd-inactive mantido');
  assert.equal(active.opacity, '1');
  assert.ok(inactive.buttons.includes('Reativar'), `Reativar: ${inactive.buttons}`);
  assert.ok(!inactive.buttons.includes('Descontinuar'));
  assert.ok(!inactive.buttons.includes('Excluir'), 'item usado não exibe Excluir');
  assert.ok(active.buttons.includes('Descontinuar'), `Descontinuar: ${active.buttons}`);
  assert.ok(!active.buttons.some((b) => b === 'Inativar' || b === 'Ativar'));
  results.rotulosEAcoes = { inactive, active };
  await shot(page, 'desktop-1440x900-descontinuado.png');
});

test('desktop: filtro funciona também na aba Serviços', async () => {
  const page = await openProducts(DESKTOP);
  await clickTab(page, 'Serviços');
  await until(() => page.evaluate(`[...document.querySelectorAll("tbody tr")].some((r) => r.textContent.includes("Servico Sintetico"))`), 'linhas de serviços');
  assert.deepEqual(await optionLabels(page), ['Todos', 'Ativos', 'Descontinuados']);
  await page.setField(FILTER, 'inactive');
  await until(async () => (await visibleNames(page)).length === 1, 'serviços descontinuados');
  assert.deepEqual(await visibleNames(page), [SERV_INACTIVE.name]);
  const info = await rowInfo(page, SERV_INACTIVE.name);
  assert.equal(info.status, '✕ Descontinuado');
  assert.equal(info.opacity, '0.62');
  await page.setField(FILTER, 'active');
  await until(async () => (await visibleNames(page)).length === 1, 'serviços ativos');
  assert.deepEqual(await visibleNames(page), [SERV_ACTIVE.name]);
  results.servicos = { inactive: info };
});

test('mobile 390×844: filtro com as três opções, sem rolagem horizontal, e item descontinuado com rótulo', async () => {
  const page = await openProducts(MOBILE);
  assert.deepEqual(await optionLabels(page), ['Todos', 'Ativos', 'Descontinuados']);
  await page.setField(FILTER, 'inactive');
  await until(async () => (await visibleNames(page)).length === 1, 'filtro Descontinuados no mobile');
  const info = await rowInfo(page, PROD_USED_INACTIVE.name);
  assert.equal(info.status, '✕ Descontinuado');
  const overflow = await page.evaluate('document.documentElement.scrollWidth > window.innerWidth');
  assert.equal(overflow, false, 'sem rolagem horizontal');
  results.mobile = { labels: await optionLabels(page), status: info.status, overflow };
  await shot(page, 'mobile-390x844-descontinuados.png');
});
