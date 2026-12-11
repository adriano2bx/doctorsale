// Configurações locais de Canais e Atendimento. Requer banco Postgres descartável migrado até 0006.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { call, login, EMAIL, ORG_A } from './helpers.mjs';

test('Canais e filas: permissão, persistência, estado provider-neutral, concorrência e PRM-R1/R2', async () => {
  const run=Date.now().toString(36);
  const master=await login(ORG_A,EMAIL.master), agent=await login(ORG_A,EMAIL.agenteA);
  const agentRow=(await call('GET','/api/access/users',{cookie:master.cookie})).data.items.find(x=>x.id===agent.me.user.id);
  const denied=await call('GET','/api/settings/channels',{cookie:agent.cookie}); assert.equal(denied.status,403);
  assert.equal((await call('PATCH','/api/settings/channels/general-hours',{cookie:agent.cookie,body:{hours:null}})).status,403);
  const before=(await call('GET','/api/settings/channels',{cookie:master.cookie})).data;
  assert.equal(before.simulatedChannel.noExternalConnection,true);
  assert.ok(before.providers.every(p=>p.connectionState==='not_configured'&&p.credentialsCollected===false));
  const ch=before.channels.find(x=>x.name==='Canal simulado A'); assert.ok(ch);
  const q=ch.queues.find(x=>x.name==='Entrada'); assert.ok(q);
  const oldCapacity={globalCapacity:before.distributionCapacity,userCapacities:before.userCapacities.map(x=>({userId:x.user_id,capacity:x.capacity}))};
  let queueManagerProfileId=null, agentProfileChanged=false;
  const conv=(await call('GET','/api/conversations?view=entrada',{cookie:master.cookie})).data.items.find(x=>x.queue.id===q.id);
  assert.ok(conv);
  try {
    const queueManager=await call('POST','/api/access/profiles',{cookie:master.cookie,body:{name:`Gestor fila QA ${run}`,conversationView:'scope',active:true,permissions:['queues.manage']}});
    assert.equal(queueManager.status,201); queueManagerProfileId=queueManager.data.id;
    const assigned=await call('PUT',`/api/access/users/${agentRow.id}`,{cookie:master.cookie,body:{profileId:queueManagerProfileId,status:'ativo',groupIds:agentRow.groupIds,channelIds:agentRow.channelIds,queueIds:agentRow.queueIds}});
    assert.equal(assigned.status,200); agentProfileChanged=true;
    assert.equal((await call('GET','/api/settings/channels',{cookie:agent.cookie})).status,200,'queues.manage pode consultar dados necessários à configuração de filas');
    assert.equal((await call('PATCH',`/api/settings/channels/${ch.id}`,{cookie:agent.cookie,body:{distributionEnabled:false,defaultQueueId:q.id,hoursOverride:null,userIds:[],groupIds:[]}})).status,403,'queues.manage não pode editar canais');
    const restoredAgent=await call('PUT',`/api/access/users/${agentRow.id}`,{cookie:master.cookie,body:{profileId:agentRow.profile.id,status:'ativo',groupIds:agentRow.groupIds,channelIds:agentRow.channelIds,queueIds:agentRow.queueIds}});
    assert.equal(restoredAgent.status,200,'perfil original do agente restaurado');
    agentProfileChanged=false;
    const concurrent=await Promise.all([`Fila QA Alfa ${run}`,`Fila QA Beta ${run}`].map(name=>call('POST',`/api/settings/channels/${ch.id}/queues`,{cookie:master.cookie,body:{name}})));
    assert.ok(concurrent.every(x=>x.status===201));
    assert.equal(concurrent[0].data.id===concurrent[1].data.id,false);
    const concurrentRead=(await call('GET','/api/settings/channels',{cookie:master.cookie})).data.channels.find(x=>x.id===ch.id).queues;
    assert.ok(concurrent.every(x=>concurrentRead.some(q=>q.id===x.data.id)),'vínculos concorrentes persistem sob o canal correto');
    const channelCfg=await call('PATCH',`/api/settings/channels/${ch.id}`,{cookie:master.cookie,body:{distributionEnabled:false,defaultQueueId:q.id,hoursOverride:{intervals:[{day:1,start:'09:00',end:'17:00'}]},userIds:[],groupIds:[]}});
    assert.equal(channelCfg.status,200);
    const capacityCfg=await call('PATCH','/api/settings/distribution-capacity',{cookie:master.cookie,body:{globalCapacity:8,userCapacities:[{userId:agent.me.user.id,capacity:3}]}});
    assert.equal(capacityCfg.status,200);
    const renamedQueue=`Fila Renomeada QA ${run}`;
    const queueCfg=await call('PUT',`/api/settings/queues/${q.id}`,{cookie:master.cookie,body:{name:renamedQueue,active:true,distributionEnabled:false,hoursOverride:null,userIds:[],groupIds:[]}});
    assert.equal(queueCfg.status,200);
    assert.equal(queueCfg.data.name,renamedQueue,'o nome da fila pode ser alterado');
    assert.equal((await call('GET','/api/conversations?view=entrada',{cookie:agent.cookie})).data.items.some(x=>x.id===conv.id),false,'perda de canal e fila remove conversa da lista');
    for(const path of [`/api/conversations/${conv.id}`,`/api/conversations/${conv.id}/timeline`,`/api/conversations/${conv.id}/requisition`]) {
      assert.equal((await call('GET',path,{cookie:agent.cookie})).status,404,'R1/R2 protegem leitura');
    }
    assert.equal((await call('POST',`/api/conversations/${conv.id}/messages`,{cookie:agent.cookie,body:{body:'texto sintético'}})).status,404,'R1/R2 protegem escrita');
    const after=(await call('GET','/api/settings/channels',{cookie:master.cookie})).data.channels.find(x=>x.id===ch.id);
    assert.equal(after.distribution_enabled,false); assert.equal(after.hours_override.intervals[0].start,'09:00');
    assert.equal(after.queues.find(x=>x.id===q.id).distribution_enabled,false);
    assert.equal(after.queues.find(x=>x.id===q.id).name,renamedQueue);
    assert.equal(after.queues.find(x=>x.id===q.id).id,q.id,'o ID imutável da fila permanece estável');
    const capRead=(await call('GET','/api/settings/channels',{cookie:master.cookie})).data;
    assert.equal(capRead.distributionCapacity,8); assert.deepEqual(capRead.userCapacities.find(x=>x.user_id===agent.me.user.id)?.capacity,3);
  } finally {
    if(agentProfileChanged) await call('PUT',`/api/access/users/${agentRow.id}`,{cookie:master.cookie,body:{profileId:agentRow.profile.id,status:'ativo',groupIds:agentRow.groupIds,channelIds:agentRow.channelIds,queueIds:agentRow.queueIds}});
    if(queueManagerProfileId) await call('DELETE',`/api/access/profiles/${queueManagerProfileId}`,{cookie:master.cookie});
    await call('PATCH',`/api/settings/channels/${ch.id}`,{cookie:master.cookie,body:{distributionEnabled:ch.distribution_enabled,defaultQueueId:ch.default_queue_id,hoursOverride:ch.hours_override,userIds:ch.user_ids,groupIds:ch.group_ids}});
    await call('PATCH','/api/settings/distribution-capacity',{cookie:master.cookie,body:oldCapacity});
    await call('PUT',`/api/settings/queues/${q.id}`,{cookie:master.cookie,body:{name:q.name,active:q.active,distributionEnabled:q.distribution_enabled,hoursOverride:q.hours_override,userIds:q.user_ids,groupIds:q.group_ids}});
    for(const r of (await call('GET','/api/settings/channels',{cookie:master.cookie})).data.channels.find(x=>x.id===ch.id).queues.filter(x=>x.name.includes(run))) {
      await call('PUT',`/api/settings/queues/${r.id}`,{cookie:master.cookie,body:{name:r.name,active:false,distributionEnabled:false,hoursOverride:null,userIds:[],groupIds:[]}});
    }
  }
});
