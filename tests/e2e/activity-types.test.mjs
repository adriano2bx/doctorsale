// C-08 / MK-127: catálogo por organização; não cobre execução ou agendamento.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { call, login, EMAIL, ORG_A, ORG_B } from './helpers.mjs';

test('catálogo de atividades: defaults, autorização, isolamento e CRUD', async () => {
  const masterA=await login(ORG_A,EMAIL.master), masterB=await login(ORG_B,EMAIL.qaMaster), consulta=await login(ORG_A,EMAIL.consulta);
  const suffix=Date.now().toString(36);let created;
  try {
    const defaults=(await call('GET','/api/settings/activity-types',{cookie:masterA.cookie}));
    assert.equal(defaults.status,200);assert.equal(defaults.data.items.length>=15,true);
    assert.ok(defaults.data.items.some(x=>x.name==='Whatsapp'&&x.behavior==='Mensagem por canal'));
    assert.equal((await call('GET','/api/settings/activity-types')).status,401);
    assert.equal((await call('GET','/api/settings/activity-types',{cookie:consulta.cookie})).status,403);
    assert.equal((await call('POST','/api/settings/activity-types',{cookie:consulta.cookie,body:{name:`Negada QA ${suffix}`,behavior:'Ligação'}})).status,403);
    created=(await call('POST','/api/settings/activity-types',{cookie:masterA.cookie,body:{name:`Revisão QA ${suffix}`,behavior:'Reunião online'}})).data;
    assert.ok(created.id);
    assert.equal((await call('POST','/api/settings/activity-types',{cookie:masterA.cookie,body:{name:`Invalido QA ${suffix}`,behavior:'Enviar WhatsApp'}})).status,400);
    assert.equal((await call('GET','/api/settings/activity-types',{cookie:masterB.cookie})).data.items.some(x=>x.id===created.id),false);
    assert.equal((await call('PUT',`/api/settings/activity-types/${created.id}`,{cookie:masterB.cookie,body:{name:created.name,behavior:created.behavior,active:true}})).status,404);
    const renamed=`Revisão editada QA ${suffix}`;
    const updated=await call('PUT',`/api/settings/activity-types/${created.id}`,{cookie:masterA.cookie,body:{name:renamed,behavior:'Tarefa simples',active:false}});
    assert.equal(updated.status,200);assert.equal(updated.data.name,renamed);assert.equal(updated.data.behavior,'Tarefa simples');assert.equal(updated.data.active,false);
    assert.equal((await call('DELETE',`/api/settings/activity-types/${created.id}`,{cookie:masterA.cookie})).status,200);created=null;
  } finally {
    if(created)await call('DELETE',`/api/settings/activity-types/${created.id}`,{cookie:masterA.cookie});
  }
});
