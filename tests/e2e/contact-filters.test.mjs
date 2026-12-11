// CTT-04/09: filtros combináveis, qualificação persistida, auditoria de status e gate de convênio.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { call, login, EMAIL, ORG_A, syntheticPhone } from './helpers.mjs';

test('filtros de contato combinam qualificação e protegem convênio', async () => {
  const master = await login(ORG_A, EMAIL.master);
  const phone = syntheticPhone();
  const name = `Contato QA ${phone}`;
  const created = await call('POST', '/api/contacts', { cookie: master.cookie, body: {
    fullName: name, phone, email: `qa.${phone}@example.test`, origin: 'Campanha',
    relationship: 'Paciente potencial', category: 'Interessado', convenio: 'Convênio QA Filtro',
  }});
  assert.equal(created.status, 201);
  assert.equal(created.data.status, 'Ativo');
  assert.equal(created.data.origin, 'Campanha');
  assert.equal(created.data.relationship, 'Paciente potencial');
  assert.equal(created.data.category, 'Interessado');

  const query = {by:'term', q:name, origin:'Campanha', relationship:'Paciente potencial', category:'Interessado', status:'Ativo', convenio:'Convênio QA Filtro'};
  let result = await call('POST', '/api/contacts/search', {cookie:master.cookie, body:query});
  assert.equal(result.status, 200);
  assert.deepEqual(result.data.items.map(x=>x.id), [created.data.id]);
  assert.equal(result.data.items[0].convenio, 'Convênio QA Filtro');

  const missingReason = await call('PATCH', `/api/contacts/${created.data.id}`, {cookie:master.cookie, body:{status:'Perdido'}});
  assert.equal(missingReason.status, 400);
  const changed = await call('PATCH', `/api/contacts/${created.data.id}`, {cookie:master.cookie, body:{status:'Perdido',statusReason:'Contato informou que não seguirá'}});
  assert.equal(changed.status, 200);
  assert.equal(changed.data.status, 'Perdido');
  const history = await call('GET', `/api/contacts/${created.data.id}/status-history`, {cookie:master.cookie});
  assert.equal(history.status, 200);
  assert.deepEqual(history.data.items.map(x=>x.newStatus), ['Perdido','Ativo']);
  assert.equal(history.data.items[0].reason, 'Contato informou que não seguirá');

  query.status = 'Perdido';
  result = await call('POST', '/api/contacts/search', {cookie:master.cookie, body:query});
  assert.equal(result.status, 200);
  assert.deepEqual(result.data.items.map(x=>x.id), [created.data.id]);

  const consulta = await login(ORG_A, EMAIL.consulta);
  const denied = await call('POST', '/api/contacts/search', {cookie:consulta.cookie, body:{by:'term', q:name, convenio:'Convênio QA Filtro'}});
  assert.equal(denied.status, 403);
  const hidden = await call('POST', '/api/contacts/search', {cookie:consulta.cookie, body:{by:'term', q:name}});
  assert.equal(hidden.status, 200);
  assert.equal(Object.hasOwn(hidden.data.items[0], 'convenio'), false);
  assert.equal((await call('POST','/api/contacts/search',{cookie:master.cookie, body:{by:'term', status:'foo'}})).status,400);
});
