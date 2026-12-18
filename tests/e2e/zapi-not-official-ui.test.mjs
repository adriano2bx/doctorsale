// C-16: alerta e selo Z-API na UI com provedores sintéticos; nenhuma conexão externa.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { assertDistBuilt, launchChrome, openPage, serveDist } from './ui-harness.mjs';

const me = {
  user: { id: '20000000-0000-4000-8000-000000000001', name: 'Master Sintético', profile: { id: '10000000-0000-4000-8000-000000000001', name: 'Master', isMaster: true } },
  conversationView: 'all',
  org: { id: '30000000-0000-4000-8000-000000000001', name: 'Organização Sintética', slug: 'org-sintetica', orgType: 'saude' },
  permissions: ['channels.manage', 'queues.manage'],
  features: { simulatedChannel: true },
  scope: { channels: [], queues: [] },
};
const config = {
  simulatedChannel: { label: 'Canal simulado local', noExternalConnection: true },
  channels: [], users: [], groups: [], generalHours: null, distributionCapacity: null, userCapacities: [],
  providers: [
    { key: 'meta_cloud', label: 'WhatsApp · Meta Cloud', connectionState: 'not_configured', credentialsCollected: false },
    { key: 'z_api', label: 'WhatsApp · Z-API', connectionState: 'not_configured', credentialsCollected: false },
  ],
};
let chrome;
let dist;

before(async () => {
  assertDistBuilt();
  dist = await serveDist();
  chrome = await launchChrome();
});
after(async () => { await chrome?.close(); await dist?.close(); });

test('C-16 UI · Z-API mostra alerta e selo Não oficial sem ação de conexão', async () => {
  const page = await openPage(chrome, ({ method, path }) => {
    if (method === 'GET' && path === '/api/me') return { status: 200, json: me };
    if (method === 'GET' && path === '/api/me/presence') return { status: 200, json: { availability: 'available', pauseReason: null, pauseStartedAt: null } };
    if (method === 'GET' && path === '/api/settings/channels') return { status: 200, json: config };
    return { status: 200, json: {} };
  });
  try {
    await page.goto(dist.url);
    await page.waitFor('[...document.querySelectorAll(".nav")].some((b) => b.textContent.includes("Configurações"))', { label: 'menu Configurações' });
    await page.click('.nav', 'Configurações', { exact: false });
    await page.waitFor('document.querySelector(".cfg-nav") !== null', { label: 'menu de configurações' });
    await page.click('.cfg-item', 'Canais', { exact: false });
    await page.waitFor('document.querySelector(".provider-list")?.textContent.includes("Z-API")', { label: 'lista de provedores' });

    const state = await page.evaluate(`(() => {
      const row=[...document.querySelectorAll('.provider-list li')].find(x=>x.textContent.includes('Z-API'));
      const other=[...document.querySelectorAll('.provider-list li')].find(x=>x.textContent.includes('Meta Cloud'));
      return {
        zapiText: row?.innerText ?? null,
        officialBadge: row?.querySelector('[aria-label="Integração não oficial"]')?.textContent.trim() ?? null,
        alert: row?.querySelector('[role="note"]')?.textContent.trim() ?? null,
        otherHasOfficialBadge: Boolean(other?.querySelector('[aria-label="Integração não oficial"]')),
        interactiveControls: row?.querySelectorAll('button,input,select,textarea').length ?? -1,
      };
    })()`);
    assert.equal(state.officialBadge, 'Não oficial');
    assert.match(state.alert, /integração não oficial/i);
    assert.equal(state.otherHasOfficialBadge, false);
    assert.equal(state.interactiveControls, 0, 'C-16 pede alerta informativo, sem ativação/conexão');
    assert.deepEqual(page.pageErrors, []);
  } finally {
    await page.close();
  }
});
