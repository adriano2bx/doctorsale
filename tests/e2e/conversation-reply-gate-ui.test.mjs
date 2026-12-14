// CONV-04 · interface cannot send a reply before accepting a queued conversation.
// Fully synthetic UI fixture: frontend/dist + Chrome, with all /api calls intercepted.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { assertDistBuilt, launchChrome, openPage, serveDist } from './ui-harness.mjs';

const ORG = { id: 'org-rg-1', name: 'Organização Sintética', slug: 'org-sintetica', orgType: 'negocios' };
const QUEUE = { id: 'queue-rg-1', name: 'Entrada' };
const CHANNEL = { id: 'channel-rg-1', name: 'Canal Sintético' };
const CONTACT = { id: 'contact-rg-1', name: 'Contato Sintético', phoneMasked: '*******42' };
const CONVERSATION_ID = 'b1b1b1b1-0000-4000-8000-000000000001';
const MESSAGE_ID = 'c2c2c2c2-0000-4000-8000-000000000001';
const PERMISSIONS = ['contact.read', 'conv.view', 'conv.accept', 'conv.message'];

function ok(json = {}) { return { status: 200, json }; }

function freshState() {
  return { accepted: false, acceptRequests: [], messageRequests: [] };
}

function mockFor(state) {
  const me = {
    user: { id: 'user-rg-1', name: 'Agente Sintético', profile: { id: 'profile-rg-1', name: 'Agente', isMaster: false } },
    org: ORG, permissions: PERMISSIONS, conversationView: 'scope',
    features: { simulatedChannel: false },
    scope: { channels: [CHANNEL], queues: [{ ...QUEUE, channelId: CHANNEL.id }] },
  };
  const item = () => ({
    id: CONVERSATION_ID, status: state.accepted ? 'em_atendimento' : 'fila', version: state.accepted ? 4 : 3,
    queue: QUEUE, channel: CHANNEL, contact: CONTACT,
    assignedTo: state.accepted ? me.user.name : null,
    updatedAt: '2026-12-13T12:00:00.000Z',
  });
  const detail = () => ({
    id: CONVERSATION_ID, status: state.accepted ? 'em_atendimento' : 'fila', version: state.accepted ? 4 : 3,
    openedAt: '2026-12-13T11:59:00.000Z', acceptedAt: state.accepted ? '2026-12-13T12:01:00.000Z' : null,
    closedAt: null, queue: QUEUE, channel: CHANNEL,
    contact: { id: CONTACT.id, name: CONTACT.name, phoneMasked: CONTACT.phoneMasked },
    assignedTo: state.accepted ? me.user.name : null, assignedToMe: state.accepted,
    closeReason: null, conversionTag: null, tags: [], queueCloseReason: null, messages: [
      { id: MESSAGE_ID, direction: 'entrada', body: 'Mensagem sintética', authorName: null, createdAt: '2026-12-13T12:00:00.000Z', replyTo: null },
    ],
  });

  return async ({ method, path, query, body }) => {
    if (method === 'GET' && path === '/api/me') return ok(me);
    if (method === 'GET' && path === '/api/me/presence') return ok({ availability: 'available', pauseReason: null, pauseStartedAt: null });
    if (method === 'GET' && path === '/api/conversation-tags') return ok({ items: [] });
    if (method === 'GET' && path === '/api/conversations') {
      const view = new URLSearchParams(query).get('view');
      return ok({ items: (view === 'entrada' && !state.accepted) || (view === 'minhas' && state.accepted) ? [item()] : [] });
    }
    if (method === 'GET' && path === `/api/conversations/${CONVERSATION_ID}`) return ok(detail());
    if (method === 'GET' && path === `/api/contacts/${CONTACT.id}`) return ok({ id: CONTACT.id, fullName: CONTACT.name, phone: '(00) 90000-0042', email: null, sensitiveHidden: true });
    if (method === 'POST' && path === `/api/conversations/${CONVERSATION_ID}/accept`) {
      state.acceptRequests.push({ method, path, body });
      state.accepted = true;
      return ok({ id: CONVERSATION_ID, status: 'em_atendimento', version: 4 });
    }
    if (method === 'POST' && path === `/api/conversations/${CONVERSATION_ID}/messages`) {
      state.messageRequests.push({ method, path, body });
      return ok({ id: MESSAGE_ID });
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

test('CONV-04 UI · conversa na fila não mostra resposta antes do aceite e libera depois do aceite', async () => {
  const state = freshState();
  const page = await openPage(chrome, mockFor(state));
  try {
    await page.goto(`${dist.url}/`);
    await page.waitFor('[...document.querySelectorAll(".nav")].some((button) => button.textContent.includes("Atendimento"))', { label: 'menu Atendimento' });
    await page.click('.nav', 'Atendimento', { exact: false });
    await page.waitFor('[...document.querySelectorAll(".q-item .nm")].some((node) => node.textContent === "Contato Sintético")', { label: 'conversa sintética na fila' });
    await page.click('.qc', 'Contato Sintético', { exact: false });
    await page.waitFor('document.querySelector(".cv-chat .cv-note")?.textContent.includes("Aceite a conversa para responder")', { label: 'aviso de aceite' });

    assert.equal(await page.evaluate('document.querySelectorAll(".composer input[aria-label=\\"Mensagem\\"]").length'), 0,
      'o campo de resposta não existe antes do aceite');
    assert.equal(await page.evaluate('[...document.querySelectorAll(".composer button")].some((button) => button.textContent.trim() === "Enviar")'), false,
      'o botão Enviar não existe antes do aceite');
    assert.deepEqual(state.acceptRequests, [], 'abrir a conversa não aceita automaticamente');
    assert.deepEqual(state.messageRequests, [], 'nenhuma resposta foi enviada antes do aceite');

    await page.click('.accept', '✓ Aceitar', { exact: false });
    try {
      await page.waitFor('document.querySelector(".composer input[aria-label=\\"Mensagem\\"]") !== null', { label: 'campo de resposta após aceitar' });
    } catch (error) {
      const stateView = await page.evaluate('({body:document.querySelector(".cv-chat")?.innerText, composer:document.querySelector(".composer")?.outerHTML, status:document.querySelector(".cv-chat .status")?.textContent})');
      assert.fail(`${error.message}; state=${JSON.stringify(stateView)}; accepted=${state.accepted}; accepts=${JSON.stringify(state.acceptRequests)}; messages=${JSON.stringify(state.messageRequests)}; requests=${JSON.stringify(page.requests.map(({method,path})=>`${method} ${path}`))}`);
    }
    assert.equal(state.accepted, true);
    assert.equal(state.acceptRequests.length, 1, 'um aceite explícito foi enviado');
    assert.deepEqual(state.messageRequests, [], 'aceitar não envia mensagem automaticamente');
    assert.deepEqual(page.pageErrors, [], 'sem exceções no navegador');
  } finally {
    await page.close();
  }
});
