// Menu: Listas Inteligentes e Central de Disparos exigem lst.view e dsp.view na interface (ModuleDef.requires).
// Fixtures sintéticos; sem backend. A autoridade continua no servidor (403), testada no E2E de API.
// Pré-requisito: frontend/dist construído ("npm run build" em frontend/).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { assertDistBuilt, launchChrome, openPage, serveDist } from './ui-harness.mjs';

const meWith = (permissions) => ({
  user: { id: 'u-sint-menu', name: 'Usuário Sintético', profile: { id: 'p-sint-menu', name: 'Perfil sintético', isMaster: false } },
  conversationView: 'scope',
  org: { id: 'org-sint-menu', name: 'Clínica Sintética', slug: 'clinica-sintetica', orgType: 'saude' },
  permissions,
  features: { simulatedChannel: false },
  scope: { channels: [], queues: [] },
});

const mockFor = (permissions) => async ({ method, path: p }) => {
  if (method === 'GET' && p === '/api/me') return { status: 200, json: meWith(permissions) };
  return undefined;
};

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

const moduleTitle = `document.querySelector('h1')?.textContent ?? ''`;
const navState = (label) => `(() => {
  const b = [...document.querySelectorAll('.nav')].find((x) => x.textContent.includes(${JSON.stringify(label)}));
  // Bloqueio por aria-disabled: o item continua focável (sem disabled nativo) para leitura do motivo pelo teclado.
  return b ? { disabled: b.getAttribute('aria-disabled') === 'true', nativeDisabled: b.disabled, ariaLabel: b.getAttribute('aria-label'), marked: b.textContent.includes('Sem permissão') } : null;
})()`;

test('sem lst.view e dsp.view: Listas e Central aparecem desabilitadas com "Sem permissão" e não abrem nem consultam a API', async () => {
  const page = await openPage(chrome, mockFor(['contact.read']));
  try {
    await page.cdp.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await page.goto(`${dist.url}/`);
    await page.waitFor('[...document.querySelectorAll(".nav")].some((b) => b.textContent.includes("Listas Inteligentes"))', { label: 'menu' });

    for (const label of ['Listas Inteligentes', 'Central de Disparos']) {
      const s = await page.evaluate(navState(label));
      assert.ok(s, `entrada ${label} presente`);
      assert.equal(s.disabled, true, `${label} desabilitada`);
      assert.equal(s.nativeDisabled, false, `${label} continua focável (aria-disabled, sem disabled nativo)`);
      assert.equal(s.marked, true, `${label} marcada como Sem permissão`);
      assert.match(s.ariaLabel, /sem permissão para este módulo/);
    }

    await page.evaluate(`(() => { const b = [...document.querySelectorAll('.nav')].find((x) => x.textContent.includes('Listas Inteligentes')); b.click(); return true; })()`);
    await sleep(400);
    assert.notEqual(await page.evaluate(moduleTitle), 'Listas Inteligentes', 'clique não abre o módulo');
    assert.equal(page.requests.some((r) => r.path.startsWith('/api/lst') || r.path.startsWith('/api/dsp')), false, 'nenhuma chamada a /api/lst ou /api/dsp');
  } finally {
    await page.close();
  }
});

test('com lst.view e dsp.view: Listas e Central ficam habilitadas e abrem o módulo', async () => {
  const page = await openPage(chrome, mockFor(['lst.view', 'dsp.view']));
  try {
    await page.cdp.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await page.goto(`${dist.url}/`);
    await page.waitFor('[...document.querySelectorAll(".nav")].some((b) => b.textContent.includes("Listas Inteligentes"))', { label: 'menu' });

    for (const label of ['Listas Inteligentes', 'Central de Disparos']) {
      const s = await page.evaluate(navState(label));
      assert.equal(s.disabled, false, `${label} habilitada`);
      assert.equal(s.marked, false, `${label} sem marca de Sem permissão`);
    }

    await page.evaluate(`[...document.querySelectorAll('.nav')].find((x) => x.textContent.includes('Listas Inteligentes')).click()`);
    await page.waitFor(`${moduleTitle} === 'Listas Inteligentes'`, { label: 'módulo Listas' });
    await page.evaluate(`[...document.querySelectorAll('.nav')].find((x) => x.textContent.includes('Central de Disparos')).click()`);
    await page.waitFor(`${moduleTitle} === 'Central de Disparos'`, { label: 'módulo Central' });
  } finally {
    await page.close();
  }
});

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

// ---- Estado compacto e expandido: indicador de bloqueio visível e sem texto duplicado para leitor de tela ----
// Fixture: a fechadura (.nav-lock) é o único indicador no modo compacto (menu de 68 px, padrão abaixo de 1600 px, ou faixa horizontal ≤ 760 px),
// onde o texto "Sem permissão" fica oculto pela CSS. O nome acessível do botão continua sendo o aria-label.
const navInfo = (label) => `(() => {
  const b = [...document.querySelectorAll('.nav')].find((x) => x.textContent.includes(${JSON.stringify(label)}) || (x.getAttribute('aria-label') ?? '').startsWith(${JSON.stringify(label)}));
  if (!b) return null;
  const vis = (el) => { if (!el) return false; const cs = getComputedStyle(el); const r = el.getBoundingClientRect(); return cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 0 && r.height > 0; };
  const lock = b.querySelector('.nav-lock');
  const small = b.querySelector('.nav-t small');
  const br = b.getBoundingClientRect();
  const lr = lock ? lock.getBoundingClientRect() : null;
  return {
    disabled: b.getAttribute('aria-disabled') === 'true',
    nativeDisabled: b.disabled,
    ariaLabel: b.getAttribute('aria-label'),
    title: b.getAttribute('title'),
    hasLock: !!lock,
    lockVisible: vis(lock),
    lockAriaHidden: lock?.getAttribute('aria-hidden') === 'true',
    lockText: lock ? lock.textContent.trim() : null,
    lockInsideButton: !!lr && lr.left >= br.left - 1 && lr.right <= br.right + 1 && lr.top >= br.top - 1 && lr.bottom <= br.bottom + 1,
    smallVisible: vis(small),
  };
})()`;
const docOverflow = `({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth })`;

async function openShellAt(permissions, width) {
  const page = await openPage(chrome, mockFor(permissions));
  await page.cdp.send('Emulation.setDeviceMetricsOverride', { width, height: width <= 760 ? 900 : 900, deviceScaleFactor: 1, mobile: width < 600 });
  await page.goto(`${dist.url}/`);
  await page.waitFor('[...document.querySelectorAll(".nav")].some((b) => b.textContent.includes("Listas Inteligentes"))', { label: 'menu' });
  await sleep(300);
  return page;
}

test('expandido 1440 px: item negado mostra "Sem permissão" visível, fechadura e nome acessível com o módulo', async () => {
  const page = await openShellAt([], 1440);
  try {
    // Contrato (PROJECT_STATE): abaixo de 1600 px o menu inicia compacto; a expansão manual continua disponível.
    assert.equal(await page.evaluate(`document.querySelector('.sb')?.classList.contains('min') ?? null`), true, 'menu inicia compacto em 1440 px');
    await page.evaluate(`(() => { const t = document.querySelector('.sb-tog[aria-label="Expandir menu"]'); if (!t) return false; t.click(); return true; })()`);
    await page.waitFor(`document.querySelector('.sb') && !document.querySelector('.sb').classList.contains('min')`, { label: 'menu expandido' });
    await sleep(300);
    for (const label of ['Listas Inteligentes', 'Central de Disparos']) {
      const s = await page.evaluate(navInfo(label));
      assert.equal(s.disabled, true, `${label} desabilitada`);
      assert.equal(s.nativeDisabled, false, `${label}: focável pelo teclado (aria-disabled, sem disabled nativo)`);
      assert.equal(s.smallVisible, true, `${label}: texto "Sem permissão" visível no modo expandido`);
      assert.equal(s.lockVisible, true, `${label}: fechadura visível`);
      assert.equal(s.lockAriaHidden, true, `${label}: fechadura fora da árvore de acessibilidade`);
      assert.equal(s.lockText, '', `${label}: fechadura sem texto duplicado`);
      assert.match(s.ariaLabel, new RegExp(`^${label} \\(sem permissão para este módulo\\)$`));
      assert.match(s.title, /sem permissão/);
    }
  } finally { await page.close(); }
});

for (const width of [900, 760, 390]) {
  test(`compacto ${width} px: cada item negado mostra fechadura visível sobre o ícone, sem overflow e sem texto duplicado`, async () => {
    const page = await openShellAt([], width);
    try {
      const overflow = await page.evaluate(docOverflow);
      assert.ok(overflow.sw <= overflow.cw, `sem rolagem horizontal (${overflow.sw}/${overflow.cw})`);
      for (const label of ['Listas Inteligentes', 'Central de Disparos']) {
        const s = await page.evaluate(navInfo(label));
        assert.equal(s.hasLock, true, `${label}: indicador de bloqueio presente`);
        assert.equal(s.lockVisible, true, `${label}: fechadura visível no modo compacto`);
        assert.equal(s.lockInsideButton, true, `${label}: fechadura dentro do botão, sem vazar`);
        assert.equal(s.smallVisible, false, `${label}: rótulo longo oculto no modo compacto`);
        assert.equal(s.lockAriaHidden, true, `${label}: fechadura oculta do leitor de tela`);
        assert.equal(s.lockText, '', `${label}: sem texto duplicado`);
        assert.match(s.ariaLabel, /\(sem permissão para este módulo\)$/, `${label}: nome acessível com módulo e motivo`);
        assert.match(s.title, /sem permissão/);
      }
    } finally { await page.close(); }
  });
}

test('perfil só lst.view em 390 px: Listas sem fechadura e habilitada; Disparos com fechadura', async () => {
  const page = await openShellAt(['lst.view'], 390);
  try {
    const l = await page.evaluate(navInfo('Listas Inteligentes'));
    const d = await page.evaluate(navInfo('Central de Disparos'));
    assert.equal(l.disabled, false, 'Listas habilitada');
    assert.equal(l.hasLock, false, 'Listas sem fechadura');
    assert.equal(d.disabled, true, 'Disparos desabilitada');
    assert.equal(d.lockVisible, true, 'Disparos com fechadura visível');
  } finally { await page.close(); }
});

test('perfil só dsp.view em 390 px: Disparos sem fechadura e habilitada; Listas com fechadura', async () => {
  const page = await openShellAt(['dsp.view'], 390);
  try {
    const d = await page.evaluate(navInfo('Central de Disparos'));
    const l = await page.evaluate(navInfo('Listas Inteligentes'));
    assert.equal(d.disabled, false, 'Disparos habilitada');
    assert.equal(d.hasLock, false, 'Disparos sem fechadura');
    assert.equal(l.disabled, true, 'Listas desabilitada');
    assert.equal(l.lockVisible, true, 'Listas com fechadura visível');
  } finally { await page.close(); }
});

test('autorizado (lst.view e dsp.view) em 390 px: nenhum módulo com fechadura', async () => {
  const page = await openShellAt(['lst.view', 'dsp.view'], 390);
  try {
    for (const label of ['Listas Inteligentes', 'Central de Disparos']) {
      const s = await page.evaluate(navInfo(label));
      assert.equal(s.disabled, false, `${label} habilitada`);
      assert.equal(s.hasLock, false, `${label} sem fechadura`);
    }
  } finally { await page.close(); }
});
