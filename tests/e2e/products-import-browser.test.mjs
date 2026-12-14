// PRD import browser smoke: somente organização, conta e catálogo sintéticos.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { login, call, EMAIL, ORG_A, SEED_PASSWORD } from './helpers.mjs';
import { launchChrome, openDirectPage } from './ui-harness.mjs';

const BASE = process.env.BASE_URL;
if (!BASE) throw new Error('BASE_URL deve apontar a uma origem QA isolada');
const OUT = process.env.PRODUCT_IMPORT_EVIDENCE_DIR
  ? path.resolve(process.env.PRODUCT_IMPORT_EVIDENCE_DIR)
  : path.join(tmpdir(), 'doctorsale-products-import-browser');
let chrome;

before(async () => { await mkdir(OUT, { recursive: true }); chrome = await launchChrome(); });
after(async () => { await chrome?.close(); });

test('D-34 browser · prévia, cancelamento e confirmação de importação CSV', async () => {
  const master = await login(ORG_A, EMAIL.master);
  const suffix = Date.now().toString(36);
  const category = await call('POST', '/api/products/categories', { cookie: master.cookie, body: { name: `Import browser ${suffix}` } });
  assert.equal(category.status, 201);
  const family = await call('POST', '/api/products/families', { cookie: master.cookie, body: { categoryId: category.data.id, name: `Família import ${suffix}` } });
  assert.equal(family.status, 201);
  const name = `Produto import browser ${suffix}`;
  const sku = `IMPORT-${suffix.toUpperCase()}`;
  const csv = [
    'Tipo,SKU,Nome,Descrição,Categoria,Família,Valor padrão (centavos)',
    `product,${sku},${name},Item sintético,Import browser ${suffix},Família import ${suffix},1299`,
  ].join('\r\n');
  const filePath = path.join(OUT, 'catalogo-sintetico.csv');
  await writeFile(filePath, csv, 'utf8');

  const page = await openDirectPage(chrome);
  await page.goto(BASE);
  await page.waitFor('!!document.querySelector(".login")', { label: 'formulário de login' });
  await page.setFieldByLabel('Código da organização', ORG_A);
  await page.setFieldByLabel('E-mail', EMAIL.master);
  await page.setFieldByLabel('Senha', SEED_PASSWORD);
  await page.click('button.primary', 'Entrar');
  await page.waitFor('[...document.querySelectorAll(".nav")].some(b=>b.textContent.includes("Produtos e Serviços"))', { label: 'navegação autenticada' });
  await page.click('.nav', 'Produtos e Serviços', { exact: false });
  await page.waitFor('[...document.querySelectorAll("button")].some(b=>b.textContent.trim()==="Importar CSV")', { label: 'ação de importação' });
  await page.setFiles('input[type=file][accept*=".csv"]', [filePath]);
  await page.waitFor('!!document.querySelector(".prd-import-preview") && document.body.textContent.includes("1 item válido")', { label: 'prévia validada' });

  await page.click('button', 'Cancelar', { within: '.prd-import-preview' });
  await page.waitFor('!document.querySelector(".prd-import-preview")', { label: 'prévia cancelada' });
  await page.setFiles('input[type=file][accept*=".csv"]', [filePath]);
  await page.waitFor('!!document.querySelector(".prd-import-preview")', { label: 'segunda prévia' });
  await page.click('button.primary', 'Confirmar importação (1)');
  await page.waitFor(`document.body.textContent.includes(${JSON.stringify(name)})`, { label: 'item importado visível' });
  const imported = await call('GET', `/api/products?search=${encodeURIComponent(sku)}`, { cookie: master.cookie });
  assert.equal(imported.status, 200);
  assert.equal(imported.data.items.some((item) => item.sku === sku && item.defaultValueCents === 1299), true);
  assert.deepEqual(page.pageErrors, []);
  await page.close();
});
