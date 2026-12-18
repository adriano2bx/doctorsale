// CTT-01: ação Criar Flow na linha da lista de Empresas (Contatos > Empresas), com fixtures sintéticos.
// Sem backend, banco ou Docker: o harness intercepta /api/* e responde com dados fictícios.
// Cobre: diálogo pela empresa clicada sem GET /api/companies/:id nem drawer; envio com companyId (sem contactId)
// da linha certa com duas empresas; permissões (contact.read, flow.view, flow.create) sem GET de catálogo/POST;
// erro/retry, envio duplo bloqueado, Escape/Cancelar devolvendo foco; Ver card completo preservado; capturas desktop e 390×844.
// Pré-requisitos: frontend/dist construído ("npm run build" em frontend/) e Chrome (CHROME_BIN ou /usr/bin/google-chrome).
// Execução: node --test --test-concurrency=1 tests/e2e/company-list-create-flow.test.mjs
// Capturas gravadas em artifacts/qa/company-list-create-flow-20261210/ (somente com dados sintéticos).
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
const SHOTS = fileURLToPath(new URL('../../artifacts/qa/company-list-create-flow-20261210/', import.meta.url));
const DIALOG = '.related-flow-dialog';
const FULL = ['contact.read', 'flow.view', 'flow.create'];

const meFor = (permissions) => ({
  user: { id: 'u-sint-1', name: 'Agente Sintético', profile: { id: 'p-sint-1', name: 'Agente', isMaster: false } },
  conversationView: 'scope',
  org: { id: 'org-sint-1', name: 'Organização Sintética', slug: 'organizacao-sintetica', orgType: 'negocios' },
  permissions,
  features: { simulatedChannel: false },
  scope: { channels: [], queues: [] },
});

// Duas empresas sintéticas com nomes e CNPJs fictícios (não correspondem a empresas reais).
const K = { ALFA: '00000000-0000-4000-8000-0000000000c1', BETA: '00000000-0000-4000-8000-0000000000c2' };
const company = (id, name, legalName, cnpj, status, relationship) => ({
  id, name, legalName, cnpj, stateRegistration: null, municipalRegistration: null, companySize: null,
  phone: null, email: null, emailType: 'Individual', address: null, website: null, linkedin: null,
  instagram: null, facebook: null, status, relationship, accountManager: null,
  contacts: [], contactsNextCursor: null, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
});
const COMPANIES = {
  [K.ALFA]: company(K.ALFA, 'Empresa Sintética Alfa', 'Alfa Sintética LTDA', '90000000000101', 'Ativa', 'Cliente'),
  [K.BETA]: company(K.BETA, 'Empresa Sintética Beta', 'Beta Sintética LTDA', '90000000000202', 'Inativa', 'Parceiro'),
};
const option = (id, kind, name) => ({ id, kind, name, systemCode: null, isDefault: true, active: true, sortOrder: 1, used: false });
const OPTIONS = {
  items: {
    status: [option('st1', 'status', 'Ativo')], origin: [option('or1', 'origin', 'Indicação')],
    relationship: [option('rl1', 'relationship', 'Cliente potencial')], category: [option('ct1', 'category', 'Contato frio')],
  },
  defaults: { status: 'Ativo', relationship: 'Cliente potencial', category: 'Contato frio' },
};
// Modelos sintéticos: um funil de oportunidade e um processo, ambos ativos com etapa aberta.
const FLOW_CONFIG = {
  definitions: [
    { id: 'def-opp-1', kind: 'opportunity', name: 'Funil Sintético Comercial', active: true, stages: [{ active: true, role: 'open' }] },
    { id: 'def-proc-1', kind: 'process', name: 'Processo Sintético de Retorno', active: true, stages: [{ active: true, role: 'open' }] },
  ],
  closeReasons: [],
};

function newState(me) {
  return {
    me, companies: clone(COMPANIES), listCalls: 0, opened: [], timelineCalls: 0,
    configCalls: 0, configResponses: [], flowPosts: [], flowResponses: [], flowGate: null, releaseFlow: null, companyFlowQueries: [],
  };
}

function makeMock(s) {
  return async ({ method, path: p, query, body }) => {
    if (method === 'GET' && p === '/api/me') return ok(s.me);
    if (method === 'GET' && p === '/api/contact-qualification-options') return ok(OPTIONS);
    if (method === 'GET' && p === '/api/contact-assignment-options') return ok({ items: [] });
    if (method === 'GET' && p === '/api/contact-tags') return ok({ items: [] });
    if (method === 'POST' && p === '/api/contacts/search') return ok({ items: [], nextCursor: null });
    if (method === 'GET' && p === '/api/companies') {
      s.listCalls++;
      const items = Object.values(s.companies).sort((x, y) => x.name.localeCompare(y.name, 'pt-BR')).map((c) => ({ ...c, contacts: undefined, contactsNextCursor: undefined }));
      return ok({ items, count: items.length, hasMore: false, nextCursor: null });
    }
    const timeline = p.match(/^\/api\/companies\/([^/]+)\/timeline$/);
    if (timeline && method === 'GET') { s.timelineCalls++; return ok({ items: [], hasMore: false, nextCursor: null }); }
    const contacts = p.match(/^\/api\/companies\/([^/]+)\/contacts$/);
    if (contacts && method === 'GET') return ok({ items: [], nextCursor: null });
    const single = p.match(/^\/api\/companies\/([^/]+)$/);
    if (single && method === 'GET') {
      s.opened.push(single[1]);
      const c = s.companies[single[1]];
      return c ? ok(clone(c)) : fail(404, 'not_found', 'Empresa não encontrada (fixture)');
    }
    if (method === 'GET' && p === '/api/flows/config') {
      s.configCalls++;
      const next = s.configResponses.shift();
      return next ?? ok(clone(FLOW_CONFIG));
    }
    if (method === 'GET' && p === '/api/flows') {
      s.companyFlowQueries.push(query);
      const items = [{ id: 'flow-empresa-sintetico', kind: 'process', title: 'Processo Sintético da Empresa', status: 'open', definition: { name: 'Processo Sintético' }, stage: { name: 'Em atendimento' }, responsible: { name: 'Agente Sintético' }, pendingChecklistItems: 0 }];
      if (new URLSearchParams(query).get('limit') === '40') items.push({ ...items[0], id: 'flow-empresa-sintetico-2', title: 'Oportunidade Sintética da Empresa', kind: 'opportunity' });
      return ok({ items, hasMore: new URLSearchParams(query).get('limit') === '20' });
    }
    if (method === 'POST' && p === '/api/flows') {
      s.flowPosts.push(clone(body));
      if (s.flowGate) await s.flowGate;
      const next = s.flowResponses.shift();
      return next ?? ok({ id: 'flow-sintetico-empresa-1' });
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

async function openEmpresas(s, width = 1440, height = 900) {
  const page = await openPage(chrome, makeMock(s));
  await page.cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  await sleep(100);
  await page.goto(`${dist.url}/`);
  await page.waitFor('[...document.querySelectorAll(".nav")].some((b) => b.textContent.includes("Contatos & Empresas"))', { label: 'menu Contatos' });
  await page.click('.nav', 'Contatos & Empresas', { exact: false });
  await page.waitFor('document.querySelector(\'[aria-label="Busca de contatos"]\')', { label: 'tela Contatos' });
  await page.click('button', 'Empresas', { exact: true, within: '.ct-page' });
  await page.waitFor('document.querySelector(\'[aria-label="Lista de empresas"]\') && document.querySelectorAll(".emco-table tbody tr").length === 2', { label: 'lista de empresas com duas linhas' });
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

// Clica no Criar Flow da linha (ou card) que contém o nome; o clique é o do usuário.
async function clickCompanyFlow(page, name, view = 'list') {
  const rows = view === 'list' ? '.emco-table tbody tr' : '.emco-cards-item';
  const ok = await page.evaluate(`(() => {
    const row = [...document.querySelectorAll(${JSON.stringify(rows)})].find((r) => r.textContent.includes(${JSON.stringify(name)}));
    const btn = row && row.querySelector('button[aria-label^="Criar Flow"]');
    if (!btn || btn.disabled) return false;
    btn.click();
    return true;
  })()`);
  if (!ok) throw new Error(`Criar Flow indisponível na empresa ${name}`);
}

// Ver card completo da linha que contém o nome (ação existente, preservada).
async function clickVerCard(page, name) {
  const ok = await page.evaluate(`(() => {
    const row = [...document.querySelectorAll('.emco-table tbody tr')].find((r) => r.textContent.includes(${JSON.stringify(name)}));
    const btn = row && [...row.querySelectorAll('button')].find((b) => b.textContent.startsWith('Ver card completo'));
    if (!btn) return false;
    btn.click();
    return true;
  })()`);
  if (!ok) throw new Error(`Ver card completo indisponível na empresa ${name}`);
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

const dialogOpen = (page) => page.evaluate(`!!document.querySelector('${DIALOG}')`);
const activeLabel = (page) => page.evaluate(`(() => { const el = document.activeElement; return el && el.getAttribute('aria-label'); })()`);
const drawerAbsent = (page) => page.evaluate(`!document.querySelector('.contact-drawer[role="dialog"]') && !document.querySelector('.emco-table-row--selected') && !document.querySelector('.emco-cards-card--selected') && !document.querySelector('.card-view')`);

test('CTT-01 empresas: Criar Flow da linha abre o diálogo da empresa clicada sem GET do cadastro nem drawer, e envia companyId da linha', async () => {
  const s = newState(meFor(FULL));
  const page = await openEmpresas(s);

  const labels = await page.evaluate('[...document.querySelectorAll(".emco-table tbody tr")].map((tr) => [tr.querySelector("th").textContent, tr.querySelector("button[aria-label^=\\"Criar Flow\\"]").getAttribute("aria-label"), tr.querySelector("button[aria-label^=\\"Criar Flow\\"]").disabled])');
  assert.deepEqual(labels, [
    ['Empresa Sintética Alfa', 'Criar Flow de Empresa Sintética Alfa', false],
    ['Empresa Sintética Beta', 'Criar Flow de Empresa Sintética Beta', false],
  ], 'cada linha tem Criar Flow habilitado com o nome da própria empresa');
  const verCard = await page.evaluate('[...document.querySelectorAll(".emco-table-action-btn")].map((b) => b.textContent.replace(/\\s+/g, " ").trim()).filter((t) => t.startsWith("Ver card"))');
  assert.equal(verCard.length, 2, 'uma ação Ver card completo por linha');
  assert.ok(verCard.every((t) => t.startsWith('Ver card completo')), 'Ver card completo preservada em cada linha');
  assert.equal(await page.evaluate('document.querySelectorAll(".emco-table-action a[href^=\\"tel:\\"], .emco-table-action a[href^=\\"mailto:\\"]").length'), 0, 'sem telefone ou e-mail nas ações');
  const opened = s.opened.length;

  await clickCompanyFlow(page, 'Beta');
  await page.waitFor(`!!document.querySelector('${DIALOG} select')`, { label: 'modelos carregados' });
  const dialogText = await page.evaluate(`document.querySelector('${DIALOG}').textContent`);
  assert.ok(dialogText.includes('O flow será vinculado à empresa Empresa Sintética Beta'), 'diálogo nomeia a empresa clicada');
  assert.ok(!dialogText.includes('Alfa'), 'diálogo não mostra a outra linha');
  assert.ok(dialogText.includes('EMPRESA'), 'rótulo do diálogo indica empresa');
  assert.equal(s.opened.length, opened, 'nenhum GET /api/companies/:id ao abrir o diálogo');
  assert.equal(await drawerAbsent(page), true, 'cadastro da empresa não foi aberto');
  assert.equal(s.configCalls, 1, 'modelos carregados uma vez');
  assert.equal(await page.evaluate(`document.querySelectorAll('${DIALOG} select')[1].value`), 'def-opp-1', 'primeiro funil ativo pré-selecionado');
  assert.equal(await page.evaluate(`document.querySelector('${DIALOG} button.primary').disabled`), true, 'envio desabilitado sem título');
  await shot(page, 'empresas-dialogo-criar-flow-1440x900.png');

  await page.setField(`${DIALOG} input`, 'Retorno sintético empresa', { within: DIALOG });
  await page.click('button', 'Criar flow', { within: '.related-flow-form' });
  await page.waitFor(`!document.querySelector('${DIALOG}')`, { label: 'diálogo fechado após envio' });

  assert.deepEqual(s.flowPosts, [{ kind: 'opportunity', definitionId: 'def-opp-1', title: 'Retorno sintético empresa', companyId: K.BETA }], 'envio com companyId da empresa Beta, sem contactId');
  assert.equal(await drawerAbsent(page), true, 'continua sem cadastro aberto');
  await page.waitFor('[...document.querySelectorAll(".notice.ok")].some((n) => n.textContent.includes("Flow criado e vinculado à empresa"))', { label: 'aviso de sucesso na lista de empresas' });
  assert.equal(await activeLabel(page), 'Criar Flow de Empresa Sintética Beta', 'foco volta ao botão da linha Beta');
  await shot(page, 'empresas-apos-criar-flow-1440x900.png');

  // Segunda empresa: a escolha segue sendo da linha clicada, não da primeira ou da última enviada.
  await clickCompanyFlow(page, 'Alfa');
  await page.waitFor(`!!document.querySelector('${DIALOG} select')`, { label: 'modelos da segunda empresa' });
  assert.ok((await page.evaluate(`document.querySelector('${DIALOG}').textContent`)).includes('Empresa Sintética Alfa'), 'diálogo nomeia Alfa');
  await page.setField(`${DIALOG} input`, 'Retorno Alfa', { within: DIALOG });
  await page.click('button', 'Criar flow', { within: '.related-flow-form' });
  await page.waitFor(`!document.querySelector('${DIALOG}')`, { label: 'diálogo da Alfa fechado' });
  assert.deepEqual(s.flowPosts.map((b) => b.companyId), [K.BETA, K.ALFA], 'cada envio usa a empresa da própria linha');
  assert.ok(s.flowPosts.every((b) => !('contactId' in b)), 'nenhum envio leva contactId');
  assert.equal(await activeLabel(page), 'Criar Flow de Empresa Sintética Alfa', 'foco volta à linha Alfa');
});

test('CTT-01 empresas: Escape e Cancelar fecham sem enviar e devolvem o foco à linha; erro de modelos é recuperável', async () => {
  const s = newState(meFor(FULL));
  s.configResponses.push(fail(500, 'fixture_unavailable', 'Modelos indisponíveis (sintético)'));
  const page = await openEmpresas(s);

  await clickCompanyFlow(page, 'Alfa');
  await page.waitFor(`document.querySelector('${DIALOG} [role="alert"]')?.textContent.includes('Modelos indisponíveis (sintético)')`, { label: 'erro de modelos' });
  await page.click('button', 'Tentar novamente', { within: DIALOG });
  await page.waitFor(`!!document.querySelector('${DIALOG} select')`, { label: 'modelos após nova tentativa' });
  assert.equal(s.configCalls, 2, 'nova tentativa refez o GET de modelos');
  await pressKey(page, 'Escape', 'Escape', 27);
  await page.waitFor(`!document.querySelector('${DIALOG}')`, { label: 'Escape fecha o diálogo' });
  assert.equal(s.flowPosts.length, 0, 'Escape não envia');
  assert.equal(await activeLabel(page), 'Criar Flow de Empresa Sintética Alfa', 'foco voltou à linha Alfa');

  await clickCompanyFlow(page, 'Beta');
  await page.waitFor(`!!document.querySelector('${DIALOG} select')`, { label: 'modelos carregados' });
  await page.click('button', 'Cancelar', { within: '.related-flow-actions' });
  await page.waitFor(`!document.querySelector('${DIALOG}')`, { label: 'Cancelar fecha o diálogo' });
  assert.equal(s.flowPosts.length, 0, 'Cancelar não envia');
  assert.equal(await activeLabel(page), 'Criar Flow de Empresa Sintética Beta', 'foco voltou à linha Beta');
  assert.equal(s.opened.length, 0, 'nenhum GET /api/companies/:id nas duas aberturas');
  assert.equal(await drawerAbsent(page), true, 'nenhum cadastro aberto');
});

test('CTT-01 empresas: envio duplo é bloqueado; erro de envio preserva o título e nova tentativa usa a mesma empresa', async () => {
  const s = newState(meFor(FULL));
  const page = await openEmpresas(s);

  await clickCompanyFlow(page, 'Beta');
  await page.waitFor(`!!document.querySelector('${DIALOG} select')`, { label: 'modelos carregados' });
  await page.setField(`${DIALOG} input`, 'Retorno', { within: DIALOG });
  // Primeiro envio fica em voo; os dois seguintes, pelo teclado (requestSubmit), não podem gerar POST.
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
  assert.deepEqual(s.flowPosts.map((b) => b.companyId), [K.BETA, K.BETA], 'ambas as tentativas usam a empresa Beta');
  assert.ok(s.flowPosts.every((b) => !('contactId' in b)));
});

test('CTT-01 empresas: sem contact.read, flow.view ou flow.create o botão fica desabilitado e nenhum modelo nem POST é feito', async () => {
  for (const permissions of [['contact.read'], ['contact.read', 'flow.view'], ['contact.read', 'flow.create']]) {
    const s = newState(meFor(permissions));
    const page = await openEmpresas(s);
    const btn = await page.evaluate(`(() => { const b = [...document.querySelectorAll('.emco-table tbody tr')][0].querySelector('button[aria-label^="Criar Flow"]'); return { label: b.getAttribute('aria-label'), disabled: b.disabled }; })()`);
    assert.deepEqual(btn, { label: 'Criar Flow de Empresa Sintética Alfa (indisponível)', disabled: true }, `permissões ${permissions.join(',')}`);
    await page.evaluate(`document.querySelector('.emco-table tbody tr button[aria-label^="Criar Flow"]').click(); true`);
    await sleep(200);
    assert.equal(await dialogOpen(page), false, 'diálogo não abre sem permissão completa');
    assert.equal(s.configCalls, 0, 'nenhum GET /api/flows/config');
    assert.equal(s.flowPosts.length, 0, 'nenhum POST /api/flows');
    assert.equal(s.opened.length, 0, 'nenhum GET do cadastro');
    // Ver card completo continua disponível para quem já vê a lista.
    await clickVerCard(page, 'Alfa');
    await page.waitFor('[...document.querySelectorAll(".card-view h2")].some((h) => h.textContent.includes("Empresa Sintética Alfa"))', { label: 'cadastro aberto por Ver card completo' });
    assert.deepEqual(s.opened, [K.ALFA], 'Ver card completo faz o GET do cadastro, como antes');
  }
});

test('CTT-19 empresas: ficha mostra Flows vinculados e a consulta inclui companyId e escopo de visibilidade', async () => {
  const s = newState(meFor(FULL));
  const page = await openEmpresas(s);
  await clickVerCard(page, 'Alfa');
  await page.waitFor('document.querySelector("[aria-label=\\"Flows da empresa\\"] .contact-flow-list li")', { label: 'Flow sintético associado listado' });
  assert.ok((await page.evaluate('document.querySelector("[aria-label=\\"Flows da empresa\\"]").textContent')).includes('Processo Sintético da Empresa'));
  assert.equal(s.companyFlowQueries.length, 1);
  const params = new URLSearchParams(s.companyFlowQueries[0]);
  assert.equal(params.get('companyId'), K.ALFA);
  assert.equal(params.get('scope'), 'mine');
  await page.click('button', 'Carregar mais Flows');
  await page.waitFor('document.querySelectorAll("[aria-label=\\"Flows da empresa\\"] .contact-flow-list li").length === 2', { label: 'próxima página de Flows carregada' });
  assert.equal(new URLSearchParams(s.companyFlowQueries[1]).get('limit'), '40');
  await page.cdp.close();
});

test('CTT-01 empresas: modo Cards tem o mesmo Criar Flow; Ver card completo continua no cartão; mobile 390×844 captura a lista e o diálogo', async () => {
  const s = newState(meFor(FULL));
  const page = await openEmpresas(s, 390, 844);
  await page.click('button', 'Cards', { exact: true, within: '.emco-view-toggle' });
  await page.waitFor('document.querySelectorAll(".emco-cards-item").length === 2', { label: 'cards de empresas' });
  const cardLabels = await page.evaluate('[...document.querySelectorAll(".emco-cards-item button[aria-label^=\\"Criar Flow\\"]")].map((b) => [b.getAttribute("aria-label"), b.disabled])');
  assert.deepEqual(cardLabels, [['Criar Flow de Empresa Sintética Alfa', false], ['Criar Flow de Empresa Sintética Beta', false]]);
  await shot(page, 'empresas-cards-390x844.png');

  await clickCompanyFlow(page, 'Alfa', 'cards');
  await page.waitFor(`!!document.querySelector('${DIALOG} select')`, { label: 'modelos no mobile' });
  await shot(page, 'empresas-dialogo-criar-flow-390x844.png');
  await page.click('button', 'Cancelar', { within: '.related-flow-actions' });
  await page.waitFor(`!document.querySelector('${DIALOG}')`, { label: 'cancelar no mobile' });
  assert.equal(await activeLabel(page), 'Criar Flow de Empresa Sintética Alfa', 'foco volta ao card da Alfa');
  assert.equal(s.flowPosts.length, 0);

  await page.click('button', 'Lista', { exact: true, within: '.emco-view-toggle' });
  await page.waitFor('document.querySelectorAll(".emco-table tbody tr").length === 2', { label: 'lista no mobile' });
  await shot(page, 'empresas-lista-390x844.png');
  assert.equal(page.pageErrors.length, 0, `erros de página: ${page.pageErrors.join(' | ')}`);
});
