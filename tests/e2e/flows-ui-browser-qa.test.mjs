// QA de navegador de Flows, executada no browser integrado do Orca (CLI `orca`), sem Playwright e sem dependências.
// - Sobe a fixture local (tests/e2e/flows-ui-fixture-server.mjs) em porta própria e encerra somente esse processo.
// - Serve a build da aplicação React (diretório --dist) e API sintética controlada pela fixture.
// - Cada cenário grava asserts observáveis (DOM, requisição, estado no servidor simulado) e screenshots.
// - Resultados vão para artifacts/qa/flows-ui-browser-next-20261210/matrix/ (results.json e MATRIX.md).
// Uso: node tests/e2e/flows-ui-browser-qa.test.mjs
// Variável opcional: ORCA_CLI_COMMAND (executável do CLI do Orca; padrão: "orca").
// Código de saída: 0 somente se todos os cenários PASS; 1 se algum FAIL ou BLOCKED.

import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
// Pasta de evidência configurável (padrão: rodada anterior). Ex.: FLOWS_QA_EVID=artifacts/qa/flows-ui-permission-retest-20261210
const EVID = path.resolve(ROOT, process.env.FLOWS_QA_EVID ?? path.join('artifacts', 'qa', 'flows-ui-browser-next-20261210'));
const SHOTS = path.join(EVID, 'screenshots');
const MATRIX = path.join(EVID, 'matrix');
const LOG = path.join(EVID, 'logs', 'fixture-requests.jsonl');
const FIXTURE = path.join(ROOT, 'tests', 'e2e', 'flows-ui-fixture-server.mjs');
// Build compilada da aplicação (reaproveitada; não é recompilada nem há instalação de dependências).
const DIST = path.resolve(ROOT, process.env.FLOWS_QA_DIST ?? path.join('artifacts', 'qa', 'flows-ui-browser-next-20261210', 'build', 'dist'));
// Filtro opcional de cenários, ex.: FLOWS_QA_ONLY=S1
const ONLY = process.env.FLOWS_QA_ONLY ? new Set(process.env.FLOWS_QA_ONLY.split(',').map((s) => s.trim()).filter(Boolean)) : null;
const PORT = Number(process.env.FLOWS_QA_PORT ?? 18391);
const BASE = `http://127.0.0.1:${PORT}`;
const ORCA = process.env.ORCA_CLI_COMMAND || 'orca';

for (const d of [SHOTS, MATRIX, path.dirname(LOG)]) fs.mkdirSync(d, { recursive: true });

// ---------- CLI do Orca ----------
const cmdLog = [];
function orca(args, timeout = 90000) {
  const full = [...args, '--json'];
  return new Promise((resolve) => {
    execFile(ORCA, full, { timeout, maxBuffer: 16 * 1024 * 1024 }, (err, stdout, stderr) => {
      let json = null;
      try { json = JSON.parse(stdout); } catch { /* saída não JSON */ }
      const exit = err ? (typeof err.code === 'number' ? err.code : 1) : 0;
      const entry = { cmd: [ORCA, ...full].join(' '), exit, ok: json?.ok ?? (exit === 0), error: json?.error ?? (stderr || null) };
      cmdLog.push(entry);
      resolve({ exit, json, entry });
    });
  });
}
async function evalJs(page, expression) {
  const r = await orca(['eval', '--page', page, '--expression', expression]);
  if (!r.json?.ok) throw new Error(`eval falhou: ${JSON.stringify(r.json?.error ?? r.entry.error)}`);
  return r.json.result.result;
}
// Aguarda Promises: o eval do Orca espera o valor retornado por funções async.
async function evalJson(page, expression) {
  return JSON.parse(await evalJs(page, `(async()=>JSON.stringify(await (${expression})))()`));
}
// Executa a expressão dentro do documento do iframe de mesma origem (moldura 390x844), trocando document/window.
const inFrame = (expr) => `(()=>{const D=document.getElementById('app').contentDocument; const W=document.getElementById('app').contentWindow; return (${expr.replaceAll('document.', 'D.').replaceAll('window.', 'W.')});})()`;
const MEASURE = `(()=>{const vw=window.innerWidth; const vh=window.innerHeight; const sw=document.documentElement.scrollWidth; const wide=[...document.querySelectorAll('.fl *')].filter(e=>e.getBoundingClientRect().right>vw+1).length; return {vw, vh, scrollWidth: sw, elementosALaDireita: wide};})()`;
async function waitFor(page, expression, timeoutMs = 20000, label = expression) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    try {
      const v = await evalJs(page, `Boolean(${expression})`);
      if (v === true || v === 'true') return true;
    } catch { /* página ainda carregando */ }
    await sleep(250);
  }
  throw new Error(`tempo esgotado aguardando: ${label}`);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function openTab(url, focus = true) {
  const r = await orca(['tab', 'create', '--url', url, ...(focus ? ['--focus'] : [])]);
  if (!r.json?.ok) throw new Error(`tab create falhou: ${JSON.stringify(r.json?.error ?? r.entry.error)}`);
  return r.json.result.browserPageId;
}
async function gotoUrl(page, url) {
  const r = await orca(['goto', '--page', page, '--url', url]);
  if (!r.json?.ok) throw new Error(`goto falhou: ${JSON.stringify(r.json?.error)}`);
}
async function shot(page, name) {
  const r = await orca(['screenshot', '--page', page, '--format', 'png']);
  if (!r.json?.ok) throw new Error(`screenshot falhou: ${JSON.stringify(r.json?.error)}`);
  const src = r.json.result.path;
  const dest = path.join(SHOTS, `${name}.png`);
  fs.copyFileSync(src, dest);
  return path.relative(ROOT, dest);
}

// ---------- fixture ----------
let fixture = null;
async function fixtureCall(method, route, body) {
  const res = await fetch(`${BASE}${route}`, { method, headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, json: await res.json().catch(() => null) };
}
function startFixture() {
  return new Promise((resolve, reject) => {
    fs.rmSync(LOG, { force: true });
    const child = spawn(process.execPath, [FIXTURE, '--port', String(PORT), '--dist', DIST, '--log', LOG], { stdio: ['ignore', 'pipe', 'pipe'] });
    let buf = '';
    child.stdout.on('data', (d) => {
      buf += d.toString();
      const line = buf.split('\n').find((l) => l.includes('"fixture"'));
      if (line) resolve({ child, info: JSON.parse(line) });
    });
    child.stderr.on('data', (d) => { buf += d.toString(); });
    child.on('exit', (code) => reject(new Error(`fixture saiu com código ${code}: ${buf}`)));
  });
}
const logLines = () => (fs.existsSync(LOG) ? fs.readFileSync(LOG, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
const logMark = () => logLines().length;
const logSince = (mark) => logLines().slice(mark);

async function resetWith(permissions, extra = {}) {
  const r = await fixtureCall('POST', '/__qa/reset', { permissions });
  if (r.status !== 200) throw new Error(`reset da fixture falhou: ${r.status}`);
  if (Object.keys(extra).length) await fixtureCall('POST', '/__qa/state', extra);
}

// ---------- resultados ----------
const results = [];
function check(rec, name, pass, observed) {
  rec.asserts.push({ name, pass: Boolean(pass), observed: observed === undefined ? null : observed });
}
async function scenario(id, title, requirement, fn) {
  if (ONLY && !ONLY.has(id)) return;
  const rec = { id, title, requirement, status: 'PASS', asserts: [], screens: [], commands: [], notes: [], error: null };
  const t0 = Date.now();
  const cmdStart = cmdLog.length;
  try {
    await fn(rec);
  } catch (e) {
    rec.error = String(e.message ?? e);
    rec.status = e.blocked ? 'BLOCKED' : 'FAIL';
  }
  if (rec.asserts.length === 0 && rec.status === 'PASS') { rec.status = 'BLOCKED'; rec.error = 'nenhum assert executado'; }
  if (rec.asserts.some((a) => !a.pass)) rec.status = rec.status === 'BLOCKED' ? 'BLOCKED' : 'FAIL';
  rec.commands = cmdLog.slice(cmdStart).map((c) => ({ cmd: c.cmd, exit: c.exit }));
  rec.durationMs = Date.now() - t0;
  results.push(rec);
  console.log(`[${rec.status}] ${id} ${title}`);
}

// Interação com React: define valor de input/select via setter nativo e dispara o evento.
const SET_VALUE = (sel, value, kind = 'input') => `(()=>{const el=${sel}; if(!el) return 'NO_EL';
  const proto = el.tagName==='SELECT'?HTMLSelectElement.prototype:HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto,'value').set.call(el, ${JSON.stringify(value)});
  el.dispatchEvent(new Event('${kind === 'select' ? 'change' : 'input'}',{bubbles:true})); return 'ok';})()`;
const CLICK_ROW = (title) => `(()=>{const r=[...document.querySelectorAll('button.fl-row')].find(b=>b.textContent.includes(${JSON.stringify(title)})); if(!r) return 'NO_ROW'; r.click(); return 'ok';})()`;
const CLICK_BTN = (labelRe) => `(()=>{const b=[...document.querySelectorAll('button')].find(x=>${labelRe}.test(x.getAttribute('aria-label')||x.textContent.trim())); if(!b) return 'NO_BTN'; b.click(); return 'ok';})()`;
const NAV_FLOWS = `(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim().startsWith('Flows')); if(!b) return 'NO_NAV'; if(b.getAttribute('aria-disabled')==='true'){ b.click(); return 'BLOCKED'; } b.click(); return 'ok';})()`;

// ---------- execução ----------
async function main() {
  const fx = await startFixture();
  fixture = fx.child;
  const owned = { fixturePid: fx.info.pid, fixturePort: fx.info.port, tabs: [] };
  console.log(`fixture própria: pid ${owned.fixturePid}, porta ${owned.fixturePort}`);

  let desk = null;
  let mob = null;
  try {
    desk = await openTab(`${BASE}/`, true);
    owned.tabs.push(desk);
    await waitFor(desk, `[...document.querySelectorAll('button')].some(b=>b.textContent.includes('Flows'))`, 30000, 'sidebar carregada');

    const openFlows = async (page) => {
      await evalJs(page, NAV_FLOWS).then((v) => { if (v !== 'ok') throw new Error(`navegação para Flows: ${v}`); });
      await waitFor(page, `document.querySelector('.fl') !== null || document.body.innerText.includes('Sem permissão')`, 20000, 'tela de Flows');
    };
    const reloadApp = async (page) => { await gotoUrl(page, `${BASE}/`); await waitFor(page, `[...document.querySelectorAll('button')].some(b=>b.textContent.includes('Flows'))`, 30000, 'sidebar após reload'); };

    // 1. flow.view ausente
    // S1 (revisado): a prova é de navegação. Sem flow.view, o item Flows fica desabilitado na sidebar, o clique não
    // muda a seção, a seção ativa continua sendo Conversas, nenhum dado de Flows aparece e nenhuma /api/flows é chamada.
    // O banner "Rota não existe no fixture." que aparece em Conversas vem de GET /api/conversations (rota não
    // implementada na fixture); não é a negação de Flows e é registrado como limitação da fixture.
    await scenario('S1', 'flow.view ausente: item Flows bloqueado, navegação impedida, seção ativa continua Conversas, sem dados de Flows', 'FLW-01, FLW-23, permissões §2', async (rec) => {
      await resetWith([]);
      const mark = logMark();
      await reloadApp(desk);
      const STATE = `(()=>{const nav=[...document.querySelectorAll('button.nav')]; const f=nav.find(b=>(b.getAttribute('aria-label')||'').startsWith('Flows')); const cur=nav.find(b=>b.getAttribute('aria-current')==='page'); const err=[...document.querySelectorAll('body *')].find(e=>e.children.length===0 && /Rota não existe/.test(e.textContent)); return {flowsDisabled: !!f?.disabled, flowsAriaDisabled: f?.getAttribute('aria-disabled') ?? null, flowsAriaLabel: f?.getAttribute('aria-label') ?? null, flowsText: f?.textContent.trim() ?? null, flowsHtml: f?.outerHTML.slice(0,300) ?? null, secaoAtiva: cur?.textContent.trim() ?? null, temTelaFlows: document.querySelector('.fl, .fl-denied') !== null, temFlowsNaPagina: /Oportunidade sintética|Venda Padrão QA/.test(document.body.innerText), temValorNaPagina: document.body.innerText.includes('R$'), bannerErro: err?.textContent ?? null};})()`;

      const nav = await evalJson(desk, STATE);
      check(rec, 'Item Flows da sidebar bloqueado (aria-disabled="true", sem disabled nativo para manter o foco) sem flow.view', nav.flowsDisabled === false && nav.flowsAriaDisabled === 'true', nav.flowsHtml);
      check(rec, 'Rótulo visível "Sem permissão" no item Flows', /Sem permissão/.test(nav.flowsText ?? ''), nav.flowsText);
      check(rec, 'Nome acessível explica o bloqueio ("sem permissão para este módulo")', /sem permissão para este módulo/.test(nav.flowsAriaLabel ?? ''), nav.flowsAriaLabel);
      check(rec, 'Antes da tentativa: seção ativa é Conversas', /^Conversas/.test(nav.secaoAtiva ?? ''), nav.secaoAtiva);

      const attempt = await evalJs(desk, NAV_FLOWS);
      check(rec, 'Clique em Flows bloqueado (aria-disabled) é disparado e não navega (retorno BLOCKED)', attempt === 'BLOCKED', attempt);
      await sleep(1500);

      const after = await evalJson(desk, STATE);
      check(rec, 'Após a tentativa: seção ativa continua Conversas (navegação não ocorreu)', /^Conversas/.test(after.secaoAtiva ?? ''), after.secaoAtiva);
      check(rec, 'Após a tentativa: nenhuma tela ou seção de Flows (.fl / .fl-denied) na página', after.temTelaFlows === false, after.temTelaFlows);
      check(rec, 'Nenhum título de flow sintético no texto da página', after.temFlowsNaPagina === false, after.temFlowsNaPagina);
      check(rec, 'Nenhum valor monetário (R$) na página', after.temValorNaPagina === false, after.temValorNaPagina);

      const window = logSince(mark);
      const flowReqs = window.filter((l) => l.path.startsWith('/api/flows'));
      check(rec, 'Nenhuma requisição /api/flows pela UI durante todo o cenário (boot, negação e clique)', flowReqs.length === 0, flowReqs.map((l) => `${l.method} ${l.path} ${l.status}`));
      const notFound = window.filter((l) => l.status === 404);
      check(rec, 'Os únicos 404 do cenário são de rota de Conversas não implementada na fixture (limitação, não negação de Flows)', notFound.every((l) => l.path === '/api/conversations'), notFound.map((l) => `${l.method} ${l.path}${l.query} ${l.status}`));
      rec.notes.push(`Banner observado em Conversas: ${JSON.stringify(after.bannerErro)}. Origem: GET /api/conversations 404 da fixture (rota fora do escopo desta fixture). Não é a negação de Flows e não foi usado como prova de negação.`);
      rec.notes.push('Negação visível ao usuário: item Flows desabilitado na sidebar com "Sem permissão". A tela interna de negação de Flows (fl-denied, Flows.tsx) não é alcançável por clique com a sidebar atual.');
      rec.notes.push('Não exercitado nesta rodada: 403 do backend real para GET /api/flows sem flow.view. A UI não chama o endpoint (correto) e a fixture não é prova de backend; a autorização do backend tem testes próprios (backend/test/flows.test.ts), não reexecutados aqui.');
      fs.writeFileSync(path.join(EVID, 'logs', 'S1-nav-state.json'), JSON.stringify({ antes: nav, depois: after, requisicoesDoCenario: window.map((l) => ({ method: l.method, path: l.path, query: l.query, status: l.status })) }, null, 2) + '\n');
      rec.screens.push(await shot(desk, 'S1-flow-view-ausente-desktop'));
    });

    // 2. valor: sem flow.value.view e com ambas as permissões
    await scenario('S2', 'flow.view sem flow.value.view: valor oculto; com ambas: valor sintético aparece', 'FLW-23, permissões §2 e §10', async (rec) => {
      await resetWith(['flow.view']);
      await reloadApp(desk);
      await openFlows(desk);
      await waitFor(desk, `document.body.innerText.includes('Oportunidade sintética A')`, 20000, 'linha do flow');
      const bodyNo = await evalJs(desk, 'document.body.innerText');
      check(rec, 'Sem flow.value.view: nenhum "R$" na página', !bodyNo.includes('R$'), 'sem R$');
      rec.screens.push(await shot(desk, 'S2a-view-sem-valor-desktop'));

      await resetWith(['flow.view', 'flow.value.view']);
      await reloadApp(desk);
      await openFlows(desk);
      await waitFor(desk, `/R\\$\\s500,00/.test(document.body.innerText)`, 20000, 'valor sintético');
      const bodyYes = await evalJs(desk, 'document.body.innerText');
      const valorVisivel = /R\$\s500,00/.test(bodyYes);
      check(rec, 'Com flow.value.view: valor sintético "R$ 500,00" aparece na lista', valorVisivel, valorVisivel ? 'R$ 500,00' : 'ausente');
      rec.screens.push(await shot(desk, 'S2b-view-com-valor-desktop'));
    });

    // 3. checklist padrão
    await scenario('S3', 'Completar e reabrir item de checklist padrão: request e atualização visual', 'FLW-04, FLW-08, D-02 (checklist sem responsável/prazo)', async (rec) => {
      await resetWith(['flow.view', 'flow.edit', 'flow.move', 'flow.value.view']);
      await reloadApp(desk);
      await openFlows(desk);
      await waitFor(desk, `document.body.innerText.includes('Oportunidade sintética A')`, 20000, 'linha');
      await evalJs(desk, CLICK_ROW('Oportunidade sintética A'));
      await waitFor(desk, `document.querySelector('[aria-label="Concluir item Verificar dados"]')`, 20000, 'botão concluir');
      const before = await evalJson(desk, `({pendentes: document.querySelector('.fl-sec p.muted.small')?.textContent ?? null, pendente: [...document.querySelectorAll('.fl-check li')].find(li=>li.textContent.includes('Verificar dados'))?.querySelector('.badge')?.textContent})`);
      check(rec, 'Antes: item "Verificar dados" aparece como Pendente', before.pendente === 'Pendente', before);
      const mark = logMark();
      await evalJs(desk, CLICK_BTN('/^Concluir item Verificar dados$/'));
      await waitFor(desk, `document.querySelector('[aria-label="Reabrir item Verificar dados"]')`, 20000, 'item concluído');
      const reqC = logSince(mark).filter((l) => l.path.includes('/checklist/'));
      check(rec, 'Request POST .../checklist/ck-1/complete respondeu 200', reqC.some((l) => l.method === 'POST' && l.path === '/api/flows/fl-synth-1/checklist/ck-1/complete' && l.status === 200), reqC.map((l) => `${l.method} ${l.path} ${l.status}`));
      const afterC = await evalJson(desk, `({badge: [...document.querySelectorAll('.fl-check li')].find(li=>li.textContent.includes('Verificar dados'))?.querySelector('.badge')?.textContent, aviso: document.querySelector('.notice.ok')?.textContent ?? null})`);
      check(rec, 'Depois de concluir: badge "Concluído" e aviso "Item concluído."', afterC.badge === 'Concluído' && afterC.aviso === 'Item concluído.', afterC);
      rec.screens.push(await shot(desk, 'S3a-checklist-concluido-desktop'));

      const mark2 = logMark();
      await evalJs(desk, CLICK_BTN('/^Reabrir item Verificar dados$/'));
      await waitFor(desk, `document.querySelector('[aria-label="Concluir item Verificar dados"]')`, 20000, 'item reaberto');
      const reqR = logSince(mark2).filter((l) => l.path.includes('/checklist/'));
      check(rec, 'Request POST .../checklist/ck-1/reopen respondeu 200', reqR.some((l) => l.path === '/api/flows/fl-synth-1/checklist/ck-1/reopen' && l.status === 200), reqR.map((l) => `${l.method} ${l.path} ${l.status}`));
      const afterR = await evalJson(desk, `({badge: [...document.querySelectorAll('.fl-check li')].find(li=>li.textContent.includes('Verificar dados'))?.querySelector('.badge')?.textContent})`);
      check(rec, 'Depois de reabrir: badge "Pendente" de volta', afterR.badge === 'Pendente', afterR);
      rec.screens.push(await shot(desk, 'S3b-checklist-reaberto-desktop'));
    });

    // 4. conflito 409
    await scenario('S4', 'expectedVersion 409: dados e rascunho preservados e recuperação por recarregar', 'FLW-13, contrato §5 e §12 (version_conflict)', async (rec) => {
      await resetWith(['flow.view', 'flow.edit', 'flow.move', 'flow.value.view']);
      await reloadApp(desk);
      await openFlows(desk);
      await waitFor(desk, `document.body.innerText.includes('Oportunidade sintética A')`, 20000, 'linha');
      await evalJs(desk, CLICK_ROW('Oportunidade sintética A'));
      await waitFor(desk, `document.querySelector('.fl-detail input')`, 20000, 'formulário de edição');
      const draft = 'Rascunho QA sintético';
      const setRes = await evalJs(desk, SET_VALUE(`[...document.querySelectorAll('.fl-detail input')].find(i=>(i.closest('label')?.textContent||'').includes('Título'))`, draft));
      check(rec, 'Rascunho digitado no campo Título', setRes === 'ok', setRes);
      const bump = await fixtureCall('POST', '/__qa/bump', { flowId: 'fl-synth-1', title: 'Título alterado por outra operação' });
      check(rec, 'Outra operação altera o flow no servidor (versão 1 -> 2)', bump.status === 200 && bump.json?.version === 2, bump.json);
      const mark = logMark();
      await evalJs(desk, `(()=>{const f=[...document.querySelectorAll('.fl-detail form')].find(x=>x.querySelector('input')); const b=f?.querySelector('button[type=submit],button:not([type])'); if(!b) return 'NO_SAVE'; b.click(); return 'ok';})()`);
      await waitFor(desk, `document.querySelector('.notice.error[role=alert]')?.textContent.includes('alterado por outra operação')`, 20000, 'aviso de conflito');
      const patch = logSince(mark).filter((l) => l.method === 'PATCH');
      check(rec, 'PATCH com versão obsoleta respondeu 409', patch.some((l) => l.status === 409), patch.map((l) => `${l.method} ${l.path} ${l.status}`));
      const kept = await evalJson(desk, `({valor: [...document.querySelectorAll('.fl-detail input')].find(i=>(i.closest('label')?.textContent||'').includes('Título'))?.value, aviso: document.querySelector('.notice.error[role=alert]')?.textContent, recarregar: [...document.querySelectorAll('.fl-detail button')].some(b=>b.textContent.trim()==='Recarregar card')})`);
      check(rec, 'Após 409: rascunho mantido no campo Título', kept.valor === draft, kept.valor);
      check(rec, 'Após 409: aviso de conflito e ação "Recarregar card"', kept.recarregar === true, kept);
      rec.screens.push(await shot(desk, 'S4a-conflito-409-desktop'));

      await evalJs(desk, `[...document.querySelectorAll('.fl-detail button')].find(b=>b.textContent.trim()==='Recarregar card').click(), 'ok'`);
      await waitFor(desk, `document.body.innerText.includes('versão 2')`, 20000, 'card recarregado na versão 2');
      const reloaded = await evalJson(desk, `({titulo: document.querySelector('.fl-detail h2')?.textContent, campo: [...document.querySelectorAll('.fl-detail input')].find(i=>(i.closest('label')?.textContent||'').includes('Título'))?.value})`);
      check(rec, 'Recuperação: card mostra título do servidor após "Recarregar card"', reloaded.titulo === 'Título alterado por outra operação', reloaded);
      rec.notes.push(`Observado após recarregar: campo Título = ${JSON.stringify(reloaded.campo)}. O rascunho do usuário é descartado nesse recarregamento (EditSection volta aos dados do servidor quando a versão muda); não é tratado aqui como defeito, pois o comportamento é intencional no código e não há decisão de produto sobre isso.`);
      rec.screens.push(await shot(desk, 'S4b-recarregado-versao-2-desktop'));

      await evalJs(desk, SET_VALUE(`[...document.querySelectorAll('.fl-detail input')].find(i=>(i.closest('label')?.textContent||'').includes('Título'))`, 'Título recuperado QA'));
      const mark2 = logMark();
      await evalJs(desk, `(()=>{const f=[...document.querySelectorAll('.fl-detail form')].find(x=>x.querySelector('input')); const b=f?.querySelector('button[type=submit],button:not([type])'); b.click(); return 'ok';})()`);
      await waitFor(desk, `document.querySelector('.notice.ok')?.textContent === 'Dados salvos.'`, 20000, 'dados salvos');
      const patch2 = logSince(mark2).filter((l) => l.method === 'PATCH');
      check(rec, 'Nova tentativa com versão 2 respondeu 200', patch2.some((l) => l.status === 200), patch2.map((l) => `${l.method} ${l.path} ${l.status}`));
      rec.screens.push(await shot(desk, 'S4c-salvo-apos-recuperacao-desktop'));
    });

    // 5. falha de carregamento, retry, contagem
    await scenario('S5', 'Falha de carregamento: erro com nova tentativa; contagem não finge zero', 'FLW-02, FLW-21 (estados de erro)', async (rec) => {
      await resetWith(['flow.view'], { failNext: { '/api/flows': { status: 500, code: 'internal_error', count: 1 } } });
      await reloadApp(desk);
      await openFlows(desk);
      await waitFor(desk, `document.querySelector('.notice.error[role=alert]') !== null`, 20000, 'erro de carregamento');
      const err = await evalJson(desk, `({aviso: document.querySelector('.notice.error[role=alert]')?.textContent, retry: [...document.querySelectorAll('.notice.error button')].some(b=>b.textContent.trim()==='Tentar novamente'), contagem: [...document.querySelectorAll('[role=status]')].map(e=>e.textContent.trim()).find(t=>/exibidos|Carregando|indisponível/.test(t)) ?? null, linhas: document.querySelectorAll('button.fl-row').length})`);
      check(rec, 'Erro visível com ação "Tentar novamente"', err.retry === true && /Não foi possível/.test(err.aviso ?? ''), err);
      check(rec, 'Durante a falha, nenhuma linha antiga é exibida', err.linhas === 0, err.linhas);
      check(rec, 'Durante a falha, contagem mostra "Contagem indisponível" (não finge zero)', err.contagem === 'Contagem indisponível', err.contagem);
      rec.screens.push(await shot(desk, 'S5a-erro-carregamento-desktop'));

      const mark = logMark();
      await evalJs(desk, `[...document.querySelectorAll('.notice.error button')].find(b=>b.textContent.trim()==='Tentar novamente').click(), 'ok'`);
      await waitFor(desk, `document.body.innerText.includes('Oportunidade sintética A')`, 20000, 'dados após retry');
      const listReqs = logSince(mark).filter((l) => l.path === '/api/flows');
      check(rec, 'Retry gera nova consulta /api/flows com status 200', listReqs.some((l) => l.status === 200), listReqs.map((l) => `${l.method} ${l.path} ${l.status}`));
      const ok = await evalJson(desk, `({contagem: [...document.querySelectorAll('[role=status]')].map(e=>e.textContent.trim()).find(t=>/exibidos/.test(t)) ?? null, erro: !!document.querySelector('.notice.error[role=alert]')})`);
      check(rec, 'Após retry: dados aparecem, sem erro e contagem "1 exibidos"', ok.erro === false && ok.contagem === '1 exibidos', ok);
      rec.screens.push(await shot(desk, 'S5b-apos-retry-desktop'));
    });

    // 6. escopo Equipe
    await scenario('S6', 'flow.view_group: escolher Equipe dispara consulta scope=group; UI sem a permissão não oferece Equipe', 'FLW-01, FLW-19, C-14 (visão de Equipe)', async (rec) => {
      await resetWith(['flow.view', 'flow.view_group', 'flow.value.view']);
      await reloadApp(desk);
      await openFlows(desk);
      await waitFor(desk, `document.body.innerText.includes('Oportunidade sintética A')`, 20000, 'lista mine');
      const opts = await evalJson(desk, `[...[...document.querySelectorAll('select')].find(s=>(s.closest('label')?.textContent||'').includes('Escopo')).options].map(o=>o.textContent)`);
      check(rec, 'Seletor Escopo oferece "Equipe" com flow.view_group', opts.includes('Equipe'), opts);
      const mark = logMark();
      const setRes = await evalJs(desk, SET_VALUE(`[...document.querySelectorAll('select')].find(s=>(s.closest('label')?.textContent||'').includes('Escopo'))`, 'group', 'select'));
      check(rec, 'Seleção "Equipe" aplicada ao seletor', setRes === 'ok', setRes);
      await waitFor(desk, `document.body.innerText.includes('Oportunidade sintética de equipe')`, 20000, 'flow de Equipe na lista');
      const reqs = logSince(mark).filter((l) => l.path === '/api/flows');
      check(rec, 'Consulta /api/flows?...scope=group respondeu 200', reqs.some((l) => /scope=group/.test(l.query) && l.status === 200), reqs.map((l) => `${l.path}${l.query} ${l.status}`));
      rec.screens.push(await shot(desk, 'S6a-escopo-equipe-desktop'));

      // Diferença entre assert de UI e autorização do servidor.
      await resetWith(['flow.view']);
      await reloadApp(desk);
      await openFlows(desk);
      await waitFor(desk, `document.body.innerText.includes('Oportunidade sintética A')`, 20000, 'lista mine sem view_group');
      const opts2 = await evalJson(desk, `[...[...document.querySelectorAll('select')].find(s=>(s.closest('label')?.textContent||'').includes('Escopo')).options].map(o=>o.textContent)`);
      check(rec, 'UI (assert de interface): sem flow.view_group, o seletor não oferece Equipe', JSON.stringify(opts2) === JSON.stringify(['Minhas']), opts2);
      rec.notes.push('NOT RUN nesta rodada: 403 do backend para scope=group sem flow.view_group. Não foi forçada consulta da página a endpoint protegido; a autorização do servidor tem testes próprios em backend/test/flows.test.ts (histórico, não reexecutado aqui).');
    });

    // 7. viewport: moldura de mesma origem em 390x844 (iframe) e aba desktop
    await scenario('S7', 'Viewport 390x844 sem overflow horizontal e passagem para desktop', 'FLW-01, responsividade (mobile)', async (rec) => {
      await resetWith(['flow.view', 'flow.value.view']);
      mob = await openTab(`${BASE}/__qa/frame?w=390&h=844`, false);
      owned.tabs.push(mob);
      rec.notes.push('Mobile medido em moldura de mesma origem (iframe 390x844) servida pela fixture. A emulação de device do Orca (set device iPhone 12) reportou 390x844 mas não alterou window.innerWidth da aba (medido: 1603 px); por isso não foi usada como prova de viewport.');
      await waitFor(mob, inFrame(`[...document.querySelectorAll('button')].some(b=>b.textContent.includes('Flows'))`), 30000, 'sidebar no iframe');
      await evalJs(mob, inFrame(NAV_FLOWS));
      await waitFor(mob, inFrame(`document.body.innerText.includes('Oportunidade sintética A')`), 25000, 'lista móvel');
      const mList = await evalJson(mob, inFrame(MEASURE));
      check(rec, 'Moldura móvel: largura da janela 390 CSS px e altura 844', mList.vw === 390 && mList.vh === 844, mList);
      check(rec, 'Móvel lista: sem overflow horizontal (scrollWidth <= 390)', mList.scrollWidth <= 390, mList);
      check(rec, 'Móvel lista: nenhum elemento de Flows além da largura da janela', mList.elementosALaDireita === 0, mList.elementosALaDireita);
      rec.screens.push(await shot(mob, 'S7a-mobile-390x844-lista'));

      await evalJs(mob, inFrame(CLICK_ROW('Oportunidade sintética A')));
      await waitFor(mob, inFrame(`document.querySelector('.fl-detail') !== null`), 20000, 'detalhe móvel');
      const mDet = await evalJson(mob, inFrame(MEASURE));
      check(rec, 'Móvel detalhe: sem overflow horizontal', mDet.vw === 390 && mDet.scrollWidth <= 390 && mDet.elementosALaDireita === 0, mDet);
      rec.screens.push(await shot(mob, 'S7b-mobile-390x844-detalhe'));

      const deskTab = await openTab(`${BASE}/`, true);
      owned.tabs.push(deskTab);
      await waitFor(deskTab, `[...document.querySelectorAll('button')].some(b=>b.textContent.includes('Flows'))`, 30000, 'sidebar desktop');
      await evalJs(deskTab, NAV_FLOWS);
      await waitFor(deskTab, `document.body.innerText.includes('Oportunidade sintética A')`, 25000, 'lista desktop');
      await evalJs(deskTab, CLICK_ROW('Oportunidade sintética A'));
      await waitFor(deskTab, `document.querySelector('.fl-detail') !== null`, 20000, 'detalhe desktop');
      const mDesk = await evalJson(deskTab, MEASURE);
      check(rec, 'Desktop: sem overflow horizontal no detalhe', mDesk.scrollWidth <= mDesk.vw, mDesk);
      rec.notes.push(`Janela desktop observada: ${mDesk.vw}x${mDesk.vh} CSS px.`);
      rec.screens.push(await shot(deskTab, 'S7c-desktop-detalhe'));
      await orca(['tab', 'close', '--page', deskTab]);
      owned.tabs = owned.tabs.filter((t) => t !== deskTab);
    });
  } finally {
    // Encerra somente as abas criadas por este runner e o processo da fixture iniciado aqui.
    for (const t of owned.tabs) await orca(['tab', 'close', '--page', t]).catch(() => {});
    if (fixture && !fixture.killed) fixture.kill('SIGTERM');
    await sleep(500);
  }
  // Verifica o encerramento: processo da fixture inexistente e porta sem resposta.
  const pidAlive = (() => { try { process.kill(owned.fixturePid, 0); return true; } catch { return false; } })();
  const portOpen = await fetch(`${BASE}/`).then(() => true, () => false);
  const fixtureClosed = { pid: owned.fixturePid, processAlive: pidAlive, portOpen, closed: !pidAlive && !portOpen };

  const passed = results.filter((r) => r.status === 'PASS').length;
  const summary = { generatedAt: new Date().toISOString(), orcaCommand: ORCA, fixture: { port: PORT, pid: owned.fixturePid, dist: path.relative(ROOT, DIST), closed: fixtureClosed }, filtro: ONLY ? [...ONLY] : null, total: results.length, passed, results, cliCommands: cmdLog };
  fs.writeFileSync(path.join(MATRIX, 'results.json'), JSON.stringify(summary, null, 2));
  fs.writeFileSync(path.join(MATRIX, 'MATRIX.md'), renderMatrix(summary));
  console.log(`\n${passed}/${results.length} cenários PASS. Resultados em ${path.relative(ROOT, MATRIX)}/`);
  process.exitCode = passed === results.length ? 0 : 1;
}

function renderMatrix(s) {
  const lines = [
    '# Matriz de execução · Flows UI no browser Orca', '',
    `Gerada em ${s.generatedAt} por \`tests/e2e/flows-ui-browser-qa.test.mjs\`. Comando de CLI: \`${s.orcaCommand}\`. Fixture própria: porta ${s.fixture.port}, pid ${s.fixture.pid}, build \`${s.fixture.dist}\`.`, '',
    `Resultado: **${s.passed}/${s.total} PASS**. Só cenário com todos os asserts PASS conta como PASS.`, '',
    '| Cenário | Requisito | Status | Asserts (pass/total) | Erro | Capturas |', '|---|---|---|---|---|---|',
  ];
  for (const r of s.results) {
    const p = r.asserts.filter((a) => a.pass).length;
    lines.push(`| ${r.id} · ${r.title} | ${r.requirement} | **${r.status}** | ${p}/${r.asserts.length} | ${r.error ?? '—'} | ${r.screens.map((x) => `\`${x}\``).join('<br>') || '—'} |`);
  }
  lines.push('', '## Asserts observados', '');
  for (const r of s.results) {
    lines.push(`### ${r.id} · ${r.title}`, '');
    for (const a of r.asserts) lines.push(`- ${a.pass ? 'PASS' : 'FAIL'} · ${a.name} · observado: \`${JSON.stringify(a.observed)}\``);
    for (const n of r.notes) lines.push(`- Nota: ${n}`);
    lines.push(`- Comandos: ${r.commands.map((c) => `\`${c.cmd}\` (exit ${c.exit})`).join('; ') || 'nenhum'}`, '');
  }
  return lines.join('\n') + '\n';
}

main().catch((e) => {
  console.error('ERRO FATAL DO RUNNER:', e.message);
  if (fixture && !fixture.killed) fixture.kill('SIGTERM');
  process.exitCode = 1;
});
