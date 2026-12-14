// CTT-09: listas configuráveis por organização preservam valores já usados.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {call,login,EMAIL,ORG_A,ORG_B,syntheticPhone} from './helpers.mjs';

test('listas de qualificação são configuráveis, isoladas e preservam cadastros',async()=>{
 const master=await login(ORG_A,EMAIL.master),other=await login(ORG_B,EMAIL.qaMaster),consulta=await login(ORG_A,EMAIL.consulta);
 const initial=await call('GET','/api/settings/contact-qualification-options',{cookie:master.cookie});assert.equal(initial.status,200);
 assert.equal(initial.data.defaults.status,'Ativo');assert.equal(initial.data.defaults.relationship,'Paciente');assert.equal(initial.data.defaults.category,'Contato Frio');
 // As listas persistem opções personalizadas usadas por execuções QA anteriores; conferir os valores canônicos por código.
 assert.equal(initial.data.items.status.filter(x=>x.systemCode?.startsWith('status.')).length,5);
 assert.equal(initial.data.items.origin.filter(x=>x.systemCode?.startsWith('origin.')).length,5);
 assert.equal((await call('GET','/api/settings/contact-qualification-options',{cookie:consulta.cookie})).status,403);
 assert.equal((await call('GET','/api/contact-qualification-options',{cookie:consulta.cookie})).status,200);
 const suffix=syntheticPhone(),original=`Origem QA ${suffix}`,renamed=`Origem QA Renomeada ${suffix}`;
 const added=await call('POST','/api/settings/contact-qualification-options',{cookie:master.cookie,body:{kind:'origin',name:original}});assert.equal(added.status,201);
 assert.equal((await call('POST','/api/settings/contact-qualification-options',{cookie:master.cookie,body:{kind:'origin',name:original.toUpperCase()}})).status,409);
 const phone=syntheticPhone();const contact=await call('POST','/api/contacts',{cookie:master.cookie,body:{fullName:`Contato Lista ${phone}`,phone,origin:original}});assert.equal(contact.status,201);assert.equal(contact.data.origin,original);
 assert.equal(contact.data.status,'Ativo');assert.equal(contact.data.relationship,'Paciente');assert.equal(contact.data.category,'Contato Frio');
 assert.equal((await call('POST','/api/contacts',{cookie:master.cookie,body:{phone:syntheticPhone()}})).status,400);
 assert.equal((await call('POST','/api/contacts',{cookie:master.cookie,body:{fullName:`Sem Telefone ${syntheticPhone()}`}})).status,400);
 assert.equal((await call('POST','/api/contacts',{cookie:master.cookie,body:{fullName:`Telefone Inválido ${syntheticPhone()}`,phone:'123'}})).status,400);
 const saved=await call('PUT',`/api/settings/contact-qualification-options/${added.data.id}`,{cookie:master.cookie,body:{name:renamed,active:true}});assert.equal(saved.status,200);assert.equal(saved.data.used,true);
 const updated=await call('GET',`/api/contacts/${contact.data.id}`,{cookie:master.cookie});assert.equal(updated.data.origin,renamed);
 const inactive=await call('PUT',`/api/settings/contact-qualification-options/${added.data.id}`,{cookie:master.cookie,body:{name:renamed,active:false}});assert.equal(inactive.status,200);assert.equal(inactive.data.used,true);
 assert.equal((await call('PATCH',`/api/contacts/${contact.data.id}`,{cookie:master.cookie,body:{fullName:`Contato Lista Preservado ${phone}`}})).status,200);
 assert.equal((await call('POST','/api/contacts',{cookie:master.cookie,body:{fullName:`Novo Contato Lista ${phone}`,phone:syntheticPhone(),origin:renamed}})).status,400);
 assert.equal((await call('DELETE',`/api/settings/contact-qualification-options/${added.data.id}`,{cookie:master.cookie})).status,409);
 const unused=await call('POST','/api/settings/contact-qualification-options',{cookie:master.cookie,body:{kind:'category',name:`Categoria QA ${suffix}`}});assert.equal(unused.status,201);
 assert.equal((await call('DELETE',`/api/settings/contact-qualification-options/${unused.data.id}`,{cookie:master.cookie})).status,204);
 const customStatus=await call('POST','/api/settings/contact-qualification-options',{cookie:master.cookie,body:{kind:'status',name:`Status QA ${suffix}`}});assert.equal(customStatus.status,201);
 const statusContact=await call('POST','/api/contacts',{cookie:master.cookie,body:{fullName:`Contato Status ${phone}`,phone:syntheticPhone(),status:customStatus.data.name}});assert.equal(statusContact.status,201);
 const renamedStatus=`Status QA Renomeado ${suffix}`;
 const statusRename=await call('PUT',`/api/settings/contact-qualification-options/${customStatus.data.id}`,{cookie:master.cookie,body:{name:renamedStatus,active:true}});assert.equal(statusRename.status,200);assert.equal(statusRename.data.used,true);
 assert.equal((await call('DELETE',`/api/settings/contact-qualification-options/${customStatus.data.id}`,{cookie:master.cookie})).status,409);
 const defaultOption=initial.data.items.status.find(x=>x.isDefault);assert.ok(defaultOption);
 assert.equal((await call('PUT',`/api/settings/contact-qualification-options/${defaultOption.id}`,{cookie:master.cookie,body:{name:defaultOption.name,active:false}})).status,409);
 assert.equal((await call('DELETE',`/api/settings/contact-qualification-options/${defaultOption.id}`,{cookie:master.cookie})).status,409);
 const isolated=await call('GET','/api/settings/contact-qualification-options',{cookie:other.cookie});assert.equal(isolated.status,200);assert.equal(isolated.data.items.origin.some(x=>x.id===added.data.id),false);
});
