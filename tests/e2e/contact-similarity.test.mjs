// EML-14: alertar sobre possíveis cadastros duplicados sem mesclar automaticamente.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {call,login,EMAIL,ORG_A,ORG_B,syntheticPhone,syntheticCpf} from './helpers.mjs';

test('similaridade compara nome, e-mail, celular e CPF, pede confirmação e respeita tenant',async()=>{
 const master=await login(ORG_A,EMAIL.master),other=await login(ORG_B,EMAIL.qaMaster);
 const phone=syntheticPhone(),cpf=syntheticCpf(),suffix=phone.slice(-5);
 const email=`mariana.q${suffix}@example.test`,name=`Mariana Ribeiro ${suffix}`;
 const saved=await call('POST','/api/contacts',{cookie:master.cookie,body:{fullName:name,phone,email,cpf}});assert.equal(saved.status,201);
 const nearbyPhone=`${phone.slice(0,-1)}${phone.endsWith('9')?'8':'9'}`;
 const nearbyCpf=`${cpf.slice(0,-1)}${cpf.endsWith('9')?'8':'9'}`;
 const nearbyEmail=`mariana.r${suffix}@example.test`;
 const nearbyName=name.replace('Ribeiro','Ribeira');
 const body={fullName:nearbyName,phone:nearbyPhone,email:nearbyEmail,cpf:nearbyCpf,emailType:'Individual'};
 const preview=await call('POST','/api/contacts/similar',{cookie:master.cookie,body});assert.equal(preview.status,200);
 assert.equal(preview.data.items.length,1);
 assert.deepEqual(new Set(preview.data.items[0].reasons),new Set(['Nome parecido','Celular parecido','CPF parecido','E-mail parecido']));
 assert.equal(preview.data.items[0].contactId,saved.data.id);
 for(const secret of [phone,cpf,email])assert.equal(JSON.stringify(preview.data).includes(secret),false);
 const blocked=await call('POST','/api/contacts',{cookie:master.cookie,body});assert.equal(blocked.status,409);assert.equal(blocked.data.error.code,'similar_contact');
 const confirmed=await call('POST','/api/contacts',{cookie:master.cookie,body:{...body,confirmSimilar:true}});assert.equal(confirmed.status,201);
 const isolated=await call('POST','/api/contacts/similar',{cookie:other.cookie,body});assert.equal(isolated.status,200);assert.equal(isolated.data.items.length,0);
 const concurrentName=`Contato Concorrência Similar ${suffix}`;
 const concurrentBody=(n)=>({fullName:concurrentName,phone:syntheticPhone()});
 const simultaneous=await Promise.all([
  call('POST','/api/contacts',{cookie:master.cookie,body:concurrentBody(1)}),
  call('POST','/api/contacts',{cookie:master.cookie,body:concurrentBody(2)}),
 ]);
 assert.deepEqual(simultaneous.map(x=>x.status).sort(),[201,409]);
 assert.ok(simultaneous.some(x=>x.data?.error?.code==='similar_contact'));
});

test('entrada simulada pede confirmação ou vínculo ao detectar nome semelhante',async()=>{
 const master=await login(ORG_A,EMAIL.master),name=`Contato Correspondente ${syntheticPhone().slice(-5)}`;
 const candidate=await call('POST','/api/contacts',{cookie:master.cookie,body:{fullName:name,phone:syntheticPhone()}});assert.equal(candidate.status,201);
 const queueId=master.me.scope.queues[0].id,newPhone=syntheticPhone();
 const inboundBody={queueId,body:'Mensagem sintética para checagem EML-14.',newContact:{fullName:name,phone:newPhone}};
 const warning=await call('POST','/api/channels/simulated/inbound',{cookie:master.cookie,body:inboundBody});
 assert.equal(warning.status,409);assert.equal(warning.data.error.code,'similar_contact');assert.equal(warning.data.error.details.items[0].contactId,candidate.data.id);
 const linked=await call('POST','/api/channels/simulated/inbound',{cookie:master.cookie,body:{queueId,body:'Mensagem vinculada sintética.',contactId:candidate.data.id}});assert.equal(linked.status,201);
 const confirmed=await call('POST','/api/channels/simulated/inbound',{cookie:master.cookie,body:{...inboundBody,confirmNewContact:true}});assert.equal(confirmed.status,201);
});
