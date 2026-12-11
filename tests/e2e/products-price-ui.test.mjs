// Regressão de UI para Produtos e Serviços:
// 1) preço sai como inteiro em centavos, uma vez, na criação e na edição;
// 2) famílias do formulário dependem da categoria do formulário, sem precisar do filtro da lista;
// 3) mensagem de sucesso permanece após a recarga da lista até ser fechada.
// Dados sintéticos; API mockada pelo harness CDP (sem backend, banco, integração real ou rede externa).
// Requer frontend/dist construído ("npm run build" em frontend/).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { assertDistBuilt, launchChrome, openPage, serveDist } from './ui-harness.mjs';

const ok = (json) => ({ status: 200, json });
const created = (json) => ({ status: 201, json });

const ME = {
  user: { id: 'u-price-ui', name: 'QA Sintético', profile: { id: 'p-price-ui', name: 'Coordenação', isMaster: true } },
  conversationView: 'none',
  org: { id: 'org-price-ui', name: 'Organização Sintética', slug: 'org-price-ui', orgType: 'saude' },
  permissions: ['products.view', 'products.create', 'products.edit'],
  features: { simulatedChannel: false },
  scope: { channels: [], queues: [] },
};

const CATEGORY = { id: 'cat-price-ui', name: 'Categoria Sintética', description: '', active: true, createdAt: '2026-12-09T12:00:00Z' };
const FAMILY = { id: 'fam-price-ui', categoryId: CATEGORY.id, name: 'Família Sintética', description: '', active: true, createdAt: '2026-12-09T12:00:00Z' };
// Categoria e família de outro grupo: não devem aparecer para a categoria escolhida.
const OTHER_CATEGORY = { id: 'cat-other-ui', name: 'Outra Categoria Sintética', description: '', active: true, createdAt: '2026-12-09T12:00:00Z' };
const OTHER_FAMILY = { id: 'fam-other-ui', categoryId: OTHER_CATEGORY.id, name: 'Outra Família Sintética', description: '', active: true, createdAt: '2026-12-09T12:00:00Z' };

let chrome;
let dist;

before(async () => {
  assertDistBuilt();
  dist = await serveDist();
  chrome = await launchChrome();
});

after(async () => {
  await chrome?.close();
  await dist?.close();
});

/** Abre a tela com um estado de API sintético em memória; devolve a página e o estado para asserções. */
async function openProducts(initialProducts = []) {
  const state = { products: initialProducts, nextId: initialProducts.length + 1 };
  const page = await openPage(chrome, async (req) => {
    if (req.method === 'GET' && req.path === '/api/me') return ok(ME);
    if (req.method === 'GET' && req.path === '/api/products') return ok({ items: state.products });
    if (req.method === 'GET' && req.path === '/api/products/categories') return ok({ items: [CATEGORY, OTHER_CATEGORY] });
    if (req.method === 'GET' && req.path === '/api/products/families') return ok({ items: [FAMILY, OTHER_FAMILY] });
    if (req.method === 'GET' && req.path === '/api/products/payment-rules') return ok({ items: [] });
    if (req.method === 'GET' && req.path === '/api/products/discount-policies') return ok({ items: [] });
    if (req.method === 'POST' && req.path === '/api/products') {
      const item = {
        id: `prod-price-${state.nextId++}`,
        type: 'product',
        ...req.body,
        active: true,
        createdAt: '2026-12-09T12:00:00Z',
      };
      state.products.push(item);
      return created(item);
    }
    if (req.method === 'PUT' && req.path.startsWith('/api/products/')) {
      const id = req.path.split('/').pop();
      const item = state.products.find((p) => p.id === id);
      if (!item) return { status: 404, json: { error: { code: 'not_found', message: 'Fixture ausente' } } };
      Object.assign(item, req.body);
      return ok(item);
    }
    return { status: 404, json: { error: { code: 'fixture_not_found', message: 'Fixture sintética ausente' } } };
  });
  await page.cdp.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await page.goto(`${dist.url}/`);
  await page.waitFor('[...document.querySelectorAll(".nav")].some((b) => b.textContent.includes("Produtos e Serviços"))', { label: 'menu Produtos e Serviços' });
  await page.click('.nav', 'Produtos e Serviços', { exact: false });
  await page.waitFor('[...document.querySelectorAll("button")].some((b) => b.textContent.trim() === "+ Novo Produto")', { label: 'botão Novo Produto' });
  return { page, state };
}

/** Campo vinculado ao rótulo, tanto no DOM antigo (irmão) quanto no DOM atual (aninhado). */
function fieldAfterLabel(labelText) {
  return `(() => {
    const label = [...document.querySelectorAll('label')].find((l) => l.textContent.replace(/\\s+/g, ' ').trim().startsWith(${JSON.stringify(labelText)}));
    return label ? (label.querySelector('input, select, textarea') || label.nextElementSibling) : null;
  })()`;
}

async function setSiblingField(page, labelText, value) {
  const ok = await page.evaluate(`(() => {
    const el = ${fieldAfterLabel(labelText)};
    if (!el) return false;
    const proto = el.tagName === 'SELECT' ? HTMLSelectElement.prototype : el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, ${JSON.stringify(value)});
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  })()`);
  assert.ok(ok, `campo não encontrado: ${labelText}`);
}

async function valueAfterLabel(page, labelText) {
  return page.evaluate(`(() => { const el = ${fieldAfterLabel(labelText)}; return el ? el.value : null; })()`);
}

/** Valores das opções do campo que segue o rótulo. */
async function optionValuesAfterLabel(page, labelText) {
  return page.evaluate(`(() => { const el = ${fieldAfterLabel(labelText)}; return el ? [...el.options].map((o) => o.value) : null; })()`);
}

/** Valor do filtro de categoria da lista (o seletor cuja primeira opção é "Todas categorias"). */
async function filterCategoryValue(page) {
  return page.evaluate(`(() => {
    const sel = [...document.querySelectorAll('select')].find((s) => s.options[0]?.textContent === 'Todas categorias');
    return sel ? sel.value : null;
  })()`);
}

/** Fecha a mensagem de sucesso pelo botão ✕ do próprio banner. */
async function closeSuccessBanner(page, expectedText) {
  const ok = await page.evaluate(`(() => {
    const banner = [...document.querySelectorAll('span')].find((s) => s.textContent.trim() === ${JSON.stringify(expectedText)})?.parentElement;
    const btn = banner && [...banner.querySelectorAll('button')].find((b) => b.textContent.trim() === '✕');
    if (!btn) return false;
    btn.click();
    return true;
  })()`);
  assert.ok(ok, `banner de sucesso "${expectedText}" não encontrado`);
}

/** Texto do banner de sucesso visível, ou null. */
async function successBannerText(page) {
  return page.evaluate(`document.querySelector('.prd-banner-success span')?.textContent.trim() ?? null`);
}

/** Espera um predicado assíncrono; a mensagem de sucesso não serve de sinal de término por si só. */
async function until(fn, label, timeout = 8000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try { if (await fn()) return; } catch { /* ainda atualizando */ }
    await new Promise((r) => setTimeout(r, 60));
  }
  throw new Error(`Tempo esgotado aguardando: ${label}`);
}

/** Quantas vezes a lista de produtos foi lida (carga inicial + recargas após gravação). */
function listLoads(page) {
  return page.requests.filter((r) => r.method === 'GET' && r.path === '/api/products').length;
}

/** Requisições de escrita de produto, na ordem em que foram enviadas. */
function writes(page, method) {
  return page.requests.filter((r) => r.method === method && r.path.startsWith('/api/products') && !r.path.includes('/cross-selling') && r.path !== '/api/products/categories' && r.path !== '/api/products/families');
}

test('criação: categoria e família do formulário sem tocar no filtro; preço em centavos uma vez; sucesso persiste até ser fechado', async () => {
  const { page } = await openProducts();
  try {
    assert.equal(await filterCategoryValue(page), '', 'filtro da lista deve começar em "Todas categorias"');
    await page.click('button', '+ Novo Produto');
    await page.waitFor('[...document.querySelectorAll("label")].some((l) => l.textContent.includes("Valor Padrão"))', { label: 'formulário de produto' });

    await setSiblingField(page, 'Categoria *', CATEGORY.id);
    const familyOptions = await optionValuesAfterLabel(page, 'Família *');
    assert.ok(familyOptions.includes(FAMILY.id), 'família da categoria escolhida deve estar disponível no formulário');
    assert.ok(!familyOptions.includes(OTHER_FAMILY.id), 'família de outra categoria não deve aparecer');

    await setSiblingField(page, 'Família *', FAMILY.id);
    await setSiblingField(page, 'SKU *', 'PRICE-001');
    await setSiblingField(page, 'Nome *', 'Produto Sintético de Preço');
    await setSiblingField(page, 'Valor Padrão (R$)', '123.45');
    await page.click('button', 'Criar');
    await until(() => writes(page, 'POST').length === 1 && listLoads(page) >= 2, 'gravação e recarga da lista');
    await until(async () => (await page.bodyText()).includes('Produto Sintético de Preço'), 'produto na lista');

    const posts = writes(page, 'POST');
    assert.equal(posts.length, 1, 'deve haver exatamente uma criação');
    assert.equal(posts[0].body.type, 'product');
    assert.equal(posts[0].body.sku, 'PRICE-001');
    assert.equal(posts[0].body.categoryId, CATEGORY.id, 'payload deve levar a categoria do formulário');
    assert.equal(posts[0].body.familyId, FAMILY.id, 'payload deve levar a família do formulário');
    assert.equal(posts[0].body.defaultValueCents, 12345, 'R$ 123,45 deve virar 12345 centavos');

    const body = await page.bodyText();
    assert.ok(body.includes('R$ 123.45'), 'valor renderizado deve ser R$ 123.45');
    assert.ok(!body.includes('R$ 1234500'), 'não deve haver conversão dupla');
    assert.equal(await filterCategoryValue(page), '', 'filtro externo deve continuar em "Todas categorias"');

    assert.equal(await successBannerText(page), 'Produto criado', 'mensagem de sucesso deve permanecer após a recarga');
    await new Promise((r) => setTimeout(r, 300));
    assert.equal(await successBannerText(page), 'Produto criado', 'mensagem deve continuar visível depois de um intervalo');
    await closeSuccessBanner(page, 'Produto criado');
    assert.equal(await successBannerText(page), null, 'mensagem deve sumir ao ser fechada');
    assert.deepEqual(page.pageErrors, []);
  } finally {
    await page.close();
  }
});

test('SKU vazio em produto bloqueia a gravação e mostra erro recuperável no campo', async () => {
  const { page } = await openProducts();
  try {
    await page.click('button', '+ Novo Produto');
    await page.waitFor('!!document.querySelector(".prd-drawer")', { label: 'drawer de produto' });
    await page.click('button', 'Criar');
    assert.equal(writes(page, 'POST').length, 0, 'SKU vazio não deve chamar a API');
    assert.ok((await page.bodyText()).includes('Informe o SKU do produto.'));
    assert.equal(await page.evaluate('document.activeElement === document.querySelector(".prd-drawer input")'), true, 'foco deve voltar ao primeiro campo inválido');
    assert.deepEqual(page.pageErrors, []);
  } finally {
    await page.close();
  }
});

test('edição: preço em centavos uma vez, mantém categoria/família e o valor renderizado; sucesso persiste até ser fechado', async () => {
  // Produto sintético existente com preço de 12345 centavos (R$ 123,45).
  const existing = {
    id: 'prod-price-existing', type: 'product', name: 'Produto Sintético Existente', sku: 'PRICE-OLD', description: '',
    categoryId: CATEGORY.id, familyId: FAMILY.id, defaultValueCents: 12345, stockUnits: 0, stockLowThreshold: 0,
    active: true, createdAt: '2026-12-09T12:00:00Z',
  };
  const { page } = await openProducts([existing]);
  try {
    await page.waitFor('[...document.querySelectorAll("button")].some((b) => b.textContent.includes("Editar"))', { label: 'botão Editar' });
    await page.click('button', '✎ Editar', { exact: false });
    await page.waitFor('[...document.querySelectorAll("label")].some((l) => l.textContent.includes("Valor Padrão"))', { label: 'formulário de edição' });

    assert.equal(await valueAfterLabel(page, 'Valor Padrão (R$)'), '123.45', 'formulário de edição deve mostrar R$ 123,45');
    assert.equal(await valueAfterLabel(page, 'Família *'), FAMILY.id, 'família do produto deve estar selecionada na edição');

    await setSiblingField(page, 'Valor Padrão (R$)', '0.29');
    await page.click('button', 'Atualizar');
    await until(() => writes(page, 'PUT').length === 1 && listLoads(page) >= 2, 'atualização e recarga da lista');
    await until(async () => (await page.bodyText()).includes('R$ 0.29'), 'valor atualizado na lista');

    const puts = writes(page, 'PUT');
    assert.equal(puts.length, 1, 'deve haver exatamente uma atualização');
    assert.equal(puts[0].path, '/api/products/prod-price-existing');
    assert.equal(puts[0].body.categoryId, CATEGORY.id);
    assert.equal(puts[0].body.familyId, FAMILY.id);
    assert.equal(puts[0].body.defaultValueCents, 29, 'R$ 0,29 deve virar 29 centavos, sem resíduo de ponto flutuante');

    const body = await page.bodyText();
    assert.ok(!body.includes('R$ 2900'), 'não deve haver conversão dupla');
    assert.equal(await successBannerText(page), 'Produto atualizado', 'mensagem de sucesso deve permanecer após a recarga');
    await new Promise((r) => setTimeout(r, 300));
    assert.equal(await successBannerText(page), 'Produto atualizado', 'mensagem deve continuar visível depois de um intervalo');
    await closeSuccessBanner(page, 'Produto atualizado');
    assert.equal(await successBannerText(page), null, 'mensagem deve sumir ao ser fechada');
    assert.deepEqual(page.pageErrors, []);
  } finally {
    await page.close();
  }
});
