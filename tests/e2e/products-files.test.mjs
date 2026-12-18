// PRD-05 · arquivos sintéticos em volume QA descartável. Configure BASE_URL/TEST_ORIGIN para o projeto isolado.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { call, login, EMAIL, ORG_A, ORG_B } from './helpers.mjs';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l3sAAAAASUVORK5CYII=', 'base64');
const BASE = process.env.BASE_URL;

test('PRD-05: sessão, menor privilégio, MIME, CRUD e isolamento tenant de arquivos', async () => {
  const master = await login(ORG_A, EMAIL.master);
  const other = await login(ORG_B, EMAIL.qaMaster);
  const limited = await login(ORG_A, EMAIL.consulta);
  const suffix = Date.now().toString(36);
  const category = await call('POST', '/api/products/categories', { cookie: master.cookie, body: { name: `Arquivos QA ${suffix}` } });
  assert.equal(category.status, 201);
  const family = await call('POST', '/api/products/families', { cookie: master.cookie, body: { categoryId: category.data.id, name: `Família QA ${suffix}` } });
  assert.equal(family.status, 201);
  const product = await call('POST', '/api/products', { cookie: master.cookie, body: {
    type: 'product', categoryId: category.data.id, familyId: family.data.id, name: `Produto arquivo ${suffix}`,
    sku: `FILE-${suffix.toUpperCase()}`, defaultValueCents: 100, stockUnits: 1, stockLowThreshold: 0,
  } });
  assert.equal(product.status, 201);
  const productId = product.data.id;
  const listPath = `/api/products/${productId}/files`;

  assert.equal((await call('GET', listPath)).status, 401);
  assert.equal((await call('GET', listPath, { cookie: limited.cookie })).status, 403);
  const body = Buffer.from(PNG);
  const upload = (cookie, name, bytes = body, targetPath = listPath) => call('POST', targetPath, {
    cookie, headers: { 'content-type': 'application/octet-stream', 'x-file-name': encodeURIComponent(name) }, rawBody: bytes,
  });
  assert.equal((await upload(undefined, 'unauthenticated.png')).status, 401);
  assert.equal((await upload(limited.cookie, 'forbidden.png')).status, 403);
  assert.equal((await upload(master.cookie, 'fake.pdf')).status, 415);
  assert.equal((await upload(master.cookie, 'fake.exe')).status, 415);
  assert.equal((await upload(master.cookie, 'oversize.png', Buffer.alloc(20 * 1024 * 1024 + 1))).status, 413);

  const created = await upload(master.cookie, 'C:\\fakepath\\..\\..\\manual.png');
  assert.equal(created.status, 201, created.raw);
  assert.equal(created.data.name, 'manual.png');
  assert.equal(created.data.mimeType, 'image/png');
  assert.equal(created.data.sizeBytes, body.length);
  assert.equal(created.raw.includes('/var/lib/doctorsale/product-files'), false);
  const fileId = created.data.id;
  const metadata = await fetch(`${BASE}${listPath}`, { headers: { cookie: master.cookie } });
  assert.equal(metadata.status, 200);
  assert.equal(metadata.headers.get('cache-control'), 'no-store');
  assert.equal((await metadata.json()).items[0].id, fileId);
  const mp4 = Buffer.from([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d]);
  const webm = Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x00]);
  const pptx = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00]);
  const manual = await upload(master.cookie, 'manual.pdf', Buffer.from('%PDF-1.7\nsynthetic'));
  const video = await upload(master.cookie, 'video.mp4', mp4);
  const presentation = await upload(master.cookie, 'presentation.pptx', pptx);
  assert.equal(manual.status, 201, manual.raw);
  assert.equal(manual.data.fileType, 'manual');
  assert.equal(video.status, 201, video.raw);
  assert.equal(video.data.fileType, 'video');
  assert.equal(presentation.status, 201, presentation.raw);
  assert.equal(presentation.data.fileType, 'presentation');
  assert.equal((await upload(master.cookie, 'mismatch.webm', mp4)).status, 415);
  assert.deepEqual((await call('GET', listPath, { cookie: master.cookie })).data.items.map((item) => item.fileType).sort(), ['manual', 'photo', 'presentation', 'video']);
  const productList = await call('GET', `/api/products?search=${encodeURIComponent(`FILE-${suffix.toUpperCase()}`)}`, { cookie: master.cookie });
  const listedProduct = productList.data.items.find((item) => item.id === productId);
  assert.deepEqual(listedProduct.fileCounts, { photo: 1, video: 1, manual: 1, presentation: 1 });
  assert.equal((await call('GET', `/api/products/files/${fileId}/content`, { cookie: other.cookie })).status, 404);
  assert.equal((await call('GET', `/api/products/files/${fileId}/content`)).status, 401);
  assert.equal((await call('DELETE', `/api/products/files/${fileId}`)).status, 401);
  assert.equal((await call('DELETE', `/api/products/files/${fileId}`, { cookie: limited.cookie })).status, 403);

  const content = await fetch(`${process.env.BASE_URL}/api/products/files/${fileId}/content`, { headers: { cookie: master.cookie } });
  assert.equal(content.status, 200);
  assert.equal(content.headers.get('content-type'), 'image/png');
  assert.equal(content.headers.get('cache-control'), 'no-store');
  assert.match(content.headers.get('x-content-type-options') ?? '', /nosniff/);
  assert.deepEqual(Buffer.from(await content.arrayBuffer()), body);

  const foreignList = await call('GET', `/api/products/${productId}/files`, { cookie: other.cookie });
  assert.equal(foreignList.status, 404);
  assert.equal((await call('DELETE', `/api/products/files/${fileId}`, { cookie: other.cookie })).status, 404);
  assert.ok((await call('GET', listPath, { cookie: master.cookie })).data.items.some((item) => item.id === fileId));
  for (const uploaded of [fileId, manual.data.id, video.data.id, presentation.data.id]) {
    assert.equal((await call('DELETE', `/api/products/files/${uploaded}`, { cookie: master.cookie })).status, 204);
  }
  assert.equal((await call('GET', listPath, { cookie: master.cookie })).data.items.length, 0);
  assert.equal((await call('GET', `/api/products/files/${fileId}/content`, { cookie: master.cookie })).status, 404);

  const missingProduct = await upload(master.cookie, 'rollback.png', body, '/api/products/00000000-0000-4000-8000-000000000099/files');
  assert.equal(missingProduct.status, 404);
  const pdfBytes = (size) => { const bytes = Buffer.alloc(size, 0x20); Buffer.from('%PDF-1.7\n1 0 obj\n<<>>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n').copy(bytes); return bytes; };
  const aboveNginxDefault = await upload(master.cookie, 'larger-than-32k.pdf', pdfBytes(40 * 1024));
  assert.equal(aboveNginxDefault.status, 201, aboveNginxDefault.raw);
  assert.equal(aboveNginxDefault.data.sizeBytes, 40 * 1024);
  assert.equal((await call('DELETE', `/api/products/files/${aboveNginxDefault.data.id}`, { cookie: master.cookie })).status, 204);
  const exactLimit = await upload(master.cookie, 'exact-20mib.pdf', pdfBytes(20 * 1024 * 1024));
  assert.equal(exactLimit.status, 201, exactLimit.raw);
  assert.equal(exactLimit.data.sizeBytes, 20 * 1024 * 1024);
  assert.equal((await call('DELETE', `/api/products/files/${exactLimit.data.id}`, { cookie: master.cookie })).status, 204);
  const tooLargeResponse = await fetch(BASE + listPath, { method: 'POST', headers: {
    cookie: master.cookie, origin: BASE, 'content-type': 'application/octet-stream', 'x-file-name': 'over-20mib.pdf',
  }, body: pdfBytes(20 * 1024 * 1024 + 1) });
  const tooLargeBody = await tooLargeResponse.text();
  assert.equal(tooLargeResponse.status, 413);
  assert.match(tooLargeBody, /nginx/i);
  assert.equal(tooLargeResponse.headers.get('cache-control'), 'no-store');
  assert.match(tooLargeResponse.headers.get('x-content-type-options') ?? '', /nosniff/);
  assert.equal(tooLargeResponse.headers.get('x-frame-options'), 'DENY');
  assert.equal(tooLargeResponse.headers.get('referrer-policy'), 'no-referrer');
  assert.match(tooLargeResponse.headers.get('content-security-policy') ?? '', /frame-ancestors 'none'/);
  assert.equal((await call('GET', listPath, { cookie: master.cookie })).data.items.length, 0);
  const normalApiBody = Buffer.alloc(40 * 1024, 0x20);
  const normalApiResponse = await fetch(BASE + '/api/products/categories', { method: 'POST', headers: {
    cookie: master.cookie, origin: BASE, 'content-type': 'application/json',
  }, body: normalApiBody });
  assert.equal(normalApiResponse.status, 413);
  assert.match(await normalApiResponse.text(), /nginx/i);
  const missingBytesFixture = await upload(master.cookie, 'bytes-missing.png');
  assert.equal(missingBytesFixture.status, 201);
  if (process.env.PRODUCT_FILES_TEST_FILE_ID_OUT) {
    await writeFile(process.env.PRODUCT_FILES_TEST_FILE_ID_OUT, JSON.stringify({ fileId: missingBytesFixture.data.id, productId, orgId: master.me.org.id }) + '\n');
  }
});
