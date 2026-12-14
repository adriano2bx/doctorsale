// CONV-36 / D-38 · Chrome headless, API sintética e dados fictícios; nenhum backend/canal externo.
import { test,before,after } from 'node:test';
import assert from 'node:assert/strict';
import { assertDistBuilt,launchChrome,openPage,serveDist } from './ui-harness.mjs';
const BASE=process.env.BASE_URL;if(BASE)assert.equal(new URL(BASE).hostname,'127.0.0.1','BASE_URL deve ser loopback');
const conversation={id:'36c00000-0000-4000-8000-000000000001',status:'fila',version:1,queue:{id:'q36',name:'Entrada Sintética'},channel:{id:'ch36',name:'Canal Sintético'},contact:{id:'ct36',name:'Contato Sintético',phoneMasked:'*******36'},assignedTo:null,assignedToMe:false,closeReason:null,conversionTag:null,queueCloseReason:null,tags:[],messages:[],requisitionExists:false};
const tag={id:'36c00000-0000-4000-8000-000000000002',name:'Urgência Sintética',color:'#F97316'};
function me(perms){return{user:{id:'u36',name:'Agente Sintético',profile:{id:'p36',name:'Perfil Sintético',isMaster:false}},conversationView:'scope',org:{id:'org36',name:'Org Sintética',slug:'org-sintetica',orgType:'negocios'},permissions:perms,features:{simulatedChannel:false},scope:{channels:[{id:'ch36',name:'Canal Sintético'}],queues:[{id:'q36',name:'Entrada Sintética',channelId:'ch36'}]}}}
function fixture(state){return async({method,path,query,body})=>{
  if(method==='GET'&&path==='/api/me')return{status:200,json:state.me};
  if(method==='GET'&&path==='/api/me/presence')return{status:200,json:{availability:'available',pauseReason:null,pauseStartedAt:null}};
  if(method==='GET'&&path==='/api/conversation-tags')return{status:200,json:{items:[tag]}};
  if(method==='GET'&&path==='/api/conversations')return{status:200,json:{items:new URLSearchParams(query).get('tagId')===tag.id?[{...conversation,tags:[tag]}]:[conversation]}};
  if(method==='GET'&&path===`/api/conversations/${conversation.id}`)return{status:200,json:state.detail};
  if(method==='GET'&&path===`/api/contacts/${conversation.contact.id}`)return{status:200,json:{id:conversation.contact.id,fullName:conversation.contact.name,professionalTagsHidden:true,professionalTags:[]}};
  if(method==='GET'&&path==='/api/professional-tags')return{status:200,json:{items:[]}};
  if(method==='PUT'&&path===`/api/conversations/${conversation.id}/tags`){state.saveCalls.push(body);state.detail={...state.detail,version:state.detail.version+1,tags:body.tagIds.map((id)=>id===tag.id?tag:null).filter(Boolean)};return{status:200,json:{id:conversation.id,version:state.detail.version,tags:state.detail.tags}};}
  return undefined;
}}
let chrome,dist;
before(async()=>{if(!BASE){assertDistBuilt();dist=await serveDist()}chrome=await launchChrome()});
after(async()=>{await chrome?.close();await dist?.close()});
async function openAtendimento(page){await page.goto(`${BASE??dist.url}/`);await page.waitFor('[...document.querySelectorAll(".nav")].some(b=>b.textContent.includes("Atendimento"))',{label:'menu Atendimento'});await page.click('.nav','Atendimento',{exact:false});await page.waitFor('document.querySelectorAll(".q-item").length===1',{label:'conversa sintética'});await page.click('.qc','Contato Sintético',{exact:false});await page.waitFor('document.querySelector(".ch-h")?.textContent.includes("Contato Sintético")',{label:'detalhe da conversa'});}

test('CONV-36 UI · mostra tags, edita protocolo aberto, salva com versão e filtra fila',async()=>{
  const state={me:me(['conv.view','conv.tag.apply','contact.read','contact.sensitive.read']),detail:{...conversation,tags:[]},saveCalls:[]};
  const page=await openPage(chrome,fixture(state));
  try{
    await openAtendimento(page);
    await page.click('summary','Tags da conversa',{exact:false});
    await page.waitFor('document.querySelector(".conversation-tag-editor[open]")',{label:'seletor de tags'});
    await page.click('.conversation-tag-options label','Urgência Sintética',{exact:false});
    await page.click('.conversation-tag-editor button','Salvar tags');
    await page.waitFor('document.querySelector(".conversation-tag-badges")?.textContent.includes("Urgência Sintética")',{label:'tag aplicada no cabeçalho'});
    assert.deepEqual(state.saveCalls,[{tagIds:[tag.id],expectedVersion:1}]);
    await page.setFieldByLabel('Filtrar por tag da conversa',tag.id);
    await page.waitFor('document.querySelector(".q-item")',{label:'fila filtrada'});
    const filterDeadline=Date.now()+3000;
    while(Date.now()<filterDeadline&&!page.requests.some((r)=>r.method==='GET'&&r.path==='/api/conversations'&&new URLSearchParams(r.query).get('tagId')===tag.id))await new Promise((resolve)=>setTimeout(resolve,50));
    assert.ok(page.requests.some((r)=>r.method==='GET'&&r.path==='/api/conversations'&&new URLSearchParams(r.query).get('tagId')===tag.id));
    assert.deepEqual(page.pageErrors,[]);
  }finally{await page.close()}
});

test('CONV-36 UI · oculta edição sem conv.tag.apply',async()=>{
  const state={me:me(['conv.view','contact.read','contact.sensitive.read']),detail:{...conversation,tags:[tag]},saveCalls:[]};
  const page=await openPage(chrome,fixture(state));
  try{await openAtendimento(page);assert.ok(await page.evaluate('document.querySelector(".conversation-tag-badges")?.textContent.includes("Urgência Sintética")'));assert.equal(await page.evaluate('document.querySelectorAll(".conversation-tag-editor").length'),0);assert.deepEqual(page.pageErrors,[])}finally{await page.close()}
});
