// CONV-31: smoke visual sintético do modal de criação iniciado no cabeçalho da conversa.
import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {assertDistBuilt,launchChrome,openPage,serveDist} from './ui-harness.mjs';
const BASE=process.env.BASE_URL;if(BASE)assert.equal(new URL(BASE).hostname,'127.0.0.1','BASE_URL deve ser loopback');
const conversation={id:'31c00000-0000-4000-8000-000000000001',status:'em_atendimento',version:1,queue:{id:'q31',name:'Entrada Sintética'},channel:{id:'ch31',name:'Canal Sintético'},contact:{id:'ct31',name:'Contato Sintético',phoneMasked:'*******31'},assignedTo:'Agente Sintético',assignedToMe:true,closeReason:null,conversionTag:null,queueCloseReason:null,tags:[],messages:[],requisitionExists:false};
const stage={id:'31c00000-0000-4000-8000-000000000002',name:'Qualificação Sintética',position:1,role:'open',active:true};
const definition={id:'31c00000-0000-4000-8000-000000000003',kind:'opportunity',name:'Funil Sintético',active:true,stages:[stage]};
function me(permissions){return{user:{id:'u31',name:'Agente Sintético',profile:{id:'p31',name:'Perfil Sintético',isMaster:false}},conversationView:'scope',org:{id:'org31',name:'Org Sintética',slug:'org-sintetica',orgType:'negocios'},permissions,features:{simulatedChannel:false},scope:{channels:[{id:'ch31',name:'Canal Sintético'}],queues:[{id:'q31',name:'Entrada Sintética',channelId:'ch31'}]}}}
function fixture(state){return async({method,path})=>{
  if(method==='GET'&&path==='/api/me')return{status:200,json:state.me};
  if(method==='GET'&&path==='/api/me/presence')return{status:200,json:{availability:'available',pauseReason:null,pauseStartedAt:null}};
  if(method==='GET'&&path==='/api/conversations')return{status:200,json:{items:[conversation]}};
  if(method==='GET'&&path===`/api/conversations/${conversation.id}`)return{status:200,json:state.detail};
  if(method==='GET'&&path==='/api/flows/create-options')return{status:200,json:{definitions:[definition]}};
  if(method==='POST'&&path==='/api/flows'){state.created=true;return{status:201,json:{id:'31c00000-0000-4000-8000-000000000004'}};}
  if(method==='GET'&&path===`/api/contacts/${conversation.contact.id}`)return{status:200,json:{id:conversation.contact.id,fullName:conversation.contact.name,professionalTagsHidden:true,professionalTags:[]}};
  if(method==='GET'&&path==='/api/professional-tags')return{status:200,json:{items:[]}};
  return undefined;
}}
let chrome,dist;
before(async()=>{if(!BASE){assertDistBuilt();dist=await serveDist()}chrome=await launchChrome()});
after(async()=>{await chrome?.close();await dist?.close()});

test('CONV-31 UI · oferece criação no cabeçalho, etapa ativa e campos aprovados',async()=>{
  const state={me:me(['conv.view','flow.create','contact.read']),detail:conversation};
  const page=await openPage(chrome,fixture(state));
  try{
    await page.goto(`${BASE??dist.url}/`);
    await page.waitFor('[...document.querySelectorAll(".nav")].some(b=>b.textContent.includes("Atendimento"))',{label:'menu Atendimento'});
    await page.click('.nav','Atendimento',{exact:false});
    await page.waitFor('document.querySelectorAll(".q-item").length===1',{label:'conversa sintética'});
    await page.click('.qc','Contato Sintético',{exact:false});
    await page.waitFor('document.querySelector(".ch-h")?.textContent.includes("Contato Sintético")',{label:'detalhe da conversa'});
    await page.click('.ch-acts button','Criar Flow');
    await page.waitFor('document.querySelector("[role=dialog] #conversation-flow-title")',{label:'modal CONV-31'});
    await page.waitFor('document.querySelector("[role=dialog]")?.textContent.includes("Qualificação Sintética")',{label:'catálogo e etapa'});
    assert.equal(await page.evaluate('document.querySelector("[role=dialog]")?.textContent.includes("Data prevista")'),true);
    await page.click('.modal-actions button','Criar Flow');
    await page.waitFor('document.querySelector("[role=status]")?.textContent.includes("Flow criado e vinculado")',{label:'confirmação sem permissão de visualizar Flows'});
    assert.equal(state.created,true);
    assert.equal(await page.evaluate('document.querySelector("[role=dialog]")'),null,'fecha modal e permanece no atendimento');
    assert.deepEqual(page.pageErrors,[]);
  }finally{await page.close()}
});
