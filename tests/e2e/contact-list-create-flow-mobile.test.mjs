// CTT-01 follow-up: Criar Flow na lista de Contatos em viewport mobile 390×844.
// Fixtures sintéticos isolados pelo harness (Chrome headless + /api/* interceptado). Sem Docker, backend, banco ou rede externa.
// Não altera código de produto. O teste 1 mede o aceite real (a ação precisa estar visível e alcançável em 390×844) e
// registra o defeito se ela estiver oculta. O teste 2 é DIAGNÓSTICO: injeta um override de CSS somente nesta página de teste
// para medir o diálogo em 390×844; não é evidência de aceite da lista.
// Execução: node --test --test-reporter=tap --test-concurrency=1 tests/e2e/contact-list-create-flow-mobile.test.mjs
// Capturas: artifacts/qa/contact-list-create-flow-mobile-20261210/ (somente dados sintéticos).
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
const SHOTS = fileURLToPath(new URL('../../artifacts/qa/contact-list-create-flow-mobile-20261210/', import.meta.url));
const DIALOG = '.related-flow-dialog';
const SEARCH = 'Sintét';
const VIEW = { width: 390, height: 844 };
const C = { A: '00000000-0000-4000-8000-00000000000a', B: '00000000-0000-4000-8000-00000000000b' };

const meFor = (permissions) => ({
  user: { id: 'u-sint-1', name: 'Agente Sintético', profile: { id: 'p-sint-1', name: 'Agente', isMaster: false } },
  conversationView: 'scope',
  org: { id: 'org-sint-1', name: 'Organização Sintética', slug: 'organizacao-sintetica', orgType: 'negocios' },
  permissions,
  features: { simulatedChannel: false },
  scope: { channels: [], queues: [] },
});
const FULL = ['contact.read', 'flow.view', 'flow.create'];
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

function newState(permissions = FULL) {
  return { me: meFor(permissions), store: seedStore(), searchBodies: [], opened: [], configCalls: 0, flowPosts: [], flowResponses: [] };
}

function makeMock(s) {
  return async ({ method, path: p, body }) => {
    if (method === 'GET' && p === '/api/me') return ok(s.me);
    if (method === 'GET' && p === '/api/contact-qualification-options') return ok(OPTIONS);
    if (method === 'GET' && p === '/api/contact-assignment-options') return ok({ items: [] });
    if (method === 'GET' && p === '/api/contact-tags') return ok({ items: [] });
    if (method === 'GET' && p === '/api/companies') return ok({ items: [], count: 0 });
    if (method === 'GET' && p === '/api/flows') return ok({ hasMore: false, items: [] });
    if (method === 'GET' && p === '/api/flows/config') { s.configCalls++; return ok(clone(FLOW_CONFIG)); }
    if (method === 'POST' && p === '/api/flows') {
      s.flowPosts.push(clone(body));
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

async function openContatosMobile(s) {
  const page = await openPage(chrome, makeMock(s));
  await page.cdp.send('Emulation.setDeviceMetricsOverride', { width: VIEW.width, height: VIEW.height, deviceScaleFactor: 1, mobile: true });
  await sleep(100);
  await page.goto(`${dist.url}/`);
  await page.waitFor('[...document.querySelectorAll(".nav")].some((b) => b.textContent.includes("Contatos & Empresas"))', { label: 'menu Contatos' });
  await page.click('.nav', 'Contatos & Empresas', { exact: false });
  await page.waitFor('document.querySelector(\'[aria-label="Busca de contatos"]\')', { label: 'painel de busca' });
  await page.waitFor(`window.innerWidth === ${VIEW.width}`, { label: 'viewport 390 aplicado' });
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

// Ação Criar Flow da linha pelo nome. Retorna o estado de visibilidade medido, sem clicar se estiver oculta.
async function rowFlowState(page, name) {
  return page.evaluate(`(() => {
    const tr = [...document.querySelectorAll('.ct-table tbody tr')].find((r) => r.textContent.includes(${JSON.stringify(name)}));
    const btn = tr && tr.querySelector('button[aria-label^="Criar Flow"]');
    if (!btn) return { found: false };
    const cell = btn.closest('td');
    const r = btn.getBoundingClientRect();
    return {
      found: true, label: btn.getAttribute('aria-label'), disabled: btn.disabled,
      cellDisplay: getComputedStyle(cell).display, btnDisplay: getComputedStyle(btn).display,
      rect: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) },
      inViewport: r.width > 0 && r.height > 0 && r.left >= 0 && r.right <= window.innerWidth && r.top >= 0 && r.bottom <= window.innerHeight,
    };
  })()`);
}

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

const docOverflow = (page) => page.evaluate('({ scrollW: document.documentElement.scrollWidth, clientW: document.documentElement.clientWidth, bodyScrollW: document.body.scrollWidth })');

// Medição do diálogo: caixa, overflow horizontal próprio, título, botões e alcance por rolagem interna.
const dialogMetrics = (page) => page.evaluate(`(() => {
  const d = document.querySelector('${DIALOG}');
  if (!d) return null;
  const r = d.getBoundingClientRect();
  const title = document.querySelector('#related-flow-title');
  const tr = title.getBoundingClientRect();
  const submit = d.querySelector('button.primary');
  const cancel = d.querySelector('.related-flow-actions .ghost');
  const vis = (el) => { if (!el) return false; const b = el.getBoundingClientRect(); return b.width > 0 && b.height > 0 && b.left >= r.left - 1 && b.right <= r.right + 1; };
  return {
    box: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) },
    insideViewport: r.left >= 0 && r.right <= window.innerWidth + 0.5 && r.top >= 0 && r.bottom <= window.innerHeight + 0.5,
    dialogOverflowX: d.scrollWidth - d.clientWidth,
    dialogScrollableY: d.scrollHeight > d.clientHeight,
    titleInViewport: tr.top >= 0 && tr.bottom <= window.innerHeight,
    titleInsideDialog: tr.left >= r.left && tr.right <= r.right,
    submitInsideDialogBox: vis(submit), cancelInsideDialogBox: vis(cancel),
    submitDisabled: submit.disabled, submitText: submit.textContent,
    titleInput: !!d.querySelector('input'),
  };
})()`);

// Leva um elemento para a área visível do diálogo (rolagem interna) e diz se ficou visível dentro dela.
const scrollIntoDialog = (page, selector) => page.evaluate(`(() => {
  const d = document.querySelector('${DIALOG}');
  const el = d.querySelector(${JSON.stringify(selector)});
  el.scrollIntoView({ block: 'center' });
  const dr = d.getBoundingClientRect();
  const b = el.getBoundingClientRect();
  return b.top >= dr.top && b.bottom <= dr.bottom && b.left >= dr.left && b.right <= dr.right && b.top >= 0 && b.bottom <= window.innerHeight;
})()`);

// Rola a linha até a área visível e mede o botão; o clique depois é um clique de mouse real (CDP) nas coordenadas do botão.
async function scrollRowFlowIntoView(page, name) {
  return page.evaluate(`(() => {
    const tr = [...document.querySelectorAll('.ct-table tbody tr')].find((r) => r.textContent.includes(${JSON.stringify(name)}));
    const btn = tr && tr.querySelector('button[aria-label^="Criar Flow"]');
    btn.scrollIntoView({ block: 'center' });
    const r = btn.getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, inViewport: r.left >= 0 && r.right <= window.innerWidth && r.top >= 0 && r.bottom <= window.innerHeight, hitIsButton: !!hit && (hit === btn || btn.contains(hit)), w: r.width, h: r.height, disabled: btn.disabled, label: btn.getAttribute('aria-label') };
  })()`);
}

async function mouseClickAt(page, x, y) {
  await page.cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  await page.cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
  await page.cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
}

// ---- Teste 1: aceite em 390×844 — a ação Criar Flow da linha Bruno é visível, alcançável por rolagem e clicável.
test('CTT-01 mobile 390×844: a ação Criar Flow da linha Bruno está visível, alcançável por rolagem e abre o diálogo', async () => {
  const s = newState();
  const page = await openContatosMobile(s);
  await search(page, s, SEARCH);
  await page.waitFor('document.querySelectorAll(".ct-table tbody tr").length === 2', { label: 'duas linhas' });
  const overflow = await docOverflow(page);
  const before = await rowFlowState(page, 'Bruno Sintético');
  const reach = await scrollRowFlowIntoView(page, 'Bruno Sintético');
  await sleep(150);
  await shot(page, 'lista-390x844-criar-flow-bruno.png');
  await writeFile(path.join(SHOTS, 'medicao-lista-390x844.json'), JSON.stringify({ viewport: VIEW, documentOverflow: overflow, rowFlowBeforeScroll: before, rowFlowAfterScroll: reach }, null, 2));

  assert.equal(overflow.scrollW <= overflow.clientW, true, 'sem overflow horizontal do documento em 390 px');
  assert.equal(before.found, true, 'botão Criar Flow existe na linha de Bruno');
  assert.notEqual(before.cellDisplay, 'none', 'coluna Ações não oculta em 390 px');
  assert.equal(before.btnDisplay !== 'none', true, 'botão não oculto');
  assert.equal(reach.disabled, false, 'botão habilitado com as permissões');
  assert.equal(reach.inViewport, true, 'botão dentro da viewport após rolagem');
  assert.equal(reach.hitIsButton, true, 'no centro do botão o alvo de clique é o próprio botão');

  await mouseClickAt(page, reach.x, reach.y);
  await page.waitFor(`!!document.querySelector('${DIALOG} select')`, { label: 'diálogo aberto por clique' });
  const dialogText = await page.evaluate(`document.querySelector('${DIALOG}').textContent`);
  assert.ok(dialogText.includes('O flow será vinculado a Bruno Sintético'), 'diálogo nomeia Bruno');
  assert.deepEqual(s.opened, [], 'cadastro completo não aberto');
  await page.waitFor(`document.querySelectorAll('${DIALOG}').length === 1`, { label: 'um diálogo' });
  // Fecha sem enviar para o teste 2 começar limpo.
  await pressKey(page, 'Escape', 'Escape', 27);
  await page.waitFor(`!document.querySelector('${DIALOG}')`, { label: 'Escape fecha' });
  assert.equal(s.flowPosts.length, 0, 'nenhum envio neste cenário');
});

// ---- Teste 2: diálogo em 390×844 (caminho real), Escape com foco de retorno, e segundo cenário com um único POST.
test('CTT-01 mobile 390×844: diálogo cabe na viewport, Escape devolve o foco e o envio único usa o ID correto', async () => {
  const s = newState();
  const page = await openContatosMobile(s);
  await search(page, s, SEARCH);
  const bruno = await scrollRowFlowIntoView(page, 'Bruno Sintético');
  await mouseClickAt(page, bruno.x, bruno.y);
  await page.waitFor(`!!document.querySelector('${DIALOG} select')`, { label: 'modelos carregados' });
  assert.equal(s.configCalls, 1, 'modelos pedidos uma vez');

  const m = await dialogMetrics(page);
  const overflow = await docOverflow(page);
  await shot(page, 'dialogo-390x844.png');
  await writeFile(path.join(SHOTS, 'medicao-dialogo-390x844.json'), JSON.stringify({ viewport: VIEW, documentOverflow: overflow, dialog: m }, null, 2));

  assert.equal(overflow.scrollW <= overflow.clientW, true, 'sem overflow do documento com diálogo aberto');
  assert.equal(m.insideViewport, true, 'diálogo dentro da viewport');
  assert.equal(m.dialogOverflowX <= 1, true, 'sem overflow horizontal interno do diálogo');
  assert.equal(m.titleInViewport, true, 'título visível');
  assert.equal(m.titleInsideDialog, true, 'título dentro da caixa do diálogo');
  assert.equal(m.titleInput, true, 'campo de título presente');
  assert.equal(m.cancelInsideDialogBox, true, 'Cancelar dentro da caixa');
  assert.equal(await scrollIntoDialog(page, 'button.primary'), true, 'botão Criar flow alcançável dentro do diálogo');

  await pressKey(page, 'Escape', 'Escape', 27);
  await page.waitFor(`!document.querySelector('${DIALOG}')`, { label: 'Escape fecha o diálogo' });
  assert.equal(s.flowPosts.length, 0, 'Escape não envia');
  const focus = await page.evaluate(`(() => { const el = document.activeElement; const tr = el && el.closest('tr'); return { label: el && el.getAttribute('aria-label'), row: tr ? tr.textContent : null }; })()`);
  assert.equal(focus.label, 'Criar Flow', 'foco voltou ao botão Criar Flow');
  assert.ok(focus.row.includes('Bruno Sintético'), 'foco na linha de Bruno');

  // Segundo cenário: Ana, um único POST com o ID de Ana.
  const target = await scrollRowFlowIntoView(page, 'Ana Sintética');
  await mouseClickAt(page, target.x, target.y);
  await page.waitFor(`!!document.querySelector('${DIALOG} select')`, { label: 'modelos carregados (Ana)' });
  await page.setField(`${DIALOG} input`, 'Retorno mobile', { within: DIALOG });
  await page.click('button', 'Criar flow', { within: '.related-flow-form' });
  await page.waitFor(`!document.querySelector('${DIALOG}')`, { label: 'diálogo fechado após envio' });
  await sleep(200);
  assert.deepEqual(s.flowPosts, [{ kind: 'opportunity', definitionId: 'def-opp-1', title: 'Retorno mobile', contactId: C.A }], 'um único POST com o ID de Ana');
  assert.deepEqual(s.opened, [], 'nenhum cadastro completo aberto');
});
