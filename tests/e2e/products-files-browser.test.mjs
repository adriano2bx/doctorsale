// Browser E2E contra a origem QA indicada por BASE_URL; todos os registros são sintéticos.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { login, call, EMAIL, ORG_A, SEED_PASSWORD } from './helpers.mjs';
import { launchChrome, openDirectPage } from './ui-harness.mjs';

const BASE = process.env.BASE_URL;
if (!BASE || !BASE.includes(':18395')) throw new Error('BASE_URL deve apontar ao projeto QA isolado na porta 18395');
const OUT = fileURLToPath(new URL('../../artifacts/qa/products-files-local-20261209/', import.meta.url));
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l3sAAAAASUVORK5CYII=', 'base64');
const validPath = path.join(OUT, 'synthetic-image.png');
const invalidPath = path.join(OUT, 'mismatched-image.png');
let chrome;

before(async () => {
  await mkdir(path.join(OUT, 'screenshots'), { recursive: true });
  await writeFile(validPath, PNG);
  await writeFile(invalidPath, Buffer.from('not an image'));
  chrome = await launchChrome();
});
after(async () => { await chrome?.close(); });

async function screenshot(page, name) {
  const { data } = await page.cdp.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  await writeFile(path.join(OUT, 'screenshots', name), Buffer.from(data, 'base64'));
}

async function waitForFileRow(page) {
  await page.waitFor("[...document.querySelectorAll('.prd-file-row strong')].some(e=>e.textContent==='synthetic-image.png')", { label: 'arquivo sintético listado' });
}

test('PRD-05 browser: desktop/mobile, erro e retry, anexar, visualizar, baixar, remover', async () => {
  const master = await login(ORG_A, EMAIL.master);
  const suffix = Date.now().toString(36);
  const category = await call('POST', '/api/products/categories', { cookie: master.cookie, body: { name: 'Browser files ' + suffix } });
  assert.equal(category.status, 201);
  const family = await call('POST', '/api/products/families', { cookie: master.cookie, body: { categoryId: category.data.id, name: 'Família browser ' + suffix } });
  assert.equal(family.status, 201);
  const product = await call('POST', '/api/products', { cookie: master.cookie, body: {
    type: 'product', categoryId: category.data.id, familyId: family.data.id, name: 'Produto browser ' + suffix,
    sku: 'BROWSER-' + suffix.toUpperCase(), defaultValueCents: 200, stockUnits: 1, stockLowThreshold: 0,
  } });
  assert.equal(product.status, 201);

  const page = await openDirectPage(chrome);
  await page.goto(BASE);
  await page.waitFor('!!document.querySelector(".login")', { label: 'formulário de login' });
  await page.setFieldByLabel('Código da organização', ORG_A);
  await page.setFieldByLabel('E-mail', EMAIL.master);
  await page.setFieldByLabel('Senha', SEED_PASSWORD);
  await page.click('button.primary', 'Entrar');
  await page.waitFor('[...document.querySelectorAll(".nav")].some(b=>b.textContent.includes("Produtos e Serviços"))', { label: 'navegação autenticada' });
  await page.click('.nav', 'Produtos e Serviços', { exact: false });
  await page.waitFor('document.body.textContent.includes(' + JSON.stringify(product.data.name) + ')', { label: 'produto sintético visível' });

  await page.cdp.send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
  await page.click('.prd-table tbody tr.prd-row-open', product.data.name, { exact: false });
  await page.waitFor('!!document.querySelector(".prd-banner-error[role=alert]")', { label: 'erro de carregamento' });
  await page.cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  await page.click('button', 'Tentar novamente', { exact: true });
  await page.waitFor('!!document.querySelector(".prd-product-files") && document.body.textContent.includes("Nenhum arquivo anexado")', { label: 'retry carrega lista' });

  await page.setFiles('input[type=file][aria-label="Selecionar PDF ou imagem"]', [invalidPath]);
  await page.waitFor('!!document.querySelector(".prd-banner-error[role=alert]")', { label: 'erro MIME visível' });
  await page.setFiles('input[type=file][aria-label="Selecionar PDF ou imagem"]', [validPath]);
  await waitForFileRow(page);
  await page.waitFor('document.body.textContent.includes("image/png") && document.body.textContent.includes("MiB")', { label: 'tipo e tamanho' });
  await screenshot(page, 'products-files-desktop.png');
  await page.click('button', 'Visualizar', { within: '.prd-file-row' });
  await page.waitFor('!!document.querySelector(".prd-file-preview img") && document.querySelector(".prd-file-preview img").complete && document.querySelector(".prd-file-preview img").naturalWidth>0', { label: 'imagem efetivamente renderizada no desktop' });
  await screenshot(page, 'products-files-preview-desktop.png');
  await page.click('button', 'Baixar', { within: '.prd-file-row' });
  await page.click('button', 'Remover', { within: '.prd-file-row' });
  await page.waitFor('document.body.textContent.includes("Nenhum arquivo anexado")', { label: 'remoção desktop' });

  await page.cdp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await page.setFiles('input[type=file][aria-label="Selecionar PDF ou imagem"]', [validPath]);
  await waitForFileRow(page);
  await screenshot(page, 'products-files-mobile.png');
  await page.click('button', 'Visualizar', { within: '.prd-file-row' });
  await page.waitFor('!!document.querySelector(".prd-file-preview img") && document.querySelector(".prd-file-preview img").complete && document.querySelector(".prd-file-preview img").naturalWidth>0', { label: 'imagem efetivamente renderizada no mobile' });
  await screenshot(page, 'products-files-preview-mobile.png');
  await page.click('button', 'Baixar', { within: '.prd-file-row' });
  await page.click('button', 'Remover', { within: '.prd-file-row' });
  await page.waitFor('document.body.textContent.includes("Nenhum arquivo anexado")', { label: 'remoção mobile' });
  assert.deepEqual(page.pageErrors, []);
  await page.close();
});
