// CTT-22: somente arquivos e cadastros sintéticos de QA.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomInt, randomUUID } from 'node:crypto';
import { call, login, EMAIL, ORG_A, ORG_B } from './helpers.mjs';

test('documentos de contatos: leitura restrita, upload privado, download e remoção', async () => {
  const master=await login(ORG_A,EMAIL.master), other=await login(ORG_B,EMAIL.qaMaster), reader=await login(ORG_A,EMAIL.consulta);
  const contacts=await call('POST','/api/contacts/search',{cookie:master.cookie,body:{by:'name',q:'Ana',sort:'name',dir:'asc'}});
  assert.equal(contacts.status,200,contacts.raw);const contactId=contacts.data.items[0]?.id;assert.ok(contactId,'synthetic fixture contact exists');
  const types=await call('GET','/api/document-types?ownerType=contact',{cookie:master.cookie});
  assert.equal(types.status,200,types.raw);assert.ok(types.data.items.length>0);
  const typeName=`Tipo QA ${randomUUID().slice(0,8)}`;
  const createdType=await call('POST','/api/document-types',{cookie:master.cookie,body:{ownerType:'contact',name:typeName}});
  assert.equal(createdType.status,201,createdType.raw);
  const renamedType=await call('PATCH',`/api/document-types/${createdType.data.id}`,{cookie:master.cookie,body:{name:`Renomeado ${typeName}`}});
  assert.equal(renamedType.status,200,renamedType.raw);assert.equal(renamedType.data.name,`Renomeado ${typeName}`);
  // >32 KiB também valida o limite da rota de upload CTT-22 no proxy Nginx.
  const bytes=Buffer.concat([Buffer.from('%PDF-1.4\n%Synthetic document fixture\n'),Buffer.alloc(40*1024,0x20),Buffer.from('\n%%EOF\n')]);
  const uploaded=await call('POST',`/api/contacts/${contactId}/documents`,{cookie:master.cookie,headers:{'content-type':'application/octet-stream','x-file-name':encodeURIComponent('synthetic-qa.pdf'),'x-document-type-id':createdType.data.id},rawBody:bytes});
  assert.equal(uploaded.status,201,uploaded.raw);assert.equal(uploaded.data.ocrStatus,'not_configured');assert.equal(uploaded.data.ocrProgress,null);
  try {
    assert.equal((await call('GET',`/api/contacts/${contactId}/documents`,{cookie:master.cookie})).data.items.length,1);
    assert.equal((await call('GET',`/api/documents/${uploaded.data.id}`,{cookie:other.cookie})).status,404);
    assert.equal((await call('GET',`/api/documents/${uploaded.data.id}`,{cookie:reader.cookie})).status,403);
    const downloaded=await call('GET',`/api/documents/${uploaded.data.id}/content`,{cookie:master.cookie});
    assert.equal(downloaded.status,200);assert.deepEqual(Buffer.from(downloaded.raw,'binary'),bytes);
    assert.equal((await call('DELETE',`/api/documents/${uploaded.data.id}`,{cookie:master.cookie})).status,204);
    assert.equal((await call('GET',`/api/documents/${uploaded.data.id}`,{cookie:master.cookie})).status,404);
  } finally {
    await call('DELETE',`/api/documents/${uploaded.data.id}`,{cookie:master.cookie});
  }
});

function syntheticCnpj(){
  const base=String(randomInt(1,9))+String(randomInt(0,100_000_000_000)).padStart(11,'0');
  const digit=(value,weights)=>{const rem=[...value].reduce((sum,char,index)=>sum+Number(char)*weights[index],0)%11;return rem<2?'0':String(11-rem)};
  return base+digit(base,[5,4,3,2,9,8,7,6,5,4,3,2])+digit(base+digit(base,[5,4,3,2,9,8,7,6,5,4,3,2]),[6,5,4,3,2,9,8,7,6,5,4,3,2]);
}

test('documentos de empresas: tipos por proprietário e vínculo isolado', async () => {
  const master=await login(ORG_A,EMAIL.master),other=await login(ORG_B,EMAIL.qaMaster);
  const cnpj=syntheticCnpj();
  const company=await call('POST','/api/companies',{cookie:master.cookie,body:{name:`QA Empresa ${cnpj.slice(-4)}`,legalName:`QA Empresa Sintética ${cnpj.slice(-4)}`,cnpj}});
  assert.equal(company.status,201,company.raw);
  const types=await call('GET','/api/document-types?ownerType=company',{cookie:master.cookie});assert.equal(types.status,200,types.raw);assert.ok(types.data.items.some(x=>x.name==='Contrato social'));
  const bytes=Buffer.from('%PDF-1.4\n%Synthetic company document\n%%EOF\n');
  const uploaded=await call('POST',`/api/companies/${company.data.id}/documents`,{cookie:master.cookie,headers:{'content-type':'application/octet-stream','x-file-name':'company-synthetic.pdf','x-document-type-id':types.data.items[0].id},rawBody:bytes});assert.equal(uploaded.status,201,uploaded.raw);
  try{
    const list=await call('GET',`/api/companies/${company.data.id}/documents`,{cookie:master.cookie});assert.equal(list.status,200);assert.equal(list.data.items.length,1);assert.equal(list.data.items[0].ownerType,'company');
    assert.equal((await call('GET',`/api/documents/${uploaded.data.id}`,{cookie:other.cookie})).status,404);
    assert.equal((await call('DELETE',`/api/documents/${uploaded.data.id}`,{cookie:master.cookie})).status,204);
  }finally{
    await call('DELETE',`/api/documents/${uploaded.data.id}`,{cookie:master.cookie});
    await call('DELETE',`/api/companies/${company.data.id}`,{cookie:master.cookie});
  }
});
