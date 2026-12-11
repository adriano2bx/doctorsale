// Meus E-mails (EML-01/06/07/08): layout e foco em 390×844 e 1440×900, com fixtures sintéticos.
// Harness: Chrome headless + /api/* interceptado (tests/e2e/ui-harness.mjs). Sem backend, banco, rede externa ou e-mail real.
// Medições: overflow de documento, bordas de main/topbar, controles cortados, respiro de 8 px até a borda no mobile,
// popup de encerramento e navegação por teclado. Um POST recebido pelo mock prova apenas o envio da requisição,
// não a persistência.
// Foco no popup de encerramento (diálogo modal): foco inicial dentro, Tab/Shift+Tab contidos, Escape fecha sem enviar,
// Cancelar fecha sem enviar e o foco volta ao acionador (ou à lista, se o item saiu da tela após encerrar). Sem `todo`.
// Execução: node --test --test-reporter=tap --test-concurrency=1 tests/e2e/email-queue-mobile-layout.test.mjs
// Evidências (somente dados sintéticos): artifacts/qa/email-queue-mobile-layout-20261210/<EML_LAYOUT_RUN>/
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertDistBuilt, launchChrome, openPage, serveDist } from './ui-harness.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ok = (json) => ({ status: 200, json });
const RUN = process.env.EML_LAYOUT_RUN ?? 'latest';
const EVIDENCE = path.join(fileURLToPath(new URL('../../artifacts/qa/email-queue-mobile-layout-20261210/', import.meta.url)), RUN);
const MIN_GUTTER = 8;
const MOBILE = { name: 'mobile-390x844', width: 390, height: 844, mobile: true };
const DESKTOP = { name: 'desktop-1440x900', width: 1440, height: 900, mobile: false };
const ITEM_OPEN = 'Retorno de exame (sintético)';

const ME = {
  user: { id: 'u-sint-1', name: 'Agente Sintético', profile: { id: 'p-sint-1', name: 'Agente', isMaster: false } },
  conversationView: 'scope',
  org: { id: 'org-sint-1', name: 'Organização Sintética', slug: 'organizacao-sintetica', orgType: 'saude' },
  permissions: ['conv.view', 'conv.close'],
  features: { simulatedChannel: false },
  scope: { channels: [], queues: [] },
};
const TAGS = [{ id: 't-1', name: 'Resolvido por e-mail' }, { id: 't-2', name: 'Aguardando retorno' }];
const REASONS = [{ id: 'r-1', name: 'Atendido por telefone' }, { id: 'r-2', name: 'Sem retorno do contato' }];
const ITEMS = [
  { id: 'i-1', direction: 'recebido', subject: ITEM_OPEN, counterpartAddress: 'contato@contato.example.test', occurredAt: '2026-12-09T12:00:00Z', read: false, state: 'aberto', closedAt: null, version: 1, closeReason: null, tags: [] },
  { id: 'i-2', direction: 'recebido', subject: 'Agendamento de retorno (sintético)', counterpartAddress: 'outro@contato.example.test', occurredAt: '2026-12-08T12:00:00Z', read: true, state: 'aberto', closedAt: null, version: 1, closeReason: null, tags: [] },
];
const COUNTS = { recebidos: 2, naoLidos: 1, enviados: 0, encerrados: 0 };

function makeMock(state) {
  return ({ method, path: p, body }) => {
    if (method === 'GET' && p === '/api/me') return ok(ME);
    if (method === 'GET' && p === '/api/email/tags') return ok({ items: TAGS });
    if (method === 'GET' && p === '/api/email/close-reasons') return ok({ items: REASONS });
    if (method === 'GET' && p === '/api/email/queue') return ok({ view: 'recebidos', read: 'todos', counts: COUNTS, items: ITEMS });
    const detail = p.match(/^\/api\/email\/items\/([^/]+)$/);
    if (method === 'GET' && detail) {
      const it = ITEMS.find((i) => i.id === detail[1]);
      return it ? ok({ ...it, body: 'Corpo sintético de teste. Sem dados reais.' }) : { status: 404, json: { error: { code: 'not_found', message: 'Não encontrado (fixture)' } } };
    }
    const close = p.match(/^\/api\/email\/items\/([^/]+)\/close$/);
    if (method === 'POST' && close) {
      state.closeBodies.push(JSON.parse(JSON.stringify(body ?? null)));
      return ok({ id: close[1], state: 'encerrado', version: 2 });
    }
    return undefined;
  };
}

// Medição no DOM. Retorna retângulos, overflow e a menor distância de cada controle até a borda da viewport.
const MEASURE = `(() => {
  const round = (n) => Math.round(n * 10) / 10;
  const rect = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); return { l: round(b.left), r: round(b.right), t: round(b.top), b: round(b.bottom), w: round(b.width), h: round(b.height) }; };
  const de = document.documentElement;
  const topbar = document.querySelector('.topbar');
  const CONTROLS = ['.email-pill', '.email-tag-filter', '.email-row', '.email-actions button', '.email-detail-head h3', '.email-body', '.email-close', '.email-close select', '.email-close button'];
  const controls = [];
  for (const sel of CONTROLS) {
    for (const el of document.querySelectorAll(sel)) {
      const b = el.getBoundingClientRect();
      if (b.width === 0 && b.height === 0) continue;
      controls.push({ sel, text: el.textContent.replace(/\\s+/g, ' ').trim().slice(0, 40), l: round(b.left), r: round(b.right), gutter: round(Math.min(b.left, window.innerWidth - b.right)) });
    }
  }
  const cut = [...document.querySelectorAll('body *')]
    .filter((e) => { const b = e.getBoundingClientRect(); return b.width > 0 && (b.right > window.innerWidth + 0.5 || b.left < -0.5) && !e.closest('.nav-list'); })
    .slice(0, 20).map((e) => ({ tag: e.tagName, cls: String(e.className).slice(0, 50), l: round(e.getBoundingClientRect().left), r: round(e.getBoundingClientRect().right) }));
  const navList = document.querySelector('.nav-list');
  const navEmails = [...document.querySelectorAll('.nav')].find((b) => b.textContent.includes('Meus E-mails'));
  return {
    innerWidth: window.innerWidth,
    docClientWidth: de.clientWidth,
    docScrollWidth: de.scrollWidth,
    overflowPx: de.scrollWidth - de.clientWidth,
    main: rect(document.querySelector('.main')),
    view: rect(document.querySelector('main.view')),
    topbar: rect(topbar),
    topbarChildren: topbar ? [...topbar.children].map((c) => ({ cls: String(c.className).slice(0, 40), ...rect(c) })).filter((c) => c.w > 0) : [],
    emailQueue: rect(document.querySelector('.email-queue')),
    emailList: rect(document.querySelector('.email-list')),
    emailDetail: rect(document.querySelector('.email-detail')),
    emailActions: [...document.querySelectorAll('.email-actions button')].map((b) => ({ text: b.textContent.trim(), ...rect(b), hitTest: document.elementFromPoint(b.getBoundingClientRect().left + b.getBoundingClientRect().width / 2, b.getBoundingClientRect().top + b.getBoundingClientRect().height / 2) === b })),
    emailClose: rect(document.querySelector('.email-close')),
    dialogControls: [...document.querySelectorAll('.email-close button, .email-close select')].map((el) => {
      const b = el.getBoundingClientRect();
      const hit = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
      return { text: el.textContent.replace(/\\s+/g, ' ').trim().slice(0, 30), ...rect(el), hitTest: !!hit && (hit === el || el.contains(hit)) };
    }),
    controls,
    minGutter: controls.length ? Math.min(...controls.map((c) => c.gutter)) : null,
    cut,
    navList: navList ? { sw: navList.scrollWidth, cw: navList.clientWidth, rect: rect(navList) } : null,
    navEmails: navEmails ? rect(navEmails) : null,
  };
})()`;

const ACTIVE = `(() => {
  const a = document.activeElement;
  if (!a || a === document.body) return { text: 'body', inDialog: false, outline: 'none' };
  const label = a.getAttribute('aria-label') ?? (a.closest('label')?.textContent ?? a.textContent ?? '');
  return { tag: a.tagName, text: label.replace(/\\s+/g, ' ').trim().slice(0, 40), inDialog: !!a.closest('.email-close'), outline: getComputedStyle(a).outlineStyle };
})()`;

let chrome;
let dist;
const evidenceLog = {};

before(async () => {
  assertDistBuilt();
  dist = await serveDist();
  chrome = await launchChrome();
  await mkdir(EVIDENCE, { recursive: true });
});
after(async () => {
  await writeFile(path.join(EVIDENCE, 'keyboard-log.json'), JSON.stringify(evidenceLog, null, 2));
  await chrome?.close();
  await dist?.close();
});

async function openEml(vp, stage) {
  const state = { closeBodies: [] };
  const page = await openPage(chrome, makeMock(state));
  await page.cdp.send('Emulation.setDeviceMetricsOverride', { width: vp.width, height: vp.height, deviceScaleFactor: 1, mobile: vp.mobile });
  await sleep(100);
  await page.goto(`${dist.url}/`);
  await page.waitFor('[...document.querySelectorAll(".nav")].some((b) => b.textContent.includes("Meus E-mails"))', { label: 'menu Meus E-mails' });
  await page.click('.nav', 'Meus E-mails', { exact: false });
  await page.waitFor('document.querySelectorAll(".email-row").length === 2', { label: 'lista de e-mails' });
  await page.waitFor(`window.innerWidth === ${vp.width}`, { label: `viewport ${vp.width}` });
  if (stage !== 'lista') {
    await page.click('.email-row', ITEM_OPEN.replace(' (sintético)', ''), { exact: false });
    await page.waitFor('!!document.querySelector(".email-actions")', { label: 'detalhe' });
  }
  if (stage === 'popup') {
    await page.click('button', 'Encerrar atendimento', { exact: true });
    await page.waitFor('!!document.querySelector(".email-close")', { label: 'popup de encerramento' });
  }
  return { page, state };
}

async function measure(page, vp, stage) {
  const m = await page.evaluate(MEASURE);
  const shot = await page.cdp.send('Page.captureScreenshot', { format: 'png' });
  await writeFile(path.join(EVIDENCE, `${vp.name}-${stage}.png`), Buffer.from(shot.data, 'base64'));
  await writeFile(path.join(EVIDENCE, `${vp.name}-${stage}.json`), JSON.stringify(m, null, 2));
  return m;
}

async function key(page, k, code, vk, text) {
  const base = { key: k, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk };
  await page.cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', ...base, ...(text ? { text, unmodifiedText: text } : {}) });
  await page.cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
}
const tab = (page) => key(page, 'Tab', 'Tab', 9);
async function shiftTab(page) {
  const base = { key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9, nativeVirtualKeyCode: 9, modifiers: 8 };
  await page.cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', ...base });
  await page.cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
}
const enter = (page) => key(page, 'Enter', 'Enter', 13, '\r');

async function tabUntil(page, pred, max, label) {
  const seq = [];
  for (let i = 0; i < max; i++) {
    await tab(page);
    await sleep(30);
    const a = await page.evaluate(ACTIVE);
    seq.push(a);
    if (pred(a)) return { found: true, seq };
  }
  return { found: false, seq, label };
}

for (const vp of [MOBILE, DESKTOP]) {
  test(`${vp.name}: sem overflow horizontal de documento; main, topbar e controles da área de ações dentro da viewport`, async () => {
    for (const stage of ['lista', 'detalhe', 'popup']) {
      const { page } = await openEml(vp, stage);
      const m = await measure(page, vp, stage);
      assert.equal(m.docScrollWidth <= m.innerWidth, true, `${stage}: scrollWidth ${m.docScrollWidth} > viewport ${m.innerWidth}`);
      assert.ok(m.main.r <= m.innerWidth + 0.5 && m.main.l >= -0.5, `${stage}: .main fora da viewport ${JSON.stringify(m.main)}`);
      assert.ok(m.view.r <= m.innerWidth + 0.5, `${stage}: main.view corta à direita`);
      for (const c of m.topbarChildren) assert.ok(c.r <= m.innerWidth + 0.5 && c.l >= -0.5, `${stage}: topbar corta ${c.cls} ${JSON.stringify(c)}`);
      assert.equal(m.cut.length, 0, `${stage}: elementos fora da viewport ${JSON.stringify(m.cut.slice(0, 5))}`);
      // Com o popup aberto, o backdrop cobre corretamente a área de ações atrás dele: a checagem de sobreposição vale para o popup.
      const targets = stage === 'popup' ? m.dialogControls : m.emailActions;
      for (const b of targets) {
        assert.ok(b.r <= m.innerWidth && b.l >= 0, `${stage}: controle "${b.text}" fora da viewport`);
        assert.equal(b.hitTest, true, `${stage}: controle "${b.text}" coberto por outro elemento`);
      }
      await page.cdp.close();
    }
  });
}

test('mobile 390×844: controles e textos de Meus E-mails com respiro mínimo de 8 px até a borda', async () => {
  for (const stage of ['lista', 'detalhe', 'popup']) {
    const { page } = await openEml(MOBILE, stage);
    const m = await measure(page, MOBILE, stage);
    const tight = m.controls.filter((c) => c.gutter < MIN_GUTTER);
    assert.deepEqual(tight, [], `${stage}: controles encostados na borda (mínimo ${MIN_GUTTER} px): ${JSON.stringify(tight)}`);
    await page.cdp.close();
  }
});

test('desktop 1440×900: lista e detalhe seguem visíveis e o botão de encerrar está inteiro na viewport', async () => {
  const { page } = await openEml(DESKTOP, 'detalhe');
  const m = await measure(page, DESKTOP, 'detalhe');
  assert.ok(m.emailList && m.emailDetail, 'colunas da fila presentes');
  assert.ok(m.emailList.w > 300 && m.emailDetail.w > 500, `colunas: lista ${m.emailList.w}, detalhe ${m.emailDetail.w}`);
  const btn = m.emailActions.find((b) => b.text === 'Encerrar atendimento');
  assert.ok(btn && btn.r <= m.innerWidth && btn.l >= 0 && btn.hitTest, 'Encerrar atendimento inteiro e acessível');
  await page.cdp.close();
});

test('teclado 390×844: linha e botão Encerrar alcançáveis por Tab com foco visível; Enter abre o popup', async () => {
  const log = { viewport: MOBILE.name, steps: [] };
  const { page } = await openEml(MOBILE, 'lista');
  await page.evaluate('document.querySelector(".email-row").focus()');
  await enter(page);
  await page.waitFor('!!document.querySelector(".email-actions")', { label: 'detalhe aberto por teclado' });
  log.steps.push({ step: 'Enter na linha', active: await page.evaluate(ACTIVE) });
  const toBtn = await tabUntil(page, (a) => a.text === 'Encerrar atendimento' && !a.inDialog, 25, 'Encerrar atendimento');
  log.steps.push({ step: 'Tab até Encerrar atendimento', found: toBtn.found, sequence: toBtn.seq });
  assert.equal(toBtn.found, true, `Encerrar atendimento não alcançado por Tab: ${JSON.stringify(toBtn.seq)}`);
  const focused = await page.evaluate(ACTIVE);
  assert.notEqual(focused.outline, 'none', 'foco visível no botão Encerrar atendimento');
  await enter(page);
  await page.waitFor('!!document.querySelector(".email-close")', { label: 'popup por teclado' });
  log.steps.push({ step: 'Enter em Encerrar atendimento', active: await page.evaluate(ACTIVE) });
  const dialogRect = await page.evaluate(MEASURE);
  log.dialog = dialogRect.emailClose;
  await page.cdp.close();
  evidenceLog['teclado-390x844'] = log;
});

test('teclado 390×844: popup valida sem enviar, aceita seleção por teclado e envia uma única requisição', async () => {
  const log = { viewport: MOBILE.name, steps: [] };
  const { page, state } = await openEml(MOBILE, 'popup');
  await page.evaluate('document.querySelector(".email-close select").focus()');
  const reach = await tabUntil(page, (a) => a.inDialog && a.text === 'Encerrar', 8, 'Encerrar no popup');
  log.steps.push({ step: 'Tab até Encerrar no popup', found: reach.found, sequence: reach.seq });
  assert.equal(reach.found, true, `botão Encerrar do popup não alcançado: ${JSON.stringify(reach.seq)}`);
  await enter(page);
  await sleep(200);
  assert.equal(state.closeBodies.length, 0, 'validação nativa impede envio com motivo e tag vazios');
  assert.ok(await page.evaluate('!!document.querySelector(".email-close")'), 'popup continua aberto após validação');
  log.steps.push({ step: 'Enter com campos vazios', postCount: state.closeBodies.length, active: await page.evaluate(ACTIVE) });
  await page.setFieldByLabel('Motivo de encerramento', 'r-1', { within: '.email-close' });
  await page.setFieldByLabel('Tag do e-mail', 't-1', { within: '.email-close' });
  await page.evaluate('document.querySelectorAll(".email-close select")[1].focus()');
  const reachSubmit = await tabUntil(page, (a) => a.inDialog && a.text === 'Encerrar', 4, 'Encerrar após seleção');
  assert.equal(reachSubmit.found, true, 'Encerrar alcançado após preencher por teclado');
  await enter(page);
  await page.waitFor('!!document.querySelector(".notice.ok")', { label: 'aviso de encerramento' });
  log.steps.push({ step: 'Enter em Encerrar com campos preenchidos', postCount: state.closeBodies.length, body: state.closeBodies[0] ?? null });
  assert.equal(state.closeBodies.length, 1, 'uma única requisição de encerramento');
  assert.deepEqual(state.closeBodies[0], { reasonId: 'r-1', tagId: 't-1', version: 1 });
  log.note = 'Requisição recebida pelo mock sintético; não prova persistência no banco.';
  await page.cdp.close();
  evidenceLog['teclado-validacao-envio-390x844'] = log;
});

const dialogName = (a) => (a.tag === 'SELECT' ? (a.text.startsWith('Motivo') ? 'Motivo' : 'Tag') : a.text);

test('teclado: foco inicial vai para dentro do popup ao abrir (primeiro campo)', async () => {
  const { page } = await openEml(MOBILE, 'popup');
  const a = await page.evaluate(ACTIVE);
  assert.equal(a.inDialog, true, `foco ao abrir: ${JSON.stringify(a)}`);
  assert.equal(dialogName(a), 'Motivo', `primeiro campo: ${JSON.stringify(a)}`);
  await page.cdp.close();
});

test('teclado: Tab e Shift+Tab circulam dentro do popup nas duas pontas', async () => {
  const { page } = await openEml(MOBILE, 'popup');
  const forward = [];
  for (let i = 0; i < 4; i++) { await tab(page); await sleep(30); forward.push(await page.evaluate(ACTIVE)); }
  assert.deepEqual(forward.map((a) => a.inDialog), [true, true, true, true], `Tab saiu do popup: ${JSON.stringify(forward)}`);
  assert.deepEqual(forward.map(dialogName), ['Tag', 'Cancelar', 'Encerrar', 'Motivo'], 'Tab avança e volta ao primeiro campo');
  const backward = [];
  for (let i = 0; i < 4; i++) { await shiftTab(page); await sleep(30); backward.push(await page.evaluate(ACTIVE)); }
  assert.deepEqual(backward.map((a) => a.inDialog), [true, true, true, true], `Shift+Tab saiu do popup: ${JSON.stringify(backward)}`);
  assert.deepEqual(backward.map(dialogName), ['Encerrar', 'Cancelar', 'Tag', 'Motivo'], 'Shift+Tab volta e contorna pelo último campo');
  await page.cdp.close();
});

test('teclado: foco fora do popup entra no diálogo com Tab', async () => {
  const { page } = await openEml(MOBILE, 'popup');
  await page.evaluate('document.activeElement && document.activeElement.blur()');
  await tab(page);
  await sleep(30);
  const a = await page.evaluate(ACTIVE);
  assert.equal(a.inDialog, true, `Tab com foco fora caiu em: ${JSON.stringify(a)}`);
  await page.cdp.close();
});

test('teclado: Escape fecha o popup sem enviar e devolve o foco ao botão Encerrar atendimento', async () => {
  const { page, state } = await openEml(MOBILE, 'popup');
  await key(page, 'Escape', 'Escape', 27);
  await sleep(150);
  assert.equal(await page.evaluate('!!document.querySelector(".email-close")'), false, 'popup fechado por Escape');
  assert.equal(state.closeBodies.length, 0, 'Escape não envia');
  const a = await page.evaluate(ACTIVE);
  assert.equal(a.text, 'Encerrar atendimento', `foco após Escape: ${JSON.stringify(a)}`);
  assert.equal(a.inDialog, false);
  await page.cdp.close();
});

test('teclado: Cancelar com Enter fecha o popup e devolve o foco ao acionador (fluxo só por teclado)', async () => {
  const log = { viewport: MOBILE.name, steps: [] };
  const { page, state } = await openEml(MOBILE, 'lista');
  await page.evaluate('document.querySelector(".email-row").focus()');
  await enter(page);
  await page.waitFor('!!document.querySelector(".email-actions")', { label: 'detalhe por teclado' });
  const toBtn = await tabUntil(page, (a) => a.text === 'Encerrar atendimento' && !a.inDialog, 25, 'Encerrar atendimento');
  assert.equal(toBtn.found, true, 'Encerrar atendimento alcançado por Tab');
  await enter(page);
  await page.waitFor('!!document.querySelector(".email-close")', { label: 'popup por teclado' });
  const toCancel = await tabUntil(page, (a) => a.inDialog && a.text === 'Cancelar', 4, 'Cancelar');
  log.steps.push({ step: 'Tab até Cancelar', found: toCancel.found, sequence: toCancel.seq });
  assert.equal(toCancel.found, true, 'Cancelar alcançado por Tab dentro do popup');
  await enter(page);
  await sleep(150);
  assert.equal(await page.evaluate('!!document.querySelector(".email-close")'), false, 'popup fechado por Cancelar');
  const a = await page.evaluate(ACTIVE);
  log.steps.push({ step: 'foco após Cancelar', active: a });
  assert.equal(a.text, 'Encerrar atendimento', `foco após Cancelar: ${JSON.stringify(a)}`);
  assert.equal(state.closeBodies.length, 0, 'Cancelar não envia');
  await page.cdp.close();
  evidenceLog['teclado-cancelar-foco-390x844'] = log;
});

test('teclado: após encerrar com sucesso, o acionador sai da tela e o foco vai para a lista', async () => {
  const { page, state } = await openEml(MOBILE, 'popup');
  await page.setFieldByLabel('Motivo de encerramento', 'r-1', { within: '.email-close' });
  await page.setFieldByLabel('Tag do e-mail', 't-1', { within: '.email-close' });
  await page.evaluate('document.querySelectorAll(".email-close select")[1].focus()');
  const reach = await tabUntil(page, (a) => a.inDialog && a.text === 'Encerrar', 4, 'Encerrar');
  assert.equal(reach.found, true);
  await enter(page);
  await page.waitFor('!!document.querySelector(".notice.ok")', { label: 'aviso de encerramento' });
  assert.equal(state.closeBodies.length, 1, 'uma requisição');
  const a = await page.evaluate(ACTIVE);
  const listFocused = await page.evaluate('document.activeElement === document.querySelector(".email-list")');
  assert.equal(listFocused, true, `foco após encerrar: ${JSON.stringify(a)}`);
  await page.cdp.close();
});
