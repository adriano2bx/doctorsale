/** CTT-07/23: cadastro CRM de empresas; não confundir com Configurações › Sobre a Empresa. */
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type pg from 'pg';
import { HttpError, withTenant } from './db.js';
import { audit } from './audit.js';
import { contactVisibilitySql, loadUserAccess, lockUserAccessForWrite } from './access-scope.js';
import { maskPhone } from './security.js';
import type { Permission } from './permissions.js';
import type { Principal } from './app.js';

interface Deps { pool: pg.Pool; requireAuth:(req:FastifyRequest)=>Promise<Principal>; need:(p:Principal,perm:Permission)=>void }
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SIZES=['0 a 10 funcionários','10 a 20 funcionários','20 a 50 funcionários','50 a 100 funcionários','100 a 200 funcionários','Acima de 200 funcionários','Acima de 1000 funcionários'];
const RELATIONSHIPS=['Cliente potencial','Cliente','Parceiro','Prestador','Fornecedor'];
const ACTIVITIES=['Empregado','Autônomo','Empreendedor','MEI','Estagiário','Estudante','Aposentado','Desempregado'];
const FIELDS=['name','legalName','cnpj','stateRegistration','municipalRegistration','companySize','phone','email','emailType','address','website','linkedin','instagram','facebook','status','relationship','accountManagerId'] as const;
type Field=typeof FIELDS[number];
function bad(field:string):never { throw new HttpError(400,'validation_error',`Campo inválido: ${field}`); }
async function lockAndVerifyCompanyWrite(c: pg.PoolClient, p: Principal, required: readonly Permission[]): Promise<void> {
  await lockUserAccessForWrite(c, p.orgId);
  const access = await loadUserAccess(c, p.userId);
  if (!access?.userActive) throw new HttpError(401,'unauthenticated','Sessão inválida');
  if (!access.profileActive || access.contactView !== p.contactView || required.some((permission) => !access.permissions.has(permission))) {
    throw new HttpError(403,'forbidden','Permissão insuficiente');
  }
}
async function lockAndLoadCompanyRead(c: pg.PoolClient, p: Principal, required: readonly Permission[]): Promise<NonNullable<Awaited<ReturnType<typeof loadUserAccess>>>> {
  await lockUserAccessForWrite(c, p.orgId);
  const access = await loadUserAccess(c, p.userId);
  if (!access?.userActive) throw new HttpError(401,'unauthenticated','Sessão inválida');
  if (!access.profileActive || required.some((permission) => !access.permissions.has(permission))) throw new HttpError(403,'forbidden','Permissão insuficiente');
  return access;
}
function uuid(value:unknown):string { if(typeof value!=='string'||!UUID.test(value)) throw new HttpError(404,'not_found','Empresa não encontrada'); return value; }
function optionalText(v:unknown,key:string,max:number):string|null {
  if(v===undefined||v===null||v==='')return null;
  if(typeof v!=='string')bad(key);
  const s=v.trim(); if([...s].length>max)bad(key); return s||null;
}
function cnpj(v:unknown):string {
  if(typeof v!=='string')bad('cnpj'); const d=v.replace(/\D/g,'');
  if(!/^\d{14}$/.test(d)||/^([0-9])\1{13}$/.test(d))bad('cnpj');
  const digit=(base:string,weights:number[])=>{const sum=[...base].reduce((n,x,i)=>n+Number(x)*weights[i],0);const r=sum%11;return r<2?0:11-r;};
  if(digit(d.slice(0,12),[5,4,3,2,9,8,7,6,5,4,3,2])!==Number(d[12])||digit(d.slice(0,13),[6,5,4,3,2,9,8,7,6,5,4,3,2])!==Number(d[13]))bad('cnpj');
  return d;
}
function email(v:unknown,key:string):string|null {const s=optionalText(v,key,254);if(s&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s))bad(key);return s?.toLowerCase()??null;}
function digits(v:unknown,key:string):string|null {const s=optionalText(v,key,40);if(!s)return null;const d=s.replace(/\D/g,'');if(!/^\d{10,13}$/.test(d))bad(key);return d;}
function url(v:unknown,key:string):string|null {const s=optionalText(v,key,254);if(!s)return null;try{const u=new URL(s);if(!['http:','https:'].includes(u.protocol)||u.username||u.password)bad(key);return u.toString();}catch{bad(key);}}
function parse(body:Record<string,unknown>,partial:boolean) {
  const out:Record<Field,unknown>={} as Record<Field,unknown>;
  const required=['name','legalName','cnpj'] as const;
  const has=(k:Field)=>partial?Object.hasOwn(body,k):(required.includes(k as typeof required[number])||Object.hasOwn(body,k));
  if(has('name')){const v=optionalText(body.name,'name',120);if(!v||[...v].length<3)bad('name');out.name=v;}
  if(has('legalName')){const v=optionalText(body.legalName,'legalName',180);if(!v||[...v].length<3)bad('legalName');out.legalName=v;}
  if(has('cnpj'))out.cnpj=cnpj(body.cnpj);
  for(const k of ['stateRegistration','municipalRegistration'] as const)if(has(k))out[k]=optionalText(body[k],k,40);
  if(has('companySize')){const v=optionalText(body.companySize,'companySize',50);if(v&&!SIZES.includes(v))bad('companySize');out.companySize=v;}
  if(has('phone'))out.phone=digits(body.phone,'phone');
  if(has('email'))out.email=email(body.email,'email');
  if(has('emailType')){const v=body.emailType;if(v!=='Individual'&&v!=='Coletivo')bad('emailType');out.emailType=v;}
  if(has('address'))out.address=optionalText(body.address,'address',240);
  for(const k of ['website','linkedin','instagram','facebook'] as const)if(has(k))out[k]=url(body[k],k);
  if(has('status')){const v=body.status;if(v!=='Ativa'&&v!=='Inativa')bad('status');out.status=v;}
  if(has('relationship')){const v=body.relationship;if(typeof v!=='string'||!RELATIONSHIPS.includes(v))bad('relationship');out.relationship=v;}
  if(has('accountManagerId')){const v=body.accountManagerId;if(v!==null&&v!==''&&(typeof v!=='string'||!UUID.test(v)))bad('accountManagerId');out.accountManagerId=v||null;}
  return out;
}
const COL:Record<Field,string>={name:'name',legalName:'legal_name',cnpj:'cnpj_digits',stateRegistration:'state_registration',municipalRegistration:'municipal_registration',companySize:'company_size',phone:'phone_digits',email:'email_norm',emailType:'email_type',address:'address',website:'website',linkedin:'linkedin',instagram:'instagram',facebook:'facebook',status:'status',relationship:'relationship',accountManagerId:'account_manager_id'};
function publicRow(r:Record<string,any>) {return {id:r.id,name:r.name,legalName:r.legal_name,cnpj:r.cnpj_digits,stateRegistration:r.state_registration,municipalRegistration:r.municipal_registration,companySize:r.company_size,phone:r.phone_digits,email:r.email_norm,emailType:r.email_type,address:r.address,website:r.website,linkedin:r.linkedin,instagram:r.instagram,facebook:r.facebook,status:r.status,relationship:r.relationship,accountManager:r.account_manager_id?{id:r.account_manager_id,name:r.manager_name}:null,createdAt:r.created_at,updatedAt:r.updated_at};}
const NIL_UUID='00000000-0000-0000-0000-000000000000';
// CTT-01: colunas ordenáveis da lista. Só estas chaves chegam ao SQL; o desempate é sempre por id.
const SORTS={
  name:{key:'lower(co.name)'},
  legalName:{key:'lower(co.legal_name)'},
  cnpj:{key:'co.cnpj_digits'},
  manager:{key:"lower(COALESCE(u.full_name,''))"},
  status:{key:'co.status'},
  relationship:{key:'co.relationship'},
} as const;
type SortKey=keyof typeof SORTS;
function parseSort(v:unknown):SortKey{if(v===undefined||v==='')return 'name';if(typeof v!=='string'||!Object.hasOwn(SORTS,v))bad('sort');return v as SortKey;}
function parseDir(v:unknown):'asc'|'desc'{if(v===undefined||v==='')return 'asc';if(v!=='asc'&&v!=='desc')bad('dir');return v;}
// Cursor opaco keyset: somente sort, dir e id da última linha. O valor da coluna ordenada nunca vai à URL;
// o SQL recupera esse valor pela âncora por id dentro do mesmo organization_id (RLS). Ligado à ordenação pedida.
function encodeListCursor(sort:SortKey,dir:'asc'|'desc',id:string):string{return Buffer.from(JSON.stringify([sort,dir,id]),'utf8').toString('base64url');}
function decodeListCursor(raw:string,sort:SortKey,dir:'asc'|'desc'):{id:string}{
  if(raw.length>1024||!/^[A-Za-z0-9_-]+$/.test(raw))bad('cursor');
  let parsed:unknown;
  try{parsed=JSON.parse(Buffer.from(raw,'base64url').toString('utf8'));}catch{bad('cursor');}
  if(!Array.isArray(parsed)||parsed.length!==3)bad('cursor');
  const [s,d,id]=parsed as unknown[];
  if(s!==sort||d!==dir||typeof id!=='string'||!UUID.test(id))bad('cursor');
  return {id:id as string};
}
// Query string: cada parâmetro suportado aceita um único valor escalar; repetido (array) ou de outro tipo → 400 controlado.
function scalarQuery(query:Record<string,unknown>,key:string):string|undefined{const v=query[key];if(v===undefined)return undefined;if(typeof v!=='string')bad(key);return v;}
// Inteiro decimal estrito (sem sinal, sem ponto); vazio usa o padrão, como sort/dir.
function intQuery(v:string|undefined,key:string,min:number,max:number,fallback:number):number{if(v===undefined||v==='')return fallback;if(!/^\d{1,9}$/.test(v))bad(key);const n=Number(v);if(n<min||n>max)bad(key);return n;}
// Filtros da lista (sem ordenação/paginação); usado pela lista e pela contagem filtrada.
// managerId ausente chega como NULL: o cast ::uuid nunca recebe string vazia, sem depender de curto-circuito do OR.
const COMPANY_FILTER=`co.organization_id=$1 AND ($2='' OR co.status=$2) AND ($3='' OR co.relationship=$3) AND ($4::uuid IS NULL OR co.account_manager_id=$4::uuid) AND ($5='' OR co.name ILIKE $6 ESCAPE '!' OR co.legal_name ILIKE $6 ESCAPE '!' OR ($7::text<>'' AND co.cnpj_digits LIKE '%'||$7::text||'%'))`;
const SELECT=`SELECT co.*,u.full_name AS manager_name FROM public.companies co LEFT JOIN public.users u ON u.id=co.account_manager_id`;
function duplicate(err:unknown):never {if((err as {code?:string}).code==='23505')throw new HttpError(409,'duplicate_company','Já existe uma empresa com este CNPJ nesta organização');throw err;}

// CTT-23: contatos vinculados à empresa, em páginas de 100 por cursor de keyset (sem OFFSET).
// O cursor carrega somente o UUID da âncora em base64url canônico (36 bytes → 48 caracteres).
const CONTACT_PAGE=100;
function encodeContactCursor(id:string):string{return Buffer.from(id,'utf8').toString('base64url');}
function decodeContactCursor(raw:string|undefined):string{
  if(typeof raw!=='string'||raw.length!==48||!/^[A-Za-z0-9_-]+$/.test(raw))bad('cursor');
  const id=Buffer.from(raw,'base64url').toString('utf8');
  if(!UUID.test(id)||encodeContactCursor(id)!==raw)bad('cursor');
  return id;
}
// Uma página de contatos da empresa após a âncora (ou a primeira, se afterId for null).
// Âncora precisa ser contato vinculado a esta empresa nesta organização; caso contrário, 400 genérico.
async function companyContactsPage(c:pg.PoolClient,orgId:string,userId:string,view:Principal['contactView'],companyId:string,afterId:string|null):Promise<{items:Array<{id:string;fullName:string;jobTitle:string|null;phoneMasked:string;status:string}>;nextCursor:string|null}>{
  const visibleAnchor=contactVisibilitySql('ct',view,4,5);
  const visiblePage=contactVisibilitySql('ct',view,7,8);
  let afterName:string|null=null;
  if(afterId!==null){
    const anchor=(await c.query<{k:string}>(`SELECT lower(ct.full_name) AS k FROM public.contact_professional cp JOIN public.contacts ct ON ct.id=cp.contact_id AND ct.organization_id=cp.organization_id WHERE cp.organization_id=$1 AND cp.company_id=$2 AND ct.id=$3 AND ${visibleAnchor}`,[orgId,companyId,afterId,orgId,userId])).rows[0];
    if(!anchor)bad('cursor');
    afterName=anchor.k;
  }
  const rows=(await c.query<{id:string;full_name:string;job_title:string|null;phone_digits:string;status:string}>(
    `SELECT ct.id,ct.full_name,cp.job_title,ct.phone_digits,ct.status FROM public.contact_professional cp JOIN public.contacts ct ON ct.id=cp.contact_id AND ct.organization_id=cp.organization_id WHERE cp.organization_id=$1 AND cp.company_id=$2 AND ${visiblePage} AND ($3::boolean OR (lower(ct.full_name),ct.id)>($4::text,$5::uuid)) ORDER BY lower(ct.full_name),ct.id LIMIT $6`,
    [orgId,companyId,afterId===null,afterName,afterId,CONTACT_PAGE+1,orgId,userId])).rows;
  const hasMore=rows.length>CONTACT_PAGE;
  const page=rows.slice(0,CONTACT_PAGE);
  return {items:page.map(r=>({id:r.id,fullName:r.full_name,jobTitle:r.job_title??null,phoneMasked:maskPhone(r.phone_digits),status:r.status})),nextCursor:hasMore?encodeContactCursor(page[page.length-1].id):null};
}

export function registerContactCompanyRoutes(app:FastifyInstance,{pool,requireAuth,need}:Deps):void {
  app.get('/api/contact-assignment-options',async(req)=>{const p=await requireAuth(req);need(p,'contact.read');return withTenant(pool,p.orgId,async(c)=>{await lockAndLoadCompanyRead(c,p,['contact.read']);return {items:(await c.query<{id:string;name:string}>("SELECT id,full_name AS name FROM public.users WHERE status='ativo' ORDER BY lower(full_name),id")).rows};});});
  app.get('/api/account-manager-options',async(req)=>{const p=await requireAuth(req);need(p,'contact.manager.edit');return withTenant(pool,p.orgId,async(c)=>{const access=await lockAndLoadCompanyRead(c,p,['contact.manager.edit']);return {items:(await c.query<{id:string;name:string}>(`SELECT u.id,u.full_name AS name FROM public.users u WHERE u.organization_id=$1 AND u.status='ativo' AND ($2::text='all' OR ($2::text='mine' AND u.id=$3) OR ($2::text='group' AND (u.id=$3 OR EXISTS (SELECT 1 FROM public.group_members gm1 JOIN public.access_groups g ON g.id=gm1.group_id AND g.organization_id=$1 AND g.active AND g.is_equipe JOIN public.group_members gm2 ON gm2.group_id=g.id AND gm2.user_id=u.id WHERE gm1.user_id=$3)))) ORDER BY lower(u.full_name),u.id`,[p.orgId,access.contactView,p.userId])).rows};});});
  app.get('/api/companies',async(req)=>{
    const p=await requireAuth(req);need(p,'contact.read');const q=req.query as Record<string,unknown>;
    const term=(scalarQuery(q,'q')??'').trim().slice(0,120),status=scalarQuery(q,'status')??'',relationship=scalarQuery(q,'relationship')??'',managerId=scalarQuery(q,'managerId')??'';
    if(status&&!['Ativa','Inativa'].includes(status))bad('status');if(relationship&&!RELATIONSHIPS.includes(relationship))bad('relationship');if(managerId&&!UUID.test(managerId))bad('managerId');
    const manager=managerId||null;
    const sort=parseSort(scalarQuery(q,'sort')),dir=parseDir(scalarQuery(q,'dir'));
    const limitRaw=intQuery(scalarQuery(q,'limit'),'limit',1,100,100),offsetRaw=intQuery(scalarQuery(q,'offset'),'offset',0,1000000,0);
    const cursorRaw=scalarQuery(q,'cursor');
    const cursor=cursorRaw!==undefined?decodeListCursor(cursorRaw,sort,dir):null;
    if(cursor&&offsetRaw!==0)bad('offset');
    const pattern=`%${term.replace(/[!%_]/g,'!$&')}%`;
    // A-03: o CNPJ só casa quando o termo é apenas número (com pontuação de CNPJ). Texto sem dígitos nunca amplia por CNPJ.
    const cnpjDigits=/^[0-9./\-\s]+$/.test(term)?term.replace(/\D/g,''):'';
    // Filtros, paginação e ordenação usam apenas constantes da allowlist; valores do usuário seguem como parâmetros.
    const key=SORTS[sort].key,dirSql=dir==='desc'?'DESC':'ASC',op=dir==='desc'?'<':'>';
    return withTenant(pool,p.orgId,async(c)=>{
      const access=await lockAndLoadCompanyRead(c,p,['contact.read']);
      const visible=contactVisibilitySql('co',access.contactView,12,13);
      const visibleCount=contactVisibilitySql('co',access.contactView,8,9);
      // Âncora do cursor: precisa existir nesta organização (RLS + filtro explícito). Id de outro tenant ou linha removida → 400, nunca dados.
      if(cursor&&!(await c.query(`SELECT 1 FROM public.companies co WHERE co.organization_id=$1 AND co.id=$2 AND ${contactVisibilitySql('co',access.contactView,3,4)}`,[p.orgId,cursor.id,p.orgId,p.userId])).rowCount)bad('cursor');
      // O valor da coluna da âncora é lido no próprio SQL, na mesma organização; a comparação keyset usa (valor, id).
      const anchor=`(SELECT ${key} FROM public.companies co LEFT JOIN public.users u ON u.id=co.account_manager_id WHERE co.organization_id=$1 AND co.id=$9::uuid AND ${visible})`;
      const params=[p.orgId,status,relationship,manager,term,pattern,cnpjDigits,cursor!==null,cursor?.id??NIL_UUID,limitRaw+1,offsetRaw,p.orgId,p.userId];
      const r=await c.query<Record<string,any>>(`SELECT co.*,u.full_name AS manager_name FROM public.companies co LEFT JOIN public.users u ON u.id=co.account_manager_id WHERE ${COMPANY_FILTER} AND ${visible} AND ($8::boolean IS FALSE OR (${key},co.id) ${op} (${anchor},$9::uuid)) ORDER BY ${key} ${dirSql},co.id ${dirSql} LIMIT $10 OFFSET $11`,params);
      const count=(await c.query<{count:string}>(`SELECT count(*)::text AS count FROM public.companies co WHERE ${COMPANY_FILTER} AND ${visibleCount}`,[p.orgId,status,relationship,manager,term,pattern,cnpjDigits,p.orgId,p.userId])).rows[0].count;
      const hasMore=r.rows.length>limitRaw,rows=r.rows.slice(0,limitRaw),last=rows.at(-1);
      return {items:rows.map(publicRow),count:Number(count),limit:limitRaw,offset:offsetRaw,sort,dir,hasMore,nextCursor:hasMore&&last?encodeListCursor(sort,dir,last.id):null};
    });
  });
  app.post('/api/companies',async(req,reply)=>{
    const p=await requireAuth(req);need(p,'contact.write');const b=(req.body??{}) as Record<string,unknown>,v=parse(b,false);if(Object.hasOwn(b,'accountManagerId'))need(p,'contact.manager.edit');
    const requestedManagerId=v.accountManagerId as string|null|undefined;
    if((p.contactView==='mine'||p.contactView==='group')&&!requestedManagerId)v.accountManagerId=p.userId;
    if(requestedManagerId&&p.contactView==='mine'&&requestedManagerId!==p.userId)throw new HttpError(403,'forbidden','A visão Só os meus permite atribuir somente ao próprio usuário');
    try{return reply.code(201).send(await withTenant(pool,p.orgId,async(c)=>{
      const required:Permission[]=['contact.write'];
      if(b.accountManagerId!==undefined)required.push('contact.manager.edit');
      await lockAndVerifyCompanyWrite(c,p,required);
      if(v.accountManagerId){const u=(await c.query("SELECT 1 FROM public.users WHERE id=$1 AND status='ativo'",[v.accountManagerId])).rowCount;if(!u)bad('accountManagerId');}
      if(requestedManagerId&&p.contactView==='group'&&requestedManagerId!==p.userId&&!(await c.query(`SELECT 1 FROM public.group_members gm1 JOIN public.access_groups g ON g.id=gm1.group_id AND g.organization_id=$1 AND g.active AND g.is_equipe JOIN public.group_members gm2 ON gm2.group_id=g.id WHERE gm1.user_id=$2 AND gm2.user_id=$3 LIMIT 1`,[p.orgId,p.userId,requestedManagerId])).rowCount)throw new HttpError(403,'forbidden','A visão Do meu grupo permite atribuir somente a membros de grupos Equipe ativos');
      const keys=Object.keys(v) as Field[];const cols=keys.map(k=>COL[k]);const values=keys.map(k=>v[k]);const placeholders=values.map((_,i)=>`$${i+2}`);
      const id=(await c.query<{id:string}>(`INSERT INTO public.companies (organization_id,${cols.join(',')}) VALUES ($1,${placeholders.join(',')}) RETURNING id`,[p.orgId,...values])).rows[0].id;
      const row=(await c.query(`${SELECT} WHERE co.organization_id=$1 AND co.id=$2`,[p.orgId,id])).rows[0];
      await audit(c,{orgId:p.orgId,actorId:p.userId,action:'company_created',objectType:'crm_company',objectId:id});return publicRow(row);
    }));}catch(e){duplicate(e);}
  });
  app.get('/api/companies/:id',async(req)=>{const p=await requireAuth(req);need(p,'contact.read');const id=uuid((req.params as {id:string}).id);return withTenant(pool,p.orgId,async(c)=>{const access=await lockAndLoadCompanyRead(c,p,['contact.read']);const row=(await c.query(`${SELECT} WHERE co.organization_id=$1 AND co.id=$2 AND ${contactVisibilitySql('co',access.contactView,3,4)}`,[p.orgId,id,p.orgId,p.userId])).rows[0];if(!row)throw new HttpError(404,'not_found','Empresa não encontrada');const page=await companyContactsPage(c,p.orgId,p.userId,access.contactView,id,null);return {...publicRow(row),contacts:page.items,contactsNextCursor:page.nextCursor};});});
  app.patch('/api/companies/:id/account-manager',async(req)=>{const p=await requireAuth(req);need(p,'contact.manager.edit');const id=uuid((req.params as {id:string}).id),b=(req.body??{}) as Record<string,unknown>;if(!Object.hasOwn(b,'accountManagerId'))bad('accountManagerId');const manager=b.accountManagerId===null||b.accountManagerId===''?null:uuid(b.accountManagerId);
    return withTenant(pool,p.orgId,async(c)=>{await lockUserAccessForWrite(c,p.orgId);if(manager){const valid=await c.query(`SELECT 1 FROM public.users u WHERE u.id=$1 AND u.organization_id=$2 AND u.status='ativo' AND ($3::text='all' OR ($3::text='mine' AND u.id=$4) OR ($3::text='group' AND (u.id=$4 OR EXISTS (SELECT 1 FROM public.group_members gm1 JOIN public.access_groups g ON g.id=gm1.group_id AND g.organization_id=$2 AND g.active AND g.is_equipe JOIN public.group_members gm2 ON gm2.group_id=g.id AND gm2.user_id=u.id WHERE gm1.user_id=$4))))`,[manager,p.orgId,p.contactView,p.userId]);if(!valid.rowCount)throw new HttpError(404,'not_found','Gerente ativo não encontrado no escopo permitido');}
      const row=(await c.query(`UPDATE public.companies co SET account_manager_id=$3,updated_at=now() WHERE co.id=$1 AND co.organization_id=$2 AND ${contactVisibilitySql('co',p.contactView,4,5)} AND EXISTS (SELECT 1 FROM public.users actor JOIN public.access_profiles profile ON profile.id=actor.profile_id JOIN public.access_profile_permissions grant_row ON grant_row.profile_id=profile.id AND grant_row.permission='contact.manager.edit' WHERE actor.id=$6 AND actor.organization_id=$2 AND actor.status='ativo' AND profile.active AND (profile.is_master OR profile.contact_view=$7)) RETURNING co.id`,[id,p.orgId,manager,p.orgId,p.userId,p.userId,p.contactView])).rows[0];if(!row)throw new HttpError(404,'not_found','Empresa não encontrada');await audit(c,{orgId:p.orgId,actorId:p.userId,action:'company_account_manager_changed',objectType:'crm_company',objectId:id});return {id,accountManagerId:manager};});});
  app.get('/api/companies/:id/contacts',async(req)=>{const p=await requireAuth(req);need(p,'contact.read');const id=uuid((req.params as {id:string}).id);const raw=scalarQuery(req.query as Record<string,unknown>,'cursor');return withTenant(pool,p.orgId,async(c)=>{const access=await lockAndLoadCompanyRead(c,p,['contact.read']);if(!(await c.query(`SELECT 1 FROM public.companies co WHERE co.organization_id=$1 AND co.id=$2 AND ${contactVisibilitySql('co',access.contactView,3,4)}`,[p.orgId,id,p.orgId,p.userId])).rowCount)throw new HttpError(404,'not_found','Empresa não encontrada');const after=raw===undefined?null:decodeContactCursor(raw);return companyContactsPage(c,p.orgId,p.userId,access.contactView,id,after);});});
  app.get('/api/companies/:id/timeline',async(req)=>{
    const p=await requireAuth(req);need(p,'contact.read');const id=uuid((req.params as {id:string}).id);
    const q=req.query as Record<string,unknown>;const limit=intQuery(scalarQuery(q,'limit'),'limit',1,100,50);
    const cursor=scalarQuery(q,'cursor');
    let cursorAt:string|null=null,cursorId:string|null=null;
    if(cursor!==undefined){
      if(cursor.length>256||!/^[A-Za-z0-9_-]+$/.test(cursor))bad('cursor');
      try{const decoded=Buffer.from(cursor,'base64url').toString('utf8');if(Buffer.from(decoded,'utf8').toString('base64url')!==cursor)bad('cursor');const parts=decoded.split('|');if(parts.length!==2||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/.test(parts[0])||!Number.isFinite(Date.parse(parts[0]))||new Date(parts[0]).toISOString().slice(0,19)!==parts[0].slice(0,19)||!UUID.test(parts[1]))bad('cursor');[cursorAt,cursorId]=parts;}catch{bad('cursor');}
    }
    return withTenant(pool,p.orgId,async(c)=>{
      const access=await lockAndLoadCompanyRead(c,p,['contact.read']);
      if(!(await c.query(`SELECT 1 FROM public.companies co WHERE co.organization_id=$1 AND co.id=$2 AND ${contactVisibilitySql('co',access.contactView,3,4)}`,[p.orgId,id,p.orgId,p.userId])).rowCount)throw new HttpError(404,'not_found','Empresa não encontrada');
      if(!access.permissions.has('contact.sensitive.read'))return {items:[],hasMore:false,nextCursor:null};
      const rows=(await c.query<{id:string;contact_id:string;contact_name:string;activity_type:string;description:string;occurred_at:Date;timeline_at:Date;cursor_at:string;state:string;responsible_name:string;reminder_offset_minutes:number|null}>(
        `SELECT a.id,a.contact_id,ct.full_name AS contact_name,a.activity_type,a.description,a.occurred_at,
                CASE WHEN a.state='completed' THEN a.completed_at ELSE a.occurred_at END AS timeline_at,
                to_char((CASE WHEN a.state='completed' THEN a.completed_at ELSE a.occurred_at END) AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS cursor_at,
                a.state,u.full_name AS responsible_name,a.reminder_offset_minutes
           FROM public.contact_professional cp
           JOIN public.contacts ct ON ct.id=cp.contact_id AND ct.organization_id=cp.organization_id
           JOIN public.contact_activities a ON a.contact_id=ct.id AND a.organization_id=ct.organization_id
           JOIN public.users u ON u.id=a.responsible_user_id AND u.organization_id=a.organization_id
          WHERE cp.organization_id=$1 AND cp.company_id=$2 AND ${contactVisibilitySql('ct',access.contactView,6,7)}
            AND ($3::timestamptz IS NULL OR (CASE WHEN a.state='completed' THEN a.completed_at ELSE a.occurred_at END,a.id)<($3::timestamptz,$4::uuid))
          ORDER BY timeline_at DESC,a.id DESC LIMIT $5`,[p.orgId,id,cursorAt,cursorId,limit+1,p.orgId,p.userId])).rows;
      const hasMore=rows.length>limit,items=rows.slice(0,limit),last=items.at(-1);
      return {items:items.map(a=>({id:a.id,contactId:a.contact_id,contactName:a.contact_name,type:a.activity_type,description:access.permissions.has('contact.sensitive.read')?a.description:null,occurredAt:a.timeline_at,state:a.state,responsibleName:a.responsible_name,reminderOffsetMinutes:a.reminder_offset_minutes})),hasMore,nextCursor:hasMore&&last?Buffer.from(`${last.cursor_at}|${last.id}`,'utf8').toString('base64url'):null};
    });
  });
  app.patch('/api/companies/:id',async(req)=>{const p=await requireAuth(req);need(p,'contact.write');const id=uuid((req.params as {id:string}).id),b=(req.body??{}) as Record<string,unknown>;if(!Object.keys(b).length)bad('body');const v=parse(b,true);if(Object.hasOwn(b,'accountManagerId'))need(p,'contact.manager.edit');if(!Object.keys(v).length)bad('body');
    if(Object.hasOwn(v,'accountManagerId')){const manager=v.accountManagerId as string|null;if(p.contactView==='mine'&&manager!==p.userId)throw new HttpError(403,'forbidden','A visão Só os meus permite atribuir somente ao próprio usuário');if(p.contactView==='group'&&manager&&manager!==p.userId){const inTeam=await withTenant(pool,p.orgId,async(c)=>(await c.query(`SELECT 1 FROM public.group_members gm1 JOIN public.access_groups g ON g.id=gm1.group_id AND g.organization_id=$1 AND g.active AND g.is_equipe JOIN public.group_members gm2 ON gm2.group_id=g.id WHERE gm1.user_id=$2 AND gm2.user_id=$3 LIMIT 1`,[p.orgId,p.userId,manager])).rowCount);if(!inTeam)throw new HttpError(403,'forbidden','A visão Do meu grupo permite atribuir somente a membros de grupos Equipe ativos');}}
    try{return await withTenant(pool,p.orgId,async(c)=>{const required:Permission[]=['contact.write'];if(Object.hasOwn(b,'accountManagerId'))required.push('contact.manager.edit');await lockAndVerifyCompanyWrite(c,p,required);if(v.accountManagerId){const u=(await c.query("SELECT 1 FROM public.users WHERE id=$1 AND status='ativo'",[v.accountManagerId])).rowCount;if(!u)bad('accountManagerId');}const keys=Object.keys(v) as Field[];if(keys.length){const sets=keys.map((k,i)=>`${COL[k]}=$${i+3}`).join(',');const vals=keys.map(k=>v[k]);const upd=await c.query(`UPDATE public.companies co SET ${sets},updated_at=now() WHERE co.id=$1 AND co.organization_id=$2 AND ${contactVisibilitySql('co',p.contactView,keys.length+3,keys.length+4)} RETURNING co.id`,[id,p.orgId,...vals,p.orgId,p.userId]);if(!upd.rowCount)throw new HttpError(404,'not_found','Empresa não encontrada');}const row=(await c.query(`${SELECT} WHERE co.organization_id=$1 AND co.id=$2 AND ${contactVisibilitySql('co',p.contactView,3,4)}`,[p.orgId,id,p.orgId,p.userId])).rows[0];if(!row)throw new HttpError(404,'not_found','Empresa não encontrada');await audit(c,{orgId:p.orgId,actorId:p.userId,action:'company_updated',objectType:'crm_company',objectId:id,detail:{fields:keys.length}});return publicRow(row);});}catch(e){duplicate(e);}
  });
  app.delete('/api/companies/:id',async(req,reply)=>{const p=await requireAuth(req);need(p,'contact.write');const id=uuid((req.params as {id:string}).id);await withTenant(pool,p.orgId,async(c)=>{await lockAndVerifyCompanyWrite(c,p,["contact.write"]);const row=(await c.query(`SELECT co.id FROM public.companies co WHERE co.organization_id=$1 AND co.id=$2 AND ${contactVisibilitySql('co',p.contactView,3,4)} FOR UPDATE`,[p.orgId,id,p.orgId,p.userId])).rows[0];if(!row)throw new HttpError(404,'not_found','Empresa não encontrada');const used=(await c.query('SELECT 1 FROM public.contact_professional WHERE company_id=$1 LIMIT 1',[id])).rowCount;if(used)throw new HttpError(409,'company_in_use','Empresa vinculada a contatos; inative o cadastro em vez de excluí-lo');await c.query('DELETE FROM public.companies WHERE id=$1',[id]);await audit(c,{orgId:p.orgId,actorId:p.userId,action:'company_deleted',objectType:'crm_company',objectId:id});});return reply.code(204).send();});
}

export function validateProfessional(body:Record<string,unknown>,_partial:boolean) {
  const out:Record<string,unknown>={};const has=(k:string)=>Object.hasOwn(body,k);
  if(has('activity')){const v=body.activity;if(v!==null&&v!==''&&(typeof v!=='string'||!ACTIVITIES.includes(v)))bad('activity');out.activity=v||null;}
  if(has('companyId')){const v=body.companyId;if(v!==null&&v!==''&&(typeof v!=='string'||!UUID.test(v)))bad('companyId');out.companyId=v||null;}
  if(has('jobTitle'))out.jobTitle=optionalText(body.jobTitle,'jobTitle',120);
  for(const k of ['workMobile','workPhone'] as const)if(has(k))out[k]=digits(body[k],k);
  if(has('workEmail'))out.workEmail=email(body.workEmail,'workEmail');
  return out;
}
