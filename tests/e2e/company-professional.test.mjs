import test from 'node:test';
import assert from 'node:assert/strict';
import { call, login, EMAIL, ORG_A, ORG_B, syntheticPhone } from './helpers.mjs';

const check=(s,w)=>{const n=[...s].reduce((a,d,i)=>a+Number(d)*w[i],0)%11;return n<2?0:11-n};
const makeCnpj=(seed)=>{const base=`12345678${seed.slice(-4).padStart(4,'0')}`;const a=check(base,[5,4,3,2,9,8,7,6,5,4,3,2]);const b=check(`${base}${a}`,[6,5,4,3,2,9,8,7,6,5,4,3,2]);return `${base}${a}${b}`};
const companyBody=(suffix,cnpj)=>({name:`Empresa QA ${suffix}`,legalName:`Empresa Sintética QA ${suffix} LTDA`,cnpj,relationship:'Cliente potencial',companySize:'10 a 20 funcionários',phone:'11987654321',email:`qa${suffix.replace(/[^a-z0-9]/gi,'')}@empresa.example.test`,emailType:'Coletivo'});

test('cadastro CRM de empresa e vínculo profissional de contato isolados por organização',async()=>{
 const a=await login(ORG_A,EMAIL.master),b=await login(ORG_B,EMAIL.qaMaster),suffix=Date.now().toString().slice(-8),cnpj=makeCnpj(suffix);
 const body=companyBody(suffix,cnpj);body.accountManagerId=a.me.user.id;
 const invalid=await call('POST','/api/companies',{cookie:a.cookie,body:{...body,cnpj:cnpj.slice(0,-1)+(cnpj.endsWith('0')?'1':'0')}});
 assert.equal(invalid.status,400);
 const created=await call('POST','/api/companies',{cookie:a.cookie,body});
 assert.equal(created.status,201,created.raw);assert.equal(created.data.cnpj,cnpj);assert.equal(created.data.status,'Ativa');assert.equal(created.data.accountManager.id,a.me.user.id);
 const cid=created.data.id;
 const listed=await call('GET',`/api/companies?q=${encodeURIComponent(suffix)}&managerId=${a.me.user.id}&limit=10`,{cookie:a.cookie});assert.equal(listed.status,200,listed.raw);assert.equal(listed.data.count,1);assert.equal(listed.data.items[0].id,cid);
 const duplicate=await call('POST','/api/companies',{cookie:a.cookie,body:companyBody(`${suffix} Duplicada`,cnpj)});
 assert.equal(duplicate.status,409,duplicate.raw);assert.equal(duplicate.data.error.code,'duplicate_company');
 const isolated=await call('GET',`/api/companies/${cid}`,{cookie:b.cookie});assert.equal(isolated.status,404);
 const otherOrg=await call('POST','/api/companies',{cookie:b.cookie,body:companyBody(`${suffix} Outra org`,cnpj)});
 assert.equal(otherOrg.status,201,otherOrg.raw);
 const phone=syntheticPhone(),contact=await call('POST','/api/contacts',{cookie:a.cookie,body:{fullName:`Profissional Sintético ${suffix}`,phone,companyId:cid,activity:'Empregado',jobTitle:'Cargo QA',workMobile:'11987654322',workPhone:'1133334444',workEmail:'profissional@example.test'}});
 assert.equal(contact.status,201,contact.raw);assert.equal(contact.data.professional.companyId,cid);assert.equal(contact.data.professional.companyName,created.data.name);
 const linked=await call('GET',`/api/companies/${cid}`,{cookie:a.cookie});assert.equal(linked.status,200);assert.equal(linked.data.contacts.length,1);assert.equal(linked.data.contacts[0].id,contact.data.id);
 const second=await call('POST','/api/contacts',{cookie:a.cookie,body:{fullName:`Contato Empresa Secundário ${suffix}`,phone:syntheticPhone(),companyId:cid}});assert.equal(second.status,201,second.raw);
 const firstActivity=await call('POST',`/api/contacts/${contact.data.id}/activities`,{cookie:a.cookie,body:{type:'Ligação',description:'Descrição sintética da primeira atividade',occurredAt:'2025-01-02T10:00:00-03:00'}});assert.equal(firstActivity.status,201,firstActivity.raw);
 const secondActivity=await call('POST',`/api/contacts/${second.data.id}/activities`,{cookie:a.cookie,body:{type:'Reunião Presencial',description:'Descrição sintética da segunda atividade',occurredAt:'2025-01-02T10:00:00-03:00'}});assert.equal(secondActivity.status,201,secondActivity.raw);
 const timeline=await call('GET',`/api/companies/${cid}/timeline`,{cookie:a.cookie});assert.equal(timeline.status,200,timeline.raw);assert.equal(timeline.data.items.length,2);const expectedOrder=[firstActivity.data.id,secondActivity.data.id].sort().reverse();assert.deepEqual(timeline.data.items.map(x=>x.id),expectedOrder);assert.equal(timeline.data.items.find(x=>x.contactId===second.data.id).description,'Descrição sintética da segunda atividade');
 const page1=await call('GET',`/api/companies/${cid}/timeline?limit=1`,{cookie:a.cookie});assert.equal(page1.status,200,page1.raw);assert.equal(page1.data.items.length,1);assert.equal(page1.data.hasMore,true);assert.ok(page1.data.nextCursor);assert.equal(page1.data.items[0].id,expectedOrder[0]);
 const page2=await call('GET',`/api/companies/${cid}/timeline?limit=1&cursor=${encodeURIComponent(page1.data.nextCursor)}`,{cookie:a.cookie});assert.equal(page2.status,200,page2.raw);assert.equal(page2.data.items.length,1);assert.equal(page2.data.hasMore,false);assert.equal(page2.data.nextCursor,null);assert.equal(page2.data.items[0].id,expectedOrder[1]);
 assert.equal((await call('GET',`/api/companies/${cid}/timeline?limit=101`,{cookie:a.cookie})).status,400);assert.equal((await call('GET',`/api/companies/${cid}/timeline?cursor=inv%C3%A1lido`,{cookie:a.cookie})).status,400);
 const restricted=await login(ORG_A,EMAIL.consulta);if(restricted.me.permissions.includes('contact.read')){const hidden=await call('GET',`/api/companies/${cid}/timeline`,{cookie:restricted.cookie});assert.equal(hidden.status,200,hidden.raw);if(!restricted.me.permissions.includes('contact.sensitive.read'))assert.deepEqual(hidden.data,{items:[],hasMore:false,nextCursor:null});}
 assert.equal((await call('GET',`/api/companies/${cid}/timeline`,{cookie:b.cookie})).status,404);
 const blockedDelete=await call('DELETE',`/api/companies/${cid}`,{cookie:a.cookie});assert.equal(blockedDelete.status,409);assert.equal(blockedDelete.data.error.code,'company_in_use');
 const changed=await call('PATCH',`/api/companies/${cid}`,{cookie:a.cookie,body:{status:'Inativa',address:'Endereço sintético'}});assert.equal(changed.status,200);assert.equal(changed.data.status,'Inativa');
 const crossLink=await call('PATCH',`/api/contacts/${contact.data.id}`,{cookie:a.cookie,body:{companyId:otherOrg.data.id}});
 assert.equal(crossLink.status,404);
 const editContact=await call('PATCH',`/api/contacts/${contact.data.id}`,{cookie:a.cookie,body:{jobTitle:'Cargo Atualizado'}});
 assert.equal(editContact.status,200,editContact.raw);assert.equal(editContact.data.professional.jobTitle,'Cargo Atualizado');assert.equal(editContact.data.professional.companyId,cid);
 const unlink=await call('PATCH',`/api/contacts/${contact.data.id}`,{cookie:a.cookie,body:{companyId:null}});assert.equal(unlink.status,200);assert.equal(unlink.data.professional.companyId,null);
 const unlinkSecond=await call('PATCH',`/api/contacts/${second.data.id}`,{cookie:a.cookie,body:{companyId:null}});assert.equal(unlinkSecond.status,200);
 const deleteUnused=await call('DELETE',`/api/companies/${cid}`,{cookie:a.cookie});assert.equal(deleteUnused.status,204);
});
