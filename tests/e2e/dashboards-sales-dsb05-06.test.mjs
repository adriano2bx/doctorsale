// DSB-05/06 · Dashboard Business · aba Vendas (indicadores de oportunidades e ranking de fechamentos por agente).
// UI real no Chrome headless via harness CDP, com /api/* respondido por fixtures SINTÉTICOS em memória.
// Não usa backend, banco, dados reais, credenciais ou rede externa. Requer frontend/dist construído.
// Evidência (PNG) gravada em artifacts/qa/dashboards-sales-dsb05-06-20261210/screenshots/ (sobrescrevível por DSB0506_EVIDENCE_DIR).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertDistBuilt, launchChrome, openPage, serveDist } from './ui-harness.mjs';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const EVIDENCE = path.resolve(process.env.DSB0506_EVIDENCE_DIR ?? path.join(ROOT, 'artifacts/qa/dashboards-sales-dsb05-06-20261210'));
const FROM = '2026-12-01T00:00:00.000Z';
const TO = '2027-01-01T00:00:00.000Z';
const LST_REASON = 'Indisponível: o vínculo flow → Lista Inteligente (LST-11) não existe no modelo nem no runtime local. Esta parte do DSB-05 permanece em aberto; não é zero.';
const TOTAL_AGENTS = 27;
const pad = (n) => String(n).padStart(2, '0');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const ME_BASE = {
  user: { id: 'u-dsb0506-ui', name: 'QA Sintético', profile: { id: 'p-dsb0506-ui', name: 'Vendas', isMaster: false } },
  conversationView: 'all',
  org: { id: 'org-dsb0506-ui', name: 'Organização Sintética', slug: 'org-dsb0506-ui', orgType: 'negocios' },
  features: { simulatedChannel: false },
  scope: {
    channels: [{ id: '00000000-0000-4000-8000-0000000000c1', name: 'Canal Sintético' }],
    queues: [{ id: '00000000-0000-4000-8000-0000000000a1', name: 'Fila Sintética', channelId: '00000000-0000-4000-8000-0000000000c1' }],
  },
};
const PERMS_FULL = ['dashboard.view', 'dashboard.quick.view', 'dashboard.attendance.view', 'dashboard.sales.view', 'conv.view', 'flow.view', 'flow.value.view'];
const PERMS_NO_VALUE = ['dashboard.view', 'dashboard.quick.view', 'dashboard.attendance.view', 'dashboard.sales.view', 'conv.view', 'flow.view'];

// Indicadores sintéticos (mesma forma de GET /api/dashboards/sales).
function salesBody({ withValue = true, empty = false } = {}) {
  if (empty) {
    return {
      period: { from: FROM, to: TO },
      indicators: {
        opportunities: { generated: 0, won: 0, lost: 0, cancelled: 0, lostOrCancelled: 0 },
        ...(withValue ? { revenue: { generatedCents: 0, generatedWithoutValue: 0, closedCents: 0, closedWithoutValue: 0 } } : {}),
        listConversion: { status: 'unavailable', reason: LST_REASON },
        ...(withValue ? { listRevenue: { status: 'unavailable', reason: LST_REASON } } : {}),
      },
      attribution: { wonWithoutActor: 0 },
    };
  }
  return {
    period: { from: FROM, to: TO },
    indicators: {
      opportunities: { generated: 10, won: 6, lost: 1, cancelled: 1, lostOrCancelled: 2 },
      ...(withValue ? { revenue: { generatedCents: 10187701, generatedWithoutValue: 3, closedCents: 206157, closedWithoutValue: 1 } } : {}),
      listConversion: { status: 'unavailable', reason: LST_REASON },
      ...(withValue ? { listRevenue: { status: 'unavailable', reason: LST_REASON } } : {}),
    },
    attribution: { wonWithoutActor: 1 },
  };
}

// 27 agentes sintéticos: valor decrescente com o índice; contagem 2 para o primeiro (para provar a ordenação por valor).
function buildRanking() {
  return Array.from({ length: TOTAL_AGENTS }, (_, i) => ({
    agentId: `agt-${pad(i + 1)}`,
    agentName: `Agente Sintético ${pad(i + 1)}`,
    count: i === 0 ? 2 : 1,
    valueCents: i === TOTAL_AGENTS - 1 ? null : (TOTAL_AGENTS - i) * 100000 + 7,
  }));
}

function rankingsReply(state, query, withValue) {
  const limit = Number(query.get('limit') ?? '25');
  const offset = Number(query.get('offset') ?? '0');
  const all = state.salesEmpty ? [] : state.ranking;
  const items = all.slice(offset, offset + limit).map((row) => (withValue
    ? { agentId: row.agentId, agentName: row.agentName, count: row.count, valueCents: row.valueCents }
    : { agentId: row.agentId, agentName: row.agentName, count: row.count }));
  const hasMore = offset + limit < all.length;
  return {
    status: 200,
    json: { period: { from: FROM, to: TO }, orderedBy: withValue ? 'valueCents' : 'count', items, page: { limit, offset, hasMore, nextOffset: hasMore ? offset + limit : null } },
  };
}

function makeMock(state) {
  return async (req) => {
    state.log.push({ method: req.method, path: req.path, query: req.query });
    if (req.method === 'GET' && req.path === '/api/me') return { status: 200, json: { ...ME_BASE, permissions: state.permissions } };
    if (req.method === 'GET' && req.path === '/api/access/users') return { status: 200, json: { items: [] } };
    if (req.method === 'GET' && req.path.startsWith('/api/dashboards/attendance')) {
      return { status: 500, json: { error: { code: 'fixture_not_used', message: 'Fixture de atendimento não usada neste teste' } } };
    }
    if (req.method === 'GET' && req.path === '/api/dashboards/sales') {
      if (state.failSalesOnce) { state.failSalesOnce = false; return { status: 500, json: { error: { code: 'fixture_error', message: 'Falha sintética' } } }; }
      if (state.delaySalesMs) await sleep(state.delaySalesMs);
      return { status: 200, json: salesBody({ withValue: state.permissions.includes('flow.value.view'), empty: state.salesEmpty }) };
    }
    if (req.method === 'GET' && req.path === '/api/dashboards/sales/rankings') {
      if (state.delaySalesMs) await sleep(state.delaySalesMs);
      return rankingsReply(state, new URLSearchParams(req.query), state.permissions.includes('flow.value.view'));
    }
    return { status: 404, json: { error: { code: 'fixture_not_found', message: 'Fixture sintética ausente' } } };
  };
}

let chrome;
let dist;

before(async () => {
  assertDistBuilt();
  dist = await serveDist();
  chrome = await launchChrome();
  await mkdir(path.join(EVIDENCE, 'screenshots'), { recursive: true });
});

after(async () => {
  await chrome?.close();
  await dist?.close();
});

function newState(overrides = {}) {
  return { permissions: PERMS_FULL, ranking: buildRanking(), log: [], ...overrides };
}

async function openSales({ width = 1440, height = 900, state, expectRanking = true }) {
  const page = await openPage(chrome, makeMock(state));
  await page.cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 600 });
  await page.goto(`${dist.url}/`);
  await page.waitFor('[...document.querySelectorAll(".nav")].some((b) => b.textContent.includes("Dashboards"))', { label: 'menu Dashboards' });
  await page.click('.nav', 'Dashboards', { exact: false });
  await page.waitFor('!!document.querySelector(".dashboard-page")', { label: 'página Dashboards' });
  await page.click('.dashboard-tabs button', 'Vendas');
  const rankingReady = expectRanking ? ' && document.querySelectorAll(".dashboard-sales-ranking ol li").length > 0' : ' && !!document.querySelector(".dashboard-sales-ranking .dashboard-empty")';
  await page.waitFor(`!!document.querySelector("#dashboard-sales-title") && document.querySelectorAll(".dashboard-sales-metrics .dashboard-metric").length === 7${rankingReady}`, { label: 'indicadores e ranking de vendas' });
  return page;
}

const metric = (page, label) => page.evaluate(`(() => {
  const m = [...document.querySelectorAll('.dashboard-sales-metrics .dashboard-metric')].find((e) => e.querySelector(':scope > span')?.textContent === ${JSON.stringify(label)});
  if (!m) return null;
  return { value: m.querySelector('strong')?.textContent ?? '', detail: m.querySelector('small')?.textContent ?? '' };
})()`);

const clickSeeAllSales = (page) => page.evaluate(`(() => {
  const b = [...document.querySelectorAll('.dashboard-see-all')].find((e) => e.getAttribute('aria-label') === 'Ver todos: Ranking de fechamentos por agente');
  if (!b) return false; b.click(); return true;
})()`);

const dialogOpen = (page) => page.evaluate('document.querySelectorAll(".dashboard-modal[role=dialog]").length === 1');
async function pressKey(page, key, code, keyCode) {
  await page.cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode: keyCode, nativeVirtualKeyCode: keyCode });
  await page.cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: keyCode, nativeVirtualKeyCode: keyCode });
}
async function screenshot(page, name) {
  const { data } = await page.cdp.send('Page.captureScreenshot', { format: 'png' });
  await writeFile(path.join(EVIDENCE, 'screenshots', name), Buffer.from(data, 'base64'));
}

test('desktop: indicadores de oportunidades e receita com centavos exatos e perdidas+canceladas', async () => {
  const state = newState();
  const page = await openSales({ state });
  try {
    assert.deepEqual(await metric(page, 'Oportunidades geradas'), { value: '10', detail: 'Criadas no período' });
    assert.deepEqual(await metric(page, 'Oportunidades fechadas'), { value: '6', detail: 'Ganhas com fechamento no período' });
    assert.deepEqual(await metric(page, 'Oportunidades perdidas'), { value: '2', detail: '1 perdidas · 1 canceladas' });
    const closed = await metric(page, 'Receita de oportunidades fechadas');
    assert.match(closed.value, /^R\$\s?2\.061,57$/, `receita fechada em centavos: ${closed.value}`);
    assert.equal(closed.detail, '1 sem valor informado, não somadas');
    const generated = await metric(page, 'Receita de oportunidades geradas');
    assert.match(generated.value, /^R\$\s?101\.877,01$/, `receita gerada em centavos: ${generated.value}`);
    const lst = await metric(page, 'Conversão de oportunidades de Listas Inteligentes');
    assert.equal(lst.value, 'Indisponível');
    assert.match(lst.detail, /LST-11/);
    const lstRevenue = await metric(page, 'Receita gerada por Lista Inteligente');
    assert.equal(lstRevenue.value, 'Indisponível');
    assert.match(lstRevenue.detail, /LST-11/);
    assert.equal(await page.evaluate('document.querySelector(".dashboard-tabs button.active").textContent'), 'Vendas');
    assert.equal(await page.evaluate('document.querySelector(".dashboard-tabs button.active").getAttribute("aria-current")'), 'page');
    assert.deepEqual(page.pageErrors, []);
    await screenshot(page, 'desktop-1440-vendas.png');
  } finally {
    await page.close();
  }
});

test('desktop: chamadas usam período UTC e nunca enviam filtros de fila, canal ou agente', async () => {
  const state = newState();
  const page = await openSales({ state });
  try {
    const sales = state.log.filter((r) => r.path === '/api/dashboards/sales').at(-1);
    const ranking = state.log.filter((r) => r.path === '/api/dashboards/sales/rankings').at(-1);
    for (const call of [sales, ranking]) {
      const q = new URLSearchParams(call.query);
      assert.match(q.get('from'), /^\d{4}-\d{2}-\d{2}T00:00:00(\.000)?Z$/, `início UTC: ${q.get('from')}`);
      assert.equal(q.get('queueIds'), null);
      assert.equal(q.get('channelIds'), null);
      assert.equal(q.get('agentId'), null);
    }
    assert.equal(new URLSearchParams(ranking.query).get('limit'), '10', 'Top 10 pede limit=10');
    assert.equal(new URLSearchParams(ranking.query).get('offset'), '0');
    assert.match(await page.text('.dashboard-sales-note'), /Filtros de fila, canal e agente não se aplicam/);
    assert.equal(state.log.some((r) => r.path === '/api/dashboards/attendance'), true, 'aba Atendimento segue separada');
    assert.deepEqual(page.pageErrors, []);
  } finally {
    await page.close();
  }
});

test('desktop: ranking mostra Top 10 pela ordem de valor e "Ver todos" abre a lista paginada', async () => {
  const state = newState();
  const page = await openSales({ state });
  try {
    assert.equal(await page.evaluate('document.querySelectorAll(".dashboard-sales-ranking ol li").length'), 10);
    assert.equal(await page.evaluate('document.querySelector(".dashboard-sales-ranking ol li .dashboard-rank-name").textContent'), 'Agente Sintético 01');
    assert.equal(await page.evaluate('document.querySelector(".dashboard-sales-ranking ol li .dashboard-rank-value").textContent.includes("R$")'), true);
    assert.equal(await page.evaluate('document.querySelectorAll(".dashboard-see-all").length'), 1, 'somente o acionador de fechamentos neste bloco');
    assert.equal(await clickSeeAllSales(page), true);
    await page.waitFor('document.querySelectorAll(".dashboard-ranking-list li").length === 25', { label: 'popup página 1 de vendas' });
    assert.equal(await page.evaluate('document.querySelector("#dashboard-ranking-dialog-title").textContent'), 'Ranking de fechamentos por agente: lista completa');
    assert.equal(await page.evaluate('document.querySelector(".dashboard-modal").getAttribute("aria-modal")'), 'true');
    assert.equal(await page.evaluate('document.querySelector(".dashboard-modal").getAttribute("aria-labelledby")'), 'dashboard-ranking-dialog-title');
    await page.waitFor('document.querySelector(".dashboard-pagination [aria-live]").textContent.includes("Itens 1 a 25")', { label: 'faixa 1–25' });
    assert.equal(await page.evaluate('document.querySelectorAll(".dashboard-ranking-list li .dashboard-rank-name")[24].textContent'), 'Agente Sintético 25');
    await screenshot(page, 'desktop-1440-vendas-popup-pagina-1.png');
    await page.click('.dashboard-pagination button', 'Próxima');
    await page.waitFor('document.querySelectorAll(".dashboard-ranking-list li").length === 2', { label: 'última página de vendas' });
    assert.equal(await page.evaluate('document.querySelector(".dashboard-pagination [aria-live]").textContent'), 'Itens 26 a 27');
    const last = new URLSearchParams(state.log.filter((r) => r.path === '/api/dashboards/sales/rankings').at(-1).query);
    assert.equal(last.get('offset'), '25');
    assert.equal(last.get('limit'), '25');
    await pressKey(page, 'Escape', 'Escape', 27);
    await page.waitFor('document.querySelectorAll(".dashboard-modal[role=dialog]").length === 0', { label: 'popup fechado com Esc' });
    assert.equal(await page.evaluate('document.activeElement.getAttribute("aria-label")'), 'Ver todos: Ranking de fechamentos por agente', 'foco volta ao acionador');
    assert.deepEqual(page.pageErrors, []);
  } finally {
    await page.close();
  }
});

test('sem flow.value.view: nenhum valor em R$ aparece; contagens e ordenação por quantidade permanecem', async () => {
  const state = newState({ permissions: PERMS_NO_VALUE });
  const page = await openSales({ state });
  try {
    assert.equal(/R\$/.test(await page.bodyText()), false, 'nenhum valor monetário no DOM');
    assert.deepEqual(await metric(page, 'Oportunidades fechadas'), { value: '6', detail: 'Ganhas com fechamento no período' });
    assert.match((await metric(page, 'Receita de oportunidades fechadas')).detail, /flow\.value\.view/);
    assert.equal((await metric(page, 'Receita de oportunidades fechadas')).value, 'Indisponível');
    assert.equal((await metric(page, 'Receita de oportunidades geradas')).value, 'Indisponível');
    assert.equal(await page.evaluate('document.querySelectorAll(".dashboard-sales-metrics .dashboard-metric").length'), 7);
    assert.equal(await page.evaluate('document.querySelector(".dashboard-sales-ranking").textContent.includes("Ordenado por quantidade de fechamentos")'), true);
    assert.equal(await page.evaluate('document.querySelectorAll(".dashboard-sales-ranking .dashboard-rank-value").length'), 0);
    assert.equal(await page.evaluate('document.querySelector(".dashboard-sales-ranking ol li .dashboard-rank-name").textContent'), 'Agente Sintético 01');
    assert.equal(await clickSeeAllSales(page), true);
    await page.waitFor('document.querySelectorAll(".dashboard-ranking-list li").length === 25', { label: 'popup sem valor' });
    assert.equal(/R\$/.test(await page.bodyText()), false, 'popup também sem valores');
    assert.equal(await page.evaluate('document.querySelector(".dashboard-modal .dashboard-hint").textContent.includes("valores ocultos")'), true);
    await pressKey(page, 'Escape', 'Escape', 27);
    assert.deepEqual(page.pageErrors, []);
  } finally {
    await page.close();
  }
});

test('sem flow.view: a aba Vendas não aparece e nenhuma chamada de vendas é feita', async () => {
  const state = newState({ permissions: ['dashboard.view', 'dashboard.quick.view', 'dashboard.attendance.view', 'dashboard.sales.view', 'conv.view'] });
  const page = await openPage(chrome, makeMock(state));
  await page.cdp.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await page.goto(`${dist.url}/`);
  try {
    await page.waitFor('[...document.querySelectorAll(".nav")].some((b) => b.textContent.includes("Dashboards"))', { label: 'menu Dashboards' });
    await page.click('.nav', 'Dashboards', { exact: false });
    await page.waitFor('!!document.querySelector(".dashboard-tabs")', { label: 'abas' });
    assert.equal(await page.evaluate('[...document.querySelectorAll(".dashboard-tabs button")].map((b) => b.textContent).join("|")'), 'Visão rápida|Atendimento');
    assert.equal(state.log.some((r) => r.path.startsWith('/api/dashboards/sales')), false, 'nenhuma chamada de vendas sem flow.view');
    assert.deepEqual(page.pageErrors, []);
  } finally {
    await page.close();
  }
});

test('carregamento: estado de loading acessível antes da resposta de vendas', async () => {
  const state = newState({ delaySalesMs: 900 });
  const page = await openPage(chrome, makeMock(state));
  await page.cdp.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await page.goto(`${dist.url}/`);
  try {
    await page.waitFor('[...document.querySelectorAll(".nav")].some((b) => b.textContent.includes("Dashboards"))', { label: 'menu' });
    await page.click('.nav', 'Dashboards', { exact: false });
    await page.waitFor('!!document.querySelector(".dashboard-tabs")', { label: 'abas' });
    await page.click('.dashboard-tabs button', 'Vendas');
    await page.waitFor('[...document.querySelectorAll("[role=status]")].some((e) => e.textContent.includes("Carregando indicadores de vendas"))', { label: 'loading de vendas' });
    await page.waitFor('document.querySelectorAll(".dashboard-sales-metrics .dashboard-metric").length === 7', { label: 'indicadores após loading', timeout: 6000 });
    assert.deepEqual(page.pageErrors, []);
  } finally {
    await page.close();
  }
});

test('erro: role=alert com "Tentar novamente" recarrega os indicadores de vendas', async () => {
  const state = newState({ failSalesOnce: true });
  const page = await openPage(chrome, makeMock(state));
  await page.cdp.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await page.goto(`${dist.url}/`);
  try {
    await page.waitFor('[...document.querySelectorAll(".nav")].some((b) => b.textContent.includes("Dashboards"))', { label: 'menu' });
    await page.click('.nav', 'Dashboards', { exact: false });
    await page.waitFor('!!document.querySelector(".dashboard-tabs")', { label: 'abas' });
    await page.click('.dashboard-tabs button', 'Vendas');
    await page.waitFor('[...document.querySelectorAll("[role=alert]")].some((e) => e.textContent.includes("Não foi possível carregar os dados"))', { label: 'alerta de erro de vendas' });
    assert.equal(await page.evaluate('document.querySelectorAll(".dashboard-sales-metrics").length'), 0, 'sem indicadores parciais na falha');
    await page.click('[role=alert] button', 'Tentar novamente');
    await page.waitFor('document.querySelectorAll(".dashboard-sales-metrics .dashboard-metric").length === 7 && document.querySelectorAll(".dashboard-sales-ranking ol li").length > 0', { label: 'recuperação após nova tentativa' });
    assert.equal(state.log.filter((r) => r.path === '/api/dashboards/sales').length, 2, 'uma falha e uma nova tentativa');
    assert.deepEqual(page.pageErrors, []);
  } finally {
    await page.close();
  }
});

test('vazio: período sem oportunidades mostra zeros reais e mensagem de ranking vazio', async () => {
  const state = newState({ salesEmpty: true, ranking: [] });
  const page = await openSales({ state, expectRanking: false });
  try {
    assert.deepEqual(await metric(page, 'Oportunidades geradas'), { value: '0', detail: 'Criadas no período' });
    assert.match((await metric(page, 'Receita de oportunidades fechadas')).value, /^R\$\s?0,00$/, 'receita zero, não ausente');
    assert.match(await page.text('.dashboard-sales-ranking .dashboard-empty'), /Nenhum fechamento ganho/);
    assert.equal(await page.evaluate('document.querySelectorAll(".dashboard-see-all").length'), 0);
    assert.deepEqual(page.pageErrors, []);
  } finally {
    await page.close();
  }
});

test('mobile 390x844: indicadores, ranking e popup cabem sem rolagem horizontal', async () => {
  const state = newState();
  const page = await openSales({ width: 390, height: 844, state });
  try {
    const overflow = await page.evaluate('document.documentElement.scrollWidth - document.documentElement.clientWidth');
    assert.ok(overflow <= 0, `rolagem horizontal de ${overflow}px`);
    await screenshot(page, 'mobile-390-vendas.png');
    assert.equal(await clickSeeAllSales(page), true);
    await page.waitFor('document.querySelectorAll(".dashboard-ranking-list li").length === 25', { label: 'popup mobile' });
    const popupOverflow = await page.evaluate('(() => { const m = document.querySelector(".dashboard-modal"); return m.scrollWidth - m.clientWidth; })()');
    assert.ok(popupOverflow <= 0, `popup com ${popupOverflow}px de rolagem horizontal`);
    await screenshot(page, 'mobile-390-vendas-popup.png');
    await pressKey(page, 'Escape', 'Escape', 27);
    assert.deepEqual(page.pageErrors, []);
  } finally {
    await page.close();
  }
});
