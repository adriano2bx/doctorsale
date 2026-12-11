// LST-05 · filtros de empresas no público, na UI de Listas Inteligentes (navegador real via CDP).
// Fixtures sintéticos apenas; a API é simulada pelo harness. Não usa backend, banco ou dados reais.
// Requer frontend/dist construído (npm run build em frontend/).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { assertDistBuilt, launchChrome, openPage, serveDist } from './ui-harness.mjs';

const ok = (json) => ({ status: 200, json });
const fail = (status, code, message, details) => ({ status, json: { error: { code, message, ...(details ? { details } : {}) } } });

const M1 = '11111111-1111-4111-8111-111111111111';
const M2 = '22222222-2222-4222-8222-222222222222';
const MANAGERS = [
  { id: M1, name: 'Gerente Sintético Um' },
  { id: M2, name: 'Gerente Sintético Dois' },
];

function meWith(permissions) {
  return {
    user: { id: 'u-lst5-ui', name: 'QA Sintético', profile: { id: 'p-lst5-ui', name: 'Gestão', isMaster: false } },
    conversationView: 'none',
    org: { id: 'org-lst5-ui', name: 'Organização Sintética', slug: 'org-lst5-ui', orgType: 'saude' },
    permissions,
    features: { simulatedChannel: false },
    scope: { channels: [], queues: [] },
  };
}
const ME = meWith(['lst.view', 'lst.manage', 'lst.publish', 'contact.read', 'products.view']);
const ME_NO_CONTACT = meWith(['lst.view', 'lst.manage', 'lst.publish', 'products.view']);

const PRODUCT = { id: 'p-sint-1', name: 'Serviço sintético', type: 'service', active: true, defaultValueCents: 10000 };

function detailFrom(id, body, revision = 1) {
  const companies = body?.audience?.companies ?? { relationships: [], accountManagerIds: [], sizes: [] };
  return {
    id,
    name: body?.name ?? 'Lista sintética',
    title: body?.title ?? null,
    presentation: body?.presentation ?? null,
    validUntil: body?.validUntil ?? null,
    channel: body?.channel ?? null,
    audience: { statuses: body?.audience?.statuses ?? ['Ativo'], companies },
    status: 'draft',
    revision,
    updatedAt: '2026-12-10T12:00:00Z',
    publishedAt: null,
    endedAt: null,
    items: [],
    totalOfferCents: 0,
    metrics: null,
  };
}

function previewFrom(listId, companies) {
  const active = (companies?.relationships?.length ?? 0) + (companies?.sizes?.length ?? 0) + (companies?.accountManagerIds?.length ?? 0) > 0;
  return {
    listId,
    channel: 'whatsapp',
    matched: active ? 3 : 5,
    excluded: { withoutPromotionalConsent: 1, inactiveOrLostStatus: 0, localCooldown7d: 0 },
    companyFilterActive: active,
    localCandidates: active ? 2 : 4,
    simulationBlockedBy: null,
    realSendBlockedBy: ['consentimento_canal_destino_nao_comprovado', 'janela_7_dias_real_nao_comprovavel', 'aprovacao_volume_nao_configurada', 'envio_externo_nao_configurado'],
    proofs: { consentForDestinationChannel: 'unproven', realSevenDayWindow: 'unavailable', realVolumeApproval: 'not_configured', externalDispatch: 'not_configured', localCandidateRule: 'local_only' },
  };
}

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

/**
 * Abre a tela com uma API simulada em memória. `overrides` permite falhas e atrasos controlados por teste.
 * Retorna a página, as requisições e o estado da lista criada.
 */
async function openLists({ me = ME, managers = { status: 200, body: { items: MANAGERS } }, audienceFail = null, postReply = null, seed = [] } = {}) {
  const store = new Map(seed.map((l) => [l.id, l]));
  let managerCalls = 0;
  let audienceCalls = 0;
  const page = await openPage(chrome, async (req) => {
    const { method, path } = req;
    if (method === 'GET' && path === '/api/me') return ok(me);
    if (method === 'GET' && path === '/api/products') return ok({ items: [PRODUCT] });
    if (method === 'GET' && path === '/api/contact-assignment-options') {
      managerCalls += 1;
      if (typeof managers.gate === 'function') await managers.gate();
      const reply = typeof managers.next === 'function' ? managers.next(managerCalls) : managers;
      return reply.status === 200 ? ok(reply.body) : fail(reply.status, 'fixture_error', 'Falha sintética ao carregar gerentes');
    }
    if (method === 'GET' && path === '/api/lst/lists') {
      const items = [...store.values()].map((l) => ({ id: l.id, name: l.name, status: 'draft', channel: l.channel, validUntil: l.validUntil, itemCount: 0, revision: l.revision, updatedAt: l.updatedAt, publishedAt: null, endedAt: null }));
      return ok({ items, limit: 20, offset: 0, hasMore: false });
    }
    if (method === 'POST' && path === '/api/lst/lists') {
      if (postReply) return postReply;
      const id = `lst-sint-${store.size + 1}`;
      const detail = detailFrom(id, req.body);
      store.set(id, { ...detail, channel: detail.channel });
      return { status: 201, json: detail };
    }
    const detailMatch = path.match(/^\/api\/lst\/lists\/([^/]+)(\/audience)?$/);
    if (method === 'GET' && detailMatch) {
      const [, id, aud] = detailMatch;
      const stored = store.get(id);
      if (!stored) return fail(404, 'not_found', 'Lista não encontrada');
      if (aud) {
        audienceCalls += 1;
        if (audienceFail && audienceCalls <= audienceFail.times) return fail(500, 'fixture_error', 'Falha sintética na prévia');
        return ok(previewFrom(id, stored.audience.companies));
      }
      return ok(stored);
    }
    return { status: 404, json: { error: { code: 'fixture_not_found', message: 'Fixture sintética ausente' } } };
  });
  await page.cdp.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await page.goto(`${dist.url}/`);
  await page.waitFor('[...document.querySelectorAll(".nav")].some((b) => b.textContent.includes("Listas Inteligentes"))', { label: 'menu Listas Inteligentes' });
  await page.click('.nav', 'Listas Inteligentes', { exact: false });
  await page.waitFor('!!document.querySelector("#lists-title")', { label: 'tela de listas' });
  return { page, requests: page.requests, store, managerCalls: () => managerCalls, audienceCalls: () => audienceCalls };
}

/** Marca ou desmarca o checkbox cujo rótulo (com classe dsp-check) tem exatamente este texto. */
async function setCheck(page, text, on) {
  const ok = await page.evaluate(`(() => {
    const l = [...document.querySelectorAll('label.dsp-check')].find((x) => x.textContent.replace(/\\s+/g, ' ').trim() === ${JSON.stringify(text)});
    if (!l) return false;
    const input = l.querySelector('input');
    if (input.checked !== ${JSON.stringify(on)}) input.click();
    return true;
  })()`);
  assert.equal(ok, true, `checkbox não encontrado: ${text}`);
}

async function checkState(page, text) {
  return page.evaluate(`(() => {
    const l = [...document.querySelectorAll('label.dsp-check')].find((x) => x.textContent.replace(/\\s+/g, ' ').trim() === ${JSON.stringify(text)});
    return l ? l.querySelector('input').checked : null;
  })()`);
}

async function bodyHas(page, text) {
  return (await page.bodyText()).includes(text);
}

test('LST-05: formulário mostra os três grupos de empresa, com gerentes vindos do endpoint existente', async () => {
  const { page } = await openLists();
  try {
    await page.click('button', 'Nova lista');
    await page.waitFor('[...document.querySelectorAll(".dsp-company-filter legend")].some((l) => l.textContent.includes("Gerente de contas da empresa"))', { label: 'grupo de gerentes' });
    await page.waitFor('[...document.querySelectorAll("label.dsp-check")].some((l) => l.textContent.includes("Gerente Sintético Um"))', { label: 'opções de gerente' });
    const legends = await page.evaluate('[...document.querySelectorAll(".dsp-company-filter legend")].map((l) => l.textContent.trim())');
    assert.deepEqual(legends, ['Público por empresa (opcional)', 'Relacionamento da empresa', 'Porte da empresa', 'Gerente de contas da empresa']);
    const relationships = await page.evaluate('[...document.querySelectorAll(".dsp-company-filter fieldset:nth-of-type(1) label.dsp-check")].map((l) => l.textContent.trim())');
    assert.deepEqual(relationships, ['Cliente potencial', 'Cliente', 'Parceiro', 'Prestador', 'Fornecedor']);
    const sizes = await page.evaluate('[...document.querySelectorAll(".dsp-company-filter fieldset:nth-of-type(2) label.dsp-check")].map((l) => l.textContent.trim())');
    assert.equal(sizes.length, 7);
    assert.equal(sizes[0], '0 a 10 funcionários');
    assert.equal(sizes[6], 'Acima de 1000 funcionários');
    // Somente id e nome chegam à tela: o formulário não pede outros campos de contato ou da empresa.
    assert.equal(await bodyHas(page, 'CNPJ'), false);
    assert.equal(await bodyHas(page, 'e-mail'), false);
  } finally {
    await page.close();
  }
});

test('LST-05: salvar rascunho envia filtros de empresa em ordem canônica e a lista volta com o resumo', async () => {
  const { page, requests } = await openLists();
  try {
    await page.click('button', 'Nova lista');
    await page.waitFor('[...document.querySelectorAll("label.dsp-check")].some((l) => l.textContent.includes("Gerente Sintético Um"))', { label: 'opções de gerente' });
    await page.setFieldByLabel('Nome interno', 'Lista sintética filtrada');
    await setCheck(page, 'Parceiro', true);
    await setCheck(page, 'Cliente', true);
    await setCheck(page, '10 a 20 funcionários', true);
    await setCheck(page, 'Gerente Sintético Um', true);
    await page.click('button', 'Salvar rascunho');
    await page.waitFor('document.body.textContent.includes("Relacionamento: Cliente, Parceiro") && !document.body.textContent.includes("Carregando lista")', { label: 'detalhe salvo com resumo' });
    const post = requests.find((r) => r.method === 'POST' && r.path === '/api/lst/lists');
    assert.ok(post, 'POST não enviado');
    assert.deepEqual(post.body.audience, {
      statuses: ['Ativo'],
      companies: { relationships: ['Cliente', 'Parceiro'], sizes: ['10 a 20 funcionários'], accountManagerIds: [M1] },
    });
    assert.match(await page.bodyText(), /Relacionamento: Cliente, Parceiro · Porte: 10 a 20 funcionários · Gerente: Gerente Sintético Um/);
  } finally {
    await page.close();
  }
});

test('LST-05: gerentes em carregamento, depois erro com nova tentativa e, por fim, lista vazia', async () => {
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const { page } = await openLists({ managers: { gate: () => gate, status: 200, body: { items: MANAGERS } } });
  try {
    await page.click('button', 'Nova lista');
    await page.waitFor('[...document.querySelectorAll("p")].some((p) => p.textContent.includes("Carregando gerentes"))', { label: 'estado de carregamento' });
    release();
    await page.waitFor('[...document.querySelectorAll("label.dsp-check")].some((l) => l.textContent.includes("Gerente Sintético Dois"))', { label: 'gerentes carregados' });
  } finally {
    await page.close();
  }

  const retry = await openLists({ managers: { next: (n) => (n === 1 ? { status: 500 } : { status: 200, body: { items: MANAGERS } }) } });
  try {
    await retry.page.click('button', 'Nova lista');
    await retry.page.waitFor('!!document.querySelector(\'[role="alert"]\')', { label: 'erro de gerentes' });
    assert.match(await retry.page.bodyText(), /Falha sintética ao carregar gerentes/);
    await retry.page.click('button', 'Tentar de novo');
    await retry.page.waitFor('[...document.querySelectorAll("label.dsp-check")].some((l) => l.textContent.includes("Gerente Sintético Um"))', { label: 'gerentes após nova tentativa' });
    assert.equal(retry.managerCalls(), 2);
  } finally {
    await retry.page.close();
  }

  const empty = await openLists({ managers: { status: 200, body: { items: [] } } });
  try {
    await empty.page.click('button', 'Nova lista');
    await empty.page.waitFor('[...document.querySelectorAll("p")].some((p) => p.textContent.includes("Nenhum gerente de contas ativo cadastrado"))', { label: 'estado vazio' });
  } finally {
    await empty.page.close();
  }
});

test('LST-05: prévia com filtro de empresa mostra contagem agregada e recupera de falha com nova tentativa', async () => {
  const seed = [detailFrom('lst-sint-a', {
    name: 'Lista com filtro salvo', title: 'Oferta sintética', validUntil: '2099-12-31', channel: 'whatsapp',
    audience: { statuses: ['Ativo'], companies: { relationships: ['Cliente'], accountManagerIds: [M2], sizes: [] } },
  })];
  const { page, requests } = await openLists({ seed, audienceFail: { times: 1 } });
  try {
    await page.waitFor('[...document.querySelectorAll(".dsp-item")].some((el) => el.textContent.includes("Lista com filtro salvo"))', { label: 'item da lista com filtro salvo' });
    await page.click('.dsp-item', 'Lista com filtro salvo', { exact: false });
    await page.waitFor('!!document.querySelector(\'[role="alert"]\')', { label: 'erro da prévia' });
    assert.match(await page.bodyText(), /Prévia de público indisponível/);
    await page.click('button', 'Tentar de novo');
    await page.waitFor('document.body.textContent.includes("Filtro por empresa ativo") && document.body.textContent.includes("Gerente: Gerente Sintético Dois")', { label: 'prévia com filtro e gerente' });
    const text = await page.bodyText();
    assert.match(text, /Prévia de público \(agregada\)/);
    assert.match(text, /Contagem agregada: somente números/);
    assert.match(text, /Campanhas alcançam apenas esses contatos; contatos sem empresa ficam de fora/);
    assert.match(text, /Relacionamento: Cliente · Gerente: Gerente Sintético Dois/);
    assert.equal(requests.filter((r) => r.path === '/api/lst/lists/lst-sint-a/audience').length, 2);
  } finally {
    await page.close();
  }
});

test('LST-05: erro da API ao salvar (gerente fora da organização) aparece no formulário e mantém o texto digitado', async () => {
  const { page } = await openLists({
    postReply: fail(400, 'validation_error', 'Campo inválido: audience.companies.accountManagerIds'),
  });
  try {
    await page.click('button', 'Nova lista');
    await page.waitFor('[...document.querySelectorAll("label.dsp-check")].some((l) => l.textContent.includes("Gerente Sintético Um"))', { label: 'opções de gerente' });
    await page.setFieldByLabel('Nome interno', 'Lista que falha ao salvar');
    await setCheck(page, 'Gerente Sintético Um', true);
    await page.click('button', 'Salvar rascunho');
    await page.waitFor('!!document.querySelector(\'[role="alert"]\')', { label: 'alerta de erro' });
    assert.match(await page.bodyText(), /Campo inválido: audience\.companies\.accountManagerIds/);
    assert.equal(await page.valueByLabel('Nome interno'), 'Lista que falha ao salvar');
    assert.equal(await checkState(page, 'Gerente Sintético Um'), true);
  } finally {
    await page.close();
  }
});

test('LST-05: sem contact.read o filtro de gerente explica a falta de permissão e não chama o endpoint de gerentes', async () => {
  const { page, requests } = await openLists({ me: ME_NO_CONTACT });
  try {
    await page.click('button', 'Nova lista');
    await page.waitFor('[...document.querySelectorAll("p")].some((p) => p.textContent.includes("Sem permissão para listar gerentes"))', { label: 'aviso de permissão' });
    assert.equal(requests.some((r) => r.path === '/api/contact-assignment-options'), false);
    assert.equal(requests.some((r) => r.path.endsWith('/audience')), false);
  } finally {
    await page.close();
  }
});

test('LST-05: layout de 390 px sem estouro horizontal e com lista de gerentes rolável', async () => {
  const { page } = await openLists();
  try {
    await page.cdp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    await page.click('button', 'Nova lista');
    await page.waitFor('[...document.querySelectorAll("label.dsp-check")].some((l) => l.textContent.includes("Gerente Sintético Um"))', { label: 'opções de gerente' });
    const metrics = await page.evaluate(`(() => {
      const list = document.querySelector('.dsp-check-list');
      return {
        overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        listMaxHeight: list ? getComputedStyle(list).maxHeight : null,
        listOverflowY: list ? getComputedStyle(list).overflowY : null,
      };
    })()`);
    assert.ok(metrics.overflowX <= 1, `estouro horizontal de ${metrics.overflowX}px`);
    assert.equal(metrics.listOverflowY, 'auto');
    assert.equal(metrics.listMaxHeight, '180px');
  } finally {
    await page.close();
  }
});
