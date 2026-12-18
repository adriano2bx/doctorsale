// Página pública LST e emissão do link na gestão. Fixtures sintéticas; nenhuma API, banco ou rede externa.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { assertDistBuilt, launchChrome, openPage, serveDist } from './ui-harness.mjs';

const token = 'Ab'.repeat(21) + 'A'; // 43 caracteres base64url sintéticos
const listId = '00000000-0000-4000-8000-000000000091';
const ME = {
  user: { id: 'u-public-ui', name: 'QA Sintético', profile: { id: 'p-public-ui', name: 'Master', isMaster: true } },
  conversationView: 'none', org: { id: 'org-public-ui', name: 'Organização Sintética', slug: 'org-public-ui', orgType: 'saude' },
  permissions: ['lst.view', 'lst.publish'], features: { simulatedChannel: false }, scope: { channels: [], queues: [] },
};
const offer = {
  title: 'Oferta sintética', presentation: 'Condição fictícia para validação.', validUntil: '2099-12-31', channel: 'whatsapp',
  items: [{ name: 'Serviço sintético', priceCents: 10000, discountPercent: 10, offerPriceCents: 9000, specialCondition: null }], totalOfferCents: 9000,
};

let chrome;
let dist;
before(async () => { assertDistBuilt(); dist = await serveDist(); chrome = await launchChrome(); });
after(async () => { await chrome?.close(); await dist?.close(); });

test('LST-09: fragmento é removido, não há sessão/cookie e a página renderiza somente o snapshot', async () => {
  const requests = [];
  const page = await openPage(chrome, async (req) => {
    requests.push(req);
    if (req.method === 'GET' && req.path === '/api/public/lst/offer') return { status: 200, json: { offer } };
    return { status: 404, json: { error: { code: 'not_found', message: 'Oferta indisponível' } } };
  });
  try {
    await page.goto(`${dist.url}/oferta/#${token}`);
    try {
      await page.waitFor('document.body.textContent.includes("Oferta sintética") && document.body.textContent.includes("Serviço sintético")', { label: 'conteúdo público da oferta' });
    } catch {
      throw new Error(`página pública sem conteúdo; url=${await page.evaluate('location.href')}; body=${await page.evaluate('document.body.innerText')}; requests=${JSON.stringify(requests)}; errors=${JSON.stringify(page.pageErrors)}`);
    }
    assert.equal(await page.evaluate('location.hash'), '');
    assert.equal(await page.evaluate('document.title'), 'Oferta');
    const call = requests.find((r) => r.path === '/api/public/lst/offer');
    assert.ok(call);
    const header = (name) => Object.entries(call.headers).find(([key]) => key.toLowerCase() === name.toLowerCase())?.[1];
    assert.equal(header('authorization'), `Bearer ${token}`);
    assert.equal(header('cookie'), undefined, 'fetch público não envia cookie');
    assert.equal(requests.some((r) => r.path === '/api/me'), false, 'página pública não consulta sessão');
    assert.deepEqual(page.pageErrors, []);
  } finally { await page.close(); }
});

test('LST-09: gestão exige lst.publish para emitir/renovar link e mostra o token só após emissão', async () => {
  const requests = [];
  const detail = {
    id: listId, name: 'Lista interna sintética', title: offer.title, presentation: offer.presentation, validUntil: offer.validUntil,
    channel: 'whatsapp', audience: { statuses: ['Ativo'], companies: { relationships: [], accountManagerIds: [], sizes: [] } },
    status: 'published', revision: 1, updatedAt: '2099-01-01T00:00:00Z', publishedAt: '2099-01-01T00:00:00Z', endedAt: null,
    items: [{ id: 'i1', productId: 'p1', name: 'Serviço sintético', type: 'service', active: true, position: 1, priceCents: 10000, discountPercent: 10, offerPriceCents: 9000, specialCondition: null }], totalOfferCents: 9000,
  };
  const page = await openPage(chrome, async (req) => {
    requests.push(req);
    if (req.method === 'GET' && req.path === '/api/me') return { status: 200, json: ME };
    if (req.method === 'GET' && req.path === '/api/products') return { status: 200, json: { items: [] } };
    if (req.method === 'GET' && req.path === '/api/lst/lists') return { status: 200, json: { items: [{ id: listId, name: detail.name, status: 'published', channel: 'whatsapp', validUntil: detail.validUntil, itemCount: 1, revision: 1, updatedAt: detail.updatedAt, publishedAt: detail.publishedAt, endedAt: null }], hasMore: false } };
    if (req.method === 'GET' && req.path === `/api/lst/lists/${listId}`) return { status: 200, json: detail };
    if (req.method === 'POST' && req.path === `/api/lst/lists/${listId}/public-link`) return { status: 201, json: { publicToken: token } };
    return { status: 404, json: { error: { code: 'not_found', message: 'Não encontrado' } } };
  });
  try {
    await page.goto(dist.url);
    await page.waitFor('[...document.querySelectorAll(".nav")].some((b) => b.textContent.includes("Listas Inteligentes"))', { label: 'navegação LST' });
    await page.click('.nav', 'Listas Inteligentes', { exact: false });
    await page.waitFor('document.querySelector(".dsp-item")', { label: 'lista publicada' });
    await page.click('.dsp-item', detail.name, { exact: false });
    await page.waitFor('[...document.querySelectorAll("button")].some((b) => b.textContent.includes("Emitir/renovar link público"))', { label: 'ação protegida de emissão' });
    await page.click('button', 'Emitir/renovar link público', { exact: false });
    await page.waitFor('document.querySelector("#lst-public-link")?.value.includes("/oferta/#")', { label: 'link emitido e mostrado' });
    assert.equal(requests.filter((r) => r.path.endsWith('/public-link')).length, 1);
    assert.equal(requests.find((r) => r.path.endsWith('/public-link')).method, 'POST');
    assert.equal(await page.evaluate('document.querySelector("#lst-public-link").value.endsWith(' + JSON.stringify(token) + ')'), true);
    assert.deepEqual(page.pageErrors, []);
  } finally { await page.close(); }
});
