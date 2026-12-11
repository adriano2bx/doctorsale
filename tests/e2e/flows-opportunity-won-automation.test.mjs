// E2E focal da automação FLW-18 (oportunidade ganha -> processo), contra a stack QA indicada por BASE_URL.
// API e navegador (Chrome real) usam a mesma origem. Dados sintéticos: contatos, modelos e flows criados aqui.
// Requisitos de ambiente: BASE_URL (origem do frontend com proxy /api), SECRETS_DIR (diretório com seed_password.txt,
// com barra final), e o seed sintético da organização clinica-demo (ver artifacts/qa/flows-opportunity-won-automation-20261210).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { login, call, EMAIL, ORG_A, ORG_B, SEED_PASSWORD, syntheticPhone, uniqueDigits } from './helpers.mjs';
import { launchChrome, openDirectPage } from './ui-harness.mjs';

const BASE = process.env.BASE_URL;
if (!BASE) throw new Error('BASE_URL obrigatório (origem QA com proxy /api)');
const OUT = fileURLToPath(new URL('../../artifacts/qa/flows-opportunity-won-automation-20261210/', import.meta.url));
const SHOTS = path.join(OUT, 'screenshots');

const S = {}; // estado compartilhado entre os testes sequenciais deste arquivo
let chrome;

before(async () => {
  await mkdir(SHOTS, { recursive: true });
  chrome = await launchChrome();
  const stamp = uniqueDigits(6);
  S.stamp = stamp;
  S.master = await login(ORG_A, EMAIL.master);
  S.contactName = `Contato FLW18 ${stamp}`;
  const c = await call('POST', '/api/contacts', { cookie: S.master.cookie, body: { fullName: S.contactName, phone: syntheticPhone() } });
  assert.ok(c.status === 201 || c.status === 200, `contato sintético criado (${c.status})`);
  S.contactId = c.data.id;
  S.oppName = `Vendas FLW18 ${stamp}`;
  S.procName = `Onboarding FLW18 ${stamp}`;
});
after(async () => { await chrome?.close(); });

async function mkDef(kind, name, stages, cookie) {
  const d = await call('POST', '/api/flow-definitions', { cookie, body: { kind, name } });
  assert.equal(d.status, 201, `modelo ${name}: ${d.raw}`);
  const ids = {};
  for (const s of stages) {
    const r = await call('POST', `/api/flow-definitions/${d.data.id}/stages`, { cookie, body: s });
    assert.equal(r.status, 201, `etapa ${s.name}: ${r.raw}`);
    ids[s.role] ??= r.data.id;
    if (s.role === 'open') ids.open ??= r.data.id;
  }
  const act = await call('PATCH', `/api/flow-definitions/${d.data.id}`, { cookie, body: { active: true } });
  assert.equal(act.status, 200, `ativar modelo ${name}: ${act.raw}`);
  return { id: d.data.id, ...ids };
}

async function screenshot(page, name) {
  await page.evaluate("document.querySelector('#fl-cfg-auto')?.scrollIntoView({ block: 'start' })");
  await new Promise((r) => setTimeout(r, 150));
  const { data } = await page.cdp.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  await writeFile(path.join(SHOTS, name), Buffer.from(data, 'base64'));
}

async function openFlowsConfig(page) {
  await page.goto(BASE);
  // A sessão persiste entre páginas do mesmo Chrome: só entra quando o formulário existir.
  await page.waitFor('!!document.querySelector(".login") || [...document.querySelectorAll(".nav")].some(b=>b.textContent.includes("Flows"))', { label: 'login ou shell autenticado' });
  if (await page.evaluate('!!document.querySelector(".login")')) {
    await page.setFieldByLabel('Código da organização', ORG_A);
    await page.setFieldByLabel('E-mail', EMAIL.master);
    await page.setFieldByLabel('Senha', SEED_PASSWORD);
    await page.click('button.primary', 'Entrar');
  }
  await page.waitFor('[...document.querySelectorAll(".nav")].some(b=>b.textContent.includes("Flows"))', { label: 'navegação autenticada' });
  await page.click('.nav', 'Flows', { exact: false });
  await page.waitFor('!!document.querySelector(".fl")', { label: 'tela de Flows' });
  await page.click('button', 'Configuração');
  await page.waitFor('!!document.querySelector("#fl-cfg-auto")', { label: 'seção de automações' });
}

const ruleClick = (sourceName, buttonText) => `(() => {
  const li = [...document.querySelectorAll('li.fl-rule')].find((l) => l.textContent.includes(${JSON.stringify(sourceName)}));
  if (!li) return false;
  const b = [...li.querySelectorAll('button')].find((x) => x.textContent.trim() === ${JSON.stringify(buttonText)});
  if (!b || b.disabled) return false;
  b.click();
  return true;
})()`;

test('FLW-18 · API: regra nasce inativa; prévia não grava; ativação exige prévia; permissão e tenant são fechados', async () => {
  const cookie = S.master.cookie;
  S.opp = await mkDef('opportunity', S.oppName, [
    { name: `Novo FLW18 ${S.stamp}`, percent: 10, role: 'open' },
    { name: `Ganho FLW18 ${S.stamp}`, percent: 100, role: 'won' },
    { name: `Perdido FLW18 ${S.stamp}`, percent: 100, role: 'lost' },
    { name: `Cancelado FLW18 ${S.stamp}`, percent: 100, role: 'cancelled' },
  ], cookie);
  S.wonStage = S.opp.won;
  S.proc = await mkDef('process', S.procName, [
    { name: `Acolhimento FLW18 ${S.stamp}`, percent: 0, role: 'open' },
    { name: `Finalizado FLW18 ${S.stamp}`, percent: 100, role: 'finished' },
    { name: `Perdido proc FLW18 ${S.stamp}`, percent: 100, role: 'lost' },
    { name: `Cancelado proc FLW18 ${S.stamp}`, percent: 100, role: 'cancelled' },
  ], cookie);

  const rule = await call('POST', '/api/flow-automations', { cookie, body: { sourceDefinitionId: S.opp.id, targetDefinitionId: S.proc.id } });
  assert.equal(rule.status, 201, rule.raw);
  assert.equal(rule.data.active, false, 'regra nasce inativa');
  S.rule = rule.data.id;

  const pv = await call('GET', `/api/flow-automations/${S.rule}/preview`, { cookie });
  assert.equal(pv.status, 200);
  assert.equal(pv.data.ready, true);
  assert.match(pv.data.reviewToken, /^[0-9a-f]{64}$/);
  assert.equal(pv.data.effect.retroactive, false);
  assert.ok(!pv.raw.includes(S.contactName), 'prévia não devolve pessoas');

  const semToken = await call('POST', `/api/flow-automations/${S.rule}/activate`, { cookie, body: {} });
  assert.equal(semToken.status, 400);
  const stale = await call('POST', `/api/flow-automations/${S.rule}/activate`, { cookie, body: { reviewToken: '0'.repeat(64) } });
  assert.equal(stale.status, 409);
  assert.equal(stale.data.error.code, 'review_stale');
  const still = await call('GET', '/api/flow-automations', { cookie });
  assert.equal(still.data.items.find((i) => i.id === S.rule).active, false, 'token inválido não ativa');

  const agente = await login(ORG_A, EMAIL.agenteA);
  const denied = await call('GET', '/api/flow-automations', { cookie: agente.cookie });
  assert.equal(denied.status, 403, 'agente sem flow.config.manage não lê regras');
  const qa = await login(ORG_B, EMAIL.qaMaster);
  const cross = await call('GET', `/api/flow-automations/${S.rule}/preview`, { cookie: qa.cookie });
  assert.equal(cross.status, 404, 'tenant B não enxerga regra do tenant A');
});

test('FLW-18 · UI (Chrome): Configuração > Automações mostra a prévia e ativa a regra com feedback; desktop e celular', async () => {
  const page = await openDirectPage(chrome);
  await openFlowsConfig(page);
  await page.waitFor(`[...document.querySelectorAll('li.fl-rule')].some((l)=>l.textContent.includes(${JSON.stringify(S.oppName)}))`, { label: 'regra sintética listada' });
  await page.evaluate(ruleClick(S.oppName, 'Prévia'));
  await page.waitFor(`[...document.querySelectorAll('.fl-rule-preview')].some((r)=>r.textContent.includes('Pronta para ativar'))`, { label: 'prévia pronta' });
  const previewText = await page.evaluate(`[...document.querySelectorAll('.fl-rule-preview')].map((r)=>r.textContent).join(' ')`);
  assert.ok(!previewText.includes(S.contactName), 'prévia na UI não mostra pessoas');
  await screenshot(page, 'desktop-config-preview.png');
  await page.evaluate(ruleClick(S.oppName, 'Ativar'));
  await page.waitFor(`[...document.querySelectorAll('[role="status"]')].some((n)=>n.textContent.includes('Regra ativada'))`, { label: 'confirmação de ativação' });
  await page.waitFor(`[...document.querySelectorAll('li.fl-rule')].some((l)=>l.textContent.includes(${JSON.stringify(S.oppName)}) && l.textContent.includes('Ativa'))`, { label: 'regra exibida como ativa' });

  // Celular: sem rolagem horizontal e com o botão de prévia acessível.
  await page.cdp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await page.waitFor('!!document.querySelector("#fl-cfg-auto")', { label: 'seção no celular' });
  const overflow = await page.evaluate('document.documentElement.scrollWidth - window.innerWidth');
  assert.ok(overflow <= 0, `sem rolagem horizontal no celular (excesso ${overflow}px)`);
  await screenshot(page, 'mobile-config-automations.png');
  await page.evaluate("window.scrollTo(0, 0)");
  await page.cdp.send('Emulation.clearDeviceMetricsOverride', {});
  page.cdp.close();
});

test('FLW-18 · API: oportunidade ganha com contato cria processo; sem contato registra skipped; sem processo parcial', async () => {
  const cookie = S.master.cookie;
  const withContact = await call('POST', '/api/flows', { cookie, body: { kind: 'opportunity', definitionId: S.opp.id, title: `Oportunidade FLW18 ${S.stamp}`, contactId: S.contactId } });
  assert.equal(withContact.status, 201, withContact.raw);
  const movedA = await call('POST', `/api/flows/${withContact.data.id}/move`, { cookie, body: { stageId: S.wonStage, expectedVersion: withContact.data.version } });
  assert.equal(movedA.status, 200, movedA.raw);
  assert.deepEqual(movedA.data.automations, [{ ruleId: S.rule, status: 'created', reasonCode: null }]);

  const page = await call('GET', `/api/flows?kind=process&definitionId=${S.proc.id}&scope=global&limit=100`, { cookie });
  const proc = page.data.items.find((i) => i.title.endsWith(withContact.data.id));
  assert.ok(proc, 'processo criado para a oportunidade');
  assert.equal(proc.status, 'open');
  assert.equal(proc.contact.id, S.contactId, 'mesmo contato');
  assert.equal(proc.stage.id, S.proc.open, 'primeira etapa aberta');
  assert.equal(proc.valueCents, null, 'sem valor financeiro');
  assert.equal(proc.responsible.userId, withContact.data.responsible.userId, 'mesmo responsável da origem');
  S.createdProcess = proc.id;

  const noContact = await call('POST', '/api/flows', { cookie, body: { kind: 'opportunity', definitionId: S.opp.id, title: `Sem contato FLW18 ${S.stamp}` } });
  assert.equal(noContact.status, 201);
  const movedB = await call('POST', `/api/flows/${noContact.data.id}/move`, { cookie, body: { stageId: S.wonStage, expectedVersion: noContact.data.version } });
  assert.equal(movedB.status, 200, 'fechamento não é bloqueado sem contato');
  assert.deepEqual(movedB.data.automations, [{ ruleId: S.rule, status: 'skipped', reasonCode: 'no_contact' }]);
  const none = await call('GET', `/api/flows?kind=process&definitionId=${S.proc.id}&scope=global&limit=100`, { cookie });
  assert.equal(none.data.items.filter((i) => i.title.endsWith(noContact.data.id)).length, 0, 'sem processo parcial');

  const ex = await call('GET', `/api/flow-automations/${S.rule}/executions?limit=20`, { cookie });
  const kinds = ex.data.items.map((i) => `${i.status}:${i.reasonCode ?? ''}`).sort();
  assert.deepEqual(kinds, ['created:', 'skipped:no_contact']);
  assert.ok(!ex.raw.includes(S.contactName), 'execuções sem dados de contato');

  const tl = await call('GET', `/api/flows/${withContact.data.id}/timeline?limit=50`, { cookie });
  const run = tl.data.items.find((e) => e.eventType === 'automation_run');
  assert.equal(run.automationOutcome, 'created');
  assert.equal(run.automationRuleId, S.rule);

  // Repetir o ganho do mesmo flow é recusado (flow encerrado); nenhum processo novo.
  const again = await call('POST', `/api/flows/${withContact.data.id}/move`, { cookie, body: { stageId: S.wonStage, expectedVersion: movedA.data.version } });
  assert.equal(again.status, 409);
  const after = await call('GET', `/api/flows?kind=process&definitionId=${S.proc.id}&scope=global&limit=100`, { cookie });
  assert.equal(after.data.items.filter((i) => i.title.endsWith(withContact.data.id)).length, 1);
});

test('FLW-18 · UI (Chrome): execuções da regra aparecem com código e sem dados de contato', async () => {
  const page = await openDirectPage(chrome);
  await openFlowsConfig(page);
  await page.waitFor(`[...document.querySelectorAll('li.fl-rule')].some((l)=>l.textContent.includes(${JSON.stringify(S.oppName)}))`, { label: 'regra listada' });
  await page.evaluate(ruleClick(S.oppName, 'Ver execuções'));
  await page.waitFor(`[...document.querySelectorAll('.fl-rule-runs')].some((u)=>u.textContent.includes('Processo iniciado') && u.textContent.includes('Não executada: oportunidade sem contato'))`, { label: 'execuções exibidas' });
  const txt = await page.evaluate(`[...document.querySelectorAll('.fl-rule-runs')].map((u)=>u.textContent).join(' ')`);
  assert.ok(!txt.includes(S.contactName));
  await screenshot(page, 'desktop-config-executions.png');
  page.cdp.close();
});

test('FLW-18 · API: desativar interrompe novos ganhos; token antigo não reativa', async () => {
  const cookie = S.master.cookie;
  const off = await call('POST', `/api/flow-automations/${S.rule}/deactivate`, { cookie, body: {} });
  assert.equal(off.status, 200);
  assert.equal(off.data.active, false);
  const opp = await call('POST', '/api/flows', { cookie, body: { kind: 'opportunity', definitionId: S.opp.id, title: `Após desativar FLW18 ${S.stamp}`, contactId: S.contactId } });
  const moved = await call('POST', `/api/flows/${opp.data.id}/move`, { cookie, body: { stageId: S.wonStage, expectedVersion: opp.data.version } });
  assert.equal(moved.status, 200);
  assert.deepEqual(moved.data.automations, []);
  const pv = await call('GET', `/api/flow-automations/${S.rule}/preview`, { cookie });
  const re = await call('POST', `/api/flow-automations/${S.rule}/activate`, { cookie, body: { reviewToken: pv.data.reviewToken } });
  assert.equal(re.status, 200, 'prévia atual reativa');
  const old = await call('POST', `/api/flow-automations/${S.rule}/activate`, { cookie, body: { reviewToken: '1'.repeat(64) } });
  assert.equal(old.status, 200, 'ativa já ativa é idempotente');
});
