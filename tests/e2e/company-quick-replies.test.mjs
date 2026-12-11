// CONV-24: catálogo compartilhado, filtrado pela fila efetiva da conversa.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { call, login, EMAIL, ORG_A, ORG_B } from './helpers.mjs';

test('respostas da empresa são compartilhadas apenas na fila e na organização certas', async () => {
  const master = await login(ORG_A, EMAIL.master);
  const agentA = await login(ORG_A, EMAIL.agenteA);
  const agentB = await login(ORG_A, EMAIL.agenteB);
  const otherTenant = await login(ORG_B, EMAIL.qa);
  const denied = await login(ORG_A, EMAIL.consulta);
  const queueA = master.me.scope.queues.find(q => q.name === 'Entrada');
  const queueB = master.me.scope.queues.find(q => q.name === 'Retorno Restrito');
  assert.ok(queueA && queueB);
  const marker = `CONV24-${Date.now()}`;
  const created = await call('POST', '/api/settings/company-quick-replies', { cookie: master.cookie, body: { queueId: queueA.id, name: marker, body: 'Olá, {nome}. Protocolo {protocolo}.' } });
  assert.equal(created.status, 201);
  assert.equal((await call('POST', '/api/settings/company-quick-replies', { cookie: agentA.cookie, body: { queueId: queueA.id, name: `${marker}-negada`, body: 'Texto' } })).status, 403);
  assert.equal((await call('POST', '/api/settings/company-quick-replies', { cookie: master.cookie, body: { queueId: queueB.id, name: marker.toUpperCase(), body: 'Duplicada' } })).status, 201);

  const convA = await call('GET', '/api/conversations?view=entrada', { cookie: agentA.cookie });
  assert.equal(convA.status, 200);
  const idA = convA.data.items.find(x => x.queue.id === queueA.id)?.id;
  assert.ok(idA, 'seed provides synthetic conversation in queue A');
  const listedA = await call('GET', `/api/conversations/${idA}/company-quick-replies`, { cookie: agentA.cookie });
  assert.equal(listedA.status, 200);
  assert.ok(listedA.data.items.some(x => x.id === created.data.id));
  assert.equal(listedA.data.items.find(x => x.id === created.data.id).body, 'Olá, {nome}. Protocolo {protocolo}.');
  assert.ok(listedA.data.contactName);
  assert.equal((await call('GET', `/api/conversations/${idA}/company-quick-replies`, { cookie: denied.cookie })).status, 403);
  assert.equal((await call('GET', `/api/conversations/${idA}/company-quick-replies`, { cookie: otherTenant.cookie })).status, 404);

  const convB = await call('POST', '/api/channels/simulated/inbound', { cookie: agentB.cookie, body: { queueId: queueB.id, body: 'Mensagem sintética.', newContact: { fullName: `Contato ${marker}`, phone: `008${String(Date.now()).slice(-8)}` }, confirmNewContact: true } });
  assert.equal(convB.status, 201);
  const listedB = await call('GET', `/api/conversations/${convB.data.conversationId}/company-quick-replies`, { cookie: agentB.cookie });
  assert.equal(listedB.status, 200);
  assert.equal(listedB.data.items.some(x => x.id === created.data.id), false);
  assert.ok(listedB.data.items.some(x => x.name === marker.toUpperCase()));

  const updated = await call('PUT', `/api/settings/company-quick-replies/${created.data.id}`, { cookie: master.cookie, body: { name: marker, body: created.data.body, active: false } });
  assert.equal(updated.status, 200);
  assert.equal((await call('GET', `/api/conversations/${idA}/company-quick-replies`, { cookie: agentA.cookie })).data.items.some(x => x.id === created.data.id), false);
  assert.equal((await call('PUT', `/api/settings/company-quick-replies/${created.data.id}`, { cookie: otherTenant.cookie, body: { name: marker, body: 'Sem acesso', active: true } })).status, 403);
});
