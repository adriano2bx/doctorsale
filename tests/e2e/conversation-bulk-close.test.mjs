// CONV-40 · teste HTTP autenticado e PostgreSQL descartável; somente a organização sintética clinica-demo.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { call, login, ORG_A, EMAIL, SEED_PASSWORD, queueId } from './helpers.mjs';

const BASE = process.env.BASE_URL;
const DB = process.env.DOCTORSALE_TEST_DB_CONTAINER;
const QA_PROJECT = process.env.DOCTORSALE_E2E_QA_PROJECT;
assert.ok(BASE && new URL(BASE).hostname === '127.0.0.1', 'BASE_URL deve apontar somente para loopback');
assert.ok(DB, 'DOCTORSALE_TEST_DB_CONTAINER precisa ser o PostgreSQL descartável');
assert.ok(QA_PROJECT && /^doctorsale-[a-z0-9-]+$/.test(QA_PROJECT),'projeto QA explícito obrigatório');
const inspectedDb = JSON.parse(execFileSync('docker',['inspect',DB],{encoding:'utf8'}))[0];
assert.equal(inspectedDb.State?.Running,true);
assert.equal(inspectedDb.Config?.Labels?.['com.docker.compose.project'],QA_PROJECT);
assert.equal(inspectedDb.Config?.Labels?.['com.docker.compose.service'],'db');
const ids = [randomUUID(), randomUUID()];
const contacts = [randomUUID(), randomUUID()];
const phones = [`00977${String(Math.floor(Math.random()*1e8)).padStart(8,'0')}`, `00977${String(Math.floor(Math.random()*1e8)).padStart(8,'0')}`];
let master;
let agent;
let orgId;
let queue;
let reasonId;
let grantorCookie;
const grantorProfile=randomUUID();
const grantorUser=randomUUID();
const grantorEmail=`grantor-${randomUUID().slice(0,8)}@clinica-demo.example.test`;

function sql(query) {
  return execFileSync('docker', ['exec','-i',DB,'psql','-v','ON_ERROR_STOP=1','-U','postgres','-d','doctorsale','-tAc',query], {encoding:'utf8'}).trim();
}
function q(value) { return `'${String(value).replaceAll("'", "''")}'`; }

before(async () => {
  master = await login(ORG_A, EMAIL.master);
  agent = await login(ORG_A, EMAIL.agenteA);
  orgId = master.me.org.id;
  assert.ok(master.me.permissions.includes('conv.close.bulk'), 'Master recebe conv.close.bulk');
  assert.ok(!agent.me.permissions.includes('conv.close.bulk'), 'Agente não recebe conv.close.bulk por padrão');
  const futureOrg=randomUUID();
  const futureMaster=randomUUID();
  const futureGrantOutput=sql(`BEGIN;
    INSERT INTO public.organizations(id,slug,name,org_type) VALUES(${q(futureOrg)},'future-${futureOrg.slice(0,8)}','Organização Sintética Futura','negocios');
    INSERT INTO public.access_profiles(id,organization_id,name,is_master) VALUES(${q(futureMaster)},${q(futureOrg)},'Master',true);
    SELECT count(*) FROM public.access_profile_permissions WHERE profile_id=${q(futureMaster)} AND permission='conv.close.bulk';
    ROLLBACK;`);
  const futureGrant=futureGrantOutput.split('\n').findLast((line)=>/^\d+$/.test(line));
  assert.equal(futureGrant,'1','novos perfis Master recebem conv.close.bulk pelo trigger da migration 0081');
  queue = queueId(master.me, 'Entrada');
  assert.ok(queue, 'fila Entrada disponível no escopo Master');
  const reasons = await call('GET','/api/close-reasons',{cookie:master.cookie});
  assert.equal(reasons.status,200);
  reasonId = reasons.data.items[0]?.id;
  assert.ok(reasonId,'motivo ativo de encerramento disponível');
  const channel = master.me.scope.queues.find((x)=>x.id===queue)?.channelId;
  assert.ok(channel,'canal da fila disponível');
  const grantorPerms=['access.manage','conv.view','conv.close.bulk'];
  const permsSql=grantorPerms.map((permission)=>`INSERT INTO public.access_profile_permissions(organization_id,profile_id,permission) VALUES(${q(orgId)},${q(grantorProfile)},${q(permission)});`).join('\n');
  sql(`BEGIN;
    INSERT INTO public.access_profiles(id,organization_id,name,conversation_view) VALUES(${q(grantorProfile)},${q(orgId)},'Supervisor Sintético CONV40','none');
    ${permsSql}
    INSERT INTO public.users(id,organization_id,email_norm,full_name,role,password_hash,profile_id,status)
    VALUES(${q(grantorUser)},${q(orgId)},${q(grantorEmail)},'Supervisor Sintético CONV40','agente',
      (SELECT password_hash FROM public.users WHERE organization_id=${q(orgId)} AND email_norm=${q(EMAIL.master)}),${q(grantorProfile)},'ativo');
    COMMIT;`);
  const grantorLogin=await call('POST','/api/auth/login',{body:{orgSlug:ORG_A,email:grantorEmail,password:SEED_PASSWORD}});
  assert.equal(grantorLogin.status,200,'grantor sintético com access.manage autentica');
  grantorCookie=grantorLogin.cookie;
  const grantorMe=await call('GET','/api/me',{cookie:grantorCookie});
  assert.ok(grantorMe.data.permissions.includes('conv.close.bulk'));
  assert.ok(grantorMe.data.permissions.includes('access.manage'));
  const statements = ids.map((id,i)=>`
    INSERT INTO public.contacts(id,organization_id,full_name,phone_digits,status,relationship,category)
    VALUES(${q(contacts[i])},${q(orgId)},'Contato Sintético CONV40 ${i+1}',${q(phones[i])},'Ativo','Cliente','Cliente');
    INSERT INTO public.conversations(id,organization_id,contact_id,channel_id,queue_id,status,version)
    VALUES(${q(id)},${q(orgId)},${q(contacts[i])},${q(channel)},${q(queue)},'fila',1);`).join('\n');
  sql(`BEGIN;\n${statements}\nCOMMIT;`);
});

after(() => {
  if (!orgId) return;
  sql(`BEGIN;
    DELETE FROM public.sessions WHERE user_id=${q(grantorUser)};
    DELETE FROM public.access_profile_permissions WHERE profile_id=${q(grantorProfile)};
    DELETE FROM public.users WHERE id=${q(grantorUser)} AND organization_id=${q(orgId)};
    DELETE FROM public.access_profiles WHERE id=${q(grantorProfile)} AND organization_id=${q(orgId)};
    DELETE FROM public.conversation_events WHERE conversation_id=ANY(ARRAY[${ids.map(q).join(',')}]::uuid[]);
    DELETE FROM public.audit_events WHERE object_type='conversation' AND object_id=ANY(ARRAY[${ids.map(q).join(',')}]::text[]);
    DELETE FROM public.conversations WHERE id=ANY(ARRAY[${ids.map(q).join(',')}]::uuid[]) AND organization_id=${q(orgId)};
    DELETE FROM public.contacts WHERE id=ANY(ARRAY[${contacts.map(q).join(',')}]::uuid[]) AND organization_id=${q(orgId)};
  COMMIT;`);
});

test('CONV-40 · recusa sem permissão e não altera nada se um ID está fora da fila/escopo', async () => {
  const denied = await call('POST','/api/conversations/close-bulk',{cookie:agent.cookie,body:{queueId:queue,reasonId,items:[{id:ids[0],version:1}]}});
  assert.equal(denied.status,403);
  const targetedGrant=await call('POST','/api/access/profiles',{cookie:grantorCookie,body:{name:'Perfil Sintético Não Concede Bulk',active:true,conversationView:'none',contactView:'none',permissions:['conv.close.bulk']}});
  assert.equal(targetedGrant.status,403,'mesmo o perfil não Master com access.manage e conv.close.bulk não pode redistribuir a chave');
  const partial = await call('POST','/api/conversations/close-bulk',{cookie:master.cookie,body:{queueId:queue,reasonId,items:[{id:ids[0],version:1},{id:randomUUID(),version:1}]}});
  assert.equal(partial.status,404);
  const wrongQueue=queueId(master.me,'Retorno Restrito');
  assert.ok(wrongQueue,'segunda fila sintética disponível');
  const crossQueue=await call('POST','/api/conversations/close-bulk',{cookie:master.cookie,body:{queueId:wrongQueue,reasonId,items:[{id:ids[0],version:1}]}});
  assert.equal(crossQueue.status,404,'a conversa de outra fila não é revelada nem encerrada');
  const stale=await call('POST','/api/conversations/close-bulk',{cookie:master.cookie,body:{queueId:queue,reasonId,items:[{id:ids[0],version:2},{id:ids[1],version:1}]}});
  assert.equal(stale.status,409,'a versão divergente recusa a transação inteira');
  assert.equal(sql(`SELECT count(*) FROM public.conversations WHERE id=ANY(ARRAY[${ids.map(q).join(',')}]::uuid[]) AND status='fila' AND version=1`),'2','nenhum item pode fechar parcialmente');
});

test('CONV-40 · recusa texto não vazio sem envio, e fecha atomicamente com timeline/auditoria individual', async () => {
  const unsupported = await call('POST','/api/conversations/close-bulk',{cookie:master.cookie,body:{queueId:queue,reasonId,items:[{id:ids[0],version:1}],message:'Mensagem sintética'}});
  assert.equal(unsupported.status,409);
  assert.equal(unsupported.data?.error?.code,'provider_unavailable');
  assert.equal(sql(`SELECT count(*) FROM public.conversations WHERE id=ANY(ARRAY[${ids.map(q).join(',')}]::uuid[]) AND status='fila'`),'2');

  const result = await call('POST','/api/conversations/close-bulk',{cookie:master.cookie,body:{queueId:queue,reasonId,items:ids.map(id=>({id,version:1}))}});
  assert.equal(result.status,200, result.raw);
  assert.equal(result.data.count,2);
  assert.equal(result.data.messageSent,false);
  assert.equal(sql(`SELECT count(*) FROM public.conversations WHERE id=ANY(ARRAY[${ids.map(q).join(',')}]::uuid[]) AND status='encerrada' AND version=2`),'2');
  assert.equal(sql(`SELECT count(*) FROM public.conversation_events WHERE conversation_id=ANY(ARRAY[${ids.map(q).join(',')}]::uuid[]) AND kind='encerrada'`),'2');
  assert.equal(sql(`SELECT count(*) FROM public.audit_events WHERE object_type='conversation' AND action='conversation_closed_bulk' AND object_id=ANY(ARRAY[${ids.map(q).join(',')}]::text[])`),'2');
});
