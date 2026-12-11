// CTT-17/29: vínculos permanentes de tags no cadastro do contato.
// Só usa as organizações e contatos sintéticos do seed local.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { call, login, EMAIL, ORG_A, ORG_B } from './helpers.mjs';

test('tags permanentes de contato: tipo, autorização, tenant e preservação após inativação', async () => {
  const masterA=await login(ORG_A,EMAIL.master), masterB=await login(ORG_B,EMAIL.qaMaster);
  const agentA=await login(ORG_A,EMAIL.agenteA), readerA=await login(ORG_A,EMAIL.consulta);
  const contactA=(await call('POST','/api/contacts/search',{body:{by:'name',q:'Carla'},cookie:agentA.cookie})).data.items[0];
  const contactB=(await call('POST','/api/contacts/search',{body:{by:'name',q:'Dora'},cookie:masterB.cookie})).data.items[0];
  assert.ok(contactA?.id); assert.ok(contactB?.id);
  const suffix=Date.now().toString(36);
  let contactTag,otherTypeTag;
  try {
    contactTag=(await call('POST','/api/settings/tags',{cookie:masterA.cookie,body:{name:`Contato QA ${suffix}`,type:'contact',color:'#123456'}})).data;
    otherTypeTag=(await call('POST','/api/settings/tags',{cookie:masterA.cookie,body:{name:`Conversa QA ${suffix}`,type:'conversation',color:'#123456'}})).data;
    assert.equal((await call('GET','/api/contact-tags',{cookie:agentA.cookie})).status,200);
    assert.ok((await call('GET','/api/contact-tags',{cookie:agentA.cookie})).data.items.some(x=>x.id===contactTag.id));
    assert.ok(!(await call('GET','/api/contact-tags',{cookie:agentA.cookie})).data.items.some(x=>x.id===otherTypeTag.id));
    assert.equal((await call('GET','/api/contact-tags',{cookie:readerA.cookie})).status,403);
    const hidden=(await call('GET',`/api/contacts/${contactA.id}`,{cookie:readerA.cookie})).data;
    assert.equal(hidden.contactTagsHidden,true); assert.deepEqual(hidden.contactTags,[]);
    assert.equal((await call('PUT',`/api/contacts/${contactA.id}/tags`,{cookie:readerA.cookie,body:{tagIds:[contactTag.id]}})).status,403);
    assert.equal((await call('PUT',`/api/contacts/${contactA.id}/tags`,{cookie:agentA.cookie,body:{tagIds:[otherTypeTag.id]}})).status,404);
    assert.equal((await call('PUT',`/api/contacts/${contactB.id}/tags`,{cookie:masterB.cookie,body:{tagIds:[contactTag.id]}})).status,404);
    let r=await call('PUT',`/api/contacts/${contactA.id}/tags`,{cookie:agentA.cookie,body:{tagIds:[contactTag.id]}});
    assert.equal(r.status,200); assert.equal(r.data.items[0].id,contactTag.id);
    assert.equal((await call('GET',`/api/contacts/${contactA.id}`,{cookie:agentA.cookie})).data.contactTags[0].id,contactTag.id);
    await call('PUT',`/api/settings/tags/${contactTag.id}`,{cookie:masterA.cookie,body:{name:contactTag.name,color:contactTag.color,active:false}});
    r=await call('PUT',`/api/contacts/${contactA.id}/tags`,{cookie:agentA.cookie,body:{tagIds:[]}});
    assert.equal(r.status,200); assert.equal(r.data.items.length,1); assert.equal(r.data.items[0].active,false);
    await call('PUT',`/api/settings/tags/${contactTag.id}`,{cookie:masterA.cookie,body:{name:contactTag.name,color:contactTag.color,active:true}});
    r=await call('PUT',`/api/contacts/${contactA.id}/tags`,{cookie:agentA.cookie,body:{tagIds:[]}});
    assert.equal(r.status,200); assert.equal(r.data.items.length,0);
    assert.equal((await call('PUT',`/api/contacts/${contactA.id}/tags`,{cookie:agentA.cookie,body:{tagIds:[contactTag.id,contactTag.id]}})).status,400);
  } finally {
    if(contactTag) {
      await call('PUT',`/api/contacts/${contactA.id}/tags`,{cookie:agentA.cookie,body:{tagIds:[]}});
      await call('PUT',`/api/settings/tags/${contactTag.id}`,{cookie:masterA.cookie,body:{name:contactTag.name,color:contactTag.color,active:false}});
    }
    if(otherTypeTag) await call('PUT',`/api/settings/tags/${otherTypeTag.id}`,{cookie:masterA.cookie,body:{name:otherTypeTag.name,color:otherTypeTag.color,active:false}});
  }
});
