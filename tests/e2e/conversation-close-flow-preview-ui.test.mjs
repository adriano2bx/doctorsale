// CONV-32 / D-40 · prévia Chrome da movimentação pela tag; bundle real + API sintética, sem backend/dados reais.
import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {assertDistBuilt,launchChrome,openPage,serveDist} from './ui-harness.mjs';

const EVIDENCE=process.env.CONV32_PREVIEW_EVIDENCE_DIR?path.resolve(process.env.CONV32_PREVIEW_EVIDENCE_DIR):null;
const DIST=process.env.FRONTEND_DIST_DIR;
const ME={
  user:{id:'u-preview-1',name:'Agente Sintético',profile:{id:'p-preview-1',name:'Agente',isMaster:false}},
  conversationView:'scope',org:{id:'org-preview-1',name:'Organização Sintética',slug:'org-preview',orgType:'negocios'},
  permissions:['conv.view','conv.close','contact.read'],features:{simulatedChannel:false},
  scope:{channels:[{id:'ch-preview-1',name:'Canal Sintético'}],queues:[{id:'q-preview-1',name:'Entrada Sintética',channelId:'ch-preview-1'}]},
};
const ID={conversation:'32000000-0000-4000-8000-000000000001',contact:'32000000-0000-4000-8000-000000000002',reason:'32000000-0000-4000-8000-000000000003',tag:'32000000-0000-4000-8000-000000000004',rule:'32000000-0000-4000-8000-000000000005'};
const REASON={id:ID.reason,name:'Venda concluída sintética'};
const TAG={id:ID.tag,name:'Ganho sintético',color:'#0F766E'};
const STAGE={from:'Em negociação',to:'Ganho'};
const ITEM={id:ID.conversation,status:'em_atendimento',version:7,queue:{id:'q-preview-1',name:'Entrada Sintética'},contact:{id:ID.contact,name:'Contato Sintético',phoneMasked:'*******42'},assignedTo:'Agente Sintético',updatedAt:'2026-12-13T12:00:00.000Z'};
const DETAIL={...ITEM,channel:{id:'ch-preview-1',name:'Canal Sintético'},assignedToMe:true,closeReason:null,conversionTag:null,queueCloseReason:null,tags:[],messages:[]};

function stateFor(candidateCount){return{candidateCount,previewRequests:[],closeRequests:[]}}
function mock(state){return async({method,path:p,query,body})=>{
  if(method==='GET'&&p==='/api/me')return{status:200,json:ME};
  if(method==='GET'&&p==='/api/me/presence')return{status:200,json:{availability:'available',pauseReason:null,pauseStartedAt:null}};
  if(method==='GET'&&p==='/api/conversation-tags')return{status:200,json:{items:[]}};
  if(method==='GET'&&p==='/api/conversations')return{status:200,json:{items:new URLSearchParams(query).get('view')==='minhas'?[ITEM]:[]}};
  if(method==='GET'&&p===`/api/conversations/${ID.conversation}`)return{status:200,json:DETAIL};
  if(method==='GET'&&p===`/api/contacts/${ID.contact}`)return{status:200,json:{id:ID.contact,fullName:'Contato Sintético',phone:'(00) 90000-0042',email:null,sensitiveHidden:true,professionalTagsHidden:true,professionalTags:[]}};
  if(method==='GET'&&p===`/api/contacts/${ID.contact}/history`)return{status:200,json:{items:[]}};
  if(method==='GET'&&p===`/api/conversations/${ID.conversation}/requisition`)return{status:200,json:{exists:false}};
  if(method==='GET'&&p==='/api/close-reasons')return{status:200,json:{items:[REASON]}};
  if(method==='GET'&&p==='/api/conversation-conversion-tags')return{status:200,json:{items:[TAG]}};
  if(method==='GET'&&p===`/api/conversations/${ID.conversation}/close-flow-preview`){
    const params=new URLSearchParams(query);state.previewRequests.push({reasonId:params.get('reasonId'),conversionTagId:params.get('conversionTagId')});
    return{status:200,json:{version:DETAIL.version,flow:null,conversionFlow:params.has('conversionTagId')?{
      ruleId:ID.rule,ruleRevision:3,definition:{id:'d-synthetic',name:'Oportunidades Sintéticas',kind:'opportunity'},targetStageId:'s-won',targetStageName:STAGE.to,candidateCount:state.candidateCount,
      candidate:state.candidateCount===1?{version:12,stageId:'s-open',stageName:STAGE.from}:null,
    }:null}};
  }
  if(method==='POST'&&p===`/api/conversations/${ID.conversation}/close`){state.closeRequests.push(body);return{status:200,json:{id:ID.conversation,status:'encerrada',version:8}};}
  return undefined;
}}

let chrome,dist;
before(async()=>{if(!DIST)assertDistBuilt();else assertDistBuilt();if(!process.env.BASE_URL)dist=await serveDist();chrome=await launchChrome();if(EVIDENCE)await mkdir(EVIDENCE,{recursive:true})});
after(async()=>{await chrome?.close();await dist?.close()});
async function openModal(s){
  const page=await openPage(chrome,mock(s));
  await page.goto(`${process.env.BASE_URL??dist.url}/`);
  await page.waitFor('[...document.querySelectorAll(".nav")].some(b=>b.textContent.includes("Atendimento"))',{label:'Atendimento carregado'});
  await page.click('.nav','Atendimento',{exact:false});
  await page.waitFor('document.querySelectorAll(".qt").length>=4',{label:'abas das conversas'});
  await page.click('.qt','Minhas Conversas',{exact:false});
  await page.waitFor('document.querySelectorAll(".q-item").length===1',{label:'conversa sintética atribuída'});
  await page.click('.qc','Contato Sintético',{exact:false});
  await page.waitFor('document.querySelector(".ch-h")?.textContent.includes("Contato Sintético")',{label:'detalhe da conversa'});
  await page.click('button.danger','Encerrar atendimento',{exact:true});
  await page.waitFor('document.querySelector("#close-title")',{label:'modal de encerramento'});
  await page.waitFor(`[...document.querySelectorAll(".modal-backdrop select option")].some(o=>o.value===${JSON.stringify(ID.reason)})`,{label:'motivo carregado'});
  await page.waitFor(`[...document.querySelectorAll(".modal-backdrop select option")].some(o=>o.value===${JSON.stringify(ID.tag)})`,{label:'tag carregada'});
  await page.setFieldByLabel('Motivo de encerramento (obrigatório)',ID.reason);
  await page.setFieldByLabel('Tag de conversão (opcional)',ID.tag);
  try{await page.waitFor('document.querySelector(".modal-backdrop .notice[role=status]")',{label:'prévia da movimentação'})}
  catch(e){throw new Error(`${e.message}; preview=${JSON.stringify(s.previewRequests)}; page=${await page.evaluate('document.body.innerText.slice(-1600)')}`)}
  return page;
}
async function screenshot(page,name){if(!EVIDENCE)return;const {data}=await page.cdp.send('Page.captureScreenshot',{format:'png'});await writeFile(path.join(EVIDENCE,name),Buffer.from(data,'base64'))}

test('CONV-32 UI · sem Flow aberto, informa que só aplicará a tag',async()=>{
  const s=stateFor(0),page=await openModal(s);
  try{
    await page.waitFor('document.querySelector(".modal-backdrop .notice[role=status]")?.textContent.includes("Nenhum Flow aberto")',{label:'mensagem sem Flow elegível'});
    assert.equal(await page.evaluate('document.querySelector(".modal-backdrop button.danger")?.disabled'),false);
    assert.ok(s.previewRequests.some(x=>x.conversionTagId===ID.tag));
    await screenshot(page,'conversion-preview-zero.png');
    assert.deepEqual(page.pageErrors,[]);
  }finally{await page.close()}
});

test('CONV-32 UI · um Flow mostra transição e envia revisão/versão ao confirmar',async()=>{
  const s=stateFor(1),page=await openModal(s);
  try{
    await page.waitFor(`document.querySelector(".modal-backdrop .notice[role=status]")?.textContent.includes(${JSON.stringify(`${STAGE.from} → ${STAGE.to}`)})`,{label:'transição de etapa na prévia'});
    assert.equal(await page.evaluate('document.querySelector(".modal-backdrop button.danger")?.disabled'),false);
    await screenshot(page,'conversion-preview-one.png');
    await page.click('.modal-backdrop button.danger','Encerrar',{exact:true});
    await page.waitFor('document.querySelector("#close-title")===null',{label:'modal fechado após resposta 200'});
    assert.equal(s.closeRequests.length,1);
    assert.deepEqual(s.closeRequests[0].conversionFlowPlan,{ruleRevision:3,flowVersion:12});
    assert.equal(Object.hasOwn(s.closeRequests[0],'flowPlan'),false);
    assert.deepEqual(page.pageErrors,[]);
  }finally{await page.close()}
});

test('CONV-32 UI · múltiplos Flows avisam duplicidade e desabilitam o encerramento',async()=>{
  const s=stateFor(2),page=await openModal(s);
  try{
    await page.waitFor('document.querySelector(".modal-backdrop .notice[role=status]")?.textContent.includes("mais de um Flow aberto")',{label:'aviso de duplicidade'});
    assert.equal(await page.evaluate('document.querySelector(".modal-backdrop button.danger")?.disabled'),true);
    await screenshot(page,'conversion-preview-ambiguous.png');
    assert.equal(s.closeRequests.length,0);
    assert.deepEqual(page.pageErrors,[]);
  }finally{await page.close()}
});
