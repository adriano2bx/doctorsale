/** CTT-22: documentos privados de contatos/empresas; OCR deliberadamente desativado. */
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type pg from 'pg';
import { chmod, mkdir, open, readFile, realpath, rename, unlink } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { HttpError, withTenant } from './db.js';
import { audit } from './audit.js';
import type { Permission } from './permissions.js';
import type { Principal } from './app.js';
import { MalwareDetectedError, type MalwareScanner, type PrivateObjectStore } from './private-file-services.js';
import { contactVisibilitySql } from './access-scope.js';

const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LIMIT=20*1024*1024;
type Owner='contact'|'company';
interface Deps { pool:pg.Pool; requireAuth:(req:FastifyRequest)=>Promise<Principal>; need:(p:Principal,perm:Permission)=>void; storageDir:string; objectStore?:PrivateObjectStore; malwareScanner?:MalwareScanner; allowLocalStorage:boolean }
function invalid(field:string):never{throw new HttpError(400,'validation_error',`Campo inválido: ${field}`)}
function owner(v:unknown):Owner{if(v!=='contact'&&v!=='company')invalid('ownerType');return v}
function uuid(v:unknown):string{if(typeof v!=='string'||!UUID.test(v))throw new HttpError(404,'not_found','Documento não encontrado');return v}
function storedPath(root:string,key:string):string{if(!/^[a-f0-9]{32}$/.test(key))throw new HttpError(404,'not_found','Documento não encontrado');return path.join(root,key)}
function metadata(r:any){return {id:r.id,ownerType:r.owner_type,ownerId:r.contact_id??r.company_id,documentTypeId:r.document_type_id,documentTypeName:r.type_name,name:r.original_name,mimeType:r.mime_type,sizeBytes:Number(r.size_bytes),expiresOn:r.expires_on,createdAt:r.created_at,ocrStatus:'not_configured',ocrProgress:null}}
function inspect(name:string,bytes:Buffer){
  const leaf=name.split(/[\\/]/).pop()?.replace(/[\u0000-\u001f\u007f]/g,'').trim()??'';
  if(!leaf||[...leaf].length>255)invalid('fileName');
  if(!bytes.length||bytes.length>LIMIT)throw new HttpError(413,'payload_too_large','Arquivo deve ter até 20 MiB');
  const ext=path.extname(leaf).toLowerCase();
  const mime=ext==='.pdf'?'application/pdf':ext==='.png'?'image/png':['.jpg','.jpeg'].includes(ext)?'image/jpeg':ext==='.webp'?'image/webp':null;
  if(!mime)throw new HttpError(415,'unsupported_file_type','Formato não suportado');
  const detected=bytes.subarray(0,5).toString('ascii')==='%PDF-'?'application/pdf'
    :bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))?'image/png'
    :bytes.length>=3&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255?'image/jpeg'
    :bytes.length>=12&&bytes.subarray(0,4).toString()==='RIFF'&&bytes.subarray(8,12).toString()==='WEBP'?'image/webp':null;
  if(detected!==mime)throw new HttpError(415,'file_content_mismatch','Conteúdo não corresponde à extensão permitida');
  return {name:leaf,mime};
}
const SELECT=`SELECT d.id,d.owner_type,d.contact_id,d.company_id,d.document_type_id,t.name AS type_name,d.original_name,d.mime_type,d.size_bytes,d.expires_on,d.created_at,d.stored_name,d.storage_backend
 FROM public.crm_documents d JOIN public.document_types t ON t.id=d.document_type_id AND t.organization_id=d.organization_id AND t.owner_type=d.owner_type
 LEFT JOIN public.contacts ct ON d.owner_type='contact' AND ct.id=d.contact_id AND ct.organization_id=d.organization_id
 LEFT JOIN public.companies co ON d.owner_type='company' AND co.id=d.company_id AND co.organization_id=d.organization_id`;

export function registerContactDocumentRoutes(app:FastifyInstance,deps:Deps):void{
 const {pool,requireAuth,need,storageDir,objectStore,malwareScanner,allowLocalStorage}=deps;
 const privateDir=path.resolve(storageDir);
 const ensureDir=async()=>{await mkdir(privateDir,{recursive:true,mode:0o700});if(await realpath(privateDir)!==privateDir)throw new Error('storage path must be real');await chmod(privateDir,0o700)};
 const requireSensitive=(p:Principal,write=false)=>{need(p,'contact.read');if(write)need(p,'contact.write');need(p,'contact.sensitive.read')};
 const ownerExists=async(c:pg.PoolClient,p:Principal,type:Owner,id:string,lock=false)=>{const alias=type==='contact'?'ct':'co';return Boolean((await c.query(`SELECT 1 FROM public.${type==='contact'?'contacts ct':'companies co'} WHERE ${alias}.id=$1 AND ${contactVisibilitySql(alias,p.contactView,2,3)}${lock?` FOR UPDATE OF ${alias}`:''}`,[id,p.orgId,p.userId])).rowCount)};
 const visibleDocumentSql=(p:Principal,orgParam:number,userParam:number)=>`((d.owner_type='contact' AND ${contactVisibilitySql('ct',p.contactView,orgParam,userParam)}) OR (d.owner_type='company' AND ${contactVisibilitySql('co',p.contactView,orgParam,userParam)}))`;
 const listSql=(type:Owner)=>`${SELECT} WHERE d.organization_id=$1 AND d.${type==='contact'?'contact_id':'company_id'}=$2 AND d.storage_status='ready'`;

 app.get('/api/document-types',async(req,reply)=>{const p=await requireAuth(req);requireSensitive(p);reply.header('Cache-Control','no-store');const q=req.query as Record<string,unknown>;const type=owner(q.ownerType);return withTenant(pool,p.orgId,async(c)=>({items:(await c.query<any>('SELECT id,owner_type,name,active FROM public.document_types WHERE organization_id=$1 AND owner_type=$2 AND active ORDER BY lower(name),id',[p.orgId,type])).rows.map((r)=>({id:r.id,ownerType:r.owner_type,name:r.name,active:r.active}))}));});
 app.post('/api/document-types',async(req,reply)=>{const p=await requireAuth(req);requireSensitive(p,true);const b=(req.body??{}) as Record<string,unknown>,type=owner(b.ownerType),name=b.name;if(typeof name!=='string'||!name.trim()||[...name.trim()].length>80)invalid('name');try{return reply.code(201).send(await withTenant(pool,p.orgId,async(c)=>{const r=(await c.query<any>('INSERT INTO public.document_types(organization_id,owner_type,name) VALUES($1,$2,$3) RETURNING id,owner_type,name,active',[p.orgId,type,name.trim()])).rows[0];await audit(c,{orgId:p.orgId,actorId:p.userId,action:'document_type_created',objectType:'document_type',objectId:r.id});return {id:r.id,ownerType:r.owner_type,name:r.name,active:r.active}}))}catch(e:any){if(e.code==='23505')throw new HttpError(409,'duplicate_document_type','Tipo de documento já cadastrado');throw e}});
 app.patch<{Params:{id:string}}>('/api/document-types/:id',async(req)=>{const p=await requireAuth(req);requireSensitive(p,true);const id=uuid(req.params.id),b=(req.body??{}) as Record<string,unknown>;if(Object.keys(b).some(k=>!['name','active'].includes(k))||(!Object.hasOwn(b,'name')&&!Object.hasOwn(b,'active')))invalid('body');if(Object.hasOwn(b,'name')&&(typeof b.name!=='string'||!b.name.trim()||[...b.name.trim()].length>80))invalid('name');if(Object.hasOwn(b,'active')&&typeof b.active!=='boolean')invalid('active');try{return await withTenant(pool,p.orgId,async(c)=>{const r=(await c.query<any>(`UPDATE public.document_types SET name=COALESCE($3,name),active=COALESCE($4,active) WHERE id=$1 AND organization_id=$2 RETURNING id,owner_type,name,active`,[id,p.orgId,Object.hasOwn(b,'name')?(b.name as string).trim():null,Object.hasOwn(b,'active')?b.active:null])).rows[0];if(!r)throw new HttpError(404,'not_found','Tipo de documento não encontrado');await audit(c,{orgId:p.orgId,actorId:p.userId,action:'document_type_updated',objectType:'document_type',objectId:id});return {id:r.id,ownerType:r.owner_type,name:r.name,active:r.active}})}catch(e:any){if(e.code==='23505')throw new HttpError(409,'duplicate_document_type','Tipo de documento já cadastrado');throw e}});

 for(const type of ['contact','company'] as const){const plural=type==='contact'?'contacts':'companies';
  app.get<{Params:{id:string}}>(`/api/${plural}/:id/documents`,async(req,reply)=>{const p=await requireAuth(req);requireSensitive(p);const id=uuid(req.params.id);reply.header('Cache-Control','no-store');return withTenant(pool,p.orgId,async(c)=>{if(!(await ownerExists(c,p,type,id)))throw new HttpError(404,'not_found','Registro não encontrado');const rows=(await c.query<any>(`${listSql(type)} AND ${visibleDocumentSql(p,1,3)} ORDER BY d.created_at DESC,d.id`,[p.orgId,id,p.userId])).rows;return {items:rows.map(metadata)}})});
  app.post<{Params:{id:string};Body:Buffer}>(`/api/${plural}/:id/documents`,{
   // Fastify executa preParsing antes de consumir/parsing do payload. Barra sessão, grant,
   // visibilidade e tipo inválidos antes de bufferizar o upload (até 20 MiB).
   preParsing:async(req,_reply,payload)=>{
    const p=await requireAuth(req);requireSensitive(p,true);const ownerId=uuid(req.params.id);
    const typeId=req.headers['x-document-type-id'];if(typeof typeId!=='string'||!UUID.test(typeId))invalid('documentTypeId');
    await withTenant(pool,p.orgId,async(c)=>{
     if(!(await ownerExists(c,p,type,ownerId)))throw new HttpError(404,'not_found','Registro não encontrado');
     if(!(await c.query('SELECT 1 FROM public.document_types WHERE id=$1 AND organization_id=$2 AND owner_type=$3 AND active',[typeId,p.orgId,type])).rowCount)invalid('documentTypeId');
    });
    return payload;
   },
  },async(req,reply)=>{
   const p=await requireAuth(req);requireSensitive(p,true);const ownerId=uuid(req.params.id);const encoded=req.headers['x-file-name'];if(typeof encoded!=='string'||encoded.length>1024)invalid('fileName');let name:string;try{name=decodeURIComponent(encoded)}catch{invalid('fileName')}
   const typeId=req.headers['x-document-type-id'];if(typeof typeId!=='string'||!UUID.test(typeId))invalid('documentTypeId');const rawExpiry=req.headers['x-expires-on'];let expires:string|null=null;if(rawExpiry!==undefined){if(typeof rawExpiry!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(rawExpiry)||Number.isNaN(Date.parse(`${rawExpiry}T00:00:00Z`))||new Date(`${rawExpiry}T00:00:00Z`).toISOString().slice(0,10)!==rawExpiry)invalid('expiresOn');expires=rawExpiry}
   const bytes=Buffer.isBuffer(req.body)?req.body:Buffer.alloc(0),file=inspect(name,bytes);const local=allowLocalStorage&&!objectStore;if(!objectStore&&!local)throw new HttpError(503,'private_storage_unavailable','Armazenamento privado indisponível');if(!malwareScanner&&!local)throw new HttpError(503,'malware_scan_unavailable','Varredura antimalware indisponível');
   // Não consumir CPU/recurso do scanner para um alvo que o ator não pode acessar ou para um
   // tipo documental inválido/inativo. O alvo e o tipo são revalidados após a varredura antes
   // da gravação, pois a autorização/configuração podem mudar enquanto o scanner está rodando.
   await withTenant(pool,p.orgId,async(c)=>{
    if(!(await ownerExists(c,p,type,ownerId)))throw new HttpError(404,'not_found','Registro não encontrado');
    if(!(await c.query('SELECT 1 FROM public.document_types WHERE id=$1 AND organization_id=$2 AND owner_type=$3 AND active',[typeId,p.orgId,type])).rowCount)invalid('documentTypeId');
   });
   if(malwareScanner){try{await malwareScanner.scan(bytes)}catch(e){if(e instanceof MalwareDetectedError)throw new HttpError(422,'malware_detected','Arquivo bloqueado pela verificação de segurança');throw new HttpError(503,'malware_scan_unavailable','Varredura antimalware indisponível')}}
   const key=randomUUID().replaceAll('-','');const backend=objectStore?'s3':'local';let pending:any;
   if(backend==='s3')pending=await withTenant(pool,p.orgId,async(c)=>{if(!(await ownerExists(c,p,type,ownerId)))throw new HttpError(404,'not_found','Registro não encontrado');if(!(await c.query('SELECT 1 FROM public.document_types WHERE id=$1 AND organization_id=$2 AND owner_type=$3 AND active',[typeId,p.orgId,type])).rowCount)invalid('documentTypeId');return (await c.query<any>(`INSERT INTO public.crm_documents(organization_id,owner_type,${type==='contact'?'contact_id':'company_id'},document_type_id,original_name,stored_name,mime_type,size_bytes,expires_on,storage_backend,storage_status,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,'s3','pending',$10) RETURNING id`,[p.orgId,type,ownerId,typeId,file.name,key,file.mime,bytes.length,expires,p.userId])).rows[0]});
   let localFile:string|undefined;
   try{if(objectStore)await objectStore.put(key,bytes,file.mime);else{await ensureDir();localFile=storedPath(privateDir,key);const handle=await open(localFile,'wx',0o600);try{await handle.writeFile(bytes)}finally{await handle.close()}}
    const result=await withTenant(pool,p.orgId,async(c)=>{if(!(await ownerExists(c,p,type,ownerId,true)))throw new HttpError(404,'not_found','Registro não encontrado');if(!(await c.query('SELECT 1 FROM public.document_types WHERE id=$1 AND organization_id=$2 AND owner_type=$3 AND active FOR SHARE',[typeId,p.orgId,type])).rowCount)throw new HttpError(409,'document_type_inactive','Tipo de documento não está ativo');let row:any;if(backend==='s3')row=(await c.query<any>(`UPDATE public.crm_documents SET storage_status='ready' WHERE id=$1 AND organization_id=$2 AND storage_status='pending' RETURNING id`,[pending.id,p.orgId])).rows[0];else{row=(await c.query<any>(`INSERT INTO public.crm_documents(organization_id,owner_type,${type==='contact'?'contact_id':'company_id'},document_type_id,original_name,stored_name,mime_type,size_bytes,expires_on,storage_backend,storage_status,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,'local','ready',$10) RETURNING id`,[p.orgId,type,ownerId,typeId,file.name,key,file.mime,bytes.length,expires,p.userId])).rows[0]}
     if(!row)throw new HttpError(503,'private_storage_unavailable','Não foi possível finalizar o documento');const meta=(await c.query<any>(`${SELECT} WHERE d.id=$1 AND d.organization_id=$2 AND ${visibleDocumentSql(p,2,3)}`,[row.id,p.orgId,p.userId])).rows[0];if(!meta)throw new HttpError(404,'not_found','Documento não encontrado');await audit(c,{orgId:p.orgId,actorId:p.userId,action:'crm_document_uploaded',objectType:'crm_document',objectId:row.id});return metadata(meta)});return reply.code(201).send(result)
   }catch(e){if(localFile)await unlink(localFile).catch(()=>undefined);if(backend==='s3'&&pending){await withTenant(pool,p.orgId,async(c)=>{await c.query('INSERT INTO public.private_object_deletion_queue(organization_id,object_key) VALUES($1,$2) ON CONFLICT DO NOTHING',[p.orgId,key]);await c.query("DELETE FROM public.crm_documents WHERE id=$1 AND organization_id=$2 AND storage_status='pending'",[pending.id,p.orgId])}).catch(()=>undefined)}if(e instanceof HttpError)throw e;throw new HttpError(503,'private_storage_unavailable','Documento não pôde ser armazenado com segurança')}
  });
 }
 app.get<{Params:{id:string}}>('/api/documents/:id',async(req,reply)=>{const p=await requireAuth(req);requireSensitive(p);const id=uuid(req.params.id);reply.header('Cache-Control','no-store');return withTenant(pool,p.orgId,async(c)=>{const r=(await c.query<any>(`${SELECT} WHERE d.id=$1 AND d.organization_id=$2 AND d.storage_status='ready' AND ${visibleDocumentSql(p,2,3)}`,[id,p.orgId,p.userId])).rows[0];if(!r)throw new HttpError(404,'not_found','Documento não encontrado');return metadata(r)})});
 app.get<{Params:{id:string}}>('/api/documents/:id/content',async(req,reply)=>{const p=await requireAuth(req);requireSensitive(p);const id=uuid(req.params.id);reply.header('Cache-Control','no-store');const result=await withTenant(pool,p.orgId,async(c)=>{const r=(await c.query<any>(`${SELECT} WHERE d.id=$1 AND d.organization_id=$2 AND d.storage_status='ready' AND ${visibleDocumentSql(p,2,3)}`,[id,p.orgId,p.userId])).rows[0];if(!r)throw new HttpError(404,'not_found','Documento não encontrado');if(!(await ownerExists(c,p,r.owner_type,r.contact_id??r.company_id,true)))throw new HttpError(404,'not_found','Documento não encontrado');let bytes:Buffer;try{bytes=r.storage_backend==='s3'?await objectStore!.get(r.stored_name,Number(r.size_bytes)):allowLocalStorage?await readFile(storedPath(privateDir,r.stored_name)):Buffer.alloc(0)}catch{throw new HttpError(503,'private_storage_unavailable','Documento indisponível')}if(bytes.length!==Number(r.size_bytes))throw new HttpError(404,'file_bytes_invalid','Bytes do documento inválidos');return {r,bytes}});const {r,bytes}=result;const ascii=r.original_name.replace(/[^A-Za-z0-9._-]/g,'_').slice(0,100)||'documento';return reply.type(r.mime_type).header('Content-Disposition',`attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(r.original_name)}`).send(bytes)});
 app.delete<{Params:{id:string}}>('/api/documents/:id',async(req,reply)=>{const p=await requireAuth(req);requireSensitive(p,true);const id=uuid(req.params.id);const quarantine=randomUUID().replaceAll('-','');let local:{from:string;to:string}|undefined;try{await withTenant(pool,p.orgId,async(c)=>{const r=(await c.query<any>(`${SELECT} WHERE d.id=$1 AND d.organization_id=$2 AND d.storage_status='ready' AND ${visibleDocumentSql(p,2,3)} FOR UPDATE OF d`,[id,p.orgId,p.userId])).rows[0];if(!r)throw new HttpError(404,'not_found','Documento não encontrado');if(r.storage_backend==='s3'){if(!objectStore)throw new HttpError(503,'private_storage_unavailable','Armazenamento privado indisponível');await c.query('INSERT INTO public.private_object_deletion_queue(organization_id,object_key) VALUES($1,$2) ON CONFLICT DO NOTHING',[p.orgId,r.stored_name])}else{if(!allowLocalStorage)throw new HttpError(503,'private_storage_unavailable','Armazenamento privado indisponível');const from=storedPath(privateDir,r.stored_name),to=storedPath(privateDir,quarantine);try{await rename(from,to);local={from,to}}catch(e:any){if(e.code!=='ENOENT')throw e}}await c.query('DELETE FROM public.crm_documents WHERE id=$1 AND organization_id=$2',[id,p.orgId]);await audit(c,{orgId:p.orgId,actorId:p.userId,action:'crm_document_deleted',objectType:'crm_document',objectId:id})})}catch(e){if(local)await rename(local.to,local.from).catch(()=>undefined);throw e}if(local)await unlink(local.to).catch(()=>undefined);return reply.code(204).send()});
}
