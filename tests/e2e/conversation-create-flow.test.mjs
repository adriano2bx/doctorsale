// CONV-31: Flow manual criado a partir de conversa, ligado nas duas timelines e sem furar escopo.
import {test,before} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {call,login,EMAIL,ORG_A,ORG_B,SEED_PASSWORD,queueId,syntheticPhone,uniqueDigits} from './helpers.mjs';

const S={};
before(async()=>{
  S.master=await login(ORG_A,EMAIL.master); S.agent=await login(ORG_A,EMAIL.agenteA); S.other=await login(ORG_B,EMAIL.qaMaster);
  const db=process.env.DOCTORSALE_TEST_DB_CONTAINER,project=process.env.DOCTORSALE_E2E_QA_PROJECT;
  assert.ok(db&&project&&/^doctorsale-[a-z0-9-]+$/.test(project),'DB descartável e projeto QA explícitos são obrigatórios');
  const inspected=JSON.parse(execFileSync('docker',['inspect',db],{encoding:'utf8'}))[0];
  assert.equal(inspected.State?.Running,true); assert.equal(inspected.Config?.Labels?.['com.docker.compose.project'],project); assert.equal(inspected.Config?.Labels?.['com.docker.compose.service'],'db');
  const sql=(q)=>execFileSync('docker',['exec','-i',db,'psql','-v','ON_ERROR_STOP=1','-U','postgres','-d','doctorsale','-tAc',q],{encoding:'utf8'}).trim();
  const quote=(v)=>`'${String(v).replaceAll("'","''")}'`;
  const profileId=randomUUID(),creatorId=randomUUID(),creatorEmail=`conv31-${randomUUID().slice(0,8)}@clinica-demo.example.test`,profileName=`Criador CONV31 ${uniqueDigits(6)}`,orgId=S.master.me.org.id;
  const perms=['conv.view','flow.create','contact.read','channels.view_all','queues.view_all'];
  sql(`BEGIN;
    INSERT INTO public.access_profiles(id,organization_id,name,conversation_view,contact_view) VALUES(${quote(profileId)},${quote(orgId)},${quote(profileName)},'all','all');
    ${perms.map(p=>`INSERT INTO public.access_profile_permissions(organization_id,profile_id,permission) VALUES(${quote(orgId)},${quote(profileId)},${quote(p)});`).join('\n')}
    INSERT INTO public.users(id,organization_id,email_norm,full_name,role,password_hash,profile_id,status)
      VALUES(${quote(creatorId)},${quote(orgId)},${quote(creatorEmail)},'Criador CONV31 Sintético','agente',
        (SELECT password_hash FROM public.users WHERE organization_id=${quote(orgId)} AND email_norm=${quote(EMAIL.master)}),${quote(profileId)},'ativo');
    COMMIT;`);
  const creatorLogin=await call('POST','/api/auth/login',{body:{orgSlug:ORG_A,email:creatorEmail,password:SEED_PASSWORD}});
  assert.equal(creatorLogin.status,200,creatorLogin.raw); const creatorMe=await call('GET','/api/me',{cookie:creatorLogin.cookie});
  S.creator={cookie:creatorLogin.cookie,me:creatorMe.data}; assert.ok(!S.creator.me.permissions.includes('flow.view')); assert.ok(S.creator.me.permissions.includes('flow.create'));
  const stamp=uniqueDigits(7); S.stamp=stamp;
  const contact=await call('POST','/api/contacts',{cookie:S.master.cookie,body:{fullName:`Contato CONV31 ${stamp}`,phone:syntheticPhone(),accountManagerId:S.master.me.user.id}});
  assert.equal(contact.status,201,contact.raw); S.contactId=contact.data.id;
  const queue=queueId(S.master.me,'Entrada'); assert.ok(queue);
  const inbound=await call('POST','/api/channels/simulated/inbound',{cookie:S.master.cookie,body:{queueId:queue,body:'Mensagem sintética CONV31',contactId:S.contactId}});
  assert.equal(inbound.status,201,inbound.raw); S.conversationId=inbound.data.conversationId;
  const accepted=await call('POST',`/api/conversations/${S.conversationId}/accept`,{cookie:S.agent.cookie,body:{}});
  assert.equal(accepted.status,200,accepted.raw);
  const definition=await call('POST','/api/flow-definitions',{cookie:S.master.cookie,body:{kind:'opportunity',name:`Funil CONV31 ${stamp}`}});
  assert.equal(definition.status,201,definition.raw); S.definitionId=definition.data.id;
  const open=await call('POST',`/api/flow-definitions/${S.definitionId}/stages`,{cookie:S.master.cookie,body:{name:`Qualificação ${stamp}`,percent:0,role:'open'}});
  assert.equal(open.status,201,open.raw); S.stageId=open.data.id;
  for(const [name,percent,role] of [[`Ganho ${stamp}`,100,'won'],[`Perdido ${stamp}`,100,'lost'],[`Cancelado ${stamp}`,100,'cancelled']]){
    const r=await call('POST',`/api/flow-definitions/${S.definitionId}/stages`,{cookie:S.master.cookie,body:{name,percent,role}}); assert.equal(r.status,201,r.raw);
  }
  const active=await call('PATCH',`/api/flow-definitions/${S.definitionId}`,{cookie:S.master.cookie,body:{active:true}});
  assert.equal(active.status,200,active.raw);
});

test('CONV-31 · criação vinculada, gerente responsável e duplicate warning sem revelar Flow fora do escopo',async()=>{
  const options=await call('GET','/api/flows/create-options',{cookie:S.creator.cookie}); assert.equal(options.status,200,options.raw); assert.ok(options.data.definitions.some(x=>x.id===S.definitionId&&x.stages.some(s=>s.id===S.stageId)));
  const created=await call('POST','/api/flows',{cookie:S.creator.cookie,body:{kind:'opportunity',definitionId:S.definitionId,stageId:S.stageId,title:`Flow CONV31 ${S.stamp}`,conversationId:S.conversationId}});
  assert.equal(created.status,201,created.raw); const flowId=created.data.id;
  const flow=await call('GET',`/api/flows/${flowId}`,{cookie:S.master.cookie});
  assert.equal(flow.status,200,flow.raw); assert.equal(flow.data.contact.id,S.contactId); assert.equal(flow.data.responsible.userId,S.master.me.user.id);
  const optionsWithoutView=await call('GET','/api/flows/create-options',{cookie:S.agent.cookie}); assert.equal(optionsWithoutView.status,403,'sem flow.create não carrega catálogo');
  const duplicate=await call('POST','/api/flows',{cookie:S.creator.cookie,body:{kind:'opportunity',definitionId:S.definitionId,stageId:S.stageId,title:`Flow duplicado CONV31 ${S.stamp}`,conversationId:S.conversationId}});
  assert.equal(duplicate.status,409,duplicate.raw); assert.equal(duplicate.data.error.code,'duplicate_flow');
  assert.equal(duplicate.data.error.details?.existingFlowId,undefined,'não revela o Flow a quem não tem flow.view');
  const convTimeline=await call('GET',`/api/conversations/${S.conversationId}/timeline`,{cookie:S.creator.cookie});
  assert.equal(convTimeline.status,200,convTimeline.raw); const event=convTimeline.data.items.find(x=>x.label.includes('Flow criado no funil'));
  assert.ok(event); assert.equal(event.actorName,S.creator.me.user.name); assert.equal(event.flowId,null,'não expõe Flow invisível');
  const flowTimeline=await call('GET',`/api/flows/${flowId}/timeline`,{cookie:S.master.cookie});
  assert.equal(flowTimeline.status,200,flowTimeline.raw); assert.ok(flowTimeline.data.items.some(x=>x.eventType==='created_from_conversation'&&x.conversationId===S.conversationId));
  const masterTimeline=await call('GET',`/api/conversations/${S.conversationId}/timeline`,{cookie:S.master.cookie});
  assert.equal(masterTimeline.status,200,masterTimeline.raw); assert.equal(masterTimeline.data.items.find(x=>x.kind==='iniciada_flow')?.flowId,flowId);
  const hidden=await call('POST','/api/flows',{cookie:S.other.cookie,body:{kind:'opportunity',definitionId:S.definitionId,stageId:S.stageId,title:'Flow cross tenant',conversationId:S.conversationId}});
  assert.equal(hidden.status,404,'tenant vizinho não descobre o protocolo');
});
