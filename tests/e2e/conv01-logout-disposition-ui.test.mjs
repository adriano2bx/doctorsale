// CONV-01 · destino das conversas abertas ao sair · QA de navegador contra API e PostgreSQL reais (dados sintéticos).
// Pré-requisitos: API descartável (BASE_URL), frontend servido (APP_URL, mesma origem que o proxy /api),
// Postgres de teste com rótulo com.doctorsale.test=true (DOCTORSALE_TEST_DB_CONTAINER, nome doctorsale-test-*),
// Chrome (CHROME_BIN ou /usr/bin/google-chrome) e a senha de seed em SECRETS_DIR/seed_password.txt.
// Cenários: desktop 1440x900 (cancelar com Escape, foco preso, manter, enviar para pendentes) e mobile 390x844 (devolver à fila), agente sem
// conversas (sai direto). Verifica estado no banco após cada ação. Evidência em EVIDENCE_DIR (padrão: artifacts/qa/conv01-logout-disposition-20261210).
// Uso: node tests/e2e/conv01-logout-disposition-ui.test.mjs
// Código de saída: 0 somente se todos os cenários passam.
import assert from 'node:assert/strict';
import { randomInt, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchChrome, openDirectPage } from './ui-harness.mjs';
import { call, login, EMAIL, ORG_A, ORIGIN } from './helpers.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const EVID = path.resolve(ROOT, process.env.EVIDENCE_DIR ?? path.join('artifacts', 'qa', 'conv01-logout-disposition-20261210'));
const SHOTS = path.join(EVID, 'screenshots');
const APP = process.env.APP_URL ?? 'http://127.0.0.1:5274';
const DB = process.env.DOCTORSALE_TEST_DB_CONTAINER ?? '';
const SEED_PASSWORD_FILE = path.join(process.env.SECRETS_DIR ?? path.join(ROOT, 'secrets'), 'seed_password.txt');

const EXPECTED_DB_PROJECT = process.env.DOCTORSALE_TEST_DB_PROJECT ?? '';
assert.match(DB, /^[a-f0-9]{64}$|^doctorsale-[a-z0-9-]+-db-1$/, 'defina o container DB da stack de QA');
assert.match(EXPECTED_DB_PROJECT, /^doctorsale-(?:test|qa|verify|readiness|c11|dsp02|convlogout|conv32|prm|d42qa|firstclient|flw|ctt|preview|transfer-queue)[a-z0-9-]*$/, 'defina o projeto Compose QA esperado');
const DB_PROJECT = execFileSync('docker', ['inspect', '--format', '{{ index .Config.Labels "com.docker.compose.project" }}', DB], { encoding: 'utf8' }).trim();
assert.equal(DB_PROJECT, EXPECTED_DB_PROJECT, 'container Postgres pertence ao projeto Compose QA esperado');
const PASSWORD = fs.readFileSync(SEED_PASSWORD_FILE, 'utf8').trim();
fs.mkdirSync(SHOTS, { recursive: true });

const results = [];
const createdConversations = [];
const createdContacts = [];
const sql = (q) => execFileSync('docker', ['exec', '-i', DB, 'psql', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres', '-d', 'doctorsale', '-tAc', q], { encoding: 'utf8' }).trim();
const lit = (value) => `'${String(value).replaceAll("'", "''")}'`;
const sqlRows = (q) => sql(q).split('\n').filter(Boolean).map((l) => l.split('|'));
const userId = (email) => sql(`SELECT id FROM users WHERE email_norm = '${email}'`);
const convState = (ids) => sqlRows(`SELECT id, status, coalesce(assigned_user_id::text,'-'), queue_id, version FROM conversations WHERE id IN (${ids.map((i) => `'${i}'`).join(',')}) ORDER BY id`);
const activeSessions = (uid) => Number(sql(`SELECT count(*) FROM sessions WHERE user_id='${uid}' AND revoked_at IS NULL AND expires_at > now()`));

async function step(name, fn) {
  try {
    const detail = await fn();
    results.push({ name, status: 'PASS', detail: detail ?? null });
    console.log(`PASS ${name}`);
  } catch (err) {
    results.push({ name, status: 'FAIL', error: String(err?.message ?? err) });
    console.log(`FAIL ${name}: ${err?.message ?? err}`);
  }
}

async function shot(page, file) {
  const { data } = await page.cdp.send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(SHOTS, file), Buffer.from(data, 'base64'));
  return `screenshots/${file}`;
}

async function freshPage(chrome, width, height) {
  const page = await openDirectPage(chrome);
  await page.cdp.send('Network.clearBrowserCookies');
  await page.cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  return page;
}

async function loginUi(page, email) {
  await page.waitFor('!!document.querySelector("form.login") || !!document.querySelector(".topbar")', { label: 'tela inicial' });
  const logged = await page.evaluate('!!document.querySelector(".topbar")');
  if (logged) return;
  await page.setField('input[autocomplete="organization"]', ORG_A);
  await page.setField('input[type="email"]', email);
  await page.setField('input[type="password"]', PASSWORD);
  await page.click('button', 'Entrar');
  await page.waitFor('!!document.querySelector(".topbar")', { label: 'shell após login' });
}

const dialogState = (page) => page.evaluate(`(() => {
  const d = document.querySelector('[aria-labelledby="logout-disposition-title"]');
  if (!d) return null;
  const r = d.getBoundingClientRect();
  return {
    text: d.textContent.replace(/\\s+/g, ' ').trim(),
    buttons: [...d.querySelectorAll('button')].map((b) => (b.querySelector('b') ?? b).textContent.replace(/\\s+/g, ' ').trim()),
    activeInside: d.contains(document.activeElement),
    activeText: document.activeElement?.textContent?.trim() ?? '',
    fits: r.left >= 0 && r.right <= window.innerWidth + 0.5 && r.top >= 0 && r.bottom <= window.innerHeight + 0.5,
    rect: { w: Math.round(r.width), h: Math.round(r.height) },
  };
})()`);

async function setupAccepted(cookieEmail, n) {
  const auth = await login(ORG_A, cookieEmail);
  const { cookie } = auth;
  const entrada = auth.me.scope.queues.find((q) => q.name === 'Entrada');
  assert.ok(entrada, 'fila Entrada disponível para o agente');
  const ids = [];
  for (let i=0;i<n;i+=1) {
    const contactId=randomUUID();
    const conversationId=randomUUID();
    const phone=`00977${String(randomInt(0,100000000)).padStart(8,'0')}`;
    const label=`Contato Sintético CONV01 ${conversationId.slice(0,8)}`;
    const id=sql(`BEGIN;
      INSERT INTO public.contacts(id,organization_id,full_name,phone_digits,status,relationship,category)
      VALUES(${lit(contactId)},${lit(auth.me.org.id)},${lit(label)},${lit(phone)},'Ativo','Cliente','Cliente');
      INSERT INTO public.conversations(id,organization_id,contact_id,channel_id,queue_id,status,assigned_user_id,version)
      VALUES(${lit(conversationId)},${lit(auth.me.org.id)},${lit(contactId)},${lit(entrada.channelId)},${lit(entrada.id)},'fila',NULL,1)
      RETURNING id;
      COMMIT;`).split('\n').findLast((line)=>/^[0-9a-f-]{36}$/i.test(line));
    assert.equal(id,conversationId,'fixture sintética criada no tenant e fila esperados');
    createdContacts.push(contactId);
    createdConversations.push(conversationId);
    ids.push(conversationId);
  }
  for (const id of ids) {
    const r = await call('POST', `/api/conversations/${id}/accept`, { cookie, body: {} });
    assert.equal(r.status, 200, `aceite falhou (${r.status})`);
  }
  // Encerra a sessão de preparação (manter não altera atribuições), para que só a sessão de UI conte nos cenários.
  const end = await call('POST', '/api/auth/logout', { cookie, body: { disposition: 'manter' } });
  assert.equal(end.status, 204, `encerramento da sessão de preparação falhou (${end.status})`);
  return ids;
}

const chrome = await launchChrome();
try {
  // Cenário 1 · desktop: cancelar com Escape não derruba a sessão; Tab fica preso no diálogo; depois "Manter com o agente".
  await setupAccepted(EMAIL.agenteA, 2);
  const uidA = userId(EMAIL.agenteA);
  // Estado limpo de execuções anteriores interrompidas: revoga sessões antigas deste agente no banco de teste.
  sql(`UPDATE sessions SET revoked_at = now() WHERE user_id='${uidA}' AND revoked_at IS NULL`);
  assert.equal(activeSessions(uidA), 0, 'antes do cenário, nenhuma sessão ativa');
  // Conjunto real de conversas abertas do agente (inclui as do seed): a contagem esperada vem do banco.
  const idsDesktop = sqlRows(`SELECT id FROM conversations WHERE assigned_user_id='${uidA}' AND status='em_atendimento' ORDER BY id`).map((r) => r[0]);
  assert.ok(idsDesktop.length >= 2, 'fixture: agente com conversas abertas');
  const pageD = await freshPage(chrome, 1440, 900);
  await pageD.goto(APP);
  await step('desktop · login do agente com 2 conversas abertas', async () => {
    await loginUi(pageD, EMAIL.agenteA);
    const s = await shot(pageD, '01-desktop-logado.png');
    return { shot: s };
  });

  await step('desktop · Sair com conversas abre diálogo com contagem do servidor e as três destinações', async () => {
    await pageD.click('button', 'Sair');
    await pageD.waitFor('!!document.querySelector("[aria-labelledby=\\"logout-disposition-title\\"]")', { label: 'diálogo' });
    const st = await dialogState(pageD);
    assert.match(st.text, new RegExp(`Você tem ${idsDesktop.length} conversas abertas atribuídas a você`));
    assert.deepEqual(st.buttons, ['Manter com o agente', 'Devolver à fila', 'Enviar para pendentes', 'Cancelar'], 'opções fixas de CONV-01');
    assert.match(st.text, /privadas para você retomar/i, 'avisa que a pendência fica privada para o agente');
    assert.equal(st.activeText, 'Cancelar', 'foco inicial em Cancelar');
    const shotName = await shot(pageD, '02-desktop-dialogo.png');
    return { state: st, shot: shotName };
  });

  await step('desktop · Tab fica preso no diálogo (ciclo entre botões)', async () => {
    const seen = [];
    for (let i = 0; i < 4; i += 1) {
      await pageD.cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
      await pageD.cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
      const st = await dialogState(pageD);
      seen.push(st.activeText);
      assert.ok(st.activeInside, `foco saiu do diálogo ao pressionar Tab (${st.activeText})`);
    }
    return { focusCycle: seen };
  });

  await step('desktop · Escape cancela: diálogo fecha, sessão e atribuições permanecem', async () => {
    await pageD.cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await pageD.cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await pageD.waitFor('!document.querySelector("[aria-labelledby=\\"logout-disposition-title\\"]")', { label: 'diálogo fechado' });
    assert.equal(await pageD.evaluate('!!document.querySelector(".topbar")'), true, 'continua no shell');
    assert.equal(activeSessions(uidA) >= 1, true, 'sessão do agente segue ativa no banco');
    const st = convState(idsDesktop);
    assert.ok(st.every((r) => r[1] === 'em_atendimento' && r[2] === uidA), 'atribuições intactas após cancelar');
    return { states: st };
  });

  await step('desktop · cancelar pelo botão também mantém a sessão', async () => {
    await pageD.click('button', 'Sair');
    await pageD.waitFor('!!document.querySelector("[aria-labelledby=\\"logout-disposition-title\\"]")', { label: 'diálogo 2' });
    await pageD.click('button', 'Cancelar');
    await pageD.waitFor('!document.querySelector("[aria-labelledby=\\"logout-disposition-title\\"]")', { label: 'fechar' });
    assert.equal(await pageD.evaluate('!!document.querySelector(".topbar")'), true);
    return null;
  });

  await step('desktop · "Manter com o agente" revoga sessão e mantém atribuições', async () => {
    await pageD.click('button', 'Sair');
    await pageD.waitFor('!!document.querySelector("[aria-labelledby=\\"logout-disposition-title\\"]")', { label: 'diálogo 3' });
    await pageD.click('button', 'Manter com o agente', { exact: false });
    await pageD.waitFor('!!document.querySelector("form.login")', { label: 'tela de login' });
    const st = convState(idsDesktop);
    assert.ok(st.every((r) => r[1] === 'em_atendimento' && r[2] === uidA), 'manter: atribuição preservada');
    assert.equal(activeSessions(uidA), 0, 'manter: sessão revogada');
    const shotName = await shot(pageD, '03-desktop-apos-manter.png');
    return { states: st, shot: shotName };
  });

  // Cenário 2 · mobile: "Devolver à fila" com sessão nova.
  const pageM = await freshPage(chrome, 390, 844);
  await pageM.goto(APP);
  await step('mobile · login com as mesmas 2 conversas atribuídas', async () => {
    await loginUi(pageM, EMAIL.agenteA);
    return { shot: await shot(pageM, '04-mobile-logado.png') };
  });

  await step('mobile · diálogo cabe na viewport e "Devolver à fila" coloca conversas na fila sem responsável', async () => {
    const before = convState(idsDesktop);
    const t0 = sql('SELECT clock_timestamp()');
    await pageM.click('button', 'Sair');
    await pageM.waitFor('!!document.querySelector("[aria-labelledby=\\"logout-disposition-title\\"]")', { label: 'diálogo mobile' });
    const st = await dialogState(pageM);
    assert.equal(st.fits, true, `diálogo fora da viewport: ${JSON.stringify(st.rect)}`);
    const shotDialog = await shot(pageM, '05-mobile-dialogo.png');
    await pageM.click('button', 'Devolver à fila', { exact: false });
    await pageM.waitFor('!!document.querySelector("form.login")', { label: 'login após devolver' });
    const after = convState(idsDesktop);
    for (const [i, row] of after.entries()) {
      assert.equal(row[1], 'fila');
      assert.equal(row[2], '-', 'responsável limpo');
      assert.equal(row[3], before[i][3], 'queue_id preservado');
      assert.equal(Number(row[4]), Number(before[i][4]) + 1, 'versão incrementada uma vez');
    }
    assert.equal(activeSessions(uidA), 0, 'devolver: sessão revogada');
    const trail = Number(sql(`SELECT count(*) FROM audit_events WHERE action='conversation_returned_to_queue' AND created_at >= '${t0}' AND object_id = ANY(ARRAY[${idsDesktop.map((i) => `'${i}'`).join(',')}]::text[])`));
    assert.equal(trail, idsDesktop.length, 'uma trilha de devolução por conversa');
    return { dialog: st, states: after, auditTrail: trail, shot: shotDialog, shotAfter: await shot(pageM, '06-mobile-apos-devolver.png') };
  });

  await step('desktop · "Enviar para pendentes" mantém pendências privadas ao agente e encerra a sessão', async () => {
    const ids = await setupAccepted(EMAIL.agenteA, 1);
    const pageP = await freshPage(chrome, 1440, 900);
    await pageP.goto(APP);
    await loginUi(pageP, EMAIL.agenteA);
    await pageP.click('button', 'Sair');
    await pageP.waitFor('!!document.querySelector("[aria-labelledby=\\"logout-disposition-title\\"]")', { label: 'diálogo pendentes' });
    await pageP.click('button', 'Enviar para pendentes', { exact: false });
    await pageP.waitFor('!!document.querySelector("form.login")', { label: 'login após pendentes' });
    const states = convState(ids);
    assert.equal(states[0][1], 'pendente');
    assert.equal(states[0][2], uidA, 'atribuição preservada para retomada');
    assert.equal(activeSessions(uidA), 0, 'sessão revogada');
    const pending = sqlRows(`SELECT visibility, coalesce(note,'-'), created_by_user_id FROM conversation_pendencies WHERE conversation_id='${ids[0]}' AND resolved_at IS NULL`)[0];
    assert.equal(pending[0], 'agente');
    assert.equal(pending[1], '-');
    assert.equal(pending[2], uidA);
    await pageP.close();
    return { state: states[0], visibility: pending[0], note: pending[1] };
  });

  // Cenário 3 · agente sem conversas abertas: sai direto, sem diálogo.
  await step('agente sem conversas: Sair vai direto para o login, sem diálogo', async () => {
    const pageZ = await freshPage(chrome, 1440, 900);
    await pageZ.goto(APP);
    await loginUi(pageZ, EMAIL.semFila);
    await pageZ.click('button', 'Sair');
    await new Promise((r) => setTimeout(r, 800));
    const diag = await pageZ.evaluate(`({ login: !!document.querySelector('form.login'), dialog: !!document.querySelector('[aria-labelledby="logout-disposition-title"]'), alert: document.querySelector('[role="alert"]')?.textContent ?? null, top: !!document.querySelector('.topbar') })`);
    await pageZ.waitFor('!!document.querySelector("form.login")', { label: `login direto (estado: ${JSON.stringify(diag)})` });
    const dialogPresent = await pageZ.evaluate('!!document.querySelector("[aria-labelledby=\\"logout-disposition-title\\"]")');
    assert.equal(dialogPresent, false, 'sem diálogo sem conversas');
    return null;
  });
} finally {
  await chrome.close();
  if(createdConversations.length){
    const convArray=`ARRAY[${createdConversations.map(lit).join(',')}]::uuid[]`;
    const contactArray=`ARRAY[${createdContacts.map(lit).join(',')}]::uuid[]`;
    sql(`BEGIN;
      DELETE FROM public.conversation_events WHERE conversation_id=ANY(${convArray});
      DELETE FROM public.messages WHERE conversation_id=ANY(${convArray});
      DELETE FROM public.conversation_pendencies WHERE conversation_id=ANY(${convArray});
      DELETE FROM public.audit_events WHERE object_type='conversation' AND object_id=ANY(ARRAY[${createdConversations.map(lit).join(',')}]::text[]);
      DELETE FROM public.conversations WHERE id=ANY(${convArray});
      DELETE FROM public.contacts WHERE id=ANY(${contactArray});
    COMMIT;`);
  }
}

const failed = results.filter((r) => r.status !== 'PASS');
fs.writeFileSync(path.join(EVID, 'results.json'), JSON.stringify({ generatedAt: new Date().toISOString(), origin: APP, api: ORIGIN, results }, null, 2));
console.log(`RESUMO ${results.length - failed.length}/${results.length} PASS`);
process.exit(failed.length ? 1 : 0);
