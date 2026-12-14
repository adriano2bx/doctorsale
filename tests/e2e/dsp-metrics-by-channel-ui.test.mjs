// DSP-02 UI smoke with synthetic API responses only; no external provider or send is invoked.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { assertDistBuilt, launchChrome, openPage, serveDist } from './ui-harness.mjs';

const ok = (json) => ({ status: 200, json });
const baseMe = (permissions) => ({
  user: { id: 'u-dsp-metrics', name: 'QA Sintético', profile: { id: 'p-dsp-metrics', name: 'Consulta', isMaster: false } },
  conversationView: 'none',
  org: { id: 'org-dsp-metrics', name: 'Organização Sintética', slug: 'org-dsp-metrics', orgType: 'business' },
  permissions,
  features: { simulatedChannel: false },
  scope: { channels: [], queues: [] },
});

let chrome;
let dist;
before(async () => { assertDistBuilt(); dist = await serveDist(); chrome = await launchChrome(); });
after(async () => { await chrome?.close(); await dist?.close(); });

async function openMetrics(permissions) {
  const requests = [];
  const page = await openPage(chrome, async (req) => {
    requests.push(req);
    if (req.method === 'GET' && req.path === '/api/me') return ok(baseMe(permissions));
    if (req.method === 'GET' && req.path === '/api/dsp/campaigns') return ok({ items: [], limit: 20, offset: 0, hasMore: false });
    if (req.method === 'GET' && req.path === '/api/dsp/metrics/by-channel') return ok({
      scope: 'organization_all_time', notSent: true, unavailableReason: 'sem eventos reais de provedor persistidos',
      items: [
        { channel: 'whatsapp', campaigns: 4, simulatedCampaigns: 1, simulatedRuns: 1, simulatedAudienceNotSent: 3, delivered: null, read: null, clicks: null, responses: null, conversions: null, failures: null, costCents: null },
        { channel: 'telegram', campaigns: 0, simulatedCampaigns: 0, simulatedRuns: 0, simulatedAudienceNotSent: 0, delivered: null, read: null, clicks: null, responses: null, conversions: null, failures: null, costCents: null },
        { channel: 'email', campaigns: 0, simulatedCampaigns: 0, simulatedRuns: 0, simulatedAudienceNotSent: 0, delivered: null, read: null, clicks: null, responses: null, conversions: null, failures: null, costCents: null },
      ],
    });
    return { status: 404, json: { error: { code: 'fixture_missing', message: 'Fixture sintética ausente' } } };
  });
  await page.goto(`${dist.url}/`);
  await page.waitFor('[...document.querySelectorAll(".nav")].some((b) => b.textContent.includes("Central de Disparos"))', { label: 'menu Central de Disparos' });
  await page.click('.nav', 'Central de Disparos', { exact: false });
  return { page, requests };
}

test('DSP-02 mostra cartões por canal e deixa explícito que simulações não foram enviadas', async () => {
  const { page, requests } = await openMetrics(['dsp.view', 'dsp.report']);
  try {
    try { await page.waitFor("document.querySelectorAll('article[role=listitem]').length === 3", { label: 'três cartões de canal' }); }
    catch (err) { throw new Error(`${err.message}; requisicoes=${requests.map((r) => `${r.method} ${r.path}`).join(',')}; erros_js=${page.pageErrors.join('|')}`); }
    const rendered = await page.evaluate(`(() => ({ text: document.querySelector('[aria-label="Indicadores por canal"]')?.innerText ?? '', cards: [...document.querySelectorAll('[aria-label="Indicadores por canal"] article')].map((e) => e.getAttribute('aria-label')) }))()`);
    assert.deepEqual(rendered.cards, ['WhatsApp', 'Telegram', 'E-mail em massa']);
    assert.match(rendered.text, /Simulações locais · não enviadas/);
    assert.match(rendered.text, /Público simulado · não enviado/);
    assert.match(rendered.text, /indisponíveis \(sem eventos reais de provedor persistidos\)/);
    assert.equal(requests.filter((r) => r.path === '/api/dsp/metrics/by-channel').length, 1);
  } finally { await page.close(); }
});

test('DSP-02 oculta cartões e não chama a rota sem dsp.report', async () => {
  const { page, requests } = await openMetrics(['dsp.view']);
  try {
    await page.waitFor("document.querySelector('#camp-title')", { label: 'tela de campanhas carregada' });
    assert.equal(await page.evaluate("document.querySelector('#channel-metrics-title') === null"), true);
    assert.equal(requests.some((r) => r.path === '/api/dsp/metrics/by-channel'), false);
  } finally { await page.close(); }
});
