// EML-05/CTT-06: unicidade do e-mail individual e repetição do e-mail coletivo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { call, login, EMAIL, ORG_A, ORG_B, syntheticPhone, syntheticCpf } from './helpers.mjs';

test('e-mail individual não repete na organização; e-mail coletivo pode ser compartilhado', async () => {
  const masterA = await login(ORG_A, EMAIL.master);
  const masterB = await login(ORG_B, EMAIL.qaMaster);
  const suffix = syntheticPhone();
  const individualEmail = `individual.${suffix}@example.test`;
  const individualPhone = syntheticPhone();
  const individualCpf = syntheticCpf();
  const first = await call('POST','/api/contacts',{cookie:masterA.cookie,body:{fullName:`Contato Individual ${suffix}`,phone:individualPhone,email:individualEmail,emailType:'Individual',cpf:individualCpf}});
  assert.equal(first.status,201);
  assert.equal(first.data.emailType,'Individual');
  const duplicate = await call('POST','/api/contacts',{cookie:masterA.cookie,body:{fullName:`Segundo Individual ${suffix}`,phone:syntheticPhone(),email:individualEmail,emailType:'Individual'}});
  assert.equal(duplicate.status,409);
  assert.equal(duplicate.data.error.code,'duplicate_contact');
  assert.equal(duplicate.data.error.details.contactId,first.data.id);
  assert.equal(duplicate.data.error.details.fullName,first.data.fullName);
  assert.equal(duplicate.data.error.details.matchField,'e-mail individual');

  const duplicatePhone = await call('POST','/api/contacts',{cookie:masterA.cookie,body:{fullName:`Telefone Repetido ${suffix}`,phone:individualPhone}});
  assert.equal(duplicatePhone.status,409);
  assert.equal(duplicatePhone.data.error.details.contactId,first.data.id);
  assert.equal(duplicatePhone.data.error.details.matchField,'telefone');
  const duplicateCpf = await call('POST','/api/contacts',{cookie:masterA.cookie,body:{fullName:`CPF Repetido ${suffix}`,phone:syntheticPhone(),cpf:individualCpf}});
  assert.equal(duplicateCpf.status,409);
  assert.equal(duplicateCpf.data.error.details.contactId,first.data.id);
  assert.equal(duplicateCpf.data.error.details.matchField,'CPF');

  const collectiveEmail = `coletivo.${suffix}@example.test`;
  const collectiveA = await call('POST','/api/contacts',{cookie:masterA.cookie,body:{fullName:`Contato Coletivo A ${suffix}`,phone:syntheticPhone(),email:collectiveEmail,emailType:'Coletivo'}});
  const collectiveB = await call('POST','/api/contacts',{cookie:masterA.cookie,body:{fullName:`Contato Coletivo B ${suffix}`,phone:syntheticPhone(),email:collectiveEmail,emailType:'Coletivo',confirmSimilar:true}});
  assert.equal(collectiveA.status,201);
  assert.equal(collectiveB.status,201);
  assert.equal(collectiveB.data.emailType,'Coletivo');
  const collectivePreview=await call('POST','/api/contacts/similar',{cookie:masterA.cookie,body:{fullName:`Outro Nome Distante ${suffix}`,phone:syntheticPhone(),email:collectiveEmail,emailType:'Coletivo'}});
  assert.equal(collectivePreview.status,200);
  assert.equal(collectivePreview.data.items.some(x=>x.reasons.some(reason=>reason.includes('E-mail'))),false,'e-mail coletivo compartilhado não deve ser motivo de similaridade');

  const crossTenant = await call('POST','/api/contacts',{cookie:masterB.cookie,body:{fullName:`Contato Outro Tenant ${suffix}`,phone:syntheticPhone(),email:individualEmail,emailType:'Individual'}});
  assert.equal(crossTenant.status,201,'unicidade do e-mail individual é por organização');
  const invalid = await call('POST','/api/contacts',{cookie:masterA.cookie,body:{fullName:`Tipo Inválido ${suffix}`,phone:syntheticPhone(),email:`invalid.${suffix}@example.test`,emailType:'Shared'}});
  assert.equal(invalid.status,400);

  const replacement = await call('POST','/api/contacts',{cookie:masterA.cookie,body:{fullName:`Substituto ${suffix}`,phone:syntheticPhone(),email:`replacement.${suffix}@example.test`}});
  const conflictOnEdit = await call('PATCH',`/api/contacts/${replacement.data.id}`,{cookie:masterA.cookie,body:{email:individualEmail,emailType:'Individual'}});
  assert.equal(conflictOnEdit.status,409);
});
