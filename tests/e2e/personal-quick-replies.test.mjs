// CONV-25: respostas rápidas são privadas do usuário, ainda que compartilhem organização.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { call, login, EMAIL, ORG_A, ORG_B } from './helpers.mjs';

test('respostas rápidas pessoais permitem criar/editar/excluir e não atravessam usuários ou tenants', async () => {
  const master = await login(ORG_A, EMAIL.master);
  const catalog = await call('GET', '/api/access/catalog', { cookie: master.cookie });
  assert.equal(catalog.status, 200);
  assert.ok(catalog.data.permissions.some((p) => p.key === 'conv.personal_quick_replies.manage'));
  const users = (await call('GET', '/api/access/users', { cookie: master.cookie })).data.items;
  const ownerRow = users.find((u) => u.name === 'Agente Demonstrativa A');
  assert.ok(ownerRow, 'usuário sintético de QA existe');
  const profileName = `Gestão de respostas QA ${Date.now()}`;
  const profile = await call('POST', '/api/access/profiles', { cookie: master.cookie, body: {
    name: profileName,
    conversationView: 'mine',
    permissions: ['conv.view', 'conv.personal_quick_replies.manage'],
  } });
  assert.equal(profile.status, 201);
  const masterProfile = (await call('GET', '/api/access/profiles', { cookie: master.cookie })).data.items.find((p) => p.isMaster);
  assert.ok(masterProfile.permissions.includes('conv.personal_quick_replies.manage'), 'Master pode conceder o controle a outro perfil');
  const assigned = await call('PUT', `/api/access/users/${ownerRow.id}`, { cookie: master.cookie, body: {
    profileId: profile.data.id, status: 'ativo', groupIds: ownerRow.groupIds,
    channelIds: ownerRow.channelIds, queueIds: ownerRow.queueIds,
  } });
  assert.equal(assigned.status, 200);
  const owner = await login(ORG_A, EMAIL.agenteA);
  const peer = await login(ORG_A, EMAIL.agenteB);
  const otherTenant = await login(ORG_B, EMAIL.qaMaster);
  const readOnly = await login(ORG_A, EMAIL.consulta);
  const endpoint = '/api/personal-quick-replies';
  const marker = `QA${Date.now()}`;
  const replyName = `Saudação ${marker}`;

  try {
  assert.equal(owner.me.permissions.includes('conv.message'), false, 'gerenciar respostas não concede envio de mensagens');
  assert.equal((await call('GET', endpoint, { cookie: readOnly.cookie })).status, 403);
  assert.equal((await call('GET', endpoint, { cookie: peer.cookie })).status, 403, 'conv.message sozinho não concede gestão');
  assert.equal((await call('GET', endpoint, { cookie: otherTenant.cookie })).data.items.some((x) => x.name === replyName), false);
  assert.equal((await call('GET', endpoint, { cookie: owner.cookie })).data.items.some((x) => x.name === replyName), false);

  const created = await call('POST', endpoint, { cookie: owner.cookie, body: { name: replyName, body: 'Olá, {nome}. Como posso ajudar?' } });
  assert.equal(created.status, 201);
  assert.equal(created.data.name, replyName);
  assert.equal(created.data.body, 'Olá, {nome}. Como posso ajudar?');
  const id = created.data.id;

  assert.equal((await call('POST', endpoint, { cookie: owner.cookie, body: { name: replyName.toUpperCase(), body: 'Texto duplicado.' } })).status, 409);
  assert.equal((await call('POST', endpoint, { cookie: owner.cookie, body: { name: ' ', body: 'Texto.' } })).status, 400);
  assert.equal((await call('GET', endpoint, { cookie: peer.cookie })).status, 403);
  assert.equal((await call('GET', endpoint, { cookie: otherTenant.cookie })).data.items.some((x) => x.name === replyName), false);

  assert.equal((await call('PUT', `${endpoint}/${id}`, { cookie: peer.cookie, body: { name: 'Acesso indevido', body: 'Não pode editar.' } })).status, 403);
  assert.equal((await call('DELETE', `${endpoint}/${id}`, { cookie: peer.cookie })).status, 403);
  assert.equal((await call('PUT', `${endpoint}/${id}`, { cookie: otherTenant.cookie, body: { name: 'Outro tenant', body: 'Não pode editar.' } })).status, 404);

  const updatedName = `Atualizada ${marker}`;
  const updated = await call('PUT', `${endpoint}/${id}`, { cookie: owner.cookie, body: { name: updatedName, body: 'Olá, {nome}. Protocolo {protocolo}.' } });
  assert.equal(updated.status, 200);
  assert.equal(updated.data.body, 'Olá, {nome}. Protocolo {protocolo}.');
  assert.ok((await call('GET', endpoint, { cookie: owner.cookie })).data.items.some((x) => x.id === id && x.name === updatedName));

  assert.equal((await call('DELETE', `${endpoint}/${id}`, { cookie: owner.cookie })).status, 200);
  assert.equal((await call('GET', endpoint, { cookie: owner.cookie })).data.items.some((x) => x.id === id), false);
  } finally {
    const restored = await call('PUT', `/api/access/users/${ownerRow.id}`, { cookie: master.cookie, body: {
      profileId: ownerRow.profile.id, status: 'ativo', groupIds: ownerRow.groupIds,
      channelIds: ownerRow.channelIds, queueIds: ownerRow.queueIds,
    } });
    assert.equal(restored.status, 200, 'perfil sintético original restaurado');
    const removed = await call('DELETE', `/api/access/profiles/${profile.data.id}`, { cookie: master.cookie });
    assert.equal(removed.status, 204, 'perfil de teste removido');
  }
});
