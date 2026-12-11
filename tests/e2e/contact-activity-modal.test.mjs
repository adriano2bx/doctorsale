// CTT-21 · modal "Incluir atividade" (UI real, backend e banco QA): estrutura do mockup, foco, fechamento,
// modos realizado/programado, bloqueio de envio e registro com dados sintéticos em 1440×900, 760×900 e 390×844.
// Pré-requisitos: BASE_URL do QA com frontend atualizado, SECRETS_DIR com credenciais sintéticas, Chrome instalado (CHROME_BIN).
// Lê o HTML de referência somente leitura (file://) e não o altera. Capturas e relatório vão para artifacts/qa/2026-12-08-contact-activity-modal/.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';
import { launchChrome } from './ui-harness.mjs';
import { login, call, ORG_A, EMAIL, BASE, syntheticPhone } from './helpers.mjs';

class Cdp{
  constructor(url){this.ws=new WebSocket(url);this.id=0;this.pending=new Map();this.listeners=new Map();
    this.ready=new Promise((res,rej)=>{this.ws.onopen=res;this.ws.onerror=rej});
    this.ws.onmessage=ev=>{const m=JSON.parse(String(ev.data));if(m.id&&this.pending.has(m.id)){const{resolve,reject}=this.pending.get(m.id);this.pending.delete(m.id);m.error?reject(new Error(m.error.message)):resolve(m.result)}else if(m.method&&this.listeners.has(m.method))this.listeners.get(m.method)(m.params)};}
  send(method,params={}){const id=++this.id;this.ws.send(JSON.stringify({id,method,params}));return new Promise((resolve,reject)=>this.pending.set(id,{resolve,reject}))}
  on(m,fn){this.listeners.set(m,fn)} close(){this.ws.close()}
}
class P{
  constructor(cdp){this.cdp=cdp;this.errors=[]}
  async eval(expr){const r=await this.cdp.send('Runtime.evaluate',{expression:expr,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw new Error('JS: '+(r.exceptionDetails.exception?.description??r.exceptionDetails.text));return r.result.value}
  async waitFor(expr,{timeout=10000,label=expr}={}){const end=Date.now()+timeout;while(Date.now()<end){try{if(await this.eval(`Boolean(${expr})`))return}catch{}await new Promise(r=>setTimeout(r,80))}throw new Error('Tempo esgotado: '+label)}
  async key(key,code){for(const type of['keyDown','keyUp'])await this.cdp.send('Input.dispatchKeyEvent',{type,key,code,windowsVirtualKeyCode:key==='Escape'?27:key==='Tab'?9:0})}
  async shot(file){const r=await this.cdp.send('Page.captureScreenshot',{format:'png'});const{writeFileSync}=await import('node:fs');writeFileSync(file,Buffer.from(r.data,'base64'))}
}
async function openTarget(port){const t=await(await fetch(`http://127.0.0.1:${port}/json/new?about:blank`,{method:'PUT'})).json();const cdp=new Cdp(t.webSocketDebuggerUrl);await cdp.ready;await cdp.send('Runtime.enable');await cdp.send('Page.enable');await cdp.send('Network.enable');const p=new P(cdp);cdp.on('Runtime.exceptionThrown',x=>p.errors.push(x.exceptionDetails?.exception?.description??x.exceptionDetails?.text));cdp.on('Runtime.consoleAPICalled',x=>{if(x.type==='error')p.errors.push('console.error: '+(x.args?.[0]?.value??x.args?.[0]?.description??''))});return p}

test('modal Incluir atividade: estrutura, foco, fechamento, modos e envio sintético', { timeout: 900000 }, async () => {
const OUT = fileURLToPath(new URL('../../artifacts/qa/2026-12-08-contact-activity-modal/', import.meta.url));
mkdirSync(OUT, { recursive: true });
const report = { base: BASE, viewports: {}, mockup: null, checks: [], errors: [] };
const check = (name, ok, detail = '') => { report.checks.push({ name, ok: Boolean(ok), detail: String(detail) }); console.log(`${ok ? 'OK  ' : 'FAIL'} ${name} ${detail}`); };
const m = await login(ORG_A, EMAIL.master);
const token = randomBytes(6).toString('hex');
const contact = await call('POST', '/api/contacts', { cookie: m.cookie, body: { fullName: `Sintetico ${token} modal`, phone: syntheticPhone(), email: `${token}@example.test` } });
check('contato sintético criado', contact.status === 201, `status=${contact.status}`);
const chrome = await launchChrome();
try {
const p = await openTarget(chrome.port);
const cookieValue = m.cookie.split('=').slice(1).join('=');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const mouse = async (x, y) => { for (const type of ['mousePressed', 'mouseReleased']) await p.cdp.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 }); };
const clickText = (sel, text) => p.eval(`(()=>{const el=[...document.querySelectorAll(${JSON.stringify(sel)})].find(e=>e.textContent.replace(/\\s+/g,' ').trim()===${JSON.stringify(text)});if(!el)return false;el.click();return true})()`);
const setValue = (sel, value) => p.eval(`(()=>{const el=document.querySelector(${JSON.stringify(sel)});if(!el)return false;const proto=el.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:el.tagName==='SELECT'?HTMLSelectElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,'value').set.call(el,${JSON.stringify(value)});el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));return true})()`);

// 0) Mockup somente leitura: abre o HTML de referência em file:// e renderiza o modal original. Nada é escrito.
try {
  await p.cdp.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await p.cdp.send('Page.navigate', { url: new URL('../../docs/references/DoctorSale_v2.6.1.html', import.meta.url).href });
  await p.waitFor('typeof A!=="undefined" && typeof A.amnew==="function"', { label: 'mockup carregado', timeout: 15000 });
  await p.eval("CT.d=Object.assign({}, CT.d, {nome:'Contato sintético'}); A.amnew()");
  await p.waitFor('!!document.querySelector("#ovl .mdl")', { label: 'modal do mockup' });
  report.mockup = await p.eval(`(()=>{const d=document.querySelector('#ovl .mdl');return{heading:d.querySelector('h3')?.textContent.trim(),labels:[...d.querySelectorAll('.lbl')].map(x=>x.textContent.trim()),seg:[...d.querySelectorAll('.seg button')].map(x=>x.textContent.trim()),selects:[...d.querySelectorAll('select')].map(s=>s.previousElementSibling?.textContent.trim()||'?'),footer:[...d.querySelectorAll('.mdl-f button')].map(x=>x.textContent.trim()),hasOverlay:!!document.querySelector('#ovl')}})()`);
  await p.shot(`${OUT}/mockup-modal-1440.png`);
  check('mockup renderizado somente leitura', report.mockup.heading === 'Incluir atividade', JSON.stringify(report.mockup.labels));
} catch (e) { check('mockup renderizado somente leitura', false, e.message); }

const viewports = [['1440x900', 1440, 900], ['760x900', 760, 900], ['390x844', 390, 844]];
for (const [name, w, h] of viewports) {
  const v = {};
  report.viewports[name] = v;
  p.errors.length = 0;
  await p.cdp.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 800 });
  await p.cdp.send('Network.setCookie', { name: 'ds_session', value: cookieValue, url: BASE, path: '/', httpOnly: true, sameSite: 'Strict' });
  await p.cdp.send('Page.navigate', { url: BASE + '/' });
  await p.waitFor('[...document.querySelectorAll("button,a")].some(e=>e.textContent.trim().startsWith("Contatos & Empresas"))', { label: 'app' });
  await p.eval("[...document.querySelectorAll('button,a')].find(e=>e.textContent.trim().startsWith('Contatos & Empresas')).click()");
  await p.waitFor('!!document.querySelector("input[placeholder^=\\"Buscar por nome\\"]")', { label: 'busca' });
  await p.eval("(()=>{const i=document.querySelector('input[placeholder^=\"Buscar por nome\"]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(i,'Sintetico " + token + "');i.dispatchEvent(new Event('input',{bubbles:true}))})()");
  await p.waitFor(`!!document.querySelector('button.item-main.ct-name')`, { label: 'contato na lista' });
  await p.eval("document.querySelector('button.item-main.ct-name').click()");
  await p.waitFor('[...document.querySelectorAll("button")].some(b=>b.textContent.trim()==="Incluir atividade")', { label: 'botão Incluir atividade', timeout: 15000 });
  await sleep(300);
  const opener = "[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Incluir atividade')";
  v.openerFocusBefore = await p.eval(`${opener}.textContent`);
  await p.shot(`${OUT}/list-under-drawer-${name}.png`);

  // Abertura e estrutura
  await p.eval(`${opener}.focus();${opener}.click()`);
  await p.waitFor('!!document.querySelector(".ca-mdl")', { label: 'modal aberto' });
  await sleep(150);
  const shape = await p.eval(`(()=>{const d=document.querySelector('.ca-mdl');const r=e=>{const b=e.getBoundingClientRect();return{x:Math.round(b.x),y:Math.round(b.y),w:Math.round(b.width),h:Math.round(b.height)}};return{
    role:d.getAttribute('role'),modal:d.getAttribute('aria-modal'),labelledBy:d.getAttribute('aria-labelledby'),heading:d.querySelector('h3').textContent,
    subtitle:d.querySelector('#ca-activity-subtitle')?.textContent??null,describedBy:d.getAttribute('aria-describedby'),
    labels:[...d.querySelectorAll('.ca-lbl')].map(x=>x.textContent.trim()),
    seg:[...d.querySelectorAll('.ca-seg button')].map(x=>x.textContent.trim()+':'+x.getAttribute('aria-pressed')),
    typeOptions:[...d.querySelectorAll('#ca-type option')].map(o=>o.textContent.trim()),
    typeSelected:d.querySelector('#ca-type').selectedOptions[0]?.textContent.trim(),
    footer:[...d.querySelectorAll('.ca-mdl-f button')].map(x=>x.textContent.trim()),
    rects:{date:r(d.querySelector('#ca-date')),time:r(d.querySelector('#ca-time')),resp:r(d.querySelector('#ca-resp')),modal:r(d),desc:r(d.querySelector('#ca-desc'))},
    focus:document.activeElement.id,
    hasReminder:!!d.querySelector('#ca-reminder'),
    viewport:{w:innerWidth,h:innerHeight},
    docOverflowX:document.documentElement.scrollWidth-document.documentElement.clientWidth,
    modalOverflowX:d.scrollWidth-d.clientWidth,
    listBehind:!!document.querySelector('.contact-activity-list,.contact-activities')}})()`);
  v.open = shape;
  check(`[${name}] modal com role/aria/heading`, shape.role === 'dialog' && shape.modal === 'true' && shape.heading === 'Incluir atividade' && shape.labelledBy === 'ca-activity-title');
  check(`[${name}] subtítulo com o contato aberto e descrito pelo diálogo`, shape.subtitle === `Sintetico ${token} modal` && shape.describedBy === 'ca-activity-subtitle' && shape.heading === 'Incluir atividade', JSON.stringify({ subtitle: shape.subtitle, describedBy: shape.describedBy, heading: shape.heading }));
  check(`[${name}] ordem dos campos (realizado)`, JSON.stringify(shape.labels) === JSON.stringify(['Tipo de atividade', 'Registro', 'Descrição', 'Data', 'Hora', 'Responsável']), JSON.stringify(shape.labels));
  check(`[${name}] tipos carregados da API e selecionado`, shape.typeOptions.length > 0 && Boolean(shape.typeSelected), `${shape.typeOptions.length} tipos; selecionado=${shape.typeSelected}`);
  check(`[${name}] segmentos e modo realizado ativo`, shape.seg[0] === 'Lançar atividade realizada:true' && shape.seg[1] === 'Programar:false', JSON.stringify(shape.seg));
  check(`[${name}] rodapé Cancelar/Registrar`, shape.footer[0] === 'Cancelar' && shape.footer[1] === 'Registrar atividade', JSON.stringify(shape.footer));
  check(`[${name}] foco inicial no tipo`, shape.focus === 'ca-type', shape.focus);
  check(`[${name}] modal cabe no viewport sem overflow`, shape.rects.modal.x >= 0 && shape.rects.modal.y >= 0 && shape.rects.modal.x + shape.rects.modal.w <= w && shape.rects.modal.y + shape.rects.modal.h <= h && shape.docOverflowX <= 0 && shape.modalOverflowX <= 0, JSON.stringify({ modal: shape.rects.modal, docOverflowX: shape.docOverflowX, modalOverflowX: shape.modalOverflowX }));
  const sameRow = Math.abs(shape.rects.date.y - shape.rects.time.y) < 4 && Math.abs(shape.rects.time.y - shape.rects.resp.y) < 4;
  v.grid = { sameRow };
  check(`[${name}] Data/Hora/Responsável ${w >= 680 ? 'em grade (mesma linha)' : 'empilhados'}`, w >= 680 ? sameRow : !sameRow, JSON.stringify({ date: shape.rects.date.y, time: shape.rects.time.y, resp: shape.rects.resp.y }));
  await p.shot(`${OUT}/modal-realizado-${name}.png`);

  // Tab preso no diálogo
  await p.eval(`document.querySelector('.ca-mdl-f button[type=submit]').focus()`);
  await p.key('Tab', 'Tab');
  const trapped = await p.eval(`document.querySelector('.ca-mdl').contains(document.activeElement)`);
  check(`[${name}] Tab permanece no diálogo`, trapped === true);

  // Escape fecha e devolve foco
  await p.key('Escape', 'Escape');
  await p.waitFor('!document.querySelector(".ca-mdl")', { label: 'fechar com Escape', timeout: 3000 }).catch(() => {});
  const closedEsc = await p.eval('!document.querySelector(".ca-mdl")');
  const focusBackEsc = await p.eval(`document.activeElement.textContent.trim()`);
  check(`[${name}] Escape fecha e devolve foco ao botão de origem`, closedEsc && focusBackEsc === 'Incluir atividade', focusBackEsc);

  // Cancelar fecha sem salvar
  await p.eval(`${opener}.click()`);
  await p.waitFor('!!document.querySelector(".ca-mdl")');
  await p.eval(`(()=>{const e=document.querySelector('#ca-desc');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(e,'rascunho sintetico descartado');e.dispatchEvent(new Event('input',{bubbles:true}))})()`);
  await p.eval(`[...document.querySelectorAll('.ca-mdl-f button')].find(b=>b.textContent==='Cancelar').click()`);
  await p.waitFor('!document.querySelector(".ca-mdl")', { label: 'Cancelar fecha', timeout: 3000 }).catch(() => {});
  check(`[${name}] Cancelar fecha`, await p.eval('!document.querySelector(".ca-mdl")'));
  await p.eval(`${opener}.click()`);
  await p.waitFor('!!document.querySelector("#ca-desc")');
  check(`[${name}] reabrir descarta rascunho`, (await p.eval(`document.querySelector('#ca-desc').value`)) === '', 'descrição vazia');

  // X fecha
  await p.eval(`document.querySelector('.ca-x').click()`);
  await p.waitFor('!document.querySelector(".ca-mdl")', { label: 'X fecha', timeout: 3000 }).catch(() => {});
  check(`[${name}] X fecha`, await p.eval('!document.querySelector(".ca-mdl")'));

  // Clique no overlay fecha
  await p.eval(`${opener}.click()`);
  await p.waitFor('!!document.querySelector(".ca-mdl")');
  await mouse(4, 4);
  await p.waitFor('!document.querySelector(".ca-mdl")', { label: 'overlay fecha', timeout: 3000 }).catch(() => {});
  check(`[${name}] clique no overlay fecha`, await p.eval('!document.querySelector(".ca-mdl")'));

  // Modo programado
  await p.eval(`${opener}.click()`);
  await p.waitFor('!!document.querySelector(".ca-mdl")');
  await p.eval(`[...document.querySelectorAll('.ca-seg button')].find(b=>b.textContent==='Programar').click()`);
  await sleep(150);
  const sched = await p.eval(`(()=>{const d=document.querySelector('.ca-mdl');return{labels:[...d.querySelectorAll('.ca-lbl')].map(x=>x.textContent.trim()),reminderOptions:[...d.querySelectorAll('#ca-reminder option')].map(o=>o.textContent.trim()),footer:[...d.querySelectorAll('.ca-mdl-f button')].map(x=>x.textContent.trim()),seg:[...d.querySelectorAll('.ca-seg button')].map(x=>x.getAttribute('aria-pressed'))}})()`);
  v.scheduled = sched;
  check(`[${name}] modo programado: campos e lembrete interno`, sched.labels.includes('Data programada') && sched.labels.includes('Lembrete interno') && sched.footer[1] === 'Programar atividade' && sched.reminderOptions.length === 4, JSON.stringify(sched));
  await p.shot(`${OUT}/modal-programado-${name}.png`);
  await p.eval(`[...document.querySelectorAll('.ca-seg button')].find(b=>b.textContent==='Lançar atividade realizada').click()`);
  await sleep(100);
  check(`[${name}] alternar de volta ao modo realizado sem lembrete`, !(await p.eval('!!document.querySelector("#ca-reminder")')));
  await p.eval(`[...document.querySelectorAll('.ca-mdl-f button')].find(b=>b.textContent==='Cancelar').click()`);
  await p.waitFor('!document.querySelector(".ca-mdl")', { timeout: 3000 }).catch(() => {});

  // Bloqueio de envio: descrição curta mantém o botão desabilitado
  await p.eval(`${opener}.click()`);
  await p.waitFor('!!document.querySelector("#ca-desc")');
  await setValue('#ca-desc', 'ab');
  check(`[${name}] descrição curta bloqueia envio`, await p.eval(`document.querySelector('.ca-mdl-f button[type=submit]').disabled`) === true);
  await setValue('#ca-desc', `Sintetico QA realizada ${token} ${name}`);
  await sleep(100);
  // Envio realizado (dados sintéticos, QA isolado)
  await p.eval(`document.querySelector('.ca-mdl-f button[type=submit]').click()`);
  await p.waitFor('!document.querySelector(".ca-mdl")', { label: 'modal fecha após salvar', timeout: 10000 }).catch(() => {});
  await p.waitFor(`document.body.innerText.includes("Atividade registrada na linha do tempo")`, { label: 'aviso de registro', timeout: 8000 }).catch(() => {});
  check(`[${name}] registrar realizada: modal fecha e aviso aparece`, await p.eval('!document.querySelector(".ca-mdl") && document.body.innerText.includes("Atividade registrada na linha do tempo")'));
  // Envio programado
  await p.eval(`${opener}.click()`);
  await p.waitFor('!!document.querySelector("#ca-desc")');
  await p.eval(`[...document.querySelectorAll('.ca-seg button')].find(b=>b.textContent==='Programar').click()`);
  await setValue('#ca-desc', `Sintetico QA programada ${token} ${name}`);
  await sleep(100);
  await p.eval(`document.querySelector('.ca-mdl-f button[type=submit]').click()`);
  await p.waitFor('!document.querySelector(".ca-mdl")', { label: 'modal fecha após programar', timeout: 10000 }).catch(() => {});
  await p.waitFor(`document.body.innerText.includes("Atividade programada")`, { label: 'aviso de programação', timeout: 8000 }).catch(() => {});
  check(`[${name}] programar: modal fecha e aviso de lembrete interno`, await p.eval('!document.querySelector(".ca-mdl") && document.body.innerText.includes("lembrete interno")'));
  check(`[${name}] lista atualizada com as duas atividades`, await p.eval(`document.body.innerText.includes("Sintetico QA realizada ${token} ${name}") && document.body.innerText.includes("Sintetico QA programada ${token} ${name}")`));
  await p.shot(`${OUT}/after-save-${name}.png`);
  v.errors = [...p.errors];
  check(`[${name}] sem erro JavaScript`, p.errors.length === 0, p.errors.join(' | ').slice(0, 300));
}
report.errors = p.errors;
writeFileSync(`${OUT}/qa-report.json`, JSON.stringify(report, null, 2));
const failed = report.checks.filter((c) => !c.ok);
console.log(`RESULT ${report.checks.length - failed.length}/${report.checks.length} ok`);
assert.deepEqual(failed.map((c) => c.name), [], 'verificações do modal de atividades');
} finally { await chrome.close(); }

});
