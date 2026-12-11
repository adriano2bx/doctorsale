// UI regression for LST server pagination. Synthetic fixtures only; no backend, database, or external network.
// Requires frontend/dist to be built. Uses the existing dependency-free CDP harness.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { assertDistBuilt, launchChrome, openPage, serveDist } from './ui-harness.mjs';

const ok = (json) => ({ status: 200, json });
const ME = {
  user: { id: 'u-lst-ui', name: 'QA Sintético', profile: { id: 'p-lst-ui', name: 'Consulta', isMaster: false } },
  conversationView: 'none',
  org: { id: 'org-lst-ui', name: 'Organização Sintética', slug: 'org-lst-ui', orgType: 'saude' },
  permissions: ['lst.view'],
  features: { simulatedChannel: false },
  scope: { channels: [], queues: [] },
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

function list(offset, count, prefix) {
  return Array.from({ length: count }, (_, i) => ({
    id: `${prefix}-${offset + i + 1}`,
    name: `${prefix} ${offset + i + 1}`,
    status: 'draft',
    channel: 'whatsapp',
    validUntil: '2099-12-31',
    itemCount: 1,
    revision: 1,
    updatedAt: '2026-12-09T12:00:00Z',
    publishedAt: null,
    endedAt: null,
  }));
}

async function openLists({ total, prefix }) {
  const requests = [];
  const page = await openPage(chrome, async (req) => {
    requests.push(req);
    if (req.method === 'GET' && req.path === '/api/me') return ok(ME);
    if (req.method === 'GET' && req.path === '/api/products') return ok({ items: [] });
    if (req.method === 'GET' && req.path === '/api/lst/lists') {
      const qs = new URLSearchParams(req.query);
      const offset = Number(qs.get('offset') ?? '0');
      const limit = Number(qs.get('limit') ?? '20');
      const count = Math.min(limit, Math.max(0, total - offset));
      return ok({ items: list(offset, count, prefix), limit, offset, hasMore: offset + count < total });
    }
    return { status: 404, json: { error: { code: 'fixture_not_found', message: 'Fixture sintética ausente' } } };
  });

  await page.cdp.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await page.goto(`${dist.url}/`);
  await page.waitFor('[...document.querySelectorAll(".nav")].some((b) => b.textContent.includes("Listas Inteligentes"))', { label: 'menu Listas Inteligentes' });
  await page.click('.nav', 'Listas Inteligentes', { exact: false });
  await page.waitFor('document.querySelector(".dsp-pager") && document.querySelectorAll("[aria-label=\\"Listas inteligentes\\"] li").length > 0', { label: 'lista e paginador LST' });
  return { page, requests };
}

async function pagerState(page) {
  return page.evaluate(`(() => {
    const nav = document.querySelector('.dsp-pager');
    const next = nav?.querySelector('button:last-child');
    return {
      disabled: next?.disabled ?? null,
      text: next?.textContent.trim() ?? null,
      count: document.querySelectorAll('[aria-label="Listas inteligentes"] li').length,
    };
  })()`);
}

test('LST: exatamente 20 resultados e hasMore=false desabilita Próxima', async () => {
  const { page, requests } = await openLists({ total: 20, prefix: 'Lista exata' });
  try {
    const state = await pagerState(page);
    assert.deepEqual(state, { disabled: true, text: 'Próxima', count: 20 });
    assert.equal(requests.filter((r) => r.path === '/api/lst/lists').length, 1);
    assert.equal(requests.some((r) => r.path === '/api/lst/lists' && new URLSearchParams(r.query).get('offset') === '20'), false);
  } finally {
    await page.close();
  }
});

test('LST: 21 resultados habilitam a próxima página e a última página a desabilita', async () => {
  const { page, requests } = await openLists({ total: 21, prefix: 'Lista paginada' });
  try {
    assert.deepEqual(await pagerState(page), { disabled: false, text: 'Próxima', count: 20 });
    await page.click('.dsp-pager button:last-child', 'Próxima');
    await page.waitFor('document.querySelector(".dsp-pager") && [...document.querySelectorAll("[aria-label=\\"Listas inteligentes\\"] li")].some((li) => li.textContent.includes("Lista paginada 21"))', { label: 'último item da segunda página' });
    assert.deepEqual(await pagerState(page), { disabled: true, text: 'Próxima', count: 1 });
    assert.equal(requests.filter((r) => r.path === '/api/lst/lists').length, 2);
    assert.equal(new URLSearchParams(requests.filter((r) => r.path === '/api/lst/lists')[1].query).get('offset'), '20');
  } finally {
    await page.close();
  }
});
