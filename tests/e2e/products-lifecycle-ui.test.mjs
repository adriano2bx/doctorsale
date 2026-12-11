// PRD-08 · Produtos e Serviços: Descontinuar/Reativar e Excluir somente para item nunca usado com products.delete.
// Fixture de navegador: API mockada pelo harness CDP (não é prova de backend; a regra real está em backend/test/products-lifecycle.test.ts,
// com app.inject e PostgreSQL descartável). Dados sintéticos. Requer frontend/dist construído.
// Capturas: artifacts/qa/products-lifecycle-prd08-20261210/screenshots/. Sem rede externa, sem backend real.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { assertDistBuilt, launchChrome, openPage, serveDist } from './ui-harness.mjs';

const OUT = fileURLToPath(new URL('../../artifacts/qa/products-lifecycle-prd08-20261210/', import.meta.url));
const SHOTS = path.join(OUT, 'screenshots');
const DESKTOP = { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false };
const MOBILE = { width: 390, height: 844, deviceScaleFactor: 1, mobile: true };
const TS = '2026-12-10T12:00:00Z';

const perms = ['products.view', 'products.create', 'products.edit', 'products.inactivate', 'products.stock.view', 'products.stock.adjust'];
const meWith = (permissions) => ({
  user: { id: 'u-prd08-ui', name: 'QA Sintetico', profile: { id: 'p-prd08-ui', name: 'Coordenacao', isMaster: true } },
  conversationView: 'none',
  org: { id: 'org-prd08-ui', name: 'Organizacao Sintetica', slug: 'org-prd08-ui', orgType: 'saude' },
  permissions,
  features: { simulatedChannel: false },
  scope: { channels: [], queues: [] },
});
const CATEGORY = { id: 'cat-prd08', name: 'Categoria Sintetica', description: '', active: true, createdAt: TS };
const FAMILY = { id: 'fam-prd08', categoryId: CATEGORY.id, name: 'Familia Sintetica', description: '', active: true, createdAt: TS };
const item = (over) => ({
  type: 'product', sku: null, description: '', categoryId: CATEGORY.id, familyId: FAMILY.id,
  defaultValueCents: 5000, stockUnits: 0, stockLowThreshold: 0, active: true, everUsed: false, createdAt: TS, ...over,
});
const UNUSED = item({ id: 'prd08-livre', name: 'Item Sintetico Livre' });
const USED = item({ id: 'prd08-usado', name: 'Item Sintetico Usado', stockUnits: 4, everUsed: true });
const INACTIVE_UNUSED = item({ id: 'prd08-inativo', name: 'Item Sintetico Inativo Livre', active: false });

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

function settle(ms = 300) {
  return new Promise((r) => setTimeout(r, ms));
}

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

/** Abre Produtos com API sintética. `deleteReply` decide a resposta de DELETE /api/products/:id. */
async function openLifecycle(viewport, { items, permissions, deleteReply }) {
  const state = { items: [...items], deletes: [] };
  const page = await openPage(chrome, async (req) => {
    const { method, path: p } = req;
    if (method === 'GET' && p === '/api/me') return ok(meWith(permissions));
    if (method === 'GET' && p === '/api/products') return ok({ items: state.items });
    if (method === 'GET' && p === '/api/products/categories') return ok({ items: [CATEGORY] });
    if (method === 'GET' && p === '/api/products/families') return ok({ items: [FAMILY] });
    if (method === 'GET' && p === '/api/products/payment-rules') return ok({ items: [] });
    if (method === 'GET' && p === '/api/products/discount-policies') return ok({ items: [] });
    if (method === 'GET' && p === '/api/conversations') return ok({ items: [], total: 0 });
    const del = p.match(/^\/api\/products\/([^/]+)$/);
    if (method === 'DELETE' && del) {
      state.deletes.push(del[1]);
      const reply = deleteReply(del[1]);
      if (reply.status === 204) state.items = state.items.filter((i) => i.id !== del[1]);
      return reply;
    }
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

/** Textos dos botões da linha do item (identificado pelo nome). */
function rowButtons(page, name) {
  return page.evaluate(`(() => {
    const row = [...document.querySelectorAll("tr")].find((r) => r.textContent.includes(${JSON.stringify(name)}));
    return row ? [...row.querySelectorAll("button")].map((b) => b.textContent.trim()) : null;
  })()`);
}

function clickRowButton(page, name, label) {
  return page.evaluate(`(() => {
    const row = [...document.querySelectorAll("tr")].find((r) => r.textContent.includes(${JSON.stringify(name)}));
    const btn = row && [...row.querySelectorAll("button")].find((b) => b.textContent.trim() === ${JSON.stringify(label)});
    if (!btn) return false;
    btn.click();
    return true;
  })()`);
}

function stubConfirm(page, answer) {
  return page.evaluate(`(() => { window.__confirmCalls = 0; window.confirm = () => { window.__confirmCalls += 1; return ${answer}; }; return true; })()`);
}

function banner(page, kind) {
  return page.evaluate(`(() => { const s = document.querySelector('.prd-banner-${kind} span'); return s ? s.textContent.trim() : null; })()`);
}

const hasRow = (page, name) => page.evaluate(`[...document.querySelectorAll("tr")].some((r) => r.textContent.includes(${JSON.stringify(name)}))`);

test('desktop: Master com products.delete vê Descontinuar/Reativar e Excluir só em item nunca usado', async () => {
  const { page } = await openLifecycle(DESKTOP, {
    items: [UNUSED, USED, INACTIVE_UNUSED],
    permissions: [...perms, 'products.delete'],
    deleteReply: () => ({ status: 204, json: {} }),
  });
  const unused = await rowButtons(page, UNUSED.name);
  const used = await rowButtons(page, USED.name);
  const inactive = await rowButtons(page, INACTIVE_UNUSED.name);
  assert.ok(unused.includes('Descontinuar') && unused.includes('Excluir'), `item livre: ${unused}`);
  assert.ok(used.includes('Descontinuar') && !used.includes('Excluir'), `item usado não mostra Excluir: ${used}`);
  assert.ok(inactive.includes('Reativar') && inactive.includes('Excluir'), `inativo livre: ${inactive}`);
  assert.ok(!unused.includes('Inativar') && !unused.includes('Ativar'), 'rótulos antigos removidos');
  results.desktopButtons = { unused, used, inactive };
  await shot(page, 'desktop-1440x900-botoes.png');
});

test('sem products.delete: nenhum Excluir aparece, mesmo em item nunca usado', async () => {
  const { page } = await openLifecycle(DESKTOP, {
    items: [UNUSED, USED],
    permissions: perms,
    deleteReply: () => ({ status: 204, json: {} }),
  });
  const unused = await rowButtons(page, UNUSED.name);
  assert.ok(unused.includes('Descontinuar'));
  assert.ok(!unused.includes('Excluir'));
  results.semPermissao = { unused };
});

test('excluir com confirmação: sucesso só após 204 e a linha sai da lista', async () => {
  const { page, state } = await openLifecycle(DESKTOP, {
    items: [UNUSED, USED],
    permissions: [...perms, 'products.delete'],
    deleteReply: () => ({ status: 204, json: {} }),
  });
  await stubConfirm(page, 'true');
  assert.ok(await clickRowButton(page, UNUSED.name, 'Excluir'));
  await until(() => banner(page, 'success').then((t) => t === 'Produto excluído'), 'mensagem de sucesso');
  assert.deepEqual(state.deletes, [UNUSED.id]);
  await until(async () => !(await hasRow(page, UNUSED.name)), 'linha removida');
  assert.ok(await hasRow(page, USED.name), 'item usado permanece');
  results.excluirComSucesso = { deletes: state.deletes };
});

test('cancelar confirmação não envia DELETE', async () => {
  const { page, state } = await openLifecycle(DESKTOP, {
    items: [UNUSED],
    permissions: [...perms, 'products.delete'],
    deleteReply: () => ({ status: 204, json: {} }),
  });
  await stubConfirm(page, 'false');
  await clickRowButton(page, UNUSED.name, 'Excluir');
  await until(() => page.evaluate('window.__confirmCalls === 1'), 'confirmação chamada');
  await settle(300);
  assert.equal(state.deletes.length, 0);
  assert.ok(await hasRow(page, UNUSED.name));
});

test('backend recusa com 409 (uso confirmado depois da lista): erro visível, linha mantida, sem falso sucesso', async () => {
  const { page, state } = await openLifecycle(DESKTOP, {
    items: [UNUSED],
    permissions: [...perms, 'products.delete'],
    deleteReply: () => ({ status: 409, json: { error: { code: 'product_in_use', message: 'Item já utilizado não pode ser excluído; descontinue-o para preservar o histórico.' } } }),
  });
  await stubConfirm(page, 'true');
  await clickRowButton(page, UNUSED.name, 'Excluir');
  await until(async () => (await banner(page, 'error')) !== null, 'mensagem de erro');
  assert.match(await banner(page, 'error'), /descontinue-o/);
  assert.equal(await banner(page, 'success'), null, 'sem sucesso falso');
  assert.ok(await hasRow(page, UNUSED.name), 'linha permanece após 409');
  assert.equal(state.deletes.length, 1);
  results.excluirRecusadoPeloBackend = { status: 409, code: 'product_in_use' };
  await shot(page, 'desktop-1440x900-erro-409.png');
});

test('mobile 390×844: botões Descontinuar e Excluir visíveis na linha e sem falso sucesso', async () => {
  const { page } = await openLifecycle(MOBILE, {
    items: [UNUSED, USED],
    permissions: [...perms, 'products.delete'],
    deleteReply: () => ({ status: 204, json: {} }),
  });
  const unused = await rowButtons(page, UNUSED.name);
  const used = await rowButtons(page, USED.name);
  assert.ok(unused.includes('Descontinuar') && unused.includes('Excluir'));
  assert.ok(used.includes('Descontinuar') && !used.includes('Excluir'));
  const overflow = await page.evaluate('document.documentElement.scrollWidth > window.innerWidth');
  assert.equal(overflow, false, 'sem rolagem horizontal da página');
  results.mobile = { unused, used, overflow };
  await shot(page, 'mobile-390x844-botoes.png');
});
