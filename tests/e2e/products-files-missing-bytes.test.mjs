// Pós-condição do teste isolado: runner remove bytes do volume QA e este teste prova ausência e remoção do registro.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { call, login, EMAIL, ORG_A } from './helpers.mjs';

test('PRD-05: ausência de bytes é reportada sem caminho e não impede limpeza dos metadados', async () => {
  const fixture = JSON.parse(await readFile(process.env.PRODUCT_FILES_TEST_FILE_ID_OUT, 'utf8'));
  const master = await login(ORG_A, EMAIL.master);
  const missing = await call('GET', `/api/products/files/${fixture.fileId}/content`, { cookie: master.cookie });
  assert.equal(missing.status, 404);
  assert.equal(missing.data.error.code, 'file_bytes_missing');
  assert.equal(missing.data.error.message.includes('/var/lib/'), false);
  assert.equal((await call('DELETE', `/api/products/files/${fixture.fileId}`, { cookie: master.cookie })).status, 204);
  const list = await call('GET', `/api/products/${fixture.productId}/files`, { cookie: master.cookie });
  assert.equal(list.status, 200);
  assert.equal(list.data.items.some((item) => item.id === fixture.fileId), false);
});
