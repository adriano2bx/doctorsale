import type { FastifyInstance, FastifyRequest } from 'fastify';
import type pg from 'pg';
import { HttpError, withTenant } from './db.js';
import { audit } from './audit.js';
import type { Permission } from './permissions.js';
import type { Principal } from './app.js';
import { contactQualificationDefaults, requireContactOption } from './contact-qualification-options.js';
import { normalizeDigits, normalizeEmail } from './security.js';
import { contactVisibilitySql, loadUserAccess, lockUserAccessForWrite } from './access-scope.js';

interface Deps { pool:pg.Pool; requireAuth:(req:FastifyRequest)=>Promise<Principal>; need:(p:Principal,perm:Permission)=>void }
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_BYTES=1024*1024, MAX_ROWS=500, MAX_EXPORT=50000, MAX_BULK=100;
async function lockAndReloadContactOperationAccess(c:pg.PoolClient,p:Principal):Promise<Principal> {
  await lockUserAccessForWrite(c,p.orgId);
  const access=await loadUserAccess(c,p.userId);
  if(!access?.userActive) throw new HttpError(401,'unauthenticated','Sessão inválida');
  if(!access.profileActive) throw new HttpError(403,'forbidden','Permissão insuficiente');
  return {...p,profile:{...p.profile,isMaster:access.isMaster},contactView:access.contactView,permissions:access.permissions};
}
function csvRows(text:string):string[][] {
  const out:string[][]=[]; let row:string[]=[], value='', quoted=false, after=false;
  for(let i=0;i<text.length;i++) { const ch=text[i];
    if(quoted) { if(ch==='"'&&text[i+1]==='"'){value+='"';i++;} else if(ch==='"'){quoted=false;after=true;} else value+=ch; continue; }
    if(after&&ch!==','&&ch!=='\r'&&ch!=='\n') throw new HttpError(400,'invalid_csv_import','CSV inválido');
    if(ch==='"'){if(value)throw new HttpError(400,'invalid_csv_import','CSV inválido');quoted=true;}
    else if(ch===','){row.push(value);value='';after=false;}
    else if(ch==='\r'||ch==='\n'){row.push(value);value='';after=false;if(row.some(x=>x.trim()))out.push(row);row=[];if(ch==='\r'&&text[i+1]==='\n')i++;}
    else value+=ch;
  }
  if(quoted) throw new HttpError(400,'invalid_csv_import','CSV inválido');
  if(value||row.length||after){row.push(value);if(row.some(x=>x.trim()))out.push(row);} return out;
}
function cell(v:unknown):string { let s=v==null?'':String(v); if(/^[\s\u0000-\u001f]*[=+\-@]/.test(s))s="'"+s; return `"${s.replaceAll('"','""')}"`; }
function fail(message:string):never { throw new HttpError(400,'validation_error',message); }
function parseImport(raw:string) {
  const bytes=Buffer.from(raw,'utf8'); if(!bytes.length||bytes.length>MAX_BYTES)throw new HttpError(413,'invalid_csv_import','CSV vazio ou maior que 1 MiB');
  let decoded:string; try { decoded=new TextDecoder('utf-8',{fatal:true}).decode(bytes).replace(/^\uFEFF/,''); } catch { fail('CSV deve estar em UTF-8'); }
  const rows=csvRows(decoded); if(rows.length<2||rows.length-1>MAX_ROWS)throw new HttpError(413,'invalid_csv_import','Importação exige cabeçalho e permite até 500 linhas');
  const header=rows[0].map(x=>x.trim()); const allowed=['Nome','Celular','E-mail','Tipo de e-mail','Origem','Relacionamento','Categoria'];
  if(new Set(header).size!==header.length||header.some(x=>!allowed.includes(x))||!['Nome','Celular'].every(x=>header.includes(x)))fail('Cabeçalho CSV inválido. Colunas aceitas: Nome, Celular, E-mail, Tipo de e-mail, Origem, Relacionamento, Categoria.');
  const ix=(key:string)=>header.indexOf(key); const parsed=rows.slice(1).map((r,i)=>{
    if(r.length!==header.length)fail(`Linha ${i+2}: quantidade de colunas inválida`);
    const get=(k:string)=>ix(k)<0?'':r[ix(k)].trim(); const fullName=get('Nome'), phone=normalizeDigits(get('Celular')), email=get('E-mail');
    if(fullName.length<3||fullName.length>120||!/^\d{10,13}$/.test(phone))fail(`Linha ${i+2}: nome ou celular inválido`);
    if(email&&(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254))fail(`Linha ${i+2}: e-mail inválido`);
    const emailType=get('Tipo de e-mail')||'Individual'; if(!['Individual','Coletivo'].includes(emailType))fail(`Linha ${i+2}: tipo de e-mail inválido`);
    return {line:i+2,fullName,phone,email:email?normalizeEmail(email):null,emailType,origin:get('Origem')||null,relationship:get('Relacionamento')||null,category:get('Categoria')||null};
  });
  for(const r of parsed){const seenPhones=new Set(parsed.filter(x=>x.line<r.line).map(x=>x.phone));if(seenPhones.has(r.phone))throw new HttpError(409,'duplicate_contact_import',`Arquivo contém celular repetido (linha ${r.line})`);}
  const seenIndividualEmails=new Set<string>();for(const r of parsed){if(r.email&&r.emailType==='Individual'){if(seenIndividualEmails.has(r.email))throw new HttpError(409,'duplicate_contact_import',`Arquivo contém e-mail individual repetido (linha ${r.line})`);seenIndividualEmails.add(r.email);}}
  return parsed;
}

export function registerContactOperations(app:FastifyInstance,{pool,requireAuth,need}:Deps):void {
  app.post<{Body:{csv?:string};Querystring:{preview?:string}}>('/api/contacts/import.csv',{bodyLimit:MAX_BYTES+4096},async(req,reply)=>{
    const p=await requireAuth(req);need(p,'contact.write');need(p,'contact.import');
    // The uniqueness check is organization-wide. A narrower view would let an importer
    // probe whether a hidden phone/email exists by comparing preview success with 409.
    if(p.contactView!=='all')throw new HttpError(403,'contact_view_required','Importação exige visão de todos os contatos para evitar revelar duplicidades fora do seu escopo');
    if(typeof req.body?.csv!=='string')fail('Conteúdo CSV ausente'); const rows=parseImport(req.body.csv); const preview=req.query.preview==='true';
    const result=await withTenant(pool,p.orgId,async(c)=>{
      const current=await lockAndReloadContactOperationAccess(c,p);need(current,'contact.write');need(current,'contact.import');
      if(current.contactView!=='all')throw new HttpError(403,'contact_view_required','Importação exige visão de todos os contatos para evitar revelar duplicidades fora do seu escopo');
      // Mesma trava das criações manuais: impede que duas importações simultâneas passem a checagem juntas.
      await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1::text,14014))',[p.orgId]);
      const defaults=await contactQualificationDefaults(c,p.orgId);
      for(const r of rows){const relationship=r.relationship??defaults.relationship,category=r.category??defaults.category;
        await requireContactOption(c,p.orgId,'relationship',relationship);await requireContactOption(c,p.orgId,'category',category);
        if(r.origin)await requireContactOption(c,p.orgId,'origin',r.origin);
      }
      const phones=rows.map(x=>x.phone),individualEmails=rows.flatMap(x=>x.email&&x.emailType==='Individual'?[x.email]:[]);
      const duplicate=await c.query<{phone_digits:string;email_norm:string|null}>(`SELECT phone_digits,email_norm FROM public.contacts WHERE organization_id=$1 AND (phone_digits=ANY($2::text[]) OR (email_type='Individual' AND email_norm=ANY($3::text[]))) LIMIT 1`,[p.orgId,phones,individualEmails]);
      if(duplicate.rowCount)throw new HttpError(409,'duplicate_contact_import','Um ou mais contatos já existem. Nenhuma linha foi importada.');
      if(!preview){for(const r of rows){const status=defaults.status,relationship=r.relationship??defaults.relationship,category=r.category??defaults.category;
        // Import requires contact_view=all, so the imported records stay without a manager.
        const managerId=null;
        const id=(await c.query<{id:string}>(`INSERT INTO public.contacts(organization_id,full_name,phone_digits,email_norm,email_type,status,origin,relationship,category,account_manager_id)
          VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,[p.orgId,r.fullName,r.phone,r.email,r.emailType,status,r.origin,relationship,category,managerId])).rows[0].id;
        await c.query(`INSERT INTO public.contact_status_history(organization_id,contact_id,previous_status,new_status,reason,actor_user_id) VALUES($1,$2,NULL,$3,'Cadastro importado',$4)`,[p.orgId,id,status,current.userId]);
      } await audit(c,{orgId:p.orgId,actorId:current.userId,action:'contacts_imported',objectType:'contacts',detail:{count:rows.length}});}
      return {count:rows.length};
    }).catch((error:unknown)=>{if((error as {code?:string})?.code==='23505')throw new HttpError(409,'duplicate_contact_import','Um ou mais contatos coincidem com cadastros atuais. Nenhuma linha foi importada.');throw error;}); return reply.code(preview?200:201).header('cache-control','no-store').send({...result,preview});
  });

  app.post<{Body:{status?:string;origin?:string;relationship?:string;category?:string;convenio?:string;firstContact?:boolean;search?:string}}>('/api/contacts/export.csv',async(req,reply)=>{
    const p=await requireAuth(req);need(p,'contact.read');need(p,'contact.export');const f=req.body??{};
    const filters=['status','origin','relationship','category'] as const;for(const k of filters)if(f[k]!==undefined&&f[k]!==null&&(typeof f[k]!=='string'||f[k]!.length>80))fail(`Filtro ${k} inválido`);
    if(f.search!==undefined&&(typeof f.search!=='string'||f.search.length<3||f.search.length>254))fail('Busca de exportação deve ter de 3 a 254 caracteres');
    if(f.firstContact!==undefined&&typeof f.firstContact!=='boolean')fail('Filtro de primeiro contato inválido');
    if(f.convenio!==undefined&&f.convenio!==null&&f.convenio!==''){if(typeof f.convenio!=='string'||p.orgType!=='saude')fail('Filtro de convênio indisponível para esta organização');need(p,'contact.sensitive.read');if(f.convenio.length>80)fail('Filtro de convênio inválido');}
    const search=typeof f.search==='string'?f.search.trim().toLocaleLowerCase('pt-BR'):'';if(f.search!==undefined&&search.length<3)fail('Busca de exportação deve ter ao menos 3 caracteres');
    const escaped=search.replace(/[\\%_]/g,ch=>`\\${ch}`),digits=normalizeDigits(search);
    const convenio=f.convenio?f.convenio:null;
    const result=await withTenant(pool,p.orgId,async(c)=>{
      const current=await lockAndReloadContactOperationAccess(c,p);need(current,'contact.read');need(current,'contact.export');
      if(convenio)need(current,'contact.sensitive.read');
      const visible=contactVisibilitySql('ct',current.contactView,11,12);
      for(const k of filters)if(f[k])await requireContactOption(c,p.orgId,k,f[k]!,true);
      const rows=(await c.query<any>(`SELECT ct.full_name,ct.phone_digits,ct.email_norm,ct.email_type,ct.status,ct.origin,ct.relationship,ct.category,ct.created_at FROM public.contacts ct
      ${convenio?'LEFT JOIN public.contact_sensitive cs ON cs.contact_id=ct.id AND cs.organization_id=ct.organization_id':''}
      WHERE ct.organization_id=$1 AND ${visible} AND ($2::text IS NULL OR ct.status=$2) AND ($3::text IS NULL OR ct.origin=$3) AND ($4::text IS NULL OR ct.relationship=$4) AND ($5::text IS NULL OR ct.category=$5)
        AND ($6::text IS NULL OR lower(ct.full_name) LIKE $6 ESCAPE '\\' OR lower(COALESCE(ct.email_norm,'')) LIKE $6 ESCAPE '\\' OR ($7<>'' AND ct.phone_digits LIKE $8 ESCAPE '\\'))
        AND (NOT $9::boolean OR ct.first_contact_active) ${convenio?'AND cs.convenio=$10':'AND $10::text IS NULL'}
      ORDER BY ct.full_name,ct.id LIMIT ${MAX_EXPORT+1}`,[p.orgId,f.status||null,f.origin||null,f.relationship||null,f.category||null,search?`%${escaped}%`:null,digits.length>=3?digits:'',`%${digits}%`,f.firstContact===true,convenio,p.orgId,p.userId])).rows;
      if(rows.length>MAX_EXPORT)throw new HttpError(413,'export_limit_exceeded','Refine os filtros: exportação limitada a 50.000 contatos.');
      await audit(c,{orgId:p.orgId,actorId:current.userId,action:'contacts_exported',objectType:'contacts',detail:{count:rows.length}});
      const header=['Nome','Celular','E-mail','Tipo de e-mail','Status','Origem','Relacionamento','Categoria','Criado em'];const lines=[header.map(cell).join(',')];
      for(const r of rows)lines.push([r.full_name,r.phone_digits,r.email_norm,r.email_type,r.status,r.origin,r.relationship,r.category,r.created_at instanceof Date?r.created_at.toISOString():r.created_at].map(cell).join(','));
      return {csv:`\uFEFF${lines.join('\r\n')}\r\n`,count:rows.length};});
    const date=new Date().toISOString().slice(0,10);return reply.type('text/csv; charset=utf-8').header('cache-control','no-store').header('content-disposition',`attachment; filename="doctorsale-contatos-${date}.csv"`).send(result.csv);
  });

  app.post<{Body:{contactIds?:unknown;action?:unknown;accountManagerId?:unknown;tagId?:unknown;listId?:unknown}}>('/api/contacts/bulk',async(req)=>{
    const p=await requireAuth(req);need(p,'contact.read');need(p,'contact.bulk.manage');const b=req.body??{};
    if(!Array.isArray(b.contactIds)||b.contactIds.length<1||b.contactIds.length>MAX_BULK||!b.contactIds.every(x=>typeof x==='string'&&UUID.test(x)))fail('Selecione de 1 a 100 contatos válidos');
    const ids=[...new Set(b.contactIds as string[])];if(ids.length!==b.contactIds.length)fail('Contatos repetidos na seleção');
    if(b.action==='assign_manager') {need(p,'contact.manager.edit');if(b.accountManagerId!==null&&b.accountManagerId!==''&&(typeof b.accountManagerId!=='string'||!UUID.test(b.accountManagerId)))fail('Gerente inválido');}
    else if(b.action==='apply_tag'){need(p,'contact.write');need(p,'contact.sensitive.read');if(typeof b.tagId!=='string'||!UUID.test(b.tagId))fail('Tag inválida');}
    else if(b.action==='add_to_list'||b.action==='remove_from_list'){need(p,'lst.edit');if(typeof b.listId!=='string'||!UUID.test(b.listId))fail('Lista inválida');}
    else fail('Ação em lote inválida');
    return withTenant(pool,p.orgId,async(c)=>{const current=await lockAndReloadContactOperationAccess(c,p);need(current,'contact.read');need(current,'contact.bulk.manage');
      if(b.action==='assign_manager')need(current,'contact.manager.edit');
      else if(b.action==='apply_tag'){need(current,'contact.write');need(current,'contact.sensitive.read');}
      else need(current,'lst.edit');
      const visible=contactVisibilitySql('ct',current.contactView,3,4);
      const found=(await c.query<{id:string}>(`SELECT ct.id FROM public.contacts ct WHERE ct.organization_id=$1 AND ct.id=ANY($2::uuid[]) AND ${visible} FOR UPDATE`,[p.orgId,ids,p.orgId,current.userId])).rows;
      if(found.length!==ids.length)throw new HttpError(404,'not_found','Um ou mais contatos não estão disponíveis');
      if(b.action==='assign_manager'){const manager=b.accountManagerId||null;if(manager&&!(await c.query(`SELECT 1 FROM public.users u WHERE u.id=$1 AND u.organization_id=$2 AND u.status='ativo'
        AND ($3::text='all' OR ($3::text='mine' AND u.id=$4) OR ($3::text='group' AND (u.id=$4 OR EXISTS (SELECT 1 FROM public.group_members gm1 JOIN public.access_groups g ON g.id=gm1.group_id AND g.organization_id=$2 AND g.active AND g.is_equipe JOIN public.group_members gm2 ON gm2.group_id=g.id AND gm2.user_id=u.id WHERE gm1.user_id=$4))))`,[manager,p.orgId,current.contactView,current.userId])).rowCount)fail('Gerente ativo não encontrado no escopo permitido');
        await c.query(`UPDATE public.contacts SET account_manager_id=$3,updated_at=now() WHERE organization_id=$1 AND id=ANY($2::uuid[])`,[p.orgId,ids,manager]);
      }else if(b.action==='apply_tag'){const tag=(await c.query(`SELECT id FROM public.tags WHERE id=$1 AND organization_id=$2 AND tag_type='contact' AND active`,[b.tagId,p.orgId])).rowCount;if(!tag)throw new HttpError(404,'not_found','Tag de contato não encontrada');
        await c.query(`INSERT INTO public.contact_tags(organization_id,contact_id,tag_id) SELECT $1,unnest($2::uuid[]),$3 ON CONFLICT DO NOTHING`,[p.orgId,ids,b.tagId]);}
      else {const list=(await c.query<{id:string;status:string;revision:number}>(`SELECT id,status,revision FROM public.lst_lists WHERE id=$1 AND organization_id=$2 FOR UPDATE`,[b.listId,p.orgId])).rows[0];
        if(!list)throw new HttpError(404,'not_found','Lista não encontrada');if(list.status!=='draft')throw new HttpError(409,'list_not_draft','Só é possível alterar contatos em listas no estado rascunho');
        const changed= b.action==='add_to_list'
          ? (await c.query(`INSERT INTO public.lst_list_contacts(organization_id,list_id,contact_id,added_by_user_id) SELECT $1,$2,unnest($3::uuid[]),$4 ON CONFLICT DO NOTHING`,[p.orgId,b.listId,ids,p.userId])).rowCount??0
          : (await c.query(`DELETE FROM public.lst_list_contacts WHERE organization_id=$1 AND list_id=$2 AND contact_id=ANY($3::uuid[])`,[p.orgId,b.listId,ids])).rowCount??0;
        if(changed)await c.query(`UPDATE public.lst_lists SET revision=revision+1,updated_at=now() WHERE organization_id=$1 AND id=$2`,[p.orgId,b.listId]);
        await audit(c,{orgId:p.orgId,actorId:current.userId,action:b.action==='add_to_list'?'contacts_bulk_added_to_list':'contacts_bulk_removed_from_list',objectType:'lst_list',objectId:list.id,detail:{count:changed}});return {count:changed};
      }
      await audit(c,{orgId:p.orgId,actorId:current.userId,action:b.action==='assign_manager'?'contacts_bulk_manager_assigned':'contacts_bulk_tag_applied',objectType:'contacts',detail:{count:ids.length}});return {count:ids.length};
    });
  });
}
