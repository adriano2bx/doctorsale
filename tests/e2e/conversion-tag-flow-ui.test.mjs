// D-40 · smoke Chrome da configuração da tag de conversão, somente tenant QA e fixtures sintéticas.
import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {call,login,EMAIL,ORG_A,SEED_PASSWORD,uniqueDigits} from './helpers.mjs';
import {launchChrome,openDirectPage} from './ui-harness.mjs';

const BASE=process.env.BASE_URL;
if(!BASE)throw new Error('BASE_URL deve apontar para Compose QA isolado');
let chrome,master;
before(async()=>{chrome=await launchChrome();master=await login(ORG_A,EMAIL.master)});
after(async()=>{await chrome?.close()});

test('D-40 · configurar modelo/etapa da tag de conversão em Configurações',async()=>{
  const suffix=uniqueDigits(7);
  const tag=await call('POST','/api/settings/tags',{cookie:master.cookie,body:{name:`Tag conversão UI ${suffix}`,type:'conversation',color:'#0F766E'}});
  assert.equal(tag.status,201,tag.raw);
  const definition=await call('POST','/api/flow-definitions',{cookie:master.cookie,body:{kind:'opportunity',name:`Oportunidade UI ${suffix}`}});
  assert.equal(definition.status,201,definition.raw);
  const open=await call('POST',`/api/flow-definitions/${definition.data.id}/stages`,{cookie:master.cookie,body:{name:`Aberto UI ${suffix}`,percent:0,role:'open'}});
  assert.equal(open.status,201,open.raw);
  for(const [name,percent,role] of [[`Ganho UI ${suffix}`,100,'won'],[`Perdido UI ${suffix}`,100,'lost'],[`Cancelado UI ${suffix}`,100,'cancelled']]){
    const stage=await call('POST',`/api/flow-definitions/${definition.data.id}/stages`,{cookie:master.cookie,body:{name,percent,role}});assert.equal(stage.status,201,stage.raw);
  }
  const active=await call('PATCH',`/api/flow-definitions/${definition.data.id}`,{cookie:master.cookie,body:{active:true}});
  assert.equal(active.status,200,active.raw);

  const page=await openDirectPage(chrome);
  await page.goto(BASE); await page.waitFor('!!document.querySelector(".login")',{label:'login'});
  await page.setFieldByLabel('Código da organização',ORG_A);
  await page.setFieldByLabel('E-mail',EMAIL.master);
  await page.setFieldByLabel('Senha',SEED_PASSWORD);
  await page.click('button.primary','Entrar');
  await page.waitFor('[...document.querySelectorAll(".nav")].some(b=>b.textContent.includes("Configurações"))',{label:'menu Configurações'});
  await page.click('.nav','Configurações',{exact:false});
  await page.waitFor('!!document.querySelector(".cfg-nav")',{label:'menu de Configurações'});
  await page.click('.cfg-item','Motivos de encerramento',{exact:false});
  await page.waitFor('document.body.textContent.includes("Movimentar Flow pela tag de conversão")',{label:'seção de regras por tag'});
  const row=`[...document.querySelectorAll(".provider-list > .row")].find(x=>x.textContent.includes(${JSON.stringify(tag.data.name)}))`;
  await page.waitFor(`${row} && [...${row}.querySelectorAll("button")].some(b=>b.textContent.includes("Vincular Flow"))`,{label:'tag sintética na lista'});
  await page.evaluate(`([...${row}.querySelectorAll("button")].find(b=>b.textContent.includes("Vincular Flow"))).click()`);
  await page.waitFor('document.body.textContent.includes("Modelo e etapa destino")',{label:'formulário da regra'});
  await page.click('label','Ativar movimentação',{exact:false});
  await page.setFieldByLabel('Modelo e etapa destino',`${definition.data.id}:${open.data.id}`);
  await page.click('button.primary','Salvar regra',{exact:true});
  await page.waitFor('document.body.textContent.includes("Regra da tag de conversão salva.")',{label:'confirmação do salvamento da regra'});
  await page.waitFor(`document.body.textContent.includes(${JSON.stringify(definition.data.name)}) && document.body.textContent.includes(${JSON.stringify(open.data.name)})`,{label:'regra salva e exibida'});
  const saved=await call('GET','/api/settings/conversion-flow-rules',{cookie:master.cookie});
  assert.equal(saved.status,200,saved.raw);
  const entry=saved.data.items.find(x=>x.tag.id===tag.data.id);
  assert.equal(entry?.rule?.active,true); assert.equal(entry?.rule?.definitionId,definition.data.id); assert.equal(entry?.rule?.targetStageId,open.data.id);
  assert.deepEqual(page.pageErrors,[]);
  await page.close();
});
