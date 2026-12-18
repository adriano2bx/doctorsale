// CONV-36 / D-38 · API autenticada e banco QA efêmero; fixtures sintéticas apagadas no finally.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { call, login, ORG_A, ORG_B, EMAIL } from './helpers.mjs';

const BASE=process.env.BASE_URL,DB=process.env.DOCTORSALE_TEST_DB_CONTAINER,QA_PROJECT=process.env.DOCTORSALE_E2E_QA_PROJECT;
assert.ok(BASE&&new URL(BASE).hostname==='127.0.0.1','BASE_URL deve apontar somente para loopback');
assert.ok(DB,'DOCTORSALE_TEST_DB_CONTAINER obrigatório');
assert.ok(QA_PROJECT&&/^doctorsale-[a-z0-9-]+$/.test(QA_PROJECT),'projeto QA explícito obrigatório');
const inspected=JSON.parse(execFileSync('docker',['inspect',DB],{encoding:'utf8'}))[0];
assert.equal(inspected.State?.Running,true);assert.equal(inspected.Config?.Labels?.['com.docker.compose.project'],QA_PROJECT);
assert.equal(inspected.Config?.Labels?.['com.docker.compose.service'],'db');
const ids={contact:randomUUID(),open:randomUUID(),closed:randomUUID(),tag:randomUUID(),contactTag:randomUUID()};
let master,agent,orgId,channelId,queueId,agentProfileBefore;
function q(v){return `'${String(v).replaceAll("'","''")}'`}
function sql(statement){return execFileSync('docker',['exec','-i',DB,'psql','-v','ON_ERROR_STOP=1','-U','postgres','-d','doctorsale','-tAc',statement],{encoding:'utf8'}).trim()}

before(async()=>{
  master=await login(ORG_A,EMAIL.master);agent=await login(ORG_A,EMAIL.agenteA);orgId=master.me.org.id;
  assert.ok(master.me.permissions.includes('conv.tag.apply'),'Master recebe conv.tag.apply');
  assert.ok(!agent.me.permissions.includes('conv.tag.apply'),'Agente não recebe conv.tag.apply por padrão');
  const futureOrg=randomUUID(),futureMaster=randomUUID();
  const out=sql(`BEGIN;INSERT INTO organizations(id,slug,name,org_type) VALUES(${q(futureOrg)},'future-${futureOrg.slice(0,8)}','Org Sintética Futura','negocios');
    INSERT INTO access_profiles(id,organization_id,name,is_master) VALUES(${q(futureMaster)},${q(futureOrg)},'Master',true);
    SELECT count(*) FROM access_profile_permissions WHERE profile_id=${q(futureMaster)} AND permission='conv.tag.apply';ROLLBACK;`);
  assert.equal(out.split('\n').findLast((line)=>/^\d+$/.test(line)),'1','novo perfil Master recebe a permissão automaticamente');
  queueId=master.me.scope.queues.find((q)=>q.name==='Entrada')?.id;
  channelId=master.me.scope.queues.find((q)=>q.id===queueId)?.channelId;
  assert.ok(queueId&&channelId,'fila sintética seed disponível');
  const profiles=await call('GET','/api/access/profiles',{cookie:master.cookie});
  assert.equal(profiles.status,200,profiles.raw);
  agentProfileBefore=profiles.data.items.find((p)=>p.id===agent.me.user.profile.id);
  assert.ok(agentProfileBefore&&!agentProfileBefore.isMaster,'perfil do agente QA encontrado');
  const create=`BEGIN;
    INSERT INTO contacts(id,organization_id,full_name,phone_digits,status,relationship,category)
      VALUES(${q(ids.contact)},${q(orgId)},'Contato Sintético CONV36','0097700012345','Ativo','Cliente','Cliente');
    INSERT INTO conversations(id,organization_id,contact_id,channel_id,queue_id,status,version)
      VALUES(${q(ids.open)},${q(orgId)},${q(ids.contact)},${q(channelId)},${q(queueId)},'fila',1);
    INSERT INTO conversations(id,organization_id,contact_id,channel_id,queue_id,status,assigned_user_id,accepted_at,closed_at)
      VALUES(${q(ids.closed)},${q(orgId)},${q(ids.contact)},${q(channelId)},${q(queueId)},'encerrada',${q(master.me.user.id)},now(),now());
    INSERT INTO tags(id,organization_id,name,tag_type,color) VALUES(${q(ids.tag)},${q(orgId)},'Tag Sintética CONV36','conversation','#F97316');
    INSERT INTO tags(id,organization_id,name,tag_type,color) VALUES(${q(ids.contactTag)},${q(orgId)},'Tag Contato Sintética CONV36','contact','#0F766E');
    COMMIT;`;
  sql(create);
});

after(async()=>{
  if(!orgId)return;
  if(agentProfileBefore){
    const restored=await call('PUT',`/api/access/profiles/${agentProfileBefore.id}`,{cookie:master.cookie,body:{
      name:agentProfileBefore.name,conversationView:agentProfileBefore.conversationView,contactView:agentProfileBefore.contactView,
      active:agentProfileBefore.active,permissions:agentProfileBefore.permissions,
    }});
    assert.equal(restored.status,200,`restauração do perfil sintético falhou: ${restored.status}`);
  }
  sql(`BEGIN;
    DELETE FROM conversation_tags WHERE conversation_id=ANY(ARRAY[${q(ids.open)},${q(ids.closed)}]::uuid[]);
    DELETE FROM conversation_events WHERE conversation_id=ANY(ARRAY[${q(ids.open)},${q(ids.closed)}]::uuid[]);
    DELETE FROM audit_events WHERE object_type='conversation' AND object_id IN (${q(ids.open)},${q(ids.closed)});
    DELETE FROM conversations WHERE id IN (${q(ids.open)},${q(ids.closed)});
    DELETE FROM contacts WHERE id=${q(ids.contact)};
    DELETE FROM tags WHERE id IN (${q(ids.tag)},${q(ids.contactTag)});
    COMMIT;`);
});

test('CONV-36 API · permissão Master-only, visibilidade, tipo, versão, filtro e estado fechado',async()=>{
  const listed=await call('GET','/api/conversation-tags',{cookie:agent.cookie});
  assert.equal(listed.status,200);assert.ok(listed.data.items.some((tag)=>tag.id===ids.tag));
  let r=await call('PUT',`/api/conversations/${ids.open}/tags`,{cookie:agent.cookie,body:{tagIds:[ids.tag],expectedVersion:1}});
  assert.equal(r.status,403);
  const forbiddenGrant=await call('POST','/api/access/profiles',{cookie:agent.cookie,body:{
    name:`Perfil Sintético CONV36 ${Date.now()}`,conversationView:'none',contactView:'none',active:true,permissions:['conv.tag.apply'],
  }});
  assert.equal(forbiddenGrant.status,403,'não Master não concede a permissão');
  const granted=await call('PUT',`/api/access/profiles/${agentProfileBefore.id}`,{cookie:master.cookie,body:{
    name:agentProfileBefore.name,conversationView:agentProfileBefore.conversationView,contactView:agentProfileBefore.contactView,
    active:agentProfileBefore.active,permissions:[...new Set([...agentProfileBefore.permissions,'conv.tag.apply'])],
  }});
  assert.equal(granted.status,200,granted.raw);
  const agentMe=await call('GET','/api/me',{cookie:agent.cookie});
  assert.equal(agentMe.status,200);assert.ok(agentMe.data.permissions.includes('conv.tag.apply'),'sessão recebe permissão concedida por Master');
  r=await call('PUT',`/api/conversations/${ids.open}/tags`,{cookie:agent.cookie,body:{tagIds:[ids.tag],expectedVersion:1}});
  assert.equal(r.status,200,r.raw);assert.equal(r.data.version,2);assert.deepEqual(r.data.tags.map((x)=>x.id),[ids.tag]);
  const auditByAgent=sql(`SELECT detail::text FROM audit_events WHERE action='conversation_tags_updated' AND object_id=${q(ids.open)} ORDER BY id LIMIT 1`);
  assert.ok(auditByAgent.includes('addedCount')&&!auditByAgent.includes('Tag Sintética'),'auditoria guarda contagens, não nomes de tags');
  const filtered=await call('GET',`/api/conversations?view=entrada&tagId=${ids.tag}`,{cookie:agent.cookie});
  assert.equal(filtered.status,200);assert.deepEqual(filtered.data.items.map((x)=>x.id),[ids.open]);
  assert.equal((await call('PUT',`/api/conversations/${ids.open}/tags`,{cookie:agent.cookie,body:{tagIds:[],expectedVersion:1}})).status,409);
  assert.equal((await call('GET',`/api/conversations/${ids.open}`,{cookie:agent.cookie})).data.tags[0].id,ids.tag);
  assert.equal((await call('PUT',`/api/conversations/${ids.open}/tags`,{cookie:master.cookie,body:{tagIds:[ids.contactTag],expectedVersion:2}})).status,400);
  assert.equal((await call('PUT',`/api/conversations/${ids.closed}/tags`,{cookie:master.cookie,body:{tagIds:[ids.tag],expectedVersion:1}})).status,409);
  r=await call('PUT',`/api/conversations/${ids.open}/tags`,{cookie:agent.cookie,body:{tagIds:[],expectedVersion:2}});
  assert.equal(r.status,200,r.raw);assert.equal(r.data.version,3);assert.deepEqual(r.data.tags,[]);
});
