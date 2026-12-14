// CONV-39 (UI): encerrar conversa na Entrada sem aceitar (botão "Encerrar" na fila e modal com motivo obrigatório).
// Dados 100% sintéticos via fixtures do ui-harness (sem backend, banco, rede ou canal real). A regra de servidor
// (permissão, escopo, versão, estado, motivo, auditoria e ausência de efeitos externos) é coberta por
// backend/test/conversation-close-in-queue.test.ts, contra PostgreSQL descartável.
// Cobre: botão só com conv.close_in_queue; motivo obrigatório sem requisição; Escape cancela sem requisição;
// foco preso no modal com Tab; sucesso com {queueReason, expectedVersion} e confirmação sem falso sucesso;
// conflito 409 e falha 500 sem mensagem de sucesso; nenhuma chamada a mensagem, aceite, Flow ou /api/close-reasons;
// sem overflow horizontal em 1440×900 e 390×844.
// Contrato (MVP-LOCAL-HTTP.md, CONV-39): queueReason aceita somente os códigos da Entrada spam, contato_engano,
// mensagem_duplicada e resolvido_outro_canal. O endpoint não consulta /api/close-reasons (motivos CONV-38).
// Evidência: defina CONV39_EVIDENCE_DIR ou use o diretório único gerado por execução.
// Com BASE_URL, navega no web do stack QA e intercepta todas as chamadas /api; sem BASE_URL, serve frontend/dist local.
// Chrome instalado é requerido (CHROME_BIN).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertDistBuilt, launchChrome, openPage, serveDist } from './ui-harness.mjs';

const ok = (json) => ({ status: 200, json });
const err = (status, code, message) => ({ status, json: { error: { code, message } } });
const QA_BASE_URL = process.env.BASE_URL;
const DEFAULT_SHOTS = `conversation-close-in-queue-${new Date().toISOString().replace(/[^0-9TZ]/g, '')}-${process.pid}`;
const SHOTS = process.env.CONV39_EVIDENCE_DIR
  ? path.resolve(process.env.CONV39_EVIDENCE_DIR)
  : fileURLToPath(new URL(`../../artifacts/qa/${DEFAULT_SHOTS}/`, import.meta.url));

// Códigos e rótulos da Entrada (frontend/src/Atendimento.tsx QUEUE_CLOSE_REASONS; backend app.ts QUEUE_CLOSE_REASON_BY_CODE).
const QUEUE_REASONS = [
  { code: 'spam', label: 'Spam' },
  { code: 'contato_engano', label: 'Contato por engano' },
  { code: 'mensagem_duplicada', label: 'Mensagem duplicada' },
  { code: 'resolvido_outro_canal', label: 'Resolvido em outro canal' },
];
const QUEUE = { id: 'q-ent-1', name: 'Entrada' };
const CHANNEL = { id: 'ch-1', name: 'Canal Sintético' };
const CONTACT = { id: 'ct-cq-1', name: 'Contato Sintético Entrada', phoneMasked: '*******42' };
const CONV_ID = '0c0c0c0c-0000-4000-8000-0000000000c1';
const CONV_SECOND = '0c0c0c0c-0000-4000-8000-0000000000c2';
const CONTACT_SECOND = { id: 'ct-cq-2', name: 'Segundo Contato Sintético', phoneMasked: '*******77' };
const ALL_PERMS = ['contact.read', 'conv.view', 'conv.accept', 'conv.close_in_queue'];

function meWith(permissions) {
  return {
    user: { id: 'u-cq-1', name: 'Agente Sintético', profile: { id: 'p-cq-1', name: 'Agente', isMaster: false } },
    conversationView: 'scope',
    org: { id: 'org-cq-1', name: 'Organização Sintética', slug: 'organizacao-sintetica', orgType: 'negocios' },
    permissions,
    features: { simulatedChannel: false },
    scope: { channels: [CHANNEL], queues: [{ ...QUEUE, channelId: CHANNEL.id }] },
  };
}

function freshState(permissions = ALL_PERMS) {
  return {
    permissions,
    queueItems: [
      { id: CONV_ID, status: 'fila', version: 3, queue: QUEUE, contact: CONTACT, assignedTo: null, updatedAt: '2026-12-09T12:00:00.000Z' },
      { id: CONV_SECOND, status: 'fila', version: 1, queue: QUEUE, contact: CONTACT_SECOND, assignedTo: null, updatedAt: '2026-12-09T11:00:00.000Z' },
    ],
    closeNext: 'ok', // 'ok' | 'conflict' | 'server'
    closeRequests: [],
    listCalls: 0,
  };
}

function makeMock(s) {
  return async ({ method, path: p, query, body }) => {
    if (method === 'GET' && p === '/api/me') return ok(meWith(s.permissions));
    if (method === 'GET' && p === '/api/me/presence') return ok({ availability: 'available', pauseReason: null, pauseStartedAt: null });
    if (method === 'GET' && p === '/api/conversations') {
      if (new URLSearchParams(query).get('view') === 'entrada') s.listCalls += 1;
      const items = new URLSearchParams(query).get('view') === 'entrada' ? s.queueItems : [];
      return ok({ items });
    }
    if (method === 'GET' && p === '/api/contacts/' + CONTACT.id) return ok({ id: CONTACT.id, fullName: CONTACT.name, phone: '(00) 90000-0042', email: null, sensitiveHidden: true });
    if (method === 'GET' && p === `/api/contacts/${CONTACT.id}/history`) return ok({ items: [] });
    const m = /^\/api\/conversations\/([^/]+)\/close-in-queue$/.exec(p);
    if (method === 'POST' && m) {
      s.closeRequests.push({ id: m[1], body });
      await new Promise((r) => setTimeout(r, 200)); // latência simulada: permite observar o estado "Encerrando…"
      if (s.closeNext === 'conflict') return err(409, 'version_conflict', 'A conversa foi alterada. Recarregue antes de encerrar.');
      if (s.closeNext === 'server') return err(500, 'fixture_error', 'Falha sintética');
      s.queueItems = s.queueItems.filter((it) => it.id !== m[1]);
      const reason = QUEUE_REASONS.find((r) => r.code === body?.queueReason);
      return ok({ id: m[1], status: 'encerrada', version: 4, assignedToMe: false, closeReason: null, queueCloseReason: { code: reason.code, label: reason.label } });
    }
    return undefined;
  };
}

let chrome;
let dist;
before(async () => {
  if (!QA_BASE_URL) {
    assertDistBuilt();
    dist = await serveDist();
  }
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
async function openAtendimento(page) {
  await page.goto(`${QA_BASE_URL ?? dist.url}/`);
  await page.waitFor('[...document.querySelectorAll(".nav")].some((b) => b.textContent.includes("Atendimento"))', { label: 'menu Atendimento' });
  await page.click('.nav', 'Atendimento', { exact: false });
  await page.waitFor('document.querySelectorAll(".q-item").length > 0', { label: 'lista da Entrada' });
}
async function clickCloseButton(page, contactName) {
  const ok2 = await page.evaluate(`(() => {
    const b = [...document.querySelectorAll('.q-close')].find((x) => x.getAttribute('aria-label') === ${JSON.stringify(`Encerrar sem aceitar a conversa de ${contactName}`)});
    if (!b) return false; b.click(); return true; })()`);
  assert.equal(ok2, true, `botão Encerrar de ${contactName} não encontrado`);
  await page.waitFor('document.querySelector(".close-queue-modal") !== null', { label: 'modal de encerramento' });
}
async function chooseReason(page, code) {
  // Os motivos são fixos no modal (sem chamada de rede); a opção é escolhida pelo código enviado em queueReason.
  const label = QUEUE_REASONS.find((r) => r.code === code)?.label;
  assert.ok(label, `código ${code} existe no contrato da Entrada`);
  await page.waitFor(`[...document.querySelectorAll(".close-queue-modal select option")].some((o) => o.value === ${JSON.stringify(code)})`, { label: `motivo ${code} disponível` });
  const chosen = await page.evaluate(`(() => { const sel = document.querySelector('.close-queue-modal select'); const opt = [...sel.options].find((o) => o.value === ${JSON.stringify(code)}); if (!opt) return false; sel.value = opt.value; sel.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  assert.equal(chosen, true, `motivo ${code} (${label}) escolhido`);
}
async function pressKey(page, key, code, vk) {
  await page.cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode: vk });
  await page.cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: vk });
}
const modalOpen = `document.querySelector(".close-queue-modal") !== null`;
const modalClosed = `document.querySelector(".close-queue-modal") === null`;
const noOverflow = `(document.documentElement.scrollWidth <= window.innerWidth + 1)`;

test('CONV-39 UI · sem permissão conv.close_in_queue, o botão Encerrar não aparece na Entrada', async () => {
  const s = freshState(['contact.read', 'conv.view', 'conv.accept']);
  const page = await openPage(chrome, makeMock(s));
  await setViewport(page, 1440, 900);
  await openAtendimento(page);
  assert.equal(await page.evaluate('document.querySelectorAll(".q-close").length'), 0, 'nenhum botão de encerramento sem a permissão');
  assert.ok(await page.evaluate('document.querySelectorAll(".accept").length') > 0, 'Aceitar continua disponível com conv.accept');
  await page.close();
});

test('CONV-39 UI · com a permissão, o modal exige motivo e não envia requisição sem motivo; Escape cancela sem requisição', async () => {
  const s = freshState();
  const page = await openPage(chrome, makeMock(s));
  await setViewport(page, 1440, 900);
  await openAtendimento(page);
  await shot(page, '01-entrada-desktop-com-permissao.png');
  await clickCloseButton(page, CONTACT.name);
  await page.waitFor('document.activeElement && document.activeElement.tagName === "SELECT" && document.activeElement.closest(".close-queue-modal")', { label: 'foco inicial no motivo' });
  // Opções apresentadas: placeholder vazio + exatamente os quatro códigos da Entrada, na ordem do contrato.
  const options = await page.evaluate(`[...document.querySelectorAll(".close-queue-modal select option")].map((o) => ({ value: o.value, label: o.textContent }))`);
  assert.deepEqual(options, [{ value: '', label: 'Selecione…' }, ...QUEUE_REASONS.map((r) => ({ value: r.code, label: r.label }))], 'opções da Entrada apresentadas');
  await shot(page, '02-modal-motivo-obrigatorio.png');
  // Envio sem motivo: o campo obrigatório impede a requisição; o modal continua aberto.
  await page.evaluate(`document.querySelector(".close-queue-modal button.danger").click()`);
  await new Promise((r) => setTimeout(r, 150));
  assert.equal(s.closeRequests.length, 0, 'nenhuma requisição sem motivo');
  assert.equal(await page.evaluate(modalOpen), true, 'modal segue aberto sem motivo');
  // Escape cancela sem requisição.
  await pressKey(page, 'Escape', 'Escape', 27);
  await page.waitFor(modalClosed, { label: 'modal fechado por Escape' });
  assert.equal(s.closeRequests.length, 0, 'Escape não envia requisição');
  assert.equal(s.queueItems.length, 2, 'item segue na Entrada');
  await page.close();
});

test('CONV-39 UI · foco permanece no modal ao navegar com Tab (armadilha de foco)', async () => {
  const s = freshState();
  const page = await openPage(chrome, makeMock(s));
  await setViewport(page, 1440, 900);
  await openAtendimento(page);
  await clickCloseButton(page, CONTACT.name);
  await page.waitFor('document.activeElement && document.activeElement.closest(".close-queue-modal")', { label: 'foco inicial no modal' });
  const inside = `document.activeElement.closest(".close-queue-modal") !== null`;
  for (let i = 0; i < 4; i += 1) {
    await pressKey(page, 'Tab', 'Tab', 9);
    assert.equal(await page.evaluate(inside), true, `foco saiu do modal após Tab ${i + 1}`);
  }
  await pressKey(page, 'Tab', 'Tab', 9);
  await pressKey(page, 'Tab', 'Tab', 9);
  assert.equal(await page.evaluate(inside), true, 'foco continua no modal ao dar a volta');
  await page.close();
});

test('CONV-39 UI · sucesso envia {queueReason, expectedVersion}, remove a conversa da Entrada e não envia mensagem nem aceite', async () => {
  const s = freshState();
  const page = await openPage(chrome, makeMock(s));
  await setViewport(page, 1440, 900);
  await openAtendimento(page);
  await clickCloseButton(page, CONTACT.name);
  await chooseReason(page, 'spam');
  await page.evaluate(`document.querySelector(".close-queue-modal button.danger").click()`);
  await page.waitFor(modalClosed, { label: 'modal fechado após sucesso' });
  await page.waitFor('[...document.querySelectorAll(".notice.ok")].some((n) => n.textContent.includes("Conversa encerrada na entrada"))', { label: 'confirmação de sucesso' });
  assert.deepEqual(s.closeRequests, [{ id: CONV_ID, body: { queueReason: 'spam', expectedVersion: 3 } }]);
  await page.waitFor(`[...document.querySelectorAll(".q-item .qc .nm")].every((n) => n.textContent !== ${JSON.stringify(CONTACT.name)})`, { label: 'conversa saiu da Entrada' });
  assert.equal(await page.evaluate(`[...document.querySelectorAll(".q-item .qc .nm")].some((n) => n.textContent === ${JSON.stringify(CONTACT.name)})`), false, 'conversa saiu da Entrada');
  const paths = page.requests.map((r) => `${r.method} ${r.path}`);
  assert.equal(paths.some((p) => /\/messages|\/accept|\/flows|\/reply|\/send/i.test(p)), false, 'sem mensagem, aceite ou Flow');
  assert.equal(paths.some((p) => /close-reasons/.test(p)), false, 'encerramento na Entrada não consulta /api/close-reasons');
  assert.match(await page.bodyText(), /não foi atribuída a você/, 'mensagem explica que não foi atribuída');
  await shot(page, '03-sucesso-sem-atribuicao.png');
  await page.close();
});

test('CONV-39 UI · conflito 409 fecha o modal com erro, atualiza a fila e não mostra sucesso', async () => {
  const s = freshState();
  s.closeNext = 'conflict';
  const page = await openPage(chrome, makeMock(s));
  await setViewport(page, 1440, 900);
  await openAtendimento(page);
  const listBefore = s.listCalls;
  await clickCloseButton(page, CONTACT.name);
  await chooseReason(page, 'contato_engano');
  await page.evaluate(`document.querySelector(".close-queue-modal button.danger").click()`);
  await page.waitFor(modalClosed, { label: 'modal fechado após conflito' });
  await page.waitFor('[...document.querySelectorAll(".notice.error")].some((n) => n.textContent.includes("foi alterada por outra ação"))', { label: 'erro de conflito exibido' });
  assert.equal(await page.evaluate('[...document.querySelectorAll(".notice.ok")].some((n) => n.textContent.includes("Conversa encerrada"))'), false, 'nenhuma confirmação falsa');
  for (let i = 0; i < 80 && s.listCalls <= listBefore; i += 1) await new Promise((r) => setTimeout(r, 50));
  assert.ok(s.listCalls > listBefore, 'a fila foi recarregada após o conflito');
  await shot(page, '04-conflito-sem-falso-sucesso.png');
  await page.close();
});

test('CONV-39 UI · falha do servidor mantém o modal aberto com erro e sem falso sucesso', async () => {
  const s = freshState();
  s.closeNext = 'server';
  const page = await openPage(chrome, makeMock(s));
  await setViewport(page, 1440, 900);
  await openAtendimento(page);
  await clickCloseButton(page, CONTACT.name);
  await chooseReason(page, 'spam');
  await page.evaluate(`document.querySelector(".close-queue-modal button.danger").click()`);
  await page.waitFor('document.querySelector(".close-queue-modal [role=alert]") !== null', { label: 'erro no modal' });
  assert.equal(await page.evaluate(modalOpen), true, 'modal segue aberto para nova tentativa');
  assert.equal(await page.evaluate('[...document.querySelectorAll(".notice.ok")].some((n) => n.textContent.includes("Conversa encerrada"))'), false, 'sem falso sucesso');
  assert.equal(s.queueItems.length, 2, 'item segue na Entrada');
  await page.close();
});

test('CONV-39 UI · layout sem overflow horizontal em 1440×900 e 390×844; modal inteiro dentro da tela', async () => {
  for (const [w, h, label] of [[1440, 900, 'desktop'], [390, 844, 'mobile']]) {
    const s = freshState();
    const page = await openPage(chrome, makeMock(s));
    await setViewport(page, w, h);
    await openAtendimento(page);
    assert.equal(await page.evaluate(noOverflow), true, `sem overflow horizontal na Entrada (${label})`);
    await clickCloseButton(page, CONTACT.name);
    const box = await page.evaluate(`(() => { const r = document.querySelector('.close-queue-modal').getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom }; })()`);
    assert.ok(box.right <= w + 0.5 && box.left >= -0.5, `modal cabe na largura do viewport (${label}): ${JSON.stringify(box)}`);
    assert.equal(await page.evaluate(noOverflow), true, `sem overflow horizontal com o modal aberto (${label})`);
    await shot(page, `05-modal-${label}-${w}x${h}.png`);
    await page.close();
  }
});
