/** CONV-36 / D-38: manual conversation tags, Master-only default and tenant-safe atomic writes. */
import { randomBytes } from 'node:crypto';
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { Writable } from 'node:stream';
import pg from 'pg';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.js';
import type { AppConfig } from '../src/config.js';
import { latestMigrationVersion } from '../src/migrations.js';
import { hashPassword } from '../src/security.js';
import { PERMISSIONS } from '../src/permissions.js';

const PASSWORD = `senha-${randomBytes(12).toString('hex')}`;
const cfg: AppConfig = {
  env:'development',port:3000,publicOrigin:'http://127.0.0.1:18093',cookieSecure:false,sessionTtlHours:8,
  simulatedChannel:false,loginThrottleKey:Buffer.alloc(32,11),
  db:{host:'db',port:5432,database:'doctorsale',user:'postgres',password:'qa-only'},
};

describe('CONV-36 / D-38 · tags manuais da conversa (API + PostgreSQL)',
  {skip:!(process.env.DATABASE_URL&&process.env.DATABASE_APP_URL)&&'defina DATABASE_URL e DATABASE_APP_URL'},()=>{
    let app:FastifyInstance; let runtime:pg.Pool; let admin:pg.Pool; let appLogs='';
    let org='';let master='';let agent='';let grantor='';let agentProfile='';let grantorProfile='';let channel='';let queue='';let contact='';let openConversation='';let closedConversation='';let conversationTag='';let contactTag='';let grantorCookie='';
    const slug=`conv36-${Date.now().toString(36)}-${randomBytes(3).toString('hex')}`;
    const email=`master-${slug}@test.local`;const agentEmail=`agent-${slug}@test.local`;const grantorEmail=`grantor-${slug}@test.local`;
    let masterCookie='';let agentCookie='';

    async function login(userEmail:string){
      const r=await app.inject({method:'POST',url:'/api/auth/login',payload:{orgSlug:slug,email:userEmail,password:PASSWORD}});
      assert.equal(r.statusCode,200,`${r.body} ${appLogs}`);return r.cookies.find(c=>c.name==='ds_session')?.value??'';
    }
    async function request(cookie:string,method:string,url:string,payload?:unknown){
      return app.inject({method:method as any,url,cookies:{ds_session:cookie},payload:payload as any});
    }
    before(async()=>{
      admin=new pg.Pool({connectionString:process.env.DATABASE_URL});
      runtime=new pg.Pool({connectionString:process.env.DATABASE_APP_URL});
      app=await buildApp(cfg,runtime,latestMigrationVersion(),await hashPassword('senha-dummy-login'),new Writable({write(chunk,_e,cb){appLogs+=chunk.toString();cb();}}));
      org=(await admin.query(`INSERT INTO organizations(slug,name,org_type) VALUES($1,$2,'negocios') RETURNING id`,[slug,`Org sintética ${slug}`])).rows[0].id;
      await admin.query('SELECT public.access_create_default_profiles($1)',[org]);
      const masterProfile=(await admin.query('SELECT id FROM access_profiles WHERE organization_id=$1 AND is_master=true',[org])).rows[0].id;
      agentProfile=(await admin.query("SELECT id FROM access_profiles WHERE organization_id=$1 AND canonical_profile_kind='agent'",[org])).rows[0].id;
      const hash=await hashPassword(PASSWORD);
      master=(await admin.query(`INSERT INTO users(organization_id,email_norm,full_name,password_hash,role,profile_id,status)
        VALUES($1,$2,'Master Sintético',$3,'master',$4,'ativo') RETURNING id`,[org,email,hash,masterProfile])).rows[0].id;
      agent=(await admin.query(`INSERT INTO users(organization_id,email_norm,full_name,password_hash,role,profile_id,status)
        VALUES($1,$2,'Agente Sintético',$3,'agente',$4,'ativo') RETURNING id`,[org,agentEmail,hash,agentProfile])).rows[0].id;
      grantorProfile=(await admin.query(`INSERT INTO access_profiles(organization_id,name,conversation_view)
        VALUES($1,'Supervisor Sintético','all') RETURNING id`,[org])).rows[0].id;
      await admin.query(`INSERT INTO access_profile_permissions(organization_id,profile_id,permission)
        VALUES($1,$2,'access.manage'),($1,$2,'conv.view'),($1,$2,'conv.tag.apply')`,[org,grantorProfile]);
      grantor=(await admin.query(`INSERT INTO users(organization_id,email_norm,full_name,password_hash,role,profile_id,status)
        VALUES($1,$2,'Supervisor Sintético',$3,'agente',$4,'ativo') RETURNING id`,[org,grantorEmail,hash,grantorProfile])).rows[0].id;
      channel=(await admin.query("INSERT INTO channels(organization_id,name,kind) VALUES($1,'Canal Sintético','simulado') RETURNING id",[org])).rows[0].id;
      queue=(await admin.query("INSERT INTO queues(organization_id,channel_id,name,kind) VALUES($1,$2,'Entrada Sintética','entrada') RETURNING id",[org,channel])).rows[0].id;
      await admin.query('INSERT INTO user_channels(organization_id,user_id,channel_id) VALUES($1,$2,$3)',[org,agent,channel]);
      await admin.query('INSERT INTO user_queues(organization_id,user_id,queue_id) VALUES($1,$2,$3)',[org,agent,queue]);
      contact=(await admin.query(`INSERT INTO contacts(organization_id,full_name,phone_digits,email_norm,status,relationship,category)
        VALUES($1,'Contato Sintético','0097712345678',NULL,'Ativo','Cliente','Cliente') RETURNING id`,[org])).rows[0].id;
      openConversation=(await admin.query(`INSERT INTO conversations(organization_id,contact_id,channel_id,queue_id,status)
        VALUES($1,$2,$3,$4,'fila') RETURNING id`,[org,contact,channel,queue])).rows[0].id;
      closedConversation=(await admin.query(`INSERT INTO conversations(organization_id,contact_id,channel_id,queue_id,status,assigned_user_id,accepted_at,closed_at)
        VALUES($1,$2,$3,$4,'encerrada',$5,now(),now()) RETURNING id`,[org,contact,channel,queue,agent])).rows[0].id;
      conversationTag=(await admin.query(`INSERT INTO tags(organization_id,name,tag_type,color) VALUES($1,'Urgência Sintética','conversation','#F97316') RETURNING id`,[org])).rows[0].id;
      contactTag=(await admin.query(`INSERT INTO tags(organization_id,name,tag_type,color) VALUES($1,'Contato Sintético','contact','#0F766E') RETURNING id`,[org])).rows[0].id;
      masterCookie=await login(email);agentCookie=await login(agentEmail);grantorCookie=await login(grantorEmail);
    });

    after(async()=>{
      if(org){
        await admin.query('DELETE FROM sessions WHERE user_id=ANY($1::uuid[])',[ [master,agent,grantor].filter(Boolean) ]);
        await admin.query('DELETE FROM audit_events WHERE organization_id=$1',[org]);
        await admin.query('DELETE FROM conversation_events WHERE organization_id=$1',[org]);
        await admin.query('DELETE FROM conversation_tags WHERE organization_id=$1',[org]);
        await admin.query('DELETE FROM conversations WHERE organization_id=$1',[org]);
        await admin.query('DELETE FROM contacts WHERE organization_id=$1',[org]);
        await admin.query('DELETE FROM tags WHERE organization_id=$1',[org]);
        await admin.query('DELETE FROM user_channels WHERE organization_id=$1',[org]);
        await admin.query('DELETE FROM user_queues WHERE organization_id=$1',[org]);
        await admin.query('DELETE FROM queues WHERE organization_id=$1',[org]);
        await admin.query('DELETE FROM channels WHERE organization_id=$1',[org]);
        await admin.query('DELETE FROM access_profile_permissions WHERE organization_id=$1',[org]);
        await admin.query('DELETE FROM users WHERE organization_id=$1',[org]);
        await admin.query('DELETE FROM access_profile_permissions WHERE profile_id=$1',[grantorProfile]);
        await admin.query('DELETE FROM access_profiles WHERE id=$1',[grantorProfile]);
        await admin.query('DELETE FROM access_profiles WHERE organization_id=$1',[org]);
        await admin.query('DELETE FROM organizations WHERE id=$1',[org]);
      }
      await app?.close();await runtime?.end();await admin?.end();
    });

    it('concede a chave ao Master por padrão, nega o agente e protege tipo, versão, estado e auditoria',async()=>{
      assert.ok(PERMISSIONS.includes('conv.tag.apply'));
      const masterMe=await request(masterCookie,'GET','/api/me');
      const agentMe=await request(agentCookie,'GET','/api/me');
      assert.ok(masterMe.json().permissions.includes('conv.tag.apply'));
      assert.ok(!agentMe.json().permissions.includes('conv.tag.apply'));
      assert.equal((await request(agentCookie,'GET','/api/conversation-tags')).statusCode,200);
      assert.equal((await request(agentCookie,'PUT',`/api/conversations/${openConversation}/tags`,{tagIds:[conversationTag],expectedVersion:1})).statusCode,403);
      const grantDenied=await request(grantorCookie,'POST','/api/access/profiles',{name:'Perfil Sintético',conversationView:'none',contactView:'none',permissions:['conv.tag.apply']});
      assert.equal(grantDenied.statusCode,403,'não Master não pode conceder conv.tag.apply nem quando a possui');

      await admin.query(`INSERT INTO access_profile_permissions(organization_id,profile_id,permission) VALUES($1,$2,'conv.tag.apply')`,[org,agentProfile]);
      let r=await request(agentCookie,'PUT',`/api/conversations/${openConversation}/tags`,{tagIds:[conversationTag],expectedVersion:1});
      assert.equal(r.statusCode,200,r.body);assert.equal(r.json().version,2);assert.equal(r.json().tags[0].id,conversationTag);
      assert.equal(Number((await admin.query('SELECT count(*)::int AS n FROM conversation_tags WHERE conversation_id=$1',[openConversation])).rows[0].n),1);
      assert.equal(Number((await admin.query("SELECT count(*)::int AS n FROM conversation_events WHERE conversation_id=$1 AND kind='tags_atualizadas'",[openConversation])).rows[0].n),1);
      const audit=(await admin.query("SELECT detail FROM audit_events WHERE object_id=$1 AND action='conversation_tags_updated'",[openConversation])).rows[0].detail;
      assert.deepEqual(audit,{addedCount:1,removedCount:0});
      assert.equal((await request(agentCookie,'GET',`/api/conversations?view=entrada&tagId=${conversationTag}`)).json().items[0].id,openConversation);

      assert.equal((await request(agentCookie,'PUT',`/api/conversations/${openConversation}/tags`,{tagIds:[],expectedVersion:1})).statusCode,409);
      assert.equal((await request(agentCookie,'PUT',`/api/conversations/${openConversation}/tags`,{tagIds:[contactTag],expectedVersion:2})).statusCode,400);
      assert.equal((await request(agentCookie,'PUT',`/api/conversations/${closedConversation}/tags`,{tagIds:[conversationTag],expectedVersion:1})).statusCode,409);
      r=await request(agentCookie,'PUT',`/api/conversations/${openConversation}/tags`,{tagIds:[],expectedVersion:2});
      assert.equal(r.statusCode,200,r.body);assert.equal(r.json().version,3);assert.deepEqual(r.json().tags,[]);
      assert.equal(Number((await admin.query('SELECT count(*)::int AS n FROM conversation_tags WHERE conversation_id=$1',[openConversation])).rows[0].n),0);
    });
  });
