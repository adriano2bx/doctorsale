// DSB-04 · "Ver todos" nas classificações de Dashboards (agentes, motivos, filas).
// UI real no Chrome headless via harness CDP, com /api/* respondido por fixtures SINTÉTICOS em memória.
// Não usa backend, banco, dados reais, credenciais ou rede externa. Requer frontend/dist construído.
// Captura de evidência opcional: defina DSB04_EVIDENCE_DIR para gravar PNGs nesse diretório.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { assertDistBuilt, launchChrome, openPage, serveDist } from './ui-harness.mjs';

const EVIDENCE = process.env.DSB04_EVIDENCE_DIR ? path.resolve(process.env.DSB04_EVIDENCE_DIR) : null;
const FROM = '2026-12-01T00:00:00.000Z';
const TO = '2027-01-01T00:00:00.000Z';
const QUEUE_FILTER = '00000000-0000-4000-8000-0000000000a1';
const TOTAL = 27;
const pad = (n) => String(n).padStart(2, '0');

// Dataset sintético: 27 grupos por classificação (contagem 1), exceto o agente 01 (contagem 2).
function buildDataset() {
  const agents = Array.from({ length: TOTAL }, (_, i) => ({ agentId: `agt-${pad(i + 1)}`, agentName: `Agente Sintético ${pad(i + 1)}`, count: i === 0 ? 2 : 1 }));
  const reasons = [
    ...Array.from({ length: TOTAL }, (_, i) => ({ reasonId: `rsn-${pad(i + 1)}`, reasonName: `Motivo Sintético ${pad(i + 1)}`, count: 1 })),
    { reasonId: null, reasonName: '(sem motivo)', count: 1 },
  ];
  const queues = Array.from({ length: TOTAL }, (_, i) => ({ queueId: `que-${pad(i + 1)}`, queueName: `Fila Sintética ${pad(i + 1)}`, count: 1 }));
  return { agents, reasons, queues };
}

const ME = {
  user: { id: 'u-dsb04-ui', name: 'QA Sintético', profile: { id: 'p-dsb04-ui', name: 'Consulta', isMaster: false } },
  conversationView: 'all',
  org: { id: 'org-dsb04-ui', name: 'Organização Sintética', slug: 'org-dsb04-ui', orgType: 'negocios' },
  permissions: ['dashboard.view', 'dashboard.quick.view', 'dashboard.attendance.view', 'dashboard.sales.view', 'conv.view'],
  features: { simulatedChannel: false },
  scope: {
    channels: [{ id: '00000000-0000-4000-8000-0000000000c1', name: 'Canal Sintético' }],
    queues: [{ id: QUEUE_FILTER, name: 'Fila Sintética Filtro', channelId: '00000000-0000-4000-8000-0000000000c1' }],
  },
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function attendanceBody(data) {
  return {
    period: { from: FROM, to: TO },
    metrics: {
      totalInbound: 28,
      timeMeanExpectancy: { value: 120, unit: 'seconds', displayFormat: '2m 0s', observations: 28 },
      timeMeanResponse: { status: 'unavailable', reason: 'Fixture sintética', observations: 0 },
      timeMeanAttendance: { value: 600, unit: 'seconds', displayFormat: '10m 0s', observations: 28 },
      enclosed: 28,
      pending: 0,
      enclosedByInactivity: { status: 'unavailable', reason: 'Fixture sintética' },
      inactive: { status: 'unavailable', reason: 'Fixture sintética' },
      emailMetrics: { status: 'unavailable', reason: 'Fixture sintética' },
    },
    byReason: data.reasons.slice(0, 10),
    byQueue: data.queues.slice(0, 10),
    byAgent: data.agents.slice(0, 10),
    limitations: { untrackedMetrics: [], unavailableReasons: 'Fixture sintética' },
  };
}

const seriesBody = { period: { from: FROM, to: TO }, buckets: [], comparison: { enabled: false, label: '', priorPeriod: { from: FROM, to: FROM }, buckets: [] } };

const KEYS = { agents: ['agentId', 'agentName'], reasons: ['reasonId', 'reasonName'], queues: ['queueId', 'queueName'] };
const LABEL = { agents: 'agentes', reasons: 'motivos', queues: 'filas' };

function rankingsReply(state, type, query) {
  const limit = Number(query.get('limit') ?? '25');
  const offset = Number(query.get('offset') ?? '0');
  if (state.popupEmpty) return { status: 200, json: { period: { from: FROM, to: TO }, type, items: [], page: { limit, offset, hasMore: false, nextOffset: null } } };
  const all = state.data[type];
  const slice = all.slice(offset, offset + limit).map((row) => {
    const out = {};
    if (type === 'agents') { out.agentId = row.agentId; out.agentName = row.agentName; }
    if (type === 'reasons') { out.reasonId = row.reasonId; out.reasonName = row.reasonName; }
    if (type === 'queues') { out.queueId = row.queueId; out.queueName = row.queueName; }
    out.count = row.count;
    return out;
  });
  const hasMore = offset + limit < all.length;
  return { status: 200, json: { period: { from: FROM, to: TO }, type, items: slice, page: { limit, offset, hasMore, nextOffset: hasMore ? offset + limit : null } } };
}

function makeMock(state) {
  return async (req) => {
    state.log.push({ method: req.method, path: req.path, query: req.query });
    if (req.method === 'GET' && req.path === '/api/me') return { status: 200, json: ME };
    if (req.method === 'GET' && req.path === '/api/dashboards/attendance') {
      return { status: 200, json: attendanceBody(state.data) };
    }
    if (req.method === 'GET' && req.path === '/api/dashboards/attendance/series') return { status: 200, json: seriesBody };
    if (req.method === 'GET' && req.path === '/api/dashboards/attendance/rankings') {
      const type = new URLSearchParams(req.query).get('type');
      if (state.failRankingsOnce) { state.failRankingsOnce = false; return { status: 500, json: { error: { code: 'fixture_error', message: 'Falha sintética' } } }; }
      if (state.delayRankingsMs) await sleep(state.delayRankingsMs);
      return rankingsReply(state, type, new URLSearchParams(req.query));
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
  if (EVIDENCE) await mkdir(path.join(EVIDENCE, 'screenshots'), { recursive: true });
});

after(async () => {
  await chrome?.close();
  await dist?.close();
});

function newState(overrides = {}) {
  const data = buildDataset();
  return { data: { agents: data.agents, reasons: data.reasons, queues: data.queues }, log: [], ...overrides };
}

async function openDashboard({ width = 1440, height = 900, state }) {
  const page = await openPage(chrome, makeMock(state));
  await page.cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 600 });
  await page.goto(`${dist.url}/`);
  await page.waitFor('[...document.querySelectorAll(".nav")].some((b) => b.textContent.includes("Dashboards"))', { label: 'menu Dashboards' });
  await page.click('.nav', 'Dashboards', { exact: false });
  await page.waitFor('!!document.querySelector(".dashboard-page")', { label: 'página Dashboards' });
  await page.click('.dashboard-tabs button', 'Atendimento');
  await page.waitFor('document.querySelectorAll(".dashboard-see-all").length === 3', { label: 'três acionadores Ver todos' });
  return page;
}

const clickSeeAll = (page, title) => page.evaluate(`(() => {
  const b = [...document.querySelectorAll('.dashboard-see-all')].find((e) => e.getAttribute('aria-label') === ${JSON.stringify(`Ver todos: ${title}`)});
  if (!b) return false; b.click(); return true;
})()`);

const dialogOpen = (page) => page.evaluate('document.querySelectorAll(".dashboard-modal[role=dialog]").length === 1');
const listItems = (page) => page.evaluate('document.querySelectorAll(".dashboard-ranking-list li").length');
const focusInsideDialog = (page) => page.evaluate('!!document.activeElement && !!document.activeElement.closest(".dashboard-modal")');

async function pressKey(page, key, code, keyCode) {
  await page.cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode: keyCode, nativeVirtualKeyCode: keyCode });
  await page.cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: keyCode, nativeVirtualKeyCode: keyCode });
}

async function screenshot(page, name) {
  if (!EVIDENCE) return;
  const { data } = await page.cdp.send('Page.captureScreenshot', { format: 'png' });
  await writeFile(path.join(EVIDENCE, 'screenshots', name), Buffer.from(data, 'base64'));
}

test('desktop: três acionadores "Ver todos" aparecem com mais de dez linhas', async () => {
  const state = newState();
  const page = await openDashboard({ state });
  try {
    const labels = await page.evaluate('[...document.querySelectorAll(".dashboard-see-all")].map((b) => b.getAttribute("aria-label"))');
    assert.deepEqual(labels, ['Ver todos: Agentes de atendimento', 'Ver todos: Motivos de encerramento', 'Ver todos: Atendimentos por fila']);
    const top10 = await page.evaluate('document.querySelectorAll(".dashboard-ranking ol li").length');
    assert.equal(top10, 30, 'visão rápida continua com 10 linhas por classificação');
  } finally {
    await page.close();
  }
});

test('desktop: popup abre, pagina, mantém período e foco, e devolve foco ao acionador', async () => {
  const state = newState();
  const page = await openDashboard({ state });
  try {
    assert.equal(await clickSeeAll(page, 'Agentes de atendimento'), true);
    await page.waitFor('document.querySelectorAll(".dashboard-ranking-list li").length === 25', { label: 'primeira página com 25 linhas' });
    assert.equal(await dialogOpen(page), true);
    assert.equal(await page.evaluate('document.querySelector(".dashboard-modal").getAttribute("aria-modal")'), 'true');
    assert.equal(await page.evaluate('document.querySelector(".dashboard-modal").getAttribute("aria-labelledby")'), 'dashboard-ranking-dialog-title');
    assert.equal(await page.evaluate('document.querySelector("#dashboard-ranking-dialog-title").textContent'), 'Agentes de atendimento: lista completa');
    await page.waitFor('document.querySelector(".dashboard-pagination [aria-live]").textContent.includes("Itens 1 a 25")', { label: 'faixa de itens 1–25' });
    assert.equal(await page.evaluate('document.querySelector(".dashboard-pagination button").disabled'), true, 'Anterior desabilitado na primeira página');
    assert.equal(await page.evaluate('document.querySelectorAll(".dashboard-pagination button")[1].disabled'), false, 'Próxima habilitada');
    assert.equal(await focusInsideDialog(page), true, 'foco inicial dentro do popup');
    assert.equal(await page.evaluate('document.querySelector(".dashboard-ranking-list li .dashboard-rank-name").textContent'), 'Agente Sintético 01');

    const attendanceCall = new URLSearchParams(state.log.filter((r) => r.path === '/api/dashboards/attendance').at(-1).query);
    const firstCall = state.log.filter((r) => r.path === '/api/dashboards/attendance/rankings').at(-1);
    const q1 = new URLSearchParams(firstCall.query);
    assert.equal(q1.get('type'), 'agents');
    assert.equal(q1.get('limit'), '25');
    assert.equal(q1.get('offset'), '0');
    assert.equal(q1.get('from'), attendanceCall.get('from'), 'mesmo período de início da visão rápida');
    assert.equal(q1.get('to'), attendanceCall.get('to'), 'mesmo período de fim da visão rápida');
    await screenshot(page, 'desktop-1440-popup-agentes-pagina-1.png');

    await page.click('.dashboard-pagination button', 'Próxima');
    await page.waitFor('document.querySelectorAll(".dashboard-ranking-list li").length === 2', { label: 'última página com 2 linhas' });
    assert.equal(await page.evaluate('document.querySelector(".dashboard-pagination [aria-live]").textContent'), 'Itens 26 a 27');
    assert.equal(await page.evaluate('document.querySelectorAll(".dashboard-pagination button")[1].disabled'), true, 'Próxima desabilitada no fim');
    assert.equal(await page.evaluate('document.querySelector(".dashboard-ranking-list li").getAttribute("value") ?? document.querySelector(".dashboard-ranking-list li .dashboard-rank").textContent'), '26');
    assert.equal(await page.evaluate('document.activeElement.id'), 'dashboard-ranking-dialog-title', 'foco vai ao título após mudar de página');
    const second = new URLSearchParams(state.log.filter((r) => r.path === '/api/dashboards/attendance/rankings').at(-1).query);
    assert.equal(second.get('offset'), '25');
    assert.equal(second.get('from'), attendanceCall.get('from'));
    assert.equal(second.get('to'), attendanceCall.get('to'));

    await page.click('.dashboard-pagination button', 'Anterior');
    await page.waitFor('document.querySelectorAll(".dashboard-ranking-list li").length === 25', { label: 'volta à primeira página' });

    await pressKey(page, 'Escape', 'Escape', 27);
    await page.waitFor('document.querySelectorAll(".dashboard-modal[role=dialog]").length === 0', { label: 'popup fechado com Esc' });
    assert.equal(await page.evaluate('document.activeElement.getAttribute("aria-label")'), 'Ver todos: Agentes de atendimento', 'foco retorna ao acionador');
    assert.deepEqual(page.pageErrors, []);
  } finally {
    await page.close();
  }
});

test('desktop: Tab mantém o foco preso dentro do popup', async () => {
  const state = newState();
  const page = await openDashboard({ state });
  try {
    await clickSeeAll(page, 'Motivos de encerramento');
    await page.waitFor('document.querySelectorAll(".dashboard-ranking-list li").length === 25', { label: 'motivos página 1' });
    for (let i = 0; i < 6; i++) {
      await pressKey(page, 'Tab', 'Tab', 9);
      assert.equal(await focusInsideDialog(page), true, `Tab ${i + 1} saiu do popup`);
    }
    await pressKey(page, 'Tab', 'Tab', 9, true);
    assert.equal(await focusInsideDialog(page), true, 'Shift+Tab saiu do popup');
    await pressKey(page, 'Escape', 'Escape', 27);
  } finally {
    await page.close();
  }
});

test('popup mantém filtros de fila e reconsulta com o mesmo escopo', async () => {
  const state = newState();
  const page = await openDashboard({ state });
  try {
    await page.click('button', 'Filtros', { exact: false });
    await page.setFieldByLabel('Fila de entrada', QUEUE_FILTER);
    await page.waitFor('document.querySelectorAll(".dashboard-see-all").length === 3', { label: 'atendimento recarregado com filtro' });
    await page.waitFor(`[...document.querySelectorAll(".dashboard-ranking-grid")].length === 1`, { label: 'grade de rankings' });
    const attendanceCalls = state.log.filter((r) => r.path === '/api/dashboards/attendance');
    const lastAttendance = new URLSearchParams(attendanceCalls.at(-1).query);
    assert.equal(lastAttendance.get('queueIds'), QUEUE_FILTER);

    await clickSeeAll(page, 'Atendimentos por fila');
    await page.waitFor('document.querySelectorAll(".dashboard-ranking-list li").length === 25', { label: 'filas página 1' });
    const call = new URLSearchParams(state.log.filter((r) => r.path === '/api/dashboards/attendance/rankings').at(-1).query);
    assert.equal(call.get('type'), 'queues');
    assert.equal(call.get('queueIds'), QUEUE_FILTER);
    assert.equal(call.get('from'), lastAttendance.get('from'));
    assert.equal(call.get('to'), lastAttendance.get('to'));
    await pressKey(page, 'Escape', 'Escape', 27);
  } finally {
    await page.close();
  }
});

test('popup: estado de carregamento, erro com nova tentativa e lista vazia', async () => {
  const state = newState({ failRankingsOnce: true, delayRankingsMs: 300 });
  const page = await openDashboard({ state });
  try {
    await clickSeeAll(page, 'Agentes de atendimento');
    await page.waitFor('document.querySelector(".dashboard-modal [role=status]") && document.querySelector(".dashboard-modal [role=status]").textContent.includes("Carregando lista completa")', { label: 'estado de carregamento' });
    await page.waitFor('!!document.querySelector(".dashboard-modal .dashboard-error")', { label: 'estado de erro' });
    assert.match(await page.text('.dashboard-modal .dashboard-error'), /Não foi possível carregar/);
    assert.equal(await page.evaluate('document.querySelectorAll(".dashboard-ranking-list li").length'), 0);
    await page.click('.dashboard-modal .dashboard-error button', 'Tentar novamente');
    await page.waitFor('document.querySelectorAll(".dashboard-ranking-list li").length === 25', { label: 'lista após nova tentativa' });
    await pressKey(page, 'Escape', 'Escape', 27);
  } finally {
    await page.close();
  }

  const empty = newState({ popupEmpty: true });
  const page2 = await openDashboard({ state: empty });
  try {
    await clickSeeAll(page2, 'Motivos de encerramento');
    await page2.waitFor('!!document.querySelector(".dashboard-modal .dashboard-empty")', { label: 'estado vazio' });
    assert.equal(await page2.text('.dashboard-modal .dashboard-empty'), 'Sem dados para este período e filtros.');
    assert.equal(await page2.evaluate('document.querySelectorAll(".dashboard-pagination button")[1].disabled'), true);
    await page2.click('.dashboard-modal-header button', 'Fechar');
    await page2.waitFor('document.querySelectorAll(".dashboard-modal[role=dialog]").length === 0', { label: 'fechado com Fechar' });
    assert.equal(await page2.evaluate('document.activeElement.getAttribute("aria-label")'), 'Ver todos: Motivos de encerramento');
  } finally {
    await page2.close();
  }
});

test('popup: motivos mantêm "(sem motivo)" por último na última página', async () => {
  const state = newState();
  const page = await openDashboard({ state });
  try {
    await clickSeeAll(page, 'Motivos de encerramento');
    await page.waitFor('document.querySelectorAll(".dashboard-ranking-list li").length === 25', { label: 'motivos página 1' });
    await page.click('.dashboard-pagination button', 'Próxima');
    await page.waitFor('document.querySelectorAll(".dashboard-ranking-list li").length === 3', { label: 'motivos página 2 com 3 linhas' });
    const names = await page.evaluate('[...document.querySelectorAll(".dashboard-ranking-list .dashboard-rank-name")].map((e) => e.textContent)');
    assert.deepEqual(names, ['Motivo Sintético 26', 'Motivo Sintético 27', '(sem motivo)']);
    await pressKey(page, 'Escape', 'Escape', 27);
  } finally {
    await page.close();
  }
});

test('mobile 390x844: acionadores e popup cabem sem rolagem horizontal', async () => {
  const state = newState();
  const page = await openDashboard({ width: 390, height: 844, state });
  try {
    assert.equal(await page.evaluate('document.documentElement.scrollWidth <= 390'), true, 'página sem overflow horizontal');
    assert.equal(await page.evaluate('document.querySelectorAll(".dashboard-see-all").length'), 3);
    await clickSeeAll(page, 'Atendimentos por fila');
    await page.waitFor('document.querySelectorAll(".dashboard-ranking-list li").length === 25', { label: 'filas página 1 em mobile' });
    const box = await page.evaluate(`(() => { const r = document.querySelector('.dashboard-modal').getBoundingClientRect(); return { width: r.width, left: r.left, right: r.right, bottom: r.bottom, scrollW: document.querySelector('.dashboard-modal').scrollWidth, clientW: document.querySelector('.dashboard-modal').clientWidth, viewport: window.innerWidth }; })()`);
    assert.ok(box.width <= 390, `popup mais largo que a tela: ${box.width}`);
    assert.ok(box.left >= 0 && box.right <= 390 + 0.5, 'popup dentro da largura da tela');
    assert.ok(box.scrollW <= box.clientW + 1, 'sem rolagem horizontal dentro do popup');
    assert.equal(await page.evaluate('document.documentElement.scrollWidth <= 390'), true, 'página com popup sem overflow horizontal');
    await page.click('.dashboard-pagination button', 'Próxima');
    await page.waitFor('document.querySelectorAll(".dashboard-ranking-list li").length === 2', { label: 'filas página 2 em mobile' });
    await screenshot(page, 'mobile-390-popup-filas-pagina-2.png');
    await pressKey(page, 'Escape', 'Escape', 27);
    await page.waitFor('document.querySelectorAll(".dashboard-modal[role=dialog]").length === 0', { label: 'fechado em mobile' });
    await screenshot(page, 'mobile-390-visao-atendimento.png');
  } finally {
    await page.close();
  }
});

test('desktop: captura do popup de agentes para evidência', async () => {
  const state = newState();
  const page = await openDashboard({ state });
  try {
    await clickSeeAll(page, 'Agentes de atendimento');
    await page.waitFor('document.querySelectorAll(".dashboard-ranking-list li").length === 25', { label: 'agentes página 1' });
    await screenshot(page, 'desktop-1440-popup-agentes-pagina-1-final.png');
    await pressKey(page, 'Escape', 'Escape', 27);
    if (EVIDENCE) await writeFile(path.join(EVIDENCE, 'ui-requests-desktop.json'), JSON.stringify(state.log.filter((r) => r.path.startsWith('/api/dashboards')), null, 2));
  } finally {
    await page.close();
  }
});
