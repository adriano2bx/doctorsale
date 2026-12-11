// CTT-03: busca explícita por e-mail, isolada por organização e sem expor o e-mail na lista.
// A busca é POST /api/contacts/search com JSON no corpo; termos e filtros nunca vão na URL.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { call, login, EMAIL, ORG_A, ORG_B } from './helpers.mjs';

test('busca de contato por e-mail: prefixo sem distinção de caixa e isolamento tenant', async () => {
  const actorA = await login(ORG_A, EMAIL.master);
  const actorB = await login(ORG_B, EMAIL.qaMaster);
  const search = (cookie, body) => call('POST', '/api/contacts/search', { cookie, body });

  const found = await search(actorA.cookie, { by: 'email', q: 'ANA.SINTETICA@' });
  assert.equal(found.status, 200);
  assert.equal(found.data.items.length, 1);
  assert.equal(found.data.items[0].fullName, 'Ana Sintética');
  assert.equal(Object.hasOwn(found.data.items[0], 'email'), false, 'a lista não devolve o e-mail consultado');

  const unified = await search(actorA.cookie, { by: 'term', q: 'ana.sintetica@example.test' });
  assert.equal(unified.status, 200);
  assert.equal(unified.data.items.length, 1);
  assert.equal(unified.data.items[0].fullName, 'Ana Sintética');
  const byName = await search(actorA.cookie, { by: 'term', q: 'ana' });
  assert.equal(byName.data.items[0].fullName, 'Ana Sintética');
  const byPhone = await search(actorA.cookie, { by: 'term', q: '00900000001' });
  assert.equal(byPhone.data.items[0].fullName, 'Ana Sintética');
  const byCpf = await search(actorA.cookie, { by: 'term', q: '00000000001' });
  assert.equal(byCpf.data.items[0].fullName, 'Ana Sintética');
  const consulta = await login(ORG_A, EMAIL.consulta);
  assert.deepEqual((await search(consulta.cookie, { by: 'term', q: '00000000001' })).data.items, [], 'CPF não participa da busca sem permissão sensível');

  const otherTenant = await search(actorB.cookie, { by: 'term', q: 'ana.sintetica@example.test' });
  assert.equal(otherTenant.status, 200);
  assert.deepEqual(otherTenant.data.items, []);

  const wildcard = await search(actorA.cookie, { by: 'term', q: 'ana%' });
  assert.equal(wildcard.status, 200);
  assert.deepEqual(wildcard.data.items, [], 'caracteres curinga são tratados literalmente');

  assert.equal((await search(actorA.cookie, { by: 'term', q: 'ab' })).status, 400);
  assert.equal((await search(actorA.cookie, { by: 'unknown', q: 'ana' })).status, 400);
});

test('GET antigo de busca não existe: sem termos na URL, retorna 404', async () => {
  const actorA = await login(ORG_A, EMAIL.master);
  const res = await call('GET', '/api/contacts/search', { cookie: actorA.cookie });
  assert.equal(res.status, 404, res.raw);
});
