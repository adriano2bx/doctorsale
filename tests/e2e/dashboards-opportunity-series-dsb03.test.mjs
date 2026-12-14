// DSB-03 · Dashboard Business · Evolutivas, série de oportunidades geradas e fechadas (ganhas) por bucket UTC.
// UI real no Chrome headless via harness CDP, com /api/* respondido por fixtures SINTÉTICOS em memória.
// Não usa backend, banco, dados reais, credenciais ou rede externa. Requer frontend/dist construído.
// Evidência (PNG) gravada em artifacts/qa/dsb03-opportunity-series-20261210/screenshots/ (sobrescrevível por DSB03_EVIDENCE_DIR).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertDistBuilt, launchChrome, openPage, serveDist } from './ui-harness.mjs';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const EVIDENCE = path.resolve(process.env.DSB03_EVIDENCE_DIR ?? path.join(ROOT, 'artifacts/qa/dsb03-opportunity-series-20261210'));
const FROM = '2026-12-01T00:00:00.000Z';
const TO = '2027-01-01T00:00:00.000Z';
const QUEUE_ID = '00000000-0000-4000-8000-0000000000a1';
const SALES_DENIED = 'Este perfil não tem acesso autorizado aos indicadores de vendas.';
const RANGE_TOO_LARGE = 'Intervalo grande demais para o bucket escolhido. Reduza o período ou use dia ou mês.';
const GENERIC_ERROR = 'Não foi possível carregar os dados. Tente novamente.';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const ME_BASE = {
  user: { id: 'u-dsb03-ui', name: 'QA Sintético', profile: { id: 'p-dsb03-ui', name: 'Vendas', isMaster: false } },
  conversationView: 'all',
  org: { id: 'org-dsb03-ui', name: 'Organização Sintética', slug: 'org-dsb03-ui', orgType: 'negocios' },
  features: { simulatedChannel: false },
  scope: {
    channels: [{ id: '00000000-0000-4000-8000-0000000000c1', name: 'Canal Sintético' }],
    queues: [{ id: QUEUE_ID, name: 'Fila Sintética', channelId: '00000000-0000-4000-8000-0000000000c1' }],
  },
};
const BASE_PERMS = ['dashboard.view', 'dashboard.quick.view', 'dashboard.attendance.view', 'dashboard.sales.view', 'conv.view', 'contact.read'];
const PERMS_FULL = [...BASE_PERMS, 'flow.view', 'flow.value.view'];
const PERMS_NO_VALUE = [...BASE_PERMS, 'flow.view'];
const PERMS_NO_FLOW = [...BASE_PERMS];

// Série sintética de oportunidades (mesma forma de GET /api/dashboards/sales/series). Sem nenhum campo monetário.
// 02/12 é zero real: nenhuma oportunidade criada nem ganha naquele dia.
function opportunitySeriesBody(bucketSize = 'day') {
  const stamps = bucketSize === 'month'
    ? ['2026-12-01T00:00:00.000Z']
    : ['2026-12-01T00:00:00.000Z', '2026-12-02T00:00:00.000Z', '2026-12-03T00:00:00.000Z'];
  const current = bucketSize === 'month'
    ? [{ timestamp: stamps[0], generated: 10, won: 6 }]
    : [{ timestamp: stamps[0], generated: 3, won: 1 }, { timestamp: stamps[1], generated: 0, won: 0 }, { timestamp: stamps[2], generated: 5, won: 2 }];
  const prior = bucketSize === 'month'
    ? [{ timestamp: '2026-11-01T00:00:00.000Z', generated: 8, won: 4 }]
    : [{ timestamp: '2026-11-29T00:00:00.000Z', generated: 2, won: 0 }, { timestamp: '2026-11-30T00:00:00.000Z', generated: 1, won: 1 }, { timestamp: '2026-12-01T00:00:00.000Z', generated: 0, won: 0 }];
  return {
    period: { from: FROM, to: TO },
    buckets: current,
    comparison: { enabled: true, label: 'Período anterior de mesma duração', priorPeriod: { from: '2026-11-01T00:00:00.000Z', to: FROM }, buckets: prior },
  };
}

function salesBody() {
  const LST = 'Indisponível: o vínculo flow → Lista Inteligente (LST-11) não existe no modelo nem no runtime local.';
  return {
    period: { from: FROM, to: TO },
    indicators: {
      opportunities: { generated: 10, won: 6, lost: 1, cancelled: 2, lostOrCancelled: 3 },
      revenue: { generatedCents: 10187701, generatedWithoutValue: 3, closedCents: 206157, closedWithoutValue: 1 },
      listConversion: { status: 'unavailable', reason: LST },
      listRevenue: { status: 'unavailable', reason: LST },
    },
    attribution: { wonWithoutActor: 1 },
  };
}

function attendanceSeriesBody() {
  const buckets = [
    { timestamp: '2026-12-01T00:00:00.000Z', inbound: 3, attended: 2, enclosed: 1 },
    { timestamp: '2026-12-02T00:00:00.000Z', inbound: 5, attended: 4, enclosed: 3 },
  ];
  return { period: { from: FROM, to: TO }, buckets, comparison: { enabled: false, label: '', priorPeriod: { from: FROM, to: TO }, buckets: [] } };
}

function attendanceBody() {
  const unavailable = (reason) => ({ status: 'unavailable', reason });
  return {
    period: { from: FROM, to: TO },
    metrics: {
      totalInbound: 42,
      timeMeanExpectancy: { value: 120, displayFormat: '2 min', observations: 30 },
      timeMeanResponse: unavailable('Indisponível: proveniência de resposta não modelada (sintético).'),
      timeMeanAttendance: { value: 600, displayFormat: '10 min', observations: 25 },
      enclosed: 18, pending: 4,
      enclosedByInactivity: unavailable('Indisponível: regra de inatividade pendente (sintético).'),
      inactive: unavailable('Indisponível: estado de inativo pendente (sintético).'),
      emailMetrics: unavailable('Indisponível: módulo de e-mail ausente (sintético).'),
    },
    byReason: [], byQueue: [], byAgent: [],
  };
}

function makeMock(state) {
  return async (req) => {
    state.log.push({ method: req.method, path: req.path, query: req.query });
    if (req.method === 'GET' && req.path === '/api/me') return { status: 200, json: { ...ME_BASE, permissions: state.permissions } };
    if (req.method === 'GET' && req.path === '/api/access/users') return { status: 200, json: { items: [] } };
    if (req.method === 'GET' && req.path === '/api/dashboards/attendance') return { status: 200, json: attendanceBody() };
    if (req.method === 'GET' && req.path === '/api/dashboards/attendance/series') {
      if (state.failAttendanceSeriesOnce) { state.failAttendanceSeriesOnce = false; return { status: 500, json: { error: { code: 'fixture_error', message: 'Falha sintética' } } }; }
      return { status: 200, json: attendanceSeriesBody() };
    }
    if (req.method === 'GET' && req.path === '/api/dashboards/conversion') {
      return { status: 200, json: { newLeads: 7, appointmentsScheduled: { status: 'unavailable', reason: 'Indisponível: módulo AGD ainda não disponível (sintético).' } } };
    }
    if (req.method === 'GET' && req.path === '/api/dashboards/sales') return { status: 200, json: salesBody() };
    if (req.method === 'GET' && req.path === '/api/dashboards/sales/series') {
      if (state.seriesRejectOnce) { state.seriesRejectOnce = false; return { status: 400, json: { error: { code: 'validation_error', message: 'Intervalo sintético grande demais' } } }; }
      if (state.failSeriesOnce) { state.failSeriesOnce = false; return { status: 500, json: { error: { code: 'fixture_error', message: 'Falha sintética' } } }; }
      if (state.delaySeriesMs) await sleep(state.delaySeriesMs);
      const bucketSize = new URLSearchParams(req.query).get('bucketSize') ?? 'hour';
      return { status: 200, json: opportunitySeriesBody(bucketSize) };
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
  return { permissions: PERMS_FULL, log: [], ...overrides };
}

async function until(check, label, timeout = 8000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) { if (check()) return; await sleep(60); }
  throw new Error(`Tempo esgotado aguardando: ${label}`);
}

async function openQuick({ width = 1440, height = 900, state, waitReady = true }) {
  const page = await openPage(chrome, makeMock(state));
  await page.cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 600 });
  await page.goto(`${dist.url}/`);
  await page.waitFor('[...document.querySelectorAll(".nav")].some((b) => b.textContent.includes("Dashboards"))', { label: 'menu Dashboards' });
  await page.click('.nav', 'Dashboards', { exact: false });
  await page.waitFor('!!document.querySelector(".dashboard-page")', { label: 'página Dashboards' });
  if (waitReady) {
    // Carga completa: séries de Atendimento e de oportunidades renderizadas (ou aviso de acesso, sem flow.view).
    await page.waitFor('!!document.querySelector("#dashboard-opportunity-series-title") && [...document.querySelectorAll(".dashboard-series-grid article.dashboard-chart")].filter((e) => !e.closest(".dashboard-opportunity-series")).length === 2 && (document.querySelectorAll(".dashboard-opportunity-series article.dashboard-chart").length === 2 || !!document.querySelector(".dashboard-opportunity-series .dashboard-metric.unavailable"))', { label: 'Evolutivas carregadas' });
  }
  return page;
}

const seriesCalls = (state) => state.log.filter((r) => r.path === '/api/dashboards/sales/series');
const attendanceSeriesCalls = (state) => state.log.filter((r) => r.path === '/api/dashboards/attendance/series');
const salesCalls = (state) => state.log.filter((r) => r.path === '/api/dashboards/sales');
async function screenshot(page, name) {
  const { data } = await page.cdp.send('Page.captureScreenshot', { format: 'png' });
  await writeFile(path.join(EVIDENCE, 'screenshots', name), Buffer.from(data, 'base64'));
}

test('desktop com flow.view: geradas e fechadas (ganhas) por dia, com zero real e comparação, sem filtros de Atendimento', async () => {
  const state = newState();
  const page = await openQuick({ state });
  try {
    assert.equal(await page.text('#dashboard-opportunity-series-title'), 'Oportunidades por bucket');
    const titles = await page.evaluate('[...document.querySelectorAll(".dashboard-opportunity-series article.dashboard-chart h3")].map((h) => h.textContent)');
    assert.deepEqual(titles, ['Oportunidades geradas', 'Fechadas (ganhas)']);
    const generatedLabel = await page.evaluate('document.querySelector(".dashboard-opportunity-series article.dashboard-chart [role=img]").getAttribute("aria-label")');
    assert.ok(generatedLabel.includes('01/12: 3'), generatedLabel);
    assert.ok(generatedLabel.includes('02/12: 0'), 'zero real no dia sem oportunidades');
    assert.ok(generatedLabel.includes('03/12: 5'), generatedLabel);
    assert.ok(generatedLabel.includes('período anterior 2'), 'comparação na geradas');
    const wonLabel = await page.evaluate('document.querySelectorAll(".dashboard-opportunity-series article.dashboard-chart [role=img]")[1].getAttribute("aria-label")');
    assert.ok(wonLabel.includes('01/12: 1') && wonLabel.includes('03/12: 2'), wonLabel);
    assert.ok((await page.text('.dashboard-opportunity-series')).includes('Fechadas (ganhas)'), 'rótulo de ganhos');
    assert.ok((await page.text('.dashboard-opportunity-series')).includes('Perdidas e canceladas não entram'), 'perdidas e canceladas explicitadas');
    assert.ok((await page.text('.dashboard-opportunity-series')).includes('Comparação: Período anterior de mesma duração'));
    assert.equal(seriesCalls(state).length, 1, 'uma chamada de série na carga inicial');
    const query = new URLSearchParams(seriesCalls(state)[0].query);
    assert.match(query.get('from'), /^\d{4}-\d{2}-\d{2}T00:00:00\.000Z$/, 'início UTC do período');
    assert.equal(query.get('bucketSize'), 'day');
    for (const forbidden of ['queueIds', 'channelIds', 'agentId']) assert.equal(query.get(forbidden), null, `${forbidden} não vai para a série de oportunidades`);
    assert.equal(/R\$/.test(await page.text('.dashboard-opportunity-series')), false, 'nenhum valor monetário no bloco');
    assert.deepEqual(page.pageErrors, []);
    await page.evaluate('document.querySelector("#dashboard-opportunity-series-title").scrollIntoView({ block: "start" })');
    await screenshot(page, 'desktop-1440-evolutivas-oportunidades.png');
  } finally {
    await page.close();
  }
});

test('troca de intervalo para mês refaz só as séries com bucketSize=month, em UTC', async () => {
  const state = newState();
  const page = await openQuick({ state });
  try {
    const opportunityBefore = seriesCalls(state).length;
    const attendanceBefore = attendanceSeriesCalls(state).length;
    await page.setFieldByLabel('Intervalo', 'month', { within: '.dashboard-series-heading' });
    await until(() => seriesCalls(state).length > opportunityBefore, 'série de oportunidades após troca para mês');
    await page.waitFor('document.querySelectorAll(".dashboard-opportunity-series article.dashboard-chart").length === 2 && !document.querySelector(".dashboard-opportunity-series .dashboard-state")', { label: 'série mensal renderizada' });
    assert.equal(new URLSearchParams(seriesCalls(state).at(-1).query).get('bucketSize'), 'month');
    assert.ok(attendanceSeriesCalls(state).length > attendanceBefore, 'Atendimento segue o mesmo seletor (comportamento atual)');
    assert.deepEqual(page.pageErrors, []);
  } finally {
    await page.close();
  }
});

test('sem flow.view: nenhuma chamada de série e nenhuma contagem; aviso de acesso no bloco', async () => {
  const state = newState({ permissions: PERMS_NO_FLOW });
  const page = await openQuick({ state });
  try {
    assert.equal(seriesCalls(state).length, 0, 'nenhuma chamada de série sem flow.view');
    assert.equal(salesCalls(state).length, 0, 'nenhuma chamada de vendas sem flow.view');
    const block = await page.text('.dashboard-opportunity-series');
    assert.ok(block.includes(SALES_DENIED), 'aviso de acesso');
    assert.equal(await page.evaluate('document.querySelectorAll(".dashboard-opportunity-series article.dashboard-chart").length'), 0, 'nenhum gráfico');
    assert.equal(await page.evaluate('document.querySelectorAll(".dashboard-opportunity-series [role=img]").length'), 0, 'nenhum dado acessível');
    assert.equal(await page.evaluate('document.querySelectorAll(".dashboard-opportunity-series .sr-only").length'), 0, 'nenhum dado oculto');
    assert.ok(attendanceSeriesCalls(state).length > 0, 'Atendimento continua disponível com dashboard.view e conv.view');
    assert.deepEqual(page.pageErrors, []);
    await page.evaluate('document.querySelector("#dashboard-opportunity-series-title").scrollIntoView({ block: "start" })');
    await screenshot(page, 'desktop-1440-evolutivas-sem-flow.png');
  } finally {
    await page.close();
  }
});

test('sem flow.value.view: contagens da série aparecem e nenhum campo monetário é renderizado', async () => {
  const state = newState({ permissions: PERMS_NO_VALUE });
  const page = await openQuick({ state });
  try {
    assert.equal(await page.evaluate('document.querySelectorAll(".dashboard-opportunity-series article.dashboard-chart").length'), 2);
    assert.equal(/R\$/.test(await page.bodyText()), false, 'nenhum valor monetário na página');
    assert.equal(/receita/i.test(await page.text('.dashboard-opportunity-series')), false, 'nenhuma menção a receita no bloco');
    assert.deepEqual(page.pageErrors, []);
  } finally {
    await page.close();
  }
});

test('erro da série de oportunidades: aviso e nova tentativa próprios; Atendimento continua intacto', async () => {
  const state = newState({ failSeriesOnce: true });
  const page = await openQuick({ state, waitReady: false });
  try {
    await page.waitFor('!!document.querySelector(".dashboard-opportunity-series [role=alert]")', { label: 'erro da série de oportunidades' });
    await page.waitFor('[...document.querySelectorAll(".dashboard-series-grid article.dashboard-chart")].filter((e) => !e.closest(".dashboard-opportunity-series")).length === 2', { label: 'Atendimento renderizado' });
    assert.ok((await page.text('.dashboard-opportunity-series [role=alert]')).includes(GENERIC_ERROR));
    // Atendimento (série) continua renderizado fora do bloco com erro.
    assert.equal(await page.evaluate('[...document.querySelectorAll(".dashboard-series-grid article.dashboard-chart")].filter((e) => !e.closest(".dashboard-opportunity-series")).length'), 2, 'gráficos de Atendimento preservados');
    assert.equal(await page.evaluate('document.querySelector("#dashboard-series-title").closest("section").querySelectorAll(":scope > .dashboard-state[role=alert]").length'), 0, 'nenhum erro na série de Atendimento');
    const attendanceBefore = attendanceSeriesCalls(state).length;
    const oppBefore = seriesCalls(state).length;
    await page.click('.dashboard-opportunity-series button', 'Tentar novamente');
    await until(() => seriesCalls(state).length > oppBefore, 'nova tentativa da série de oportunidades');
    await page.waitFor('document.querySelectorAll(".dashboard-opportunity-series article.dashboard-chart").length === 2', { label: 'série recuperada' });
    assert.equal(attendanceSeriesCalls(state).length, attendanceBefore, 'a nova tentativa não recarrega Atendimento');
    assert.deepEqual(page.pageErrors, []);
  } finally {
    await page.close();
  }
});

test('erro de Atendimento não apaga as oportunidades (isolamento na outra direção)', async () => {
  const state = newState({ failAttendanceSeriesOnce: true });
  const page = await openQuick({ state, waitReady: false });
  try {
    await page.waitFor('[...document.querySelectorAll(".dashboard-section > .dashboard-state")].some((e) => e.getAttribute("role") === "alert")', { label: 'erro de Atendimento' });
    await page.waitFor('document.querySelectorAll(".dashboard-opportunity-series article.dashboard-chart").length === 2', { label: 'oportunidades renderizadas' });
    assert.equal(await page.evaluate('document.querySelectorAll(".dashboard-opportunity-series [role=alert]").length'), 0, 'sem alerta no bloco de oportunidades');
    assert.deepEqual(page.pageErrors, []);
  } finally {
    await page.close();
  }
});

test('carregamento isolado: oportunidades em loading não escondem os gráficos de Atendimento', async () => {
  const state = newState({ delaySeriesMs: 700 });
  const page = await openQuick({ state, waitReady: false });
  try {
    await page.waitFor('!!document.querySelector(".dashboard-opportunity-series [role=status]")', { label: 'loading da série de oportunidades' });
    assert.ok((await page.text('.dashboard-opportunity-series [role=status]')).includes('Carregando série de oportunidades'));
    assert.equal(await page.evaluate('[...document.querySelectorAll(".dashboard-series-grid article.dashboard-chart")].filter((e) => !e.closest(".dashboard-opportunity-series")).length'), 2, 'Atendimento visível durante o loading das oportunidades');
    await page.waitFor('document.querySelectorAll(".dashboard-opportunity-series article.dashboard-chart").length === 2', { label: 'oportunidades carregadas após atraso' });
    assert.deepEqual(page.pageErrors, []);
  } finally {
    await page.close();
  }
});

test('intervalo grande demais (400 do servidor) mostra aviso específico de bucket, sem zero falso', async () => {
  const state = newState({ seriesRejectOnce: true });
  const page = await openQuick({ state, waitReady: false });
  try {
    await page.waitFor('!!document.querySelector(".dashboard-opportunity-series [role=alert]")', { label: 'aviso de intervalo' });
    assert.ok((await page.text('.dashboard-opportunity-series [role=alert]')).includes(RANGE_TOO_LARGE));
    assert.equal(await page.evaluate('document.querySelectorAll(".dashboard-opportunity-series article.dashboard-chart").length'), 0, 'nenhum zero falso');
    assert.deepEqual(page.pageErrors, []);
  } finally {
    await page.close();
  }
});

test('desktop: a série não depende dos filtros de Atendimento (fila não refaz a série)', async () => {
  const state = newState();
  const page = await openQuick({ state });
  try {
    const before = seriesCalls(state).length;
    await page.click('.dashboard-heading-actions button', 'Filtros');
    await page.setFieldByLabel('Fila de entrada', QUEUE_ID, { within: '.dashboard-filterbar' });
    await until(() => attendanceSeriesCalls(state).some((r) => new URLSearchParams(r.query).get('queueIds') === QUEUE_ID), 'Atendimento com fila');
    await sleep(300);
    assert.equal(seriesCalls(state).length, before, 'filtro de fila não refaz a série de oportunidades');
    assert.ok((await page.text('.dashboard-opportunity-series')).includes('filtros de fila, canal e agente não se aplicam a oportunidades'), 'aviso de filtros');
    assert.deepEqual(page.pageErrors, []);
  } finally {
    await page.close();
  }
});

test('mobile 390x844: gráficos em coluna única, sem rolagem horizontal', async () => {
  const state = newState();
  const page = await openQuick({ width: 390, height: 844, state });
  try {
    const columns = await page.evaluate('getComputedStyle(document.querySelector(".dashboard-opportunity-series .dashboard-series-grid")).gridTemplateColumns.split(" ").length');
    assert.equal(columns, 1, 'uma coluna em 390px');
    const overflow = await page.evaluate('document.documentElement.scrollWidth - document.documentElement.clientWidth');
    assert.ok(overflow <= 0, `sem rolagem horizontal (excesso: ${overflow}px)`);
    await page.evaluate('document.querySelector("#dashboard-opportunity-series-title").scrollIntoView({ block: "start" })');
    await screenshot(page, 'mobile-390-evolutivas-oportunidades.png');
    assert.deepEqual(page.pageErrors, []);
  } finally {
    await page.close();
  }
});
