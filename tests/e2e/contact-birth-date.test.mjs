import test from 'node:test';
import assert from 'node:assert/strict';
import { call, login, EMAIL, ORG_A, syntheticPhone } from './helpers.mjs';

test('CTT-08 data de nascimento é validada, persistida, editável e removível', async () => {
  const session = await login(ORG_A, EMAIL.master);
  const created = await call('POST', '/api/contacts', { cookie: session.cookie, body: {
    fullName: `Contato Data QA ${Date.now()}`, phone: syntheticPhone(), birthDate: '1991-02-28',
  } });
  assert.equal(created.status, 201, created.raw);
  assert.equal(created.data.birthDate, '1991-02-28');

  const earlyLeap = await call('PATCH', `/api/contacts/${created.data.id}`, { cookie: session.cookie, body: { birthDate: '0004-02-29' } });
  assert.equal(earlyLeap.status, 200, earlyLeap.raw);
  assert.equal(earlyLeap.data.birthDate, '0004-02-29');

  const invalid = await call('PATCH', `/api/contacts/${created.data.id}`, { cookie: session.cookie, body: { birthDate: '1991-02-29' } });
  assert.equal(invalid.status, 400, invalid.raw);

  const changed = await call('PATCH', `/api/contacts/${created.data.id}`, { cookie: session.cookie, body: { birthDate: '1992-02-29' } });
  assert.equal(changed.status, 200, changed.raw);
  assert.equal(changed.data.birthDate, '1992-02-29');

  const cleared = await call('PATCH', `/api/contacts/${created.data.id}`, { cookie: session.cookie, body: { birthDate: null } });
  assert.equal(cleared.status, 200, cleared.raw);
  assert.equal(cleared.data.birthDate, null);
});
