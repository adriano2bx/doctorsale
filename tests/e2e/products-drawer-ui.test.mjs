// Produtos e Serviços: cadastro lateral (PRD-03/PRD-04), rótulo Valor Padrão (MK-90), fechamento e foco,
// criação e edição em desktop (1440×900) e mobile (390×844). Dados sintéticos; API mockada pelo harness CDP.
// Requer frontend/dist construído ("npm run build" em frontend/). Sem backend, banco ou rede externa.
// Capturas desta rodada ficam no pacote novo products-module-prd-fix-20261209/screenshots/drawer-ui-r3/.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import { assertDistBuilt, launchChrome, openPage, serveDist } from './ui-harness.mjs';

const OUT = fileURLToPath(new URL('../../artifacts/qa/products-module-prd-fix-20261209/screenshots/drawer-ui-r3/', import.meta.url));
const CROSS_OUT = fileURLToPath(new URL('../../artifacts/qa/products-cross-sell-drawer-20261209/', import.meta.url));
const MOCKUP = fileURLToPath(new URL('../../docs/references/DoctorSale_v2.6.1.html', import.meta.url));
const MOCKUP_SHA256 = 'beaf9f87514b13b221b534886a4855c9add21095c18bf81a8abf5027dc0351de';
const DESKTOP = { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false };
const MOBILE = { width: 390, height: 844, deviceScaleFactor: 1, mobile: true };
const TS = '2026-12-09T12:00:00Z';

const ME = {
  user: { id: 'u-drawer-ui', name: 'QA Sintético', profile: { id: 'p-drawer-ui', name: 'Coordenação', isMaster: true } },
  conversationView: 'none',
  org: { id: 'org-drawer-ui', name: 'Organização Sintética', slug: 'org-drawer-ui', orgType: 'saude' },
  permissions: ['products.view', 'products.create', 'products.edit', 'products.inactivate', 'products.stock.view', 'products.stock.adjust'],
  features: { simulatedChannel: false },
  scope: { channels: [], queues: [] },
};
const CATEGORY_A = { id: 'cat-dr-a', name: 'Categoria Sintética A', description: '', active: true, createdAt: TS };
const CATEGORY_B = { id: 'cat-dr-b', name: 'Categoria Sintética B', description: '', active: true, createdAt: TS };
const FAMILY_A = { id: 'fam-dr-a', categoryId: CATEGORY_A.id, name: 'Família Sintética A1', description: '', active: true, createdAt: TS };
const FAMILY_B = { id: 'fam-dr-b', categoryId: CATEGORY_B.id, name: 'Família Sintética B1', description: '', active: true, createdAt: TS };
const PRODUCT = {
  id: 'prod-dr-1', type: 'product', name: 'Produto Sintético Existente', sku: 'SKU-DR-001', description: 'Descrição sintética.',
  categoryId: CATEGORY_A.id, familyId: FAMILY_A.id, defaultValueCents: 12345, stockUnits: 3, stockLowThreshold: 5, active: true, createdAt: TS,
};
const SERVICE = {
  id: 'serv-dr-1', type: 'service', name: 'Serviço Sintético Existente', sku: 'SRV-DR-001', description: '',
  categoryId: CATEGORY_B.id, familyId: FAMILY_B.id, defaultValueCents: 8900, capacityUnits: null, active: true, createdAt: TS,
};
const CANDIDATE = {
  id: 'prod-dr-2', type: 'product', name: 'Produto Sintético Candidato', sku: 'SKU-DR-002', description: 'Candidato ativo sintético.',
  categoryId: CATEGORY_A.id, familyId: FAMILY_A.id, defaultValueCents: 9900, stockUnits: 5, stockLowThreshold: 2, active: true, createdAt: TS,
};
const INACTIVE_CANDIDATE = { ...CANDIDATE, id: 'prod-dr-inactive', name: 'Produto Sintético Inativo', sku: 'SKU-DR-003', active: false };
const INITIAL_CROSS_SELL = { id: 'cross-dr-1', targetProductId: SERVICE.id, displayOrder: 1, product: SERVICE };

const ok = (json) => ({ status: 200, json });
const created = (json) => ({ status: 201, json });
const results = {};
let chrome;
let dist;

before(async () => {
  assertDistBuilt();
  await mkdir(OUT, { recursive: true });
  dist = await serveDist();
  chrome = await launchChrome();
});

after(async () => {
  await chrome?.close();
  await dist?.close();
  await writeFile(path.join(OUT, 'measurements.json'), JSON.stringify(results, null, 2) + '\n');
  await mkdir(path.join(CROSS_OUT, 'screenshots'), { recursive: true });
  await writeFile(path.join(CROSS_OUT, 'browser-results.json'), JSON.stringify(crossResults, null, 2) + '\n');
});

const crossResults = {};

async function crossShot(page, name) {
  const { data } = await page.cdp.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  await writeFile(path.join(CROSS_OUT, 'screenshots', name), Buffer.from(data, 'base64'));
}

async function setViewport(page, metrics) {
  await page.cdp.send('Emulation.setDeviceMetricsOverride', metrics);
  await new Promise((r) => setTimeout(r, 250));
}

async function shot(page, name) {
  const { data } = await page.cdp.send('Page.captureScreenshot', { format: 'png' });
  await writeFile(path.join(OUT, name), Buffer.from(data, 'base64'));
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

/** Abre Produtos e Serviços com API sintética; `state` guarda a lista e recebe as gravações. */
async function openProducts(viewport, { items = [PRODUCT, SERVICE], crossSelling = [INITIAL_CROSS_SELL] } = {}) {
  const state = { items: [...items], crossSelling: [...crossSelling], nextId: 1, failNextCrossSellList: 0, delayNextCrossSellListMs: 0 };
  const unmatched = [];
  const page = await openPage(chrome, async (req) => {
    const { method, path: p } = req;
    if (method === 'GET' && p === '/api/me') return ok(ME);
    if (method === 'GET' && p === '/api/products' && req.query) return ok({ items: state.items.filter((i) => `${i.name} ${i.sku}`.toLowerCase().includes(new URLSearchParams(req.query).get('search')?.toLowerCase() ?? '')) });
    if (method === 'GET' && p === '/api/products') return ok({ items: state.items });
    const crossSellSource = p.match(/^\/api\/products\/([^/]+)\/cross-selling$/);
    if (method === 'GET' && crossSellSource) {
      if (state.delayNextCrossSellListMs > 0) {
        const delay = state.delayNextCrossSellListMs;
        state.delayNextCrossSellListMs = 0;
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
      if (state.failNextCrossSellList > 0) { state.failNextCrossSellList -= 1; return { status: 503, json: { error: { message: 'Falha sintética de leitura' } } }; }
      return ok({ items: state.crossSelling.filter((cs) => crossSellSource[1] === PRODUCT.id) });
    }
    if (method === 'POST' && crossSellSource) {
      const product = state.items.find((item) => item.id === req.body.targetProductId);
      if (!product?.active || crossSellSource[1] !== PRODUCT.id) return { status: 400, json: { error: { message: 'Item sintético inválido' } } };
      const item = { id: `cross-added-${state.nextId++}`, targetProductId: product.id, displayOrder: req.body.displayOrder, product };
      state.crossSelling.push(item);
      return created(item);
    }
    const crossSellItem = p.match(/^\/api\/products\/cross-selling\/([^/]+)$/);
    if (method === 'DELETE' && crossSellItem) {
      state.crossSelling = state.crossSelling.filter((cs) => cs.id !== crossSellItem[1]);
      return { status: 204, json: {} };
    }
    if (method === 'PUT' && crossSellItem) {
      const item = state.crossSelling.find((cs) => cs.id === crossSellItem[1]);
      if (item) item.displayOrder = req.body.displayOrder;
      return item ? ok(item) : { status: 404, json: { error: { message: 'Vínculo sintético ausente' } } };
    }
    if (method === 'GET' && p === '/api/products/categories') return ok({ items: [CATEGORY_A, CATEGORY_B] });
    if (method === 'GET' && p === '/api/products/families') return ok({ items: [FAMILY_A, FAMILY_B] });
    if (method === 'GET' && p === '/api/products/payment-rules') return ok({ items: [] });
    if (method === 'GET' && p === '/api/products/discount-policies') return ok({ items: [] });
    if (method === 'GET' && p === '/api/conversations') return ok({ items: [], total: 0 });
    // Configuração de estoque sintética: habilita as colunas e indicadores de estoque que estes testes verificam.
    if (method === 'GET' && p === '/api/products/stock-settings') return ok({ useProductStock: true, useServiceCapacity: true, defaultLowThreshold: 10, updatedAt: TS });
    if (method === 'POST' && p === '/api/products') {
      if (req.body.sku === 'SKU-DR-TAKEN') return { status: 409, json: { error: { code: 'duplicate_sku', message: 'SKU já cadastrado nesta organização' } } };
      const item = { id: `prod-dr-new-${state.nextId++}`, ...req.body, active: true, createdAt: TS };
      state.items.push(item);
      return created(item);
    }
    if (method === 'PUT' && p.startsWith('/api/products/')) {
      const id = p.split('/').pop();
      const item = state.items.find((i) => i.id === id);
      if (!item) return { status: 404, json: { error: { code: 'not_found', message: 'Fixture ausente' } } };
      Object.assign(item, req.body);
      return ok(item);
    }
    unmatched.push(`${method} ${p}`);
    return { status: 404, json: { error: { code: 'fixture_not_found', message: 'Fixture sintética ausente' } } };
  });
  await setViewport(page, viewport);
  await page.goto(`${dist.url}/`);
  await page.waitFor('[...document.querySelectorAll(".nav")].some((b) => b.textContent.includes("Produtos e Serviços"))', { label: 'menu Produtos e Serviços' });
  await page.click('.nav', 'Produtos e Serviços', { exact: false });
  await page.waitFor('[...document.querySelectorAll("button")].some((b) => b.textContent.trim() === "+ Novo Produto")', { label: 'botão Novo Produto' });
  return { page, state, unmatched };
}

const DRAWER = 'document.querySelector(".prd-drawer")';
async function bannerText(page) {
  return page.evaluate(`(() => { const s = document.querySelector('.prd-banner-success span'); return s ? s.textContent.trim() : null; })()`);
}

const writes = (page, method) => page.requests.filter((r) => r.method === method && r.path.startsWith('/api/products') && !r.path.includes('/cross-selling') && r.path !== '/api/products/categories' && r.path !== '/api/products/families');

async function drawerRect(page) {
  return page.evaluate(`(() => { const d = ${DRAWER}; if (!d) return null; const r = d.getBoundingClientRect(); return { left: r.left, right: r.right, width: r.width, top: r.top, bottom: r.bottom, scrollW: d.scrollWidth, clientW: d.clientWidth }; })()`);
}

async function buttonsInViewport(page, texts) {
  return page.evaluate(`(() => {
    const want = ${JSON.stringify(texts)};
    const vw = window.innerWidth, vh = window.innerHeight;
    return [...document.querySelectorAll(".prd-drawer button")].filter((b) => want.includes(b.textContent.trim())).map((b) => {
      const r = b.getBoundingClientRect();
      return { text: b.textContent.trim(), visible: r.width > 0 && r.height > 0, inViewport: r.left >= 0 && r.right <= vw + 1 && r.top >= 0 && r.bottom <= vh + 1 };
    });
  })()`);
}

test('PRD-06 cross-selling: drawer, busca, vínculo, remoção, persistência, retry e viewport móvel', async () => {
  await mkdir(path.join(CROSS_OUT, 'screenshots'), { recursive: true });
  const mockupHash = createHash('sha256').update(await readFile(MOCKUP)).digest('hex');
  assert.equal(mockupHash, MOCKUP_SHA256, 'mockup preservado no SHA aprovado');

  for (const [label, viewport] of [['desktop', DESKTOP], ['mobile', MOBILE]]) {
    const ref = await openPage(chrome, async () => ({ status: 404, json: {} }));
    try {
      await setViewport(ref, viewport);
      await ref.cdp.send('Page.navigate', { url: pathToFileURL(MOCKUP).href });
      await ref.waitFor('document.readyState === "complete" && !!document.querySelector("#view")', { label: 'HTML de referência carregado' });
      await ref.evaluate('go("produtos")');
      await ref.waitFor('!!document.querySelector("[data-act=psopen][data-k=p]")', { label: 'produto na referência' });
      await ref.evaluate('document.querySelector("[data-act=psopen][data-k=p]").click()');
      await ref.waitFor('!!document.querySelector(".drawer")', { label: 'drawer de edição da referência' });
      await settle(1500);
      await ref.evaluate(`(() => { const els = [...document.querySelectorAll(".drawer *")].filter((e) => e.scrollHeight > e.clientHeight + 20 && getComputedStyle(e).overflowY !== "visible"); const target = els.at(-1); if (target) target.scrollTop = target.scrollHeight; })()`);
      await settle(250);
      await crossShot(ref, `reference-cross-selling-${label}.png`);
    } finally { await ref.close(); }

    const { page, state, unmatched } = await openProducts(viewport, { items: [PRODUCT, SERVICE, CANDIDATE, INACTIVE_CANDIDATE] });
    try {
      state.delayNextCrossSellListMs = 350;
      await page.click('button', '🔗 Cross-sell', { exact: false });
      await page.waitFor(`!!${DRAWER} && document.querySelector("#prd-crosssell-title")`, { label: 'seção Cross-selling no drawer' });
      await page.waitFor('document.querySelector(".prd-product-cross-sell [role=status]")?.textContent.includes("Carregando sugestões")', { label: 'estado carregando' });
      await page.waitFor(`document.querySelector(".prd-product-cross-sell").textContent.includes("Serviço Sintético Existente")`, { label: 'sugestão existente carregada' });
      await settle(450);
      await page.evaluate(`(() => { const d = document.querySelector(".prd-drawer-b"); if (d) d.scrollTop = d.scrollHeight; })()`);
      await settle(250);
      await crossShot(page, `local-cross-selling-${label}.png`);
      const rect = await drawerRect(page);
      const overflow = await page.evaluate('document.documentElement.scrollWidth > window.innerWidth');
      const focus = await page.evaluate('document.activeElement?.getAttribute("aria-label") || document.activeElement?.tagName');
      crossResults[`layout-${label}`] = { viewport, drawer: rect, documentOverflow: overflow, initialFocus: focus, pageErrors: [...page.pageErrors], unmatchedApi: [...unmatched] };
      assert.ok(rect.scrollW <= rect.clientW + 1, `drawer sem overflow horizontal em ${label}: ${JSON.stringify(rect)}`);
      assert.equal(overflow, false, `documento sem overflow em ${label}`);
      assert.match(await page.text('.prd-product-cross-sell'), /A sugestão não altera preço, pedido ou oferta automaticamente/);
      assert.match(await page.text('.prd-product-cross-sell'), /Serviço Sintético Existente/);

      if (label === 'desktop') {
        await page.setFieldByLabel('Buscar produto ou serviço ativo por nome ou SKU', 'Candidato', { within: '.prd-product-cross-sell' });
        await page.waitFor('document.querySelector(".prd-results")?.textContent.includes("Produto Sintético Candidato")', { label: 'resultado ativo de busca' });
        const candidateNames = await page.evaluate('[...document.querySelectorAll(".prd-results .prd-strong")].map((n) => n.textContent.trim())');
        assert.deepEqual(candidateNames, ['Produto Sintético Candidato'], 'busca exclui o item relacionado e inativo');
        await page.click('button', '+ Adicionar', { within: '.prd-product-cross-sell' });
        await page.waitFor('document.querySelector(".prd-product-cross-sell .prd-list")?.textContent.includes("Produto Sintético Candidato")', { label: 'novo vínculo carregado' });
        assert.equal(state.crossSelling.length, 2, 'vínculo direcionado adicionado');
        await page.click('button', 'Remover', { within: '.prd-product-cross-sell' });
        await page.waitFor('document.querySelector(".prd-product-cross-sell .prd-list")?.textContent.includes("Produto Sintético Candidato") && !document.querySelector(".prd-product-cross-sell .prd-list").textContent.includes("Serviço Sintético Existente")', { label: 'vínculo removido' });
        assert.equal(state.crossSelling.length, 1, 'vínculo removido');
        await page.click('button', 'Remover', { within: '.prd-product-cross-sell' });
        await page.waitFor('document.querySelector(".prd-product-cross-sell").textContent.includes("Nenhuma sugestão de cross-selling vinculada")', { label: 'estado vazio após remover último vínculo' });
        assert.equal(state.crossSelling.length, 0, 'estado vazio após remoção do último vínculo');

        await page.setFieldByLabel('Buscar produto ou serviço ativo por nome ou SKU', 'Candidato', { within: '.prd-product-cross-sell' });
        await page.waitFor('document.querySelector(".prd-results")?.textContent.includes("Produto Sintético Candidato")', { label: 'buscar novamente para persistir o vínculo' });
        await page.click('button', '+ Adicionar', { within: '.prd-product-cross-sell' });
        await page.waitFor('document.querySelector(".prd-product-cross-sell .prd-list")?.textContent.includes("Produto Sintético Candidato")', { label: 'vínculo final criado' });

        // Teclado nativo mantém foco dentro do diálogo e Escape devolve o foco ao gatilho.
        await page.evaluate('document.querySelector(".prd-product-cross-sell input[type=search]").focus()');
        assert.equal(await page.evaluate('document.activeElement?.type'), 'search', 'busca recebe foco por teclado');
        await page.setFieldByLabel('Descrição', 'Descrição atualizada após editar sugestão', { within: '.prd-drawer' });
        await page.click('button', 'Atualizar', { within: '.prd-drawer' });
        await page.waitFor(`!${DRAWER} && document.body.textContent.includes("Produto atualizado")`, { label: 'salvar produto com vínculos' });
        await page.evaluate(`(() => { const b = [...document.querySelectorAll("button")].find((x) => x.textContent.includes("Cross-sell")); b?.focus(); b?.click(); })()`);
        await page.waitFor(`!!${DRAWER} && document.querySelector(".prd-product-cross-sell").textContent.includes("Produto Sintético Candidato")`, { label: 'reabertura com vínculo persistido' });
        assert.ok(!((await page.text('.prd-product-cross-sell')) || '').includes('Serviço Sintético Existente'));
        await page.evaluate('document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))');
        await page.waitFor(`!${DRAWER}`, { label: 'Escape fecha drawer de cross-selling' });
        assert.equal(await page.evaluate('document.activeElement?.textContent.trim()'), '🔗 Cross-sell', 'foco retorna ao botão que abriu o drawer');
        crossResults['desktop-flow'] = {
          search: candidateNames,
          linksAfterAddAndRemoval: state.crossSelling.map((cs) => cs.targetProductId),
          reloadAfterSave: 'Produto Sintético Candidato',
          keyboard: 'focus on search, Escape closes drawer and restores trigger focus',
          loading: 'delayed read displays loading status before linked item',
          empty: 'removing the last link displays the empty state',
          requests: page.requests.filter((r) => r.path.includes('/cross-selling')),
          pageErrors: [...page.pageErrors], unmatchedApi: [...unmatched],
        };
      }
      assert.deepEqual(page.pageErrors, [], `sem erros JS em ${label}`);
      assert.deepEqual(unmatched, [], `todas as rotas UI mockadas em ${label}`);
    } finally { await page.close(); }
  }

  const retry = await openProducts(DESKTOP, { items: [PRODUCT, SERVICE, CANDIDATE, INACTIVE_CANDIDATE] });
  try {
    retry.state.failNextCrossSellList = 1;
    await retry.page.click('button', '🔗 Cross-sell', { exact: false });
    await retry.page.waitFor('document.querySelector(".prd-product-cross-sell [role=alert]")?.textContent.includes("Falha ao carregar")', { label: 'erro de leitura' });
    await retry.page.click('button', 'Tentar novamente', { within: '.prd-product-cross-sell' });
    await retry.page.waitFor('document.querySelector(".prd-product-cross-sell").textContent.includes("Serviço Sintético Existente")', { label: 'retry carrega vínculo' });
    crossResults['error-retry'] = { attempts: 2, linkLoaded: true, pageErrors: [...retry.page.pageErrors], unmatchedApi: [...retry.unmatched] };
    assert.deepEqual(retry.page.pageErrors, []);
    assert.deepEqual(retry.unmatched, []);
  } finally { await retry.page.close(); }

  const afterHash = createHash('sha256').update(await readFile(MOCKUP)).digest('hex');
  assert.equal(afterHash, MOCKUP_SHA256, 'mockup não foi alterado');
  crossResults.mockupSha256 = afterHash;
});

test('desktop: indicadores, cadastro lateral, rótulo Valor Padrão, família dependente e criação', async () => {
  const { page, state, unmatched } = await openProducts(DESKTOP);
  try {
    const kpis = await page.evaluate(`[...document.querySelectorAll(".prd-kpi")].map((k) => k.textContent.trim())`);
    assert.ok(kpis.some((k) => k.startsWith('Produtos ativos')), 'indicador de produtos ativos (PRD-01)');
    assert.ok(kpis.some((k) => k.startsWith('Estoque baixo')), 'indicador de estoque baixo (PRD-01)');
    assert.ok(!(await page.bodyText()).includes('Preço Padrão'), 'rótulo antigo "Preço Padrão" não deve aparecer');

    await shot(page, 'desktop-products-list.png');
    await page.click('button', '+ Novo Produto');
    await page.waitFor(`!!${DRAWER}`, { label: 'cadastro lateral aberto' });
    assert.equal(await page.evaluate(`${DRAWER}.getAttribute("role")`), 'dialog');
    assert.equal(await page.evaluate(`${DRAWER}.getAttribute("aria-labelledby")`), 'prd-drawer-title');
    assert.equal(await page.evaluate('document.getElementById("prd-drawer-title").textContent.trim()'), 'Novo produto');
    assert.equal(await page.evaluate('document.querySelector(".prd-drawer .prd-photo button")'), null, 'o formulário não expõe controle de foto sem suporte no contrato local');
    assert.match(await page.text('#prd-drawer-photo-note'), /Anexe arquivos depois de salvar/);
    assert.equal(await page.valueByLabel('Valor Padrão (R$)', { within: '.prd-drawer' }) !== null, true, 'campo Valor Padrão (R$) presente');
    assert.equal(await page.valueByLabel('SKU', { within: '.prd-drawer' }), '', 'SKU não deve ser preenchido automaticamente');
    assert.equal(await page.evaluate('document.activeElement && document.activeElement.closest("label")?.textContent.trim().startsWith("Nome")'), true, 'foco inicial no campo Nome');
    const famBefore = await page.evaluate(`[...document.querySelectorAll(".prd-drawer select")].find((s) => s.closest("label").textContent.trim().startsWith("Família")).disabled`);
    assert.equal(famBefore, true, 'família desabilitada sem categoria');
    await settle(300); // a animação de entrada desloca o painel 30 px; medir só depois dela
    await shot(page, 'desktop-products-new-drawer.png');
    const rect = await drawerRect(page);
    results['desktop-new-drawer'] = { ...rect, viewportWidth: 1440 };
    assert.ok(Math.abs(rect.right - 1440) < 2 && Math.abs(rect.width - 760) < 2, `drawer lateral de 760 px ancorado à direita (${JSON.stringify(rect)})`);

    await page.setFieldByLabel('Categoria *', CATEGORY_A.id, { within: '.prd-drawer' });
    const famOpts = await page.evaluate(`[...document.querySelectorAll(".prd-drawer select")].find((s) => s.closest("label").textContent.trim().startsWith("Família")).options.length`);
    assert.ok(famOpts >= 2, 'família da categoria escolhida disponível');
    const famHasOther = await page.evaluate(`[...document.querySelectorAll(".prd-drawer select")].find((s) => s.closest("label").textContent.trim().startsWith("Família")).textContent.includes("${FAMILY_B.name}")`);
    assert.equal(famHasOther, false, 'família de outra categoria não aparece');
    await page.setFieldByLabel('Família *', FAMILY_A.id, { within: '.prd-drawer' });
    await page.setFieldByLabel('SKU *', 'SKU-DR-NEW', { within: '.prd-drawer' });
    await page.setFieldByLabel('Nome *', 'Produto Sintético Novo', { within: '.prd-drawer' });
    await page.setFieldByLabel('Valor Padrão (R$)', '123.45', { within: '.prd-drawer' });
    await page.click('button', 'Criar', { within: '.prd-drawer' });
    await until(() => writes(page, 'POST').length === 1, 'gravação de criação');
    await until(async () => (await page.bodyText()).includes('Produto criado'), 'mensagem de criação');
    const post = writes(page, 'POST')[0];
    assert.equal(post.body.type, 'product');
    assert.equal(post.body.sku, 'SKU-DR-NEW');
    assert.equal(post.body.categoryId, CATEGORY_A.id);
    assert.equal(post.body.familyId, FAMILY_A.id);
    assert.equal(post.body.defaultValueCents, 12345, 'R$ 123,45 vira 12345 centavos, uma vez');
    await until(async () => (await page.bodyText()).includes('R$ 123.45'), 'Valor Padrão aparece após recarregar a lista');
    assert.ok((await page.bodyText()).includes('R$ 123.45'), 'lista mostra o Valor Padrão gravado');
    await until(async () => !(await page.evaluate(`!!${DRAWER}`)), 'fechamento do cadastro após criar');
    await settle(300);
    assert.equal(await bannerText(page), 'Produto criado', 'mensagem de sucesso permanece após a recarga da lista');
    await page.evaluate(`[...document.querySelectorAll(".prd-banner-success button")].find((b) => b.textContent.trim() === "✕").click()`);
    assert.equal(await bannerText(page), null, 'mensagem some ao ser fechada');
    assert.equal(await page.evaluate('document.activeElement && document.activeElement.textContent.includes("Novo Produto")'), true, 'foco volta ao botão de origem após criar');
    assert.deepEqual(page.pageErrors, [], 'sem erros JS');
    assert.deepEqual(unmatched, [], 'sem chamadas de API sem fixture');
    assert.equal(state.items.length, 3);
    results['desktop-create'] = { post: post.body, pageErrors: page.pageErrors, unmatchedApi: unmatched };
  } finally {
    await page.close();
  }
});

test('SKU duplicado mantém o cadastro aberto e permite correção', async () => {
  const { page, unmatched } = await openProducts(DESKTOP);
  try {
    await page.click('button', '+ Novo Produto');
    await page.waitFor(`!!${DRAWER}`, { label: 'cadastro aberto' });
    await page.setFieldByLabel('Categoria *', CATEGORY_A.id, { within: '.prd-drawer' });
    await page.setFieldByLabel('Família *', FAMILY_A.id, { within: '.prd-drawer' });
    await page.setFieldByLabel('SKU *', 'SKU-DR-TAKEN', { within: '.prd-drawer' });
    await page.setFieldByLabel('Nome *', 'Produto Sintético Duplicado', { within: '.prd-drawer' });
    await page.click('button', 'Criar', { within: '.prd-drawer' });
    await until(async () => (await page.bodyText()).includes('Este SKU já existe nesta organização.'), 'erro recuperável de SKU duplicado');
    assert.equal(await page.evaluate(`!!${DRAWER}`), true, 'cadastro continua aberto após 409');
    assert.equal(await page.evaluate('document.activeElement === document.querySelector(".prd-drawer input")'), true, 'foco retorna ao SKU para correção');
    assert.equal(writes(page, 'POST').length, 1, 'somente uma tentativa de criação');
    assert.deepEqual(unmatched, []);
    await page.setFieldByLabel('SKU *', 'SKU-DR-TAKEN-2', { within: '.prd-drawer' });
    assert.equal(await page.valueByLabel('SKU *', { within: '.prd-drawer' }), 'SKU-DR-TAKEN-2', 'campo permanece editável para nova tentativa');
    assert.deepEqual(page.pageErrors, []);
  } finally {
    await page.close();
  }
});

test('desktop: Escape e ✕ fecham o cadastro sem gravar; edição preserva categoria e família e grava centavos', async () => {
  const { page, unmatched } = await openProducts(DESKTOP);
  try {
    await page.click('button', '+ Novo Produto');
    await page.waitFor(`!!${DRAWER}`, { label: 'cadastro aberto' });
    await page.evaluate('document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))');
    await until(async () => !(await page.evaluate(`!!${DRAWER}`)), 'Escape fecha');
    await page.click('button', '+ Novo Produto');
    await page.waitFor(`!!${DRAWER}`, { label: 'cadastro reaberto' });
    await page.click('button', '✕', { within: '.prd-drawer-h' });
    await until(async () => !(await page.evaluate(`!!${DRAWER}`)), '✕ fecha');
    assert.equal(writes(page, 'POST').length, 0, 'fechar não grava');

    await page.click('button', '✎ Editar', { exact: false });
    await page.waitFor(`!!${DRAWER}`, { label: 'cadastro de edição' });
    assert.equal(await page.evaluate('document.getElementById("prd-drawer-title").textContent.trim()'), 'Editar produto');
    assert.equal(await page.valueByLabel('Valor Padrão (R$)', { within: '.prd-drawer' }), '123.45', 'edição mostra R$ 123,45');
    assert.equal(await page.valueByLabel('Categoria *', { within: '.prd-drawer' }), CATEGORY_A.id);
    assert.equal(await page.valueByLabel('Família *', { within: '.prd-drawer' }), FAMILY_A.id);
    assert.equal(await page.evaluate(`[...document.querySelectorAll(".prd-drawer select")].find((s) => s.closest("label").textContent.trim().startsWith("Categoria")).disabled`), false, 'categoria segue editável na edição');
    await settle(300);
    await shot(page, 'desktop-products-edit-drawer.png');
    await page.setFieldByLabel('Valor Padrão (R$)', '0.29', { within: '.prd-drawer' });
    await page.setFieldByLabel('Categoria *', CATEGORY_B.id, { within: '.prd-drawer' });
    await page.setFieldByLabel('Família *', FAMILY_B.id, { within: '.prd-drawer' });
    await page.setFieldByLabel('SKU *', 'SKU-DR-002', { within: '.prd-drawer' });
    await page.click('button', 'Atualizar', { within: '.prd-drawer' });
    await until(() => writes(page, 'PUT').length === 1, 'gravação de edição');
    await until(async () => (await page.bodyText()).includes('Produto atualizado'), 'mensagem de edição');
    const put = writes(page, 'PUT')[0];
    assert.equal(put.path, '/api/products/prod-dr-1');
    assert.equal(put.body.defaultValueCents, 29, 'R$ 0,29 vira 29 centavos, sem resíduo');
    assert.equal(put.body.categoryId, CATEGORY_B.id);
    assert.equal(put.body.familyId, FAMILY_B.id);
    assert.equal(put.body.sku, 'SKU-DR-002');
    assert.deepEqual(page.pageErrors, []);
    assert.deepEqual(unmatched, []);
    results['desktop-edit'] = { put: put.body, pageErrors: page.pageErrors, unmatchedApi: unmatched };
  } finally {
    await page.close();
  }
});

test('desktop: serviço usa o mesmo cadastro lateral, com capacidade e sem estoque', async () => {
  const { page, unmatched } = await openProducts(DESKTOP);
  try {
    await page.click('button', '🛠️ Serviços', { exact: false });
    await page.waitFor('[...document.querySelectorAll("button")].some((b) => b.textContent.trim() === "+ Novo Serviço")', { label: 'Novo Serviço' });
    await page.click('button', '+ Novo Serviço');
    await page.waitFor(`!!${DRAWER}`, { label: 'cadastro de serviço' });
    assert.equal(await page.evaluate('document.getElementById("prd-drawer-title").textContent.trim()'), 'Novo serviço');
    const labels = await page.evaluate(`[...document.querySelectorAll(".prd-drawer label")].map((l) => l.textContent.trim())`);
    assert.ok(labels.some((l) => l.startsWith('Posição de estoque (vagas)')), 'posição de vagas do serviço (PRD-07) quando ligada');
    assert.ok(!labels.some((l) => l.startsWith('Estoque')), 'serviço não mostra estoque de unidades');
    assert.ok(labels.some((l) => l.startsWith('Valor Padrão (R$)')), 'Valor Padrão no serviço (MK-90)');
    await shot(page, 'desktop-services-new-drawer.png');
    await page.setFieldByLabel('Categoria *', CATEGORY_B.id, { within: '.prd-drawer' });
    await page.setFieldByLabel('Família *', FAMILY_B.id, { within: '.prd-drawer' });
    await page.setFieldByLabel('Nome *', 'Serviço Sintético Novo', { within: '.prd-drawer' });
    await page.setFieldByLabel('Valor Padrão (R$)', '89.90', { within: '.prd-drawer' });
    // Ilimitado é escolha explícita (F-02/F-03): só ela grava null; campo em branco não é enviado.
    await page.setFieldByLabel('Posição de estoque (vagas)', 'unlimited', { within: '.prd-drawer' });
    await page.click('button', 'Criar', { within: '.prd-drawer' });
    await until(() => writes(page, 'POST').length === 1, 'gravação do serviço');
    const post = writes(page, 'POST')[0];
    assert.equal(post.body.type, 'service');
    assert.equal(post.body.defaultValueCents, 8990);
    assert.equal(post.body.capacityUnits, null, 'Ilimitado grava null');
    await until(async () => (await page.bodyText()).includes('Produto criado'), 'mensagem');
    assert.deepEqual(page.pageErrors, []);
    assert.deepEqual(unmatched, []);
    results['desktop-service-create'] = { post: post.body, pageErrors: page.pageErrors, unmatchedApi: unmatched };
  } finally {
    await page.close();
  }
});

test('mobile 390×844: cadastro ocupa a largura, sem overflow e com ações visíveis', async () => {
  const { page, unmatched } = await openProducts(MOBILE);
  try {
    await shot(page, 'mobile-products-list.png');
    await page.click('button', '+ Novo Produto');
    await page.waitFor(`!!${DRAWER}`, { label: 'cadastro lateral mobile' });
    await settle(300);
    await shot(page, 'mobile-products-new-drawer.png');
    const rect = await drawerRect(page);
    assert.ok(rect.width <= 390.5 && rect.left >= -0.5, `drawer ocupa a largura do celular (${JSON.stringify(rect)})`);
    assert.ok(rect.scrollW <= rect.clientW + 1, 'sem rolagem horizontal dentro do cadastro');
    const docOverflow = await page.evaluate('document.documentElement.scrollWidth > window.innerWidth');
    const btns = await buttonsInViewport(page, ['Criar', 'Cancelar']);
    assert.equal(btns.length, 2);
    assert.ok(btns.every((b) => b.visible && b.inViewport), `Criar e Cancelar visíveis (${JSON.stringify(btns)})`);
    await page.evaluate(`(() => { const sc = [...document.querySelectorAll(".prd-drawer-b")][0]; if (sc) sc.scrollTop = sc.scrollHeight; })()`);
    await settle(200);
    await shot(page, 'mobile-products-new-drawer-bottom.png');
    results['mobile-new-drawer'] = { drawer: rect, docOverflow, buttons: btns, pageErrors: page.pageErrors, unmatchedApi: unmatched };
    assert.deepEqual(page.pageErrors, []);
    assert.deepEqual(unmatched, []);
    await page.evaluate('document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))');
    await until(async () => !(await page.evaluate(`!!${DRAWER}`)), 'Escape no mobile');
  } finally {
    await page.close();
  }
});
