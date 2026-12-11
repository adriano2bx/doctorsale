import test from 'node:test';
import assert from 'node:assert/strict';
import { call, login, EMAIL, ORG_A, ORG_B, syntheticPhone } from './helpers.mjs';

test('CTT-08 observações são persistidas, editáveis, tenant-scoped e protegidas como dado sensível', async () => {
  const master = await login(ORG_A, EMAIL.master);
  const supervision = await login(ORG_A, EMAIL.supervisao);
  const otherTenant = await login(ORG_B, EMAIL.qaMaster);
  const secret = `Observação sintética ${Date.now()}`;
  const created = await call('POST', '/api/contacts', { cookie: master.cookie, body: {
    fullName: `Contato Observações QA ${Date.now()}`, phone: syntheticPhone(), observations: secret,
  } });
  assert.equal(created.status, 201, created.raw);
  assert.equal(created.data.observations, secret);
  const hidden = await call('GET', `/api/contacts/${created.data.id}`, { cookie: supervision.cookie });
  assert.equal(hidden.status, 200);
  assert.equal(hidden.data.observations, null);
  assert.equal(hidden.raw.includes(secret), false);
  assert.equal((await call('PATCH', `/api/contacts/${created.data.id}`, { cookie: supervision.cookie, body: { observations: 'não autorizado' } })).status, 403);
  assert.equal((await call('GET', `/api/contacts/${created.data.id}`, { cookie: otherTenant.cookie })).status, 404);

  const changedText = `${secret} atualizada`;
  const changed = await call('PATCH', `/api/contacts/${created.data.id}`, { cookie: master.cookie, body: { observations: changedText } });
  assert.equal(changed.status, 200, changed.raw);
  assert.equal(changed.data.observations, changedText);
  const tooLong = await call('PATCH', `/api/contacts/${created.data.id}`, { cookie: master.cookie, body: { observations: 'x'.repeat(2001) } });
  assert.equal(tooLong.status, 400);
  const cleared = await call('PATCH', `/api/contacts/${created.data.id}`, { cookie: master.cookie, body: { observations: null } });
  assert.equal(cleared.status, 200, cleared.raw);
  assert.equal(cleared.data.observations, null);
});
