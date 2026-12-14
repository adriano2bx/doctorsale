// CTT-28: associação distinta de tags profissionais, com dados sintéticos do seed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { call, login, EMAIL, ORG_A, ORG_B } from './helpers.mjs';

test('tags profissionais: tipo, autorização, tenant, escopo e preservação após inativação', async () => {
  const masterA=await login(ORG_A,EMAIL.master), masterB=await login(ORG_B,EMAIL.qaMaster);
  const agentA=await login(ORG_A,EMAIL.agenteA), readerA=await login(ORG_A,EMAIL.consulta);
  const contactA=(await call('POST','/api/contacts/search',{body:{by:'name',q:'Carla'},cookie:agentA.cookie})).data.items[0];
  const contactB=(await call('POST','/api/contacts/search',{body:{by:'name',q:'Dora'},cookie:masterB.cookie})).data.items[0];
  assert.ok(contactA?.id); assert.ok(contactB?.id);
  const suffix=Date.now().toString(36); let professionalTag,contactTag;
  try {
    professionalTag=(await call('POST','/api/settings/tags',{cookie:masterA.cookie,body:{name:`Profissional QA ${suffix}`,type:'professional',color:'#7c3aed'}})).data;
    contactTag=(await call('POST','/api/settings/tags',{cookie:masterA.cookie,body:{name:`Contato QA ${suffix}`,type:'contact',color:'#0f766e'}})).data;
    assert.equal((await call('GET','/api/professional-tags',{cookie:agentA.cookie})).status,200);
    assert.ok((await call('GET','/api/professional-tags',{cookie:agentA.cookie})).data.items.some(x=>x.id===professionalTag.id));
    assert.ok(!(await call('GET','/api/professional-tags',{cookie:agentA.cookie})).data.items.some(x=>x.id===contactTag.id));
    assert.equal((await call('GET','/api/professional-tags',{cookie:readerA.cookie})).status,403);
    const hidden=(await call('GET',`/api/contacts/${contactA.id}`,{cookie:readerA.cookie})).data;
    assert.equal(hidden.professionalTagsHidden,true); assert.deepEqual(hidden.professionalTags,[]);
    assert.equal((await call('PUT',`/api/contacts/${contactA.id}/professional-tags`,{cookie:readerA.cookie,body:{tagIds:[professionalTag.id]}})).status,403);
    assert.equal((await call('PUT',`/api/contacts/${contactA.id}/professional-tags`,{cookie:agentA.cookie,body:{tagIds:[contactTag.id]}})).status,404);
    assert.equal((await call('PUT',`/api/contacts/${contactB.id}/professional-tags`,{cookie:masterB.cookie,body:{tagIds:[professionalTag.id]}})).status,404);
    let r=await call('PUT',`/api/contacts/${contactA.id}/professional-tags`,{cookie:agentA.cookie,body:{tagIds:[professionalTag.id]}});
    assert.equal(r.status,200); assert.equal(r.data.items[0].id,professionalTag.id);
    assert.equal((await call('GET',`/api/contacts/${contactA.id}`,{cookie:agentA.cookie})).data.professionalTags[0].id,professionalTag.id);
    await call('PUT',`/api/settings/tags/${professionalTag.id}`,{cookie:masterA.cookie,body:{name:professionalTag.name,color:professionalTag.color,active:false}});
    r=await call('PUT',`/api/contacts/${contactA.id}/professional-tags`,{cookie:agentA.cookie,body:{tagIds:[]}});
    assert.equal(r.status,200); assert.equal(r.data.items.length,1); assert.equal(r.data.items[0].active,false);
    await call('PUT',`/api/settings/tags/${professionalTag.id}`,{cookie:masterA.cookie,body:{name:professionalTag.name,color:professionalTag.color,active:true}});
    r=await call('PUT',`/api/contacts/${contactA.id}/professional-tags`,{cookie:agentA.cookie,body:{tagIds:[]}});
    assert.equal(r.status,200); assert.equal(r.data.items.length,0);
    assert.equal((await call('PUT',`/api/contacts/${contactA.id}/professional-tags`,{cookie:agentA.cookie,body:{tagIds:[professionalTag.id,professionalTag.id]}})).status,400);
  } finally {
    if(professionalTag){await call('PUT',`/api/contacts/${contactA.id}/professional-tags`,{cookie:agentA.cookie,body:{tagIds:[]}});await call('PUT',`/api/settings/tags/${professionalTag.id}`,{cookie:masterA.cookie,body:{name:professionalTag.name,color:professionalTag.color,active:false}})}
    if(contactTag)await call('PUT',`/api/settings/tags/${contactTag.id}`,{cookie:masterA.cookie,body:{name:contactTag.name,color:contactTag.color,active:false}});
  }
});
