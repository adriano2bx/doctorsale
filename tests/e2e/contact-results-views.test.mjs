// CTT-01/02/08: Contatos com fixtures sintéticos (sem backend, banco ou dados reais).
// Cobre colunas e cards, drawer (abrir, X, Escape, foco por teclado), busca sem resultados e edição
// com PATCH mockado em 390×844, com capturas gravadas em artifacts/qa/contact-mobile-edit-empty-20261209/.
// Pré-requisitos: frontend/dist construído ("npm run build" em frontend/) e Chrome instalado (CHROME_BIN).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertDistBuilt, launchChrome, openPage, serveDist } from './ui-harness.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ok = (json) => ({ status: 200, json });
const clone = (x) => JSON.parse(JSON.stringify(x));
const SHOTS = fileURLToPath(new URL('../../artifacts/qa/contact-mobile-edit-empty-20261209/', import.meta.url));
const DRAWER = '.contact-drawer[role="dialog"]';
const SEARCH = 'Sintét';
const NO_MATCH = 'ZZQX-SEM-CORRESPONDENCIA';
const NEW_NAME = 'Ana Sintética Editada';

const meFor = (orgType, permissions) => ({
  user: { id: 'u-sint-1', name: 'Agente Sintético', profile: { id: 'p-sint-1', name: 'Agente', isMaster: false } },
  conversationView: 'scope',
  org: { id: 'org-sint-1', name: 'Organização Sintética', slug: 'organizacao-sintetica', orgType },
  permissions,
  features: { simulatedChannel: false },
  scope: { channels: [], queues: [] },
});
const SAUDE_SENSIVEL = meFor('saude', ['contact.read', 'contact.write', 'contact.sensitive.read']);
const SAUDE_SEM_SENSIVEL = meFor('saude', ['contact.read']);
const NEGOCIOS_SENSIVEL = meFor('negocios', ['contact.read', 'contact.write', 'contact.sensitive.read']);

const C = { A: '00000000-0000-4000-8000-00000000000a', B: '00000000-0000-4000-8000-00000000000b' };
const option = (id, kind, name) => ({ id, kind, name, systemCode: null, isDefault: true, active: true, sortOrder: 1, used: false });
const OPTIONS = {
  items: {
    status: [option('st1', 'status', 'Ativo'), option('st2', 'status', 'Inativo')],
    origin: [option('or1', 'origin', 'Indicação')],
    relationship: [option('rl1', 'relationship', 'Cliente potencial'), option('rl2', 'relationship', 'Paciente')],
    category: [option('ct1', 'category', 'Contato frio'), option('ct2', 'category', 'Cliente')],
  },
  defaults: { status: 'Ativo', relationship: 'Cliente potencial', category: 'Contato frio' },
};

// Cadastros sintéticos com estado: o PATCH altera o registro que a busca e o cadastro devolvem.
function seedStore() {
  const base = {
    emailType: 'Individual', birthDate: null, email: null,
    marketingConsent: { status: 'not_recorded', channel: null, recordedAt: null },
    cpf: null, plano: null, observations: null, sensitiveHidden: false, health: null,
    contactTags: [], contactTagsHidden: false,
    professional: { activity: null, companyId: null, companyName: null, jobTitle: null, workMobile: null, workPhone: null, workEmail: null },
  };
  const a = {
    ...base, id: C.A, fullName: 'Ana Sintética Exemplo', phone: '(00) 90000-0001', phoneMasked: '(00) 9****-0001',
    accountManager: { id: 'mg-1', name: 'Gerente Sintético' }, status: 'Ativo', origin: 'Indicação', relationship: 'Cliente potencial',
    category: 'Contato frio', firstContact: true, firstContactAt: '2026-12-01T12:00:00.000Z', convenio: 'Convênio Sintético',
    listCompanyName: 'Empresa Sintética LTDA',
  };
  const b = {
    ...base, id: C.B, fullName: 'Bruno Sintético', phone: '(00) 90000-0002', phoneMasked: '(00) 9****-0002',
    accountManager: null, status: 'Inativo', origin: null, relationship: 'Paciente', category: 'Cliente',
    firstContact: false, firstContactAt: null, convenio: null, listCompanyName: null,
  };
  return new Map([[a.id, a], [b.id, b]]);
}

// Linha da busca como a API responde: convênio só com organização de saúde e permissão sensível.
function rowOf(c, me) {
  const health = me.org.orgType === 'saude' && me.permissions.includes('contact.sensitive.read');
  const row = {
    id: c.id, fullName: c.fullName, phoneMasked: c.phoneMasked, status: c.status, origin: c.origin, relationship: c.relationship,
    category: c.category, firstContact: c.firstContact, firstContactAt: c.firstContactAt,
    accountManagerName: c.accountManager?.name ?? null, companyName: c.listCompanyName,
  };
  return health ? { ...row, convenio: c.convenio } : row;
}

function makeMock(me, s) {
  s.store ??= seedStore();
  s.searchBodies ??= [];
  s.patches ??= [];
  s.opened ??= [];
  s.searches ??= 0;
  return async ({ method, path: p, body }) => {
    if (method === 'GET' && p === '/api/me') return ok(me);
    if (method === 'GET' && p === '/api/contact-qualification-options') return ok(OPTIONS);
    if (method === 'POST' && p === '/api/contacts/search') {
      s.searches++;
      s.searchBodies.push(body ?? null);
      const term = typeof body?.q === 'string' ? body.q.trim().toLowerCase() : '';
      const items = [...s.store.values()]
        .filter((c) => !term || c.fullName.toLowerCase().includes(term))
        .sort((x, y) => x.fullName.localeCompare(y.fullName, 'pt-BR'))
        .map((c) => rowOf(c, me));
      return ok({ items });
    }
    if (method === 'GET' && p === '/api/contact-assignment-options') return ok({ items: [] });
    if (method === 'GET' && p === '/api/contact-tags') return ok({ items: [] });
    if (method === 'GET' && p === '/api/companies') return ok({ items: [], count: 0 });
    const single = p.match(/^\/api\/contacts\/([^/]+)$/);
    if (single && method === 'GET') {
      s.opened.push(single[1]);
      const c = s.store.get(single[1]);
      return c ? ok(clone(c)) : undefined;
    }
    if (single && method === 'PATCH') {
      const c = s.store.get(single[1]);
      if (!c) return undefined;
      s.patches.push({ id: single[1], body: clone(body) });
      for (const k of ['fullName', 'phone', 'email', 'emailType', 'birthDate', 'status', 'origin', 'relationship', 'category', 'convenio', 'plano', 'observations']) {
        if (k in body) c[k] = body[k];
      }
      return ok(clone(c));
    }
    const sub = p.match(/^\/api\/contacts\/[^/]+\/(.+)$/);
    if (sub && method === 'GET') {
      switch (sub[1]) {
        case 'status-history': case 'first-contact-history': case 'marketing-consent/history': case 'change-history': case 'activities': return ok({ items: [] });
        case 'timeline': return ok({ items: [], unavailableSources: [] });
        default: return undefined;
      }
    }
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

async function openContatos(me, s, width = 1440, height = 900) {
  const page = await openPage(chrome, makeMock(me, s));
  await page.cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 760 });
  await sleep(100);
  await page.goto(`${dist.url}/`);
  await page.waitFor('[...document.querySelectorAll(".nav")].some((b) => b.textContent.includes("Contatos & Empresas"))', { label: 'menu Contatos' });
  await page.click('.nav', 'Contatos & Empresas', { exact: false });
  await page.waitFor('document.querySelector(\'[aria-label="Busca de contatos"]\')', { label: 'painel de busca' });
  return page;
}

async function until(fn, label, timeout = 5000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    if (fn()) return;
    await sleep(50);
  }
  throw new Error(`Tempo esgotado aguardando: ${label}`);
}

// Digita o termo e só retorna depois que a requisição com o termo foi enviada e a barra de resultados apareceu.
async function search(page, s, term) {
  const before = s.searchBodies.length;
  await page.setField('input[aria-label="Buscar contato"]', term);
  await until(() => s.searchBodies.length > before, `requisição de busca "${term}"`);
  await page.waitFor('document.querySelectorAll(".ct-results-bar").length === 1 && !document.body.textContent.includes("Buscando contatos")', { label: `resultados de "${term}"` });
  return s.searchBodies.at(-1);
}

async function pressKey(page, key, code, keyCode, text) {
  const base = { key, code, windowsVirtualKeyCode: keyCode };
  await page.cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', ...base, ...(text ? { text } : {}) });
  await page.cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
}

async function pressEscape(page) {
  await pressKey(page, 'Escape', 'Escape', 27);
  await page.waitFor(`!document.querySelector('${DRAWER}')`, { label: 'drawer fechado por Escape' });
}

const noOverflow = (page) => page.evaluate(`document.documentElement.scrollWidth <= document.documentElement.clientWidth && [...document.querySelectorAll('.pnl, .ct, .ct-table-wrap, .ct-cards, ${DRAWER}')].every((el) => el.scrollWidth <= el.clientWidth + 1)`);

// Captura sem drawer fecha o drawer antes e confirma no DOM que ele saiu; com keepDrawer, captura o drawer aberto.
async function shot(page, name, keepDrawer = false) {
  await mkdir(SHOTS, { recursive: true });
  if (!keepDrawer) {
    if (await page.evaluate(`!!document.querySelector('${DRAWER}')`)) await pressEscape(page);
    assert.equal(await page.evaluate(`!!document.querySelector('${DRAWER}')`), false, `sem drawer antes de capturar ${name}`);
  }
  await sleep(300);
  const { data } = await page.cdp.send('Page.captureScreenshot', { format: 'png' });
  await writeFile(path.join(SHOTS, name), Buffer.from(data, 'base64'));
}

test('CTT-01/02: Saúde com convênio autorizado — Lista com 10 colunas e Cards com iniciais, preservando busca e seleção (1440×900)', async () => {
  const s = { searches: 0, opened: [] };
  const page = await openContatos(SAUDE_SENSIVEL, s);
  const body = await search(page, s, SEARCH);
  assert.equal(body.q, SEARCH, 'termo enviado em body.q');
  const headers = await page.evaluate('[...document.querySelectorAll(".ct-table thead th")].map((th) => th.textContent.trim())');
  assert.deepEqual(headers, ['Nome completo', 'Celular', 'Status', 'Origem', 'Relacionamento', 'Gerente de conta', 'Empresa', 'Convênio', 'Ações', 'Visualizar']);
  const actionButtons = await page.evaluate('[...document.querySelectorAll(".ct-table tbody tr:first-child .ct-action-icon")].map((btn) => ({disabled: btn.disabled, title: btn.title, label: btn.getAttribute("aria-label")}))');
  assert.equal(actionButtons.length, 4, '4 botões de ação por linha');
  const expectedLabels = ['Ligar (indisponível)', 'Enviar e-mail (indisponível)', 'Iniciar conversa (indisponível)', 'Criar Flow (indisponível)'];
  actionButtons.forEach((btn, i) => {
    assert.equal(btn.disabled, true, `botão ${i} desabilitado`);
    assert.ok(btn.title, `botão ${i} com title`);
    assert.equal(btn.label, expectedLabels[i], `botão ${i} com aria-label`);
  });
  const eye = await page.evaluate('[...document.querySelectorAll(".ct-table tbody tr:first-child .ct-eye-action")].map((btn) => ({label: btn.getAttribute("aria-label"), icon: btn.textContent}))');
  assert.equal(eye.length, 1);
  assert.equal(eye[0].label, 'Abrir cadastro completo');
  assert.ok(eye[0].icon.includes('👁'), 'ícone olho');
  assert.equal(await page.evaluate('document.querySelector(\'[aria-pressed="true"]\').textContent'), 'Lista');
  const rowText = await page.evaluate('document.querySelector(".ct-table tbody tr").textContent');
  assert.ok(rowText.includes('(00) 9****-0001'), 'telefone mascarado');
  assert.ok(!rowText.includes('@'), 'sem e-mail na lista');

  await page.click('.item-main', 'Ana Sintética Exemplo', { exact: false });
  await page.waitFor(`document.querySelector('.ct-table tr.selected') !== null`, { label: 'linha selecionada' });
  assert.deepEqual(s.opened, [C.A]);

  await page.click('[aria-pressed]', 'Cards', { exact: true });
  await page.waitFor('document.querySelectorAll(".ct-card").length === 2', { label: 'cards' });
  assert.equal(await page.evaluate('document.querySelector(".ct-avatar").textContent'), 'AE');
  assert.equal(await page.evaluate('document.querySelector(".ct-card.selected strong").textContent'), 'Ana Sintética Exemplo', 'seleção preservada');
  assert.equal(await page.evaluate('document.querySelector(\'input[aria-label="Buscar contato"]\').value'), SEARCH, 'busca preservada');
  assert.equal(s.searches, 1, 'trocar a visão não refaz a busca');
  const cardText = await page.evaluate('document.querySelector(".ct-card").textContent');
  assert.ok(cardText.includes('Convênio: Convênio Sintético'));
  assert.ok(cardText.includes('Empresa Sintética LTDA'));
  assert.ok(cardText.includes('Gerente: Gerente Sintético'));
  assert.ok(cardText.includes('Exibir card completo'));

  await page.click('.item-main', 'Bruno Sintético', { exact: false });
  await page.waitFor('document.querySelector(\'.ct-card.selected strong\')?.textContent === "Bruno Sintético"', { label: 'seleção por card' });
  assert.deepEqual(s.opened, [C.A, C.B], 'card abre o cadastro completo');
  assert.ok(await noOverflow(page), 'sem overflow em 1440×900 (cards)');
  await shot(page, 'contatos-cards-1440x900.png');

  await page.click('[aria-pressed]', 'Lista', { exact: true });
  await page.waitFor('document.querySelector(".ct-table-wrap") !== null', { label: 'volta para lista' });
  assert.ok(await noOverflow(page), 'sem overflow em 1440×900 (lista)');
  await shot(page, 'contatos-lista-1440x900.png');
  assert.deepEqual(page.pageErrors, [], 'sem erro JS na página');
});

test('CTT-02: Saúde 390×844 — Lista e Cards sem overflow', async () => {
  const s = { searches: 0, opened: [] };
  const page = await openContatos(SAUDE_SENSIVEL, s, 390, 844);
  await search(page, s, SEARCH);
  assert.equal(await page.evaluate('document.querySelector(".ct-table-wrap") !== null && document.querySelectorAll(".ct-card").length === 0'), true, 'modo Lista');
  assert.ok(await noOverflow(page), 'sem overflow em 390×844 (lista)');
  await shot(page, 'contatos-lista-390x844.png');
  await page.click('[aria-pressed]', 'Cards', { exact: true });
  await page.waitFor('document.querySelectorAll(".ct-card").length === 2', { label: 'cards compactos' });
  assert.ok(await noOverflow(page), 'sem overflow em 390×844 (cards)');
  await shot(page, 'contatos-cards-390x844.png');
  assert.deepEqual(page.pageErrors, [], 'sem erro JS na página');
});

test('CTT-01: Negócios e sem permissão sensível — sem coluna nem campo de convênio', async () => {
  for (const me of [NEGOCIOS_SENSIVEL, SAUDE_SEM_SENSIVEL]) {
    const s = { searches: 0, opened: [] };
    const page = await openContatos(me, s);
    await search(page, s, SEARCH);
    const headers = await page.evaluate('[...document.querySelectorAll(".ct-table thead th")].map((th) => th.textContent.trim())');
    assert.ok(!headers.includes('Convênio'), `sem coluna Convênio para ${me.org.orgType}`);
    assert.ok(headers.includes('Ações') && headers.includes('Visualizar'));
    assert.equal(headers.length, 9, `9 colunas: ${headers.join(', ')}`);
    await page.click('[aria-pressed]', 'Cards', { exact: true });
    await page.waitFor('document.querySelectorAll(".ct-card").length === 2', { label: 'cards' });
    const text = await page.evaluate('document.querySelector(".ct-cards").textContent');
    assert.ok(!text.includes('Convênio'), 'sem convênio nos cards');
    assert.ok(text.includes('Gerente:'));
    assert.deepEqual(page.pageErrors, []);
  }
});

test('CTT-08: Drawer desktop 1440×900 — abre pelo clique, fecha por X e por Escape, com DOM verificado', async () => {
  const s = { searches: 0, opened: [] };
  const page = await openContatos(SAUDE_SENSIVEL, s);
  await search(page, s, SEARCH);
  await page.click('.ct-table tbody tr:first-child .ct-name');
  await page.waitFor(`document.querySelector('${DRAWER}')?.offsetHeight > 0 && document.querySelector('${DRAWER} h2')?.textContent === 'Ana Sintética Exemplo'`, { label: 'drawer desktop com Ana' });
  assert.equal(await page.evaluate(`document.querySelector('${DRAWER}').getAttribute('aria-labelledby')`), 'contact-drawer-title');
  assert.ok(await page.evaluate('!!document.querySelector(".contact-drawer-x")'), 'botão fechar presente');
  await shot(page, '05-drawer-aberto-1440x900.png', true);
  await pressEscape(page);

  await page.click('.ct-table tbody tr:first-child .ct-name');
  await page.waitFor(`document.querySelector('${DRAWER}')?.offsetHeight > 0`, { label: 'drawer reaberto' });
  await page.click('.contact-drawer-x');
  await page.waitFor(`!document.querySelector('${DRAWER}')`, { label: 'drawer fechado pelo X' });
  assert.deepEqual(page.pageErrors, [], 'sem erro JS na página');
});

test('Teclado: Enter abre o drawer a partir da linha, Escape fecha e devolve o foco à linha', async () => {
  const s = { searches: 0, opened: [] };
  const page = await openContatos(SAUDE_SENSIVEL, s);
  await search(page, s, SEARCH);
  await page.evaluate(`document.querySelector('.ct-table tbody tr:first-child .ct-name').focus()`);
  assert.equal(await page.evaluate(`document.activeElement === document.querySelector('.ct-table tbody tr:first-child .ct-name')`), true, 'foco na linha');
  await pressKey(page, 'Enter', 'Enter', 13, '\r');
  await page.waitFor(`document.querySelector('${DRAWER}')?.offsetHeight > 0`, { label: 'drawer aberto por Enter' });
  assert.equal(await page.evaluate(`document.querySelector('${DRAWER}').contains(document.activeElement)`), true, 'foco entra no drawer');
  await pressEscape(page);
  assert.equal(await page.evaluate(`document.activeElement === document.querySelector('.ct-table tbody tr:first-child .ct-name')`), true, 'foco volta à linha após Escape');

  await page.evaluate(`document.querySelector('.ct-table tbody tr:first-child .ct-eye-action').focus()`);
  await pressKey(page, 'Enter', 'Enter', 13, '\r');
  await page.waitFor(`document.querySelector('${DRAWER}')?.offsetHeight > 0`, { label: 'drawer aberto pelo botão Visualizar' });
  await pressEscape(page);
  assert.deepEqual(page.pageErrors, [], 'sem erro JS na página');
});

test('Busca sem correspondência — corpo com q, resposta vazia e "Nenhum contato encontrado." em 1440×900 e 390×844', async () => {
  for (const [width, height, name] of [[1440, 900, '09-busca-sem-resultados-1440x900.png'], [390, 844, '10-busca-sem-resultados-390x844.png']]) {
    const s = { searches: 0, opened: [] };
    const page = await openContatos(SAUDE_SENSIVEL, s, width, height);
    const body = await search(page, s, NO_MATCH);
    assert.equal(body.q, NO_MATCH, `termo enviado em body.q (${width}×${height})`);
    assert.equal(body.by, 'term');
    await page.waitFor('[...document.querySelectorAll(".empty")].some((e) => e.textContent === "Nenhum contato encontrado.")', { label: 'mensagem de vazio' });
    assert.equal(await page.evaluate('document.querySelectorAll(".ct-table tbody tr").length + document.querySelectorAll(".ct-card").length'), 0, 'sem linhas nem cards');
    assert.equal(await page.evaluate('document.querySelector(".ct-results-bar").textContent.includes("0 contatos exibidos")'), true, 'contagem 0');
    assert.equal(await page.evaluate(`!!document.querySelector('${DRAWER}')`), false, 'sem drawer');
    assert.ok(await noOverflow(page), `sem overflow (${width}×${height})`);
    await shot(page, name);
    assert.deepEqual(page.pageErrors, [], 'sem erro JS na página');
  }
});

test('Edição móvel 390×844 — drawer, Editar contato, PATCH sintético, atualização do drawer e da lista', async () => {
  const s = { searches: 0, opened: [] };
  const page = await openContatos(SAUDE_SENSIVEL, s, 390, 844);
  await search(page, s, SEARCH);
  await page.click('.ct-table tbody tr:first-child .ct-name');
  await page.waitFor(`document.querySelector('${DRAWER}')?.offsetHeight > 0 && document.querySelector('${DRAWER} h2')?.textContent === 'Ana Sintética Exemplo'`, { label: 'drawer mobile com Ana' });
  assert.ok(await noOverflow(page), 'sem overflow com drawer aberto em 390×844');
  await shot(page, '11-drawer-mobile-390x844.png', true);

  await page.click('button', 'Editar contato');
  await page.waitFor('document.querySelector("#contact-edit-form") !== null', { label: 'formulário de edição' });
  assert.ok(await noOverflow(page), 'sem overflow no formulário de edição em 390×844');
  await shot(page, '12-edicao-mobile-390x844.png', true);

  await page.setField('#contact-edit-form input', NEW_NAME);
  const patchesBefore = s.patches.length;
  const searchesBefore = s.searchBodies.length;
  await page.click('button', 'Salvar alterações');
  await until(() => s.patches.length > patchesBefore, 'PATCH de salvamento');
  const patch = s.patches.at(-1);
  assert.equal(patch.id, C.A, 'PATCH no contato sintético aberto');
  assert.equal(patch.body.fullName, NEW_NAME, 'payload com nome alterado');
  assert.equal(patch.body.phone, '(00) 90000-0001', 'payload mantém telefone');
  assert.equal(patch.body.convenio, 'Convênio Sintético', 'payload mantém convênio (saúde com permissão)');
  assert.ok(!patch.body.cpf, 'CPF vazio não é reenviado');

  await page.waitFor(`!document.querySelector("#contact-edit-form") && document.querySelector('${DRAWER} h2')?.textContent === '${NEW_NAME}'`, { label: 'drawer atualizado com resposta do PATCH' });
  assert.equal(await page.evaluate('document.body.textContent.includes("Cadastro salvo.")'), true, 'aviso de cadastro salvo');
  await until(() => s.searchBodies.length > searchesBefore, 'recarga da busca após salvar');
  assert.equal(s.searchBodies.at(-1).q, SEARCH, 'recarga usa o termo da busca atual');
  await page.waitFor(`document.querySelector('.ct-table tbody tr:first-child .ct-name')?.textContent.includes('${NEW_NAME}')`, { label: 'lista com nome novo' });
  assert.ok(await noOverflow(page), 'sem overflow após salvar com drawer aberto');
  await shot(page, '13-drawer-apos-salvar-390x844.png', true);

  await pressEscape(page);
  assert.equal(await page.evaluate(`document.querySelector('.ct-table tbody tr:first-child .ct-name').textContent.includes('${NEW_NAME}')`), true, 'lista mostra o nome salvo');
  assert.ok(await noOverflow(page), 'sem overflow na lista após fechar drawer');
  await shot(page, '14-lista-apos-edicao-390x844.png');
  assert.deepEqual(page.pageErrors, [], 'sem erro JS na página');
});

test('Mobile 390×844 — Lista sem drawer aberto (layout responsivo)', async () => {
  const s = { searches: 0, opened: [] };
  const page = await openContatos(SAUDE_SENSIVEL, s, 390, 844);
  await search(page, s, SEARCH);
  assert.equal(await page.evaluate('window.innerWidth <= 760'), true, 'viewport móvel');
  assert.ok(await noOverflow(page), 'sem overflow');
  await shot(page, '07-mobile-layout-390x844.png');
  assert.deepEqual(page.pageErrors, [], 'sem erro JS na página');
});
