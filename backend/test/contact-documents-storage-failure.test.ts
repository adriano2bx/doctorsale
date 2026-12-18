import { test } from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import { registerContactDocumentRoutes } from '../src/contact-documents.js';
import { HttpError } from '../src/db.js';
import type { Principal } from '../src/app.js';

const orgId='00000000-0000-4000-8000-000000000001';
const userId='00000000-0000-4000-8000-000000000002';
const ownerId='00000000-0000-4000-8000-000000000003';
const typeId='00000000-0000-4000-8000-000000000004';
const pendingId='00000000-0000-4000-8000-000000000005';
const principal={orgId,userId,contactView:'all'} as unknown as Principal;

function harness(options:{putFails?:boolean;typeInactiveDuringFinalize?:boolean;ownerVisible?:boolean;typeActive?:boolean;unauthenticated?:boolean}={}) {
  let transaction=0;
  const statements:Array<{transaction:number;sql:string;values?:unknown[]}>=[];
  const queuedKeys:string[]=[];
  const deletedPendingIds:string[]=[];
  const storedKeys:string[]=[];
  let scannerCalls=0;
  let bodyParses=0;
  const db={
    async connect(){
      return {
        async query(sql:string,values?:unknown[]){
          statements.push({transaction,sql,values});
          if(sql==='BEGIN'){transaction++;return {rows:[],rowCount:0}}
          if(sql.includes('FROM public.users u JOIN public.access_profiles p'))return {rows:[{id:userId,full_name:'Synthetic user',status:'ativo',profile_id:'synthetic-profile',profile_name:'Synthetic',is_master:false,profile_active:true,conversation_view:'all',contact_view:'all'}],rowCount:1};
          if(sql.includes('FROM public.access_profile_permissions'))return {rows:[{permission:'contact.read'},{permission:'contact.write'},{permission:'contact.sensitive.read'}],rowCount:3};
          if(sql.startsWith('SELECT 1 FROM public.contacts ct'))return options.ownerVisible===false?{rows:[],rowCount:0}:{rows:[{}],rowCount:1};
          if(sql.startsWith('SELECT 1 FROM public.document_types')){
            if(options.typeActive===false||sql.includes('FOR SHARE')&&options.typeInactiveDuringFinalize)return {rows:[],rowCount:0};
            return {rows:[{}],rowCount:1};
          }
          if(sql.startsWith('INSERT INTO public.crm_documents'))return {rows:[{id:pendingId}],rowCount:1};
          if(sql.startsWith('UPDATE public.crm_documents SET storage_status'))return {rows:[{id:pendingId}],rowCount:1};
          if(sql.startsWith('SELECT d.id,d.owner_type'))return {rows:[{
            id:pendingId,owner_type:'contact',contact_id:ownerId,company_id:null,document_type_id:typeId,
            type_name:'Contrato',original_name:'synthetic.pdf',mime_type:'application/pdf',size_bytes:14,
            expires_on:null,created_at:new Date(0),stored_name:'a'.repeat(32),storage_backend:'s3',
          }],rowCount:1};
          if(sql.startsWith('INSERT INTO public.private_object_deletion_queue')){
            queuedKeys.push(String(values?.[1]));return {rows:[],rowCount:1};
          }
          if(sql.startsWith('DELETE FROM public.crm_documents WHERE id=$1')){
            deletedPendingIds.push(String(values?.[0]));return {rows:[],rowCount:1};
          }
          return {rows:[],rowCount:1};
        },
        release(){},
      };
    },
  } as any;
  const app=Fastify();
  app.addContentTypeParser('application/octet-stream',{parseAs:'buffer'},(_req,body,done)=>{bodyParses++;done(null,body)});
  app.setErrorHandler((error, _req, reply)=>reply.code(error instanceof HttpError?error.status:500).send({code:error instanceof HttpError?error.code:'unexpected'}));
  registerContactDocumentRoutes(app,{
    pool:db,
    requireAuth:async()=>{if(options.unauthenticated)throw new HttpError(401,'unauthorized','Não autenticado');return principal},
    need:()=>undefined,
    storageDir:'/tmp/unused-doctorsale-document-storage',
    objectStore:{
      async put(key:string){storedKeys.push(key);if(options.putFails)throw new Error('synthetic partial object write');},
      async get(){return Buffer.alloc(0);},
      async delete(){},
    },
    malwareScanner:{async scan(){scannerCalls++}},
    allowLocalStorage:false,
  });
  return {app,queuedKeys,deletedPendingIds,storedKeys,statements,get scannerCalls(){return scannerCalls},get bodyParses(){return bodyParses}};
}

async function upload(app:Fastify.FastifyInstance){
  return app.inject({
    method:'POST',url:`/api/contacts/${ownerId}/documents`,
    headers:{'x-file-name':'synthetic.pdf','x-document-type-id':typeId,'content-type':'application/octet-stream'},
    payload:Buffer.from('%PDF-1.4\n%%EOF\n'),
  });
}

for(const scenario of [
  {name:'falha de put após escrita parcial',options:{putFails:true},status:503},
  {name:'tipo desativado durante a finalização',options:{typeInactiveDuringFinalize:true},status:409},
] as const){
  test(`CTT-22 S3: ${scenario.name} enfileira objeto e remove metadata pending`,async()=>{
    const h=harness(scenario.options);
    try{
      const response=await upload(h.app);
      assert.equal(response.statusCode,scenario.status,response.body);
      assert.equal(h.storedKeys.length,1,'a chave enviada ao storage foi gerada');
      assert.deepEqual(h.queuedKeys,h.storedKeys,'a chave parcial/finalizada é agendada para remoção');
      assert.deepEqual(h.deletedPendingIds,[pendingId],'somente a metadata pending desta tentativa foi removida');
      const queue=h.statements.find(x=>x.sql.startsWith('INSERT INTO public.private_object_deletion_queue'));
      const remove=h.statements.find(x=>x.sql.startsWith('DELETE FROM public.crm_documents WHERE id=$1'));
      assert.ok(queue&&remove);
      assert.equal(queue.transaction,remove.transaction,'fila durável e remoção de pending compartilham a transação');
    }finally{await h.app.close()}
  });
}

test('CTT-22 S3: sessão ausente é recusada antes de parsear o corpo do upload',async()=>{
  const h=harness({unauthenticated:true});
  try{
    const response=await upload(h.app);
    assert.equal(response.statusCode,401,response.body);
    assert.equal(h.bodyParses,0,'Fastify não deve materializar corpo de upload sem autenticação');
    assert.equal(h.scannerCalls,0);
    assert.deepEqual(h.storedKeys,[]);
  }finally{await h.app.close()}
});

for(const scenario of [
  {name:'contato fora do escopo',options:{ownerVisible:false}},
  {name:'tipo documental inativo',options:{typeActive:false}},
] as const){
  test(`CTT-22 S3: não chama scanner nem storage antes de validar ${scenario.name}`,async()=>{
    const h=harness(scenario.options);
    try{
      const response=await upload(h.app);
      assert.equal(response.statusCode,scenario.name==='contato fora do escopo'?404:400,response.body);
      assert.equal(h.bodyParses,0,'preParsing deve recusar antes de materializar o corpo');
      assert.equal(h.scannerCalls,0,'scanner não deve processar upload sem autorização/alvo válido');
      assert.deepEqual(h.storedKeys,[],'storage não deve receber upload sem alvo válido');
      assert.deepEqual(h.queuedKeys,[]);
      assert.deepEqual(h.deletedPendingIds,[]);
    }finally{await h.app.close()}
  });
}
