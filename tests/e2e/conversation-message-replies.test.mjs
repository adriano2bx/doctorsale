// CONV-26: mensagens citadas permanecem ligadas à mesma conversa.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { call, login, EMAIL, ORG_A, queueId, syntheticPhone } from './helpers.mjs';

test('agente e contato podem responder citando mensagens da mesma conversa', async () => {
  const master=await login(ORG_A,EMAIL.master);
  const agentA=await login(ORG_A,EMAIL.agenteA);
  const agentB=await login(ORG_A,EMAIL.agenteB);
  const entry=queueId(master.me,'Entrada'); const restricted=queueId(master.me,'Retorno Restrito');
  const marker=`CONV26-${Date.now()}`;
  const inbound=async(queue,suffix)=>call('POST','/api/channels/simulated/inbound',{cookie:master.cookie,body:{queueId:queue,body:`Mensagem recebida ${suffix}.`,newContact:{fullName:`Contato ${marker} ${suffix}`,phone:syntheticPhone()},confirmNewContact:true}});
  const a=await inbound(entry,'A'); assert.equal(a.status,201);
  assert.equal((await call('POST',`/api/conversations/${a.data.conversationId}/accept`,{cookie:agentA.cookie,body:{}})).status,200);
  const first=(await call('GET',`/api/conversations/${a.data.conversationId}`,{cookie:agentA.cookie})).data.messages[0];
  assert.ok(first?.id);

  const outgoing=await call('POST',`/api/conversations/${a.data.conversationId}/messages`,{cookie:agentA.cookie,body:{body:'Resposta do agente citada.',replyToMessageId:first.id}});
  assert.equal(outgoing.status,201); assert.equal(outgoing.data.replyTo.body,first.body);
  const incoming=await call('POST',`/api/conversations/${a.data.conversationId}/simulated-reply`,{cookie:agentA.cookie,body:{body:'Resposta do contato citada.',replyToMessageId:outgoing.data.id}});
  assert.equal(incoming.status,201); assert.equal(incoming.data.replyTo.body,'Resposta do agente citada.');
  const detail=await call('GET',`/api/conversations/${a.data.conversationId}`,{cookie:agentA.cookie});
  assert.equal(detail.status,200); assert.equal(detail.data.messages.length,3);
  assert.equal(detail.data.messages[1].replyTo.id,first.id);
  assert.equal(detail.data.messages[2].replyTo.id,outgoing.data.id);
  assert.equal((await call('POST',`/api/conversations/${a.data.conversationId}/messages`,{cookie:agentA.cookie,body:{body:'Citação inválida.',replyToMessageId:'00000000-0000-0000-0000-000000000000'}})).status,404);
  assert.equal((await call('POST',`/api/conversations/${a.data.conversationId}/messages`,{cookie:agentA.cookie,body:{body:'UUID inválido.',replyToMessageId:'not-a-uuid'}})).status,404);

  const b=await inbound(restricted,'B'); assert.equal(b.status,201);
  assert.equal((await call('POST',`/api/conversations/${b.data.conversationId}/accept`,{cookie:agentB.cookie,body:{}})).status,200);
  const other=(await call('GET',`/api/conversations/${b.data.conversationId}`,{cookie:agentB.cookie})).data.messages[0];
  assert.equal((await call('POST',`/api/conversations/${a.data.conversationId}/messages`,{cookie:agentA.cookie,body:{body:'Citação de outra conversa.',replyToMessageId:other.id}})).status,404);
});
