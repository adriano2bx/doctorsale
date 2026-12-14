// PERM-04 · visibilidade independente de Contatos/Empresas em QA sintético.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { call, login, EMAIL, ORG_A, syntheticPhone } from './helpers.mjs';

const DB=process.env.DOCTORSALE_E2E_DB_CONTAINER??'';
const QA_PROJECT=process.env.DOCTORSALE_E2E_QA_PROJECT??'';
assert.ok(DB,'DOCTORSALE_E2E_DB_CONTAINER deve apontar para PostgreSQL QA descartável');
assert.ok(/^doctorsale-[a-z0-9-]+$/.test(QA_PROJECT),'DOCTORSALE_E2E_QA_PROJECT explícito obrigatório');
const inspectedDb=JSON.parse(execFileSync('docker',['inspect',DB],{encoding:'utf8'}))[0];
assert.equal(inspectedDb.State?.Running,true);
assert.equal(inspectedDb.Config?.Labels?.['com.docker.compose.project'],QA_PROJECT);
assert.equal(inspectedDb.Config?.Labels?.['com.docker.compose.service'],'db');
const sql=(query)=>execFileSync('docker',['exec','-i',DB,'psql','-v','ON_ERROR_STOP=1','-U','postgres','-d','doctorsale','-tAc',query],{encoding:'utf8'}).trim();
const q=(value)=>`'${String(value).replaceAll("'","''")}'`;

const checkDigit = (s, weights) => { const n=[...s].reduce((a,d,i)=>a+Number(d)*weights[i],0)%11; return n<2?0:11-n; };
const makeCnpj = (seed) => {
  const base=`12345678${seed.slice(-4).padStart(4,'0')}`;
  const a=checkDigit(base,[5,4,3,2,9,8,7,6,5,4,3,2]);
  const b=checkDigit(`${base}${a}`,[6,5,4,3,2,9,8,7,6,5,4,3,2]);
  return `${base}${a}${b}`;
};

test('PERM-04: Contatos e Empresas respeitam none/mine/group/all e isolamento do tenant', async () => {
  const master=await login(ORG_A,EMAIL.master);
  const agentA=await login(ORG_A,EMAIL.agenteA);
  const agentB=await login(ORG_A,EMAIL.agenteB);
  const users=(await call('GET','/api/access/users',{cookie:master.cookie})).data.items;
  const rowA=users.find(x=>x.id===agentA.me.user.id), rowB=users.find(x=>x.id===agentB.me.user.id);
  assert.ok(rowA&&rowB);
  const original={profileId:rowA.profile.id,status:rowA.status,groupIds:rowA.groupIds,channelIds:rowA.channelIds,queueIds:rowA.queueIds};
  const suffix=Date.now().toString().slice(-8),createdProfiles=[],createdGroups=[];
  let teamId,professionalTag,contactTag;
  const assign=async(profileId,groupIds=original.groupIds)=>call('PUT',`/api/access/users/${rowA.id}`,{
    cookie:master.cookie,body:{profileId,status:'ativo',groupIds,channelIds:original.channelIds,queueIds:original.queueIds},
  });
  const makeProfile=async(view,sensitive=false,extraPermissions=[])=>{
    const r=await call('POST','/api/access/profiles',{cookie:master.cookie,body:{
      name:`PERM04 ${view}${sensitive?' sensitive':''} ${suffix}`,conversationView:'none',contactView:view,active:true,permissions:['contact.read','contact.write',...(sensitive?['contact.sensitive.read']:[]),'contact.export','contact.bulk.manage',...extraPermissions,'conv.view','flow.view','flow.create'],
    }});
    assert.equal(r.status,201,r.raw);createdProfiles.push(r.data.id);return r.data.id;
  };
  try {
    teamId=(await call('POST','/api/access/groups',{cookie:master.cookie,body:{
      name:`Equipe PERM04 ${suffix}`,isEquipe:true,active:true,memberIds:[rowA.id,rowB.id],channelIds:[],queueIds:[],
    }}));
    assert.equal(teamId.status,201,teamId.raw);teamId=teamId.data.id;createdGroups.push(teamId);

    const makeContact=async(label,managerId,companyId,phone=syntheticPhone())=>{
      const r=await call('POST','/api/contacts',{cookie:master.cookie,body:{
        fullName:`PERM04 ${label} ${suffix}`,phone,accountManagerId:managerId,companyId,confirmSimilar:true,
      }});
      assert.equal(r.status,201,r.raw);return {...r.data,_syntheticPhone:phone};
    };
    const own=await makeContact('próprio',rowA.id);
    const peerPhone=syntheticPhone();
    const peer=await makeContact('colega',rowB.id,undefined,peerPhone);
    professionalTag=await call('POST','/api/settings/tags',{cookie:master.cookie,body:{name:`PERM04 profissional ${suffix}`,type:'professional',color:'#7c3aed'}});
    assert.equal(professionalTag.status,201,professionalTag.raw);professionalTag=professionalTag.data;
    contactTag=await call('POST','/api/settings/tags',{cookie:master.cookie,body:{name:`PERM04 contato ${suffix}`,type:'contact',color:'#0f766e'}});
    assert.equal(contactTag.status,201,contactTag.raw);contactTag=contactTag.data;
    const unassigned=await makeContact('sem-gerente',null);
    const options=await call('GET','/api/contact-qualification-options',{cookie:master.cookie});
    assert.equal(options.status,200,options.raw);
    const alternateStatus=options.data.items.status.find(x=>x.active&&x.name!==own.status)?.name;
    const privateReason=`PRM04-REASON-SYNTHETIC-${suffix}`;
    if(alternateStatus) assert.equal((await call('PATCH',`/api/contacts/${own.id}`,{cookie:master.cookie,body:{status:alternateStatus,statusReason:privateReason}})).status,200);
    const company=await call('POST','/api/companies',{cookie:master.cookie,body:{
      name:`PERM04 Empresa ${suffix}`,legalName:`PERM04 Empresa QA ${suffix} Ltda`,cnpj:makeCnpj(suffix),
      relationship:'Cliente potencial',companySize:'10 a 20 funcionários',accountManagerId:rowB.id,
    }});
    assert.equal(company.status,201,company.raw);
    const linked=await makeContact('vínculo',rowB.id,company.data.id);
    const tenantB=await login('clinica-qa',EMAIL.qaMaster);
    const foreign=await call('POST','/api/contacts',{cookie:tenantB.cookie,body:{
      fullName:`PERM04 outro tenant ${suffix}`,phone:syntheticPhone(),confirmSimilar:true,
    }});
    assert.equal(foreign.status,201,foreign.raw);

    const search=async(cookie,q)=>call('POST','/api/contacts/search',{cookie,body:{by:'term',q}});
    const profileMine=await makeProfile('mine',false,['contact.manager.edit']);
    assert.equal((await assign(profileMine)).status,200);
    // Empresa visível não concede acesso aos contatos dela: o contato vinculado
    // pertence a outro responsável e deve ser omitido tanto no cartão quanto na lista.
    const companyWithHiddenContact=await call('POST','/api/companies',{cookie:master.cookie,body:{
      name:`PERM04 Empresa visível contato oculto ${suffix}`,legalName:`PERM04 Empresa QA oculta ${suffix} Ltda`,cnpj:makeCnpj(`${suffix}1`),
      relationship:'Cliente potencial',companySize:'10 a 20 funcionários',accountManagerId:rowA.id,
    }});
    assert.equal(companyWithHiddenContact.status,201,companyWithHiddenContact.raw);
    const linkedHidden=await makeContact('vínculo oculto',rowB.id,companyWithHiddenContact.data.id);
    const visibleCompanyCard=await call('GET',`/api/companies/${companyWithHiddenContact.data.id}`,{cookie:agentA.cookie});
    assert.equal(visibleCompanyCard.status,200,visibleCompanyCard.raw);
    assert.deepEqual(visibleCompanyCard.data.contacts,[],'cartão de empresa não deve revelar contato fora de contact_view');
    const visibleCompanyContacts=await call('GET',`/api/companies/${companyWithHiddenContact.data.id}/contacts`,{cookie:agentA.cookie});
    assert.equal(visibleCompanyContacts.status,200,visibleCompanyContacts.raw);
    assert.deepEqual(visibleCompanyContacts.data.items,[],'lista de contatos da empresa não deve revelar contato fora de contact_view');
    assert.ok(!visibleCompanyContacts.raw.includes(linkedHidden.fullName));
    assert.ok((await search(agentA.cookie,own.fullName)).data.items.some(x=>x.id===own.id));
    assert.equal((await search(agentA.cookie,peer.fullName)).data.items.length,0);
    assert.equal((await call('GET',`/api/contacts/${own.id}`,{cookie:agentA.cookie})).status,200);
    assert.equal((await call('GET',`/api/contacts/${peer.id}`,{cookie:agentA.cookie})).status,404);
    assert.equal((await call('PATCH',`/api/contacts/${peer.id}`,{cookie:agentA.cookie,body:{fullName:`PERM04 tentativa fora do escopo ${suffix}`}})).status,404,'PATCH não altera nem devolve contato fora de contact_view');
    assert.equal((await call('PATCH',`/api/contacts/${peer.id}`,{cookie:agentA.cookie,body:{unrecognizedField:true}})).status,404,'payload sem campos reconhecidos não contorna contact_view nem devolve o cartão');
    sql(`UPDATE public.contacts SET first_contact_active=true,first_contact_at=now() WHERE organization_id=${q(master.me.org.id)} AND id IN (${q(own.id)},${q(peer.id)})`);
    const ownConsent=await call('PUT',`/api/contacts/${own.id}/marketing-consent`,{cookie:agentA.cookie,body:{granted:true,channel:'manual'}});
    assert.equal(ownConsent.status,200,ownConsent.raw,'contato visível pode ter consentimento atualizado');
    const peerConsent=await call('PUT',`/api/contacts/${peer.id}/marketing-consent`,{cookie:master.cookie,body:{granted:true,channel:'whatsapp'}});
    assert.equal(peerConsent.status,200,peerConsent.raw);
    const hiddenConsent=await call('PUT',`/api/contacts/${peer.id}/marketing-consent`,{cookie:agentA.cookie,body:{granted:false}});
    assert.equal(hiddenConsent.status,404,'consentimento de contato fora de contact_view não pode ser alterado');
    const peerConsentHistory=await call('GET',`/api/contacts/${peer.id}/marketing-consent/history`,{cookie:master.cookie});
    assert.equal(peerConsentHistory.data.items.length,1,'negação fora do escopo não registra revogação');
    assert.equal(peerConsentHistory.data.items[0].eventType,'granted');
    assert.equal((await call('POST',`/api/contacts/${own.id}/first-contact/remove`,{cookie:agentA.cookie,body:{}})).status,200,'contato visível pode remover o selo');
    assert.equal((await call('POST',`/api/contacts/${peer.id}/first-contact/remove`,{cookie:agentA.cookie,body:{}})).status,404,'selo de contato fora de contact_view não pode ser removido');
    const peerCardAfterDeniedRemoval=await call('GET',`/api/contacts/${peer.id}`,{cookie:master.cookie});
    assert.equal(peerCardAfterDeniedRemoval.data.firstContact,true,'negação fora do escopo preserva o estado do contato');
    assert.equal((await call('GET',`/api/contacts/${own.id}/history`,{cookie:agentA.cookie})).status,200);
    assert.equal((await call('GET',`/api/contacts/${own.id}/history?q=synthetic`,{cookie:agentA.cookie})).status,200);
    assert.equal((await call('GET',`/api/contacts/${peer.id}/history`,{cookie:agentA.cookie})).status,404,'histórico normal não revela contato fora da visão mine');
    assert.equal((await call('GET',`/api/contacts/${peer.id}/history?q=synthetic`,{cookie:agentA.cookie})).status,404,'busca em mensagens não revela contato fora da visão mine');
    assert.equal((await call('GET',`/api/contacts/${own.id}/timeline`,{cookie:agentA.cookie})).status,200);
    if(alternateStatus) {
      const statusHistory=await call('GET',`/api/contacts/${own.id}/status-history`,{cookie:agentA.cookie});
      assert.equal(statusHistory.status,200,statusHistory.raw);
      assert.ok(statusHistory.data.items.some(x=>x.reason===null),'motivos de status ficam ocultos sem contact.sensitive.read');
      assert.equal(statusHistory.raw.includes(privateReason),false,'resposta bruta do histórico não contém motivo sensível');
      const timeline=await call('GET',`/api/contacts/${own.id}/timeline?filter=collected`,{cookie:agentA.cookie});
      assert.equal(timeline.status,200,timeline.raw);
      assert.ok(timeline.data.items.some(x=>x.kind==='status'&&x.description===null),'motivo fica oculto na timeline');
      assert.equal(timeline.raw.includes(privateReason),false,'resposta bruta da timeline não contém motivo sensível');
    } else {
      throw new Error('fixture requer status alternativo ativo para validar ocultação de motivo');
    }
    const profileMineSensitive=await makeProfile('mine',true,['contact.import']);
    assert.equal((await assign(profileMineSensitive)).status,200);
    const scopedOptions=await call('GET','/api/contact-qualification-options',{cookie:agentA.cookie});
    assert.equal(scopedOptions.status,200,scopedOptions.raw);
    assert.equal(scopedOptions.raw.includes('"used"'),false,'catálogo disponível a contact.read não expõe uso agregado de contatos fora de contact_view');
    const hiddenDuplicateCsv=`Nome,Celular\r\nPERM04 importação sintética ${suffix},${peer._syntheticPhone}`;
    const hiddenDuplicateImport=await call('POST','/api/contacts/import.csv?preview=true',{cookie:agentA.cookie,body:{csv:hiddenDuplicateCsv}});
    assert.equal(hiddenDuplicateImport.status,403,'perfil mine não pode inferir duplicidades globais via prévia de importação');
    assert.equal(hiddenDuplicateImport.data.error.code,'contact_view_required');
    const privateActivity=await call('POST',`/api/contacts/${peer.id}/activities`,{cookie:master.cookie,body:{type:'Ligação',description:`PERM04 atividade privada ${suffix}`,occurredAt:new Date(Date.now()-60_000).toISOString()}});
    assert.equal(privateActivity.status,201,privateActivity.raw);
    // Simula mudança de gerente dentro da transação entre a checagem de escopo e a resposta.
    // A rota deve reler a atividade sob contact_view e reverter tanto atividade quanto mudança.
    const activityRaceFn=`qa_activity_scope_race_${suffix}`;
    const activityRaceDesc=`PERM04 atividade race ${suffix}`;
    sql(`CREATE FUNCTION public.${activityRaceFn}() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $qa$
      BEGIN
        IF NEW.contact_id=${q(own.id)} AND NEW.description=${q(activityRaceDesc)} THEN
          UPDATE public.contacts SET account_manager_id=${q(rowB.id)} WHERE id=${q(own.id)};
        END IF;
        RETURN NEW;
      END
    $qa$`);
    sql(`CREATE TRIGGER ${activityRaceFn} AFTER INSERT ON public.contact_activities FOR EACH ROW EXECUTE FUNCTION public.${activityRaceFn}()`);
    try {
      const racedActivity=await call('POST',`/api/contacts/${own.id}/activities`,{cookie:agentA.cookie,body:{type:'Ligação',description:activityRaceDesc,occurredAt:new Date(Date.now()-60_000).toISOString()}});
      assert.equal(racedActivity.status,404,'atividade não pode ser devolvida depois de perder contact_view durante a gravação');
      assert.equal(sql(`SELECT count(*) FROM public.contact_activities WHERE organization_id=${q(master.me.org.id)} AND contact_id=${q(own.id)} AND description=${q(activityRaceDesc)}`),'0','negação reverte a atividade');
      assert.equal(sql(`SELECT account_manager_id FROM public.contacts WHERE id=${q(own.id)}`),rowA.id,'negação reverte a mudança sintética do gerente');
    } finally {
      sql(`DROP TRIGGER IF EXISTS ${activityRaceFn} ON public.contact_activities`);
      sql(`DROP FUNCTION IF EXISTS public.${activityRaceFn}()`);
    }
    // Concorrência real: uma segunda conexão altera o gerente e mantém a linha bloqueada
    // enquanto a API inicia a criação. A rota deve esperar e então negar com a visão nova.
    const concurrentActivityDesc=`PERM04 atividade concurrent ${suffix}`;
    const concurrentSql=spawn('docker',['exec','-i',DB,'psql','-qAt','-v','ON_ERROR_STOP=1','-U','postgres','-d','doctorsale'],{stdio:['pipe','pipe','pipe']});
    let concurrentOutput='',concurrentError='';
    concurrentSql.stdout.setEncoding('utf8');concurrentSql.stderr.setEncoding('utf8');
    concurrentSql.stdout.on('data',chunk=>{concurrentOutput+=chunk;});
    concurrentSql.stderr.on('data',chunk=>{concurrentError+=chunk;});
    const concurrentExit=new Promise((resolve,reject)=>{
      concurrentSql.once('error',reject);
      concurrentSql.once('exit',(code,signal)=>code===0?resolve({code,signal}):reject(new Error(`psql concorrente falhou (${code ?? signal}): ${concurrentError}`)));
    });
    concurrentSql.stdin.end(`BEGIN;\nUPDATE public.contacts SET account_manager_id=${q(rowB.id)} WHERE organization_id=${q(master.me.org.id)} AND id=${q(own.id)};\n\\echo ACTIVITY_SCOPE_LOCKED\nSELECT pg_sleep(2);\nCOMMIT;\n`);
    try {
      const lockDeadline=Date.now()+10_000;
      while(!concurrentOutput.includes('ACTIVITY_SCOPE_LOCKED')&&Date.now()<lockDeadline) await new Promise(resolve=>setTimeout(resolve,20));
      assert.ok(concurrentOutput.includes('ACTIVITY_SCOPE_LOCKED'),`conexão concorrente não confirmou o lock: ${concurrentError}`);
      const concurrentActivity=await call('POST',`/api/contacts/${own.id}/activities`,{cookie:agentA.cookie,body:{type:'Ligação',description:concurrentActivityDesc,occurredAt:new Date(Date.now()-60_000).toISOString()}});
      await concurrentExit;
      assert.equal(concurrentActivity.status,404,'a criação espera a alteração concorrente e respeita a visibilidade atual');
      assert.equal(sql(`SELECT count(*) FROM public.contact_activities WHERE organization_id=${q(master.me.org.id)} AND contact_id=${q(own.id)} AND description=${q(concurrentActivityDesc)}`),'0','corrida concorrente não persiste atividade fora do escopo');
      assert.equal(sql(`SELECT account_manager_id FROM public.contacts WHERE organization_id=${q(master.me.org.id)} AND id=${q(own.id)}`),rowB.id,'alteração concorrente válida é confirmada');
    } finally {
      if(concurrentSql.exitCode===null) concurrentSql.kill('SIGTERM');
      try { await concurrentExit; } catch {}
      sql(`UPDATE public.contacts SET account_manager_id=${q(rowA.id)} WHERE organization_id=${q(master.me.org.id)} AND id=${q(own.id)}`);
    }
    const privateScheduledActivity=await call('POST',`/api/contacts/${peer.id}/activities`,{cookie:master.cookie,body:{type:'Ligação',description:`PERM04 atividade agendada ${suffix}`,mode:'scheduled',occurredAt:new Date(Date.now()+86_400_000).toISOString(),reminderOffsetMinutes:0,responsibleUserId:master.me.user.id}});
    assert.equal(privateScheduledActivity.status,201,privateScheduledActivity.raw);
    assert.equal((await call('GET',`/api/contacts/${peer.id}/activities`,{cookie:agentA.cookie})).status,404,'atividade não revela contato fora da visão mine mesmo com permissão sensível');
    assert.equal((await call('POST',`/api/contacts/${peer.id}/activities`,{cookie:agentA.cookie,body:{type:'Ligação',description:`PERM04 tentativa ${suffix}`,occurredAt:new Date(Date.now()-60_000).toISOString()}})).status,404,'atividade não grava em contato fora da visão mine');
    assert.equal((await call('POST',`/api/contacts/${peer.id}/activities/${privateScheduledActivity.data.id}/complete`,{cookie:agentA.cookie,body:{}})).status,404,'atividade programada fora do escopo não pode ser concluída');
    const peerActivities=await call('GET',`/api/contacts/${peer.id}/activities`,{cookie:master.cookie});
    assert.ok(peerActivities.data.items.some(x=>x.id===privateScheduledActivity.data.id&&x.state==='scheduled'),'tentativa sem escopo preserva a atividade programada');
    // A conclusão precisa serializar com troca concorrente do gerente. Sem lock da linha
    // de contato, a autorização poderia ser lida antes do commit e a atividade concluída
    // depois que o contato já saiu do escopo do ator.
    const completionRaceActivity=await call('POST',`/api/contacts/${own.id}/activities`,{cookie:master.cookie,body:{type:'Ligação',description:`PERM04 conclusão concorrente ${suffix}`,mode:'scheduled',occurredAt:new Date(Date.now()+86_400_000).toISOString(),reminderOffsetMinutes:0,responsibleUserId:rowA.id}});
    assert.equal(completionRaceActivity.status,201,completionRaceActivity.raw);
    const completionSql=spawn('docker',['exec','-i',DB,'psql','-qAt','-v','ON_ERROR_STOP=1','-U','postgres','-d','doctorsale'],{stdio:['pipe','pipe','pipe']});
    let completionOutput='',completionError='';
    completionSql.stdout.setEncoding('utf8');completionSql.stderr.setEncoding('utf8');
    completionSql.stdout.on('data',chunk=>{completionOutput+=chunk;});completionSql.stderr.on('data',chunk=>{completionError+=chunk;});
    const completionExit=new Promise((resolve,reject)=>{
      completionSql.once('error',reject);
      completionSql.once('exit',(code,signal)=>code===0?resolve({code,signal}):reject(new Error(`psql concorrente falhou (${code ?? signal}): ${completionError}`)));
    });
    completionSql.stdin.end(`BEGIN;\nUPDATE public.contacts SET account_manager_id=${q(rowB.id)} WHERE organization_id=${q(master.me.org.id)} AND id=${q(own.id)};\n\\echo ACTIVITY_COMPLETION_SCOPE_LOCKED\nSELECT pg_sleep(2);\nCOMMIT;\n`);
    try {
      const lockDeadline=Date.now()+10_000;
      while(!completionOutput.includes('ACTIVITY_COMPLETION_SCOPE_LOCKED')&&Date.now()<lockDeadline) await new Promise(resolve=>setTimeout(resolve,20));
      assert.ok(completionOutput.includes('ACTIVITY_COMPLETION_SCOPE_LOCKED'),`conexão concorrente não confirmou o lock: ${completionError}`);
      const completion=await call('POST',`/api/contacts/${own.id}/activities/${completionRaceActivity.data.id}/complete`,{cookie:agentA.cookie,body:{}});
      await completionExit;
      assert.equal(completion.status,404,'conclusão espera a troca de gerente e respeita contact_view atualizado');
      assert.equal(sql(`SELECT state FROM public.contact_activities WHERE organization_id=${q(master.me.org.id)} AND contact_id=${q(own.id)} AND id=${q(completionRaceActivity.data.id)}`),'scheduled','atividade fora do escopo permanece programada');
      assert.equal(sql(`SELECT account_manager_id FROM public.contacts WHERE organization_id=${q(master.me.org.id)} AND id=${q(own.id)}`),rowB.id,'mudança concorrente de gerente é confirmada');
    } finally {
      if(completionSql.exitCode===null) completionSql.kill('SIGTERM');
      try { await completionExit; } catch {}
      sql(`UPDATE public.contacts SET account_manager_id=${q(rowA.id)} WHERE organization_id=${q(master.me.org.id)} AND id=${q(own.id)}`);
    }
    // Mark-read de lembrete usa o mesmo escopo do contato e também precisa
    // serializar com a mudança concorrente do gerente.
    const reminderRaceActivity=await call('POST',`/api/contacts/${own.id}/activities`,{cookie:master.cookie,body:{type:'Ligação',description:`PERM04 lembrete concorrente ${suffix}`,mode:'scheduled',occurredAt:new Date(Date.now()+86_400_000).toISOString(),reminderOffsetMinutes:0,responsibleUserId:rowA.id}});
    assert.equal(reminderRaceActivity.status,201,reminderRaceActivity.raw);
    const reminderId=sql(`WITH inserted AS (INSERT INTO public.contact_activity_notifications(organization_id,activity_id,recipient_user_id) VALUES(${q(master.me.org.id)},${q(reminderRaceActivity.data.id)},${q(rowA.id)}) RETURNING id) SELECT id FROM inserted`);
    const reminderSql=spawn('docker',['exec','-i',DB,'psql','-qAt','-v','ON_ERROR_STOP=1','-U','postgres','-d','doctorsale'],{stdio:['pipe','pipe','pipe']});
    let reminderOutput='',reminderError='';
    reminderSql.stdout.setEncoding('utf8');reminderSql.stderr.setEncoding('utf8');
    reminderSql.stdout.on('data',chunk=>{reminderOutput+=chunk;});reminderSql.stderr.on('data',chunk=>{reminderError+=chunk;});
    const reminderExit=new Promise((resolve,reject)=>{
      reminderSql.once('error',reject);
      reminderSql.once('exit',(code,signal)=>code===0?resolve({code,signal}):reject(new Error(`psql concorrente falhou (${code ?? signal}): ${reminderError}`)));
    });
    reminderSql.stdin.end(`BEGIN;\nUPDATE public.contacts SET account_manager_id=${q(rowB.id)} WHERE organization_id=${q(master.me.org.id)} AND id=${q(own.id)};\n\\echo ACTIVITY_REMINDER_SCOPE_LOCKED\nSELECT pg_sleep(2);\nCOMMIT;\n`);
    try {
      const lockDeadline=Date.now()+10_000;
      while(!reminderOutput.includes('ACTIVITY_REMINDER_SCOPE_LOCKED')&&Date.now()<lockDeadline) await new Promise(resolve=>setTimeout(resolve,20));
      assert.ok(reminderOutput.includes('ACTIVITY_REMINDER_SCOPE_LOCKED'),`conexão concorrente não confirmou o lock: ${reminderError}`);
      const markRead=await call('POST',`/api/notifications/${reminderId}/read`,{cookie:agentA.cookie,body:{}});
      await reminderExit;
      assert.equal(markRead.status,404,'marcar lembrete espera a troca de gerente e revalida contact_view');
      assert.equal(sql(`SELECT read_at FROM public.contact_activity_notifications WHERE id=${q(reminderId)}`),'','notificação não muda fora do escopo');
      assert.equal(sql(`SELECT account_manager_id FROM public.contacts WHERE organization_id=${q(master.me.org.id)} AND id=${q(own.id)}`),rowB.id,'mudança concorrente de gerente é confirmada');
    } finally {
      if(reminderSql.exitCode===null) reminderSql.kill('SIGTERM');
      try { await reminderExit; } catch {}
      sql(`UPDATE public.contacts SET account_manager_id=${q(rowA.id)} WHERE organization_id=${q(master.me.org.id)} AND id=${q(own.id)}`);
      sql(`DELETE FROM public.contact_activity_notifications WHERE id=${q(reminderId)}`);
    }
    const photoPath=`/api/contacts/${peer.id}/photo`;
    const photoBytes=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGNgAAAAAgABSK+kcQAAAABJRU5ErkJggg==','base64');
    assert.equal((await call('PUT',photoPath,{cookie:master.cookie,headers:{'content-type':'image/png'},rawBody:photoBytes})).status,204);
    try {
      assert.equal((await call('GET',photoPath,{cookie:agentA.cookie})).status,404,'foto não é lida fora da visão mine');
      assert.equal((await call('DELETE',photoPath,{cookie:agentA.cookie})).status,404,'foto não é removida fora da visão mine');
      assert.equal((await call('PUT',photoPath,{cookie:agentA.cookie,headers:{'content-type':'image/png'},rawBody:photoBytes})).status,404,'foto não é substituída fora da visão mine');
    } finally { await call('DELETE',photoPath,{cookie:master.cookie}); }
    const docTypes=await call('GET','/api/document-types?ownerType=contact',{cookie:master.cookie});
    assert.equal(docTypes.status,200,docTypes.raw);
    const docBytes=Buffer.from('%PDF-1.4\n%PERM04 synthetic fixture\n%%EOF\n');
    const doc=await call('POST',`/api/contacts/${peer.id}/documents`,{cookie:master.cookie,headers:{'content-type':'application/octet-stream','x-file-name':'perm04-synthetic.pdf','x-document-type-id':docTypes.data.items[0].id},rawBody:docBytes});
    assert.equal(doc.status,201,doc.raw);
    try {
      assert.equal((await call('GET',`/api/contacts/${peer.id}/documents`,{cookie:agentA.cookie})).status,404,'lista de documentos não revela contato fora da visão mine');
      assert.equal((await call('GET',`/api/documents/${doc.data.id}`,{cookie:agentA.cookie})).status,404,'metadados não revelam documento fora da visão mine');
      assert.equal((await call('GET',`/api/documents/${doc.data.id}/content`,{cookie:agentA.cookie})).status,404,'conteúdo não é baixado fora da visão mine');
      assert.equal((await call('DELETE',`/api/documents/${doc.data.id}`,{cookie:agentA.cookie})).status,404,'documento não é removido fora da visão mine');
    } finally { await call('DELETE',`/api/documents/${doc.data.id}`,{cookie:master.cookie}); }
    const companyDocTypes=await call('GET','/api/document-types?ownerType=company',{cookie:master.cookie});
    assert.equal(companyDocTypes.status,200,companyDocTypes.raw);
    const companyDoc=await call('POST',`/api/companies/${company.data.id}/documents`,{cookie:master.cookie,headers:{'content-type':'application/octet-stream','x-file-name':'perm04-company-synthetic.pdf','x-document-type-id':companyDocTypes.data.items[0].id},rawBody:docBytes});
    assert.equal(companyDoc.status,201,companyDoc.raw);
    try {
      assert.equal((await call('GET',`/api/companies/${company.data.id}/documents`,{cookie:agentA.cookie})).status,404,'documentos da empresa não aparecem fora da visão mine');
      assert.equal((await call('GET',`/api/documents/${companyDoc.data.id}`,{cookie:agentA.cookie})).status,404,'metadados da empresa não aparecem fora da visão mine');
      assert.equal((await call('GET',`/api/documents/${companyDoc.data.id}/content`,{cookie:agentA.cookie})).status,404,'conteúdo da empresa não é baixado fora da visão mine');
      assert.equal((await call('DELETE',`/api/documents/${companyDoc.data.id}`,{cookie:agentA.cookie})).status,404,'documento da empresa não é removido fora da visão mine');
    } finally { await call('DELETE',`/api/documents/${companyDoc.data.id}`,{cookie:master.cookie}); }

    // Interleaving determinístico durante a finalização: o trigger muda o gerente após INSERT;
    // a leitura de retorno deve detectar a perda de visibilidade e reverter a transação.
    const triggerFn=`qa_scope_race_${suffix}`;
    const raceName=`scope-race-${suffix}.pdf`;
    const raceDocCount=()=>sql(`SELECT count(*) FROM public.crm_documents WHERE organization_id=${q(master.me.org.id)} AND contact_id=${q(own.id)} AND original_name=${q(raceName)}`);
    const raceManager=()=>sql(`SELECT account_manager_id FROM public.contacts WHERE id=${q(own.id)}`);
    assert.equal(raceDocCount(),'0');
    sql(`CREATE FUNCTION public.${triggerFn}() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $qa$
      BEGIN
        IF NEW.owner_type='contact' AND NEW.contact_id=${q(own.id)} AND NEW.original_name=${q(raceName)} THEN
          UPDATE public.contacts SET account_manager_id=${q(rowB.id)} WHERE id=${q(own.id)};
        END IF;
        RETURN NEW;
      END
    $qa$;
    CREATE TRIGGER ${triggerFn} AFTER INSERT ON public.crm_documents FOR EACH ROW EXECUTE FUNCTION public.${triggerFn}();`);
    try {
      assert.equal(raceManager(),rowA.id,'contato começa visível para a visão mine');
      const raceBytes=Buffer.from('%PDF-1.4\n%synthetic scope finalization race\n%%EOF\n');
      const racedUpload=await call('POST',`/api/contacts/${own.id}/documents`,{cookie:agentA.cookie,headers:{'content-type':'application/octet-stream','x-file-name':encodeURIComponent(raceName),'x-document-type-id':docTypes.data.items[0].id},rawBody:raceBytes});
      assert.equal(racedUpload.status,404,racedUpload.raw);
      assert.equal(raceDocCount(),'0','documento e troca de gerente são revertidos quando a leitura final perde escopo');
      assert.equal(raceManager(),rowA.id,'a mutação sintética de escopo é revertida com a transação');
    } finally {
      sql(`DROP TRIGGER IF EXISTS ${triggerFn} ON public.crm_documents; DROP FUNCTION IF EXISTS public.${triggerFn}();`);
    }

    // Concorrência real: o upload mantém o lock do proprietário durante a finalização;
    // uma troca de gerente iniciada durante a gravação só pode confirmar depois do 201.
    const docLockFn=`qa_doc_scope_lock_${suffix}`;
    const docLockName=`doc-scope-lock-${suffix}.pdf`;
    const docLockApp=`qa_doc_scope_${suffix}`;
    const docLockTypes=await call('GET','/api/document-types?ownerType=contact',{cookie:master.cookie});
    assert.equal(docLockTypes.status,200,docLockTypes.raw);
    let docLockUploadId=null,docLockRequest=null,managerUpdate=null,managerUpdateExit=null;
    sql(`CREATE FUNCTION public.${docLockFn}() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $qa$
      BEGIN
        IF NEW.owner_type='contact' AND NEW.contact_id=${q(own.id)} AND NEW.original_name=${q(docLockName)} THEN
          PERFORM set_config('application_name',${q(docLockApp)},true);
          PERFORM pg_sleep(2);
        END IF;
        RETURN NEW;
      END
    $qa$;
    CREATE TRIGGER ${docLockFn} AFTER INSERT ON public.crm_documents FOR EACH ROW EXECUTE FUNCTION public.${docLockFn}();`);
    try {
      docLockRequest=call('POST',`/api/contacts/${own.id}/documents`,{cookie:agentA.cookie,headers:{'content-type':'application/octet-stream','x-file-name':encodeURIComponent(docLockName),'x-document-type-id':docLockTypes.data.items[0].id},rawBody:Buffer.from('%PDF-1.4\n%synthetic concurrent document\n%%EOF\n')});
      const triggerDeadline=Date.now()+10_000;
      while(sql(`SELECT count(*) FROM pg_stat_activity WHERE application_name=${q(docLockApp)} AND state='active'`)==='0'&&Date.now()<triggerDeadline) await new Promise(resolve=>setTimeout(resolve,20));
      assert.equal(sql(`SELECT count(*) FROM pg_stat_activity WHERE application_name=${q(docLockApp)} AND state='active'`),'1','upload alcança a finalização e mantém a transação aberta');
      const managerUpdateApp=`qa_doc_update_${suffix}`;
      managerUpdate=spawn('docker',['exec','-i','-e',`PGAPPNAME=${managerUpdateApp}`,DB,'psql','-qAt','-v','ON_ERROR_STOP=1','-U','postgres','-d','doctorsale'],{stdio:['pipe','pipe','pipe']});
      managerUpdateExit=new Promise((resolve,reject)=>{
        let stderr='';managerUpdate.stderr.setEncoding('utf8');managerUpdate.stderr.on('data',chunk=>{stderr+=chunk;});
        managerUpdate.once('error',reject);
        managerUpdate.once('exit',(code,signal)=>code===0?resolve({code,signal}):reject(new Error(`psql concorrente do documento falhou (${code??signal}): ${stderr}`)));
      });
      managerUpdateExit.catch(()=>undefined);
      managerUpdate.stdin.end(`UPDATE public.contacts SET account_manager_id=${q(rowB.id)} WHERE organization_id=${q(master.me.org.id)} AND id=${q(own.id)};\n`);
      const blockedDeadline=Date.now()+10_000;
      while(sql(`SELECT count(*) FROM pg_stat_activity WHERE application_name=${q(managerUpdateApp)} AND state='active' AND wait_event_type='Lock'`)==='0'&&Date.now()<blockedDeadline) await new Promise(resolve=>setTimeout(resolve,20));
      assert.equal(sql(`SELECT count(*) FROM pg_stat_activity WHERE application_name=${q(managerUpdateApp)} AND state='active' AND wait_event_type='Lock'`),'1','a mudança de gerente espera pelo lock do proprietário');
      const completedUpload=await docLockRequest;
      assert.equal(completedUpload.status,201,completedUpload.raw);
      docLockUploadId=completedUpload.data.id;
      await managerUpdateExit;
      assert.equal(sql(`SELECT account_manager_id FROM public.contacts WHERE organization_id=${q(master.me.org.id)} AND id=${q(own.id)}`),rowB.id,'mudança concorrente confirma depois do upload');
    } finally {
      if(managerUpdate?.exitCode===null) managerUpdate.kill('SIGTERM');
      await managerUpdateExit?.catch(()=>undefined);
      await docLockRequest?.catch(()=>undefined);
      if(docLockUploadId) await call('DELETE',`/api/documents/${docLockUploadId}`,{cookie:master.cookie});
      sql(`UPDATE public.contacts SET account_manager_id=${q(rowA.id)} WHERE organization_id=${q(master.me.org.id)} AND id=${q(own.id)}; DROP TRIGGER IF EXISTS ${docLockFn} ON public.crm_documents; DROP FUNCTION IF EXISTS public.${docLockFn}();`);
    }

    assert.equal((await call('PUT',`/api/contacts/${peer.id}/professional-tags`,{cookie:agentA.cookie,body:{tagIds:[professionalTag.id]}})).status,404,'tag profissional não pode ser aplicada fora da visão mine');
    assert.equal((await call('PUT',`/api/contacts/${peer.id}/tags`,{cookie:agentA.cookie,body:{tagIds:[contactTag.id]}})).status,404,'tag de contato não pode ser aplicada fora da visão mine');
    assert.equal((await assign(profileMine)).status,200);
    assert.equal((await call('GET',`/api/contacts/${peer.id}/timeline`,{cookie:agentA.cookie})).status,404,'timeline não revela contatos fora da visão mine');
    for (const route of ['status-history','change-history','first-contact-history','marketing-consent/history']) {
      assert.equal((await call('GET',`/api/contacts/${peer.id}/${route}`,{cookie:agentA.cookie})).status,404,`${route} não revela contato fora da visão mine`);
    }
    assert.equal((await call('GET',`/api/companies/${company.data.id}`,{cookie:agentA.cookie})).status,404,'detalhe não revela empresa fora da visão mine');
    assert.equal((await call('GET',`/api/companies/${company.data.id}/contacts`,{cookie:agentA.cookie})).status,404,'contatos vinculados não revelam empresa fora da visão mine');
    assert.equal((await call('GET',`/api/companies/${company.data.id}/timeline`,{cookie:agentA.cookie})).status,404,'timeline não revela empresa fora da visão mine');
    assert.equal((await call('PATCH',`/api/companies/${company.data.id}`,{cookie:agentA.cookie,body:{name:`PERM04 tentativa bloqueada ${suffix}`}})).status,404,'edição não alcança empresa fora da visão mine');
    const unknownCompanyPatch=await call('PATCH',`/api/companies/${company.data.id}`,{cookie:agentA.cookie,body:{unrecognizedField:true}});
    assert.equal(unknownCompanyPatch.status,404,'payload sem campos reconhecidos não lê empresa fora do escopo');
    assert.equal(unknownCompanyPatch.raw.includes(company.data.name),false,'resposta não contém nome da empresa oculta');
    assert.equal((await call('DELETE',`/api/companies/${company.data.id}`,{cookie:agentA.cookie})).status,404,'exclusão não alcança empresa fora da visão mine');
    assert.equal((await call('GET',`/api/companies/${company.data.id}`,{cookie:master.cookie})).status,200,'empresa permanece intacta após operações sem escopo');
    assert.equal((await call('GET',`/api/contacts/${unassigned.id}`,{cookie:agentA.cookie})).status,404);
    assert.equal((await call('GET',`/api/contacts/${foreign.data.id}`,{cookie:agentA.cookie})).status,404);
    assert.equal((await call('GET',`/api/companies/${company.data.id}`,{cookie:agentA.cookie})).status,404);
    assert.equal((await call('GET',`/api/flows?companyId=${company.data.id}`,{cookie:agentA.cookie})).status,404,'companyId não revela Flows ligados a empresa fora da visão mine');
    const exportResponse=await fetch(`${process.env.BASE_URL}/api/contacts/export.csv`,{
      method:'POST',headers:{cookie:agentA.cookie,origin:process.env.BASE_URL,'sec-fetch-site':'same-origin','content-type':'application/json'},body:JSON.stringify({search:'PERM04'}),
    });
    assert.equal(exportResponse.status,200);
    const exported=await exportResponse.text();
    assert.ok(exported.includes(own.fullName),'exportação inclui contato dentro do escopo mine');
    assert.ok(!exported.includes(peer.fullName),'exportação não inclui contato de outro gerente');
    assert.equal((await call('POST','/api/contacts/bulk',{cookie:agentA.cookie,body:{contactIds:[peer.id],action:'assign_manager',accountManagerId:agentA.me.user.id}})).status,404,'ação em lote não altera contato fora do escopo mine');
    assert.equal((await call('POST','/api/contacts',{cookie:agentA.cookie,body:{
      fullName:`PERM04 vínculo oculto ${suffix}`,phone:syntheticPhone(),companyId:company.data.id,confirmSimilar:true,
    }})).status,404,'contato não pode ser associado a empresa fora da visão mine');
    const def=await call('POST','/api/flow-definitions',{cookie:master.cookie,body:{kind:'process',name:`PERM04 processo ${suffix}`}});
    assert.equal(def.status,201,def.raw);
    const stage=await call('POST',`/api/flow-definitions/${def.data.id}/stages`,{cookie:master.cookie,body:{name:'Início',percent:0,role:'open'}});
    assert.equal(stage.status,201,stage.raw);
    for(const [name,role] of [['Finalizado','finished'],['Perdido','lost'],['Cancelado','cancelled']]) {
      const r=await call('POST',`/api/flow-definitions/${def.data.id}/stages`,{cookie:master.cookie,body:{name,percent:100,role}});
      assert.equal(r.status,201,r.raw);
    }
    assert.equal((await call('PATCH',`/api/flow-definitions/${def.data.id}`,{cookie:master.cookie,body:{active:true}})).status,200);
    assert.equal((await call('POST','/api/flows',{cookie:agentA.cookie,body:{kind:'process',definitionId:def.data.id,title:`PERM04 flow oculto ${suffix}`,companyId:company.data.id}})).status,404,'Flow não pode ser criado vinculado a empresa fora da visão mine');
    const visibleFlow=await call('POST','/api/flows',{cookie:agentA.cookie,body:{kind:'process',definitionId:def.data.id,title:`PERM04 flow visível ${suffix}`,contactId:own.id}});
    assert.equal(visibleFlow.status,201,visibleFlow.raw);
    const blockedFlowEdit=await call('PATCH',`/api/flows/${visibleFlow.data.id}`,{cookie:agentA.cookie,body:{expectedVersion:visibleFlow.data.version,companyId:company.data.id}});
    assert.equal(blockedFlowEdit.status,403,'edição de Flow segue bloqueada enquanto flow.edit for proposta');
    assert.equal(blockedFlowEdit.data.error.code,'permission_unavailable');

    const profileGroup=await makeProfile('group');
    assert.equal((await assign(profileGroup,[...new Set([...original.groupIds,teamId])])).status,200);
    assert.ok((await search(agentA.cookie,peer.fullName)).data.items.some(x=>x.id===peer.id));
    assert.equal((await search(agentA.cookie,unassigned.fullName)).data.items.length,0);
    assert.equal((await call('GET',`/api/contacts/${linked.id}`,{cookie:agentA.cookie})).status,200);
    assert.equal((await call('GET',`/api/companies/${company.data.id}`,{cookie:agentA.cookie})).status,200);
    assert.equal((await call('GET',`/api/companies/${company.data.id}/timeline`,{cookie:agentA.cookie})).status,200,'timeline da empresa dentro de Equipe é acessível');
    assert.equal((await call('GET',`/api/flows?companyId=${company.data.id}`,{cookie:agentA.cookie})).status,200,'empresa do grupo pode ser usada como filtro');
    const visibleLinked=await call('GET',`/api/companies/${company.data.id}/contacts`,{cookie:agentA.cookie});
    assert.equal(visibleLinked.status,200,visibleLinked.raw);
    assert.ok(visibleLinked.data.items.some(x=>x.id===linked.id));
    assert.equal((await call('PUT',`/api/access/groups/${teamId}`,{cookie:master.cookie,body:{
      name:`Equipe PERM04 ${suffix}`,isEquipe:false,active:true,memberIds:[rowA.id,rowB.id],channelIds:[],queueIds:[],
    }})).status,200);
    assert.equal((await call('GET',`/api/contacts/${peer.id}`,{cookie:agentA.cookie})).status,404);
    assert.equal((await call('GET',`/api/companies/${company.data.id}`,{cookie:agentA.cookie})).status,404);
    assert.equal((await call('GET',`/api/flows?companyId=${company.data.id}`,{cookie:agentA.cookie})).status,404,'empresa fora de Equipe não revela Flows');
    assert.equal((await call('PUT',`/api/access/groups/${teamId}`,{cookie:master.cookie,body:{
      name:`Equipe PERM04 ${suffix}`,isEquipe:true,active:false,memberIds:[rowA.id,rowB.id],channelIds:[],queueIds:[],
    }})).status,200);
    assert.equal((await call('GET',`/api/contacts/${peer.id}`,{cookie:agentA.cookie})).status,404);
    assert.equal((await call('PUT',`/api/access/groups/${teamId}`,{cookie:master.cookie,body:{
      name:`Equipe PERM04 ${suffix}`,isEquipe:true,active:true,memberIds:[rowA.id,rowB.id],channelIds:[],queueIds:[],
    }})).status,200);

    const profileAll=await makeProfile('all');
    assert.equal((await assign(profileAll)).status,200);
    for(const contact of [own,peer,unassigned]) assert.ok((await search(agentA.cookie,contact.fullName)).data.items.some(x=>x.id===contact.id));
    assert.equal((await call('GET',`/api/contacts/${foreign.data.id}`,{cookie:agentA.cookie})).status,404);
    assert.equal((await call('GET',`/api/companies/${company.data.id}`,{cookie:agentA.cookie})).status,200);
    assert.equal((await call('GET',`/api/flows?companyId=${company.data.id}`,{cookie:agentA.cookie})).status,200,'visão all permite filtrar por empresa');

    const profileNone=await makeProfile('none');
    assert.equal((await assign(profileNone)).status,200);
    assert.equal((await search(agentA.cookie,own.fullName)).data.items.length,0);
    assert.equal((await call('GET',`/api/contacts/${own.id}`,{cookie:agentA.cookie})).status,404);
    assert.equal((await call('GET',`/api/contacts/${own.id}/history`,{cookie:agentA.cookie})).status,404,'visão none não pode consultar histórico de conversas');
    assert.equal((await call('GET',`/api/contacts/${own.id}/history?q=synthetic`,{cookie:agentA.cookie})).status,404,'visão none não pode buscar mensagens');
    assert.equal((await call('GET',`/api/contacts/${own.id}/timeline`,{cookie:agentA.cookie})).status,404,'visão none não pode consultar histórico');
    for (const route of ['status-history','change-history','first-contact-history','marketing-consent/history']) {
      assert.equal((await call('GET',`/api/contacts/${own.id}/${route}`,{cookie:agentA.cookie})).status,404,`visão none não pode consultar ${route}`);
    }
    assert.equal((await call('GET',`/api/companies/${company.data.id}`,{cookie:agentA.cookie})).status,404);
    assert.equal((await call('GET',`/api/flows?companyId=${company.data.id}`,{cookie:agentA.cookie})).status,404,'visão none bloqueia filtro de Flows por empresa');
  } finally {
    await assign(original.profileId,original.groupIds).catch(()=>undefined);
    if(professionalTag) await call('PUT',`/api/settings/tags/${professionalTag.id}`,{cookie:master.cookie,body:{name:professionalTag.name,color:professionalTag.color,active:false}}).catch(()=>undefined);
    if(contactTag) await call('PUT',`/api/settings/tags/${contactTag.id}`,{cookie:master.cookie,body:{name:contactTag.name,color:contactTag.color,active:false}}).catch(()=>undefined);
    for(const gid of createdGroups) await call('PUT',`/api/access/groups/${gid}`,{cookie:master.cookie,body:{
      name:`Equipe PERM04 ${suffix}`,isEquipe:false,active:false,memberIds:[],channelIds:[],queueIds:[],
    }}).catch(()=>undefined);
    for(const pid of createdProfiles) await call('DELETE',`/api/access/profiles/${pid}`,{cookie:master.cookie}).catch(()=>undefined);
  }
});
