// Testes de UI (Contatos e Empresas) com fixtures sintéticos: erros, corrida de respostas, estados
// de carregamento/vazio, tags, CPF e formulários. Roda sem backend: /api/* é interceptado no Chrome.
// Pré-requisitos: frontend/dist construído ("npm run build" em frontend/) e Chrome instalado (CHROME_BIN).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { assertDistBuilt, launchChrome, openPage, serveDist } from './ui-harness.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitUntil(fn, label, timeout = 8000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) { if (fn()) return; await sleep(50); }
  throw new Error(`Tempo esgotado aguardando: ${label}`);
}
const ok = (json) => ({ status: 200, json });
const fail = (status, message) => ({ status, json: { error: { code: 'fixture_error', message } } });

const ME = {
  user: { id: 'u-sint-1', name: 'Agente Sintético', profile: { id: 'p-sint-1', name: 'Agente', isMaster: false } },
  conversationView: 'scope',
  org: { id: 'org-sint-1', name: 'Clínica Sintética', slug: 'clinica-sintetica', orgType: 'saude' },
  permissions: ['contact.read', 'contact.write', 'contact.sensitive.read'],
  features: { simulatedChannel: false },
  scope: { channels: [], queues: [] },
};
const C = { A: '00000000-0000-4000-8000-00000000000a', B: '00000000-0000-4000-8000-00000000000b' };
const option = (id, kind, name) => ({ id, kind, name, systemCode: null, isDefault: true, active: true, sortOrder: 1, used: false });
const OPTIONS = {
  items: {
    status: [option('st1', 'status', 'Ativo')],
    origin: [option('or1', 'origin', 'Indicação')],
    relationship: [option('rl1', 'relationship', 'Cliente potencial')],
    category: [option('ct1', 'category', 'Contato frio')],
  },
  defaults: { status: 'Ativo', relationship: 'Cliente potencial', category: 'Contato frio' },
};
const card = (id, fullName) => ({
  id, fullName, phone: '(00) 90000-0001', email: null, emailType: 'Individual', birthDate: null, accountManager: null,
  status: 'Ativo', origin: null, relationship: 'Cliente potencial', category: 'Contato frio', firstContact: false, firstContactAt: null,
  marketingConsent: { status: 'not_recorded', channel: null, recordedAt: null },
  cpf: '00000000001', convenio: null, plano: null, observations: null, sensitiveHidden: false, health: { sex: null, age: null },
  contactTags: [], contactTagsHidden: false,
  professional: { activity: null, companyId: null, companyName: null, jobTitle: null, workMobile: null, workPhone: null, workEmail: null },
});

function newState() {
  return {
    optionsFail: false, cardFail: {}, cardDelayMs: {}, statusHistoryFail: false, statusHistoryDelayMs: 0,
    tagsFail: false, companiesFail: false, patches: [], posts: [],
    cards: { [C.A]: card(C.A, 'Ana Sintética'), [C.B]: card(C.B, 'Bruno Sintético') },
  };
}

function makeMock(s) {
  return async ({ method, path, body }) => {
    if (method === 'GET' && path === '/api/me') return ok(ME);
    if (method === 'GET' && path === '/api/contact-qualification-options') return s.optionsFail ? fail(500, 'Falha simulada das listas') : ok(OPTIONS);
    if (method === 'POST' && path === '/api/contacts/search') {
      return ok({ items: [C.A, C.B].map((id) => ({ id, fullName: s.cards[id].fullName, phoneMasked: '(00) 9****-0001', status: 'Ativo', firstContact: false, firstContactAt: null, accountManagerName: null })) });
    }
    const single = path.match(/^\/api\/contacts\/([^/]+)$/);
    if (single && method === 'GET') {
      const id = single[1];
      if (s.cardDelayMs[id]) await sleep(s.cardDelayMs[id]);
      return s.cardFail[id] ? fail(500, 'Falha simulada') : ok(s.cards[id]);
    }
    if (single && method === 'PATCH') {
      s.patches.push(body);
      const cur = s.cards[single[1]];
      const next = { ...cur, fullName: body.fullName, cpf: body.cpf ?? cur.cpf };
      s.cards[single[1]] = next;
      return ok(next);
    }
    const sub = path.match(/^\/api\/contacts\/[^/]+\/(.+)$/);
    if (sub && method === 'GET') {
      switch (sub[1]) {
        case 'status-history':
          if (s.statusHistoryDelayMs) await sleep(s.statusHistoryDelayMs);
          return s.statusHistoryFail ? fail(500, 'Falha simulada do histórico') : ok({ items: [] });
        case 'first-contact-history':
        case 'marketing-consent/history':
        case 'change-history':
          return ok({ items: [] });
        case 'timeline':
          return ok({ items: [], unavailableSources: [] });
        case 'activities':
          return ok({ items: [] });
        default: return undefined;
      }
    }
    if (method === 'GET' && path === '/api/contact-assignment-options') return ok({ items: [] });
    if (method === 'GET' && path === '/api/contact-tags') return s.tagsFail ? fail(500, 'Falha simulada das tags') : ok({ items: [] });
    if (method === 'GET' && path === '/api/companies') {
      if (s.companiesFail || s.posts.some((p) => p.kind === 'company')) return fail(500, 'Falha simulada da lista de empresas');
      return ok({ items: [], count: 0 });
    }
    if (method === 'POST' && path === '/api/companies') {
      s.posts.push({ kind: 'company', body });
      return ok({ id: 'co-sint-1', name: body.name, legalName: body.legalName, cnpj: body.cnpj, status: 'Ativa', relationship: 'Cliente potencial', accountManager: null, emailType: 'Individual', contacts: [], companySize: null, phone: null, email: null, address: null, website: null, linkedin: null, instagram: null, facebook: null, stateRegistration: null, municipalRegistration: null });
    }
    if (method === 'GET' && /^\/api\/companies\/[^/]+\/timeline$/.test(path)) return ok({ items: [], hasMore: false, nextCursor: null });
    return undefined;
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

async function openContatos(s) {
  const page = await openPage(chrome, makeMock(s));
  await page.goto(`${dist.url}/`);
  await page.waitFor('[...document.querySelectorAll(".nav")].some((b) => b.textContent.includes("Contatos & Empresas"))', { label: 'menu Contatos' });
  await page.click('.nav', 'Contatos & Empresas', { exact: false });
  await page.waitFor('document.querySelector(\'[aria-label="Busca de contatos"]\')', { label: 'painel de busca' });
  return page;
}

async function searchAndOpen(page, name, { expectCard = true } = {}) {
  await page.setField('input[aria-label="Buscar contato"]', name.slice(0, 3));
  await page.waitFor(`[...document.querySelectorAll(".item-main")].some((b) => b.textContent.includes(${JSON.stringify(name)}))`, { label: `resultado ${name}` });
  await page.click('.item-main', name, { exact: false });
  if (expectCard) await page.waitFor(`document.querySelector(".contact-drawer-title h2")?.textContent === ${JSON.stringify(name)}`, { label: `cartão ${name}` });
}

test('listas de opções falham: aviso com nova tentativa e cadastro desabilitado', async () => {
  const s = newState();
  s.optionsFail = true;
  const page = await openContatos(s);
  await page.waitFor('!!document.querySelector(".pnl [role=\\"alert\\"]")', { label: 'aviso de listas' });
  // Mensagem do servidor e orientação fixa ficam em parágrafos separados, sem concatenação.
  const paragraphs = await page.evaluate('[...document.querySelectorAll(".pnl [role=\\"alert\\"] p")].map((p) => p.textContent.trim())');
  assert.deepEqual(paragraphs, ['Falha simulada das listas', 'Cadastro e edição ficam indisponíveis até as listas carregarem.']);
  const visible = await page.evaluate('document.querySelector(".pnl [role=\\"alert\\"]").innerText');
  assert.doesNotMatch(visible, /listas[ \t]+Cadastro/, 'a orientação não aparece na mesma linha da mensagem do servidor');
  assert.match(visible, /listas\s*\n\s*Cadastro/, 'texto visível quebra entre mensagem e orientação');
  assert.equal(await page.evaluate('[...document.querySelectorAll("button")].find((b) => b.textContent.trim() === "+ Novo contato").disabled'), true);
  s.optionsFail = false;
  await page.click('.pnl [role="alert"] button', 'Tentar novamente');
  await page.waitFor('[...document.querySelectorAll("button")].some((b) => b.textContent.trim() === "+ Novo contato" && !b.disabled)', { label: 'cadastro habilitado após nova tentativa' });
  assert.equal(await page.evaluate('!!document.querySelector(".pnl [role=\\"alert\\"]")'), false, 'aviso sai junto com o sucesso');
  assert.equal(await page.evaluate('[...document.querySelectorAll("button")].find((b) => b.textContent.trim() === "+ Novo contato").disabled'), false);
  await page.close();
});

test('falha ao abrir contato aparece no painel; nenhuma exceção não tratada', async () => {
  const s = newState();
  s.cardFail[C.A] = true;
  const page = await openContatos(s);
  await searchAndOpen(page, 'Ana Sintética', { expectCard: false });
  await page.waitFor('!!document.querySelector(".contact-drawer-b [role=\\"alert\\"]")', { label: 'erro ao abrir' });
  assert.match(await page.evaluate('document.querySelector(".contact-drawer-b [role=\\"alert\\"]").textContent'), /Falha simulada/);
  assert.equal(await page.evaluate('!!document.querySelector(".card-view")'), false);
  assert.deepEqual(page.pageErrors, [], 'nenhuma exceção não tratada na página');
  s.cardFail[C.A] = false;
  await page.click('.item-main', 'Ana Sintética', { exact: false });
  await page.waitFor('document.querySelector(".contact-drawer-title h2")?.textContent === "Ana Sintética"', { label: 'cadastro após nova tentativa' });
  await page.close();
});

test('corrida ao abrir: a resposta mais lenta de um contato anterior não sobrescreve a seleção atual', async () => {
  const s = newState();
  s.cardDelayMs[C.A] = 500;
  const page = await openContatos(s);
  await page.setField('input[aria-label="Buscar contato"]', 'Ana');
  await page.waitFor('[...document.querySelectorAll(".item-main")].length >= 2', { label: 'lista com dois contatos' });
  await page.click('.item-main', 'Ana Sintética', { exact: false });
  await page.click('.item-main', 'Bruno Sintético', { exact: false });
  await page.waitFor('document.querySelector(".contact-drawer-title h2")?.textContent === "Bruno Sintético"', { label: 'cadastro de Bruno' });
  await sleep(700);
  assert.equal(await page.text('.contact-drawer-title h2'), 'Bruno Sintético');
  assert.deepEqual(page.pageErrors, []);
  await page.close();
});

test('histórico de status: carregando é distinto de vazio', async () => {
  const s = newState();
  s.statusHistoryDelayMs = 600;
  const page = await openContatos(s);
  await searchAndOpen(page, 'Ana Sintética');
  await page.waitFor('document.querySelector(\'[aria-label="Histórico de status"]\')?.textContent.includes("Carregando histórico")', { label: 'estado de carregamento' });
  assert.doesNotMatch(await page.text('[aria-label="Histórico de status"]'), /Nenhuma mudança registrada/);
  await page.waitFor('document.querySelector(\'[aria-label="Histórico de status"]\')?.textContent.includes("Nenhuma mudança registrada")', { label: 'vazio após resposta' });
  await page.close();
});

test('histórico de status com erro: mostra erro e nova tentativa, sem o texto de vazio', async () => {
  const s = newState();
  s.statusHistoryFail = true;
  const page = await openContatos(s);
  await searchAndOpen(page, 'Ana Sintética');
  await page.waitFor('!!document.querySelector(\'[aria-label="Histórico de status"] [role="alert"]\')', { label: 'erro do histórico' });
  const section = await page.text('[aria-label="Histórico de status"]');
  assert.match(section, /Falha simulada do histórico/);
  assert.doesNotMatch(section, /Nenhuma mudança registrada/);
  await page.close();
});

test('catálogo de tags com falha: erro com nova tentativa, nunca "Carregando tags…" permanente', async () => {
  const s = newState();
  s.tagsFail = true;
  const page = await openContatos(s);
  await searchAndOpen(page, 'Ana Sintética');
  await page.click('button', 'Incluir Tag do Contato', { exact: false });
  await page.waitFor('!!document.querySelector(\'.contact-tag-picker [role="alert"]\')', { label: 'erro do catálogo de tags' });
  assert.doesNotMatch(await page.text('.contact-tag-picker'), /Carregando tags/);
  s.tagsFail = false;
  await page.click('.contact-tag-picker [role="alert"] button', 'Tentar novamente');
  await page.waitFor('document.querySelector(".contact-tag-picker")?.textContent.includes("Não há tags ativas")', { label: 'catálogo carregado' });
  await page.close();
});

test('edição: cancelar descarta o rascunho e o CPF digitado não é reenviado sem nova digitação', async () => {
  const s = newState();
  const page = await openContatos(s);
  await searchAndOpen(page, 'Ana Sintética');
  await page.click('.contact-drawer-f button', 'Editar contato');
  await page.waitFor('!!document.querySelector(".contact-form")', { label: 'formulário de edição' });
  await page.setFieldByLabel('Nome completo', 'Ana Rascunho', { within: '.contact-form' });
  await page.click('.contact-drawer-f button', 'Cancelar');
  await page.click('.contact-drawer-f button', 'Editar contato');
  await page.waitFor('!!document.querySelector(".contact-form")', { label: 'formulário reaberto' });
  assert.equal(await page.valueByLabel('Nome completo', { within: '.contact-form' }), 'Ana Sintética', 'reabrir mostra o cadastro salvo, não o rascunho');
  await page.setFieldByLabel('Novo CPF', '00000000002', { within: '.contact-form' });
  await page.click('.contact-drawer-f button', 'Salvar alterações');
  await page.waitFor('!!document.querySelector(".card-view") && document.querySelector(".contact-drawer-title h2")', { label: 'cadastro salvo' });
  assert.equal(s.patches.length, 1);
  assert.equal(s.patches[0].cpf, '00000000002');
  await page.click('.contact-drawer-f button', 'Editar contato');
  await page.waitFor('!!document.querySelector(".contact-form")', { label: 'segunda edição' });
  assert.equal(await page.valueByLabel('Novo CPF', { within: '.contact-form' }), '', 'o CPF não permanece no formulário após gravar');
  await page.click('.contact-drawer-f button', 'Salvar alterações');
  await waitUntil(() => s.patches.length === 2, 'segunda gravação');
  assert.equal(s.patches.length, 2);
  assert.equal(Object.hasOwn(s.patches[1], 'cpf'), false, 'CPF não é reenviado quando não foi editado');
  await page.close();
});

test('busca com menos de três caracteres mostra orientação', async () => {
  const s = newState();
  const page = await openContatos(s);
  await page.setField('input[aria-label="Buscar contato"]', 'an');
  await page.waitFor('!!document.getElementById("contact-search-hint")', { label: 'dica de busca curta' });
  await page.setField('input[aria-label="Buscar contato"]', 'ana');
  await page.waitFor('!document.getElementById("contact-search-hint")', { label: 'dica removida' });
  await page.close();
});

test('Empresas: gravação confirmada com falha ao recarregar a lista não aparece como falha de salvamento', async () => {
  const s = newState();
  const page = await openContatos(s);
  await page.click('button', 'Empresas', { exact: true });
  await page.waitFor('!!document.querySelector(\'[aria-label="Lista de empresas"]\')', { label: 'lista de empresas' });
  await page.click('button', '+ Nova empresa', { exact: false });
  await page.waitFor('!!document.querySelector(".contact-form")', { label: 'formulário de empresa' });
  await page.setFieldByLabel('Nome fantasia', 'Empresa Sintética', { within: '.contact-form' });
  await page.setFieldByLabel('Razão social', 'Empresa Sintética Ltda', { within: '.contact-form' });
  await page.setFieldByLabel('CNPJ', '00000000000100', { within: '.contact-form' });
  await page.click('.contact-form button', 'Salvar');
  await page.waitFor('document.querySelector(".card-view")?.textContent.includes("Empresa cadastrada.")', { label: 'confirmação de cadastro' });
  await page.waitFor('!!document.querySelector(\'[aria-label="Lista de empresas"] [role="alert"]\')', { label: 'falha da lista' });
  const body = await page.bodyText();
  assert.doesNotMatch(body, /Não foi possível salvar\./);
  assert.equal(s.posts.filter((p) => p.kind === 'company').length, 1, 'um único POST');
  await page.close();
});

test('criação inline de empresa não é oferecida quando a lista de empresas falha', async () => {
  const s = newState();
  s.companiesFail = true;
  const page = await openContatos(s);
  await page.waitFor('[...document.querySelectorAll("button")].some((b) => b.textContent.trim() === "+ Novo contato" && !b.disabled)', { label: 'listas carregadas' });
  await page.click('button', '+ Novo contato', { exact: false });
  await page.waitFor('!!document.querySelector(".contact-form")', { label: 'formulário de contato' });
  await page.setFieldByLabel('Empresa', 'Clínica Nova Sintética', { within: '.contact-form' });
  await page.waitFor('document.querySelector(".contact-form")?.textContent.includes("Não foi possível carregar as empresas")', { label: 'erro da lista de empresas' });
  const offered = await page.evaluate('[...document.querySelectorAll(".contact-form button")].some((b) => b.textContent.includes("Cadastrar empresa"))');
  assert.equal(offered, false);
  assert.equal(await page.evaluate('[...document.querySelectorAll(".contact-form select")].some((s) => s.disabled)'), true, 'vínculo existente fica desabilitado');
  await page.close();
});
