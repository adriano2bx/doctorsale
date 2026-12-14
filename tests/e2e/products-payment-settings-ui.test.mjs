// Smoke da configuração de regras de pagamento em Configurações; dados sintéticos e tenant QA.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { login, call, EMAIL, ORG_A, SEED_PASSWORD } from './helpers.mjs';
import { launchChrome, openDirectPage } from './ui-harness.mjs';

const BASE = process.env.BASE_URL;
if (!BASE) throw new Error('BASE_URL deve apontar para QA isolado');
let chrome;
let masterCookie;
let categoryId;
let ruleId;
let ruleName;

before(async () => { chrome = await launchChrome(); });
after(async () => {
  await chrome?.close();
  if (masterCookie && !ruleId && ruleName) {
    const listed = await call('GET', '/api/products/payment-rules', { cookie: masterCookie });
    ruleId = listed.data?.items?.find(item => item.name === ruleName)?.id;
  }
  if (masterCookie && ruleId) await call('DELETE', `/api/products/payment-rules/${ruleId}`, { cookie: masterCookie });
  if (masterCookie && categoryId) await call('DELETE', `/api/products/categories/${categoryId}`, { cookie: masterCookie });
});

test('C-11: criar e editar regra categorizada em Configurações › Produtos e Serviços', async () => {
  const master = await login(ORG_A, EMAIL.master);
  masterCookie = master.cookie;
  const suffix = Date.now().toString(36);
  const category = await call('POST', '/api/products/categories', {
    cookie: master.cookie, body: { name: `Categoria pagamento ${suffix}` },
  });
  assert.equal(category.status, 201);
  categoryId = category.data.id;

  const page = await openDirectPage(chrome);
  await page.goto(BASE);
  await page.waitFor('!!document.querySelector(".login")', { label: 'login' });
  await page.setFieldByLabel('Código da organização', ORG_A);
  await page.setFieldByLabel('E-mail', EMAIL.master);
  await page.setFieldByLabel('Senha', SEED_PASSWORD);
  await page.click('button.primary', 'Entrar');
  await page.waitFor('[...document.querySelectorAll(".nav")].some(b=>b.textContent.includes("Configurações"))', { label: 'menu Configurações' });
  await page.click('.nav', 'Configurações', { exact: false });
  await page.waitFor('[...document.querySelectorAll(".cfg-item")].some(b=>b.textContent.includes("Regras de pagamento"))', { label: 'atalho de regras de pagamento' });
  const settingsLink = await page.evaluate('JSON.stringify([...document.querySelectorAll(".cfg-item")].filter(b=>b.textContent.includes("Regras de pagamento")).map(b=>({text:b.textContent,disabled:b.disabled,rect:(()=>{const r=b.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height}})()})))');
  assert.notEqual(settingsLink, '[]', `atalho não renderizado: ${settingsLink}`);
  assert.equal(JSON.parse(settingsLink)[0].disabled, false, `atalho sem acesso: ${settingsLink}`);
  await page.click('.cfg-item', 'Regras de pagamento', { exact: false });
  await page.waitFor('document.body.textContent.includes("Configure métodos aceitos")', { label: 'seção de pagamento carregada' });
  await page.waitFor('[...document.querySelectorAll("button")].some(b=>b.textContent.trim()==="+ Nova Regra"&&!b.disabled)', { label: 'permissão de gestão carregada' });
  await page.click('button', '+ Nova Regra', { exact: true });
  ruleName = `Regra categorizada ${suffix}`;
  await page.setFieldByLabel('Nome da regra', ruleName);
  await page.setFieldByLabel('Categoria', category.data.id);
  await page.setFieldByLabel('Parcelas sem juros até', '3');
  await page.setFieldByLabel('Desconto por forma de pagamento (%)', '5');
  await page.click('button.primary', 'Criar', { exact: true });
  await page.waitFor(`document.body.textContent.includes(${JSON.stringify(ruleName)}) && document.body.textContent.includes(${JSON.stringify(category.data.name)})`, { label: 'regra categorizada listada' });
  assert.deepEqual(page.pageErrors, []);

  const editButtonFound = await page.evaluate(`(() => { const card=[...document.querySelectorAll('.prd-card')].find(e=>e.textContent.includes(${JSON.stringify(ruleName)})); const button=card && [...card.querySelectorAll('button')].find(e=>e.textContent.includes('Editar')); if(!button)return false; button.click(); return true; })()`);
  assert.equal(editButtonFound, true, 'ação de editar da regra criada');
  await page.setFieldByLabel('Método', 'debit');
  await page.setFieldByLabel('Categoria', '');
  await page.setFieldByLabel('Parcelas sem juros até', '0');
  await page.setFieldByLabel('Desconto por forma de pagamento (%)', '0');
  const categorySelection = await page.valueByLabel('Categoria');
  assert.equal(categorySelection, '', 'seletor configurado como Todas as categorias antes de salvar');
  await page.evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
  await page.click('button.primary', 'Atualizar', { exact: true });
  try {
    await page.waitFor(`[...document.querySelectorAll(".prd-card")].some(card=>card.textContent.includes(${JSON.stringify(ruleName)})&&card.textContent.includes("Método: debit")&&card.textContent.includes("Categoria: Todas"))`, { label: 'regra atualizada para todas as categorias' });
  } catch {
    throw new Error(`falha ao atualizar regra: ${await page.evaluate('document.body.innerText')}`);
  }

  const listed = await call('GET', '/api/products/payment-rules', { cookie: master.cookie });
  assert.equal(listed.status, 200);
  const rule = listed.data.items.find(item => item.name === ruleName);
  assert.ok(rule);
  ruleId = rule.id;
  assert.equal(rule.categoryId, null);
  assert.equal(rule.method, 'debit');
  assert.equal(rule.methodDiscountPercent, 0);
  assert.equal(rule.interestFreeParcelsMax, 0);
  await page.close();
});
