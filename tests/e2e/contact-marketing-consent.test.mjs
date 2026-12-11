// CTT-14: consentimento promocional explícito, opt-in e histórico append-only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { call, login, EMAIL, ORG_A, ORG_B, syntheticPhone } from './helpers.mjs';

test('consentimento promocional exige registro explícito, pode ser revogado e fica auditável', async () => {
  const master = await login(ORG_A, EMAIL.master);
  const phone = syntheticPhone();
  const created = await call('POST','/api/contacts',{cookie:master.cookie,body:{
    fullName:`Contato Consentimento ${phone}`,phone,emailType:'Individual',confirmSimilar:true,
  }});
  assert.equal(created.status,201,created.raw);
  const id = created.data.id;
  assert.deepEqual(created.data.marketingConsent,{status:'not_recorded',channel:null,recordedAt:null});
  const card = await call('GET',`/api/contacts/${id}`,{cookie:master.cookie});
  assert.equal(card.data.marketingConsent.status,'not_recorded');

  assert.equal((await call('PUT',`/api/contacts/${id}/marketing-consent`,{cookie:master.cookie,body:{granted:true}})).status,400);
  const granted = await call('PUT',`/api/contacts/${id}/marketing-consent`,{cookie:master.cookie,body:{granted:true,channel:'whatsapp'}});
  assert.equal(granted.status,200,granted.raw);
  assert.equal(granted.data.status,'granted');
  assert.equal(granted.data.channel,'whatsapp');
  const repeated = await call('PUT',`/api/contacts/${id}/marketing-consent`,{cookie:master.cookie,body:{granted:true,channel:'whatsapp'}});
  assert.equal(repeated.status,200);
  assert.equal(repeated.data.recordedAt,granted.data.recordedAt);

  const historyBeforeRevoke = await call('GET',`/api/contacts/${id}/marketing-consent/history`,{cookie:master.cookie});
  assert.equal(historyBeforeRevoke.status,200);
  assert.equal(historyBeforeRevoke.data.items.length,1);
  assert.equal(historyBeforeRevoke.data.items[0].channel,'whatsapp');
  const revoked = await call('PUT',`/api/contacts/${id}/marketing-consent`,{cookie:master.cookie,body:{granted:false}});
  assert.equal(revoked.status,200);
  assert.equal(revoked.data.status,'revoked');
  assert.equal(revoked.data.channel,null);
  const history = await call('GET',`/api/contacts/${id}/marketing-consent/history`,{cookie:master.cookie});
  assert.deepEqual(history.data.items.map(x=>x.eventType),['revoked','granted']);
  assert.equal(history.data.items[1].channel,'whatsapp');

  await Promise.all([
    call('PUT',`/api/contacts/${id}/marketing-consent`,{cookie:master.cookie,body:{granted:true,channel:'chatbot'}}),
    call('PUT',`/api/contacts/${id}/marketing-consent`,{cookie:master.cookie,body:{granted:false}}),
  ]);
  const afterConcurrent = await call('GET',`/api/contacts/${id}/marketing-consent/history`,{cookie:master.cookie});
  const currentCard = await call('GET',`/api/contacts/${id}`,{cookie:master.cookie});
  assert.ok(afterConcurrent.data.items[0].revision > afterConcurrent.data.items[1].revision);
  assert.equal(afterConcurrent.data.items[0].eventType,currentCard.data.marketingConsent.status);

  const consulta = await login(ORG_A,EMAIL.consulta);
  assert.equal((await call('GET',`/api/contacts/${id}/marketing-consent/history`,{cookie:consulta.cookie})).status,200);
  assert.equal((await call('PUT',`/api/contacts/${id}/marketing-consent`,{cookie:consulta.cookie,body:{granted:true,channel:'manual'}})).status,403);
  const otherOrg = await login(ORG_B,EMAIL.qaMaster);
  assert.equal((await call('GET',`/api/contacts/${id}/marketing-consent/history`,{cookie:otherOrg.cookie})).status,404);
  assert.equal((await call('PUT',`/api/contacts/${id}/marketing-consent`,{cookie:otherOrg.cookie,body:{granted:false}})).status,404);
});
