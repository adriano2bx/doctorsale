// Sessão expirada no navegador (401 global) · fixtures sintéticos, sem backend, banco ou dados reais.
// /api/* é interceptado no Chrome pelo ui-harness. Cenários:
//  - 401 em chamada posterior ao login: volta ao login e descarta o shell (módulo e nome do usuário somem);
//    após novo login a sessão volta a funcionar.
//  - Login inválido (401 em /api/auth/login): mostra erro de credencial, sem loop de logout ou recarga.
//  - 403, 409 e erro de rede em chamada autenticada: a sessão permanece.
// Pré-requisitos: frontend/dist construído ("npm run build" em frontend/) e Chrome instalado (CHROME_BIN ou /usr/bin/google-chrome).
// Evidência: artifacts/qa/session-expiry-20261211/ (resultados em JSON e uma captura sem dados reais).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertDistBuilt, launchChrome, openPage, serveDist } from './ui-harness.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const EVID = path.join(ROOT, 'artifacts', 'qa', 'session-expiry-20261211');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Senhas sintéticas de fixture (não são as credenciais de seed).
const PASSWORD_OK = 'senha-sintetica-ok';
const PASSWORD_BAD = 'senha-sintetica-invalida';
const EMAIL = 'agente.sintetico@example.invalid';
const ORG = 'clinica-sintetica';

// Catálogos de Contatos com a forma que o módulo espera (sem dados reais).
const option = (id, kind, name) => ({ id, kind, name, systemCode: null, isDefault: true, active: true, sortOrder: 1, used: false });
const QUALIFICATION_OPTIONS = {
  items: {
    status: [option('st1', 'status', 'Ativo')],
    origin: [option('or1', 'origin', 'Indicação')],
    relationship: [option('rl1', 'relationship', 'Cliente potencial')],
    category: [option('ct1', 'category', 'Contato frio')],
  },
  defaults: { status: 'Ativo', relationship: 'Cliente potencial', category: 'Contato frio' },
};
const ok = (json) => ({ status: 200, json });
const fail = (status, code, message) => ({ status, json: { error: { code, message } } });

const ME = {
  user: { id: 'u-sint-1', name: 'Agente Sintético', profile: { id: 'p-sint-1', name: 'Agente', isMaster: false } },
  conversationView: 'scope',
  org: { id: 'org-sint-1', name: 'Clínica Sintética', slug: ORG, orgType: 'saude' },
  permissions: ['contact.read', 'contact.write'],
  features: { simulatedChannel: false },
  scope: { channels: [], queues: [] },
};

/** Estado do servidor simulado. `contactsStatus` define a resposta da busca de contatos (módulo Contatos). */
function newState() {
  return { sessionValid: false, contactsStatus: null, contactsErrorMessage: '', log: { logins: 0, meCalls: 0, contactsCalls: 0 } };
}

function makeMock(s) {
  return async ({ method, path: p, body }) => {
    if (method === 'POST' && p === '/api/auth/login') {
      s.log.logins += 1;
      if (body?.password === PASSWORD_OK) { s.sessionValid = true; return ok({}); }
      return fail(401, 'invalid_credentials', 'Credenciais inválidas');
    }
    if (method === 'GET' && p === '/api/me') {
      s.log.meCalls += 1;
      return s.sessionValid ? ok(ME) : fail(401, 'unauthenticated', 'Sessão expirada');
    }
    if (method === 'POST' && p === '/api/contacts/search') {
      s.log.contactsCalls += 1;
      if (s.contactsStatus) return fail(s.contactsStatus, 'fixture_error', s.contactsErrorMessage || 'Falha simulada');
      return ok({ items: [] });
    }
    if (method === 'GET' && p === '/api/contact-qualification-options') return ok(QUALIFICATION_OPTIONS);
    if (method === 'GET' && p === '/api/contact-assignment-options') return ok({ items: [] });
    if (method === 'GET' && p === '/api/contact-tags') return ok({ items: [] });
    if (method === 'GET' && p === '/api/companies') return ok({ items: [], count: 0 });
    // Demais chamadas dos módulos: respostas vazias, sem dados.
    if (method === 'GET') return ok({ items: [] });
    return undefined;
  };
}

let chrome;
let dist;
before(async () => {
  assertDistBuilt();
  dist = await serveDist();
  chrome = await launchChrome();
  fs.mkdirSync(EVID, { recursive: true });
});
after(async () => {
  await chrome?.close();
  await dist?.close();
});

async function loginAs(page, password) {
  await page.waitFor('!!document.querySelector(".login-wrap")', { label: 'tela de login' });
  await page.setField('input[type="email"]', EMAIL, { within: '.login-wrap' });
  await page.setField('input[type="password"]', password, { within: '.login-wrap' });
  await page.click('button', 'Entrar', { within: '.login-wrap' });
}

async function openApp(s) {
  const page = await openPage(chrome, makeMock(s));
  await page.goto(`${dist.url}/`);
  return page;
}

const shellVisible = (page) => page.evaluate('!!document.querySelector(".shell")');
const loginVisible = (page) => page.evaluate('!!document.querySelector(".login-wrap")');

/** Abre Contatos e dispara uma busca (o módulo só consulta o servidor ao digitar). Espera a chamada chegar ao servidor simulado. */
async function searchInContatos(page, s) {
  await page.click('.nav', 'Contatos & Empresas', { exact: false });
  await page.waitFor('!!document.querySelector(\'input[aria-label="Buscar contato"]\')', { label: 'campo de busca de contatos' });
  const before = s.log.contactsCalls;
  await page.setField('input[aria-label="Buscar contato"]', 'Sin');
  const end = Date.now() + 8000;
  while (s.log.contactsCalls === before && Date.now() < end) await sleep(50);
  assert.ok(s.log.contactsCalls > before, 'a busca de contatos deveria ter chegado ao servidor simulado');
}

const results = [];
async function record(name, fn) {
  try {
    await fn();
    results.push({ name, status: 'PASS' });
  } catch (err) {
    results.push({ name, status: 'FAIL', detail: String(err?.message ?? err) });
    throw err;
  }
}

test('401 em chamada posterior ao login volta ao login e descarta o shell; novo login restaura a sessão', async () => {
  const s = newState();
  const page = await openApp(s);
  await record('401 após login: entrada', async () => {
    await loginAs(page, PASSWORD_OK);
    await page.waitFor('!!document.querySelector(".shell")', { label: 'shell após login' });
    assert.equal(await page.text('.topbar .user'), ME.user.name);
  });

  await record('401 após login: retorno ao login', async () => {
    // Simula expiração no servidor: a próxima chamada autenticada (busca de contatos) responde 401.
    s.sessionValid = false;
    s.contactsStatus = 401;
    await searchInContatos(page, s);
    await page.waitFor('!!document.querySelector(".login-wrap")', { label: 'retorno ao login após 401' });
    assert.equal(await shellVisible(page), false, 'shell não deveria permanecer na tela');
    const body = await page.bodyText();
    assert.doesNotMatch(body, new RegExp(ME.user.name));
    assert.doesNotMatch(body, new RegExp(ME.org.name));
    assert.equal(await page.evaluate('!!document.querySelector(".topbar")'), false, 'topbar autenticada deveria sumir');
    fs.writeFileSync(path.join(EVID, 'session-expiry-login-after-401.png'),
      Buffer.from((await page.cdp.send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
  });

  await record('401 após login: novo login restaura a sessão', async () => {
    s.contactsStatus = null;
    await loginAs(page, PASSWORD_OK);
    await page.waitFor('!!document.querySelector(".shell")', { label: 'shell após novo login' });
    assert.equal(await page.text('.topbar .user'), ME.user.name);
  });

  assert.deepEqual(page.pageErrors, [], `erros de página: ${page.pageErrors.join(' | ')}`);
  await page.close();
});

test('login inválido mostra erro de credencial sem loop de logout ou recarga', async () => {
  const s = newState();
  const page = await openApp(s);
  await record('login inválido: erro visível', async () => {
    await loginAs(page, PASSWORD_BAD);
    await page.waitFor('!!document.querySelector(".login-wrap .error[role=alert]")', { label: 'erro de credencial' });
    assert.equal(await page.text('.login-wrap .error[role=alert]'), 'Credenciais inválidas');
  });
  await record('login inválido: sem nova tentativa automática', async () => {
    await sleep(600);
    assert.equal(await loginVisible(page), true, 'deveria continuar no login');
    assert.equal(s.log.logins, 1, 'exatamente uma tentativa de login');
    assert.equal(s.log.meCalls, 1, 'apenas a verificação inicial de /api/me');
  });
  assert.deepEqual(page.pageErrors, [], `erros de página: ${page.pageErrors.join(' | ')}`);
  await page.close();
});

for (const [label, scenario] of [
  ['403', { status: 403, code: 'forbidden', message: 'Sem permissão' }],
  ['409', { status: 409, code: 'conflict', message: 'Conflito simulado' }],
  ['404', { status: 404, code: 'not_found', message: 'Não encontrado' }],
]) {
  test(`${label} em chamada autenticada mantém a sessão`, async () => {
    const s = newState();
    const page = await openApp(s);
    await loginAs(page, PASSWORD_OK);
    await page.waitFor('!!document.querySelector(".shell")', { label: 'shell após login' });
    s.contactsStatus = scenario.status;
    s.contactsErrorMessage = scenario.message;
    await searchInContatos(page, s);
    await sleep(400);
    assert.equal(await loginVisible(page), false, `${label} não deveria encerrar a sessão`);
    assert.equal(await page.text('.topbar .user'), ME.user.name);
    assert.deepEqual(page.pageErrors, [], `erros de página: ${page.pageErrors.join(' | ')}`);
    await page.close();
  });
}

test('erro de rede em chamada autenticada mantém a sessão', async () => {
  const s = newState();
  const page = await openApp(s);
  await loginAs(page, PASSWORD_OK);
  await page.waitFor('!!document.querySelector(".shell")', { label: 'shell após login' });
  // Falha de rede: a requisição de contatos rejeita antes de chegar ao servidor simulado.
  await page.evaluate(`(() => {
    window.__origFetch = window.fetch;
    window.__searchAttempts = 0;
    window.fetch = (input, init) => {
      if (!String(input).includes('/api/contacts/search')) return window.__origFetch(input, init);
      window.__searchAttempts += 1;
      return Promise.reject(new TypeError('Failed to fetch'));
    };
  })()`);
  await page.click('.nav', 'Contatos & Empresas', { exact: false });
  await page.waitFor('!!document.querySelector(\'input[aria-label="Buscar contato"]\')', { label: 'campo de busca de contatos' });
  await page.setField('input[aria-label="Buscar contato"]', 'Sin');
  await page.waitFor('window.__searchAttempts >= 1', { label: 'busca com falha de rede' });
  await sleep(600);
  assert.equal(await loginVisible(page), false, 'erro de rede não deveria encerrar a sessão');
  assert.equal(await page.text('.topbar .user'), ME.user.name);
  assert.deepEqual(page.pageErrors, [], `erros de página: ${page.pageErrors.join(' | ')}`);
  await page.close();
});

after(() => {
  fs.writeFileSync(path.join(EVID, 'session-expiry-ui.results.json'), JSON.stringify({ suite: 'session-expiry-401', cases: results }, null, 2) + '\n');
});
