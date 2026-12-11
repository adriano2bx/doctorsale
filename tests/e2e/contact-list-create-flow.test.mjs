// CTT-01: ação Criar Flow na linha da lista de Contatos, com fixtures sintéticos (sem backend, banco ou Docker).
// Cobre: diálogo pelo contato clicado sem abrir o cadastro, envio com o ID da linha, permissões,
// erro/recuperação, envio duplo bloqueado, teclado/foco, e regressão do botão do drawer.
// Pré-requisitos: frontend/dist construído ("npm run build" em frontend/) e Chrome (CHROME_BIN ou /usr/bin/google-chrome).
// Execução: node --test --test-concurrency=1 tests/e2e/contact-list-create-flow.test.mjs
// Capturas gravadas em artifacts/qa/contact-list-create-flow-20261210/ (somente com dados sintéticos).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertDistBuilt, launchChrome, openPage, serveDist } from './ui-harness.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ok = (json) => ({ status: 200, json });
const fail = (status, code, message) => ({ status, json: { error: { code, message } } });
const clone = (x) => JSON.parse(JSON.stringify(x));
const SHOTS = fileURLToPath(new URL('../../artifacts/qa/contact-list-create-flow-20261210/', import.meta.url));
const DRAWER = '.contact-drawer[role="dialog"]';
const DIALOG = '.related-flow-dialog';
const SEARCH = 'Sintét';

const meFor = (permissions) => ({
  user: { id: 'u-sint-1', name: 'Agente Sintético', profile: { id: 'p-sint-1', name: 'Agente', isMaster: false } },
  conversationView: 'scope',
  org: { id: 'org-sint-1', name: 'Organização Sintética', slug: 'organizacao-sintetica', orgType: 'negocios' },
  permissions,
  features: { simulatedChannel: false },
  scope: { channels: [], queues: [] },
});
const FULL = ['contact.read', 'flow.view', 'flow.create'];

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
// Modelos sintéticos: um funil de oportunidade ativo com etapa aberta, e um processo ativo.
const FLOW_CONFIG = {
  definitions: [
    { id: 'def-opp-1', kind: 'opportunity', name: 'Funil Sintético Comercial', active: true, stages: [{ active: true, role: 'open' }] },
    { id: 'def-proc-1', kind: 'process', name: 'Processo Sintético de Retorno', active: true, stages: [{ active: true, role: 'open' }] },
  ],
  closeReasons: [],
};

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
    accountManager: null, status: 'Ativo', origin: 'Indicação', relationship: 'Cliente potencial',
    category: 'Contato frio', firstContact: false, firstContactAt: null, convenio: null, listCompanyName: null,
  };
  const b = {
    ...base, id: C.B, fullName: 'Bruno Sintético', phone: '(00) 90000-0002', phoneMasked: '(00) 9****-0002',
    accountManager: null, status: 'Inativo', origin: null, relationship: 'Paciente', category: 'Cliente',
    firstContact: false, firstContactAt: null, convenio: null, listCompanyName: null,
  };
  return new Map([[a.id, a], [b.id, b]]);
}

function rowOf(c) {
  return {
    id: c.id, fullName: c.fullName, phoneMasked: c.phoneMasked, status: c.status, origin: c.origin, relationship: c.relationship,
    category: c.category, firstContact: c.firstContact, firstContactAt: c.firstContactAt,
    accountManagerName: c.accountManager?.name ?? null, companyName: c.listCompanyName,
  };
}

// Estado do fixture: registra chamadas para as asserções; `flowResponses` consome respostas de POST /api/flows na ordem.
function newState(me) {
  return {
    me, store: seedStore(), searchBodies: [], opened: [], configCalls: 0, configResponses: [],
    flowPosts: [], flowResponses: [], flowGate: null, flowsListCalls: 0,
  };
}

function makeMock(s) {
  return async ({ method, path: p, body }) => {
    if (method === 'GET' && p === '/api/me') return ok(s.me);
    if (method === 'GET' && p === '/api/contact-qualification-options') return ok(OPTIONS);
    if (method === 'GET' && p === '/api/contact-assignment-options') return ok({ items: [] });
    if (method === 'GET' && p === '/api/contact-tags') return ok({ items: [] });
    if (method === 'GET' && p === '/api/companies') return ok({ items: [], count: 0 });
    if (method === 'GET' && p === '/api/flows') { s.flowsListCalls++; return ok({ hasMore: false, items: [] }); }
    if (method === 'GET' && p === '/api/flows/config') {
      s.configCalls++;
      const next = s.configResponses.shift();
      return next ?? ok(clone(FLOW_CONFIG));
    }
    if (method === 'POST' && p === '/api/flows') {
      s.flowPosts.push(clone(body));
      if (s.flowGate) await s.flowGate;
      const next = s.flowResponses.shift();
      return next ?? ok({ id: 'flow-sintetico-1' });
    }
    if (method === 'POST' && p === '/api/contacts/search') {
      s.searchBodies.push(clone(body) ?? null);
      const term = typeof body?.q === 'string' ? body.q.trim().toLowerCase() : '';
      const items = [...s.store.values()]
        .filter((c) => !term || c.fullName.toLowerCase().includes(term))
        .sort((x, y) => x.fullName.localeCompare(y.fullName, 'pt-BR'))
        .map(rowOf);
      return ok({ items, nextCursor: null });
    }
    const single = p.match(/^\/api\/contacts\/([^/]+)$/);
    if (single && method === 'GET') {
      s.opened.push(single[1]);
      const c = s.store.get(single[1]);
      return c ? ok(clone(c)) : fail(404, 'not_found', 'Contato não encontrado (fixture)');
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

async function openContatos(s, width = 1440, height = 900) {
  const page = await openPage(chrome, makeMock(s));
  await page.cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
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

async function search(page, s, term) {
  const before = s.searchBodies.length;
  await page.setField('input[aria-label="Buscar contato"]', term);
  await until(() => s.searchBodies.length > before, `requisição de busca "${term}"`);
  await page.waitFor('document.querySelectorAll(".ct-results-bar").length === 1 && !document.body.textContent.includes("Buscando contatos")', { label: `resultados de "${term}"` });
}

// Clica no botão Criar Flow da linha que contém o nome; o clique é o do usuário, sem abrir o cadastro.
async function clickRowFlow(page, name) {
  const ok = await page.evaluate(`(() => {
    const tr = [...document.querySelectorAll('.ct-table tbody tr')].find((r) => r.textContent.includes(${JSON.stringify(name)}));
    const btn = tr && tr.querySelector('button[aria-label^="Criar Flow"]');
    if (!btn || btn.disabled) return false;
    btn.click();
    return true;
  })()`);
  if (!ok) throw new Error(`Criar Flow indisponível na linha ${name}`);
}

async function pressKey(page, key, code, keyCode) {
  const base = { key, code, windowsVirtualKeyCode: keyCode };
  await page.cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', ...base });
  await page.cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
}

async function shot(page, name) {
  await mkdir(SHOTS, { recursive: true });
  await sleep(300);
  const { data } = await page.cdp.send('Page.captureScreenshot', { format: 'png' });
  await writeFile(path.join(SHOTS, name), Buffer.from(data, 'base64'));
}

const noDrawer = (page) => page.evaluate(`!document.querySelector('${DRAWER}')`);
const dialogOpen = (page) => page.evaluate(`!!document.querySelector('${DIALOG}')`);
const activeRowFlowLabel = (page) => page.evaluate(`(() => { const el = document.activeElement; return el && el.getAttribute('aria-label'); })()`);
const activeRowName = (page) => page.evaluate(`(() => { const el = document.activeElement; const tr = el && el.closest('tr'); return tr ? tr.textContent : null; })()`);

test('CTT-01 lista: Criar Flow abre o diálogo do contato clicado sem abrir o cadastro e envia o ID dessa linha', async () => {
  const s = newState(meFor(FULL));
  const page = await openContatos(s);
  await search(page, s, SEARCH);

  const actions = await page.evaluate('[...document.querySelectorAll(".ct-table tbody tr")].map((tr) => [...tr.querySelectorAll(".ct-action-icon")].map((b) => ({ label: b.getAttribute("aria-label"), disabled: b.disabled })))');
  assert.equal(actions.length, 2, 'duas linhas sintéticas');
  for (const row of actions) {
    assert.deepEqual(row.map((b) => [b.label, b.disabled]), [
      ['Ligar (indisponível)', true], ['Enviar e-mail (indisponível)', true], ['Iniciar conversa (indisponível)', true], ['Criar Flow', false],
    ], 'só Criar Flow habilitado; ligar, e-mail e conversa seguem indisponíveis');
  }

  await clickRowFlow(page, 'Bruno Sintético');
  await page.waitFor(`!!document.querySelector('${DIALOG}')`, { label: 'diálogo Criar flow' });
  await page.waitFor(`document.querySelector('${DIALOG} select') !== null`, { label: 'modelos carregados' });
  const dialogText = await page.evaluate(`document.querySelector('${DIALOG}').textContent`);
  assert.ok(dialogText.includes('O flow será vinculado a Bruno Sintético'), 'diálogo nomeia o contato clicado');
  assert.ok(!dialogText.includes('Ana Sintética'), 'diálogo não mostra a outra linha');
  assert.equal(await noDrawer(page), true, 'cadastro completo não foi aberto');
  assert.deepEqual(s.opened, [], 'nenhum GET /api/contacts/:id');
  assert.equal(s.configCalls, 1, 'modelos carregados uma vez');
  // O primeiro select é o Tipo; o segundo é o funil ou processo.
  assert.equal(await page.evaluate(`document.querySelectorAll('${DIALOG} select')[1].value`), 'def-opp-1', 'primeiro funil ativo pré-selecionado');
  assert.equal(await page.evaluate(`document.querySelector('${DIALOG} button.primary').disabled`), true, 'envio desabilitado sem título');
  assert.equal(await page.evaluate(`document.querySelector('${DIALOG}').contains(document.activeElement)`), true, 'foco dentro do diálogo ao abrir');
  await shot(page, 'lista-dialogo-criar-flow-1440x900.png');

  await page.setField(`${DIALOG} input`, 'Retorno sintético', { within: DIALOG });
  await page.click('button', 'Criar flow', { within: '.related-flow-form' });
  await page.waitFor(`!document.querySelector('${DIALOG}')`, { label: 'diálogo fechado após envio' });

  assert.deepEqual(s.flowPosts, [{ kind: 'opportunity', definitionId: 'def-opp-1', title: 'Retorno sintético', contactId: C.B }], 'envio usa o ID da linha clicada');
  assert.equal(await noDrawer(page), true, 'continua sem cadastro aberto');
  await page.waitFor('[...document.querySelectorAll(".notice.ok")].some((n) => n.textContent.includes("Flow criado e vinculado"))', { label: 'aviso de sucesso na lista' });
  assert.equal(await activeRowLabelOk(page), true, 'foco volta ao botão Criar Flow da linha');
  assert.ok((await activeRowName(page)).includes('Bruno Sintético'), 'foco volta à linha de Bruno');
  await shot(page, 'lista-apos-criar-flow-1440x900.png');
});

async function activeRowLabelOk(page) {
  return (await activeRowFlowLabel(page)) === 'Criar Flow';
}

test('CTT-01 lista: sem contact.read, flow.view ou flow.create o botão fica indisponível e nenhum modelo é pedido', async () => {
  // Sem contact.read a página de Contatos nem abre; as combinações abaixo cobrem os dois outros pré-requisitos isoladamente.
  for (const permissions of [['contact.read'], ['contact.read', 'flow.view'], ['contact.read', 'flow.create']]) {
    const s = newState(meFor(permissions));
    const page = await openContatos(s);
    await search(page, s, SEARCH);
    const labels = await page.evaluate('[...document.querySelectorAll(".ct-table tbody tr:first-child .ct-action-icon")].map((b) => ({ label: b.getAttribute("aria-label"), disabled: b.disabled }))');
    const flow = labels.find((b) => b.label.startsWith('Criar Flow'));
    assert.deepEqual(flow, { label: 'Criar Flow (indisponível)', disabled: true }, `permissões ${permissions.join(',')}`);
    assert.equal(s.configCalls, 0, 'sem permissão completa, nenhum GET /api/flows/config');
    assert.equal(s.flowPosts.length, 0, 'nenhum POST /api/flows');
  }
});

test('CTT-01 lista: erro ao carregar modelos é recuperável; envio duplo é bloqueado; erro de envio preserva o título', async () => {
  const s = newState(meFor(FULL));
  s.configResponses.push(fail(500, 'fixture_unavailable', 'Modelos indisponíveis (sintético)'));
  const page = await openContatos(s);
  await search(page, s, SEARCH);

  await clickRowFlow(page, 'Ana Sintética');
  await page.waitFor(`document.querySelector('${DIALOG} [role="alert"]')?.textContent.includes('Modelos indisponíveis (sintético)')`, { label: 'erro de modelos' });
  await page.click('button', 'Tentar novamente', { within: DIALOG });
  await page.waitFor(`document.querySelector('${DIALOG} select') !== null`, { label: 'modelos após nova tentativa' });
  assert.equal(s.configCalls, 2, 'nova tentativa refez o GET de modelos');

  await page.setField(`${DIALOG} input`, 'Retorno', { within: DIALOG });
  // Primeiro envio fica em voo; o segundo, pelo teclado (requestSubmit), não pode gerar outro POST.
  s.flowGate = new Promise((resolve) => { s.releaseFlow = resolve; });
  await page.click('button', 'Criar flow', { within: '.related-flow-form' });
  await page.waitFor(`document.querySelector('${DIALOG} button.primary')?.textContent === 'Criando…' && document.querySelector('${DIALOG} button.primary').disabled`, { label: 'botão Criando… desabilitado' });
  await page.evaluate(`document.querySelector('${DIALOG} form').requestSubmit(); document.querySelector('${DIALOG} form').requestSubmit(); true`);
  await sleep(200);
  assert.equal(s.flowPosts.length, 1, 'envio duplo bloqueado');
  assert.equal(await page.evaluate(`document.querySelector('${DIALOG} .related-flow-actions .ghost').disabled`), true, 'cancelar desabilitado durante envio');

  s.flowResponses.push(fail(409, 'definition_inactive', 'Modelo inativo (sintético)'));
  s.flowGate = null; s.releaseFlow();
  await page.waitFor(`document.querySelector('${DIALOG} [role="alert"]')?.textContent.includes('Modelo inativo (sintético)')`, { label: 'erro de envio' });
  assert.equal(await dialogOpen(page), true, 'diálogo continua aberto após erro');
  assert.equal(await page.evaluate(`document.querySelector('${DIALOG} input').value`), 'Retorno', 'título preservado após erro');
  assert.equal(await page.evaluate(`document.querySelector('${DIALOG} button.primary').disabled`), false, 'envio liberado para nova tentativa');

  await page.click('button', 'Criar flow', { within: '.related-flow-form' });
  await page.waitFor(`!document.querySelector('${DIALOG}')`, { label: 'diálogo fechado após sucesso' });
  assert.equal(s.flowPosts.length, 2, 'uma tentativa com erro e uma com sucesso');
  assert.deepEqual(s.flowPosts.map((b) => b.contactId), [C.A, C.A], 'ambas as tentativas usam o ID de Ana');
});

test('CTT-01 lista: Escape e Cancelar fecham sem enviar e devolvem o foco ao botão da linha', async () => {
  const s = newState(meFor(FULL));
  const page = await openContatos(s);
  await search(page, s, SEARCH);

  await clickRowFlow(page, 'Bruno Sintético');
  await page.waitFor(`document.querySelector('${DIALOG} select') !== null`, { label: 'modelos carregados' });
  await pressKey(page, 'Escape', 'Escape', 27);
  await page.waitFor(`!document.querySelector('${DIALOG}')`, { label: 'Escape fecha o diálogo' });
  assert.equal(s.flowPosts.length, 0, 'Escape não envia');
  assert.equal(await activeRowLabelOk(page), true, 'foco voltou ao botão Criar Flow');
  assert.ok((await activeRowName(page)).includes('Bruno Sintético'));

  await clickRowFlow(page, 'Ana Sintética');
  await page.waitFor(`document.querySelector('${DIALOG} select') !== null`, { label: 'modelos carregados' });
  await page.click('button', 'Cancelar', { within: '.related-flow-actions' });
  await page.waitFor(`!document.querySelector('${DIALOG}')`, { label: 'Cancelar fecha o diálogo' });
  assert.equal(s.flowPosts.length, 0, 'Cancelar não envia');
  assert.ok((await activeRowName(page)).includes('Ana Sintética'), 'foco voltou à linha de Ana');
  assert.equal(await noDrawer(page), true, 'nenhum cadastro aberto nos dois fluxos');
});

test('CTT-01 drawer: o botão Criar flow do cadastro aberto continua enviando o contato do cadastro', async () => {
  const s = newState(meFor(FULL));
  const page = await openContatos(s);
  await search(page, s, SEARCH);

  await page.click('.item-main', 'Ana Sintética', { exact: false });
  await page.waitFor(`document.querySelector('${DRAWER} .contact-drawer-actions') !== null`, { label: 'cadastro aberto' });
  await page.click('button', 'Criar flow', { within: '.contact-drawer-actions' });
  await page.waitFor(`!!document.querySelector('${DIALOG} select')`, { label: 'modelos no drawer' });
  assert.ok((await page.evaluate(`document.querySelector('${DIALOG}').textContent`)).includes('O flow será vinculado a Ana Sintética Exemplo'));
  await page.setField(`${DIALOG} input`, 'Retorno pelo cadastro', { within: DIALOG });
  await page.click('button', 'Criar flow', { within: '.related-flow-form' });
  await page.waitFor(`!document.querySelector('${DIALOG}')`, { label: 'diálogo fechado' });
  assert.deepEqual(s.flowPosts.map((b) => b.contactId), [C.A]);
  await page.waitFor(`document.querySelector('${DRAWER}')?.textContent.includes('Flow criado e vinculado')`, { label: 'aviso no drawer' });
  assert.equal(await page.evaluate(`!!document.querySelector('${DRAWER}')`), true, 'drawer continua aberto');
  assert.equal(await page.evaluate(`document.querySelector('.contact-drawer-actions button.secondary-action') === document.activeElement`), true, 'foco volta ao botão do drawer');
});
