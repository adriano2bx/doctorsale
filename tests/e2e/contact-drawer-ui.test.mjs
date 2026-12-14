// Teste de UI do drawer de cadastro de Contatos (CTT-08/CTT-26) contra o mockup v2.6.1:
// drawer de 840 px sobre a lista em 1440×900, tela cheia em 390×844, Escape, Cancelar, clique no
// interação da lista, navegação Lista/Cards e ausência de gravação acidental. Fixtures sintéticos; sem backend,
// banco ou rede externa. Pré-requisito: frontend/dist construído ("npm run build" em frontend/).
// Se CONTACT_DRAWER_EVIDENCE_DIR estiver definido, grava as capturas PNG nessa pasta.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { assertDistBuilt, launchChrome, openPage, serveDist } from './ui-harness.mjs';

const EVIDENCE = process.env.CONTACT_DRAWER_EVIDENCE_DIR ?? null;
const ok = (json) => ({ status: 200, json });
const fail = (status, message) => ({ status, json: { error: { code: 'fixture_error', message } } });

const ME = {
  user: { id: 'u-sint-1', name: 'Agente Sintético', profile: { id: 'p-sint-1', name: 'Agente', isMaster: false } },
  conversationView: 'scope',
  org: { id: 'org-sint-1', name: 'Clínica Sintética', slug: 'clinica-sintetica', orgType: 'saude' },
  permissions: ['contact.read', 'contact.write', 'contact.sensitive.read'],
  features: { simulatedChannel: false },
  scope: { channels: [], queues: [] },
};
const C = { A: '00000000-0000-4000-8000-00000000000a', B: '00000000-0000-4000-8000-00000000000b' };
const option = (id, kind, name) => ({ id, kind, name, systemCode: null, isDefault: true, active: true, sortOrder: 1, used: false });
const OPTIONS = {
  items: {
    status: [option('st1', 'status', 'Ativo')],
    origin: [option('or1', 'origin', 'Indicação')],
    relationship: [option('rl1', 'relationship', 'Cliente potencial')],
    category: [option('ct1', 'category', 'Contato frio')],
  },
  defaults: { status: 'Ativo', relationship: 'Cliente potencial', category: 'Contato frio' },
};
const card = (id, fullName) => ({
  id, fullName, phone: '(00) 90000-0001', email: null, emailType: 'Individual', birthDate: null, accountManager: null,
  status: 'Ativo', origin: null, relationship: 'Cliente potencial', category: 'Contato frio', firstContact: false, firstContactAt: null,
  marketingConsent: { status: 'not_recorded', channel: null, recordedAt: null },
  cpf: '00000000001', convenio: null, plano: null, observations: null, sensitiveHidden: false, health: { sex: null, age: null },
  contactTags: [], contactTagsHidden: false,
  professionalTags: [], professionalTagsHidden: false,
  professional: { activity: null, companyId: null, companyName: null, jobTitle: null, workMobile: null, workPhone: null, workEmail: null },
  socialProfiles: { whatsapp: null, linkedin: 'https://www.linkedin.com/in/perfil-sintetico', facebook: null, instagram: null, telegram: null, tiktok: null },
});

function newState() {
  return {
    patches: [], posts: [], professionalTags: [], filterByName: false,
    documentTypes: [{ id: 'doc-type-synthetic', ownerType: 'contact', name: 'Termo sintético', active: true }],
    cards: { [C.A]: card(C.A, 'Ana Sintética'), [C.B]: card(C.B, 'Bruno Sintético') },
  };
}

function makeMock(s) {
  return async ({ method, path: p, body }) => {
    if (method === 'GET' && p === '/api/me') return ok(ME);
    if (method === 'GET' && p === '/api/document-types') return ok({ items: s.documentTypes });
    if (method === 'GET' && /^\/api\/(?:contacts|companies)\/[^/]+\/documents$/.test(p)) return ok({ items: [] });
    if (method === 'GET' && /^\/api\/contacts\/[^/]+\/photo$/.test(p)) return fail(404, 'Foto não cadastrada');
    if (method === 'POST' && p === '/api/document-types') { const item = { id: 'doc-type-added', ownerType: body.ownerType, name: body.name, active: true }; s.documentTypes.push(item); s.posts.push({ method, path: p, body }); return { status: 201, json: item }; }
    if (method === 'GET' && p === '/api/contact-qualification-options') return ok(OPTIONS);
    // Busca é POST /api/contacts/search com JSON no corpo; não é gravação e não entra em s.posts.
    if (method === 'POST' && p === '/api/contacts/search') {
      // Por padrão devolve todos os sintéticos; com filterByName, filtra pelo termo `q` do corpo como o servidor faz por nome.
      const term = s.filterByName ? String(body?.q ?? '').toLowerCase() : '';
      const ids = [C.A, C.B].filter((id) => !term || s.cards[id].fullName.toLowerCase().includes(term));
      return ok({ items: ids.map((id) => ({ id, fullName: s.cards[id].fullName, phoneMasked: '(00) 9****-0001', status: 'Ativo', firstContact: false, firstContactAt: null, accountManagerName: null })), nextCursor: null });
    }
    const single = p.match(/^\/api\/contacts\/([^/]+)$/);
    if (single && method === 'GET') return ok(s.cards[single[1]]);
    if (single && method === 'PATCH') {
      s.patches.push(body);
      const cur = s.cards[single[1]];
      const next = { ...cur, fullName: body.fullName ?? cur.fullName, socialProfiles: { ...cur.socialProfiles, ...Object.fromEntries(['whatsapp','linkedin','facebook','instagram','telegram','tiktok'].filter(k => Object.hasOwn(body, k)).map(k => [k, body[k]])) } };
      s.cards[single[1]] = next;
      return ok(next);
    }
    const sub = p.match(/^\/api\/contacts\/[^/]+\/(.+)$/);
    if (sub && method === 'GET') {
      switch (sub[1]) {
        case 'status-history':
        case 'first-contact-history':
        case 'marketing-consent/history':
        case 'change-history':
        case 'activities':
          return ok({ items: [] });
        case 'timeline':
          return ok({ items: [], unavailableSources: [] });
        default: return undefined;
      }
    }
    if (method === 'GET' && p === '/api/contact-assignment-options') return ok({ items: [] });
    if (method === 'GET' && p === '/api/contact-tags') return ok({ items: [] });
    if (method === 'GET' && p === '/api/professional-tags') return ok({ items: s.professionalTags.filter(t=>t.active) });
    const professional = p.match(/^\/api\/contacts\/([^/]+)\/professional-tags$/);
    if (professional && method === 'PUT') { const next=body.tagIds.map(id=>s.professionalTags.find(t=>t.id===id)).filter(Boolean);s.cards[professional[1]].professionalTags=next;s.posts.push({method,path:p,body});return ok({items:next}); }
    if (method === 'GET' && p === '/api/companies') return ok({ items: [], count: 0 });
    if (method === 'GET' && /^\/api\/companies\/[^/]+\/timeline$/.test(p)) return ok({ items: [], hasMore: false, nextCursor: null });
    if (method === 'POST' || method === 'PUT' || method === 'PATCH' || method === 'DELETE') {
      s.posts.push({ method, path: p, body });
      return fail(500, 'Gravação inesperada neste teste');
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

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitUntil(fn, label, timeout = 8000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) { if (await fn()) return; await sleep(50); }
  throw new Error(`Tempo esgotado aguardando: ${label}`);
}

async function openContatos(s, { width, height }) {
  const page = await openPage(chrome, makeMock(s));
  await page.cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 700 });
  await page.goto(`${dist.url}/`);
  await page.waitFor('[...document.querySelectorAll(".nav")].some((b) => b.textContent.includes("Contatos & Empresas"))', { label: 'menu Contatos' });
  await page.click('.nav', 'Contatos & Empresas', { exact: false });
  await page.waitFor('document.querySelector(\'[aria-label="Busca de contatos"]\')', { label: 'painel de busca' });
  return page;
}

async function searchFor(page, name) {
  await page.setField('input[aria-label="Buscar contato"]', name.slice(0, 3));
  await page.waitFor(`[...document.querySelectorAll(".item-main")].some((b) => b.textContent.includes(${JSON.stringify(name)}))`, { label: `resultado ${name}` });
}

async function openCard(page, name) {
  await searchFor(page, name);
  await page.click('.item-main', name, { exact: false });
  await page.waitFor(`document.querySelector(".contact-drawer-title h2")?.textContent === ${JSON.stringify(name)} && !!document.querySelector(".card-view")`, { label: `cartão ${name}` });
}

// A entrada do drawer anima 200 ms (translateX); medir só depois do fim da animação.
const drawerMetrics = async (page) => { await sleep(400); return page.evaluate(`(() => {
  const d = document.querySelector('.contact-drawer');
  const o = document.querySelector('.contact-drawer-overlay');
  const r = d ? d.getBoundingClientRect() : null;
  return {
    open: !!d,
    overlay: !!o,
    listInert: !!document.querySelector('.pnl')?.inert,
    listHitsRow: (() => { const b = [...document.querySelectorAll('.item-main')][0]; if (!b) return false; const r = b.getBoundingClientRect(); const hit = document.elementFromPoint(r.left + 4, r.top + r.height / 2); return !!hit && b.closest('.pnl').contains(hit); })(),
    width: r ? Math.round(r.width) : null,
    right: r ? Math.round(r.right) : null,
    left: r ? Math.round(r.left) : null,
    viewportW: window.innerWidth,
    scrollW: document.documentElement.scrollWidth,
    clientW: document.documentElement.clientWidth,
    dialogLabel: d ? d.getAttribute('aria-labelledby') : null,
    closeLabel: document.querySelector('.contact-drawer-x')?.getAttribute('aria-label') ?? null,
    footerButtons: [...document.querySelectorAll('.contact-drawer-f button')].map((b) => ({ text: b.textContent.trim(), disabled: b.disabled })),
  };
})()`); };

async function shot(page, name) {
  if (!EVIDENCE) return;
  await sleep(400); // espera a animação de entrada do drawer terminar
  await mkdir(EVIDENCE, { recursive: true });
  const { data } = await page.cdp.send('Page.captureScreenshot', { format: 'png' });
  await writeFile(path.join(EVIDENCE, name), Buffer.from(data, 'base64'));
}

test('desktop 1440×900: drawer de 840 px sobre a lista, Lista/Cards, X, Escape, Cancelar e troca de contato', async () => {
  const s = newState();
  const page = await openContatos(s, { width: 1440, height: 900 });
  await shot(page, '01-lista-1440.png');
  await openCard(page, 'Ana Sintética');
  const m = await drawerMetrics(page);
  assert.equal(m.open, true);
  assert.equal(m.overlay, false, 'sem véu/overlay sobre a lista (mockup v2.6.1)');
  assert.equal(m.listInert, false, 'lista continua interativa com o drawer aberto');
  assert.equal(m.listHitsRow, true, 'elemento sob a linha da lista é a própria lista, não um overlay');
  assert.equal(m.width, 840, 'largura de 840 px, como no mockup');
  assert.equal(m.right, m.viewportW, 'drawer ancorado à direita');
  assert.equal(m.dialogLabel, 'contact-drawer-title');
  assert.equal(m.closeLabel, 'Fechar cadastro');
  assert.equal(m.scrollW <= m.clientW, true, 'sem overflow horizontal em 1440');
  assert.deepEqual(m.footerButtons.map((b) => b.text), ['Excluir contato', 'Cancelar', 'Editar contato', 'Salvar alterações'], 'rodapé de visualização na ordem do mockup');
  assert.equal(m.footerButtons[3].disabled, true, 'Salvar alterações desabilitado em visualização');
  await shot(page, '02-drawer-visualizacao-1440.png');

  // Lista/Cards: o drawer aberto não quebra a alternância; a lista continua acessível após fechar.
  await page.evaluate(`document.querySelector('.contact-drawer-x').click()`);
  await waitUntil(async () => !(await page.evaluate(`!!document.querySelector('.contact-drawer')`)), 'drawer fechado pelo X');
  await page.click('.ct-view-toggle button', 'Cards');
  await page.waitFor(`document.querySelector('.ct-view-toggle button[aria-pressed="true"]')?.textContent === 'Cards'`, { label: 'modo Cards' });
  await shot(page, '03-cards-1440.png');
  await page.click('.ct-view-toggle button', 'Lista');
  await page.waitFor(`document.querySelector('.ct-view-toggle button[aria-pressed="true"]')?.textContent === 'Lista'`, { label: 'modo Lista' });

  // Escape fecha e não grava.
  await openCard(page, 'Bruno Sintético');
  await page.evaluate(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
  await waitUntil(async () => !(await page.evaluate(`!!document.querySelector('.contact-drawer')`)), 'drawer fechado por Escape');

  // Cancelar (visualização) fecha e não grava.
  await openCard(page, 'Ana Sintética');
  await page.evaluate(`[...document.querySelectorAll('.contact-drawer-f button')].find((b) => b.textContent.trim() === 'Cancelar').click()`);
  await waitUntil(async () => !(await page.evaluate(`!!document.querySelector('.contact-drawer')`)), 'drawer fechado por Cancelar');

  // Clique na lista (fora do drawer) não fecha; clicar em outro contato carrega esse contato no drawer.
  await openCard(page, 'Ana Sintética');
  await page.evaluate(`(() => { const b = [...document.querySelectorAll('.item-main')].find((x) => x.textContent.includes('Bruno Sintético')); b.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); b.click(); })()`);
  await page.waitFor(`document.querySelector('.contact-drawer-title h2')?.textContent === 'Bruno Sintético'`, { label: 'Bruno carregado no drawer' });
  assert.equal(await page.evaluate(`!!document.querySelector('.contact-drawer')`), true, 'clicar na lista não fecha o drawer');
  await shot(page, '06-troca-contato-1440.png');

  assert.deepEqual(s.posts, [], 'nenhuma gravação ou chamada de escrita');
  assert.deepEqual(s.patches, [], 'nenhum PATCH');
  assert.deepEqual(page.pageErrors, [], 'sem exceções não tratadas');
  await page.close();
});

test('ações nativas de contato abrem somente discador e rascunho de e-mail', async () => {
  const s = newState();
  s.cards[C.A].email = 'ana@example.test';
  const page = await openContatos(s, { width: 1440, height: 900 });
  await openCard(page, 'Ana Sintética');
  const actions = await page.evaluate(`({
    phone: document.querySelector('.contact-drawer-actions a[aria-label="Ligar para o contato"]')?.getAttribute('href') ?? null,
    email: document.querySelector('.contact-drawer-actions a[aria-label="Enviar e-mail ao contato"]')?.getAttribute('href') ?? null,
    links: [...document.querySelectorAll('.contact-drawer-actions a')].map((a) => a.textContent.trim()),
    note: document.querySelector('.contact-drawer-unavail')?.textContent ?? ''
  })`);
  assert.equal(actions.phone, 'tel:00900000001');
  assert.equal(actions.email, 'mailto:ana@example.test');
  assert.deepEqual(actions.links, ['Ligar', 'Enviar e-mail']);
  assert.match(actions.note, /não enviam nem iniciam ações automaticamente/);
  assert.deepEqual(s.posts, [], 'abrir o card não inicia ligação nem envia mensagem');
  assert.deepEqual(page.pageErrors, []);
  await page.close();
});

test('ações nativas ficam desabilitadas sem telefone ou e-mail válido', async () => {
  const s = newState();
  s.cards[C.A].phone = '';
  s.cards[C.A].email = 'endereço inválido';
  const page = await openContatos(s, { width: 1440, height: 900 });
  await openCard(page, 'Ana Sintética');
  const state = await page.evaluate(`({
    phoneLink: !!document.querySelector('.contact-drawer-actions a[aria-label="Ligar para o contato"]'),
    emailLink: !!document.querySelector('.contact-drawer-actions a[aria-label="Enviar e-mail ao contato"]'),
    phoneDisabled: [...document.querySelectorAll('.contact-drawer-actions button')].some((b) => b.textContent.trim() === 'Ligar' && b.disabled),
    emailDisabled: [...document.querySelectorAll('.contact-drawer-actions button')].some((b) => b.textContent.trim() === 'Enviar e-mail' && b.disabled)
  })`);
  assert.deepEqual(state, { phoneLink: false, emailLink: false, phoneDisabled: true, emailDisabled: true });
  assert.deepEqual(s.posts, [], 'sem telefone/e-mail válido não dispara ação');
  assert.deepEqual(page.pageErrors, []);
  await page.close();
});

test('edição positiva: Salvar envia um PATCH, mostra o valor salvo e persiste ao reabrir', async () => {
  const s = newState();
  const page = await openContatos(s, { width: 1440, height: 900 });
  await openCard(page, 'Ana Sintética');
  await page.evaluate(`document.querySelector('#s-red')?.scrollIntoView({block:'start'})`);
  await page.waitFor(`!!document.querySelector('#s-red a[href="https://www.linkedin.com/in/perfil-sintetico"]')`, { label: 'link manual na seção de redes sociais' });
  assert.equal(await page.evaluate(`document.querySelector('#s-red a[href="https://www.linkedin.com/in/perfil-sintetico"]')?.textContent === 'Abrir perfil'`), true, 'link manual fica visível no card');
  assert.equal(await page.evaluate(`!document.querySelector('#s-red [data-channel-verified="true"]')`), true, 'link manual não recebe selo de canal validado');
  await shot(page, '09-social-profiles-view-1440.png');
  await page.evaluate(`[...document.querySelectorAll('.contact-drawer-f button')].find((b) => b.textContent.trim() === 'Editar contato').click()`);
  await page.waitFor('!!document.querySelector(".contact-form")', { label: 'formulário de edição' });
  await page.setFieldByLabel('Nome completo', 'Ana Renomeada Sintética', { within: '.contact-form' });
  await page.setFieldByLabel('Instagram', 'https://www.instagram.com/perfil_sintetico', { within: '.contact-form' });
  await page.evaluate(`[...document.querySelectorAll('.contact-form fieldset')].find((f) => f.textContent.includes('Links sociais'))?.scrollIntoView({block:'center'})`);
  await shot(page, '10-social-profiles-edit-1440.png');
  await page.evaluate(`[...document.querySelectorAll('.contact-drawer-f button')].find((b) => b.textContent.trim() === 'Salvar alterações').click()`);
  await page.waitFor(`document.querySelector('.contact-drawer-title h2')?.textContent === 'Ana Renomeada Sintética' && !document.querySelector('.contact-form')`, { label: 'valor salvo exibido' });
  assert.equal(s.patches.length, 1, 'exatamente um PATCH');
  assert.equal(s.patches[0].fullName, 'Ana Renomeada Sintética', 'PATCH com o nome editado');
  assert.equal(s.patches[0].instagram, 'https://www.instagram.com/perfil_sintetico', 'PATCH inclui link manual');
  assert.equal(s.posts.length, 0, 'nenhuma outra escrita');
  await page.evaluate(`document.querySelector('.contact-drawer-x').click()`);
  await waitUntil(async () => !(await page.evaluate(`!!document.querySelector('.contact-drawer')`)), 'drawer fechado após gravar');
  // A busca é refeita após a gravação: a lista mostra o nome salvo e o nome antigo sai.
  await page.waitFor(`[...document.querySelectorAll('.item-main')].some((b) => b.textContent.includes('Ana Renomeada Sintética')) && ![...document.querySelectorAll('.item-main')].some((b) => b.textContent.includes('Ana Sintética'))`, { label: 'lista com nome salvo' });
  await page.click('.item-main', 'Ana Renomeada Sintética', { exact: false });
  await page.waitFor(`document.querySelector('.contact-drawer-title h2')?.textContent === 'Ana Renomeada Sintética'`, { label: 'valor persistido ao reabrir' });
  assert.equal(s.patches.length, 1, 'reabrir não grava de novo');
  assert.deepEqual(page.pageErrors, [], 'sem exceções não tratadas');
  await page.close();
});

test('gravação com nome que continua no filtro: a linha mostra o nome salvo e abre o estado salvo', async () => {
  const s = newState();
  s.filterByName = true;
  const page = await openContatos(s, { width: 1440, height: 900 });
  await searchFor(page, 'Ana Sintética');
  await page.click('.item-main', 'Ana Sintética', { exact: false });
  await page.waitFor(`document.querySelector('.contact-drawer-title h2')?.textContent === 'Ana Sintética'`, { label: 'cadastro aberto' });
  await page.evaluate(`[...document.querySelectorAll('.contact-drawer-f button')].find((b) => b.textContent.trim() === 'Editar contato').click()`);
  await page.waitFor('!!document.querySelector(".contact-form")', { label: 'formulário de edição' });
  await page.setFieldByLabel('Nome completo', 'Ana Renomeada Sintética', { within: '.contact-form' });
  await page.evaluate(`[...document.querySelectorAll('.contact-drawer-f button')].find((b) => b.textContent.trim() === 'Salvar alterações').click()`);
  await page.waitFor(`document.querySelector('.contact-drawer-title h2')?.textContent === 'Ana Renomeada Sintética' && !document.querySelector('.contact-form')`, { label: 'valor salvo exibido' });
  await page.waitFor(`[...document.querySelectorAll('.item-main')].some((b) => b.textContent.includes('Ana Renomeada Sintética'))`, { label: 'linha com nome salvo' });
  assert.equal(await page.evaluate(`[...document.querySelectorAll('.item-main')].filter((b) => b.textContent.includes('Ana')).length`), 1, 'uma única linha para o contato');
  assert.equal(await page.evaluate(`!!document.querySelector('.item-main[aria-current="true"]') && document.querySelector('.item-main[aria-current="true"]').textContent.includes('Ana Renomeada Sintética')`), true, 'linha selecionada é o contato salvo');
  await page.evaluate(`document.querySelector('.contact-drawer-x').click()`);
  await waitUntil(async () => !(await page.evaluate(`!!document.querySelector('.contact-drawer')`)), 'drawer fechado');
  await page.click('.item-main', 'Ana Renomeada Sintética', { exact: false });
  await page.waitFor(`document.querySelector('.contact-drawer-title h2')?.textContent === 'Ana Renomeada Sintética'`, { label: 'reabrir com estado salvo' });
  assert.equal(s.patches.length, 1, 'exatamente um PATCH');
  assert.equal(s.patches[0].fullName, 'Ana Renomeada Sintética');
  assert.deepEqual(s.posts, []);
  await shot(page, '07-renomeado-continua-no-filtro-1440.png');
  assert.deepEqual(page.pageErrors, [], 'sem exceções não tratadas');
  await page.close();
});

test('gravação com nome que sai do filtro: a linha é removida e o cadastro continua aberto', async () => {
  const s = newState();
  s.filterByName = true;
  const page = await openContatos(s, { width: 1440, height: 900 });
  await searchFor(page, 'Ana Sintética');
  await page.click('.item-main', 'Ana Sintética', { exact: false });
  await page.waitFor(`document.querySelector('.contact-drawer-title h2')?.textContent === 'Ana Sintética'`, { label: 'cadastro aberto' });
  await page.evaluate(`[...document.querySelectorAll('.contact-drawer-f button')].find((b) => b.textContent.trim() === 'Editar contato').click()`);
  await page.waitFor('!!document.querySelector(".contact-form")', { label: 'formulário de edição' });
  await page.setFieldByLabel('Nome completo', 'Carla Sintética', { within: '.contact-form' });
  await page.evaluate(`[...document.querySelectorAll('.contact-drawer-f button')].find((b) => b.textContent.trim() === 'Salvar alterações').click()`);
  await page.waitFor(`document.querySelector('.contact-drawer-title h2')?.textContent === 'Carla Sintética' && !document.querySelector('.contact-form')`, { label: 'valor salvo exibido' });
  await page.waitFor(`document.querySelector('.pnl').textContent.includes('Nenhum contato encontrado.')`, { label: 'linha removida pelo filtro' });
  assert.equal(await page.evaluate(`document.querySelectorAll('.item-main').length`), 0, 'nenhuma linha para o nome que saiu do filtro');
  assert.equal(await page.evaluate(`!!document.querySelector('.contact-drawer')`), true, 'o cadastro salvo continua aberto');
  assert.equal(s.patches.length, 1, 'exatamente um PATCH');
  await shot(page, '08-renomeado-sai-do-filtro-1440.png');
  assert.deepEqual(page.pageErrors, [], 'sem exceções não tratadas');
  await page.close();
});

test('edição: Cancelar na edição volta à visualização sem fechar o drawer nem gravar', async () => {
  const s = newState();
  const page = await openContatos(s, { width: 1440, height: 900 });
  await openCard(page, 'Ana Sintética');
  await page.evaluate(`[...document.querySelectorAll('.contact-drawer-f button')].find((b) => b.textContent.trim() === 'Editar contato').click()`);
  await page.waitFor('!!document.querySelector(".contact-form")', { label: 'formulário de edição' });
  await page.setFieldByLabel('Nome completo', 'Ana Rascunho', { within: '.contact-form' });
  await page.evaluate(`[...document.querySelectorAll('.contact-drawer-f button')].find((b) => b.textContent.trim() === 'Cancelar').click()`);
  await page.waitFor('!!document.querySelector(".card-view") && !document.querySelector(".contact-form")', { label: 'voltou à visualização' });
  await page.waitFor('[...document.querySelectorAll(".contact-drawer-f button")].some((b) => b.textContent.trim() === "Editar contato")', { label: 'rodapé de visualização' });
  assert.equal(await page.evaluate(`!!document.querySelector('.contact-drawer')`), true, 'Cancelar na edição mantém o drawer aberto');
  assert.deepEqual(s.patches, []);
  await page.close();
});

test('390×844: drawer ocupa a largura da tela, sem overflow horizontal, e fecha por X', async () => {
  const s = newState();
  const page = await openContatos(s, { width: 390, height: 844 });
  await shot(page, '04-lista-390.png');
  await openCard(page, 'Ana Sintética');
  const m = await drawerMetrics(page);
  assert.equal(m.open, true);
  assert.equal(m.width, 390, 'drawer ocupa 100% da largura em 390 px');
  assert.equal(m.left, 0);
  assert.ok(m.scrollW <= m.clientW, `sem overflow horizontal em 390 (scrollWidth ${m.scrollW} > clientWidth ${m.clientW})`);
  await shot(page, '05-drawer-visualizacao-390.png');
  await page.evaluate(`document.querySelector('.contact-drawer-x').click()`);
  await waitUntil(async () => !(await page.evaluate(`!!document.querySelector('.contact-drawer')`)), 'drawer fechado no móvel');
  const after = await drawerMetrics(page);
  assert.ok(after.scrollW <= after.clientW, 'sem overflow horizontal após fechar em 390');
  assert.deepEqual(s.posts, []);
  await page.close();
});

test('seção Documentos carrega o catálogo e oferece upload protegido', async () => {
  const s = newState();
  const page = await openContatos(s, { width: 1440, height: 900 });
  await openCard(page, 'Ana Sintética');
  await page.click('.contact-secnav button', 'Documentos');
  await page.waitFor('!!document.querySelector("#s-doc .crm-documents-upload")', { label: 'formulário de documentos' });
  assert.equal(await page.evaluate('document.querySelector("#s-doc input[type=file]")?.accept.includes("application/pdf")'), true);
  assert.equal(await page.evaluate('document.querySelector("#s-doc select")?.options.length === 1'), true);
  assert.ok(page.requests.some(r => r.method === 'GET' && r.path === '/api/document-types' && r.query === '?ownerType=contact'));
  assert.ok(page.requests.some(r => r.method === 'GET' && r.path === `/api/contacts/${C.A}/documents`));
  assert.deepEqual(page.pageErrors, []);
  assert.deepEqual(s.posts, []);
  await page.close();
});

test('adiciona um tipo de documento configurável pela organização', async () => {
  const s = newState();
  const page = await openContatos(s, { width: 1440, height: 900 });
  await openCard(page, 'Ana Sintética');
  await page.click('.contact-secnav button', 'Documentos');
  await page.waitFor('!!document.querySelector("#s-doc .crm-doc-type-form")', { label: 'formulário de tipos' });
  await page.setFieldByLabel('Novo tipo de documento', 'Autorização sintética');
  await page.click('.crm-doc-type-form button', 'Adicionar tipo');
  await page.waitFor('document.querySelector("#s-doc select")?.textContent.includes("Autorização sintética")', { label: 'tipo adicionado ao catálogo' });
  assert.deepEqual(s.posts, [{ method: 'POST', path: '/api/document-types', body: { ownerType: 'contact', name: 'Autorização sintética' } }]);
  assert.deepEqual(page.pageErrors, []);
  await page.close();
});

test('cabeçalho do contato oferece foto privada manual sem sincronização de canal', async () => {
  const s = newState();
  const page = await openContatos(s, { width: 1440, height: 900 });
  await openCard(page, 'Ana Sintética');
  await page.waitFor(`[...document.querySelectorAll('.contact-photo-actions button')].some((b) => b.textContent.trim() === 'Adicionar foto')`, { label: 'ação manual de foto' });
  const input = await page.evaluate(`({accept:document.querySelector('.contact-photo-control input[type=file]')?.accept,hasRemoteImage:!!document.querySelector('.contact-photo-control img')})`);
  assert.equal(input.accept, 'image/png,image/jpeg,image/webp');
  assert.equal(input.hasRemoteImage, false);
  assert.deepEqual(s.posts, []);
  assert.deepEqual(page.pageErrors, []);
  await page.close();
});

test('CTT-28: associa tag profissional roxa no bloco Profissional', async () => {
  const s=newState();s.professionalTags=[{id:'pt-synthetic',name:'Médica QA',color:'#7c3aed',active:true}];
  const page=await openContatos(s,{width:1440,height:900});await openCard(page,'Ana Sintética');
  await page.click('.contact-secnav button','Profissional');
  await page.waitFor('!!document.querySelector("#s-pro .professional-tags")',{label:'seção de tags profissionais'});
  await page.waitFor('[...document.querySelectorAll("#s-pro .professional-tags button")].some((b)=>b.textContent.trim()==="Incluir Tag Profissional")',{label:'ação para editar tags profissionais'});
  await page.click('#s-pro .professional-tags button','Incluir Tag Profissional');
  await page.waitFor('!!document.querySelector("#s-pro .professional-tag-picker")',{label:'seletor de tags profissionais'});
  await page.click('#s-pro .professional-tag-picker label','Médica QA');
  await page.click('#s-pro .professional-tag-picker button','Salvar tags');
  await page.waitFor('document.querySelector("#s-pro .professional-tag")?.textContent.includes("Médica QA")',{label:'tag profissional aplicada'});
  assert.ok(s.posts.some(x=>x.method==='PUT'&&x.path===`/api/contacts/${C.A}/professional-tags`&&x.body.tagIds.includes('pt-synthetic')));
  assert.equal(await page.evaluate('getComputedStyle(document.querySelector("#s-pro .professional-tag")).color'), 'rgb(91, 33, 182)');
  assert.deepEqual(page.pageErrors,[]);await page.close();
});
