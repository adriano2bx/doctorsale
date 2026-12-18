// Refinamentos de layout do shell (PR #8): rótulo flutuante x rolagem do menu, item ativo inteiro na faixa horizontal,
// ícone do título alinhado ao h1 em ≤760 px e selos de Configurações com zoom de texto.
// Fixtures sintéticas; sem backend. Pré-requisito: frontend/dist construído ("npm run build" em frontend/)
// ou FRONTEND_DIST_DIR apontando para uma build. Capturas opcionais: UI_SHOTS_DIR=<pasta>.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { assertDistBuilt, launchChrome, openPage, serveDist } from './ui-harness.mjs';

const PERMS = ['access.view', 'org.view', 'contact.read', 'conv.view', 'lst.view', 'dsp.view', 'flow.view', 'flow.task.manage', 'products.view'];
const me = {
  user: { id: 'u-sint-layout', name: 'Pessoa Sintética', profile: { id: 'p-sint-layout', name: 'Perfil sintético', isMaster: false } },
  conversationView: 'scope',
  org: { id: 'org-sint-layout', name: 'Org Sintética', slug: 'org-sintetica', orgType: 'saude' },
  permissions: PERMS,
  features: { simulatedChannel: false },
  scope: { channels: [{ id: 'ch-sint', name: 'Canal sintético' }], queues: [{ id: 'q-sint', name: 'Fila sintética', channelId: 'ch-sint' }] },
};
const mock = async ({ method, path: p }) => {
  if (method !== 'GET') return { status: 200, json: {} };
  if (p === '/api/me') return { status: 200, json: me };
  if (p === '/api/company') return { status: 200, json: { id: 'org-sint-layout', name: 'Org Sintética', orgType: 'saude', orgTypeLabel: 'Saúde', orgTypeEditable: false } };
  if (p === '/api/contact-qualification-options') return { status: 200, json: { items: { status: [], origin: [], relationship: [], category: [] }, defaults: { status: '', relationship: '', category: '' } } };
  return { status: 200, json: { items: [], hasMore: false, nextCursor: null, count: 0, unreadCount: 0 } };
};

const SHOTS = process.env.UI_SHOTS_DIR;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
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

async function openAt(width, height = 900) {
  const page = await openPage(chrome, mock);
  await page.cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 600 });
  await page.cdp.send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await page.goto(`${dist.url}/`);
  await page.waitFor('document.querySelectorAll(".nav-list .nav").length > 5', { label: 'menu' });
  await sleep(300);
  return page;
}
async function shot(page, name) {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  const r = await page.cdp.send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(SHOTS, `${name}.png`), Buffer.from(r.data, 'base64'));
}
async function openModule(page, label) {
  const ok = await page.evaluate(`(() => { const b=[...document.querySelectorAll('.nav-list .nav')].find(x=>(x.getAttribute('aria-label')||'').startsWith(${JSON.stringify(label)})); b?.click(); return !!b; })()`);
  assert.ok(ok, `item ${label} no menu`);
  await page.waitFor(`document.querySelector('.nav.active')?.getAttribute('aria-label')?.startsWith(${JSON.stringify(label)})`, { label: `módulo ${label} ativo` });
  await sleep(500);
}
const tab = async (page) => {
  await page.cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
  await page.cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
  await sleep(150);
};

test('1440 px recolhido: rolar a lista do menu fecha o rótulo flutuante; Esc e foco continuam como antes', async () => {
  const page = await openAt(1440, 300);
  try {
    await page.evaluate(`document.querySelector('.sb-tog')?.focus()`);
    for (let i = 0; i < 4; i++) await tab(page);
    const before = await page.evaluate(`(() => { const a=document.activeElement; const t=document.querySelector('.sb-tip'); const ar=a.getBoundingClientRect(); const tr=t?.getBoundingClientRect(); const list=document.querySelector('.nav-list');
      return { tip: t?.textContent ?? null, aligned: !!tr && Math.abs((tr.top+tr.height/2)-(ar.top+ar.height/2)) <= 1, scrollable: list.scrollHeight > list.clientHeight }; })()`);
    assert.ok(before.scrollable, 'lista do menu rolável em 300 px de altura');
    assert.ok(before.tip, 'rótulo aparece ao focar pelo teclado');
    assert.ok(before.aligned, 'rótulo alinhado ao item focado antes da rolagem');
    await page.evaluate(`document.querySelector('.nav-list').scrollTop = 60; true`);
    await sleep(200);
    const after = await page.evaluate(`({ tip: document.querySelector('.sb-tip')?.textContent ?? null, focusInList: document.querySelector('.nav-list').contains(document.activeElement) })`);
    assert.equal(after.tip, null, 'rótulo fechado depois de rolar a lista (não fica desalinhado)');
    assert.ok(after.focusInList, 'o foco continua no item do menu');
    await shot(page, 'sidebar-1440x300-after-scroll');
    await tab(page);
    assert.ok(await page.evaluate(`!!document.querySelector('.sb-tip')`), 'novo foco volta a mostrar o rótulo');
  } finally { await page.close(); }
});

for (const width of [320, 390, 760]) {
  test(`faixa horizontal ${width} px: item ativo inteiro visível, marca "D" presente, sem rolagem global`, async () => {
    const page = await openAt(width);
    try {
      for (const label of ['Conversas', 'Configurações']) {
        await openModule(page, label);
        const s = await page.evaluate(`(() => { const de=document.documentElement; const list=document.querySelector('.nav-list'); const act=document.querySelector('.nav.active'); const lr=list.getBoundingClientRect(); const ar=act.getBoundingClientRect(); const vis=(e)=>!!e && getComputedStyle(e).display!=='none' && e.getBoundingClientRect().width>0;
          return { overflow: de.scrollWidth > de.clientWidth, inside: ar.left >= lr.left - 1 && ar.right <= lr.right + 1, label: act.querySelector('.nav-t')?.textContent.trim(), labelVisible: vis(act.querySelector('.nav-t')), logo: vis(document.querySelector('.sb .logo')), brand: vis(document.querySelector('.sb .brand')), current: act.getAttribute('aria-current'), tip: !!document.querySelector('.sb-tip') }; })()`);
        assert.equal(s.overflow, false, `${width}px/${label}: sem rolagem horizontal do documento`);
        assert.equal(s.inside, true, `${width}px/${label}: item ativo inteiro na área visível da faixa`);
        assert.equal(s.labelVisible, true, `${width}px/${label}: rótulo do item visível`);
        assert.equal(s.current, 'page', `${width}px/${label}: aria-current preservado`);
        assert.equal(s.logo, true, `${width}px: marca "D" visível`);
        assert.equal(s.brand, width > 420, `${width}px: nome por extenso ${width > 420 ? 'visível' : 'oculto (só a marca)'}`);
        assert.equal(s.tip, false, `${width}px: sem rótulo flutuante na faixa`);
        await shot(page, `strip-${width}-${label === 'Conversas' ? 'conversas' : 'configuracoes'}`);
      }
    } finally { await page.close(); }
  });
}

const HEADERS = [['Configurações', 'Configurações'], ['Produtos', 'Produtos e Serviços'], ['Listas', 'Listas Inteligentes'], ['Flows', 'Flows'], ['Minhas Tarefas', 'Minhas Tarefas']];
for (const width of [320, 390, 760, 1440]) {
  test(`títulos ${width} px: ícone alinhado ao h1 ${width <= 760 ? 'pelo topo, mesmo com a descrição quebrada' : '(desktop sem regressão)'}`, async () => {
    const page = await openAt(width);
    try {
      for (const [label, h1] of HEADERS) {
        await openModule(page, label);
        const m = await page.evaluate(`(() => { const h=[...document.querySelectorAll('main h1')].find(e=>e.textContent.trim()===${JSON.stringify(h1)}); const box=h?.closest('header, .fl-title'); const ic=box?.querySelector('.cfg-page-icon'); if(!h||!ic) return null; const hr=h.getBoundingClientRect(), ir=ic.getBoundingClientRect(); const p=box.querySelector('p'); const pr=p?.getBoundingClientRect();
          return { topDelta: Math.round(ir.top-hr.top), centerDelta: Math.round((ir.top+ir.height/2)-(hr.top+hr.height/2)), pLines: pr ? Math.round(pr.height / parseFloat(getComputedStyle(p).lineHeight || '18')) : 0, overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth }; })()`);
        assert.ok(m, `${width}px/${label}: cabeçalho com ícone e h1`);
        assert.equal(m.overflow, false, `${width}px/${label}: sem rolagem horizontal`);
        if (width <= 760) {
          assert.ok(Math.abs(m.topDelta) <= 8, `${width}px/${label}: topo do ícone acompanha o topo do h1 (Δ=${m.topDelta}px, descrição em ${m.pLines} linha(s))`);
        } else {
          assert.ok(Math.abs(m.centerDelta) <= 14, `${width}px/${label}: alinhamento do desktop preservado (Δcentro=${m.centerDelta}px)`);
        }
      }
      await shot(page, `headers-${width}-tarefas`);
    } finally { await page.close(); }
  });
}

for (const width of [1440, 390]) {
  test(`Configurações ${width} px: selos crescem com zoom de texto 200% sem corte e sem esmagar rótulos`, async () => {
    const page = await openAt(width);
    try {
      await openModule(page, 'Configurações');
      // Zoom só de texto simulado: o Chrome não oferece text-only zoom para fontes em px; dobra-se a fonte calculada de cada elemento do menu.
      const r = await page.evaluate(`(() => { const nav=document.querySelector('.cfg-nav'); const els=[nav, ...nav.querySelectorAll('*')]; const sizes=els.map(e=>parseFloat(getComputedStyle(e).fontSize)); els.forEach((e,i)=>{ e.style.fontSize=(sizes[i]*2)+'px'; });
        const chips=[...nav.querySelectorAll('.cfg-item .cfg-status')]; const clipped=chips.filter(c=>c.scrollHeight>c.clientHeight+1||c.scrollWidth>c.clientWidth+1).map(c=>c.textContent);
        const labels=[...nav.querySelectorAll('.cfg-item .cfg-label')]; // Esmagado: o rótulo ficou mais estreito que o próprio texto sem quebra, limitado a 6em (rótulos curtos não contam).
        const natural=(l)=>{ const m=document.createElement('span'); m.textContent=l.textContent; m.style.cssText='position:absolute;visibility:hidden;white-space:nowrap;font:'+getComputedStyle(l).font; document.body.appendChild(m); const w=m.getBoundingClientRect().width; m.remove(); return w; };
        const squeezed=labels.filter(l=>{ const fs=parseFloat(getComputedStyle(l).fontSize); const w=l.getBoundingClientRect().width; return w + 1 < Math.min(natural(l), 6*fs); }).map(l=>l.textContent);
        const overflowItems=[...nav.querySelectorAll('.cfg-item')].filter(i=>i.scrollWidth>i.clientWidth+1).map(i=>i.querySelector('.cfg-label').textContent);
        // Legenda: nenhum texto passa da borda do menu (antes, o significado virava coluna de uma palavra que vazava sobre o conteúdo).
        const navRight=nav.getBoundingClientRect().right; const legendOut=[...nav.querySelectorAll('.cfg-legend li')].filter(li=>{ const rg=document.createRange(); rg.selectNodeContents(li); return [...rg.getClientRects()].some(rc=>rc.right>navRight+1); }).map(li=>li.textContent.trim().slice(0,30));
        const legendChipsClipped=[...nav.querySelectorAll('.cfg-legend .cfg-status')].filter(c=>c.scrollHeight>c.clientHeight+1||c.scrollWidth>c.clientWidth+1).length;
        return { chips: chips.length, clipped, squeezed, overflowItems, legendOut, legendChipsClipped, docOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth }; })()`);
      assert.ok(r.chips > 10, 'selos presentes');
      assert.deepEqual(r.clipped, [], `${width}px: nenhum selo corta o texto`);
      assert.deepEqual(r.squeezed, [], `${width}px: nenhum rótulo esmagado pelo selo`);
      assert.deepEqual(r.overflowItems, [], `${width}px: nenhum item transborda`);
      assert.deepEqual(r.legendOut, [], `${width}px: legenda contida na largura do menu`);
      assert.equal(r.legendChipsClipped, 0, `${width}px: selos da legenda sem corte`);
      assert.equal(r.docOverflow, false, `${width}px: sem rolagem horizontal do documento`);
      await shot(page, `config-chips-text200-${width}`);
    } finally { await page.close(); }
  });
}

for (const width of [320, 390, 760, 1440]) {
  test(`Configurações ${width} px, texto normal: selo na mesma linha do rótulo (sem quebra artificial)`, async () => {
    const page = await openAt(width);
    try {
      await openModule(page, 'Configurações');
      const wrapped = await page.evaluate(`[...document.querySelectorAll('.cfg-nav .cfg-item')].filter(i=>{ const l=i.querySelector('.cfg-label').getBoundingClientRect(); const c=i.querySelector('.cfg-status').getBoundingClientRect(); return c.top >= l.bottom - 1; }).map(i=>i.querySelector('.cfg-label').textContent)`);
      assert.deepEqual(wrapped, [], `${width}px: nenhum selo desce de linha sem zoom`);
      await shot(page, `config-normal-${width}`);
    } finally { await page.close(); }
  });
}
