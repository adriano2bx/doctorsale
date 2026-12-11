// Revisão visual de Produtos e Serviços: captura o formulário de criação/edição do frontend/dist atual
// e do mockup de referência (somente leitura) em 1440×900 e 390×844, com dados sintéticos.
// API do app mockada pelo harness CDP: qualquer chamada /api/* sem fixture é registrada e reprova o teste.
// O mockup é aberto por file:// e não é modificado; o SHA256 é conferido antes e depois.
// Capturas no pacote novo artifacts/qa/products-module-prd-fix-20261209/screenshots/visual-review/.
// Requer frontend/dist construído ("npm run build" em frontend/). Não usa backend, banco ou rede externa.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import { assertDistBuilt, launchChrome, openPage, serveDist } from './ui-harness.mjs';

const MOCKUP = fileURLToPath(new URL('../../docs/references/DoctorSale_v2.6.1.html', import.meta.url));
const MOCKUP_SHA256 = 'beaf9f87514b13b221b534886a4855c9add21095c18bf81a8abf5027dc0351de';
const OUT = fileURLToPath(new URL('../../artifacts/qa/products-module-prd-fix-20261209/screenshots/visual-review-r2/', import.meta.url));
const DESKTOP = { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false };
const MOBILE = { width: 390, height: 844, deviceScaleFactor: 1, mobile: true };

const ok = (json) => ({ status: 200, json });
const created = (json) => ({ status: 201, json });
const TS = '2026-12-09T12:00:00Z';

const ME = {
  user: { id: 'u-visual-review', name: 'QA Sintético', profile: { id: 'p-visual-review', name: 'Coordenação', isMaster: true } },
  conversationView: 'none',
  org: { id: 'org-visual-review', name: 'Organização Sintética', slug: 'org-visual-review', orgType: 'saude' },
  permissions: ['products.view', 'products.create', 'products.edit', 'products.inactivate', 'products.stock.view', 'products.stock.adjust', 'products.categories.manage', 'products.payment.manage', 'products.discount.manage'],
  features: { simulatedChannel: false },
  scope: { channels: [], queues: [] },
};

const CATEGORY_A = { id: 'cat-vr-a', name: 'Categoria Sintética A', description: '', active: true, createdAt: TS };
const CATEGORY_B = { id: 'cat-vr-b', name: 'Categoria Sintética B', description: '', active: true, createdAt: TS };
const FAMILY_A = { id: 'fam-vr-a', categoryId: CATEGORY_A.id, name: 'Família Sintética A1', description: '', active: true, createdAt: TS };
const FAMILY_B = { id: 'fam-vr-b', categoryId: CATEGORY_B.id, name: 'Família Sintética B1', description: '', active: true, createdAt: TS };

const PRODUCT = {
  id: 'prod-vr-1', type: 'product', name: 'Produto Sintético Visual', sku: 'SKU-VR-001', description: 'Descrição sintética para revisão visual.',
  categoryId: CATEGORY_A.id, familyId: FAMILY_A.id, defaultValueCents: 12345, stockUnits: 12, stockLowThreshold: 5, active: true, createdAt: TS,
};
const SERVICE = {
  id: 'serv-vr-1', type: 'service', name: 'Serviço Sintético Visual', sku: 'SRV-VR-001', description: 'Serviço sintético para revisão visual.',
  categoryId: CATEGORY_B.id, familyId: FAMILY_B.id, defaultValueCents: 8900, capacityUnits: null, active: true, createdAt: TS,
};
const PAYMENT_RULE = {
  id: 'pay-vr-1', name: 'Regra Sintética de Cartão', method: 'credit_card', minValueCents: 1000, maxValueCents: 500000,
  parcelsMin: 1, parcelsMax: 6, parcelMinValueCents: 1000, ratePercent: 2, monthlyInterestPercent: 1.5, isDefault: true, active: true, createdAt: TS,
};
const DISCOUNT_POLICY = {
  id: 'disc-vr-1', name: 'Política Sintética de Desconto', description: 'Amostra sintética', priority: 1, criteria: 'value_range',
  discountType: 'percent', discountAmount: 5, applyRule: 'max_only', active: true,
};

let chrome;
let dist;
const measurements = {};
const consoleLog = {};

before(async () => {
  assertDistBuilt();
  await mkdir(OUT, { recursive: true });
  dist = await serveDist();
  chrome = await launchChrome();
});

after(async () => {
  await chrome?.close();
  await dist?.close();
  await writeFile(path.join(OUT, 'measurements.json'), JSON.stringify(measurements, null, 2) + '\n');
  await writeFile(path.join(OUT, 'console-log.json'), JSON.stringify(consoleLog, null, 2) + '\n');
});

async function sha256File(file) {
  return createHash('sha256').update(await readFile(file)).digest('hex');
}

async function setViewport(page, metrics) {
  await page.cdp.send('Emulation.setDeviceMetricsOverride', metrics);
  await new Promise((r) => setTimeout(r, 250));
}

/** Espera a animação de abertura de painéis e toasts do mockup terminar antes de capturar. */
function settle(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function shot(page, name) {
  const { data } = await page.cdp.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  await writeFile(path.join(OUT, name), Buffer.from(data, 'base64'));
}

/** Métricas de layout: overflow horizontal, elementos visíveis além da largura, e botões principais. */
async function layoutMetrics(page, buttonTexts) {
  return page.evaluate(`(() => {
    const vw = window.innerWidth;
    const de = document.documentElement;
    const overflowing = [...document.querySelectorAll('body *')].filter((e) => {
      const r = e.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && r.right > vw + 1;
    });
    const want = ${JSON.stringify(buttonTexts)};
    const buttons = [...document.querySelectorAll('button')]
      .map((b) => ({ text: b.textContent.replace(/\\s+/g, ' ').trim(), rect: b.getBoundingClientRect() }))
      .filter((b) => want.includes(b.text))
      .map((b) => ({ text: b.text, left: Math.round(b.rect.left), right: Math.round(b.rect.right), top: Math.round(b.rect.top), width: Math.round(b.rect.width), height: Math.round(b.rect.height), inViewportX: b.rect.left >= 0 && b.rect.right <= vw + 1 }));
    return {
      viewportWidth: vw,
      viewportHeight: window.innerHeight,
      scrollWidth: de.scrollWidth,
      horizontalOverflow: de.scrollWidth > vw,
      overflowingElementCount: overflowing.length,
      overflowingSample: overflowing.slice(0, 5).map((e) => e.tagName.toLowerCase() + '.' + String(e.className).slice(0, 60)),
      buttons,
    };
  })()`);
}

/** Textos de rótulos visíveis dentro do formulário aberto (para comparar conteúdo). */
async function formLabels(page, scopeExpr) {
  return page.evaluate(`(() => {
    const scope = ${scopeExpr};
    if (!scope) return null;
    return [...scope.querySelectorAll('label, .lbl')].map((l) => l.textContent.replace(/\\s+/g, ' ').trim()).filter(Boolean);
  })()`);
}

/** Rola o contêiner de rolagem do formulário até o fim (para capturar o rodapé no mobile). */
async function scrollFormToEnd(page, scopeExpr) {
  await page.evaluate(`(() => {
    const scope = ${scopeExpr};
    if (!scope) return false;
    const sc = [scope, ...scope.querySelectorAll('*')].find((e) => {
      const s = getComputedStyle(e);
      return (s.overflowY === 'auto' || s.overflowY === 'scroll') && e.scrollHeight > e.clientHeight + 2;
    });
    if (sc) sc.scrollTop = sc.scrollHeight;
    window.scrollTo(0, document.documentElement.scrollHeight);
    return true;
  })()`);
  await new Promise((r) => setTimeout(r, 200));
}

/** Abre o app em uma página com API mockada. Dados sintéticos apenas. Registra chamadas sem fixture. */
async function openApp(viewport, { products = [PRODUCT], services = [SERVICE] } = {}) {
  const unmatched = [];
  const state = { products: [...products, ...services] };
  const page = await openPage(chrome, async (req) => {
    const { method, path: p } = req;
    if (method === 'GET' && p === '/api/me') return ok(ME);
    if (method === 'GET' && p === '/api/products') return ok({ items: state.products });
    if (method === 'GET' && p === '/api/products/categories') return ok({ items: [CATEGORY_A, CATEGORY_B] });
    if (method === 'GET' && p === '/api/products/families') return ok({ items: [FAMILY_A, FAMILY_B] });
    if (method === 'GET' && p === '/api/products/payment-rules') return ok({ items: [PAYMENT_RULE] });
    if (method === 'GET' && p === '/api/products/discount-policies') return ok({ items: [DISCOUNT_POLICY] });
    if (method === 'GET' && p === `/api/products/${PRODUCT.id}/cross-selling`) return ok({ items: [] });
    if (method === 'GET' && p === '/api/conversations') return ok({ items: [], total: 0 });
    // Sem configuração de estoque: estado já usado por esta revisão visual (colunas e campos de estoque ocultos).
    if (method === 'GET' && p === '/api/products/stock-settings') return { status: 404, json: { error: { code: 'fixture_no_stock_settings', message: 'Configuração sintética ausente' } } };
    if (method === 'POST' && p === '/api/products') return created({ id: 'prod-vr-new', ...req.body, active: true, createdAt: TS });
    if (method === 'PUT' && p.startsWith('/api/products/')) return ok({ ...req.body, id: p.split('/').pop(), active: true });
    unmatched.push(`${method} ${p}`);
    return { status: 404, json: { error: { code: 'fixture_not_found', message: 'Fixture sintética ausente' } } };
  });
  await setViewport(page, viewport);
  await page.goto(`${dist.url}/`);
  await page.waitFor('[...document.querySelectorAll(".nav")].some((b) => b.textContent.includes("Produtos e Serviços"))', { label: 'menu Produtos e Serviços' });
  await page.click('.nav', 'Produtos e Serviços', { exact: false });
  await page.waitFor('[...document.querySelectorAll("button")].some((b) => b.textContent.trim() === "+ Novo Produto")', { label: 'botão Novo Produto' });
  return { page, unmatched };
}

const APP_FORM = `document.querySelector('.prd-drawer[role="dialog"][aria-modal="true"]')`;

test('app (frontend/dist): abas Produtos, Serviços, Categorias, Pagamento, Descontos e Simulador + Cross-sell, desktop e mobile', async () => {
  for (const [size, viewport] of [['desktop', DESKTOP], ['mobile', MOBILE]]) {
    const { page, unmatched } = await openApp(viewport);
    try {
      for (const [key, label] of [
        ['products', '📦 Produtos'], ['services', '🛠️ Serviços'], ['categories', '📂 Categorias'],
        ['payment', '💳 Pagamento'], ['discount', '🏷️ Descontos'], ['simulator', '📊 Simulador'],
      ]) {
        if (key !== 'products') await page.click('button', label, { exact: false });
        await settle(120);
        await shot(page, `app-tab-${key}-${size}.png`);
        const metrics = await layoutMetrics(page, []);
        measurements[`app-tab-${key}-${size}`] = { metrics, pageErrors: page.pageErrors, unmatchedApi: unmatched };
        assert.deepEqual(page.pageErrors, [], `erros JS na aba ${key} (${size})`);
      }
      await page.click('button', '📦 Produtos', { exact: false });
      await page.click('button', '🔗 Cross-sell', { exact: false });
      await page.waitFor('!!document.querySelector(".prd-modal[role=dialog][aria-modal=true]")', { label: 'diálogo Cross-sell' });
      await shot(page, `app-cross-sell-${size}.png`);
      assert.deepEqual(page.pageErrors, [], `erros JS no Cross-sell (${size})`);
      assert.deepEqual(unmatched, [], `chamadas de API sem fixture (${size})`);
    } finally {
      await page.close();
    }
  }
});

test('app (frontend/dist): formulário de criação de produto, 1440×900 e 390×844', async () => {
  for (const [label, viewport] of [['desktop', DESKTOP], ['mobile', MOBILE]]) {
    const { page, unmatched } = await openApp(viewport);
    try {
      await shot(page, `app-products-list-${label}.png`);
      await page.click('button', '+ Novo Produto');
      await page.waitFor(`!!${APP_FORM}`, { label: 'formulário de novo produto' });
      await settle(300);
      await shot(page, `app-products-new-${label}.png`);
      const formM = await layoutMetrics(page, ['Criar', 'Cancelar']);
      const labels = await formLabels(page, APP_FORM);
      if (label === 'mobile') await scrollFormToEnd(page, APP_FORM);
      if (label === 'mobile') await shot(page, 'app-products-new-mobile-bottom.png');
      const formMBottom = label === 'mobile' ? await layoutMetrics(page, ['Criar', 'Cancelar']) : null;
      measurements[`app-products-new-${label}`] = { labels, afterLoad: formM, afterScroll: formMBottom, pageErrors: page.pageErrors, unmatchedApi: unmatched };
      consoleLog[`app-products-new-${label}`] = { pageErrors: page.pageErrors, unmatchedApi: unmatched };
      assert.deepEqual(page.pageErrors, [], `erros JS em ${label}`);
      assert.deepEqual(unmatched, [], `chamadas de API sem fixture em ${label}`);
    } finally {
      await page.close();
    }
  }
});

test('app (frontend/dist): edição de produto e formulário de serviço, 1440×900 e 390×844', async () => {
  for (const [label, viewport] of [['desktop', DESKTOP], ['mobile', MOBILE]]) {
    const { page, unmatched } = await openApp(viewport);
    try {
      await page.click('button', '✎ Editar', { exact: false });
      await page.waitFor(`!!${APP_FORM}`, { label: 'formulário de edição' });
      await settle(300);
      await shot(page, `app-products-edit-${label}.png`);
      const edit = await layoutMetrics(page, ['Atualizar', 'Cancelar']);
      const editLabels = await formLabels(page, APP_FORM);
      measurements[`app-products-edit-${label}`] = { labels: editLabels, metrics: edit, pageErrors: page.pageErrors, unmatchedApi: unmatched };
      consoleLog[`app-products-edit-${label}`] = { pageErrors: page.pageErrors, unmatchedApi: unmatched };
      assert.deepEqual(page.pageErrors, [], `erros JS na edição ${label}`);
      assert.deepEqual(unmatched, [], `chamadas de API sem fixture na edição ${label}`);
    } finally {
      await page.close();
    }
    const svc = await openApp(viewport);
    try {
      await svc.page.click('button', '🛠️ Serviços', { exact: false });
      await svc.page.waitFor('[...document.querySelectorAll("button")].some((b) => b.textContent.trim() === "+ Novo Serviço")', { label: 'botão Novo Serviço' });
      await svc.page.click('button', '+ Novo Serviço');
      await svc.page.waitFor(`!!${APP_FORM}`, { label: 'formulário de novo serviço' });
      await settle(300);
      await shot(svc.page, `app-services-new-${label}.png`);
      const m = await layoutMetrics(svc.page, ['Criar', 'Cancelar']);
      const l = await formLabels(svc.page, APP_FORM);
      measurements[`app-services-new-${label}`] = { labels: l, metrics: m, pageErrors: svc.page.pageErrors, unmatchedApi: svc.unmatched };
      consoleLog[`app-services-new-${label}`] = { pageErrors: svc.page.pageErrors, unmatchedApi: svc.unmatched };
      assert.deepEqual(svc.page.pageErrors, [], `erros JS no serviço ${label}`);
      assert.deepEqual(svc.unmatched, [], `chamadas de API sem fixture no serviço ${label}`);
    } finally {
      await svc.page.close();
    }
  }
});

/** Abre o mockup por file:// (somente leitura) e navega até Produtos e Serviços. */
async function openMockup(viewport) {
  const page = await openPage(chrome, async () => ({ status: 404, json: { error: { code: 'mockup_no_api' } } }));
  await setViewport(page, viewport);
  await page.cdp.send('Page.navigate', { url: pathToFileURL(MOCKUP).href });
  await page.waitFor('document.readyState === "complete" && !!document.querySelector("#view")', { label: 'carregamento do mockup' });
  await page.evaluate('go("produtos")');
  await page.waitFor('!!document.querySelector("[data-act=psnew][data-k=p]")', { label: 'botão Novo produto do mockup' });
  await settle(1500);
  return page;
}

const MOCK_DRAWER = `document.querySelector('.drawer')`;

test('mockup (referência, somente leitura): Produtos e Serviços, 1440×900 e 390×844', async () => {
  const before = await sha256File(MOCKUP);
  assert.equal(before, MOCKUP_SHA256, 'SHA256 do mockup antes da revisão');
  for (const [label, viewport] of [['desktop', DESKTOP], ['mobile', MOBILE]]) {
    const page = await openMockup(viewport);
    try {
      await shot(page, `mockup-products-list-${label}.png`);
      await page.evaluate('document.querySelector("[data-act=psnew][data-k=p]").click()');
      await page.waitFor(`!!${MOCK_DRAWER}`, { label: 'drawer de novo produto do mockup' });
      await settle(1500);
      await shot(page, `mockup-products-new-${label}.png`);
      const m = await layoutMetrics(page, ['Cadastrar', 'Cancelar']);
      const l = await formLabels(page, MOCK_DRAWER);
      if (label === 'mobile') await scrollFormToEnd(page, MOCK_DRAWER);
      if (label === 'mobile') await shot(page, 'mockup-products-new-mobile-bottom.png');
      const mb = label === 'mobile' ? await layoutMetrics(page, ['Cadastrar', 'Cancelar']) : null;
      measurements[`mockup-products-new-${label}`] = { labels: l, metrics: m, afterScroll: mb, pageErrors: page.pageErrors, unmatchedApi: [] };
      consoleLog[`mockup-products-new-${label}`] = { pageErrors: page.pageErrors };
    } finally {
      await page.close();
    }
  }
  {
    const page = await openMockup(DESKTOP);
    try {
      await page.evaluate('document.querySelector("[data-act=psopen][data-k=p]").click()');
      await page.waitFor(`!!${MOCK_DRAWER}`, { label: 'drawer de edição do mockup' });
      await settle(1500);
      await shot(page, 'mockup-products-edit-desktop.png');
      measurements['mockup-products-edit-desktop'] = { labels: await formLabels(page, MOCK_DRAWER), metrics: await layoutMetrics(page, ['Salvar alterações', 'Cancelar']), pageErrors: page.pageErrors };
      consoleLog['mockup-products-edit-desktop'] = { pageErrors: page.pageErrors };
    } finally {
      await page.close();
    }
  }
  {
    const page = await openMockup(DESKTOP);
    try {
      await page.evaluate('document.querySelector(\'[data-act=pstab][data-v=serv]\').click()');
      await page.waitFor('!!document.querySelector("[data-act=psnew][data-k=s]")', { label: 'botão Novo serviço do mockup' });
      await page.evaluate('document.querySelector("[data-act=psnew][data-k=s]").click()');
      await page.waitFor(`!!${MOCK_DRAWER}`, { label: 'drawer de novo serviço do mockup' });
      await settle(1500);
      await shot(page, 'mockup-services-new-desktop.png');
      measurements['mockup-services-new-desktop'] = { labels: await formLabels(page, MOCK_DRAWER), metrics: await layoutMetrics(page, ['Cadastrar', 'Cancelar']), pageErrors: page.pageErrors };
      consoleLog['mockup-services-new-desktop'] = { pageErrors: page.pageErrors };
    } finally {
      await page.close();
    }
  }
  const after = await sha256File(MOCKUP);
  assert.equal(after, MOCKUP_SHA256, 'SHA256 do mockup depois da revisão');
  measurements.mockupSha256 = { before, after };
});
