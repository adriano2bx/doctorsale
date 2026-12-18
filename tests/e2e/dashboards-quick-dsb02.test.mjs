// DSB-02 · Dashboard Business · Visão rápida, bloco de oportunidades dentro de Conversão.
// UI real no Chrome headless via harness CDP, com /api/* respondido por fixtures SINTÉTICOS em memória.
// Não usa backend, banco, dados reais, credenciais ou rede externa. Requer frontend/dist construído.
// Evidência (PNG) gravada em artifacts/qa/dsb02-quickview-20261210/screenshots/ (sobrescrevível por DSB02_EVIDENCE_DIR).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertDistBuilt, launchChrome, openPage, serveDist } from './ui-harness.mjs';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const EVIDENCE = path.resolve(process.env.DSB02_EVIDENCE_DIR ?? path.join(ROOT, 'artifacts/qa/dsb02-quickview-20261210'));
const FROM = '2026-12-01T00:00:00.000Z';
const TO = '2027-01-01T00:00:00.000Z';
const QUEUE_ID = '00000000-0000-4000-8000-0000000000a1';
const LST_REASON = 'Indisponível: o vínculo flow → Lista Inteligente (LST-11) não existe no modelo nem no runtime local.';
const APPOINTMENTS_REASON = 'Indisponível: módulo Agenda de Serviços (AGD) ainda não disponível para esta organização.';
const SALES_DENIED = 'Este perfil não tem acesso autorizado aos indicadores de vendas.';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const ME_BASE = {
  user: { id: 'u-dsb02-ui', name: 'QA Sintético', profile: { id: 'p-dsb02-ui', name: 'Vendas', isMaster: false } },
  conversationView: 'all',
  org: { id: 'org-dsb02-ui', name: 'Organização Sintética', slug: 'org-dsb02-ui', orgType: 'negocios' },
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

// Forma de GET /api/dashboards/sales. Com valor: `revenue` presente; sem flow.value.view: chave omitida (não null nem zero).
function salesBody(withValue) {
  return {
    period: { from: FROM, to: TO },
    indicators: {
      opportunities: { generated: 10, won: 6, lost: 1, cancelled: 2, lostOrCancelled: 3 },
      ...(withValue ? { revenue: { generatedCents: 10187701, generatedWithoutValue: 3, closedCents: 206157, closedWithoutValue: 1 } } : {}),
      listConversion: { status: 'unavailable', reason: LST_REASON },
      ...(withValue ? { listRevenue: { status: 'unavailable', reason: LST_REASON } } : {}),
    },
    attribution: { wonWithoutActor: 1 },
  };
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

function seriesBody() {
  const buckets = [
    { timestamp: '2026-12-01T00:00:00.000Z', inbound: 3, attended: 2, enclosed: 1 },
    { timestamp: '2026-12-02T00:00:00.000Z', inbound: 5, attended: 4, enclosed: 3 },
  ];
  return { period: { from: FROM, to: TO }, buckets, comparison: { enabled: false, label: '', priorPeriod: { from: FROM, to: TO }, buckets: [] } };
}

function makeMock(state) {
  return async (req) => {
    state.log.push({ method: req.method, path: req.path, query: req.query });
    if (req.method === 'GET' && req.path === '/api/me') return { status: 200, json: { ...ME_BASE, permissions: state.permissions } };
    if (req.method === 'GET' && req.path === '/api/access/users') return { status: 200, json: { items: [] } };
    if (req.method === 'GET' && req.path === '/api/dashboards/attendance') return { status: 200, json: attendanceBody() };
    if (req.method === 'GET' && req.path === '/api/dashboards/attendance/series') return { status: 200, json: seriesBody() };
    // DSB-03: série de oportunidades (fixture sintético sem valores monetários).
    if (req.method === 'GET' && req.path === '/api/dashboards/sales/series') {
      return { status: 200, json: { period: { from: FROM, to: TO }, buckets: [{ timestamp: FROM, generated: 4, won: 2 }], comparison: { enabled: false, label: '', priorPeriod: { from: FROM, to: TO }, buckets: [] } } };
    }
    if (req.method === 'GET' && req.path === '/api/dashboards/conversion') {
      return { status: 200, json: { newLeads: 7, appointmentsScheduled: { status: 'unavailable', reason: APPOINTMENTS_REASON } } };
    }
    if (req.method === 'GET' && req.path === '/api/dashboards/sales') {
      if (state.failSalesOnce) { state.failSalesOnce = false; return { status: 500, json: { error: { code: 'fixture_error', message: 'Falha sintética' } } }; }
      if (state.delaySalesMs) await sleep(state.delaySalesMs);
      return { status: 200, json: salesBody(state.permissions.includes('flow.value.view')) };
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

/** Espera do lado Node (estado do log de chamadas), sem snapshot dentro da página. */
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
    await page.waitFor('!!document.querySelector("#dashboard-quick-opportunities-title") && !document.querySelector(".dashboard-section .dashboard-state") && document.querySelectorAll(".dashboard-metric").length >= 6', { label: 'Visão rápida carregada' });
  }
  return page;
}

/** Valor e detalhe de um cartão dentro do bloco de oportunidades, identificado pelo rótulo. */
const quickMetric = (page, label) => page.evaluate(`(() => {
  const m = [...document.querySelectorAll('.dashboard-subsection .dashboard-metric')].find((e) => e.querySelector(':scope > span')?.textContent === ${JSON.stringify(label)});
  if (!m) return null;
  return { value: m.querySelector('strong')?.textContent ?? '', detail: m.querySelector('small')?.textContent ?? '' };
})()`);

const salesCalls = (state) => state.log.filter((r) => r.path === '/api/dashboards/sales');
const attendanceCalls = (state) => state.log.filter((r) => r.path === '/api/dashboards/attendance');
const conversionCalls = (state) => state.log.filter((r) => r.path === '/api/dashboards/conversion');
async function screenshot(page, name) {
  const { data } = await page.cdp.send('Page.captureScreenshot', { format: 'png' });
  await writeFile(path.join(EVIDENCE, 'screenshots', name), Buffer.from(data, 'base64'));
}

test('desktop com flow.value.view: contagens e receitas da Visão rápida com centavos exatos', async () => {
  const state = newState();
  const page = await openQuick({ state });
  try {
    assert.deepEqual(await quickMetric(page, 'Oportunidades geradas'), { value: '10', detail: 'Criadas no período' });
    assert.deepEqual(await quickMetric(page, 'Oportunidades fechadas'), { value: '6', detail: 'Ganhas com fechamento no período' });
    assert.deepEqual(await quickMetric(page, 'Oportunidades perdidas'), { value: '1', detail: 'Perdidas com fechamento no período' });
    assert.deepEqual(await quickMetric(page, 'Oportunidades canceladas'), { value: '2', detail: 'Canceladas com fechamento no período' });
    assert.match((await quickMetric(page, 'Receita de oportunidades geradas')).value, /^R\$\s?101\.877,01$/);
    const closed = await quickMetric(page, 'Receita de oportunidades fechadas');
    assert.match(closed.value, /^R\$\s?2\.061,57$/);
    assert.equal(closed.detail, '1 sem valor informado, não somadas');
    assert.equal(salesCalls(state).length, 1, 'uma chamada de vendas na carga inicial');
    const conversionSection = await page.evaluate('document.querySelector("#dashboard-conversion-title").closest("section").textContent');
    assert.ok(conversionSection.includes('Novos leads'), 'novos leads seguem na Conversão');
    assert.ok(conversionSection.includes('Conversão de oportunidades de Listas Inteligentes'), 'conversão por Lista segue indisponível em Conversão');
    assert.equal(await quickMetric(page, 'Receita gerada por Lista Inteligente') !== null, true, 'receita por Lista indisponível, com dependência específica, apenas com flow.value.view');
    assert.match((await quickMetric(page, 'Receita gerada por Lista Inteligente')).detail, /LST-11/);
    await page.evaluate('document.querySelector("#dashboard-quick-opportunities-title").scrollIntoView({ block: "start" })');
    assert.deepEqual(page.pageErrors, []);
    await screenshot(page, 'desktop-1440-visao-rapida.png');
  } finally {
    await page.close();
  }
});

test('sem flow.value.view: contagens aparecem e nenhum valor, rótulo ou placeholder de receita é renderizado', async () => {
  const state = newState({ permissions: PERMS_NO_VALUE });
  const page = await openQuick({ state });
  try {
    assert.deepEqual(await quickMetric(page, 'Oportunidades fechadas'), { value: '6', detail: 'Ganhas com fechamento no período' });
    assert.equal(await quickMetric(page, 'Receita de oportunidades geradas'), null, 'sem cartão de receita gerada');
    assert.equal(await quickMetric(page, 'Receita de oportunidades fechadas'), null, 'sem cartão de receita fechada');
    assert.equal(/R\$/.test(await page.bodyText()), false, 'nenhum valor monetário na página');
    const conversionSection = await page.evaluate('document.querySelector("#dashboard-conversion-title").closest("section").textContent');
    assert.equal(/receita/i.test(conversionSection), false, 'nenhuma menção a receita na seção Conversão');
    assert.equal(/receita/i.test(await page.bodyText()), false, 'nenhum rótulo de receita na página');
    assert.equal(await page.evaluate('document.querySelectorAll(".dashboard-revenue-metrics").length'), 0, 'sem grupo de receita');
    assert.equal(await page.evaluate('document.querySelectorAll(".dashboard-opportunity-metrics .dashboard-metric").length'), 4);
    assert.equal(salesCalls(state).length, 1);
    assert.deepEqual(page.pageErrors, []);
    await screenshot(page, 'desktop-1440-visao-rapida-sem-valor.png');
  } finally {
    await page.close();
  }
});

test('sem flow.view: explicação de acesso indisponível e nenhuma chamada de vendas', async () => {
  const state = newState({ permissions: PERMS_NO_FLOW });
  const page = await openQuick({ state });
  try {
    const subsection = await page.text('.dashboard-subsection');
    assert.ok(subsection.includes(SALES_DENIED), 'explicação de acesso no bloco de oportunidades');
    assert.equal(await page.evaluate('document.querySelectorAll(".dashboard-opportunity-metrics").length'), 0);
    assert.equal(salesCalls(state).length, 0, 'nenhuma chamada de vendas sem flow.view');
    assert.equal(await page.evaluate('[...document.querySelectorAll(".dashboard-tabs button")].map((b) => b.textContent).join("|")'), 'Visão rápida|Atendimento');
    assert.deepEqual(page.pageErrors, []);
  } finally {
    await page.close();
  }
});

test('período: Semana e período personalizado recalculam vendas em UTC; a nota informa que fila, canal e agente não se aplicam', async () => {
  const state = newState();
  const page = await openQuick({ state });
  try {
    const before = salesCalls(state).length;
    await page.click('.dashboard-heading-actions button', 'Semana');
    await until(() => salesCalls(state).length > before, 'vendas após Semana');
    await page.waitFor('!document.querySelector(".dashboard-section .dashboard-state")', { label: 'Visão rápida após Semana' });
    const weekFrom = new URLSearchParams(salesCalls(state).at(-1).query).get('from');
    assert.match(weekFrom, /^\d{4}-\d{2}-\d{2}T00:00:00\.000Z$/, `início UTC da semana: ${weekFrom}`);

    const beforeCustom = salesCalls(state).length;
    await page.click('.dashboard-heading-actions button', 'Filtrar período');
    await page.setFieldByLabel('De', '2026-11-01', { within: '.dashboard-toolbar' });
    await page.setFieldByLabel('Até', '2026-11-30', { within: '.dashboard-toolbar' });
    await page.click('.dashboard-toolbar button', 'Aplicar período');
    await until(() => salesCalls(state).length > beforeCustom, 'vendas após período personalizado');
    await page.waitFor('!document.querySelector(".dashboard-section .dashboard-state")', { label: 'Visão rápida após período' });
    const custom = new URLSearchParams(salesCalls(state).at(-1).query);
    assert.equal(custom.get('from'), '2026-11-01T00:00:00.000Z');
    assert.equal(custom.get('to'), '2026-12-01T00:00:00.000Z', 'fim exclusivo após o dia 30');
    assert.equal(custom.get('queueIds'), null);
    assert.equal(custom.get('channelIds'), null);
    assert.equal(custom.get('agentId'), null);
    assert.ok((await page.text('.dashboard-subsection')).includes('Filtros de fila, canal e agente não se aplicam'));
    assert.deepEqual(page.pageErrors, []);
  } finally {
    await page.close();
  }
});

test('filtro de fila (Atendimento) não refaz a chamada de vendas nem entra no bloco de oportunidades', async () => {
  const state = newState();
  const page = await openQuick({ state });
  try {
    const salesBefore = salesCalls(state).length;
    const attendanceBefore = attendanceCalls(state).length;
    await page.click('.dashboard-heading-actions button', 'Filtros');
    await page.setFieldByLabel('Fila de entrada', QUEUE_ID, { within: '.dashboard-filterbar' });
    await until(() => attendanceCalls(state).length > attendanceBefore, 'atendimento refiltrado');
    await sleep(300);
    assert.equal(salesCalls(state).length, salesBefore, 'filtro de fila não refaz vendas');
    assert.equal(new URLSearchParams(attendanceCalls(state).at(-1).query).get('queueIds'), QUEUE_ID, 'atendimento recebe o filtro');
    assert.deepEqual(page.pageErrors, []);
  } finally {
    await page.close();
  }
});

test('erro só em Vendas: os demais blocos permanecem e "Tentar novamente" recarrega apenas o bloco de oportunidades', async () => {
  const state = newState({ failSalesOnce: true });
  const page = await openQuick({ state, waitReady: false });
  try {
    await page.waitFor('[...document.querySelectorAll(".dashboard-subsection [role=alert]")].some((e) => e.textContent.includes("Não foi possível carregar os dados"))', { label: 'alerta de vendas na Visão rápida' });
    assert.equal(await page.evaluate('document.querySelectorAll(".dashboard-section [role=alert]").length'), 1, 'somente um alerta: o de vendas');
    assert.equal(await page.evaluate('document.querySelectorAll(".dashboard-metric").length >= 9'), true, 'Atendimento e Conversão seguem visíveis');
    assert.equal(await page.evaluate('document.querySelectorAll(".dashboard-opportunity-metrics").length'), 0);
    const attendanceBefore = attendanceCalls(state).length;
    const conversionBefore = conversionCalls(state).length;
    await page.click('.dashboard-subsection [role=alert] button', 'Tentar novamente');
    await page.waitFor('document.querySelectorAll(".dashboard-subsection .dashboard-metric").length === 7', { label: 'oportunidades após nova tentativa' });
    assert.equal(salesCalls(state).length, 2, 'uma falha e uma nova tentativa');
    assert.equal(attendanceCalls(state).length, attendanceBefore, 'atendimento não recarregado');
    assert.equal(conversionCalls(state).length, conversionBefore, 'conversão não recarregada');
    assert.deepEqual(page.pageErrors, []);
  } finally {
    await page.close();
  }
});

test('carregamento: estado de loading acessível do bloco de oportunidades antes da resposta', async () => {
  const state = newState({ delaySalesMs: 900 });
  const page = await openQuick({ state, waitReady: false });
  try {
    await page.waitFor('[...document.querySelectorAll("[role=status]")].some((e) => e.textContent.includes("Carregando indicadores de oportunidades"))', { label: 'loading de oportunidades' });
    await page.waitFor('document.querySelectorAll(".dashboard-subsection .dashboard-metric").length === 7', { label: 'oportunidades após loading', timeout: 6000 });
    assert.deepEqual(page.pageErrors, []);
  } finally {
    await page.close();
  }
});

test('mobile 390x844: cartões em coluna única, sem rolagem horizontal', async () => {
  const state = newState();
  const page = await openQuick({ width: 390, height: 844, state });
  try {
    const overflow = await page.evaluate('document.documentElement.scrollWidth - document.documentElement.clientWidth');
    assert.ok(overflow <= 0, `rolagem horizontal de ${overflow}px`);
    const columns = await page.evaluate('getComputedStyle(document.querySelector(".dashboard-opportunity-metrics")).gridTemplateColumns.split(" ").length');
    assert.equal(columns, 1, 'uma coluna em 390px');
    await page.evaluate('document.querySelector("#dashboard-quick-opportunities-title").scrollIntoView({ block: "start" })');
    await screenshot(page, 'mobile-390-visao-rapida.png');
    assert.deepEqual(page.pageErrors, []);
  } finally {
    await page.close();
  }
});

test('mobile 390x844 sem flow.value.view: sem valores e sem rolagem horizontal', async () => {
  const state = newState({ permissions: PERMS_NO_VALUE });
  const page = await openQuick({ width: 390, height: 844, state });
  try {
    assert.equal(/R\$/.test(await page.bodyText()), false);
    const overflow = await page.evaluate('document.documentElement.scrollWidth - document.documentElement.clientWidth');
    assert.ok(overflow <= 0, `rolagem horizontal de ${overflow}px`);
    await page.evaluate('document.querySelector("#dashboard-quick-opportunities-title").scrollIntoView({ block: "start" })');
    await screenshot(page, 'mobile-390-visao-rapida-sem-valor.png');
    assert.deepEqual(page.pageErrors, []);
  } finally {
    await page.close();
  }
});
