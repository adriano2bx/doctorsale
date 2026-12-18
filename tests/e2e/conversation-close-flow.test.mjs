// CONV-32: Flow configurado pelo motivo de encerramento, com tenant e versão validados.
import {test,before} from 'node:test';
import assert from 'node:assert/strict';
import {call,login,EMAIL,ORG_A,ORG_B,queueId,syntheticPhone,uniqueDigits} from './helpers.mjs';

const S={};
before(async()=>{
  S.master=await login(ORG_A,EMAIL.master); S.agent=await login(ORG_A,EMAIL.agenteA);
  S.queue=queueId(S.master.me,'Entrada'); assert.ok(S.queue);
  const stamp=uniqueDigits(7);
  const inbound=await call('POST','/api/channels/simulated/inbound',{cookie:S.master.cookie,body:{queueId:S.queue,body:'Solicitação sintética CONV32',newContact:{fullName:`Contato CONV32 ${stamp}`,phone:syntheticPhone()}}});
  assert.equal(inbound.status,201,inbound.raw); S.conversationId=inbound.data.conversationId;
  assert.equal((await call('POST',`/api/conversations/${S.conversationId}/accept`,{cookie:S.agent.cookie,body:{}})).status,200);
  const reason=await call('POST','/api/settings/close-reasons',{cookie:S.master.cookie,body:{name:`Motivo CONV32 ${stamp}`}});
  assert.equal(reason.status,201,reason.raw); S.reasonId=reason.data.id;
  const definition=await call('POST','/api/flow-definitions',{cookie:S.master.cookie,body:{kind:'process',name:`Processo CONV32 ${stamp}`}});
  assert.equal(definition.status,201,definition.raw); S.definitionId=definition.data.id;
  const stage=await call('POST',`/api/flow-definitions/${S.definitionId}/stages`,{cookie:S.master.cookie,body:{name:`Aberto CONV32 ${stamp}`,percent:0,role:'open'}});
  assert.equal(stage.status,201,stage.raw); S.stageId=stage.data.id;
  const alternateStage=await call('POST',`/api/flow-definitions/${S.definitionId}/stages`,{cookie:S.master.cookie,body:{name:`Outra etapa CONV32 ${stamp}`,percent:10,role:'open'}});
  assert.equal(alternateStage.status,201,alternateStage.raw); S.alternateStageId=alternateStage.data.id;
  for(const [name,percent,role] of [[`Finalizado ${stamp}`,100,'finished'],[`Perdido ${stamp}`,100,'lost'],[`Cancelado ${stamp}`,100,'cancelled']]){
    const r=await call('POST',`/api/flow-definitions/${S.definitionId}/stages`,{cookie:S.master.cookie,body:{name,percent,role}}); assert.equal(r.status,201,r.raw);
  }
  const activated=await call('PATCH',`/api/flow-definitions/${S.definitionId}`,{cookie:S.master.cookie,body:{active:true}}); assert.equal(activated.status,200,activated.raw);
});

test('CONV-32 · prévia read-only, revisão obsoleta falha fechada e fechamento cria Flow atomicamente',async()=>{
  const denied=await call('PUT',`/api/settings/close-reasons/${S.reasonId}/flow-rule`,{cookie:S.agent.cookie,body:{active:true,allowSkip:false,definitionId:S.definitionId,stageId:S.stageId,responsibleUserId:S.master.me.user.id,expectedRevision:0}});
  assert.equal(denied.status,403,'agente que fecha conversa não pode configurar regra');
  const other=await login(ORG_B,EMAIL.qaMaster);
  const hidden=await call('GET',`/api/conversations/${S.conversationId}/close-flow-preview?reasonId=${S.reasonId}`,{cookie:other.cookie});
  assert.equal(hidden.status,404,'tenant vizinho não descobre conversa/regra');
  const config=await call('PUT',`/api/settings/close-reasons/${S.reasonId}/flow-rule`,{cookie:S.master.cookie,body:{active:true,definitionId:S.definitionId,stageId:S.stageId,responsibleUserId:S.master.me.user.id,allowSkip:false,expectedRevision:0}});
  assert.equal(config.status,200,config.raw); assert.equal(config.data.revision,1);
  const preview=await call('GET',`/api/conversations/${S.conversationId}/close-flow-preview?reasonId=${S.reasonId}`,{cookie:S.agent.cookie});
  assert.equal(preview.status,200,preview.raw); assert.ok(preview.data.flow); assert.ok(preview.data.version>=1);
  assert.equal(Object.hasOwn(preview.data.flow,'stages'),false,'não lista etapas que o agente não pode escolher');
  assert.equal(Object.hasOwn(preview.data.flow,'users'),false,'não lista usuários para contornar flow.assign');
  const stageOverride=await call('POST',`/api/conversations/${S.conversationId}/close`,{cookie:S.agent.cookie,body:{reasonId:S.reasonId,expectedVersion:preview.data.version,flowPlan:{ruleRevision:preview.data.flow.ruleRevision,title:'Flow sintético CONV32',stageId:S.alternateStageId}}});
  assert.equal(stageOverride.status,403,stageOverride.raw); assert.equal(stageOverride.data.error.code,'flow_assignment_unavailable');
  const userOverride=await call('POST',`/api/conversations/${S.conversationId}/close`,{cookie:S.agent.cookie,body:{reasonId:S.reasonId,expectedVersion:preview.data.version,flowPlan:{ruleRevision:preview.data.flow.ruleRevision,title:'Flow sintético CONV32',responsibleUserId:S.agent.me.user.id}}});
  assert.equal(userOverride.status,403,userOverride.raw); assert.equal(userOverride.data.error.code,'flow_assignment_unavailable');
  const unchanged=await call('GET',`/api/conversations/${S.conversationId}`,{cookie:S.agent.cookie}); assert.equal(unchanged.data.status,'em_atendimento');
  const staleConfig=await call('PUT',`/api/settings/close-reasons/${S.reasonId}/flow-rule`,{cookie:S.master.cookie,body:{active:true,definitionId:S.definitionId,stageId:S.stageId,responsibleUserId:S.master.me.user.id,allowSkip:true,expectedRevision:1}});
  assert.equal(staleConfig.status,200,staleConfig.raw); assert.equal(staleConfig.data.revision,2);
  const staleClose=await call('POST',`/api/conversations/${S.conversationId}/close`,{cookie:S.agent.cookie,body:{reasonId:S.reasonId,expectedVersion:preview.data.version,flowPlan:{ruleRevision:preview.data.flow.ruleRevision,title:'Flow sintético CONV32'}}});
  assert.equal(staleClose.status,409,staleClose.raw);
  const afterStale=await call('GET',`/api/conversations/${S.conversationId}`,{cookie:S.agent.cookie}); assert.equal(afterStale.data.status,'em_atendimento');
  const fresh=await call('GET',`/api/conversations/${S.conversationId}/close-flow-preview?reasonId=${S.reasonId}`,{cookie:S.agent.cookie});
  const closed=await call('POST',`/api/conversations/${S.conversationId}/close`,{cookie:S.agent.cookie,body:{reasonId:S.reasonId,expectedVersion:fresh.data.version,flowPlan:{ruleRevision:fresh.data.flow.ruleRevision,title:'Flow sintético CONV32'}}});
  assert.equal(closed.status,200,closed.raw); assert.equal(closed.data.status,'encerrada'); assert.ok(closed.data.flow?.id);
  const flow=await call('GET',`/api/flows/${closed.data.flow.id}`,{cookie:S.master.cookie}); assert.equal(flow.status,200,flow.raw); assert.equal(flow.data.status,'open');
  const timeline=await call('GET',`/api/flows/${closed.data.flow.id}/timeline`,{cookie:S.master.cookie}); assert.equal(timeline.status,200,timeline.raw); assert.ok(timeline.data.items.some(x=>x.eventType==='created'&&x.origin==='automation'));
});

test('CONV-32 · tag de conversão move somente um Flow aberto e falha fechado em duplicidade',async()=>{
  const currentRule=await call('GET',`/api/settings/close-reasons/${S.reasonId}/flow-rule`,{cookie:S.master.cookie}); assert.equal(currentRule.status,200,currentRule.raw);
  const off=await call('PUT',`/api/settings/close-reasons/${S.reasonId}/flow-rule`,{cookie:S.master.cookie,body:{active:false,allowSkip:true,definitionId:S.definitionId,stageId:S.stageId,responsibleUserId:S.master.me.user.id,expectedRevision:currentRule.data.rule.revision}});
  assert.equal(off.status,200,off.raw);
  const destination=await call('POST',`/api/flow-definitions/${S.definitionId}/stages`,{cookie:S.master.cookie,body:{name:`Ganho tag CONV32 ${uniqueDigits(5)}`,percent:100,role:'open'}});
  assert.equal(destination.status,201,destination.raw); S.conversionStageId=destination.data.id;
  const tag=await call('POST','/api/settings/tags',{cookie:S.master.cookie,body:{name:`Conversão CONV32 ${uniqueDigits(5)}`,type:'conversation',color:'#0F766E'}});
  assert.equal(tag.status,201,tag.raw); S.conversionTagId=tag.data.id;
  const configured=await call('PUT',`/api/settings/conversion-flow-rules/${S.conversionTagId}`,{cookie:S.master.cookie,body:{active:true,definitionId:S.definitionId,targetStageId:S.conversionStageId,expectedRevision:0}});
  assert.equal(configured.status,200,configured.raw); assert.equal(configured.data.revision,1);

  const makeConversation=async()=>{
    const inbound=await call('POST','/api/channels/simulated/inbound',{cookie:S.master.cookie,body:{queueId:S.queue,body:'Solicitação sintética de teste CONV32',newContact:{fullName:`Contato tag CONV32 ${uniqueDigits(6)}`,phone:syntheticPhone()}}});
    assert.equal(inbound.status,201,inbound.raw);
    const id=inbound.data.conversationId;
    assert.equal((await call('POST',`/api/conversations/${id}/accept`,{cookie:S.agent.cookie,body:{}})).status,200);
    const detail=await call('GET',`/api/conversations/${id}`,{cookie:S.agent.cookie}); assert.equal(detail.status,200,detail.raw);
    return {id,contactId:detail.data.contact.id};
  };
  const createFlow=async(contactId)=>{
    const r=await call('POST','/api/flows',{cookie:S.master.cookie,body:{kind:'process',definitionId:S.definitionId,title:`Flow conversão ${uniqueDigits(4)}`,contactId}});
    assert.equal(r.status,201,r.raw); return r.data;
  };
  const closeWithTag=async(conv,plan)=>call('POST',`/api/conversations/${conv.id}/close`,{cookie:S.agent.cookie,body:{reasonId:S.reasonId,conversionTagId:S.conversionTagId,expectedVersion:plan.version,conversionFlowPlan:{ruleRevision:plan.conversionFlow.ruleRevision,flowVersion:plan.conversionFlow.candidate?.version??null}}});

  const one=await makeConversation();
  const original=await createFlow(one.contactId);
  const preview=await call('GET',`/api/conversations/${one.id}/close-flow-preview?reasonId=${S.reasonId}&conversionTagId=${S.conversionTagId}`,{cookie:S.agent.cookie});
  assert.equal(preview.status,200,preview.raw); assert.equal(preview.data.conversionFlow.candidateCount,1); assert.equal(preview.data.conversionFlow.candidate.id,undefined,'a prévia não expõe o ID do Flow');
  const moved=await closeWithTag(one,preview.data);
  assert.equal(moved.status,200,moved.raw); assert.equal(moved.data.conversionFlow.id,original.id);
  const afterMove=await call('GET',`/api/flows/${original.id}`,{cookie:S.master.cookie}); assert.equal(afterMove.data.stage.id,S.conversionStageId);
  const movementTimeline=await call('GET',`/api/flows/${original.id}/timeline`,{cookie:S.master.cookie});
  assert.ok(movementTimeline.data.items.some(x=>x.eventType==='stage_changed'&&x.origin==='automation'));

  const zero=await makeConversation();
  const zeroPreview=await call('GET',`/api/conversations/${zero.id}/close-flow-preview?reasonId=${S.reasonId}&conversionTagId=${S.conversionTagId}`,{cookie:S.agent.cookie});
  assert.equal(zeroPreview.data.conversionFlow.candidateCount,0);
  const noMove=await closeWithTag(zero,zeroPreview.data); assert.equal(noMove.status,200,noMove.raw); assert.equal(noMove.data.conversionFlow,null);

  const ambiguous=await makeConversation();
  await createFlow(ambiguous.contactId); await createFlow(ambiguous.contactId);
  const ambiguousPreview=await call('GET',`/api/conversations/${ambiguous.id}/close-flow-preview?reasonId=${S.reasonId}&conversionTagId=${S.conversionTagId}`,{cookie:S.agent.cookie});
  assert.equal(ambiguousPreview.data.conversionFlow.candidateCount,2);
  const rejected=await closeWithTag(ambiguous,ambiguousPreview.data); assert.equal(rejected.status,409,rejected.raw);
  const stillOpen=await call('GET',`/api/conversations/${ambiguous.id}`,{cookie:S.agent.cookie}); assert.equal(stillOpen.data.status,'em_atendimento');
});
