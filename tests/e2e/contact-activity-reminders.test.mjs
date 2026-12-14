// CTT-21: programação, lembrete interno persistente e conclusão manual.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { call, login, EMAIL, ORG_A, ORG_B } from './helpers.mjs';

test('atividade programada: lembrete único para responsável, leitura e conclusão',async()=>{
 const actor=await login(ORG_A,EMAIL.agenteA),responsible=await login(ORG_A,EMAIL.master),other=await login(ORG_A,EMAIL.agenteB),consulta=await login(ORG_A,EMAIL.consulta),cross=await login(ORG_B,EMAIL.qaMaster);
 const contact=(await call('POST','/api/contacts/search',{body:{by:'name',q:'Carla'},cookie:actor.cookie})).data.items[0];assert.ok(contact?.id);
 const suffix=Date.now().toString(36),payload={mode:'scheduled',type:'Ligação',description:`Lembrete sintético QA ${suffix}`,occurredAt:new Date(Date.now()+40*60_000).toISOString(),reminderOffsetMinutes:60,responsibleUserId:responsible.me.user.id};
 assert.equal((await call('GET','/api/notifications')).status,401);
 assert.equal((await call('POST',`/api/contacts/${contact.id}/activities`,{cookie:actor.cookie,body:{...payload,reminderOffsetMinutes:5}})).status,400);
 assert.equal((await call('POST',`/api/contacts/${contact.id}/activities`,{cookie:actor.cookie,body:{...payload,responsibleUserId:consulta.me.user.id}})).status,400);
 const created=await call('POST',`/api/contacts/${contact.id}/activities`,{cookie:actor.cookie,body:payload});assert.equal(created.status,201);assert.equal(created.data.state,'scheduled');assert.equal(created.data.reminderOffsetMinutes,60);
 const timeline=await call('GET',`/api/contacts/${contact.id}/activities`,{cookie:actor.cookie});assert.equal(timeline.status,200);assert.equal(timeline.data.items.find(x=>x.id===created.data.id).state,'scheduled');
 const restrictedActivities=await call('GET',`/api/contacts/${contact.id}/activities`,{cookie:consulta.cookie});assert.equal(restrictedActivities.status,200);assert.deepEqual(restrictedActivities.data.items,[]);
 const ctt20=await call('GET',`/api/contacts/${contact.id}/timeline?filter=scheduled`,{cookie:actor.cookie});assert.equal(ctt20.status,200);assert.ok(ctt20.data.items.some(x=>x.id===`activity:${created.data.id}`));assert.ok(Array.isArray(ctt20.data.unavailableSources));
 const inbox=await call('GET','/api/notifications',{cookie:responsible.cookie});assert.equal(inbox.status,200);const notification=inbox.data.items.find(x=>x.activityId===created.data.id);assert.ok(notification);assert.equal(notification.contactName,contact.fullName??contact.name);assert.equal(notification.state,'scheduled');assert.equal('description' in notification,false);
 const again=await call('GET','/api/notifications',{cookie:responsible.cookie});assert.equal(again.data.items.filter(x=>x.activityId===created.data.id).length,1);
 assert.equal((await call('GET','/api/notifications',{cookie:other.cookie})).data.items.some(x=>x.activityId===created.data.id),false);
 assert.equal((await call('GET','/api/notifications',{cookie:cross.cookie})).status,200);
 assert.equal((await call('POST',`/api/contacts/${contact.id}/activities/${created.data.id}/complete`,{cookie:actor.cookie})).status,200);
 const completed=await call('POST',`/api/contacts/${contact.id}/activities/${created.data.id}/complete`,{cookie:actor.cookie});assert.equal(completed.status,200);assert.equal(completed.data.state,'completed');
 const realized=await call('GET',`/api/contacts/${contact.id}/timeline?filter=realized`,{cookie:actor.cookie});const completedEvent=realized.data.items.find(x=>x.id===`activity:${created.data.id}`);assert.ok(completedEvent);assert.ok(Math.abs(Date.now()-Date.parse(completedEvent.occurredAt))<10_000);assert.equal((await call('GET',`/api/contacts/${contact.id}/timeline?filter=scheduled`,{cookie:actor.cookie})).data.items.some(x=>x.id===`activity:${created.data.id}`),false);
 const collected=await call('GET',`/api/contacts/${contact.id}/timeline?filter=collected`,{cookie:actor.cookie});assert.ok(collected.data.items.every(x=>x.kind!=='activity'));
 const all=await call('GET',`/api/contacts/${contact.id}/timeline`,{cookie:actor.cookie});const conversation=all.data.items.find(x=>x.kind==='conversation');assert.ok(conversation?.conversationId);assert.equal((await call('GET',`/api/conversations/${conversation.conversationId}`,{cookie:actor.cookie})).status,200);
 const restrictedTimeline=await call('GET',`/api/contacts/${contact.id}/timeline`,{cookie:consulta.cookie});assert.equal(restrictedTimeline.status,200);if(!consulta.me.permissions.includes('conv.view'))assert.ok(restrictedTimeline.data.items.every(x=>x.kind!=='conversation'));else for(const visible of restrictedTimeline.data.items.filter(x=>x.kind==='conversation'))assert.equal((await call('GET',`/api/conversations/${visible.conversationId}`,{cookie:consulta.cookie})).status,200);if(!consulta.me.permissions.includes('contact.sensitive.read'))assert.ok(restrictedTimeline.data.items.every(x=>x.kind!=='activity'));
 assert.equal((await call('GET',`/api/contacts/${contact.id}/timeline?filter=unknown`,{cookie:actor.cookie})).status,400);
 assert.equal((await call('GET',`/api/contacts/${contact.id}/timeline`,{cookie:cross.cookie})).status,404);
 const marked=await call('POST',`/api/notifications/${notification.id}/read`,{cookie:responsible.cookie});assert.equal(marked.status,200);assert.ok(marked.data.readAt);
 assert.deepEqual((await call('GET','/api/notifications',{cookie:consulta.cookie})).data,{unreadCount:0,items:[]});
 assert.equal((await call('POST',`/api/notifications/${notification.id}/read`,{cookie:consulta.cookie})).status,404);
 const repeat=await call('POST',`/api/notifications/${notification.id}/read`,{cookie:responsible.cookie});assert.equal(repeat.status,200);assert.equal(repeat.data.readAt,marked.data.readAt);
 assert.equal((await call('POST',`/api/notifications/${notification.id}/read`,{cookie:other.cookie})).status,404);
 assert.equal((await call('GET','/api/notifications',{cookie:responsible.cookie})).data.items.find(x=>x.id===notification.id).state,'completed');
});
