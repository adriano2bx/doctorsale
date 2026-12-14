// CTT-13: foto manual sintética; nenhum dado real nem consulta a canais externos.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BASE, call, login, EMAIL, ORG_A, ORG_B } from './helpers.mjs';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGNgAAAAAgABSK+kcQAAAABJRU5ErkJggg==', 'base64');
function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function pngWithLargeTextChunk(bytes) {
  let offset = 8;
  while (offset + 12 <= bytes.length) {
    const length = bytes.readUInt32BE(offset);
    const kind = bytes.toString('ascii', offset + 4, offset + 8);
    if (kind === 'IEND') break;
    offset += length + 12;
  }
  const data = Buffer.concat([Buffer.from('Comment\0'), Buffer.alloc(40 * 1024, 0x41)]);
  const typeAndData = Buffer.concat([Buffer.from('tEXt'), data]);
  const chunk = Buffer.alloc(typeAndData.length + 8);
  chunk.writeUInt32BE(data.length, 0);
  typeAndData.copy(chunk, 4);
  chunk.writeUInt32BE(crc32(typeAndData), 4 + typeAndData.length);
  return Buffer.concat([bytes.subarray(0, offset), chunk, bytes.subarray(offset)]);
}
const PNG_LARGE = pngWithLargeTextChunk(PNG);

test('foto do contato: autorização, assinatura, proxy, leitura inline, substituição e exclusão', async () => {
  const master = await login(ORG_A, EMAIL.master);
  const reader = await login(ORG_A, EMAIL.consulta);
  const other = await login(ORG_B, EMAIL.qaMaster);
  const search = await call('POST', '/api/contacts/search', { cookie: master.cookie, body: { by: 'name', q: 'Ana', sort: 'name', dir: 'asc' } });
  assert.equal(search.status, 200, search.raw);
  const contactId = search.data.items[0]?.id;
  assert.ok(contactId, 'synthetic contact fixture exists');
  const endpoint = `/api/contacts/${contactId}/photo`;
  assert.equal((await call('GET', endpoint, { cookie: master.cookie })).status, 404);

  const upload = async (cookie, bytes = PNG_LARGE, mime = 'image/png') => call('PUT', endpoint, {
    cookie, headers: { 'content-type': mime }, rawBody: bytes,
  });
  const first = await upload(master.cookie);
  assert.equal(first.status, 204, first.raw);
  try {
    const image = await fetch(`${BASE}${endpoint}`, { headers: { cookie: reader.cookie } });
    assert.equal(image.status, 200);
    assert.equal(image.headers.get('content-type'), 'image/png');
    assert.match(image.headers.get('cache-control') ?? '', /no-store/i);
    assert.ok(PNG_LARGE.length > 32 * 1024, 'fixture passa o limite padrão do Nginx para JSON');
    assert.deepEqual(Buffer.from(await image.arrayBuffer()), PNG_LARGE);
    assert.equal((await fetch(`${BASE}${endpoint}`, { headers: { cookie: other.cookie } })).status, 404);
    assert.equal((await upload(reader.cookie)).status, 403);
    assert.equal((await upload(master.cookie, PNG, 'image/jpeg')).status, 415);

    const invalidDimensions = Buffer.from(PNG);
    invalidDimensions.writeUInt32BE(4097, 16);
    assert.equal((await upload(master.cookie, invalidDimensions)).status, 413);

    assert.equal((await upload(master.cookie)).status, 204, 'second upload replaces the existing photo');
    assert.equal((await call('DELETE', endpoint, { cookie: reader.cookie })).status, 403);
    assert.equal((await call('DELETE', endpoint, { cookie: master.cookie })).status, 204);
    assert.equal((await call('DELETE', endpoint, { cookie: master.cookie })).status, 204, 'delete is idempotent');
    assert.equal((await call('GET', endpoint, { cookie: master.cookie })).status, 404);
  } finally {
    await call('DELETE', endpoint, { cookie: master.cookie });
  }
});
