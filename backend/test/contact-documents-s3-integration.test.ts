/** CTT-22: compensation after private S3 upload failures, on PostgreSQL with only the object store doubled. */
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { Writable } from 'node:stream';
import pg from 'pg';
import { buildApp } from '../src/app.js';
import type { AppConfig } from '../src/config.js';
import { hashToken } from '../src/security.js';

const READY=Boolean(process.env.DATABASE_URL&&process.env.DATABASE_APP_URL);
const ORIGIN='http://127.0.0.1:18080';
const TAG=randomUUID().replaceAll('-','').slice(0,12);
const bytes=Buffer.from('%PDF-1.4\n%%EOF\n');
const quiet=()=>new Writable({write(_chunk,_encoding,callback){callback()}});

describe('CTT-22 · compensação de documentos S3 com PostgreSQL', {skip:!READY&&'requer DATABASE_URL e DATABASE_APP_URL em PostgreSQL descartável'},()=>{
  let admin:pg.Pool;
  let runtime:pg.Pool;
  let app:Awaited<ReturnType<typeof buildApp>>;
  let orgId:string;
  let userId:string;
  let profileId:string;
  let contactId:string;
  let documentTypeId:string;
  let token:string;
  const putKeys:string[]=[];
  const deletedKeys:string[]=[];
let behavior:'partial_put_failure'|'deactivate_type'|'success'='partial_put_failure';

  before(async()=>{
    admin=new pg.Pool({connectionString:process.env.DATABASE_URL});
    runtime=new pg.Pool({connectionString:process.env.DATABASE_APP_URL});
    orgId=(await admin.query<{id:string}>(
      `INSERT INTO public.organizations(slug,name,org_type) VALUES($1,$2,'negocios') RETURNING id`,
      [`ctt22-s3-${TAG}`,`Organização Sintética CTT22 ${TAG}`])).rows[0].id;
    await admin.query('SELECT public.access_create_default_profiles($1::uuid)',[orgId]);
    profileId=(await admin.query<{id:string}>(
      'SELECT id FROM public.access_profiles WHERE organization_id=$1 AND is_master',[orgId])).rows[0].id;
    userId=(await admin.query<{id:string}>(
      `INSERT INTO public.users(organization_id,email_norm,full_name,role,password_hash,profile_id)
       VALUES($1,$2,$3,'master','not-a-real-password-hash',$4) RETURNING id`,
      [orgId,`ctt22+s3-${TAG}@example.invalid`,`Master sintético CTT22 ${TAG}`,profileId])).rows[0].id;
    contactId=(await admin.query<{id:string}>(
      `INSERT INTO public.contacts(organization_id,full_name,phone_digits,status,relationship,category)
       VALUES($1,$2,$3,'Ativo','Cliente potencial','Contato Frio') RETURNING id`,
      [orgId,`Contato sintético CTT22 ${TAG}`,`9${Date.now().toString().slice(-10)}`])).rows[0].id;
    documentTypeId=(await admin.query<{id:string}>(
      `SELECT id FROM public.document_types WHERE organization_id=$1 AND owner_type='contact' AND active ORDER BY id LIMIT 1`,[orgId])).rows[0].id;
    token=randomBytes(32).toString('base64url');
    await admin.query(
      `INSERT INTO public.sessions(organization_id,user_id,token_hash,expires_at) VALUES($1,$2,$3,now()+interval '1 hour')`,
      [orgId,userId,hashToken(token)]);

    const appUrl=new URL(process.env.DATABASE_APP_URL!);
    const cfg:AppConfig={
      env:'development',port:3000,publicOrigin:ORIGIN,cookieSecure:false,sessionTtlHours:8,
      simulatedChannel:false,privateObjectStorage:null,malwareScanner:null,loginThrottleKey:randomBytes(32),
      db:{host:appUrl.hostname,port:Number(appUrl.port||5432),database:appUrl.pathname.slice(1),
        user:decodeURIComponent(appUrl.username),password:decodeURIComponent(appUrl.password)},
    };
    app=buildApp(cfg,runtime,'x','unused synthetic secret',quiet(),{
      objectStore:{
        async put(key){
          putKeys.push(key);
          if(behavior==='partial_put_failure')throw new Error('synthetic partial S3 write');
          if(behavior==='deactivate_type')await admin.query('UPDATE public.document_types SET active=false WHERE id=$1',[documentTypeId]);
        },
        async get(){return bytes},
        async delete(key){deletedKeys.push(key)},
      },
      malwareScanner:{async scan(){}},
    });
    await app.ready();
  });

  after(async()=>{
    await app?.close();
    if(admin&&orgId){
      await admin.query('DELETE FROM public.audit_events WHERE organization_id=$1',[orgId]);
      await admin.query('DELETE FROM public.sessions WHERE organization_id=$1',[orgId]);
      await admin.query('DELETE FROM public.contacts WHERE organization_id=$1',[orgId]);
      await admin.query('DELETE FROM public.users WHERE organization_id=$1',[orgId]);
      await admin.query('DELETE FROM public.access_profile_permissions WHERE organization_id=$1',[orgId]);
      await admin.query('DELETE FROM public.access_profiles WHERE organization_id=$1',[orgId]);
      await admin.query('DELETE FROM public.organizations WHERE id=$1',[orgId]);
    }
    await admin?.end();
    await runtime?.end();
  });

  const upload=()=>app.inject({
    method:'POST',url:`/api/contacts/${contactId}/documents`,
    headers:{cookie:`ds_session=${token}`,origin:ORIGIN,'sec-fetch-site':'same-origin',
      'content-type':'application/octet-stream','x-file-name':'synthetic.pdf','x-document-type-id':documentTypeId},
    payload:bytes,
  });

  const waitForDeletion=async(key:string)=>{
    const deadline=Date.now()+15_000;
    while(Date.now()<deadline){
      if(deletedKeys.includes(key)){
        const queued=await admin.query(
          'SELECT 1 FROM public.private_object_deletion_queue WHERE organization_id=$1 AND object_key=$2',[orgId,key]);
        if(queued.rowCount===0)return;
      }
      await new Promise(resolve=>setTimeout(resolve,50));
    }
    assert.ok(deletedKeys.includes(key),'worker should delete the queued synthetic object');
    assert.equal((await admin.query(
      'SELECT 1 FROM public.private_object_deletion_queue WHERE organization_id=$1 AND object_key=$2',[orgId,key])).rowCount,0,
      'worker should remove the completed queue item');
  };

  it('enfileira e apaga objeto parcial após falha do provider put',async()=>{
    behavior='partial_put_failure';
    const deletedBefore=deletedKeys.length;
    const response=await upload();
    assert.equal(response.statusCode,503,response.body);
    const queued=(await admin.query<{object_key:string}>(
      'SELECT object_key FROM public.private_object_deletion_queue WHERE organization_id=$1 ORDER BY queued_at DESC LIMIT 1',[orgId])).rows[0];
    const objectKey=queued?.object_key??deletedKeys.at(-1);
    assert.ok(objectKey,'compensação deve persistir ou já ter sido processada pelo worker');
    assert.equal(objectKey,putKeys.at(-1),'a fila contém a chave criada por esta requisição');
    assert.match(objectKey,/^[a-f0-9]{32}$/);
    assert.equal((await admin.query('SELECT 1 FROM public.crm_documents WHERE organization_id=$1 AND storage_status=\'pending\'',[orgId])).rowCount,0);
    await waitForDeletion(objectKey);
    assert.ok(deletedKeys.length>deletedBefore);
    assert.equal((await admin.query('SELECT 1 FROM public.private_object_deletion_queue WHERE organization_id=$1 AND object_key=$2',[orgId,objectKey])).rowCount,0);
  });

  it('remove arquivo e metadata se o tipo for desativado durante a gravação',async()=>{
    behavior='deactivate_type';
    await admin.query('UPDATE public.document_types SET active=true WHERE id=$1',[documentTypeId]);
    const deletedBefore=deletedKeys.length;
    const response=await upload();
    assert.equal(response.statusCode,409,response.body);
    const queued=(await admin.query<{object_key:string}>(
      'SELECT object_key FROM public.private_object_deletion_queue WHERE organization_id=$1 ORDER BY queued_at DESC LIMIT 1',[orgId])).rows[0];
    const objectKey=queued?.object_key??deletedKeys.at(-1);
    assert.ok(objectKey);
    assert.equal(objectKey,putKeys.at(-1));
    await waitForDeletion(objectKey);
    assert.ok(deletedKeys.length>deletedBefore);
    assert.equal((await admin.query('SELECT 1 FROM public.crm_documents WHERE organization_id=$1',[orgId])).rowCount,0);
    assert.equal((await admin.query('SELECT 1 FROM public.private_object_deletion_queue WHERE organization_id=$1 AND object_key=$2',[orgId,objectKey])).rowCount,0);
  });

  it('metadados e download de documento privado enviam Cache-Control no-store',async()=>{
    behavior='success';
    await admin.query('UPDATE public.document_types SET active=true WHERE id=$1',[documentTypeId]);
    const types=await app.inject({
      method:'GET',url:'/api/document-types?ownerType=contact',headers:{cookie:`ds_session=${token}`},
    });
    assert.equal(types.statusCode,200,types.body);
    assert.equal(types.headers['cache-control'],'no-store');
    const uploaded=await upload();
    assert.equal(uploaded.statusCode,201,uploaded.body);
    const documentId=JSON.parse(uploaded.body).id as string;
    const metadata=await app.inject({
      method:'GET',url:`/api/documents/${documentId}`,headers:{cookie:`ds_session=${token}`},
    });
    assert.equal(metadata.statusCode,200,metadata.body);
    assert.equal(metadata.headers['cache-control'],'no-store');
    const listing=await app.inject({
      method:'GET',url:`/api/contacts/${contactId}/documents`,headers:{cookie:`ds_session=${token}`},
    });
    assert.equal(listing.statusCode,200,listing.body);
    assert.equal(listing.headers['cache-control'],'no-store');
    const downloaded=await app.inject({
      method:'GET',url:`/api/documents/${documentId}/content`,headers:{cookie:`ds_session=${token}`},
    });
    assert.equal(downloaded.statusCode,200,downloaded.body);
    assert.equal(downloaded.headers['cache-control'],'no-store');
    assert.deepEqual(downloaded.rawPayload,bytes);
  });
});
