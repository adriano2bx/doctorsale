// CTT-15: primeiro contato em atendimento simulado e remoção na interação seguinte.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { call, login, EMAIL, ORG_A, queueId, syntheticPhone } from './helpers.mjs';

test('selo de primeiro contato persiste, sai na segunda conversa ou manualmente', async () => {
  const master = await login(ORG_A, EMAIL.master);
  const agent = await login(ORG_A, EMAIL.agenteA);
  const phone = syntheticPhone();
  const name = `Contato Inicial ${phone}`;
  const queue = queueId(master.me, 'Entrada');
  assert.ok(queue);
  await call('PUT','/api/me/presence',{cookie:agent.cookie,body:{availability:'available'}});

  const inbound = async () => call('POST','/api/channels/simulated/inbound',{cookie:master.cookie,body:{queueId:queue,body:'Mensagem sintética de contato.',newContact:{fullName:name,phone}}});
  const first = await inbound();
  assert.equal(first.status,201);
  const found = await call('POST','/api/contacts/search',{body:{by:'phone',q:phone},cookie:master.cookie});
  assert.equal(found.status,200);
  const contact = found.data.items[0];
  assert.equal(contact.relationship, 'Paciente potencial');
  assert.equal(contact.firstContact,true);
  const firstDate = contact.firstContactAt;

  const repeatedInSameConversation = await call('POST','/api/channels/simulated/inbound',{cookie:master.cookie,body:{queueId:queue,body:'Continuação sintética.',contactId:contact.id}});
  assert.equal(repeatedInSameConversation.status,201);
  assert.equal(repeatedInSameConversation.data.reused,true);
  assert.equal((await call('GET',`/api/contacts/${contact.id}`,{cookie:master.cookie})).data.firstContact,true);

  const detail = await call('GET',`/api/conversations/${first.data.conversationId}`,{cookie:agent.cookie});
  assert.equal(detail.status,200);
  if (detail.data.status === 'fila') {
    const accepted = await call('POST',`/api/conversations/${first.data.conversationId}/accept`,{cookie:agent.cookie,body:{}});
    assert.equal(accepted.status,200);
  } else assert.equal(detail.data.assignedToMe,true);
  const reasons = (await call('GET','/api/close-reasons',{cookie:agent.cookie})).data.items;
  const closed = await call('POST',`/api/conversations/${first.data.conversationId}/close`,{cookie:agent.cookie,body:{reasonId:reasons[0].id}});
  assert.equal(closed.status,200);

  const second = await call('POST','/api/channels/simulated/inbound',{cookie:master.cookie,body:{queueId:queue,body:'Nova conversa sintética.',contactId:contact.id}});
  assert.equal(second.status,201);
  assert.equal(second.data.reused,false);
  const afterSecond = await call('GET',`/api/contacts/${contact.id}`,{cookie:master.cookie});
  assert.equal(afterSecond.data.firstContact,false);
  assert.equal(afterSecond.data.firstContactAt,firstDate);
  const history = await call('GET',`/api/contacts/${contact.id}/first-contact-history`,{cookie:master.cookie});
  assert.deepEqual(history.data.items.map(x=>x.kind),['second_interaction_removed','registered']);
  const filtered = await call('POST','/api/contacts/search',{body:{by:'term',firstContact:true,q:name},cookie:master.cookie});
  assert.deepEqual(filtered.data.items,[]);

  const phone2 = syntheticPhone();
  const name2 = `Contato Remoção ${phone2}`;
  const third = await call('POST','/api/channels/simulated/inbound',{cookie:master.cookie,body:{queueId:queue,body:'Primeiro contato sintético.',newContact:{fullName:name2,phone:phone2}}});
  assert.equal(third.status,201);
  const found2 = await call('POST','/api/contacts/search',{body:{by:'phone',q:phone2},cookie:master.cookie});
  const contact2 = found2.data.items[0];
  const removed = await call('POST',`/api/contacts/${contact2.id}/first-contact/remove`,{cookie:master.cookie,body:{}});
  assert.equal(removed.status,200);
  assert.equal(removed.data.firstContact,false);
  assert.ok(removed.data.firstContactAt);
  const history2 = await call('GET',`/api/contacts/${contact2.id}/first-contact-history`,{cookie:master.cookie});
  assert.deepEqual(history2.data.items.map(x=>x.kind),['manually_removed','registered']);
  const consulta = await login(ORG_A,EMAIL.consulta);
  assert.equal((await call('POST',`/api/contacts/${contact2.id}/first-contact/remove`,{cookie:consulta.cookie,body:{}})).status,403);
});
