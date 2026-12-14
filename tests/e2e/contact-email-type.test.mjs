// EML-05/CTT-06: unicidade do e-mail individual e repetição do e-mail coletivo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { call, login, EMAIL, ORG_A, ORG_B, syntheticPhone, syntheticCpf } from './helpers.mjs';

test('e-mail individual não repete na organização; e-mail coletivo pode ser compartilhado', async () => {
  const masterA = await login(ORG_A, EMAIL.master);
  const masterB = await login(ORG_B, EMAIL.qaMaster);
  const suffix = syntheticPhone();
  // Prefixos aleatórios impedem o detector de similaridade de confundir esta fixture com outra
  // que compartilhe o começo genérico "Contato Individual/Coletivo".
  const name = (label) => `QA${syntheticPhone().slice(-8)} ${label}`;
  const individualEmail = `individual.${suffix}@example.test`;
  const individualPhone = syntheticPhone();
  const individualCpf = syntheticCpf();
  const first = await call('POST','/api/contacts',{cookie:masterA.cookie,body:{fullName:name('Contato Individual'),phone:individualPhone,email:individualEmail,emailType:'Individual',cpf:individualCpf}});
  assert.equal(first.status,201,first.raw);
  assert.equal(first.data.emailType,'Individual');
  const duplicate = await call('POST','/api/contacts',{cookie:masterA.cookie,body:{fullName:name('Segundo Individual'),phone:syntheticPhone(),email:individualEmail,emailType:'Individual'}});
  assert.equal(duplicate.status,409);
  assert.equal(duplicate.data.error.code,'duplicate_contact');
  assert.equal(duplicate.data.error.details.contactId,first.data.id);
  assert.equal(duplicate.data.error.details.fullName,first.data.fullName);
  assert.equal(duplicate.data.error.details.matchField,'e-mail individual');

  const duplicatePhone = await call('POST','/api/contacts',{cookie:masterA.cookie,body:{fullName:name('Telefone Repetido'),phone:individualPhone}});
  assert.equal(duplicatePhone.status,409);
  assert.equal(duplicatePhone.data.error.details.contactId,first.data.id);
  assert.equal(duplicatePhone.data.error.details.matchField,'telefone');
  const duplicateCpf = await call('POST','/api/contacts',{cookie:masterA.cookie,body:{fullName:name('CPF Repetido'),phone:syntheticPhone(),cpf:individualCpf}});
  assert.equal(duplicateCpf.status,409);
  assert.equal(duplicateCpf.data.error.details.contactId,first.data.id);
  assert.equal(duplicateCpf.data.error.details.matchField,'CPF');

  const collectiveEmail = `coletivo.${suffix}@example.test`;
  const collectiveA = await call('POST','/api/contacts',{cookie:masterA.cookie,body:{fullName:name('Contato Coletivo A'),phone:syntheticPhone(),email:collectiveEmail,emailType:'Coletivo'}});
  const collectiveB = await call('POST','/api/contacts',{cookie:masterA.cookie,body:{fullName:name('Contato Coletivo B'),phone:syntheticPhone(),email:collectiveEmail,emailType:'Coletivo',confirmSimilar:true}});
  assert.equal(collectiveA.status,201);
  assert.equal(collectiveB.status,201);
  assert.equal(collectiveB.data.emailType,'Coletivo');
  const collectivePreview=await call('POST','/api/contacts/similar',{cookie:masterA.cookie,body:{fullName:name('Outro Nome Distante'),phone:syntheticPhone(),email:collectiveEmail,emailType:'Coletivo'}});
  assert.equal(collectivePreview.status,200);
  assert.equal(collectivePreview.data.items.some(x=>x.reasons.some(reason=>reason.includes('E-mail'))),false,'e-mail coletivo compartilhado não deve ser motivo de similaridade');

  const crossTenant = await call('POST','/api/contacts',{cookie:masterB.cookie,body:{fullName:name('Contato Outro Tenant'),phone:syntheticPhone(),email:individualEmail,emailType:'Individual'}});
  assert.equal(crossTenant.status,201,'unicidade do e-mail individual é por organização');
  const invalid = await call('POST','/api/contacts',{cookie:masterA.cookie,body:{fullName:name('Tipo Inválido'),phone:syntheticPhone(),email:`invalid.${suffix}@example.test`,emailType:'Shared'}});
  assert.equal(invalid.status,400);

  const replacement = await call('POST','/api/contacts',{cookie:masterA.cookie,body:{fullName:name('Substituto'),phone:syntheticPhone(),email:`replacement.${suffix}@example.test`}});
  const conflictOnEdit = await call('PATCH',`/api/contacts/${replacement.data.id}`,{cookie:masterA.cookie,body:{email:individualEmail,emailType:'Individual'}});
  assert.equal(conflictOnEdit.status,409);
});
