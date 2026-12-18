// FLW-19 · smoke visual do responsável padrão na configuração e criação de processo.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { login, call, EMAIL, ORG_A, SEED_PASSWORD } from './helpers.mjs';
import { launchChrome, openDirectPage } from './ui-harness.mjs';

const BASE = process.env.BASE_URL;
const APP = process.env.APP_URL ?? BASE;
if (!BASE) throw new Error('BASE_URL obrigatório');
let chrome;
let page;

test('configuração mostra o padrão e a criação explica que a atribuição ainda está indisponível', async () => {
  const master = await login(ORG_A, EMAIL.master);
  const users = await call('GET', '/api/contact-assignment-options', { cookie: master.cookie });
  assert.equal(users.status, 200, users.raw);
  const defaultUser = users.data.items.find((u) => u.id !== master.me.user.id);
  assert.ok(defaultUser, 'fixture exige outro usuário ativo');
  const suffix = Date.now().toString(36);
  const created = await call('POST', '/api/flow-definitions', {
    cookie: master.cookie, body: { kind: 'process', name: `Processo padrão UI ${suffix}` },
  });
  assert.equal(created.status, 201, created.raw);
  const definitionId = created.data.id;
  for (const stage of [
    { name: 'Etapa inicial', percent: 0, role: 'open' },
    { name: 'Finalizado', percent: 100, role: 'finished' },
    { name: 'Perdido', percent: 100, role: 'lost' },
    { name: 'Cancelado', percent: 100, role: 'cancelled' },
  ]) {
    const r = await call('POST', `/api/flow-definitions/${definitionId}/stages`, { cookie: master.cookie, body: stage });
    assert.equal(r.status, 201, r.raw);
  }
  assert.equal((await call('PATCH', `/api/flow-definitions/${definitionId}`, { cookie: master.cookie, body: { active: true } })).status, 200);
  assert.equal((await call('PATCH', `/api/flow-definitions/${definitionId}`, { cookie: master.cookie, body: { defaultResponsibleUserId: defaultUser.id } })).status, 200);

  chrome = await launchChrome();
  page = await openDirectPage(chrome);
  await page.goto(`${APP}/`);
  await page.waitFor('!!document.querySelector("form")', { label: 'formulário de login' });
  await page.setFieldByLabel('Código da organização', ORG_A);
  await page.setFieldByLabel('E-mail', EMAIL.master);
  await page.setFieldByLabel('Senha', SEED_PASSWORD);
  await page.click('button', 'Entrar');
  await page.waitFor('!!document.querySelector(".q-tabs") || !!document.querySelector("nav")', { timeout: 15000, label: 'shell após login' });
  await page.click('button', 'Flows', { exact: false });
  await page.waitFor('!!document.querySelector(".fl")', { timeout: 10000, label: 'módulo Flows' });
  await page.click('button', 'Configuração');
  try {
    await page.waitFor(`!![...document.querySelectorAll("li.fl-cfg-row")].find((li) => li.querySelector("input")?.value === ${JSON.stringify(created.data.name)})`, { label: 'modelo na configuração' });
  } catch (error) {
    const state = await page.evaluate(`JSON.stringify({rows:[...document.querySelectorAll('li.fl-cfg-row')].map(li=>li.textContent), body:document.body.innerText.slice(0,1800), errors:window.__qaPageErrors??[]})`);
    throw new Error(`${error.message}; estado UI: ${state}`);
  }
  await page.waitFor(`(() => {
    const row = [...document.querySelectorAll('li.fl-cfg-row')].find((li) => li.querySelector('input')?.value === ${JSON.stringify(created.data.name)});
    return row?.querySelector('select')?.value === ${JSON.stringify(defaultUser.id)};
  })()`, { label: 'responsável padrão carregado na configuração' });
  const selectedDefault = await page.evaluate(`(() => {
    const row = [...document.querySelectorAll('li.fl-cfg-row')].find((li) => li.querySelector('input')?.value === ${JSON.stringify(created.data.name)});
    return row?.querySelector('select')?.value ?? null;
  })()`);
  assert.equal(selectedDefault, defaultUser.id);

  await page.click('button', 'Configuração');
  await page.click('.fl-tabs button', 'Processos');
  await page.click('button', 'Novo flow');
  await page.waitFor('!!document.querySelector("#fl-create-title")', { label: 'formulário de novo flow' });
  await page.setFieldByLabel('Modelo', definitionId, { within: '.fl-detail form' });
  await page.waitFor(`document.body.textContent.includes(${JSON.stringify(defaultUser.name)}) && document.body.textContent.includes('Atribuir manualmente a outra pessoa exige flow.assign.')`, { label: 'aviso do responsável padrão sem permissão de atribuição' });
  const title = `Processo criado pela UI ${suffix}`;
  await page.setFieldByLabel('Título', title, { within: '.fl-detail form' });
  await page.click('button', 'Criar flow');
  await page.waitFor("document.body.textContent.includes('A atribuição automática está indisponível enquanto flow.assign continuar como proposta')", { timeout: 5000, label: 'motivo de atribuição indisponível' });
  assert.equal(await page.evaluate('!!document.querySelector("#fl-create-title")'), true, 'formulário permanece aberto após recusa local');
  const list = await call('GET', `/api/flows?scope=mine&definitionId=${definitionId}`, { cookie: master.cookie });
  assert.equal(list.status, 200, list.raw);
  assert.equal(list.data.items.some((item) => item.title === title), false, 'recusa não cria Flow com responsável fora da visão');
});

test.after(async () => { await page?.close(); await chrome?.close(); });
