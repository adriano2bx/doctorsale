// UI DSP-07 (fatia local): tipo de campanha no passo de criação e edição de rascunho.
// Fixtures sintéticos em navegador: sem backend, sem banco e sem rede externa. A evidência de API e PostgreSQL
// vem de backend/test/dsp07-*.test.ts; esta suíte não prova persistência real.
// Requer frontend/dist construído (npm run build em frontend/).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { assertDistBuilt, launchChrome, openPage, serveDist } from './ui-harness.mjs';

const ok = (json) => ({ status: 200, json });
const ME = {
  user: { id: 'u-dsp07-ui', name: 'QA Sintético', profile: { id: 'p-dsp07-ui', name: 'Gestão sintética', isMaster: false } },
  conversationView: 'none',
  org: { id: 'org-dsp07-ui', name: 'Organização Sintética', slug: 'org-dsp07-ui', orgType: 'saude' },
  permissions: ['dsp.view', 'dsp.manage', 'lst.view'],
  features: { simulatedChannel: false },
  scope: { channels: [], queues: [] },
};
const LIST = {
  id: 'lst-dsp07-ui', name: 'Lista sintética DSP-07', status: 'published', channel: 'whatsapp', validUntil: '2099-12-31',
  itemCount: 1, revision: 1, updatedAt: '2026-12-10T12:00:00Z', publishedAt: '2026-12-10T12:00:00Z', endedAt: null,
};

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

function campaign(overrides) {
  return {
    id: 'camp-dsp07-draft', name: 'Campanha sintética DSP-07', channel: 'whatsapp', kind: 'Promoção', source: 'Lista inteligente',
    status: 'draft', audienceSize: 0, listId: LIST.id, sourceCampaignId: null, scheduledAt: null, revision: 1,
    createdAt: '2026-12-10T12:00:00Z', simulatedAt: null, endedAt: null,
    scheduleType: 'pontual', recurrenceFrequency: null, notSent: true, automaticDispatch: false,
    ...overrides,
  };
}

/** Estado em memória do fixture: cada requisição de escrita fica registrada para conferência do corpo. */
async function openCentral(store, { permissions = ME.permissions } = {}) {
  const page = await openPage(chrome, async (req) => {
    if (req.method === 'GET' && req.path === '/api/me') return ok({ ...ME, permissions });
    if (req.method === 'GET' && req.path === '/api/lst/lists') return ok({ items: [LIST], limit: 20, offset: 0, hasMore: false });
    if (req.method === 'GET' && req.path === '/api/dsp/campaigns') {
      return ok({ items: store.campaigns, limit: 20, offset: 0, hasMore: false });
    }
    const detail = req.path.match(/^\/api\/dsp\/campaigns\/([^/]+)$/);
    if (req.method === 'GET' && detail) {
      const found = store.campaigns.find((c) => c.id === detail[1]);
      return found ? ok(found) : { status: 404, json: { error: { code: 'not_found', message: 'Campanha não encontrada' } } };
    }
    if (req.method === 'GET' && /\/api\/dsp\/campaigns\/[^/]+\/metrics$/.test(req.path)) {
      return ok({ campaignId: store.campaigns[0]?.id, channel: 'whatsapp', notSent: true, simulatedRuns: 0, audienceSize: 0, candidateStates: {}, delivered: null, read: null, clicks: null, responses: null, conversions: null, failures: null, costCents: null, unavailableReason: 'sem provedor (fixture)' });
    }
    if (req.method === 'GET' && /\/recipients/.test(req.path)) return ok({ items: [], count: 0, limit: 20, offset: 0, hasMore: false });
    if (req.method === 'POST' && req.path === '/api/dsp/campaigns') {
      const created = campaign({ id: `camp-dsp07-new-${store.campaigns.length + 1}`, name: req.body?.name ?? LIST.name, scheduleType: req.body?.scheduleType ?? 'pontual', recurrenceFrequency: req.body?.recurrenceFrequency ?? null });
      store.campaigns.unshift(created);
      return { status: 201, json: created };
    }
    const sim = req.path.match(/^\/api\/dsp\/campaigns\/([^/]+)\/simulate$/);
    if (req.method === 'POST' && sim) {
      const idx = store.campaigns.findIndex((c) => c.id === sim[1]);
      if (idx < 0) return { status: 404, json: { error: { code: 'not_found', message: 'Campanha não encontrada' } } };
      const next = { ...store.campaigns[idx], status: 'simulated', simulatedAt: '2026-12-10T13:00:00Z', revision: store.campaigns[idx].revision + 1 };
      store.campaigns[idx] = next;
      return ok(next);
    }
    const put = req.path.match(/^\/api\/dsp\/campaigns\/([^/]+)$/);
    if (req.method === 'PUT' && put) {
      const idx = store.campaigns.findIndex((c) => c.id === put[1]);
      if (idx < 0) return { status: 404, json: { error: { code: 'not_found', message: 'Campanha não encontrada' } } };
      const next = { ...store.campaigns[idx], scheduleType: req.body.scheduleType, recurrenceFrequency: req.body.recurrenceFrequency ?? null, name: req.body.name ?? store.campaigns[idx].name, revision: store.campaigns[idx].revision + 1 };
      store.campaigns[idx] = next;
      return ok(next);
    }
    return { status: 404, json: { error: { code: 'fixture_not_found', message: 'Fixture sintética ausente' } } };
  });
  await page.cdp.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await page.goto(`${dist.url}/`);
  await page.waitFor('[...document.querySelectorAll(".nav")].some((b) => b.textContent.includes("Central de Disparos"))', { label: 'menu Central de Disparos' });
  await page.click('.nav', 'Central de Disparos', { exact: false });
  await page.waitFor('[...document.querySelectorAll("button")].some((b) => b.textContent.trim() === "Nova campanha")', { label: 'botão Nova campanha' });
  return page;
}

const writes = (page) => page.requests.filter((r) => r.method === 'POST' || r.method === 'PUT');

test('DSP-07: nova campanha mostra Pontual marcado, Recorrente e Permanente indisponível, sem frequência', async () => {
  const store = { campaigns: [] };
  const page = await openCentral(store);
  try {
    await page.click('button', 'Nova campanha');
    await page.waitFor('[...document.querySelectorAll("fieldset.dsp-type legend")].some((l) => l.textContent.trim() === "Tipo de campanha")', { label: 'bloco Tipo de campanha' });
    const state = await page.evaluate(`(() => {
      const radios = [...document.querySelectorAll('input[name="camp-schedule-type"]')];
      return {
        values: radios.map((r) => r.value),
        checked: radios.find((r) => r.checked)?.value ?? null,
        permanenteDisabled: radios.find((r) => r.value === 'permanente')?.disabled ?? null,
        frequencySelect: Boolean(document.querySelector('form.dsp-form select option[value="mensal"]')),
      };
    })()`);
    assert.deepEqual(state, { values: ['pontual', 'recorrente', 'permanente'], checked: 'pontual', permanenteDisabled: true, frequencySelect: false });
  } finally {
    await page.close();
  }
});

test('DSP-07: recorrente exige frequência antes de criar rascunho; com frequência envia tipo e frequência', async () => {
  const store = { campaigns: [] };
  const page = await openCentral(store);
  try {
    await page.click('button', 'Nova campanha');
    await page.waitFor('document.querySelector(\'input[name="camp-schedule-type"][value="recorrente"]\')', { label: 'opção Recorrente' });
    await page.setField('#camp-list', LIST.id);
    await page.click('input[name="camp-schedule-type"][value="recorrente"]', null);
    await page.waitFor('document.querySelector("#camp-frequency")', { label: 'seletor de frequência' });
    await page.click('button.primary', 'Salvar rascunho', { exact: false });
    await page.waitFor('[...document.querySelectorAll("form.dsp-form .notice, form.dsp-form [role=alert], form.dsp-form p")].some((n) => n.textContent.includes("Escolha a frequência"))', { label: 'erro de frequência' });
    assert.equal(writes(page).length, 0, 'nenhuma escrita sem frequência');

    await page.setField('#camp-frequency', 'mensal');
    await page.click('button.primary', 'Salvar rascunho', { exact: false });
    await page.waitFor('[...document.querySelectorAll("form.dsp-form")].length === 0', { label: 'formulário fechado após salvar' });
    const post = writes(page).find((r) => r.method === 'POST' && r.path === '/api/dsp/campaigns');
    assert.ok(post, 'POST de criação enviado');
    assert.equal(post.body.scheduleType, 'recorrente');
    assert.equal(post.body.recurrenceFrequency, 'mensal');
    assert.equal(post.body.listId, LIST.id);
    assert.equal(post.body.channel, 'whatsapp');
    assert.equal(Object.keys(post.body).some((k) => /phone|email|contact/i.test(k)), false, 'corpo sem campos de contato');
  } finally {
    await page.close();
  }
});

test('DSP-07: editar rascunho carrega o tipo atual, troca para pontual e envia revisão com frequência nula', async () => {
  const store = { campaigns: [campaign({ scheduleType: 'recorrente', recurrenceFrequency: 'quinzenal', revision: 3 })] };
  const page = await openCentral(store);
  try {
    await page.waitFor('[...document.querySelectorAll("button")].some((b) => b.textContent.includes("Campanha sintética DSP-07"))', { label: 'campanha na lista' });
    await page.click('button', 'Campanha sintética DSP-07', { exact: false });
    await page.waitFor('[...document.querySelectorAll("button")].some((b) => b.textContent.trim() === "Editar rascunho")', { label: 'botão Editar rascunho' });
    await page.click('button', 'Editar rascunho');
    await page.waitFor('document.querySelector(\'input[name="camp-schedule-type"][value="recorrente"]\')?.checked', { label: 'tipo Recorrente carregado' });
    assert.equal(await page.evaluate('document.querySelector("#camp-frequency").value'), 'quinzenal');

    await page.click('input[name="camp-schedule-type"][value="pontual"]', null);
    await page.waitFor('!document.querySelector("#camp-frequency")', { label: 'seletor de frequência oculto' });
    await page.click('button.primary', 'Salvar rascunho', { exact: false });
    await page.waitFor('!document.querySelector("form.dsp-form")', { label: 'salvamento concluído' });
    const put = writes(page).find((r) => r.method === 'PUT');
    assert.ok(put, 'PUT de edição enviado');
    assert.equal(put.body.scheduleType, 'pontual');
    assert.equal(put.body.recurrenceFrequency, null);
    assert.equal(put.body.expectedRevision, 3);
  } finally {
    await page.close();
  }
});

test('DSP-07: campanha simulada mostra o tipo e não oferece edição', async () => {
  const store = { campaigns: [campaign({ id: 'camp-dsp07-sim', status: 'simulated', scheduleType: 'recorrente', recurrenceFrequency: 'mensal', audienceSize: 0, simulatedAt: '2026-12-10T13:00:00Z', revision: 4 })] };
  const page = await openCentral(store);
  try {
    await page.waitFor('[...document.querySelectorAll("button")].some((b) => b.textContent.includes("Campanha sintética DSP-07"))', { label: 'campanha na lista' });
    await page.click('button', 'Campanha sintética DSP-07', { exact: false });
    await page.waitFor('[...document.querySelectorAll("dl dt")].some((d) => d.textContent.trim() === "Tipo")', { label: 'linha Tipo no detalhe' });
    const row = await page.evaluate(`(() => {
      const dt = [...document.querySelectorAll("dl dt")].find((d) => d.textContent.trim() === "Tipo");
      return dt?.nextElementSibling?.textContent.trim() ?? null;
    })()`);
    assert.equal(row, 'Recorrente · mensal');
    const edit = await page.evaluate(`[...document.querySelectorAll("button")].some((b) => b.textContent.trim() === "Editar rascunho")`);
    assert.equal(edit, false, 'simulada não oferece Editar rascunho');
    assert.equal(writes(page).length, 0);
  } finally {
    await page.close();
  }
});

test('DSP-07: simular campanha recorrente mostra simulação única local, sem recorrência ativa', async () => {
  const store = { campaigns: [campaign({ id: 'camp-dsp07-sim-rec', name: 'Campanha recorrente simulada', scheduleType: 'recorrente', recurrenceFrequency: 'mensal', revision: 2 })] };
  const page = await openCentral(store, { permissions: [...ME.permissions, 'dsp.launch'] });
  try {
    await page.waitFor('[...document.querySelectorAll("button")].some((b) => b.textContent.includes("Campanha recorrente simulada"))', { label: 'campanha recorrente na lista' });
    await page.click('button', 'Campanha recorrente simulada', { exact: false });
    await page.waitFor('[...document.querySelectorAll("button")].some((b) => b.textContent.trim() === "Simular disparo — não enviado")', { label: 'botão de simulação' });
    const before = await page.evaluate('document.body.innerText.includes("Simulação única local, não enviada")');
    assert.equal(before, false, 'sem aviso de simulação antes de simular');

    await page.click('.dsp-check input[type="checkbox"]', null);
    await page.click('button.primary', 'Simular disparo — não enviado');
    await page.waitFor('document.body.innerText.includes("Simulação única local, não enviada")', { label: 'aviso de simulação única' });

    const sim = writes(page).find((r) => r.method === 'POST' && /\/simulate$/.test(r.path));
    assert.ok(sim, 'POST de simulação enviado');
    assert.equal(sim.body.confirmNotSent, true);
    assert.equal(store.campaigns[0].status, 'simulated');

    const text = await page.evaluate('document.body.innerText');
    assert.match(text, /nenhuma recorrência está ativa/);
    assert.match(text, /sem envio e sem repetição automática/);
    const tipo = await page.evaluate(`(() => {
      const dt = [...document.querySelectorAll("dl dt")].find((d) => d.textContent.trim() === "Tipo");
      return dt?.nextElementSibling?.textContent.trim() ?? null;
    })()`);
    assert.equal(tipo, 'Recorrente · mensal', 'o tipo cadastrado continua visível, sem virar recorrência ativa');
    assert.equal(await page.evaluate('[...document.querySelectorAll("button")].some((b) => b.textContent.trim() === "Simular disparo — não enviado")'), false, 'não simula de novo');
    assert.equal(await page.evaluate('[...document.querySelectorAll("button")].some((b) => b.textContent.trim() === "Editar rascunho")'), false, 'simulada não oferece edição');
  } finally {
    await page.close();
  }
});
