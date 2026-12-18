// CONV-40 · fluxo do modo de seleção com API sintética; sem backend, dados pessoais ou envio externo.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { assertDistBuilt, launchChrome, openPage, serveDist } from './ui-harness.mjs';

const QA_BASE=process.env.BASE_URL;
if(QA_BASE)assert.equal(new URL(QA_BASE).hostname,'127.0.0.1','BASE_URL deve ser somente loopback');
const qs=[{id:'q-bulk-1',name:'Entrada A',channelId:'ch-bulk-1'},{id:'q-bulk-2',name:'Entrada B',channelId:'ch-bulk-1'}];
const items=[
  {id:'c40-00000001',status:'fila',version:2,queue:{id:qs[0].id,name:qs[0].name},contact:{id:'ct40-1',name:'Contato Sintético Um',phoneMasked:'*******11'},assignedTo:null,updatedAt:'2026-12-13T10:00:00Z'},
  {id:'c40-00000002',status:'fila',version:1,queue:{id:qs[0].id,name:qs[0].name},contact:{id:'ct40-2',name:'Contato Sintético Dois',phoneMasked:'*******22'},assignedTo:null,updatedAt:'2026-12-13T10:01:00Z'},
  {id:'c40-00000003',status:'fila',version:1,queue:{id:qs[1].id,name:qs[1].name},contact:{id:'ct40-3',name:'Contato Sintético Três',phoneMasked:'*******33'},assignedTo:null,updatedAt:'2026-12-13T10:02:00Z'},
];
const master={user:{id:'u40',name:'Master Sintético',profile:{id:'p40',name:'Master',isMaster:true}},conversationView:'all',
  org:{id:'org40',name:'Org Sintética',slug:'org-sintetica',orgType:'negocios'},permissions:['conv.view','contact.read','conv.close.bulk'],
  features:{simulatedChannel:false},scope:{channels:[{id:'ch-bulk-1',name:'Canal Sintético'}],queues:qs}};
let chrome;
let dist;
before(async()=>{if(!QA_BASE){assertDistBuilt();dist=await serveDist()}chrome=await launchChrome()});
after(async()=>{await chrome?.close();await dist?.close()});

function fixture(state){return async({method,path,query,body})=>{
  if(method==='GET'&&path==='/api/me')return{status:200,json:state.me};
  if(method==='GET'&&path==='/api/me/presence')return{status:200,json:{availability:'available',pauseReason:null,pauseStartedAt:null}};
  if(method==='GET'&&path==='/api/conversations')return{status:200,json:{items:new URLSearchParams(query).get('view')==='entrada'?items:[]}};
  if(method==='GET'&&path==='/api/close-reasons')return{status:200,json:{items:[{id:'reason40',name:'Motivo sintético'}]}};
  if(method==='GET'&&path==='/api/conversation-conversion-tags')return{status:200,json:{items:[{id:'tag40',name:'Conversão sintética',color:'#334455'}]}};
  if(method==='POST'&&path==='/api/conversations/close-bulk'){state.bulkCalls.push(body);return{status:200,json:{count:body.items.length,items:body.items.map(x=>({id:x.id,status:'encerrada',version:x.version+1})),messageSent:false}};}
  return undefined;
}}
async function enter(page){
  await page.goto(`${QA_BASE??dist.url}/`);
  await page.waitFor('[...document.querySelectorAll(".nav")].some(b=>b.textContent.includes("Atendimento"))',{label:'menu Atendimento'});
  await page.click('.nav','Atendimento',{exact:false});
  await page.waitFor('document.querySelectorAll(".q-item").length===3',{label:'fila sintética'});
}

test('CONV-40 UI · oculta o modo seleção sem conv.close.bulk',async()=>{
  const state={me:{...master,permissions:['conv.view','contact.read']},bulkCalls:[]};
  const page=await openPage(chrome,fixture(state));
  try{await enter(page);assert.equal(await page.evaluate('document.querySelectorAll(".bulk-select").length'),0);assert.equal(await page.evaluate('[...document.querySelectorAll(".q-extra")].some(x=>x.textContent.includes("Selecionar todas"))'),false);assert.deepEqual(page.pageErrors,[])}finally{await page.close()}
});

test('CONV-40 UI · filtra fila, confirma contagem e envia IDs/versões com motivo/tag comuns sem texto',async()=>{
  const state={me:master,bulkCalls:[]};
  const page=await openPage(chrome,fixture(state));
  try{
    await enter(page);
    await page.setFieldByLabel('Fila para encerramento em lote',qs[0].id);
    await page.waitFor('document.querySelectorAll(".q-item").length===2',{label:'filtro de uma fila'});
    await page.click('.q-extra input[type="checkbox"]');
    assert.equal(await page.evaluate('document.querySelectorAll(".bulk-select input:checked").length'),2);
    await page.click('.q-extra button','Encerrar selecionadas (2)',{exact:true});
    await page.waitFor('document.querySelector("#bulk-close-title")?.textContent.includes("2 conversas")',{label:'confirmação da contagem'});
    assert.ok(await page.evaluate('document.querySelector(".modal").textContent.includes("Nenhuma mensagem será enviada")'));
    await page.waitFor('[...document.querySelectorAll(".modal label select option")].some(o=>o.value==="reason40")',{label:'motivo disponível'});
    await page.setFieldByLabel('Motivo de encerramento (obrigatório)','reason40',{within:'.modal'});
    await page.setFieldByLabel('Tag de conversão (opcional)','tag40',{within:'.modal'});
    await page.click('.modal button.danger','Confirmar encerramento de 2');
    await page.waitFor('document.querySelectorAll(".q-extra").length>0 && [...document.querySelectorAll(".q-extra")].some(x=>x.textContent.includes("2 conversas encerradas"))',{label:'resultado de sucesso sem mensagem enviada'});
    assert.equal(state.bulkCalls.length,1);
    assert.equal(state.bulkCalls[0].queueId,qs[0].id);
    assert.equal(state.bulkCalls[0].reasonId,'reason40');
    assert.equal(state.bulkCalls[0].conversionTagId,'tag40');
    assert.deepEqual(state.bulkCalls[0].items,[{id:items[0].id,version:2},{id:items[1].id,version:1}]);
    assert.equal(Object.hasOwn(state.bulkCalls[0],'message'),false);
    assert.equal(page.requests.some(r=>r.method==='POST'&&r.path.includes('/messages')),false);
    assert.deepEqual(page.pageErrors,[]);
  }finally{await page.close()}
});
