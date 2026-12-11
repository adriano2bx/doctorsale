// CONV-25: respostas rápidas são privadas do usuário, ainda que compartilhem organização.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { call, login, EMAIL, ORG_A, ORG_B } from './helpers.mjs';

test('respostas rápidas pessoais permitem criar/editar/excluir e não atravessam usuários ou tenants', async () => {
  const owner = await login(ORG_A, EMAIL.agenteA);
  const peer = await login(ORG_A, EMAIL.agenteB);
  const otherTenant = await login(ORG_B, EMAIL.qa);
  const readOnly = await login(ORG_A, EMAIL.consulta);
  const endpoint = '/api/personal-quick-replies';
  const marker = `QA${Date.now()}`;
  const replyName = `Saudação ${marker}`;
  const peerName = `Privada ${marker}`;

  assert.equal((await call('GET', endpoint, { cookie: readOnly.cookie })).status, 403);
  assert.equal((await call('GET', endpoint, { cookie: owner.cookie })).data.items.some((x) => x.name === replyName), false);

  const created = await call('POST', endpoint, { cookie: owner.cookie, body: { name: replyName, body: 'Olá, {nome}. Como posso ajudar?' } });
  assert.equal(created.status, 201);
  assert.equal(created.data.name, replyName);
  assert.equal(created.data.body, 'Olá, {nome}. Como posso ajudar?');
  const id = created.data.id;

  assert.equal((await call('POST', endpoint, { cookie: owner.cookie, body: { name: replyName.toUpperCase(), body: 'Texto duplicado.' } })).status, 409);
  assert.equal((await call('POST', endpoint, { cookie: owner.cookie, body: { name: ' ', body: 'Texto.' } })).status, 400);
  assert.equal((await call('GET', endpoint, { cookie: peer.cookie })).data.items.some((x) => x.name === replyName), false);
  assert.equal((await call('GET', endpoint, { cookie: otherTenant.cookie })).data.items.some((x) => x.name === replyName), false);

  assert.equal((await call('PUT', `${endpoint}/${id}`, { cookie: peer.cookie, body: { name: 'Acesso indevido', body: 'Não pode editar.' } })).status, 404);
  assert.equal((await call('DELETE', `${endpoint}/${id}`, { cookie: peer.cookie })).status, 404);
  assert.equal((await call('PUT', `${endpoint}/${id}`, { cookie: otherTenant.cookie, body: { name: 'Outro tenant', body: 'Não pode editar.' } })).status, 404);

  const updatedName = `Atualizada ${marker}`;
  const updated = await call('PUT', `${endpoint}/${id}`, { cookie: owner.cookie, body: { name: updatedName, body: 'Olá, {nome}. Protocolo {protocolo}.' } });
  assert.equal(updated.status, 200);
  assert.equal(updated.data.body, 'Olá, {nome}. Protocolo {protocolo}.');
  assert.ok((await call('GET', endpoint, { cookie: owner.cookie })).data.items.some((x) => x.id === id && x.name === updatedName));

  const peerCreated = await call('POST', endpoint, { cookie: peer.cookie, body: { name: peerName, body: 'Texto só do usuário B.' } });
  assert.equal(peerCreated.status, 201);
  assert.equal((await call('GET', endpoint, { cookie: owner.cookie })).data.items.some((x) => x.id === peerCreated.data.id), false);
  assert.equal((await call('GET', endpoint, { cookie: peer.cookie })).data.items.some((x) => x.id === peerCreated.data.id), true);

  assert.equal((await call('DELETE', `${endpoint}/${id}`, { cookie: owner.cookie })).status, 200);
  assert.equal((await call('DELETE', `${endpoint}/${peerCreated.data.id}`, { cookie: peer.cookie })).status, 200);
  assert.equal((await call('GET', endpoint, { cookie: owner.cookie })).data.items.some((x) => x.id === id), false);
});
