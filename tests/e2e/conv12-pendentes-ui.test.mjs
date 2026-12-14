// CONV-12 · Enviar conversa para pendentes · QA de navegador contra API e PostgreSQL reais (dados sintéticos).
// Pré-requisitos: API de teste (BASE_URL), frontend servido na mesma origem do proxy /api (APP_URL), Postgres de teste
// com o banco migrado e semeado (DOCTORSALE_E2E_DB_CONTAINER, DOCTORSALE_E2E_DB_NAME), fixtures sintéticos do CONV-12
// aplicados, Chrome (CHROME_BIN ou /usr/bin/google-chrome) e a senha de seed em SECRETS_DIR/seed_password.txt.
// Cenários: desktop 1440x900 (lista Pendentes, filtros, gate de janela 24 h, retomada, lembrete no sino, envio com observação, timeline)
// e mobile 390x844 (sem rolagem horizontal). Privacidade: agente B não vê pendência "Do agente" de A.
// Evidência: EVIDENCE_DIR (padrão artifacts/qa/conv12-pendentes-20261210) com capturas e results.json.
// Uso: node tests/e2e/conv12-pendentes-ui.test.mjs. Código de saída 0 somente se todos os cenários passam.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertDistBuilt, launchChrome, openDirectPage } from './ui-harness.mjs';
import { EMAIL, ORG_A, SEED_PASSWORD } from './helpers.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const EVID = path.resolve(ROOT, process.env.EVIDENCE_DIR ?? path.join('artifacts', 'qa', 'conv12-pendentes-20261210'));
const SHOTS = path.join(EVID, 'screenshots');
const APP = process.env.APP_URL ?? 'http://127.0.0.1:18121';
const DB = process.env.DOCTORSALE_E2E_DB_CONTAINER ?? '';
const DB_NAME = process.env.DOCTORSALE_E2E_DB_NAME ?? 'doctorsale_e2e';
assert.ok(DB, 'defina DOCTORSALE_E2E_DB_CONTAINER (Postgres de teste)');
assertDistBuilt();
fs.mkdirSync(SHOTS, { recursive: true });

const NAME = {
  ativa: 'Contato Sintético E2E Ativa',
  publica: 'Contato Sintético E2E Pública',
  doAgente: 'Contato Sintético E2E Do agente',
  publicaJanela: 'Contato Sintético E2E Pública Janela',
};
const NOTE_SENT = `Observação sintética QA ${Date.now().toString(36)}`;
const sql = (q) => execFileSync('docker', ['exec', '-i', DB, 'psql', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres', '-d', DB_NAME, '-tAc', q], { encoding: 'utf8' }).trim();
const convByName = (fullName) => sql(`SELECT c.id || '|' || c.status || '|' || coalesce(c.pending_visibility,'-') || '|' || coalesce(u.email_norm,'-')
  FROM conversations c JOIN contacts ct ON ct.id = c.contact_id LEFT JOIN users u ON u.id = c.assigned_user_id
  WHERE ct.full_name = '${fullName}'`);
const idOf = (fullName) => convByName(fullName).split('|')[0];
const stateOf = (fullName) => convByName(fullName).split('|').slice(1, 3).join('|');

// Estado conhecido: reaplica o fixture sintético (idempotente) antes de cada execução.
const FIXTURES = path.join(path.dirname(fileURLToPath(import.meta.url)), 'conv12-pendentes.fixtures.sql');
execFileSync('docker', ['exec', '-i', DB, 'psql', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres', '-d', DB_NAME, '-q'], { input: fs.readFileSync(FIXTURES), encoding: 'utf8' });

const results = [];
async function step(name, fn) {
  try {
    const detail = await fn();
    results.push({ name, status: 'PASS', detail: detail ?? null });
    console.log(`PASS ${name}`);
  } catch (err) {
    results.push({ name, status: 'FAIL', detail: String(err.message ?? err) });
    console.log(`FAIL ${name}: ${err.message ?? err}`);
  }
}

async function shot(page, file) {
  const { data } = await page.cdp.send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(SHOTS, file), Buffer.from(data, 'base64'));
  return `screenshots/${file}`;
}

async function uiLogin(page, email) {
  await page.goto(`${APP}/`);
  await page.waitFor('!!document.querySelector("form")', { label: 'formulário de login' });
  await page.setFieldByLabel('Código da organização', ORG_A);
  await page.setFieldByLabel('E-mail', email);
  await page.setFieldByLabel('Senha', SEED_PASSWORD);
  await page.click('button', 'Entrar');
  await page.waitFor('!!document.querySelector(".q-tabs") || !!document.querySelector("nav")', { timeout: 15000, label: 'shell após login' });
}

async function openAtendimento(page) {
  await page.click('button', 'Atendimento', { exact: false });
  await page.waitFor('!!document.querySelector(".q-tabs")', { timeout: 10000, label: 'aba de filas' });
}

/** Clique pelo nome exato do contato (elemento .nm). Evita casar "Pública" com "Pública Janela". */
async function clickItemByName(page, selector, name) {
  const ok = await page.evaluate(`(() => {
    const el = [...document.querySelectorAll(${JSON.stringify(selector)})]
      .find((e) => e.querySelector('.nm') && e.querySelector('.nm').textContent.trim() === ${JSON.stringify(name)});
    if (!el) return false;
    el.click();
    return true;
  })()`);
  if (!ok) {
    const visiveis = await page.evaluate(`[...document.querySelectorAll(${JSON.stringify(selector)})].map((e) => (e.querySelector('.nm') ? e.querySelector('.nm').textContent.trim() : '?'))`);
    throw new Error(`item não encontrado: ${name} (visíveis: ${JSON.stringify(visiveis)})`);
  }
}

const listNames = (page) => page.evaluate(`[...document.querySelectorAll('.cp-item .nm')].map((e) => e.textContent.trim())`);

async function run() {
  const chrome = await launchChrome();
  let page = null;
  try {
    // ---------- Desktop: agente A ----------
    page = await openDirectPage(chrome);
    await page.cdp.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await step('login do agente A e abertura de Atendimento', async () => {
      await uiLogin(page, EMAIL.agenteA);
      await openAtendimento(page);
    });

    await step('CTT-28: tags profissionais aparecem no cabeçalho da conversa', async () => {
      await page.click('button[role="tab"]', 'Minhas Conversas');
      await page.waitFor(`[...document.querySelectorAll('.qc .nm')].some((e) => e.textContent.trim() === ${JSON.stringify(NAME.ativa)})`, { timeout: 8000, label: 'conversa para cabeçalho CTT-28' });
      await clickItemByName(page, '.qc', NAME.ativa);
      await page.waitFor('!!document.querySelector(".ch-h .professional-tags") && [...document.querySelectorAll(".ch-h .professional-tags button")].some(b=>b.textContent.includes("Incluir Tag Profissional"))', { timeout: 10000, label: 'controle de tag profissional no cabeçalho' });
      const header=await page.evaluate('document.querySelector(".ch-h .professional-tags")?.textContent.trim()');
      assert.match(header,/Incluir Tag Profissional/);
      await page.click('button[role="tab"]','Pendentes');
    });

    await step('aba Pendentes lista pública da fila, própria "Do agente" e não lista conversa em atendimento', async () => {
      await page.click('button[role="tab"]', 'Pendentes');
      await page.waitFor('document.querySelectorAll(".cp-item").length >= 3', { timeout: 10000, label: 'itens de pendentes' });
      const names = await listNames(page);
      for (const n of [NAME.publica, NAME.doAgente, NAME.publicaJanela]) assert.ok(names.includes(n), `lista sem ${n}`);
      assert.ok(!names.includes(NAME.ativa), 'conversa em atendimento não aparece em Pendentes');
      const badges = await page.evaluate(`[...document.querySelectorAll('.cp-item')].map((e) => e.textContent).join(' ')`);
      assert.ok(/Janela 24 h fechada/.test(badges), 'badge de janela fechada aparece');
      return { itens: names.length, visibilidadeDoAgenteDoRemetente: names.includes(NAME.doAgente) };
    });
    results[results.length - 1].screenshot = await shot(page, 'desktop-01-pendentes-lista.png');

    await step('filtro "Do agente" mostra só a pendência do remetente', async () => {
      await page.click('.cp-seg-btn', 'Do agente');
      await page.waitFor('document.querySelectorAll(".cp-item").length === 1', { timeout: 8000, label: 'filtro Do agente' });
      const names = await listNames(page);
      assert.deepEqual(names, [NAME.doAgente]);
    });

    await step('gate da janela 24 h: retomada bloqueada, sem template, pendência intacta', async () => {
      await clickItemByName(page, '.cp-item', NAME.doAgente);
      await page.waitFor('!!document.querySelector(".cp-bar")', { timeout: 8000, label: 'barra de pendência' });
      const gate = await page.text('.cp-gate');
      assert.match(gate, /Janela de 24 h fechada/);
      assert.match(gate, /nenhum template ou mensagem é criado/);
      const disabled = await page.evaluate('document.querySelector(".cp-bar .accept").disabled');
      assert.equal(disabled, true, 'botão Retomar desabilitado pelo gate');
      assert.match(stateOf(NAME.doAgente), /^pendente\|agente$/);
    });
    results[results.length - 1].screenshot = await shot(page, 'desktop-02-gate-janela-fechada.png');

    await step('retomada com janela aberta: responsável muda, pendência resolvida, observação apagada no banco', async () => {
      await page.click('.cp-seg-btn', 'Todas');
      await page.waitFor('document.querySelectorAll(".cp-item").length >= 3', { timeout: 8000, label: 'todas as pendências' });
      await clickItemByName(page, '.cp-item', NAME.publica);
      await page.waitFor('!!document.querySelector(".cp-bar .accept") && !document.querySelector(".cp-bar .accept").disabled', { timeout: 8000, label: 'Retomar habilitado' });
      await page.click('.cp-bar .accept', 'Retomar conversa', { exact: false });
      await page.waitFor('document.body.textContent.includes("Conversa retomada")', { timeout: 10000, label: 'aviso de retomada' });
      const state = stateOf(NAME.publica);
      assert.equal(state, 'em_atendimento|-', 'estado após retomada');
      assert.equal(sql(`SELECT count(*) FROM conversation_pendencies cp JOIN conversations c ON c.id=cp.conversation_id JOIN contacts ct ON ct.id=c.contact_id WHERE ct.full_name='${NAME.publica}' AND cp.resolved_at IS NOT NULL AND cp.note IS NULL`), '1');
      assert.equal(sql(`SELECT count(*) FROM conversation_events WHERE conversation_id='${idOf(NAME.publica)}' AND kind='retomada' AND label='Retomada da pendência'`), '1');
      return { estado: state };
    });
    results[results.length - 1].screenshot = await shot(page, 'desktop-03-retomada-ok.png');

    await step('envio para pendentes com observação: modal, Pública, observação no banco e timeline sem conteúdo', async () => {
      await page.click('button[role="tab"]', 'Minhas Conversas');
      // Espera a lista da visão Minhas (não a Entrada, que também usa .qc) trazer a conversa alvo.
      await page.waitFor(`[...document.querySelectorAll('.qc .nm')].some((e) => e.textContent.trim() === ${JSON.stringify(NAME.ativa)})`, { timeout: 8000, label: 'Minhas Conversas com a conversa alvo' });
      await clickItemByName(page, '.qc', NAME.ativa);
      await page.waitFor('!!Array.from(document.querySelectorAll("button")).find((b) => b.textContent.trim() === "Enviar para pendentes")', { timeout: 8000, label: 'botão Enviar para pendentes' });
      await page.click('button', 'Enviar para pendentes');
      await page.waitFor('!!document.querySelector(\'[role="dialog"]\')', { timeout: 5000, label: 'modal' });
      const modal = await page.text('[role="dialog"]');
      assert.match(modal, /A pendência é de quem\?/);
      assert.match(modal, /Do agente/);
      assert.match(modal, /Pública/);
      assert.match(modal, /Observação \(opcional\)/);
      assert.match(modal, /Lembrar em \(opcional\)/);
      results.push({ name: 'modal Enviar para pendentes aberto (captura)', status: 'PASS', detail: null, screenshot: await shot(page, 'desktop-04a-modal-enviar-pendentes.png') });
      results[results.length - 1].name = 'modal Enviar para pendentes aberto (captura)';
      assert.equal(await page.evaluate('document.querySelector("[role=\\"dialog\\"] textarea").maxLength'), 300, 'limite explícito de 300 caracteres');
      await page.evaluate('document.querySelector(\'input[name^="pdv-"][value="publica"]\').click()');
      await page.setField('textarea', NOTE_SENT, { within: '[role="dialog"]' });
      const reminderLocal = await page.evaluate(`(() => { const d=new Date(Date.now()+7200000); const z=n=>String(n).padStart(2,'0'); return d.getFullYear()+'-'+z(d.getMonth()+1)+'-'+z(d.getDate())+'T'+z(d.getHours())+':'+z(d.getMinutes()); })()`);
      await page.setField('input[type="datetime-local"]', reminderLocal, { within: '[role="dialog"]' });
      assert.equal(await page.valueByLabel('Lembrar em (opcional)', { within: '[role="dialog"]' }), reminderLocal, 'campo de data/hora recebe o valor escolhido');
      await page.click('button', 'Enviar para pendentes', { within: '[role="dialog"]' });
      await page.waitFor('document.body.textContent.includes("enviada para pendentes")', { timeout: 10000, label: 'aviso de envio' });
      assert.equal(stateOf(NAME.ativa), 'pendente|publica');
      assert.equal(sql(`SELECT count(*) FROM conversation_pendencies cp JOIN conversations c ON c.id=cp.conversation_id JOIN contacts ct ON ct.id=c.contact_id WHERE ct.full_name='${NAME.ativa}' AND cp.resolved_at IS NULL AND cp.note='${NOTE_SENT}'`), '1');
      assert.equal(sql(`SELECT count(*) FROM conversation_pendencies cp JOIN conversations c ON c.id=cp.conversation_id JOIN contacts ct ON ct.id=c.contact_id WHERE ct.full_name='${NAME.ativa}' AND cp.resolved_at IS NULL AND cp.remind_at > now()+interval '1 hour' AND cp.created_by_user_id=(SELECT id FROM users WHERE email_norm='${EMAIL.agenteA}')`), '1', 'data/hora futura gravada para o criador');
      const reminderList = await page.evaluate(`fetch('/api/conversations/pending-reminders').then(r=>r.json())`);
      assert.ok(!reminderList.items.some((x) => x.conversationId === idOf(NAME.ativa)), 'API não deve expor conteúdo ou ID da conversa no alerta');
      assert.ok(reminderList.items.every((x) => !('conversationId' in x)), 'contrato do alerta não inclui id da conversa');
      // Timeline: rótulo fixo, sem a observação. A observação só aparece na barra de pendência (não na linha do tempo).
      await page.click('.dt-tabs button', 'Histórico');
      await page.waitFor('document.body.textContent.includes("Enviada para pendentes")', { timeout: 8000, label: 'evento na timeline' });
      const leak = await page.evaluate(`(() => {
        const note = ${JSON.stringify(NOTE_SENT)};
        return [...document.querySelectorAll('*')].filter((e) => e.childElementCount === 0 && e.textContent.includes(note)).filter((e) => !e.closest('.cp-bar')).length;
      })()`);
      assert.equal(leak, 0, 'observação fora da barra de pendência (vazamento para timeline/histórico)');
      assert.equal(sql(`SELECT count(*) FROM conversation_events WHERE label LIKE '%${NOTE_SENT}%'`), '0');
      assert.equal(sql(`SELECT count(*) FROM audit_events WHERE detail::text LIKE '%${NOTE_SENT}%'`), '0');
    });
    results[results.length - 1].screenshot = await shot(page, 'desktop-04-enviada-com-observacao.png');

    await step('lembrete vencido aparece no sino sem dados do contato e permite baixa', async () => {
      const id = idOf(NAME.ativa);
      const unreadBefore = await page.evaluate(`(() => {
        const label = document.querySelector('button[aria-label^="Lembretes"]')?.getAttribute('aria-label') ?? '';
        return Number(label.match(/, (\\d+) não lidos/)?.[1] ?? 0);
      })()`);
      sql(`UPDATE conversation_pendencies SET remind_at=now()-interval '1 second' WHERE conversation_id='${id}' AND resolved_at IS NULL AND remind_at IS NOT NULL`);
      assert.equal(sql(`SELECT count(*) FROM conversation_pendencies WHERE conversation_id='${id}' AND resolved_at IS NULL AND remind_at<=now()`), '1', 'lembrete salvo e vencido para testar a notificação');
      const unreadAfter = unreadBefore + 1;
      await page.waitFor(`document.querySelector('button[aria-label^="Lembretes"]')?.getAttribute('aria-label').includes('${unreadAfter} não lidos')`, { timeout: 30000, label: 'contador de lembretes no sino' });
      await page.click('button[aria-label^="Lembretes"]');
      await page.waitFor('document.body.textContent.includes("Pendência para retomar")', { timeout: 5000, label: 'alerta de pendência no sino' });
      const text = await page.text('.notification-popover');
      assert.ok(!text.includes(NAME.ativa) && !text.includes(NOTE_SENT), 'alerta não revela contato nem observação');
      const clickedPendingRead = await page.evaluate(`(() => {
        const item = [...document.querySelectorAll('.notification-popover li')].find((li) => li.textContent.includes('Pendência para retomar'));
        const button = [...(item?.querySelectorAll('button') ?? [])].find((b) => b.textContent.includes('Marcar lido'));
        button?.click();
        return !!button;
      })()`);
      assert.equal(clickedPendingRead, true, 'localiza e baixa especificamente o lembrete de pendência');
      assert.equal(sql(`SELECT count(*) FROM conversation_pendencies WHERE conversation_id='${id}' AND reminder_read_at IS NOT NULL AND resolved_at IS NULL`), '1', 'leitura fica persistida');
      return { alertaInternoSemConteudoDoContato: true };
    });

    await step('mobile 390x844: Pendentes sem rolagem horizontal', async () => {
      await page.cdp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: false });
      await page.waitFor('window.innerWidth <= 400', { timeout: 5000, label: 'viewport 390' });
      await page.click('button[role="tab"]', 'Pendentes');
      await page.waitFor('document.querySelectorAll(".cp-item").length >= 1', { timeout: 8000, label: 'lista mobile' });
      const overflow = await page.evaluate('document.documentElement.scrollWidth - window.innerWidth');
      assert.ok(overflow <= 1, `rolagem horizontal de ${overflow}px no mobile`);
      return { overflowPx: overflow };
    });
    results[results.length - 1].screenshot = await shot(page, 'mobile-01-pendentes-390.png');

    await step('nenhum erro de runtime no navegador (agente A)', async () => {
      assert.deepEqual(page.pageErrors, [], `erros: ${page.pageErrors.join(' | ')}`);
    });
    await page.close();

    // ---------- Privacidade: agente B não vê a pendência "Do agente" do agente A ----------
    const chromeB = await launchChrome();
    const pageB = await openDirectPage(chromeB);
    try {
      await pageB.cdp.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
      await step('privacidade: agente B não lista nem abre a pendência "Do agente" de A', async () => {
        await uiLogin(pageB, EMAIL.agenteB);
        await openAtendimento(pageB);
        await pageB.click('button[role="tab"]', 'Pendentes');
        await pageB.waitFor('document.querySelector(".cp-list") !== null', { timeout: 8000, label: 'lista de pendentes de B' });
        await pageB.waitFor('!document.body.textContent.includes("Carregando")', { timeout: 8000, label: 'carregamento da lista' });
        const names = await listNames(pageB);
        assert.ok(!names.includes(NAME.doAgente), 'pendência Do agente vazou para outro agente');
      const reminders = await pageB.evaluate(`fetch('/api/conversations/pending-reminders').then(r=>r.json())`);
      assert.equal(reminders.items.length, 0, 'agente B não recebe o lembrete criado por A');
        return { itensVistosPorB: names.length };
      });
      await step('privacidade: agente B não consegue abrir a pendência "Do agente" de A pela API', async () => {
        const id = idOf(NAME.doAgente);
        const status = await pageB.evaluate(`fetch('/api/conversations/${id}', { credentials: 'same-origin' }).then((r) => r.status)`);
        assert.equal(status, 404, 'pendência alheia responde 404 genérico');
      });
      results[results.length - 1].screenshot = await shot(pageB, 'desktop-05-agente-b-sem-pendencia-alheia.png');
    } finally {
      await pageB.close();
      await chromeB.close();
    }
  } finally {
    if (page) await page.close().catch(() => undefined);
    await chrome.close();
  }

  fs.writeFileSync(path.join(EVID, 'results.json'), JSON.stringify({ app: APP, cases: results }, null, 2));
  const failed = results.filter((r) => r.status !== 'PASS');
  console.log(JSON.stringify({ total: results.length, failed: failed.length }));
  if (failed.length) process.exitCode = 1;
}

run().catch((err) => {
  console.error(`FALHA GERAL: ${err.message}`);
  process.exitCode = 1;
});
