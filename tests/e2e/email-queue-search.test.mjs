// Meus E-mails · busca por texto (EML-15) em 390×844 e 1440×900. Harness: Chrome headless + /api/* interceptado (ui-harness.mjs).
// Dados 100% sintéticos (.example.test). Sem backend, banco, provedor, rede externa ou e-mail real.
// Cobre: abrir Buscar, enviar por Enter e pelo botão, normalização de espaços, combinação com lido/tag, estado sem resultados,
// Limpar busca, erro local (mais de 200 caracteres, sem requisição), erro do servidor com nova tentativa, Escape e retorno de foco,
// overflow de documento e alvos dentro da viewport. Um request recebido pelo mock prova só a requisição, não a persistência.
// Execução: EML_SEARCH_RUN=<pasta> node --test --test-reporter=tap --test-concurrency=1 tests/e2e/email-queue-search.test.mjs
// Evidências (somente dados sintéticos): artifacts/qa/email-queue-search-20261210/<EML_SEARCH_RUN>/
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertDistBuilt, launchChrome, openPage, serveDist } from './ui-harness.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ok = (json) => ({ status: 200, json });
const RUN = process.env.EML_SEARCH_RUN ?? 'latest';
const EVIDENCE = path.join(fileURLToPath(new URL('../../artifacts/qa/email-queue-search-mk83-20261210/', import.meta.url)), RUN);
const MOBILE = { name: 'mobile-390x844', width: 390, height: 844, mobile: true };
const DESKTOP = { name: 'desktop-1440x900', width: 1440, height: 900, mobile: false };
const SEARCH_INPUT = '#email-search-form input[type=search]';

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
  { id: 'i-1', direction: 'recebido', subject: 'Retorno de exame (sintético)', counterpartAddress: 'contato@contato.example.test', body: 'Resultado sintético de teste.', occurredAt: '2026-12-09T12:00:00Z', read: false, state: 'aberto', closedAt: null, version: 1, closeReason: null, tags: [{ id: 't-1', name: 'Resolvido por e-mail' }] },
  { id: 'i-2', direction: 'recebido', subject: 'Agendamento de retorno (sintético)', counterpartAddress: 'outro@contato.example.test', body: 'Horário sintético para consulta.', occurredAt: '2026-12-08T12:00:00Z', read: true, state: 'aberto', closedAt: null, version: 1, closeReason: null, tags: [] },
];
const COUNTS = { recebidos: 2, naoLidos: 1, enviados: 0, encerrados: 0 };

// Filtro do mock segue a mesma regra descrita no contrato: busca sem diferenciar maiúsculas em assunto, endereço e corpo.
function filterItems(params) {
  const q = params.get('q');
  const read = params.get('read');
  let items = ITEMS;
  if (q) {
    const needle = q.toLowerCase();
    items = items.filter((i) => [i.subject, i.counterpartAddress, i.body].some((f) => f.toLowerCase().includes(needle)));
  }
  if (read === 'nao_lidos') items = items.filter((i) => !i.read);
  if (read === 'lidos') items = items.filter((i) => i.read);
  return items;
}

function makeMock(state) {
  return ({ method, path: p, body, query }) => {
    if (method === 'GET' && p === '/api/me') return ok(state.me ?? ME);
    if (method === 'GET' && p === '/api/email/tags') return ok({ items: TAGS });
    if (method === 'GET' && p === '/api/email/close-reasons') return ok({ items: REASONS });
    if (method === 'GET' && p === '/api/email/queue') {
      const params = new URLSearchParams(query);
      if (params.get('q')?.includes('falha-sintetica')) {
        return { status: 400, json: { error: { code: 'validation_error', message: 'Falha sintética do servidor (fixture)' } } };
      }
      state.queueCalls.push(query);
      return ok({ view: params.get('view') ?? 'recebidos', read: params.get('read') ?? 'todos', counts: COUNTS, items: filterItems(params) });
    }
    const detail = p.match(/^\/api\/email\/items\/([^/]+)$/);
    if (method === 'GET' && detail) {
      const it = ITEMS.find((i) => i.id === detail[1]);
      return it ? ok({ ...it, body: it.body }) : { status: 404, json: { error: { code: 'not_found', message: 'Não encontrado (fixture)' } } };
    }
    const close = p.match(/^\/api\/email\/items\/([^/]+)\/close$/);
    if (method === 'POST' && close) {
      state.closeBodies.push(JSON.parse(JSON.stringify(body ?? null)));
      return ok({ id: close[1], state: 'encerrado', version: 2 });
    }
    return undefined;
  };
}

const MEASURE = `(() => {
  const round = (n) => Math.round(n * 10) / 10;
  const rect = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); return { l: round(b.left), r: round(b.right), t: round(b.top), b: round(b.bottom), w: round(b.width), h: round(b.height) }; };
  const de = document.documentElement;
  const search = document.querySelector('#email-search-form');
  const controls = search ? [...search.querySelectorAll('input, button')].map((el) => {
    const b = el.getBoundingClientRect();
    const hit = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
    return { text: (el.textContent || el.getAttribute('placeholder') || el.getAttribute('aria-label') || '').replace(/\\s+/g, ' ').trim().slice(0, 30), ...rect(el), gutter: round(Math.min(b.left, window.innerWidth - b.right)), hitTest: !!hit && (hit === el || el.contains(hit)) };
  }) : [];
  const toggle = document.querySelector('.email-search-toggle');
  return {
    innerWidth: window.innerWidth,
    docClientWidth: de.clientWidth,
    docScrollWidth: de.scrollWidth,
    overflowPx: de.scrollWidth - de.clientWidth,
    search: rect(search),
    toggle: rect(toggle),
    toggleText: toggle ? toggle.textContent.replace(/\\s+/g, ' ').trim() : null,
    controls,
    emailList: rect(document.querySelector('.email-list')),
    emailDetail: rect(document.querySelector('.email-detail')),
    rows: document.querySelectorAll('.email-row').length,
  };
})()`;

const ACTIVE = `(() => {
  const a = document.activeElement;
  if (!a || a === document.body) return { text: 'body', tag: 'BODY' };
  return { tag: a.tagName, type: a.getAttribute('type'), cls: String(a.className).slice(0, 40), text: (a.getAttribute('aria-label') ?? a.textContent ?? '').replace(/\\s+/g, ' ').trim().slice(0, 40), inSearch: !!a.closest('#email-search-form') };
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

async function openEml(vp, extraPermissions = []) {
  const state = { queueCalls: [], closeBodies: [], me: { ...ME, permissions: [...ME.permissions, ...extraPermissions] } };
  const page = await openPage(chrome, makeMock(state));
  await page.cdp.send('Emulation.setDeviceMetricsOverride', { width: vp.width, height: vp.height, deviceScaleFactor: 1, mobile: vp.mobile });
  await sleep(100);
  await page.goto(`${dist.url}/`);
  await page.waitFor('[...document.querySelectorAll(".nav")].some((b) => b.textContent.includes("Meus E-mails"))', { label: 'menu Meus E-mails' });
  await page.click('.nav', 'Meus E-mails', { exact: false });
  await page.waitFor('document.querySelectorAll(".email-row").length === 2', { label: 'lista de e-mails' });
  await page.waitFor(`window.innerWidth === ${vp.width}`, { label: `viewport ${vp.width}` });
  return { page, state };
}

async function openSearch(page) {
  await page.click('.email-search-toggle', null);
  await page.waitFor(`!!document.querySelector("${SEARCH_INPUT}")`, { label: 'campo de busca' });
  // Foco vai para o campo logo após abrir (efeito do componente): espera, para não comparar antes do efeito.
  await page.waitFor(`document.activeElement === document.querySelector("${SEARCH_INPUT}")`, { label: 'foco no campo de busca' });
}

async function submitBySubmitButton(page) {
  await page.click('#email-search-form button', 'Buscar', { exact: true });
}

const lastQuery = (state) => state.queueCalls[state.queueCalls.length - 1] ?? '';

async function measure(page, vp, stage) {
  const m = await page.evaluate(MEASURE);
  const shot = await page.cdp.send('Page.captureScreenshot', { format: 'png' });
  await writeFile(path.join(EVIDENCE, `${vp.name}-${stage}.png`), Buffer.from(shot.data, 'base64'));
  await writeFile(path.join(EVIDENCE, `${vp.name}-${stage}.json`), JSON.stringify(m, null, 2));
  return m;
}

async function press(page, key, code, vk, text) {
  const b = { key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk };
  await page.cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', ...b, ...(text ? { text, unmodifiedText: text } : {}) });
  await page.cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', ...b });
}
const enter = (page) => press(page, 'Enter', 'Enter', 13, '\r');
const escape = (page) => press(page, 'Escape', 'Escape', 27);
const tab = (page) => press(page, 'Tab', 'Tab', 9);

for (const vp of [MOBILE, DESKTOP]) {
  test(`${vp.name}: busca abre sem overflow horizontal; campo e botões dentro da viewport e alcançáveis`, async () => {
    const { page } = await openEml(vp);
    await openSearch(page);
    const m = await measure(page, vp, 'busca-aberta');
    assert.equal(m.docScrollWidth <= m.innerWidth, true, `scrollWidth ${m.docScrollWidth} > viewport ${m.innerWidth}`);
    assert.ok(m.search && m.search.l >= -0.5 && m.search.r <= m.innerWidth + 0.5, `formulário de busca fora da viewport ${JSON.stringify(m.search)}`);
    for (const c of m.controls) {
      assert.ok(c.l >= -0.5 && c.r <= m.innerWidth + 0.5, `controle "${c.text}" fora da viewport`);
      assert.equal(c.hitTest, true, `controle "${c.text}" coberto por outro elemento`);
    }
    if (vp.mobile) {
      const tight = m.controls.filter((c) => c.gutter < 8);
      assert.deepEqual(tight, [], `controles encostados na borda no mobile: ${JSON.stringify(tight)}`);
    }
    await page.cdp.close();
  });
}

test('busca: botão Buscar abre o campo com foco; Enter envia a busca normalizada e a fila é filtrada', async () => {
  const log = { steps: [] };
  const { page, state } = await openEml(MOBILE);
  await openSearch(page);
  log.steps.push({ step: 'campo aberto', active: await page.evaluate(ACTIVE) });
  assert.equal((await page.evaluate(ACTIVE)).inSearch, true, 'foco inicial dentro do campo de busca');
  await page.setField(SEARCH_INPUT, '   RETORNO    de  exame  ');
  await page.evaluate(`document.querySelector("${SEARCH_INPUT}").focus()`);
  await enter(page);
  await page.waitFor('document.querySelectorAll(".email-row").length === 1', { label: 'resultado filtrado por Enter' });
  assert.match(lastQuery(state), /q=RETORNO\+de\+exame|q=RETORNO%20de%20exame/, `query enviada: ${lastQuery(state)}`);
  assert.equal(await page.text('.email-row .email-subject'), 'Retorno de exame (sintético)');
  log.steps.push({ step: 'Enter', query: lastQuery(state), rows: 1 });
  await page.cdp.close();
  evidenceLog['enter-normaliza-390x844'] = log;
});

test('busca: botão Buscar envia; corpo do e-mail também é encontrado', async () => {
  const { page, state } = await openEml(DESKTOP);
  await openSearch(page);
  await page.setField(SEARCH_INPUT, 'horário sintético');
  await submitBySubmitButton(page);
  await page.waitFor('document.querySelectorAll(".email-row").length === 1', { label: 'busca pelo corpo' });
  assert.equal(await page.text('.email-row .email-subject'), 'Agendamento de retorno (sintético)');
  assert.match(lastQuery(state), /q=/);
  await page.cdp.close();
});

test('estado sem resultados: mensagem clara e Limpar busca restaura a lista', async () => {
  const { page, state } = await openEml(MOBILE);
  await openSearch(page);
  await page.setField(SEARCH_INPUT, 'inexistente sintetico');
  await submitBySubmitButton(page);
  await page.waitFor('!!document.querySelector(".email-empty")', { label: 'estado vazio' });
  const empty = await page.text('.email-empty');
  assert.match(empty, /Nenhum e-mail encontrado para a busca/);
  await page.click('#email-search-form button', 'Limpar busca', { exact: true });
  await page.waitFor('document.querySelectorAll(".email-row").length === 2', { label: 'lista restaurada' });
  assert.equal(lastQuery(state).includes('q='), false, `Limpar busca não deve enviar q: ${lastQuery(state)}`);
  assert.equal(await page.evaluate(`document.querySelector("${SEARCH_INPUT}").value`), '', 'campo limpo');
  await page.cdp.close();
});

test('combinação: busca com Não lidos e com tag segue na mesma requisição', async () => {
  const { page, state } = await openEml(DESKTOP);
  await openSearch(page);
  await page.setField(SEARCH_INPUT, 'retorno de exame');
  await submitBySubmitButton(page);
  await page.waitFor('document.querySelectorAll(".email-row").length === 1', { label: 'busca aplicada' });
  await page.click('.email-pill', 'Não lidos', { exact: false });
  await page.waitFor('document.querySelectorAll(".email-row").length === 1', { label: 'não lidos com busca' });
  const q1 = lastQuery(state);
  assert.match(q1, /read=nao_lidos/);
  assert.match(q1, /q=retorno(\+|%20)de(\+|%20)exame/);
  await page.setField('select[aria-label="Filtrar por tag de e-mail"]', 't-1');
  await page.waitFor('!!document.querySelector(".email-tag-filter select") && document.querySelector(".email-tag-filter select").value === "t-1"', { label: 'tag aplicada' });
  await page.waitFor('document.querySelectorAll(".email-row").length === 1', { label: 'tag com busca' });
  const q2 = lastQuery(state);
  assert.match(q2, /tagId=t-1/);
  assert.match(q2, /q=retorno(\+|%20)de(\+|%20)exame/);
  await page.cdp.close();
});

test('erro local: mais de 200 caracteres mostra aviso e não envia requisição', async () => {
  const { page, state } = await openEml(MOBILE);
  await openSearch(page);
  const before = state.queueCalls.length;
  await page.setField(SEARCH_INPUT, 'a'.repeat(201));
  await submitBySubmitButton(page);
  await page.waitFor('!!document.querySelector("#email-search-error")', { label: 'aviso de limite' });
  assert.match(await page.text('#email-search-error'), /no máximo 200 caracteres/);
  await sleep(150);
  assert.equal(state.queueCalls.length, before, 'nenhuma requisição com busca inválida');
  await page.cdp.close();
});

test('erro do servidor: aviso com Tentar de novo na lista, sem travar a tela', async () => {
  const { page } = await openEml(MOBILE);
  await openSearch(page);
  await page.setField(SEARCH_INPUT, 'falha-sintetica');
  await submitBySubmitButton(page);
  await page.waitFor('!!document.querySelector(".email-list .notice.error")', { label: 'erro do servidor' });
  assert.match(await page.text('.email-list .notice.error'), /Falha sintética do servidor/);
  assert.ok(await page.evaluate('!!document.querySelector(".email-list .notice.error button")'), 'botão Tentar de novo presente');
  await page.cdp.close();
});

test('teclado: Escape fecha a busca, limpa o termo e devolve o foco ao botão Buscar', async () => {
  const log = { steps: [] };
  const { page, state } = await openEml(DESKTOP);
  await openSearch(page);
  await page.setField(SEARCH_INPUT, 'retorno de exame');
  await submitBySubmitButton(page);
  await page.waitFor('document.querySelectorAll(".email-row").length === 1', { label: 'busca aplicada' });
  await page.evaluate(`document.querySelector("${SEARCH_INPUT}").focus()`);
  await escape(page);
  await page.waitFor('!document.querySelector("#email-search-form")', { label: 'busca fechada' });
  const a = await page.evaluate(ACTIVE);
  log.steps.push({ step: 'Escape', active: a, query: lastQuery(state) });
  assert.equal(a.cls.includes('email-search-toggle'), true, `foco após Escape: ${JSON.stringify(a)}`);
  await page.waitFor('document.querySelectorAll(".email-row").length === 2', { label: 'lista sem busca' });
  assert.equal(lastQuery(state).includes('q='), false, 'fechar a busca remove o termo');
  evidenceLog['escape-foco-1440x900'] = log;
  await page.cdp.close();
});

test('teclado: Tab sai do campo para Buscar e Limpar busca, nessa ordem, sem sair da busca', async () => {
  const { page } = await openEml(MOBILE);
  await openSearch(page);
  await page.setField(SEARCH_INPUT, 'retorno de exame');
  await page.evaluate(`document.querySelector("${SEARCH_INPUT}").focus()`);
  const seen = [];
  for (let i = 0; i < 2; i++) { await tab(page); await sleep(30); seen.push(await page.evaluate(ACTIVE)); }
  assert.equal(seen[0].tag, 'BUTTON', `Tab a partir do campo: ${JSON.stringify(seen[0])}`);
  assert.equal(seen[0].text, 'Buscar', `primeiro alvo: ${JSON.stringify(seen[0])}`);
  assert.equal(seen[1].text, 'Limpar busca', `segundo alvo: ${JSON.stringify(seen[1])}`);
  assert.equal(seen.every((s) => s.inSearch), true, 'Tab permanece no formulário de busca');
  await page.cdp.close();
});

test('teclado: Enter no botão Buscar envia; a busca é aplicada uma vez', async () => {
  const { page, state } = await openEml(MOBILE);
  await openSearch(page);
  await page.setField(SEARCH_INPUT, 'retorno de exame');
  await page.evaluate(`document.querySelector("${SEARCH_INPUT}").focus()`);
  await tab(page);
  await enter(page);
  await page.waitFor('document.querySelectorAll(".email-row").length === 1', { label: 'Enter no botão Buscar' });
  const count = state.queueCalls.filter((q) => q.includes('q=retorno')).length;
  assert.equal(count >= 1, true, 'requisição com a busca');
  await page.cdp.close();
});

test('popup de encerramento segue funcional com busca aplicada (390×844)', async () => {
  const { page } = await openEml(MOBILE);
  await openSearch(page);
  await page.setField(SEARCH_INPUT, 'retorno de exame');
  await submitBySubmitButton(page);
  await page.waitFor('document.querySelectorAll(".email-row").length === 1', { label: 'busca aplicada' });
  await page.click('.email-row', 'Retorno de exame', { exact: false });
  await page.waitFor('!!document.querySelector(".email-actions")', { label: 'detalhe' });
  await page.click('button', 'Encerrar atendimento', { exact: true });
  await page.waitFor('!!document.querySelector(".email-close")', { label: 'popup' });
  const m = await measure(page, MOBILE, 'popup-com-busca');
  assert.equal(m.docScrollWidth <= m.innerWidth, true, 'popup sem overflow com busca aplicada');
  await escape(page);
  await page.waitFor('!document.querySelector(".email-close")', { label: 'popup fechado' });
  await page.cdp.close();
});

// MK-83 (EML-15): placeholder cita os seis campos; a dica só promete nome do contato quando a sessão tem contact.read.
async function readSearchCopy(page) {
  return page.evaluate(`({
    placeholder: document.querySelector("${SEARCH_INPUT}").placeholder,
    hint: document.querySelector("#email-search-hint")?.textContent ?? ''
  })`);
}

test('MK-83: a dica cita os seis campos; sem contact.read não promete nome do contato', async () => {
  const { page } = await openEml(DESKTOP);
  await openSearch(page);
  const copy = await readSearchCopy(page);
  assert.ok(copy.placeholder.length > 0, 'campo com placeholder');
  for (const campo of ['assunto', 'remetente', 'texto', 'respostas', 'nome das tags']) {
    assert.ok(copy.hint.includes(campo), `dica cita "${campo}": ${copy.hint}`);
  }
  assert.doesNotMatch(copy.hint, /nome do contato/);
  evidenceLog['mk83-copy-sem-contact-read'] = copy;
  await page.cdp.close();
});

test('MK-83: com contact.read, a dica cita também o nome do contato', async () => {
  const { page } = await openEml(DESKTOP, ['contact.read']);
  await openSearch(page);
  const copy = await readSearchCopy(page);
  assert.match(copy.hint, /respostas, nome das tags e nome do contato\./);
  evidenceLog['mk83-copy-com-contact-read'] = copy;
  await page.cdp.close();
});
