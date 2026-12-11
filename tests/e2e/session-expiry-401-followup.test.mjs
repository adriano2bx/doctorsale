// Sessão expirada no navegador · follow-up (InternalChat + todas as linhas do QA) · fixtures sintéticos, sem backend, banco ou dados reais.
// Não altera o teste original (session-expiry-401.test.mjs) nem sua evidência. Saída: artifacts/qa/session-expiry-20261211/followup/
// (ou o diretório dado em SESSION_FOLLOWUP_OUT, usado no controle negativo).
// Cenários:
//  - 6 casos do QA original (401 após login, login inválido, 403, 409, 404, erro de rede), agora todos no JSON.
//  - InternalChat: 401 ao carregar participantes e 401 ao abrir a conversa descartam o chat e o shell e voltam ao login.
// Pré-requisitos: frontend/dist construído ("npm run build" em frontend/) e Chrome instalado (CHROME_BIN ou /usr/bin/google-chrome).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertDistBuilt, launchChrome, openPage, serveDist } from './ui-harness.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT = process.env.SESSION_FOLLOWUP_OUT
  ? path.resolve(process.env.SESSION_FOLLOWUP_OUT)
  : path.join(ROOT, 'artifacts', 'qa', 'session-expiry-20261211', 'followup');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Senhas e identificadores sintéticos (não são credenciais de seed nem dados reais).
const PASSWORD_OK = 'senha-sintetica-ok';
const PASSWORD_BAD = 'senha-sintetica-invalida';
const EMAIL = 'agente.sintetico@example.invalid';
const ORG = 'clinica-sintetica';
const PEER = { id: 'peer-sint-1', name: 'Par Sintético' };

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
  permissions: ['contact.read', 'contact.write', 'conv.chat'],
  features: { simulatedChannel: false },
  scope: { channels: [], queues: [] },
};

function newState() {
  return {
    sessionValid: false,
    contactsStatus: null,
    contactsErrorMessage: '',
    chatParticipantsStatus: null,
    chatThreadStatus: null,
    log: { logins: 0, meCalls: 0, contactsCalls: 0, chatParticipantsCalls: 0, chatThreadCalls: 0 },
  };
}

/** Expira a sessão no servidor simulado: as próximas chamadas autenticadas respondem 401. */
function expire(s) {
  s.sessionValid = false;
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
    if (method === 'GET' && p === '/api/chat/participants') {
      s.log.chatParticipantsCalls += 1;
      if (s.chatParticipantsStatus) return fail(s.chatParticipantsStatus, 'unauthenticated', 'Sessão expirada');
      return ok({ items: [PEER] });
    }
    if (method === 'GET' && p === `/api/chat/threads/${PEER.id}/messages`) {
      s.log.chatThreadCalls += 1;
      if (s.chatThreadStatus) return fail(s.chatThreadStatus, 'unauthenticated', 'Sessão expirada');
      return ok({ items: [], nextCursor: null });
    }
    if (method === 'GET' && p === '/api/contact-qualification-options') return ok(QUALIFICATION_OPTIONS);
    if (method === 'GET' && p === '/api/contact-assignment-options') return ok({ items: [] });
    if (method === 'GET' && p === '/api/contact-tags') return ok({ items: [] });
    if (method === 'GET' && p === '/api/companies') return ok({ items: [], count: 0 });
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
  fs.mkdirSync(OUT, { recursive: true });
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
const chatVisible = (page) => page.evaluate('!!document.querySelector(".chat-host")');

async function searchInContatos(page, s) {
  await page.click('.nav', 'Contatos & Empresas', { exact: false });
  await page.waitFor('!!document.querySelector(\'input[aria-label="Buscar contato"]\')', { label: 'campo de busca de contatos' });
  const before = s.log.contactsCalls;
  await page.setField('input[aria-label="Buscar contato"]', 'Sin');
  const end = Date.now() + 8000;
  while (s.log.contactsCalls === before && Date.now() < end) await sleep(50);
  assert.ok(s.log.contactsCalls > before, 'a busca de contatos deveria ter chegado ao servidor simulado');
}

async function openChat(page) {
  await page.click('.nav', 'Chat interno', { exact: false });
}

// Linhas do relatório: uma entrada por caso, PASS ou FAIL, gravadas em JSON ao final.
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

// ---------- Casos do QA original, todos registrados ----------

test('401 após login: volta ao login, descarta o shell e novo login restaura a sessão', async () => {
  const s = newState();
  const page = await openApp(s);
  await record('401 após login: entrada', async () => {
    await loginAs(page, PASSWORD_OK);
    await page.waitFor('!!document.querySelector(".shell")', { label: 'shell após login' });
    assert.equal(await page.text('.topbar .user'), ME.user.name);
  });
  await record('401 após login: retorno ao login', async () => {
    s.sessionValid = false;
    s.contactsStatus = 401;
    await searchInContatos(page, s);
    await page.waitFor('!!document.querySelector(".login-wrap")', { label: 'retorno ao login após 401' });
    assert.equal(await shellVisible(page), false, 'shell não deveria permanecer na tela');
    const body = await page.bodyText();
    assert.doesNotMatch(body, new RegExp(ME.user.name));
    assert.doesNotMatch(body, new RegExp(ME.org.name));
    assert.equal(await page.evaluate('!!document.querySelector(".topbar")'), false, 'topbar autenticada deveria sumir');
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

test('login inválido mostra erro de credencial sem loop', async () => {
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

for (const [label, status, code, message] of [
  ['403', 403, 'forbidden', 'Sem permissão'],
  ['409', 409, 'conflict', 'Conflito simulado'],
  ['404', 404, 'not_found', 'Não encontrado'],
]) {
  test(`${label} em chamada autenticada mantém a sessão`, async () => {
    const s = newState();
    const page = await openApp(s);
    await record(`${label} em chamada autenticada: entrada`, async () => {
      await loginAs(page, PASSWORD_OK);
      await page.waitFor('!!document.querySelector(".shell")', { label: 'shell após login' });
    });
    await record(`${label} em chamada autenticada: sessão mantida`, async () => {
      s.contactsStatus = status;
      s.contactsErrorMessage = message;
      await searchInContatos(page, s);
      await sleep(400);
      assert.equal(await loginVisible(page), false, `${label} não deveria encerrar a sessão`);
      assert.equal(await page.text('.topbar .user'), ME.user.name);
    });
    assert.deepEqual(page.pageErrors, [], `erros de página: ${page.pageErrors.join(' | ')}`);
    await page.close();
  });
}

test('erro de rede em chamada autenticada mantém a sessão', async () => {
  const s = newState();
  const page = await openApp(s);
  await record('erro de rede em chamada autenticada: entrada', async () => {
    await loginAs(page, PASSWORD_OK);
    await page.waitFor('!!document.querySelector(".shell")', { label: 'shell após login' });
  });
  await record('erro de rede em chamada autenticada: sessão mantida', async () => {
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
  });
  assert.deepEqual(page.pageErrors, [], `erros de página: ${page.pageErrors.join(' | ')}`);
  await page.close();
});

// ---------- InternalChat (caminho próprio com onSessionExpired) ----------

test('InternalChat: 401 ao carregar participantes descarta o chat e o shell e volta ao login', async () => {
  const s = newState();
  const page = await openApp(s);
  await record('InternalChat 401 na lista: entrada', async () => {
    await loginAs(page, PASSWORD_OK);
    await page.waitFor('!!document.querySelector(".shell")', { label: 'shell após login' });
  });
  await record('InternalChat 401 na lista: retorno ao login', async () => {
    s.chatParticipantsStatus = 401;
    expire(s);
    await openChat(page);
    await page.waitFor('!!document.querySelector(".login-wrap")', { label: 'retorno ao login após 401 na lista do chat' });
    assert.equal(await shellVisible(page), false, 'shell não deveria permanecer na tela');
    assert.equal(await chatVisible(page), false, 'chat não deveria permanecer na tela');
    assert.ok(s.log.chatParticipantsCalls >= 1, 'a lista do chat deveria ter chegado ao servidor simulado');
    const body = await page.bodyText();
    assert.doesNotMatch(body, new RegExp(ME.user.name));
    assert.doesNotMatch(body, new RegExp(ME.org.name));
  });
  await record('InternalChat 401 na lista: sem loop de logout', async () => {
    const meAfter401 = s.log.meCalls;
    await sleep(600);
    assert.equal(await loginVisible(page), true, 'deveria continuar no login');
    assert.equal(s.log.meCalls, meAfter401, 'nenhuma nova chamada de /api/me após o 401');
  });
  assert.deepEqual(page.pageErrors, [], `erros de página: ${page.pageErrors.join(' | ')}`);
  await page.close();
});

test('InternalChat: 401 ao abrir a conversa descarta chat e shell, e novo login não reabre o chat', async () => {
  const s = newState();
  const page = await openApp(s);
  await record('InternalChat 401 na conversa: entrada e chat aberto', async () => {
    await loginAs(page, PASSWORD_OK);
    await page.waitFor('!!document.querySelector(".shell")', { label: 'shell após login' });
    await openChat(page);
    await page.waitFor('!!document.querySelector(".ic-person")', { label: 'participante do chat' });
    assert.equal(await chatVisible(page), true, 'chat deveria estar aberto antes do 401');
  });
  await record('InternalChat 401 na conversa: retorno ao login', async () => {
    s.chatThreadStatus = 401;
    expire(s);
    await page.click('.ic-person', PEER.name);
    await page.waitFor('!!document.querySelector(".login-wrap")', { label: 'retorno ao login após 401 na conversa' });
    assert.ok(s.log.chatThreadCalls >= 1, 'a conversa deveria ter chegado ao servidor simulado');
    assert.equal(await shellVisible(page), false, 'shell não deveria permanecer na tela');
    assert.equal(await chatVisible(page), false, 'chat não deveria permanecer na tela');
    const body = await page.bodyText();
    assert.doesNotMatch(body, new RegExp(PEER.name));
    assert.doesNotMatch(body, new RegExp(ME.user.name));
  });
  await record('InternalChat 401 na conversa: novo login não reabre o chat', async () => {
    s.chatThreadStatus = null;
    await loginAs(page, PASSWORD_OK);
    await page.waitFor('!!document.querySelector(".shell")', { label: 'shell após novo login' });
    await sleep(300);
    assert.equal(await chatVisible(page), false, 'chat não deveria reabrir sozinho após novo login');
    assert.equal(await page.text('.topbar .user'), ME.user.name);
  });
  assert.deepEqual(page.pageErrors, [], `erros de página: ${page.pageErrors.join(' | ')}`);
  await page.close();
});

after(() => {
  fs.writeFileSync(path.join(OUT, 'session-expiry-ui.followup.results.json'), JSON.stringify({ suite: 'session-expiry-401-followup', cases: results }, null, 2) + '\n');
});
