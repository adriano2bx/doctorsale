// CTT-27 · fluxo real de interface contra o stack descartável; dados sintéticos.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { launchChrome, openDirectPage } from './ui-harness.mjs';
import { call, login, EMAIL, ORG_A, SEED_PASSWORD, syntheticPhone } from './helpers.mjs';

const BASE = process.env.BASE_URL ?? 'http://127.0.0.1:18080';

test('CTT-27 UI: preview/cancel/import, seleção, atribuição em lote e exportação', async () => {
  const chrome = await launchChrome();
  const page = await openDirectPage(chrome);
  const temp = await mkdtemp(path.join(os.tmpdir(), 'doctorsale-ctt27-ui-'));
  const downloads = path.join(temp, 'downloads');
  const suffix = `ui${Date.now().toString(36)}`;
  const nameA = `Contato UI ${suffix} A`;
  const nameB = `Contato UI ${suffix} B`;
  const phoneA = syntheticPhone();
  const phoneB = syntheticPhone();
  const csvPath = path.join(temp, 'contatos-sinteticos.csv');
  const csv = [
    'Nome,Celular,E-mail,Tipo de e-mail',
    `"${nameA}",${phoneA},ctt27-ui-${suffix}-a@example.test,Individual`,
    `"${nameB}",${phoneB},ctt27-ui-${suffix}-b@example.test,Individual`,
  ].join('\r\n');
  await writeFile(csvPath, csv, { mode: 0o600 });
  await mkdir(downloads, { mode: 0o700 });
  let tag = null;
  try {
    const apiMaster = await login(ORG_A, EMAIL.master);
    const tagResult = await call('POST', '/api/settings/tags', {
      cookie: apiMaster.cookie, body: { name: `Contato UI QA ${suffix}`, type: 'contact', color: '#123456' },
    });
    assert.equal(tagResult.status, 201, tagResult.raw);
    tag = tagResult.data;
    await page.cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads, eventsEnabled: true });
    await page.goto(`${BASE}/`);
    await page.waitFor('!!document.querySelector("form.login")', { timeout: 10000, label: 'formulário de login' });
    await page.setFieldByLabel('Código da organização', ORG_A);
    await page.setFieldByLabel('E-mail', EMAIL.master);
    await page.setFieldByLabel('Senha', SEED_PASSWORD);
    await page.click('button', 'Entrar');
    await page.waitFor('!!document.querySelector(".shell")', { timeout: 15000, label: 'sessão autenticada' });
    await page.click('button', 'Contatos & Empresas');
    await page.waitFor('!!document.querySelector(".ct-operations")', { timeout: 10000, label: 'operações de contatos' });

    await page.setFiles('.ct-operations input[type="file"]', [csvPath]);
    await page.waitFor(`document.body.textContent.includes("Prévia validada: 2 contatos em contatos-sinteticos.csv")`, { timeout: 10000, label: 'prévia de importação' });
    await page.click('button', 'Cancelar', { within: '.ct-operations' });
    await page.waitFor('!document.body.textContent.includes("Prévia validada")', { label: 'prévia cancelada' });
    await page.setFiles('.ct-operations input[type="file"]', [csvPath]);
    await page.waitFor('document.body.textContent.includes("Prévia validada: 2 contatos")', { timeout: 10000, label: 'segunda prévia' });
    await page.click('button', 'Confirmar importação');
    await page.waitFor('document.body.textContent.includes("2 contatos importados.")', { timeout: 10000, label: 'importação confirmada' });

    await page.setField('input[aria-label="Buscar contato"]', suffix);
    await page.waitFor(`document.querySelectorAll('.ct-name').length === 2`, { timeout: 10000, label: 'contatos importados na lista' });
    const managerId = await page.evaluate(`fetch('/api/me').then(r=>r.json()).then(x=>x.user.id)`);
    for (const name of [nameA, nameB]) {
      await page.evaluate(`(() => { const input=[...document.querySelectorAll('input[type="checkbox"]')].find(x=>x.getAttribute('aria-label')===${JSON.stringify(`Selecionar ${name}`)}); if (!input) throw new Error('checkbox ausente'); input.click(); })()`);
    }
    await page.waitFor('document.body.textContent.includes("2 selecionado(s)")', { label: 'seleção dos dois contatos' });
    await page.waitFor("document.querySelectorAll('select[aria-label=\"Gerente para atribuição em lote\"] option').length > 1", { timeout: 10000, label: 'carregamento dos gerentes' });
    await page.setField('select[aria-label="Gerente para atribuição em lote"]', managerId);
    await page.click('button', 'Atribuir gerente');
    const waitBulkDone = async (label) => {
      await page.waitFor('document.body.textContent.includes("0 selecionado(s)")', { timeout: 10000, label: `${label}: seleção limpa` });
      await page.waitFor('document.body.textContent.includes("2 contatos atualizados.")', { timeout: 10000, label });
    };
    await waitBulkDone('atribuição de gerente em lote concluída');

    const selectBoth = async () => {
      for (const name of [nameA, nameB]) {
        await page.evaluate(`(() => { const input=[...document.querySelectorAll('input[type="checkbox"]')].find(x=>x.getAttribute('aria-label')===${JSON.stringify(`Selecionar ${name}`)}); if (!input) throw new Error('checkbox ausente'); input.click(); })()`);
      }
      await page.waitFor('document.body.textContent.includes("2 selecionado(s)")', { label: 'seleção dos dois contatos' });
    };
    await selectBoth();
    await page.waitFor("document.querySelectorAll('select[aria-label=\"Tag para aplicação em lote\"] option').length > 1", { timeout: 10000, label: 'carregamento das tags de Contato' });
    await page.setField('select[aria-label="Tag para aplicação em lote"]', tag.id);
    await page.click('button', 'Aplicar tag');
    await waitBulkDone('tag em lote concluída');

    await selectBoth();
    assert.equal(await page.evaluate(`!!document.querySelector('select[aria-label="Rascunho de lista inteligente"]')`), false,
      'alterar contatos de lista permanece oculto até aprovação de lst.edit');
    assert.equal(await page.evaluate(`[...document.querySelectorAll('button')].some(x=>['Adicionar à lista','Remover da lista'].includes(x.textContent.trim()))`), false,
      'ações de lista não aparecem para grants sugeridos');
    await page.evaluate(`(() => { const input=[...document.querySelectorAll('input[type="checkbox"]')].find(x=>x.getAttribute('aria-label')===${JSON.stringify(`Selecionar ${nameA}`)}); input.click(); const second=[...document.querySelectorAll('input[type="checkbox"]')].find(x=>x.getAttribute('aria-label')===${JSON.stringify(`Selecionar ${nameB}`)}); second.click(); })()`);
    await page.waitFor('document.body.textContent.includes("0 selecionado(s)")', { label: 'limpar seleção para exportação' });

    await page.click('button', 'Exportar contatos');
    await page.waitFor('document.body.textContent.includes("Exportação concluída.")', { timeout: 10000, label: 'exportação concluída' });
    let files = [];
    for (let i = 0; i < 40 && !files.some((file) => file.endsWith('.csv')); i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 100));
      files = await readdir(downloads).catch(() => []);
    }
    assert.ok(files.some((file) => file.endsWith('.csv')), `arquivo CSV baixado; encontrados: ${files.join(', ')}`);
    const downloaded = await readFile(path.join(downloads, files.find((file) => file.endsWith('.csv'))), 'utf8');
    assert.ok(downloaded.includes(nameA) && downloaded.includes(nameB));
    assert.deepEqual(page.pageErrors, [], `erros JS: ${page.pageErrors.join(' | ')}`);
  } finally {
    if (tag) {
      const apiMaster = await login(ORG_A, EMAIL.master).catch(() => null);
      if (apiMaster) await call('PUT', `/api/settings/tags/${tag.id}`, {
        cookie: apiMaster.cookie, body: { name: tag.name, color: tag.color, active: false },
      }).catch(() => undefined);
    }
    await page.close();
    await chrome.close();
    await rm(temp, { recursive: true, force: true });
  }
});
