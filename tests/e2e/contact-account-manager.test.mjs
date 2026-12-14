import test from 'node:test';
import assert from 'node:assert/strict';
import { call, login, EMAIL, ORG_A, ORG_B, syntheticPhone } from './helpers.mjs';

test('CTT-06/08/18 gerente inicial respeita tenant e a permissão própria permite edição auditada', async () => {
  const a = await login(ORG_A, EMAIL.master);
  const b = await login(ORG_B, EMAIL.qaMaster);
  const options = await call('GET', '/api/contact-assignment-options', { cookie: a.cookie });
  assert.equal(options.status, 200, options.raw);
  assert.ok(options.data.items.some(x => x.id === a.me.user.id));
  assert.ok(options.data.items.every(x => !Object.hasOwn(x, 'email')));

  const suffix = Date.now().toString();
  const created = await call('POST', '/api/contacts', { cookie: a.cookie, body: {
    fullName: `Contato gerente QA ${suffix}`, phone: syntheticPhone(), accountManagerId: a.me.user.id,
  } });
  assert.equal(created.status, 201, created.raw);
  assert.deepEqual(created.data.accountManager, { id: a.me.user.id, name: a.me.user.name });

  const search = await call('POST', '/api/contacts/search', { cookie: a.cookie, body: { by: 'term', q: suffix } });
  assert.equal(search.status, 200, search.raw);
  assert.equal(search.data.items[0].accountManagerName, a.me.user.name);

  const changed = await call('PATCH', `/api/contacts/${created.data.id}/account-manager`, { cookie: a.cookie, body: { accountManagerId: null } });
  assert.equal(changed.status, 200, changed.raw);
  assert.equal(changed.data.accountManagerId, null);

  const crossTenant = await call('POST', '/api/contacts', { cookie: a.cookie, body: {
    fullName: `Contato gerente cruzado ${suffix}`, phone: syntheticPhone(), accountManagerId: b.me.user.id,
  } });
  assert.equal(crossTenant.status, 400);
});
