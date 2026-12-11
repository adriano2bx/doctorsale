// CONV-37 (UI): busca por palavra na aba Histórico do contato, dentro do atendimento existente.
// Dados 100% sintéticos via fixtures do ui-harness (sem backend, banco ou rede). Não substitui o teste de API
// (conv37-history-search.test.mjs), que valida o contrato do endpoint.
// Cobre: placeholder do mockup, aviso de mínimo de 2 caracteres, debounce (uma requisição para a digitação
// rápida), loading, vazio, erro com "Tentar novamente", resultados com protocolo e trecho destacado, clique que
// abre outra conversa e rola/realça a mensagem, clique na mesma conversa, e ausência de overflow horizontal
// em 1440×900 e 390×844. CONV-37 G1: resultado fora das mensagens carregadas inicialmente (simulado com janela
// padrão de 20 mensagens) pede a janela ao redor do alvo (?aroundMessageId=) e realça a mensagem visível no DOM.
// Evidência: capturas em artifacts/qa/2026-12-08-conv37-history-window-run-8c06d8510992/ui/.
// Pré-requisitos: frontend/dist construído ("npm run build" em frontend/) e Chrome instalado (CHROME_BIN).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertDistBuilt, launchChrome, openPage, serveDist } from './ui-harness.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ok = (json) => ({ status: 200, json });
const fail = (status, message) => ({ status, json: { error: { code: 'fixture_error', message } } });
const SHOTS = fileURLToPath(new URL('../../artifacts/qa/2026-12-08-conv37-history-window-run-8c06d8510992/ui/', import.meta.url));
// Janela padrão simulada (a API entrega até 200; aqui 20) e limites da janela de busca (100 antes, 99 depois).
const DEFAULT_WINDOW = 20;
const WINDOW_BEFORE = 100;
const WINDOW_AFTER = 99;
const PLACEHOLDER = 'Buscar palavra no histórico do contato';

const ME = {
  user: { id: 'u-sint-1', name: 'Agente Sintético', profile: { id: 'p-sint-1', name: 'Agente', isMaster: false } },
  conversationView: 'scope',
  org: { id: 'org-sint-1', name: 'Organização Sintética', slug: 'organizacao-sintetica', orgType: 'saude' },
  permissions: ['contact.read', 'conv.view', 'conv.accept', 'conv.message'],
  features: { simulatedChannel: false },
  scope: { channels: [{ id: 'ch-1', name: 'Canal Sintético' }], queues: [{ id: 'q-1', name: 'Entrada' }] },
};

const CONV_X = '0c0c0c0c-0000-4000-8000-00000000000a';
const CONV_Y = '0c0c0c0c-0000-4000-8000-00000000000b';
const CONTACT = { id: 'ct-1', name: 'Ana Sintética', phoneMasked: '*******01' };
const QUEUE = { id: 'q-1', name: 'Entrada' };
const CHANNEL = { id: 'ch-1', name: 'Canal Sintético' };

// Conversa X: 30 mensagens; o termo aparece na 3ª (fora da área visível) e na 27ª (a mais recente).
const messagesX = Array.from({ length: 30 }, (_, i) => {
  const n = i + 1;
  let body = `Mensagem sintética ${n} da conversa de teste.`;
  if (n === 3) body = 'Enviei o Orçamento sintético revisado para análise.';
  if (n === 27) body = 'Segue orçamento atualizado, conforme combinado.';
  return { id: `msg-x-${n}`, direction: n % 2 ? 'entrada' : 'saida', body, authorName: n % 2 ? null : 'Agente Sintético',
    createdAt: new Date(Date.UTC(2026, 11, 7, 12, n)).toISOString(), replyTo: null };
});
// Conversa Y: 3 mensagens; o termo aparece na 2ª.
const messagesY = [
  { id: 'msg-y-1', direction: 'entrada', body: 'Bom dia, sou um contato sintético de teste.', authorName: null, createdAt: '2026-12-07T13:00:00.000Z', replyTo: null },
  { id: 'msg-y-2', direction: 'entrada', body: 'Recebi o orçamento por e-mail, obrigado.', authorName: null, createdAt: '2026-12-07T13:01:00.000Z', replyTo: null },
  { id: 'msg-y-3', direction: 'saida', body: 'Certo, seguimos com o atendimento.', authorName: 'Agente Sintético', createdAt: '2026-12-07T13:02:00.000Z', replyTo: null },
];
const CONVS = {
  [CONV_X]: { id: CONV_X, status: 'em_atendimento', openedAt: '2026-12-07T12:00:00.000Z', messages: messagesX },
  [CONV_Y]: { id: CONV_Y, status: 'fila', openedAt: '2026-12-07T13:00:00.000Z', messages: messagesY },
};

function detailOf(conv, messages) {
  return {
    id: conv.id, status: conv.status, version: 1,
    queue: QUEUE, channel: CHANNEL, contact: CONTACT,
    assignedTo: conv.status === 'em_atendimento' ? 'Agente Sintético' : null,
    assignedToMe: conv.status === 'em_atendimento', closeReason: null,
    openedAt: conv.openedAt, acceptedAt: null, closedAt: null,
    messages,
  };
}

// Mesma regra do contrato para ?aroundMessageId=: até 100 anteriores, o alvo e até 99 posteriores, em ordem.
function windowAround(conv, targetId) {
  const idx = conv.messages.findIndex((m) => m.id === targetId);
  return conv.messages.slice(Math.max(0, idx - WINDOW_BEFORE), idx + WINDOW_AFTER + 1);
}

// Busca de fixture: mesma regra do contrato (substring sem caixa; mensagem mais recente por protocolo).
function historySearch(term) {
  // Fixture da regra MK-25 (uHist): todos os hits, protocolos do mais recente ao mais antigo, mensagens em ordem.
  const t = term.trim().toLowerCase();
  const items = [];
  const ordered = Object.values(CONVS).sort((a, b) => (a.openedAt < b.openedAt ? 1 : -1));
  for (const conv of ordered) {
    for (const m of conv.messages) {
      if (!m.body.toLowerCase().includes(t)) continue;
      const pos = m.body.toLowerCase().indexOf(t);
      const start = Math.max(0, pos - 40);
      items.push({
        id: conv.id, status: conv.status, openedAt: conv.openedAt, closedAt: null, queueName: QUEUE.name,
        channelName: CHANNEL.name, assignedName: conv.status === 'em_atendimento' ? 'Agente Sintético' : null, transferred: false,
        matchedMessage: { id: m.id, direction: m.direction, createdAt: m.createdAt, excerpt: m.body.slice(start, start + 160) },
      });
    }
  }
  return items;
}

function makeMock(s) {
  return async ({ method, path: p, query, body, requests }) => {
    if (method === 'GET' && p === '/api/me') return ok(ME);
    if (method === 'GET' && p === '/api/me/presence') return ok({ availability: 'available', pauseReason: null, pauseStartedAt: null });
    if (method === 'GET' && p === '/api/conversations') {
      return ok({ items: Object.values(CONVS).map((c) => ({ id: c.id, status: c.status, version: 1, queue: QUEUE, contact: CONTACT,
        assignedTo: c.status === 'em_atendimento' ? 'Agente Sintético' : null, updatedAt: c.openedAt })) });
    }
    const conv = /^\/api\/conversations\/([^/]+)$/.exec(p);
    if (method === 'GET' && conv && CONVS[conv[1]]) {
      const c = CONVS[conv[1]];
      const around = new URLSearchParams(query).get('aroundMessageId');
      if (around === null) return ok(detailOf(c, c.messages.slice(0, DEFAULT_WINDOW)));
      // Janela pedida pelo resultado da busca (CONV-37 G1): registra o alvo e devolve a janela ao redor dele.
      s.windowRequests.push(around);
      if (!c.messages.some((m) => m.id === around)) return fail(404, 'Recurso não encontrado');
      return ok(detailOf(c, windowAround(c, around)));
    }
    const tl = /^\/api\/conversations\/([^/]+)\/timeline$/.exec(p);
    if (method === 'GET' && tl) {
      // Timeline sintética por protocolo: rótulo distinto para cada conversa (prova de que é a do protocolo alvo).
      const label = tl[1] === CONV_X ? 'Linha sintética do protocolo A' : tl[1] === CONV_Y ? 'Linha sintética do protocolo B' : 'Sem linha';
      return ok({ items: [{ kind: 'aberta', label, actorName: null, createdAt: '2026-12-07T12:00:00.000Z' }] });
    }
    if (method === 'GET' && p === `/api/contacts/${CONTACT.id}`) return ok({ id: CONTACT.id, fullName: CONTACT.name, phone: '(00) 90000-0001', email: null, sensitiveHidden: true });
    if (method === 'GET' && p === `/api/contacts/${CONTACT.id}/history`) {
      if (query.includes('q=')) {
        const term = decodeURIComponent(new URL(`http://x${query}`).searchParams.get('q') ?? '');
        s.searchTerms.push(term);
        await sleep(350); // latência simulada: permite observar o estado de carregamento
        if (s.failNext === term) { s.failNext = null; return fail(500, 'Falha sintética'); }
        return ok({ items: historySearch(term) });
      }
      // Índice sem busca: todos os protocolos visíveis do contato, do mais recente ao mais antigo.
      const idx = Object.values(CONVS).sort((a, b) => (a.openedAt < b.openedAt ? 1 : -1)).map((c) => ({
        id: c.id, status: c.status, openedAt: c.openedAt, closedAt: null, queueName: QUEUE.name, channelName: CHANNEL.name,
        assignedName: c.status === 'em_atendimento' ? 'Agente Sintético' : null, transferred: false,
      }));
      // Registro de transferência do próprio remetente: sem id, status, fila nem botão.
      idx.push({ id: null, status: null, openedAt: '2026-12-07T11:00:00.000Z', closedAt: null, queueName: null, transferred: true, label: 'Transferida por você' });
      return ok({ items: idx });
    }
    if (method === 'GET' && p.startsWith('/api/conversations/') && p.endsWith('/transfer-targets')) return ok({ users: [], queues: [] });
    return undefined;
  };
}

let chrome;
let dist;
before(async () => {
  assertDistBuilt();
  dist = await serveDist();
  chrome = await launchChrome();
  await mkdir(SHOTS, { recursive: true });
});
after(async () => {
  await chrome?.close();
  await dist?.close();
});

async function setViewport(page, width, height) {
  await page.cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 600 });
}
async function shot(page, name) {
  const { data } = await page.cdp.send('Page.captureScreenshot', { format: 'png' });
  await writeFile(path.join(SHOTS, name), Buffer.from(data, 'base64'));
}
// Digitação rápida: vários eventos de input síncronos, como um usuário digitando sem pausa.
async function typeFast(page, values) {
  await page.evaluate(`(() => {
    const el = document.querySelector('input[aria-label="${PLACEHOLDER}"]');
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    for (const v of ${JSON.stringify(values)}) {
      setter.call(el, v);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }
    return true;
  })()`);
}
// Confere se o elemento realçado está dentro da área visível das mensagens (rolou até ele).
const visibleInChat = `(() => {
  const msgs = document.querySelector('.msgs');
  const el = document.querySelector('.m.hl');
  if (!msgs || !el) return false;
  const a = msgs.getBoundingClientRect();
  const b = el.getBoundingClientRect();
  return b.bottom > a.top && b.top < a.bottom;
})()`;

test('CONV-37 UI: busca no histórico do contato, resultados e navegação para a mensagem', async () => {
  const s = { searchTerms: [], failNext: null, windowRequests: [] };
  const page = await openPage(chrome, makeMock(s));
  await setViewport(page, 1440, 900);
  await page.goto(`${dist.url}/`);
  await page.waitFor('[...document.querySelectorAll(".nav")].some((b) => b.textContent.includes("Atendimento"))', { label: 'menu Atendimento' });
  await page.click('.nav', 'Atendimento', { exact: false });
  await page.waitFor('[...document.querySelectorAll(".qc")].some((b) => b.textContent.includes("Ana Sintética"))', { label: 'lista de conversas' });
  await page.click('.qc', 'Ana Sintética', { exact: false });
  await page.waitFor('document.querySelector(".m.in") !== null', { label: 'mensagens da conversa X' });
  await page.click('.dtab', 'Histórico');
  await page.waitFor(`!!document.querySelector('input[aria-label="${PLACEHOLDER}"]')`, { label: 'campo de busca' });

  // Índice de protocolos (sem busca): canal, data, fila, agente e status vêm de dados reais do schema.
  await page.waitFor('document.body.textContent.includes("Canal Sintético · Entrada · Agente Sintético · Em atendimento")', { label: 'índice com canal, fila, agente e status' });

  // Placeholder do mockup, rótulo acessível e dica associada.
  const field = await page.evaluate(`(() => {
    const el = document.querySelector('input[aria-label="${PLACEHOLDER}"]');
    return { placeholder: el.placeholder, type: el.type, describedBy: el.getAttribute('aria-describedby'),
      hint: document.getElementById(el.getAttribute('aria-describedby'))?.textContent ?? null, maxLength: el.maxLength };
  })()`);
  assert.equal(field.placeholder, PLACEHOLDER, 'placeholder igual ao mockup');
  assert.equal(field.describedBy, 'hist-search-hint');
  assert.equal(field.hint, 'Clique em um protocolo para ir direto à mensagem na conversa. O identificador exibido é o da conversa: o modelo ainda não tem número curto de protocolo.');
  assert.equal(field.maxLength, 100, 'limite de 100 caracteres no campo');
  assert.equal(s.searchTerms.length, 0, 'sem requisição antes de digitar');

  // Mínimo de 2 caracteres: aviso local, sem requisição.
  await page.setField(`input[aria-label="${PLACEHOLDER}"]`, 'o');
  await page.waitFor('document.body.textContent.includes("Digite pelo menos 2 caracteres.")', { label: 'aviso de mínimo' });
  await sleep(500);
  assert.equal(s.searchTerms.length, 0, 'um caractere não dispara busca');

  // Debounce: digitação rápida gera uma única requisição, com o valor final.
  await typeFast(page, ['or', 'orç', 'orçam', 'orçamen', 'orçamento']);
  await page.waitFor('document.body.textContent.includes("Buscando…")', { label: 'estado de carregamento' });
  await page.waitFor('document.querySelectorAll(".hist-hit").length === 3', { label: 'dois resultados' });
  await sleep(200);
  assert.deepEqual(s.searchTerms, ['orçamento'], 'uma única requisição para a digitação rápida');

  // Resultados: protocolo, data/direção/fila, trecho com o termo destacado.
  const results = await page.evaluate(`[...document.querySelectorAll(".hist-hit")].map((b) => ({
    text: b.textContent, marks: [...b.querySelectorAll("mark")].map((m) => m.textContent) }))`);
  assert.equal(results.length, 3, 'x-3, x-27 e y-2');
  for (const r of results) {
    assert.ok(r.text.includes('Protocolo'), 'resultado exibe protocolo');
    assert.deepEqual(r.marks.map((m) => m.toLowerCase()), ['orçamento'], 'trecho destacado');
  }
  await shot(page, '01-desktop-resultados.png');

  // Clique em resultado de OUTRA conversa: abre o protocolo e realça/rola até a mensagem.
  await page.click('.hist-hit', CONV_Y, { exact: false });
  await page.waitFor('document.querySelector(\'.m.hl[data-message-id="msg-y-2"]\') !== null', { label: 'mensagem realçada na conversa Y' });
  // A conversa exibida é a Y: mensagens exclusivas da X não estão mais no DOM do atendimento.
  assert.equal(await page.evaluate('document.querySelector(\'[data-message-id="msg-x-1"]\') === null'), true, 'troca para a conversa Y');
  await sleep(600);
  assert.equal(await page.evaluate(visibleInChat), true, 'mensagem realçada visível na área de mensagens');
  await shot(page, '02-desktop-mensagem-realcada.png');
  await sleep(2600);
  assert.equal(await page.evaluate('document.querySelectorAll(".m.hl").length'), 0, 'realce expira');

  // Mesma conversa: busca e clique no protocolo atual também rola e realça (sem trocar a conversa).
  await page.click('.dtab', 'Histórico');
  await page.waitFor(`!!document.querySelector('input[aria-label="${PLACEHOLDER}"]')`, { label: 'campo de busca (conversa Y)' });
  await page.setField(`input[aria-label="${PLACEHOLDER}"]`, 'orçamento');
  await page.waitFor('document.querySelectorAll(".hist-hit").length === 3', { label: 'resultados (conversa Y)' });
  await page.click('.hist-hit', CONV_Y, { exact: false });
  await page.waitFor('document.querySelector(\'.m.hl[data-message-id="msg-y-2"]\') !== null', { label: 'realce na mesma conversa' });

  // Conversa X: resultado com mensagem fora da área visível é rolado para dentro da área.
  // Duas mensagens antigas e recentes do mesmo protocolo: cada uma abre a mensagem exata.
  await page.click('.hist-hit', 'Enviei o Orçamento', { exact: false });
  await page.waitFor('document.querySelector(\'.m.hl[data-message-id="msg-x-3"]\') !== null', { label: 'mensagem antiga realçada na conversa X' });
  await sleep(600);
  assert.equal(await page.evaluate(visibleInChat), true, 'mensagem antiga visível após o clique');
  await page.click('.dtab', 'Histórico');
  await page.waitFor(`!!document.querySelector('input[aria-label="${PLACEHOLDER}"]')`, { label: 'campo de busca (conversa X)' });
  await page.setField(`input[aria-label="${PLACEHOLDER}"]`, 'orçamento');
  await page.waitFor('document.querySelectorAll(".hist-hit").length === 3', { label: 'resultados (conversa X)' });
  // CONV-37 G1: a mensagem 27 está fora da janela padrão (20 simuladas). Antes do clique não está no DOM.
  assert.equal(await page.evaluate('document.querySelector(\'[data-message-id="msg-x-27"]\') === null'), true, 'alvo fora da janela padrão');
  assert.deepEqual(s.windowRequests, [], 'nenhuma janela antes do clique');
  await page.click('.hist-hit', 'Segue orçamento', { exact: false });
  await page.waitFor('document.querySelector(\'.m.hl[data-message-id="msg-x-27"]\') !== null', { label: 'mensagem recente realçada na conversa X' });
  assert.deepEqual(s.windowRequests, ['msg-x-27'], 'clique fora da janela pede uma janela ao redor do alvo, uma vez');
  const order = await page.evaluate('[...document.querySelectorAll("[data-message-id]")].map((e) => e.dataset.messageId)');
  assert.deepEqual(order, messagesX.map((m) => m.id), 'janela carregada em ordem cronológica, com o alvo no DOM');
  await sleep(600);
  assert.equal(await page.evaluate(visibleInChat), true, 'mensagem recente visível após o clique');
  assert.equal(await page.evaluate('document.querySelectorAll(".m.hl").length'), 1, 'um único realce ativo');

  // Índice de protocolos: linha de outra conversa é botão acessível por teclado e abre o atendimento correspondente.
  await page.waitFor('[...document.querySelectorAll(".hist-index-item")].some((b) => b.textContent.includes("' + CONV_Y + '"))', { label: 'linha do índice da conversa Y' });
  const kind = await page.evaluate(`(() => {
    const b = [...document.querySelectorAll('.hist-index-item')].find((x) => x.textContent.includes('${CONV_Y}'));
    if (!b) return null;
    b.focus();
    return b.tagName + ':' + b.getAttribute('type') + ':' + (document.activeElement === b);
  })()`);
  assert.equal(kind, 'BUTTON:button:true', 'linha do índice é botão focável por teclado');
  await page.cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' });
  await page.cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
  await page.waitFor('document.querySelector(\'[data-message-id="msg-y-1"]\') !== null', { label: 'atendimento Y carregado pelo índice (teclado)' });
  // Aba Histórico selecionada e timeline do protocolo Y (não a aba Informações).
  await page.waitFor('[...document.querySelectorAll(".dtab")].some((b) => b.getAttribute("aria-selected") === "true" && b.textContent === "Histórico")', { label: 'aba Histórico selecionada após índice' });
  await page.waitFor('document.body.textContent.includes("Linha sintética do protocolo B")', { label: 'timeline do protocolo Y' });
  assert.equal(await page.evaluate('document.body.textContent.includes("Linha sintética do protocolo A")'), false, 'timeline de X não aparece');
  assert.equal(await page.evaluate('[...document.querySelectorAll(".dtab")].find((b) => b.textContent === "Informações").getAttribute("aria-selected")'), 'false');
  await sleep(300);
  await shot(page, '05-desktop-indice-enter-timeline-Y.png');
  // Registro transferido sem id: sem botão no índice.
  const transferredNoButton = await page.evaluate(`(() => {
    const li = [...document.querySelectorAll('.hist li')].find((x) => x.textContent.includes('Transferida por você'));
    return !!li && li.querySelector('button') === null;
  })()`);
  assert.equal(transferredNoButton, true, 'registro transferido sem id não tem botão');
  // Clique do mouse em outra linha do índice (protocolo X): timeline de X, aba Histórico mantida.
  await page.click('.hist-index-item', CONV_X, { exact: false });
  await page.waitFor('document.body.textContent.includes("Linha sintética do protocolo A")', { label: 'timeline do protocolo X após clique' });
  await page.waitFor('[...document.querySelectorAll(".dtab")].some((b) => b.getAttribute("aria-selected") === "true" && b.textContent === "Histórico")', { label: 'aba Histórico mantida após clique' });
  await sleep(300);
  await shot(page, '06-desktop-indice-clique-timeline-X.png');
  assert.equal(await page.evaluate('document.querySelector(\'[data-message-id="msg-x-1"]\') !== null && document.querySelector(\'[data-message-id="msg-y-1"]\') === null'), true, 'atendimento X carregado e Y substituído');

  // Vazio: termo válido sem resultado.
  await page.click('.dtab', 'Histórico');
  await page.waitFor(`!!document.querySelector('input[aria-label="${PLACEHOLDER}"]')`, { label: 'campo de busca (vazio)' });
  await page.setField(`input[aria-label="${PLACEHOLDER}"]`, 'zzsemresultado');
  await page.waitFor('document.body.textContent.includes("Nenhum resultado para “zzsemresultado”.")', { label: 'estado vazio' });

  // Erro com "Tentar novamente": falha sintética uma vez e depois sucesso.
  s.failNext = 'falhateste';
  await page.setField(`input[aria-label="${PLACEHOLDER}"]`, 'falhateste');
  await page.waitFor('document.body.textContent.includes("Não foi possível buscar no histórico agora.")', { label: 'estado de erro' });
  await shot(page, '03-desktop-erro.png');
  await page.click('button', 'Tentar novamente', { exact: true });
  await page.waitFor('document.body.textContent.includes("Nenhum resultado para “falhateste”.")', { label: 'retry bem-sucedido' });

  // Viewport móvel: sem overflow horizontal e com resultados legíveis.
  await setViewport(page, 390, 844);
  await page.setField(`input[aria-label="${PLACEHOLDER}"]`, 'orçamento');
  await page.waitFor('document.querySelectorAll(".hist-hit").length === 3', { label: 'resultados em 390px' });
  const overflow = await page.evaluate('document.documentElement.scrollWidth - document.documentElement.clientWidth');
  assert.ok(overflow <= 0, `sem overflow horizontal em 390px (excesso: ${overflow}px)`);
  await shot(page, '04-mobile-resultados.png');

  assert.deepEqual(page.pageErrors, [], 'nenhum erro não tratado na página');
});
