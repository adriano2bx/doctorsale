// CONV-27: estados locais de entrega são persistentes, progressivos e identificados como simulados.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { call, login, EMAIL, ORG_A, ORG_B, queueId, syntheticPhone } from './helpers.mjs';

test('status de entrega local avança, registra horários e permite retry após falha', async () => {
  const master = await login(ORG_A, EMAIL.master);
  const agent = await login(ORG_A, EMAIL.agenteA);
  const restrictedAgent = await login(ORG_A, EMAIL.agenteB);
  const noAccess = await login(ORG_A, EMAIL.consulta);
  const otherTenant = await login(ORG_B, EMAIL.qa);
  const marker = `CONV27-${Date.now()}`;
  const inbound = await call('POST', '/api/channels/simulated/inbound', { cookie: master.cookie, body: {
    queueId: queueId(master.me, 'Entrada'), body: 'Mensagem sintética recebida.',
    newContact: { fullName: `Contato ${marker}`, phone: syntheticPhone() }, confirmNewContact: true,
  } });
  assert.equal(inbound.status, 201);
  const id = inbound.data.conversationId;
  assert.equal((await call('POST', `/api/conversations/${id}/accept`, { cookie: agent.cookie, body: {} })).status, 200);
  const initial = (await call('GET', `/api/conversations/${id}`, { cookie: agent.cookie })).data.messages[0];
  assert.equal(initial.direction, 'entrada');
  assert.equal(initial.deliveryStatus, undefined);

  const send = async body => call('POST', `/api/conversations/${id}/messages`, { cookie: agent.cookie, body: { body } });
  const transition = async (messageId, status) => call('POST', `/api/conversations/${id}/messages/${messageId}/simulated-delivery`, { cookie: agent.cookie, body: { status } });
  const retry = async messageId => call('POST', `/api/conversations/${id}/messages/${messageId}/retry`, { cookie: agent.cookie, body: {} });

  const sent = await send('Mensagem de saída para status.');
  assert.equal(sent.status, 201);
  assert.equal(sent.data.deliveryStatus, 'sent');
  assert.ok(sent.data.deliveryTimes.sentAt);
  assert.equal(sent.data.deliveryTimes.deliveredAt, null);
  const delivered = await transition(sent.data.id, 'delivered');
  assert.equal(delivered.status, 200, delivered.raw);
  assert.ok(delivered.data.deliveryTimes.deliveredAt);
  assert.equal((await transition(sent.data.id, 'delivered')).data.unchanged, true);
  const read = await transition(sent.data.id, 'read');
  assert.equal(read.data.deliveryStatus, 'read');
  assert.ok(read.data.deliveryTimes.readAt);
  assert.equal((await transition(sent.data.id, 'delivered')).status, 409, 'não regride de lida para entregue');
  assert.equal((await retry(sent.data.id)).status, 409, 'retry só se aplica à mensagem com falha');
  assert.equal((await transition(initial.id, 'read')).status, 404, 'mensagem inbound não tem status de saída');
  assert.equal((await transition(sent.data.id, 'sent')).status, 400, 'status inicial não pode ser simulado como evento');
  assert.equal((await call('POST', `/api/conversations/${id}/messages/${sent.data.id}/simulated-delivery`, { cookie: otherTenant.cookie, body: { status: 'read' } })).status, 404, 'outro tenant não enxerga a conversa');
  assert.equal((await call('POST', `/api/conversations/${id}/messages/${sent.data.id}/simulated-delivery`, { cookie: noAccess.cookie, body: { status: 'read' } })).status, 403, 'sem permissão, o usuário não simula eventos');

  const otherInbound = await call('POST', '/api/channels/simulated/inbound', { cookie: master.cookie, body: {
    queueId: queueId(master.me, 'Retorno Restrito'), body: 'Outra entrada sintética.',
    newContact: { fullName: `Contato ${marker} segunda conversa`, phone: syntheticPhone() }, confirmNewContact: true,
  } });
  assert.equal(otherInbound.status, 201);
  assert.equal((await call('POST', `/api/conversations/${otherInbound.data.conversationId}/accept`, { cookie: restrictedAgent.cookie, body: {} })).status, 200);
  const otherSent = await call('POST', `/api/conversations/${otherInbound.data.conversationId}/messages`, { cookie: restrictedAgent.cookie, body: { body: 'Mensagem em outra conversa.' } });
  assert.equal(otherSent.status, 201);
  assert.equal((await transition(otherSent.data.id, 'delivered')).status, 404, 'mensagem de outra conversa não pode ser alterada');

  const failed = await send('Mensagem sintética que falhará.');
  assert.equal((await transition(failed.data.id, 'failed')).data.deliveryStatus, 'failed');
  const resent = await retry(failed.data.id);
  assert.equal(resent.status, 200);
  assert.equal(resent.data.deliveryStatus, 'sent');
  assert.ok(resent.data.deliveryTimes.sentAt);
  assert.equal(resent.data.deliveryTimes.failedAt, null);
  assert.equal((await retry(failed.data.id)).status, 409, 'não reenvia novamente sem nova falha');

  const detail = await call('GET', `/api/conversations/${id}`, { cookie: agent.cookie });
  assert.equal(detail.status, 200);
  assert.equal(detail.data.messages.find(m => m.id === sent.data.id).deliveryStatus, 'read');
  assert.equal(detail.data.messages.find(m => m.id === failed.data.id).deliveryStatus, 'sent');
});
