// CTT-21: persistência local de atividades realizadas no contato.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { call, login, EMAIL, ORG_A, ORG_B, syntheticPhone } from './helpers.mjs';

test('atividade realizada: autorização, validação, linha do tempo e isolamento',async()=>{
  const masterA=await login(ORG_A,EMAIL.master),agentA=await login(ORG_A,EMAIL.agenteA),consulta=await login(ORG_A,EMAIL.consulta),masterB=await login(ORG_B,EMAIL.qaMaster);
  const contact=(await call('POST','/api/contacts/search',{body:{by:'name',q:'Carla'},cookie:agentA.cookie})).data.items[0];assert.ok(contact?.id);
  const suffix=Date.now().toString(36),payload={type:'Ligação',description:`Atividade sintética QA ${suffix}`,occurredAt:new Date(Date.now()-60_000).toISOString(),responsibleUserId:masterA.me.user.id};
  assert.equal((await call('GET',`/api/contacts/${contact.id}/activities`)).status,401);
  assert.equal((await call('GET',`/api/contacts/${contact.id}/activities`,{cookie:masterB.cookie})).status,404);
  assert.equal((await call('POST',`/api/contacts/${contact.id}/activities`,{cookie:consulta.cookie,body:payload})).status,403);
  assert.equal((await call('POST',`/api/contacts/${contact.id}/activities`,{cookie:masterB.cookie,body:payload})).status,404);
  assert.equal((await call('POST',`/api/contacts/${contact.id}/activities`,{cookie:agentA.cookie,body:{...payload,responsibleUserId:masterB.me.user.id}})).status,400);
  assert.equal((await call('POST',`/api/contacts/${contact.id}/activities`,{cookie:agentA.cookie,body:{...payload,type:'Mensagem automática'}})).status,400);
  assert.equal((await call('POST',`/api/contacts/${contact.id}/activities`,{cookie:agentA.cookie,body:{...payload,occurredAt:'2020-02-31T10:00:00.000Z'}})).status,400);
  assert.equal((await call('POST',`/api/contacts/${contact.id}/activities`,{cookie:agentA.cookie,body:{...payload,occurredAt:new Date(Date.now()+3_600_000).toISOString()}})).status,400);
  const created=await call('POST',`/api/contacts/${contact.id}/activities`,{cookie:agentA.cookie,body:payload});
  assert.equal(created.status,201);assert.equal(created.data.description,payload.description);assert.equal(created.data.type,payload.type);assert.equal(created.data.responsible.id,masterA.me.user.id);assert.equal(created.data.recordedBy.id,agentA.me.user.id);assert.equal(created.data.source,'manual');
  const timeline=await call('GET',`/api/contacts/${contact.id}/activities`,{cookie:consulta.cookie});
  assert.equal(timeline.status,200);const limited=timeline.data.items.find(x=>x.id===created.data.id);assert.ok(limited);assert.equal(limited.description,undefined);
  const detailed=await call('GET',`/api/contacts/${contact.id}/activities`,{cookie:masterA.cookie});assert.equal(detailed.data.items.find(x=>x.id===created.data.id).description,payload.description);
  assert.equal((await call('GET',`/api/contacts/${contact.id}/activities`,{cookie:masterB.cookie})).status,404);
});

test('C-08 no CTT-21: tipos ativos e personalizados, bloqueios, ever_used e histórico',async()=>{
  const masterA=await login(ORG_A,EMAIL.master),agentA=await login(ORG_A,EMAIL.agenteA),consulta=await login(ORG_A,EMAIL.consulta),masterB=await login(ORG_B,EMAIL.qaMaster);
  const contact=(await call('POST','/api/contacts/search',{body:{by:'name',q:'Carla'},cookie:agentA.cookie})).data.items[0];assert.ok(contact?.id);
  const suffix=Date.now().toString(36),url=`/api/contacts/${contact.id}/activities`;
  const newType=async(cookie,name,behavior='Tarefa simples')=>(await call('POST','/api/settings/activity-types',{cookie,body:{name,behavior}})).data;
  const custom=await newType(masterA.cookie,`Tipo CTT21 ${suffix}`,'Reunião online');
  const inactive=await newType(masterA.cookie,`Inativo CTT21 ${suffix}`,'Ligação');
  await call('PUT',`/api/settings/activity-types/${inactive.id}`,{cookie:masterA.cookie,body:{name:inactive.name,behavior:inactive.behavior,active:false}});
  const foreign=await newType(masterB.cookie,`Outra org CTT21 ${suffix}`,'Ligação');
  const base={description:`Atividade de catálogo QA ${suffix}`,occurredAt:new Date(Date.now()-60_000).toISOString(),responsibleUserId:masterA.me.user.id};

  // Lista de tipos ativos: perfil de consulta lê sem access.view; inativos e de outro tenant ficam fora.
  const list=await call('GET','/api/contact-activity-types',{cookie:consulta.cookie});
  assert.equal(list.status,200);
  assert.ok(list.data.items.some(x=>x.id===custom.id&&x.name===custom.name&&x.behavior==='Reunião online'));
  assert.equal(list.data.items.some(x=>x.id===inactive.id),false);
  assert.equal(list.data.items.some(x=>x.id===foreign.id),false);
  assert.equal((await call('GET','/api/contact-activity-types')).status,401);

  // Tipo inativo, de outro tenant, inexistente ou sem nome do catálogo: 409 ou 400 estáveis, sem gravar.
  const rejected=await call('POST',url,{cookie:agentA.cookie,body:{...base,activityTypeId:inactive.id}});
  assert.equal(rejected.status,409);assert.equal(rejected.data.error.code,'activity_type_inactive');
  assert.equal((await call('POST',url,{cookie:agentA.cookie,body:{...base,activityTypeId:foreign.id}})).status,400);
  assert.equal((await call('POST',url,{cookie:agentA.cookie,body:{...base,activityTypeId:'00000000-0000-4000-8000-000000000000'}})).status,400);
  assert.equal((await call('POST',url,{cookie:agentA.cookie,body:{...base,activityTypeId:'nao-e-uuid'}})).status,400);
  assert.equal((await call('POST',url,{cookie:agentA.cookie,body:{...base,type:`Inexistente ${suffix}`}})).status,400);

  // Responsável inválido é rejeitado antes da seleção do tipo, então ever_used não muda aqui.
  // A atomicidade (rollback do registro depois de marcar ever_used) não tem teste E2E determinístico: é limitação declarada.
  const probe=await newType(masterA.cookie,`Sonda CTT21 ${suffix}`);
  assert.equal((await call('POST',url,{cookie:agentA.cookie,body:{...base,activityTypeId:probe.id,responsibleUserId:masterB.me.user.id}})).status,400);
  assert.equal((await call('GET','/api/settings/activity-types',{cookie:masterA.cookie})).data.items.find(x=>x.id===probe.id).everUsed,false);

  // Registro com tipo personalizado: snapshot do nome, vínculo e ever_used na mesma operação.
  const created=await call('POST',url,{cookie:agentA.cookie,body:{...base,activityTypeId:custom.id}});
  assert.equal(created.status,201);assert.equal(created.data.type,custom.name);assert.equal(created.data.activityTypeId,custom.id);
  const byName=await call('POST',url,{cookie:agentA.cookie,body:{...base,type:custom.name.toUpperCase()}});
  assert.equal(byName.status,201);assert.equal(byName.data.activityTypeId,custom.id);
  assert.equal((await call('GET','/api/settings/activity-types',{cookie:masterA.cookie})).data.items.find(x=>x.id===custom.id).everUsed,true);

  // Tipo já usado não pode ser excluído; inativar mantém o histórico legível.
  const del=await call('DELETE',`/api/settings/activity-types/${custom.id}`,{cookie:masterA.cookie});
  assert.equal(del.status,409);assert.equal(del.data.error.code,'activity_type_in_use');
  assert.equal((await call('PUT',`/api/settings/activity-types/${custom.id}`,{cookie:masterA.cookie,body:{name:custom.name,behavior:custom.behavior,active:false}})).status,200);
  const timeline=await call('GET',url,{cookie:masterA.cookie});
  const hist=timeline.data.items.find(x=>x.id===created.data.id);assert.ok(hist);assert.equal(hist.type,custom.name);assert.equal(hist.activityTypeId,custom.id);
  assert.equal((await call('POST',url,{cookie:agentA.cookie,body:{...base,activityTypeId:custom.id}})).data.error.code,'activity_type_inactive');
});

// Helpers da corrida: contato próprio e descrição única, para a linha do tempo confirmar o estado gravado.
async function freshContact(cookie,label){
  // Nome com identificador aleatório: nomes com prefixo comum são avisados como parecidos (similar_contact, EML-14) após várias execuções.
  const phone=syntheticPhone();
  const token=randomBytes(6).toString('hex');
  const created=await call('POST','/api/contacts',{cookie,body:{fullName:`Sintetico ${token} ${label}`,phone,email:`${token}@example.test`}});
  assert.equal(created.status,201,`contato sintético para o teste: ${created.data?.error?.code ?? created.status}`);
  return created.data;
}
async function timelineHas(cookie,contactId,description){
  const data=(await call('GET',`/api/contacts/${contactId}/activities`,{cookie})).data;
  return data.items.find(x=>x.description===description)??null;
}
async function everUsed(cookie,typeId){
  return (await call('GET','/api/settings/activity-types',{cookie})).data.items.find(x=>x.id===typeId).everUsed;
}

test('ordens sequenciais: registro × exclusão e registro × inativação, com ever_used e linha do tempo',async()=>{
  const masterA=await login(ORG_A,EMAIL.master),agentA=await login(ORG_A,EMAIL.agenteA);
  const contact=await freshContact(masterA.cookie,'ordem');
  const url=`/api/contacts/${contact.id}/activities`;
  const suffix=Date.now().toString(36);
  const base=(description)=>({description,occurredAt:new Date(Date.now()-60_000).toISOString(),responsibleUserId:masterA.me.user.id});
  const newType=async(tag)=>(await call('POST','/api/settings/activity-types',{cookie:masterA.cookie,body:{name:`Ordem ${tag} ${suffix}`,behavior:'Tarefa simples'}})).data;

  // A) registro antes da exclusão: exclusão 409, tipo usado, linha do tempo com o vínculo.
  const a=await newType('reg-del'),descA=`Ordem A ${suffix}`;
  assert.equal((await call('POST',url,{cookie:agentA.cookie,body:{...base(descA),activityTypeId:a.id}})).status,201);
  assert.equal(await everUsed(masterA.cookie,a.id),true);
  assert.equal((await call('DELETE',`/api/settings/activity-types/${a.id}`,{cookie:masterA.cookie})).status,409);
  assert.equal((await timelineHas(masterA.cookie,contact.id,descA))?.activityTypeId,a.id);

  // B) inativação antes do registro: 409, nada gravado, tipo continua não usado.
  const b=await newType('ina-reg'),descB=`Ordem B ${suffix}`;
  assert.equal((await call('PUT',`/api/settings/activity-types/${b.id}`,{cookie:masterA.cookie,body:{name:b.name,behavior:b.behavior,active:false}})).status,200);
  const rejectedB=await call('POST',url,{cookie:agentA.cookie,body:{...base(descB),activityTypeId:b.id}});
  assert.equal(rejectedB.status,409);assert.equal(rejectedB.data.error.code,'activity_type_inactive');
  assert.equal(await timelineHas(masterA.cookie,contact.id,descB),null);
  assert.equal(await everUsed(masterA.cookie,b.id),false);

  // C) exclusão antes do registro: tipo removido, registro 400, nada gravado.
  const c=await newType('del-reg'),descC=`Ordem C ${suffix}`;
  assert.equal((await call('DELETE',`/api/settings/activity-types/${c.id}`,{cookie:masterA.cookie})).status,200);
  assert.equal((await call('POST',url,{cookie:agentA.cookie,body:{...base(descC),activityTypeId:c.id}})).status,400);
  assert.equal(await timelineHas(masterA.cookie,contact.id,descC),null);

  // D) registro antes da inativação: 201 com vínculo; depois a inativação não altera a linha histórica.
  const d=await newType('reg-ina'),descD=`Ordem D ${suffix}`;
  assert.equal((await call('POST',url,{cookie:agentA.cookie,body:{...base(descD),activityTypeId:d.id}})).status,201);
  assert.equal((await call('PUT',`/api/settings/activity-types/${d.id}`,{cookie:masterA.cookie,body:{name:d.name,behavior:d.behavior,active:false}})).status,200);
  const histD=await timelineHas(masterA.cookie,contact.id,descD);
  assert.equal(histD.activityTypeId,d.id);assert.equal(histD.type,d.name);
  assert.equal(await everUsed(masterA.cookie,d.id),true);
});

test('concorrência: exclusão ou inativação contra registro nunca deixa atividade sem tipo válido',async()=>{
  const masterA=await login(ORG_A,EMAIL.master),agentA=await login(ORG_A,EMAIL.agenteA);
  const contact=await freshContact(masterA.cookie,'corrida');
  const url=`/api/contacts/${contact.id}/activities`;
  const suffix=Date.now().toString(36);
  const base=(description)=>({description,occurredAt:new Date(Date.now()-60_000).toISOString(),responsibleUserId:masterA.me.user.id});
  for(let i=0;i<3;i++){
    // Exclusão contra registro: ou o registro vence (exclusão 409, tipo usado, linha no histórico) ou a exclusão vence (registro 400, nada gravado).
    const t=(await call('POST','/api/settings/activity-types',{cookie:masterA.cookie,body:{name:`Corrida del ${suffix}-${i}`,behavior:'Tarefa simples'}})).data;
    const descDel=`Corrida del QA ${suffix}-${i}`;
    const [rec,del]=await Promise.all([call('POST',url,{cookie:agentA.cookie,body:{...base(descDel),activityTypeId:t.id}}),call('DELETE',`/api/settings/activity-types/${t.id}`,{cookie:masterA.cookie})]);
    const lineDel=await timelineHas(masterA.cookie,contact.id,descDel);
    if(rec.status===201){
      assert.equal(del.status,409);assert.equal(del.data.error.code,'activity_type_in_use');
      assert.equal(rec.data.activityTypeId,t.id);assert.equal(lineDel?.activityTypeId,t.id);
      assert.equal(await everUsed(masterA.cookie,t.id),true);
    }else{
      assert.equal(rec.status,400);assert.equal(del.status,200);assert.equal(lineDel,null);
    }
    // Inativação contra registro: 201 com vínculo e ever_used, ou 409 sem linha e sem ever_used.
    const u=(await call('POST','/api/settings/activity-types',{cookie:masterA.cookie,body:{name:`Corrida ina ${suffix}-${i}`,behavior:'Tarefa simples'}})).data;
    const descIna=`Corrida ina QA ${suffix}-${i}`;
    const [rec2,put]=await Promise.all([call('POST',url,{cookie:agentA.cookie,body:{...base(descIna),activityTypeId:u.id}}),call('PUT',`/api/settings/activity-types/${u.id}`,{cookie:masterA.cookie,body:{name:u.name,behavior:u.behavior,active:false}})]);
    assert.equal(put.status,200);
    const lineIna=await timelineHas(masterA.cookie,contact.id,descIna);
    if(rec2.status===201){
      assert.equal(rec2.data.activityTypeId,u.id);assert.equal(lineIna?.activityTypeId,u.id);
      assert.equal(await everUsed(masterA.cookie,u.id),true);
    }else{
      assert.equal(rec2.status,409);assert.equal(rec2.data.error.code,'activity_type_inactive');assert.equal(lineIna,null);
      assert.equal(await everUsed(masterA.cookie,u.id),false);
    }
  }
});

// Os dez nomes legados de CTT-21 continuam aceitos pelo campo `type`, sem diferenciar maiúsculas.
// Resolução esperada: nome atual do catálogo; depois alias semeado (mesma correspondência da migration 0031); sem nenhum → sem vínculo.
// Homônimo inativo → 409. Este mapa espelha só a semeadura da migration (pares idênticos sem diferenciar caixa).
// E-mail, Reunião, Atividade de prospecção, Envio de proposta, Direct e Almoço não têm equivalência: sem tipo homônimo, ficam sem vínculo.
const LEGACY=['E-mail','WhatsApp','Telegram','Direct','Ligação','Reunião','Almoço','Evento','Envio de proposta','Atividade de prospecção'];
const SEEDED_ALIAS_TARGET={'WhatsApp':'Whatsapp','Telegram':'Telegram','Ligação':'Ligação','Evento':'Evento'};
test('compatibilidade: os dez aliases legados de CTT-21 são aceitos com snapshot canônico',async()=>{
  const masterA=await login(ORG_A,EMAIL.master),agentA=await login(ORG_A,EMAIL.agenteA);
  const contact=(await call('POST','/api/contacts/search',{body:{by:'name',q:'Carla'},cookie:agentA.cookie})).data.items[0];assert.ok(contact?.id);
  const url=`/api/contacts/${contact.id}/activities`;
  const catalog=(await call('GET','/api/settings/activity-types',{cookie:masterA.cookie})).data.items;
  const base=()=>({description:'Alias legado QA',occurredAt:new Date(Date.now()-60_000).toISOString(),responsibleUserId:masterA.me.user.id});
  for(const legacy of LEGACY){
    const current=catalog.find(x=>x.name.toLowerCase()===legacy.toLowerCase());
    const seededTarget=SEEDED_ALIAS_TARGET[legacy]?catalog.find(x=>x.name===SEEDED_ALIAS_TARGET[legacy]):undefined;
    const homonym=current??seededTarget;
    const res=await call('POST',url,{cookie:agentA.cookie,body:{...base(),type:legacy}});
    if(homonym&&!homonym.active){assert.equal(res.status,409,legacy);assert.equal(res.data.error.code,'activity_type_inactive',legacy);continue}
    assert.equal(res.status,201,legacy);
    assert.equal(res.data.type,legacy,`snapshot canônico de ${legacy}`);
    assert.equal(res.data.activityTypeId,homonym?homonym.id:null,`vínculo de ${legacy}`);
  }
  // Grafia diferente da lista legada grava a grafia canônica.
  const lower=await call('POST',url,{cookie:agentA.cookie,body:{...base(),type:'telegram'}});
  assert.equal(lower.status,201);assert.equal(lower.data.type,'Telegram');
  // Fora da lista legada e sem tipo no catálogo: continua 400.
  assert.equal((await call('POST',url,{cookie:agentA.cookie,body:{...base(),type:'Mensagem automática'}})).status,400);
});

test('rename e inativação de tipo com alias legado: o alias segue o tipo e não contorna o bloqueio',async()=>{
  const masterA=await login(ORG_A,EMAIL.master),agentA=await login(ORG_A,EMAIL.agenteA);
  const contact=await freshContact(masterA.cookie,'alias');
  const url=`/api/contacts/${contact.id}/activities`;
  const base=(description)=>({description,occurredAt:new Date(Date.now()-60_000).toISOString(),responsibleUserId:masterA.me.user.id});
  // 'Direct' não tem default. Reaproveita o tipo de execução anterior e normaliza o nome: o PUT garante o alias.
  let direct=(await call('GET','/api/settings/activity-types',{cookie:masterA.cookie})).data.items.find(x=>x.name.toLowerCase()==='direct');
  if(!direct)direct=(await call('POST','/api/settings/activity-types',{cookie:masterA.cookie,body:{name:'Direct',behavior:'Mensagem por canal'}})).data;
  const normalized=await call('PUT',`/api/settings/activity-types/${direct.id}`,{cookie:masterA.cookie,body:{name:'Direct',behavior:direct.behavior,active:true}});
  assert.equal(normalized.status,200);
  const renamed='Direct QA renomeado';
  try{
    // Renomear mantém o alias: 'Direct' ainda resolve para o mesmo id.
    assert.equal((await call('PUT',`/api/settings/activity-types/${direct.id}`,{cookie:masterA.cookie,body:{name:renamed,behavior:direct.behavior,active:true}})).status,200);
    const viaAlias=await call('POST',url,{cookie:agentA.cookie,body:{...base('Alias após rename QA'),type:'Direct'}});
    assert.equal(viaAlias.status,201);assert.equal(viaAlias.data.activityTypeId,direct.id);assert.equal(viaAlias.data.type,'Direct');
    // Inativar (mesmo renomeado): alias e nome atual bloqueados com 409.
    assert.equal((await call('PUT',`/api/settings/activity-types/${direct.id}`,{cookie:masterA.cookie,body:{name:renamed,behavior:direct.behavior,active:false}})).status,200);
    const blockedAlias=await call('POST',url,{cookie:agentA.cookie,body:{...base('Alias inativo QA'),type:'Direct'}});
    assert.equal(blockedAlias.status,409);assert.equal(blockedAlias.data.error.code,'activity_type_inactive');
    const blockedName=await call('POST',url,{cookie:agentA.cookie,body:{...base('Nome inativo QA'),type:renamed}});
    assert.equal(blockedName.status,409);assert.equal(blockedName.data.error.code,'activity_type_inactive');
    assert.equal(await timelineHas(masterA.cookie,contact.id,'Alias inativo QA'),null);
    // Histórico com tipo usado: exclusão bloqueada.
    assert.equal(await everUsed(masterA.cookie,direct.id),true);
    assert.equal((await call('DELETE',`/api/settings/activity-types/${direct.id}`,{cookie:masterA.cookie})).data.error.code,'activity_type_in_use');
  }finally{
    // Restaura o nome legado e ativa, para que execuções seguintes encontrem o mesmo tipo.
    await call('PUT',`/api/settings/activity-types/${direct.id}`,{cookie:masterA.cookie,body:{name:'Direct',behavior:direct.behavior,active:true}});
  }
});

test('atividade legada sem tipo: tipo homônimo criado depois fica usado e o histórico não é reescrito',async()=>{
  const masterA=await login(ORG_A,EMAIL.master),agentA=await login(ORG_A,EMAIL.agenteA);
  const contact=await freshContact(masterA.cookie,'historico');
  const url=`/api/contacts/${contact.id}/activities`;
  const base=(description)=>({description,occurredAt:new Date(Date.now()-60_000).toISOString(),responsibleUserId:masterA.me.user.id});
  // 'Almoço' não tem default nem alias semeado: sem tipo no catálogo, a atividade legada fica sem vínculo.
  let almoco=(await call('GET','/api/settings/activity-types',{cookie:masterA.cookie})).data.items.find(x=>x.name.toLowerCase()==='almoço');
  const desc=`Histórico legado QA ${Date.now().toString(36)}`;
  let legacyRow=null;
  if(!almoco){
    const legacy=await call('POST',url,{cookie:agentA.cookie,body:{...base(desc),type:'Almoço'}});
    assert.equal(legacy.status,201);assert.equal(legacy.data.activityTypeId,null);legacyRow=legacy.data;
    // Criar o tipo homônimo depois: marca ever_used na mesma transação, sem alterar a linha legada.
    almoco=(await call('POST','/api/settings/activity-types',{cookie:masterA.cookie,body:{name:'Almoço',behavior:'Reunião presencial'}})).data;
    assert.equal(almoco.everUsed,true);
    const line=await timelineHas(masterA.cookie,contact.id,desc);
    assert.equal(line.type,'Almoço');assert.equal(line.activityTypeId,null);
  }
  // Mesmo em execução seguinte (tipo já existente), o histórico protege a exclusão.
  assert.equal(await everUsed(masterA.cookie,almoco.id),true);
  assert.equal((await call('DELETE',`/api/settings/activity-types/${almoco.id}`,{cookie:masterA.cookie})).status,409);
  // O nome legado passa a resolver para o tipo criado (alias segue o tipo).
  const after=await call('POST',url,{cookie:agentA.cookie,body:{...base(`Almoço após criação QA ${suffix()}`),type:'Almoço'}});
  assert.equal(after.status,201);assert.equal(after.data.activityTypeId,almoco.id);
  assert.ok(legacyRow===null||legacyRow.activityTypeId===null);
});
function suffix(){return Date.now().toString(36)}

test('conflito de alias: alias persiste após rename e impede criar outro tipo com o nome legado',async()=>{
  const masterA=await login(ORG_A,EMAIL.master);
  const list=async()=>(await call('GET','/api/settings/activity-types',{cookie:masterA.cookie})).data.items;
  const suffix=Date.now().toString(36);
  // 'Direct' não tem default: o tipo de teste recebe o alias pelo nome e é restaurado no fim.
  let owner=(await list()).find(x=>x.name.toLowerCase()==='direct');
  if(!owner)owner=(await call('POST','/api/settings/activity-types',{cookie:masterA.cookie,body:{name:'Direct',behavior:'Mensagem por canal'}})).data;
  assert.equal((await call('PUT',`/api/settings/activity-types/${owner.id}`,{cookie:masterA.cookie,body:{name:'Direct',behavior:owner.behavior,active:true}})).status,200);
  let other=null;
  try{
    assert.equal((await call('PUT',`/api/settings/activity-types/${owner.id}`,{cookie:masterA.cookie,body:{name:'Direct QA conflito',behavior:owner.behavior,active:true}})).status,200);
    // Nome atual 'Direct' está livre, mas o alias ainda pertence ao tipo renomeado: criar outro tipo com esse nome é rejeitado.
    const conflict=await call('POST','/api/settings/activity-types',{cookie:masterA.cookie,body:{name:'Direct',behavior:'Tarefa simples'}});
    assert.equal(conflict.status,409);assert.equal(conflict.data.error.code,'alias_conflict');
    // Renomear outro tipo para o mesmo nome também é rejeitado, sem alterar o nome.
    other=(await call('POST','/api/settings/activity-types',{cookie:masterA.cookie,body:{name:`Conflito alias QA ${suffix}`,behavior:'Tarefa simples'}})).data;
    const renameConflict=await call('PUT',`/api/settings/activity-types/${other.id}`,{cookie:masterA.cookie,body:{name:'Direct',behavior:'Tarefa simples',active:true}});
    assert.equal(renameConflict.status,409);assert.equal(renameConflict.data.error.code,'alias_conflict');
    assert.equal((await list()).find(x=>x.id===other.id).name,other.name);
  }finally{
    if(other)await call('DELETE',`/api/settings/activity-types/${other.id}`,{cookie:masterA.cookie});
    await call('PUT',`/api/settings/activity-types/${owner.id}`,{cookie:masterA.cookie,body:{name:'Direct',behavior:owner.behavior,active:true}});
  }
});

test('direção inversa: tipo C-08 criado com nome legado é associado àquele tipo, sem equivalência automática',async()=>{
  const masterA=await login(ORG_A,EMAIL.master),agentA=await login(ORG_A,EMAIL.agenteA);
  const contact=await freshContact(masterA.cookie,'direcao');
  const url=`/api/contacts/${contact.id}/activities`;
  const base=(description)=>({description,occurredAt:new Date(Date.now()-60_000).toISOString(),responsibleUserId:masterA.me.user.id});
  const list=async()=>(await call('GET','/api/settings/activity-types',{cookie:masterA.cookie})).data.items;
  // Tipo C-08 explicitamente chamado 'Reunião' (nome legado). Se já existir de execução anterior, é reaproveitado.
  let reuniao=(await list()).find(x=>x.name==='Reunião');
  if(!reuniao){
    const created=await call('POST','/api/settings/activity-types',{cookie:masterA.cookie,body:{name:'Reunião',behavior:'Reunião presencial'}});
    assert.equal(created.status,201);reuniao=created.data;
  }
  const presencial=(await list()).find(x=>x.name==='Reunião Presencial');
  // O nome legado resolve para o tipo criado com esse nome, e não para o default 'Reunião Presencial'.
  const linked=await call('POST',url,{cookie:agentA.cookie,body:{...base(`Direção inversa QA ${contact.id}`),type:'Reunião'}});
  assert.equal(linked.status,201);assert.equal(linked.data.activityTypeId,reuniao.id);
  if(presencial)assert.notEqual(linked.data.activityTypeId,presencial.id);
  // Sem tipo homônimo, E-mail continua sem vínculo: nenhuma equivalência automática com 'Email'.
  const email=await call('POST',url,{cookie:agentA.cookie,body:{...base(`Sem vínculo QA ${contact.id}`),type:'E-mail'}});
  assert.equal(email.status,201);assert.equal(email.data.type,'E-mail');assert.equal(email.data.activityTypeId,null);
});
