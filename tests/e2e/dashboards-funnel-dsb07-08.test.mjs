// DSB-07/08 · Dashboard Business · aba Vendas · funil por faixas de 10% (quantidade e valor).
// UI real no Chrome headless via harness CDP, com /api/* respondido por FIXTURES SINTÉTICAS em memória.
// Não usa backend, banco, dados reais, credenciais ou rede externa. Requer frontend/dist construído.
// Evidência (PNG) gravada em artifacts/qa/dashboards-funnel-dsb07-08-20261210/screenshots/ (sobrescrevível por FUNNEL0708_EVIDENCE_DIR).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertDistBuilt, launchChrome, openPage, serveDist } from './ui-harness.mjs';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const EVIDENCE = path.resolve(process.env.FUNNEL0708_EVIDENCE_DIR ?? path.join(ROOT, 'artifacts/qa/dashboards-funnel-dsb07-08-20261210'));
const FROM = '2026-12-01T00:00:00.000Z';
const TO = '2027-01-01T00:00:00.000Z';
const PERMS_FULL = ['dashboard.view', 'dashboard.quick.view', 'dashboard.attendance.view', 'dashboard.sales.view', 'conv.view', 'flow.view', 'flow.value.view'];
const PERMS_NO_VALUE = ['dashboard.view', 'dashboard.quick.view', 'dashboard.attendance.view', 'dashboard.sales.view', 'conv.view', 'flow.view'];
const PERMS_NO_FLOW = ['dashboard.view', 'dashboard.quick.view', 'dashboard.attendance.view', 'dashboard.sales.view', 'conv.view'];
const FUNNEL_X = '00000000-0000-4000-8000-0000000000f1';
const FUNNEL_Y = '00000000-0000-4000-8000-0000000000f2';

const ME_BASE = {
  user: { id: 'u-funnel-ui', name: 'QA Sintético', profile: { id: 'p-funnel-ui', name: 'Vendas', isMaster: false } },
  conversationView: 'all',
  org: { id: 'org-funnel-ui', name: 'Organização Sintética', slug: 'org-funnel-ui', orgType: 'negocios' },
  features: { simulatedChannel: false },
  scope: {
    channels: [{ id: '00000000-0000-4000-8000-0000000000c1', name: 'Canal Sintético' }],
    queues: [{ id: '00000000-0000-4000-8000-0000000000a1', name: 'Fila Sintética', channelId: '00000000-0000-4000-8000-0000000000c1' }],
  },
};

// FIXTURE SINTÉTICA (mesmos números do teste de API DSB-07/08). Valores em centavos; null = sem valor informado.
const PERCENTS = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100];
const TABLE = {
  all: {
    count: [8, 7, 6, 6, 4, 4, 4, 3, 3, 3],
    value: [[45000, 1], [44000, 1], [34000, 1], [34000, 1], [32000, 0], [32000, 0], [32000, 0], [29000, 0], [29000, 0], [29000, 0]],
    legend: { lost: { count: 2, valueCents: 600, withoutValueCount: 1 }, cancelled: { count: 1, valueCents: 700, withoutValueCount: 0 } },
  },
  x: {
    count: [6, 5, 5, 5, 3, 3, 3, 2, 2, 2],
    value: [[15000, 1], [14000, 1], [14000, 1], [14000, 1], [12000, 0], [12000, 0], [12000, 0], [9000, 0], [9000, 0], [9000, 0]],
    legend: { lost: { count: 1, valueCents: 600, withoutValueCount: 0 }, cancelled: { count: 1, valueCents: 700, withoutValueCount: 0 } },
  },
  y: {
    count: [2, 2, 1, 1, 1, 1, 1, 1, 1, 1],
    value: [[30000, 0], [30000, 0], [20000, 0], [20000, 0], [20000, 0], [20000, 0], [20000, 0], [20000, 0], [20000, 0], [20000, 0]],
    legend: { lost: { count: 1, valueCents: 0, withoutValueCount: 1 }, cancelled: { count: 0, valueCents: 0, withoutValueCount: 0 } },
  },
};

function funnelReply(query, withValue) {
  const mode = query.get('mode') ?? 'count';
  const def = query.get('definitionId');
  const key = def === FUNNEL_X ? 'x' : def === FUNNEL_Y ? 'y' : 'all';
  const t = TABLE[key];
  const bands = PERCENTS.map((percent, i) => {
    if (mode === 'value' && withValue) {
      const [valueCents, withoutValueCount] = t.value[i];
      return { percent, count: t.count[i], valueCents, withoutValueCount };
    }
    return { percent, count: t.count[i] };
  });
  const legend = mode === 'value' && withValue ? t.legend : { lost: { count: t.legend.lost.count }, cancelled: { count: t.legend.cancelled.count } };
  return {
    status: 200,
    json: {
      period: { from: FROM, to: TO },
      mode: mode === 'value' && withValue ? 'value' : 'count',
      definitionId: def,
      funnels: [
        { id: FUNNEL_X, name: 'Funil Sintético X', active: true },
        { id: FUNNEL_Y, name: 'Funil Sintético Y', active: true },
      ],
      bands,
      legend,
      rule: { population: 'fixture', bands: 'fixture', legend: 'fixture', status: 'Proposta (regra local de implementação)' },
    },
  };
}

function salesReply() {
  return {
    status: 200,
    json: {
      period: { from: FROM, to: TO },
      indicators: {
        opportunities: { generated: 10, won: 2, lost: 1, cancelled: 1, lostOrCancelled: 2 },
        listConversion: { status: 'unavailable', reason: 'fixture' },
      },
      attribution: { wonWithoutActor: 0 },
    },
  };
}

function makeMock(state) {
  return async (req) => {
    state.log.push({ method: req.method, path: req.path, query: req.query });
    const withValue = state.permissions.includes('flow.value.view');
    if (req.method === 'GET' && req.path === '/api/me') return { status: 200, json: { ...ME_BASE, permissions: state.permissions } };
    if (req.method === 'GET' && req.path === '/api/access/users') return { status: 200, json: { items: [] } };
    if (req.method === 'GET' && req.path.startsWith('/api/dashboards/attendance')) {
      return { status: 500, json: { error: { code: 'fixture_not_used', message: 'Fixture de atendimento não usada neste teste' } } };
    }
    if (req.method === 'GET' && req.path === '/api/dashboards/sales') return salesReply();
    if (req.method === 'GET' && req.path === '/api/dashboards/sales/rankings') {
      return { status: 200, json: { orderedBy: 'count', items: [], page: { limit: 10, offset: 0, hasMore: false, nextOffset: null } } };
    }
    if (req.method === 'GET' && req.path === '/api/dashboards/sales/funnel') {
      state.funnelCalls += 1;
      if (state.failFunnelOnce) { state.failFunnelOnce = false; return { status: 500, json: { error: { code: 'fixture_error', message: 'Falha sintética' } } }; }
      return funnelReply(new URLSearchParams(req.query), withValue);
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
  return { permissions: PERMS_FULL, log: [], funnelCalls: 0, failFunnelOnce: false, ...overrides };
}

async function openSales({ width = 1440, height = 900, state }) {
  const page = await openPage(chrome, makeMock(state));
  await page.cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 600 });
  await page.goto(`${dist.url}/`);
  await page.waitFor('[...document.querySelectorAll(".nav")].some((b) => b.textContent.includes("Dashboards"))', { label: 'menu Dashboards' });
  await page.click('.nav', 'Dashboards', { exact: false });
  await page.waitFor('!!document.querySelector(".dashboard-page")', { label: 'página Dashboards' });
  await page.click('.dashboard-tabs button', 'Vendas');
  await page.waitFor('!!document.querySelector(".dashboard-funnel") && document.querySelectorAll(".dashboard-funnel ol li").length === 10 && !!document.querySelector(".dashboard-funnel [role=note]")', { label: 'funil carregado' });
  return page;
}

const bands = (page) => page.evaluate(`[...document.querySelectorAll('.dashboard-funnel ol li')].map((li) => li.getAttribute('aria-label'))`);
const legend = (page) => page.evaluate(`[...document.querySelectorAll('.dashboard-funnel [role=note] span')].map((s) => s.textContent)`);
const bodyText = (page) => page.evaluate('document.body.innerText');
async function screenshot(page, name) {
  const { data } = await page.cdp.send('Page.captureScreenshot', { format: 'png' });
  await writeFile(path.join(EVIDENCE, 'screenshots', name), Buffer.from(data, 'base64'));
}

test('desktop: funil por quantidade com 10 faixas, consolidação de todos os funis e legenda de perdidas e canceladas', async () => {
  const state = newState();
  const page = await openSales({ state });
  try {
    const items = await bands(page);
    assert.equal(items.length, 10);
    assert.equal(items[0], 'Faixa 10%: 8 oportunidades', 'faixa 10% com abertas e ganhas');
    assert.equal(items[3], 'Faixa 40%: 6 oportunidades', 'faixa 40% com abertas de 40% e ganhas');
    assert.equal(items[4], 'Faixa 50%: 4 oportunidades', 'faixa 50% sem as de 40%, com as ganhas');
    assert.equal(items[9], 'Faixa 100%: 3 oportunidades', 'ganhas a 100% aparecem em 100%');
    const hint = await page.evaluate('document.querySelector(".dashboard-funnel .dashboard-hint")?.textContent ?? ""');
    assert.match(hint, /Ganhas a 100% aparecem em todas as faixas/, 'copy do card descreve ganhas em todas as faixas');
    assert.doesNotMatch(hint, /Ganhas entram em 100%/, 'copy antigo removido');
    const notes = (await legend(page)).join(' | ');
    assert.match(notes, /Perdidas \(fora do funil\): 2 oportunidades/);
    assert.match(notes, /Canceladas \(fora do funil\): 1 oportunidade/);
    const count = state.log.find((e) => e.path === '/api/dashboards/sales/funnel');
    assert.ok(count, 'chamada do funil feita');
    const q = new URLSearchParams(count.query);
    assert.equal(q.get('mode'), 'count');
    assert.equal(q.has('definitionId'), false, 'sem filtro de funil: consolidado');
    assert.equal(q.has('queueIds') || q.has('channelIds') || q.has('agentId'), false, 'funil nunca recebe filtros de Atendimento');
    assert.match((await bodyText(page)), /Proposta \(regra local de implementação\)/);
    await screenshot(page, 'desktop-1440-funil-quantidade.png');
    assert.deepEqual(page.pageErrors, []);
  } finally {
    await page.close();
  }
});

test('desktop: filtro de funil e medida em valor trocam a chamada e os números', async () => {
  const state = newState();
  const page = await openSales({ state });
  try {
    await page.click('.dashboard-funnel button', 'Valor (R$)');
    await page.waitFor('[...document.querySelectorAll(".dashboard-funnel ol li")].some((li) => li.getAttribute("aria-label").includes("R$"))', { label: 'funil em valor' });
    const items = await bands(page);
    assert.match(items[0], /Faixa 10%: .*450,00.* · 8 oportunidades · 1 sem valor, não somadas/);
    assert.match(items[9], /Faixa 100%: .*290,00.* · 3 oportunidades/);
    assert.match((await legend(page)).join(' | '), /Perdidas \(fora do funil\): .*6,00/);
    assert.equal(state.log.filter((e) => e.path === '/api/dashboards/sales/funnel').at(-1).query.includes('mode=value'), true);

    await page.setField('.dashboard-funnel select', FUNNEL_X);
    await page.waitFor('[...document.querySelectorAll(".dashboard-funnel ol li")].some((li) => li.getAttribute("aria-label").includes("90,00"))', { label: 'funil X' });
    const last = state.log.filter((e) => e.path === '/api/dashboards/sales/funnel').at(-1);
    assert.ok(last.query.includes(`definitionId=${FUNNEL_X}`), 'filtro de funil enviado ao servidor');
    assert.match((await bands(page))[9], /Faixa 100%: .*90,00.* · 2 oportunidades/);
    await screenshot(page, 'desktop-1440-funil-valor-funil-x.png');
    assert.deepEqual(page.pageErrors, []);
  } finally {
    await page.close();
  }
});

test('sem flow.value.view: nenhum botão de valor, nenhum R$ no DOM e nenhuma chamada com mode=value', async () => {
  const state = newState({ permissions: PERMS_NO_VALUE });
  const page = await openSales({ state });
  try {
    const hasValueButton = await page.evaluate('[...document.querySelectorAll(".dashboard-funnel button")].some((b) => b.textContent === "Valor (R$)")');
    assert.equal(hasValueButton, false);
    assert.equal(/R\$/.test(await bodyText(page)), false, 'nenhum valor monetário no DOM');
    const calls = state.log.filter((e) => e.path === '/api/dashboards/sales/funnel');
    assert.ok(calls.length > 0 && calls.every((e) => !e.query.includes('mode=value')), 'sem mode=value');
    assert.equal((await bands(page))[0], 'Faixa 10%: 8 oportunidades');
    assert.deepEqual(page.pageErrors, []);
  } finally {
    await page.close();
  }
});

test('sem flow.view: a aba Vendas não aparece e o funil não é consultado', async () => {
  const state = newState({ permissions: PERMS_NO_FLOW });
  const page = await openPage(chrome, makeMock(state));
  try {
    await page.cdp.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await page.goto(`${dist.url}/`);
    await page.waitFor('[...document.querySelectorAll(".nav")].some((b) => b.textContent.includes("Dashboards"))', { label: 'menu Dashboards' });
    await page.click('.nav', 'Dashboards', { exact: false });
    await page.waitFor('!!document.querySelector(".dashboard-page")', { label: 'página Dashboards' });
    const hasSalesTab = await page.evaluate('[...document.querySelectorAll(".dashboard-tabs button")].some((b) => b.textContent === "Vendas")');
    assert.equal(hasSalesTab, false);
    assert.equal(state.funnelCalls, 0);
  } finally {
    await page.close();
  }
});

test('erro: role=alert dentro do funil com "Tentar novamente" recarrega só o funil', async () => {
  const state = newState({ failFunnelOnce: true });
  const page = await openPage(chrome, makeMock(state));
  try {
    await page.cdp.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await page.goto(`${dist.url}/`);
    await page.waitFor('[...document.querySelectorAll(".nav")].some((b) => b.textContent.includes("Dashboards"))', { label: 'menu Dashboards' });
    await page.click('.nav', 'Dashboards', { exact: false });
    await page.waitFor('!!document.querySelector(".dashboard-page")', { label: 'página Dashboards' });
    await page.click('.dashboard-tabs button', 'Vendas');
    await page.waitFor('!!document.querySelector(".dashboard-funnel [role=alert]")', { label: 'erro do funil' });
    const message = await page.evaluate('document.querySelector(".dashboard-funnel [role=alert]").textContent');
    assert.match(message, /Não foi possível carregar os dados/);
    await page.click('.dashboard-funnel [role=alert] button', 'Tentar novamente');
    await page.waitFor('document.querySelectorAll(".dashboard-funnel ol li").length === 10', { label: 'funil após nova tentativa' });
    assert.equal(state.funnelCalls, 2, 'uma falha e uma nova tentativa');
    assert.equal(await page.evaluate('document.querySelectorAll(".dashboard-funnel [role=alert]").length'), 0);
    assert.deepEqual(page.pageErrors, []);
  } finally {
    await page.close();
  }
});

test('mobile 390x844: funil cabe sem rolagem horizontal e mantém a legenda', async () => {
  const state = newState();
  const page = await openSales({ width: 390, height: 844, state });
  try {
    const overflow = await page.evaluate('document.documentElement.scrollWidth - document.documentElement.clientWidth');
    assert.ok(overflow <= 0, `rolagem horizontal de ${overflow}px`);
    await page.click('.dashboard-funnel button', 'Valor (R$)');
    await page.waitFor('[...document.querySelectorAll(".dashboard-funnel ol li")].some((li) => li.getAttribute("aria-label").includes("R$"))', { label: 'funil em valor mobile' });
    const overflowValue = await page.evaluate('document.documentElement.scrollWidth - document.documentElement.clientWidth');
    assert.ok(overflowValue <= 0, `rolagem horizontal em valor de ${overflowValue}px`);
    await page.evaluate('document.querySelector(".dashboard-funnel").scrollIntoView({ block: "start" })');
    await screenshot(page, 'mobile-390-funil-valor.png');
    assert.deepEqual(page.pageErrors, []);
  } finally {
    await page.close();
  }
});
