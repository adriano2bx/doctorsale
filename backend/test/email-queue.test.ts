/**
 * Testes focais de Meus E-mails · busca por texto (EML-15). Dados 100% sintéticos (.example.test, marcadores SINT15/OUTRO15/ORG15).
 * Parte pura (normalização, limite e escape) roda sempre. Parte com API e PostgreSQL exige DATABASE_URL (privilegiado, fixtures)
 * e DATABASE_APP_URL (papel doctorsale_app, usado pela app); sem as duas, o bloco é marcado como skip.
 * Nenhuma conexão externa, nenhum e-mail real, nenhuma chamada a provedor.
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import pg from 'pg';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.js';
import type { AppConfig } from '../src/config.js';
import { hashPassword } from '../src/security.js';
import { insertEmailFixture, parseSearchQuery, searchClause, searchLikePattern, SEARCH_MAX_LENGTH } from '../src/email-queue.js';
import { withTenant } from '../src/db.js';

const ORIGIN = 'http://127.0.0.1:18080';
const PASSWORD = `senha-${randomBytes(12).toString('hex')}`; // gerada por execução; não armazenada como literal

function expectHttp(status: number, code: string) {
  return (err: unknown) => {
    const e = err as { status?: number; code?: string };
    return e.status === status && e.code === code;
  };
}

describe('EML-15 · normalização da busca (sem banco)', () => {
  it('vazio, ausente e só espaços equivalem a sem busca', () => {
    assert.equal(parseSearchQuery(undefined), null);
    assert.equal(parseSearchQuery(''), null);
    assert.equal(parseSearchQuery(' \t  '), null);
  });

  it('colapsa espaços internos e remove as pontas', () => {
    assert.equal(parseSearchQuery('  retorno \t  de\n exame  '), 'retorno de exame');
  });

  it('aceita exatamente 200 caracteres e conta caracteres Unicode, não bytes', () => {
    assert.equal(parseSearchQuery('x'.repeat(SEARCH_MAX_LENGTH)), 'x'.repeat(200));
    assert.equal(parseSearchQuery('é'.repeat(200)), 'é'.repeat(200));
  });

  it('rejeita 201 caracteres depois da normalização', () => {
    assert.throws(() => parseSearchQuery('x'.repeat(201)), expectHttp(400, 'validation_error'));
    assert.throws(() => parseSearchQuery('é'.repeat(201)), expectHttp(400, 'validation_error'));
  });

  it('rejeita não-texto (lista de valores) e caracteres de controle', () => {
    assert.throws(() => parseSearchQuery(['a', 'b']), expectHttp(400, 'validation_error'));
    assert.throws(() => parseSearchQuery('a\u0001b'), expectHttp(400, 'validation_error'));
    assert.throws(() => parseSearchQuery('a\u007fb'), expectHttp(400, 'validation_error'));
  });

  it('MK-83: a cláusula consulta contatos só com contact.read; sem ela, a tabela nem aparece no SQL', () => {
    const withoutContact = searchClause('$3', false, 'none');
    const withContact = searchClause('$3', true, 'all');
    const mineContacts = searchClause('$3', true, 'mine');
    assert.ok(!/public\.contacts/.test(withoutContact), 'sem contact.read não há consulta a contatos');
    assert.ok(/public\.contacts/.test(withContact), 'com contact.read há consulta a contatos');
    assert.ok(withContact.includes('d.id <> c.id'), 'endereço duplicado não casa nome de contato');
    assert.ok(withContact.includes('c.organization_id = $1::uuid') && withContact.includes('$2::uuid IS NOT NULL'),
      'contatos consultados respeitam tenant e ator da consulta');
    assert.ok(mineContacts.includes('c.account_manager_id = $2::uuid'), 'visão mine limita a correspondência ao gerente atual');
    for (const sql of [withoutContact, withContact]) {
      assert.ok(sql.includes('public.email_thread_messages') && sql.includes('public.tags'), 'respostas e tags entram na busca');
      assert.ok(sql.includes("ESCAPE '\\'"), 'ESCAPE explícito');
      assert.ok(!/Resposta|Contato Unico/.test(sql), 'nenhum texto do usuário é concatenado ao SQL');
    }
  });

  it('escapa %, _ e barra invertida como literais no padrão ILIKE', () => {
    assert.equal(searchLikePattern('100%'), '%100\\%%');
    assert.equal(searchLikePattern('a_b'), '%a\\_b%');
    assert.equal(searchLikePattern('a\\b'), String.raw`%a\\b%`);
    assert.equal(searchLikePattern('%_\\'), String.raw`%\%\_\\%`);
  });
});

describe('EML-15 · busca por texto em Meus E-mails (API + PostgreSQL descartável)', { skip: !(process.env.DATABASE_URL && process.env.DATABASE_APP_URL) && 'defina DATABASE_URL e DATABASE_APP_URL' }, () => {
  let app: FastifyInstance;
  let admin: pg.Pool;
  let appPool: pg.Pool;
  const stamp = Date.now().toString(36);
  const ids: Record<string, string> = {};
  const cookies: Record<string, string> = {};
  let tagEmail = '';
  let reasonId = '';

  async function login(slug: string, email: string): Promise<string> {
    const res = await app.inject({ method: 'POST', url: '/api/auth/login', headers: { origin: ORIGIN }, payload: { orgSlug: slug, email, password: PASSWORD } });
    if (res.statusCode !== 200) throw new Error(`login falhou: ${res.statusCode}`);
    return res.cookies.find((c) => c.name === 'ds_session')?.value ?? '';
  }

  async function queue(actor: string | null, query: Record<string, string | string[]>) {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(query)) for (const item of Array.isArray(v) ? v : [v]) params.append(k, item);
    return app.inject({
      method: 'GET',
      url: `/api/email/queue?${params.toString()}`,
      cookies: actor ? { ds_session: actor } : undefined,
    });
  }

  const subjects = (res: { json(): any }) => (res.json().items as Array<{ subject: string }>).map((i) => i.subject).sort();
  const idsOf = (res: { json(): any }) => (res.json().items as Array<{ id: string }>).map((i) => i.id).sort();

  before(async () => {
    admin = new pg.Pool({ connectionString: process.env.DATABASE_URL });
    appPool = new pg.Pool({ connectionString: process.env.DATABASE_APP_URL, options: '-c timezone=America/Sao_Paulo' });
    app = await buildApp(
      {
        env: 'development', port: 3000, publicOrigin: ORIGIN, cookieSecure: false, sessionTtlHours: 8, simulatedChannel: false,
        loginThrottleKey: Buffer.alloc(32, 9),
        db: { host: 'db', port: 5432, database: 'doctorsale', user: 'doctorsale_app', password: 'nao-usado' },
      } as AppConfig,
      appPool,
      '0044',
      await hashPassword('dummy-login-password'),
    );

    const orgA = (await admin.query("INSERT INTO organizations(slug, name, org_type) VALUES($1, 'Org EML-15 A', 'saude') RETURNING id", [`eml15-a-${stamp}`])).rows[0].id;
    const orgB = (await admin.query("INSERT INTO organizations(slug, name, org_type) VALUES($1, 'Org EML-15 B', 'saude') RETURNING id", [`eml15-b-${stamp}`])).rows[0].id;
    await admin.query('SELECT public.access_create_default_profiles($1)', [orgA]);
    await admin.query('SELECT public.access_create_default_profiles($1)', [orgB]);
    const profile = async (org: string) => {
      const p = (await admin.query(
        `INSERT INTO access_profiles(organization_id, name, is_master, conversation_view) VALUES($1, $2, false, 'mine') RETURNING id`,
        [org, `EML15-${stamp}`])).rows[0].id;
      for (const perm of ['conv.view', 'conv.close']) {
        await admin.query('INSERT INTO access_profile_permissions(organization_id, profile_id, permission) VALUES($1, $2, $3)', [org, p, perm]);
      }
      return p;
    };
    const profA = await profile(orgA);
    const profB = await profile(orgB);
    const hash = await hashPassword(PASSWORD);
    const user = async (org: string, prof: string, email: string) => (await admin.query(
      `INSERT INTO users(organization_id, email_norm, full_name, password_hash, profile_id, role, created_at)
       VALUES($1, $2, 'Usuário EML-15', $3, $4, 'agente', now()) RETURNING id`, [org, email, hash, prof])).rows[0].id;
    ids.u1 = await user(orgA, profA, `u1-${stamp}@eml15.example.test`);
    ids.u2 = await user(orgA, profA, `u2-${stamp}@eml15.example.test`);
    ids.u3 = await user(orgB, profB, `u3-${stamp}@eml15.example.test`);
    cookies.u1 = await login(`eml15-a-${stamp}`, `u1-${stamp}@eml15.example.test`);
    cookies.u2 = await login(`eml15-a-${stamp}`, `u2-${stamp}@eml15.example.test`);
    cookies.u3 = await login(`eml15-b-${stamp}`, `u3-${stamp}@eml15.example.test`);

    tagEmail = (await admin.query(
      `INSERT INTO tags(organization_id, name, tag_type, color, active) VALUES($1, 'Tag EML-15 teste', 'email', '#2E7D32', true) RETURNING id`,
      [orgA])).rows[0].id;
    reasonId = (await admin.query(
      `INSERT INTO email_close_reasons(organization_id, name, active) VALUES($1, 'Motivo EML-15 teste', true) RETURNING id`, [orgA])).rows[0].id;

    const fx = (org: string, owner: string, direction: 'recebido' | 'enviado', subject: string, address: string, body: string, read = false) =>
      insertEmailFixture(admin, {
        orgId: org, ownerUserId: owner, address: `caixa-${owner.slice(0, 8)}@eml15.example.test`, direction,
        subject, counterpartAddress: address, bodyText: body, read,
      }, { NODE_ENV: 'test' } as NodeJS.ProcessEnv);

    // Caixa do usuário 1 (org A). Dados sintéticos; "_", "%" e "\" aparecem como texto literal.
    ids.i1 = await fx(orgA, ids.u1, 'recebido', 'Retorno de exame SINT15', 'alfa.sint15@contato.example.test', 'Resultado sintético com valor de referência.');
    ids.i2 = await fx(orgA, ids.u1, 'recebido', 'Orçamento de consulta', 'beta.sint15@contato.example.test', 'Desconto de 100% sintético para teste.', true);
    ids.i3 = await fx(orgA, ids.u1, 'recebido', 'Código de acesso', 'gamma.sint15@contato.example.test', 'Referência codigo_ABC para teste.');
    ids.i4 = await fx(orgA, ids.u1, 'recebido', 'Código de acesso alternativo', 'delta.sint15@contato.example.test', 'Referência codigoxABC para teste.');
    ids.i5 = await fx(orgA, ids.u1, 'recebido', 'Caminho C:\\teste', 'eps.sint15@contato.example.test', 'Linha com barra \\ invertida.');
    ids.i6 = await fx(orgA, ids.u1, 'enviado', 'Retorno enviado SINT15', 'alfa.sint15@contato.example.test', 'Mensagem enviada sintética.');
    ids.i7 = await fx(orgA, ids.u1, 'recebido', 'Encerrado SINT15', 'zeta.sint15@contato.example.test', 'Caso encerrado sintético.');
    await admin.query(
      `UPDATE email_items SET state = 'encerrado', close_reason_id = $2, closed_at = now(), closed_by_user_id = $3 WHERE id = $1`,
      [ids.i7, reasonId, ids.u1]);
    await admin.query(
      'INSERT INTO email_item_tags(organization_id, item_id, tag_id, applied_by_user_id) VALUES($1, $2, $3, $4)',
      [orgA, ids.i2, tagEmail, ids.u1]);

    // Caixa do usuário 2 (mesma org): mesmos assunto e endereço que a do usuário 1, marcador próprio OUTRO15.
    ids.j1 = await fx(orgA, ids.u2, 'recebido', 'Retorno de exame SINT15', 'outro.sint15@contato.example.test', 'Caixa de outro usuário, marcador OUTRO15.');
    ids.j2 = await fx(orgA, ids.u2, 'recebido', 'Caixa do agente B', 'outro2.sint15@contato.example.test', 'Texto com OUTRO15 e nada mais.');

    // Caixa do usuário 3 (outra organização): marcador ORG15.
    ids.k1 = await fx(orgB, ids.u3, 'recebido', 'Retorno de exame SINT15', 'org.sint15@contato.example.test', 'Outra organização ORG15.');

    // MK-83 (EML-15): contatos, tags por nome, respostas e usuários com e sem contact.read. Dados sintéticos, marcador MK83.
    const profileWith = async (org: string, perms: string[], contactView = 'all') => {
      const p = (await admin.query(
        `INSERT INTO access_profiles(organization_id, name, is_master, conversation_view, contact_view) VALUES($1, $2, false, 'mine', $3) RETURNING id`,
        [org, `EML15MK83-${stamp}-${perms.length}-${contactView}`, contactView])).rows[0].id;
      for (const perm of perms) {
        await admin.query('INSERT INTO access_profile_permissions(organization_id, profile_id, permission) VALUES($1, $2, $3)', [org, p, perm]);
      }
      return p;
    };
    const profContacts = await profileWith(orgA, ['conv.view', 'contact.read']);
    const profNoContacts = await profileWith(orgA, ['conv.view']);
    const profContactsB = await profileWith(orgB, ['conv.view', 'contact.read']);
    const profContactsMine = await profileWith(orgA, ['conv.view', 'contact.read'], 'mine');
    ids.u4 = await user(orgA, profContacts, `u4-${stamp}@eml15.example.test`);
    ids.u5 = await user(orgB, profContactsB, `u5-${stamp}@eml15.example.test`);
    ids.u6 = await user(orgA, profNoContacts, `u6-${stamp}@eml15.example.test`);
    ids.u7 = await user(orgA, profContactsMine, `u7-${stamp}@eml15.example.test`);
    cookies.u4 = await login(`eml15-a-${stamp}`, `u4-${stamp}@eml15.example.test`);
    cookies.u5 = await login(`eml15-b-${stamp}`, `u5-${stamp}@eml15.example.test`);
    cookies.u6 = await login(`eml15-a-${stamp}`, `u6-${stamp}@eml15.example.test`);
    cookies.u7 = await login(`eml15-a-${stamp}`, `u7-${stamp}@eml15.example.test`);

    // Contatos da organização A: endereço único; endereço duplicado (dois contatos, um Coletivo); contato da organização B
    // com o MESMO endereço do contato único da A (não pode vazar entre organizações).
    // status, relationship e category não têm padrão desde 0013: a inserção informa valores configurados da organização.
    const contact = (org: string, name: string, phone: string, email: string, type = 'Individual', managerId: string | null = null) => admin.query(
      `INSERT INTO contacts(organization_id, full_name, phone_digits, email_norm, email_type, status, relationship, category, account_manager_id)
       VALUES($1, $2, $3, $4, $5, 'Ativo', 'Cliente', 'Contato Frio', $6)`,
      [org, name, phone, email, type, managerId]);
    await contact(orgA, 'Contato Unico MK83', '5511900010001', 'unico.mk83@contato.example.test', 'Individual', ids.u4);
    await contact(orgA, 'Dupla Um MK83', '5511900010002', 'dup.mk83@contato.example.test', 'Coletivo');
    await contact(orgA, 'Dupla Dois MK83', '5511900010003', 'dup.mk83@contato.example.test');
    await contact(orgB, 'Externo MK83', '5511900020001', 'unico.mk83@contato.example.test');

    ids.c1 = await fx(orgA, ids.u4, 'recebido', 'Assunto comum MK83', 'unico.mk83@contato.example.test', 'Corpo neutro MK83.');
    ids.c2 = await fx(orgA, ids.u4, 'recebido', 'Assunto duplicado MK83', 'dup.mk83@contato.example.test', 'Corpo neutro MK83.');
    ids.c3 = await fx(orgA, ids.u6, 'recebido', 'Assunto comum MK83', 'unico.mk83@contato.example.test', 'Corpo neutro MK83.');
    ids.c4 = await fx(orgB, ids.u5, 'recebido', 'Assunto comum MK83', 'unico.mk83@contato.example.test', 'Corpo neutro MK83.');
    ids.c5 = await fx(orgA, ids.u7, 'recebido', 'Assunto visibilidade MK83', 'unico.mk83@contato.example.test', 'Corpo neutro visibilidade MK83.');
    // Caixa do usuário 4 é a única com a tag e as respostas de teste desta seção.
    ids.orgA = orgA;
    ids.orgB = orgB;
    ids.tagPriority = (await admin.query(
      `INSERT INTO tags(organization_id, name, tag_type, color, active) VALUES($1, 'Etiqueta MK83 Prioritária', 'email', '#2E7D32', true) RETURNING id`,
      [orgA])).rows[0].id;
    const tagLote = (await admin.query(
      `INSERT INTO tags(organization_id, name, tag_type, color, active) VALUES($1, 'Lote_MK83 A', 'email', '#2E7D32', true) RETURNING id`,
      [orgA])).rows[0].id;
    await admin.query('INSERT INTO email_item_tags(organization_id, item_id, tag_id, applied_by_user_id) VALUES($1, $2, $3, $4)',
      [orgA, ids.c1, ids.tagPriority, ids.u4]);
    await admin.query('INSERT INTO email_item_tags(organization_id, item_id, tag_id, applied_by_user_id) VALUES($1, $2, $3, $4)',
      [orgA, ids.c2, tagLote, ids.u4]);
    // Respostas: recebida (sem autor) na caixa do usuário 6; enviada (com autor) e com "%" na caixa do usuário 4; com "_" no c2.
    await admin.query(`INSERT INTO email_thread_messages(organization_id, item_id, direction, body_text) VALUES($1, $2, 'recebida', $3)`,
      [orgA, ids.c3, 'Resposta sintética MK83 sobre o pedido.']);
    await admin.query(`INSERT INTO email_thread_messages(organization_id, item_id, direction, author_user_id, body_text) VALUES($1, $2, 'enviada', $3, $4)`,
      [orgA, ids.c1, ids.u4, 'Resposta enviada 100% MK83 confirmada.']);
    await admin.query(`INSERT INTO email_thread_messages(organization_id, item_id, direction, body_text) VALUES($1, $2, 'recebida', $3)`,
      [orgA, ids.c2, 'Protocolo PROT_MK83 emitido.']);
  });

  after(async () => {
    await app?.close();
    await admin?.end();
    await appPool?.end();
  });

  it('sem sessão, busca retorna 401 antes de qualquer leitura', async () => {
    const res = await queue(null, { q: 'SINT15' });
    assert.equal(res.statusCode, 401);
  });

  it('assunto, endereço e corpo: a busca encontra cada campo, sem diferenciar maiúsculas', async () => {
    const bySubject = await queue(cookies.u1, { q: 'RETORNO DE EXAME' });
    assert.equal(bySubject.statusCode, 200);
    assert.deepEqual(idsOf(bySubject), [ids.i1].sort());

    const byAddress = await queue(cookies.u1, { q: 'Gamma.SINT15@Contato' });
    assert.deepEqual(idsOf(byAddress), [ids.i3].sort());

    const byBody = await queue(cookies.u1, { q: 'valor de refer' });
    assert.deepEqual(idsOf(byBody), [ids.i1].sort());
  });

  it('espaços excedentes são normalizados antes da busca', async () => {
    const res = await queue(cookies.u1, { q: '   retorno    de  EXAME  ' });
    assert.deepEqual(idsOf(res), [ids.i1].sort());
  });

  it('busca vazia ou só com espaços lista igual à fila sem busca', async () => {
    const base = await queue(cookies.u1, { view: 'recebidos' });
    const empty = await queue(cookies.u1, { view: 'recebidos', q: '' });
    const blank = await queue(cookies.u1, { view: 'recebidos', q: '    ' });
    assert.deepEqual(empty.json(), base.json());
    assert.deepEqual(blank.json(), base.json());
  });

  it('"%" é literal: não funciona como coringa e só casa o texto com porcentagem', async () => {
    const res = await queue(cookies.u1, { view: 'recebidos', q: '%' });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(idsOf(res), [ids.i2].sort());
  });

  it('"_" é literal: codigo_ABC não casa codigoxABC', async () => {
    const res = await queue(cookies.u1, { view: 'recebidos', q: 'codigo_ABC' });
    assert.deepEqual(idsOf(res), [ids.i3].sort());
    const lower = await queue(cookies.u1, { view: 'recebidos', q: 'codigo_abc' });
    assert.deepEqual(idsOf(lower), [ids.i3].sort());
  });

  it('barra invertida é literal e não quebra o padrão', async () => {
    const res = await queue(cookies.u1, { view: 'recebidos', q: '\\' });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(idsOf(res), [ids.i5].sort());
    const combo = await queue(cookies.u1, { view: 'recebidos', q: 'C:\\teste' });
    assert.deepEqual(idsOf(combo), [ids.i5].sort());
  });

  it('limite de 200 caracteres: 200 aceito; 201 rejeitado com erro local, sem eco do texto', async () => {
    const ok = await queue(cookies.u1, { view: 'recebidos', q: 'Z'.repeat(200) });
    assert.equal(ok.statusCode, 200);
    assert.deepEqual(ok.json().items, []);
    const tooLong = await queue(cookies.u1, { view: 'recebidos', q: 'Z'.repeat(201) });
    assert.equal(tooLong.statusCode, 400);
    assert.equal(tooLong.json().error.code, 'validation_error');
    assert.ok(!tooLong.body.includes('ZZZZ'), 'o texto da busca não volta na resposta de erro');
  });

  it('entradas inválidas: q repetido e caractere de controle retornam 400', async () => {
    const repeated = await app.inject({ method: 'GET', url: '/api/email/queue?q=a&q=b', cookies: { ds_session: cookies.u1 } });
    assert.equal(repeated.statusCode, 400);
    const control = await app.inject({ method: 'GET', url: '/api/email/queue?q=a%01b', cookies: { ds_session: cookies.u1 } });
    assert.equal(control.statusCode, 400);
  });

  it('combina com visão, lidos/não lidos e tag', async () => {
    const readFilter = await queue(cookies.u1, { view: 'recebidos', read: 'lidos', q: 'desconto' });
    assert.deepEqual(idsOf(readFilter), [ids.i2].sort());
    const unreadOnly = await queue(cookies.u1, { view: 'recebidos', read: 'nao_lidos', q: 'desconto' });
    assert.deepEqual(idsOf(unreadOnly), []);
    const tagged = await queue(cookies.u1, { view: 'recebidos', tagId: tagEmail, q: 'consulta' });
    assert.deepEqual(idsOf(tagged), [ids.i2].sort());
    const taggedMiss = await queue(cookies.u1, { view: 'recebidos', tagId: tagEmail, q: 'retorno' });
    assert.deepEqual(idsOf(taggedMiss), []);
    const sent = await queue(cookies.u1, { view: 'enviados', q: 'sint15' });
    assert.deepEqual(idsOf(sent), [ids.i6].sort());
    const closed = await queue(cookies.u1, { view: 'encerrados', q: 'SINT15' });
    assert.deepEqual(idsOf(closed), [ids.i7].sort());
    const notInRecebidos = await queue(cookies.u1, { view: 'recebidos', q: 'encerrado' });
    assert.deepEqual(idsOf(notInRecebidos), []);
  });

  it('contagens e lista usam a mesma busca', async () => {
    const withQ = await queue(cookies.u1, { view: 'recebidos', q: 'codigo' });
    assert.deepEqual(withQ.json().counts, { recebidos: 2, naoLidos: 2, enviados: 0, encerrados: 0 });
    assert.deepEqual(idsOf(withQ), [ids.i3, ids.i4].sort());
    const withoutQ = await queue(cookies.u1, { view: 'recebidos' });
    assert.deepEqual(withoutQ.json().counts, { recebidos: 5, naoLidos: 4, enviados: 1, encerrados: 1 });
  });

  it('owner scope: a busca nunca mostra caixa de outro usuário, mesmo com o mesmo assunto ou endereço', async () => {
    const u2 = await queue(cookies.u2, { view: 'recebidos', q: 'OUTRO15' });
    assert.deepEqual(idsOf(u2), [ids.j1, ids.j2].sort());
    const u2Shared = await queue(cookies.u2, { view: 'recebidos', q: 'retorno de exame' });
    assert.deepEqual(idsOf(u2Shared), [ids.j1].sort());
    const u1Other = await queue(cookies.u1, { view: 'recebidos', q: 'OUTRO15' });
    assert.deepEqual(idsOf(u1Other), []);
    const u1Mine = await queue(cookies.u1, { view: 'recebidos', q: 'retorno de exame' });
    assert.deepEqual(idsOf(u1Mine), [ids.i1].sort());
    assert.ok(!JSON.stringify(u1Other.json()).includes(ids.j1), 'resposta não revela identificador de item de outro usuário');
  });

  it('tenant: outra organização não vê a caixa desta e vice-versa', async () => {
    assert.deepEqual(idsOf(await queue(cookies.u3, { view: 'recebidos', q: 'OUTRO15' })), []);
    assert.deepEqual(idsOf(await queue(cookies.u1, { view: 'recebidos', q: 'ORG15' })), []);
    assert.deepEqual(idsOf(await queue(cookies.u3, { view: 'recebidos', q: 'retorno de exame' })), [ids.k1].sort());
  });

  // ---- MK-83 (EML-15): nome da tag, nome do contato, respostas ----

  it('tags: busca pelo nome da tag vinculada ao item, sem diferenciar maiúsculas', async () => {
    assert.deepEqual(idsOf(await queue(cookies.u4, { view: 'recebidos', q: 'mk83 prioritária' })), [ids.c1].sort());
    assert.deepEqual(idsOf(await queue(cookies.u6, { view: 'recebidos', q: 'Etiqueta MK83' })), []);
  });

  it('tags: "_" no nome da tag é literal (Lote_MK83 não casa LoteXMK83)', async () => {
    assert.deepEqual(idsOf(await queue(cookies.u4, { view: 'recebidos', q: 'Lote_MK83' })), [ids.c2].sort());
    assert.deepEqual(idsOf(await queue(cookies.u4, { view: 'recebidos', q: 'LoteXMK83' })), []);
  });

  it('contato: com contact.read, busca pelo nome do contato do mesmo endereço da organização', async () => {
    assert.deepEqual(idsOf(await queue(cookies.u4, { view: 'recebidos', q: 'Contato Unico MK83' })), [ids.c1].sort());
    assert.deepEqual(idsOf(await queue(cookies.u4, { view: 'recebidos', q: 'contato unico mk83' })), [ids.c1].sort());
  });

  it('contato: a busca pelo nome respeita contact_view mine e suas mudanças', async () => {
    const hidden = await queue(cookies.u7, { view: 'recebidos', q: 'Contato Unico MK83' });
    const noMatch = await queue(cookies.u7, { view: 'recebidos', q: 'Nome sem correspondência MK83' });
    assert.equal(hidden.statusCode, 200);
    assert.deepEqual(hidden.json(), noMatch.json(), 'nome fora da visão não revela nem item nem contagem');
    assert.deepEqual(idsOf(await queue(cookies.u7, { view: 'recebidos', q: 'Corpo neutro visibilidade MK83' })), [ids.c5].sort(),
      'os demais campos do próprio e-mail continuam pesquisáveis');

    await admin.query('UPDATE contacts SET account_manager_id = $1 WHERE organization_id = $2 AND email_norm = $3',
      [ids.u7, ids.orgA, 'unico.mk83@contato.example.test']);
    assert.deepEqual(idsOf(await queue(cookies.u7, { view: 'recebidos', q: 'Contato Unico MK83' })), [ids.c5].sort(),
      'nome pesquisável após o contato entrar na visão mine');
  });

  it('contato: sem contact.read, o nome do contato não casa e a resposta é igual à de "sem correspondência"', async () => {
    const byContact = await queue(cookies.u6, { view: 'recebidos', q: 'Contato Unico MK83' });
    const noMatch = await queue(cookies.u6, { view: 'recebidos', q: 'Termo sem correspondência MK83' });
    assert.equal(byContact.statusCode, 200);
    assert.deepEqual(byContact.json(), noMatch.json());
    assert.deepEqual(idsOf(byContact), []);
    // Mesmo item, mas por outro campo, continua encontrado: a busca de texto funciona sem contato.
    assert.deepEqual(idsOf(await queue(cookies.u6, { view: 'recebidos', q: 'Corpo neutro MK83' })), [ids.c3].sort());
  });

  it('contato: endereço duplicado (dois contatos) não casa nome de contato, e a resposta não revela os nomes', async () => {
    const dup = await queue(cookies.u4, { view: 'recebidos', q: 'Dupla Dois MK83' });
    const dupColetivo = await queue(cookies.u4, { view: 'recebidos', q: 'Dupla Um MK83' });
    const noMatch = await queue(cookies.u4, { view: 'recebidos', q: 'Termo sem correspondência MK83' });
    assert.deepEqual(idsOf(dup), []);
    assert.deepEqual(idsOf(dupColetivo), []);
    assert.deepEqual(dup.json(), noMatch.json());
    assert.deepEqual(dupColetivo.json(), noMatch.json());
    // O assunto do item com endereço duplicado continua pesquisável.
    assert.deepEqual(idsOf(await queue(cookies.u4, { view: 'recebidos', q: 'Assunto duplicado MK83' })), [ids.c2].sort());
  });

  it('contato: organização diferente não vê nem confirma o nome do contato da outra organização', async () => {
    // Contato "Externo MK83" existe só na organização B, com o mesmo endereço do contato único da A.
    assert.deepEqual(idsOf(await queue(cookies.u4, { view: 'recebidos', q: 'Externo MK83' })), []);
    assert.deepEqual(idsOf(await queue(cookies.u5, { view: 'recebidos', q: 'Externo MK83' })), [ids.c4].sort());
    assert.deepEqual(idsOf(await queue(cookies.u5, { view: 'recebidos', q: 'Contato Unico MK83' })), []);
  });

  it('respostas: texto de resposta armazenada é pesquisado, só na caixa do dono', async () => {
    assert.deepEqual(idsOf(await queue(cookies.u6, { view: 'recebidos', q: 'resposta sintética MK83' })), [ids.c3].sort());
    assert.deepEqual(idsOf(await queue(cookies.u4, { view: 'recebidos', q: 'resposta sintética MK83' })), []);
    assert.deepEqual(idsOf(await queue(cookies.u4, { view: 'recebidos', q: 'Resposta enviada 100% MK83' })), [ids.c1].sort());
    assert.deepEqual(idsOf(await queue(cookies.u6, { view: 'recebidos', q: 'Resposta enviada' })), []);
    assert.deepEqual(idsOf(await queue(cookies.u5, { view: 'recebidos', q: 'Protocolo PROT_MK83' })), []);
  });

  it('respostas: "%" e "_" são literais também no texto de resposta', async () => {
    assert.deepEqual(idsOf(await queue(cookies.u4, { view: 'recebidos', q: '100%' })), [ids.c1].sort());
    assert.deepEqual(idsOf(await queue(cookies.u4, { view: 'recebidos', q: 'PROT_MK83' })), [ids.c2].sort());
    assert.deepEqual(idsOf(await queue(cookies.u4, { view: 'recebidos', q: 'PROTXMK83' })), []);
  });

  it('MK-83 combina com visão, lidos/não lidos e tag (AND), e as contagens seguem a busca', async () => {
    const unread = await queue(cookies.u4, { view: 'recebidos', read: 'nao_lidos', tagId: ids.tagPriority, q: 'prioritária' });
    assert.deepEqual(idsOf(unread), [ids.c1].sort());
    const readOnly = await queue(cookies.u4, { view: 'recebidos', read: 'lidos', tagId: ids.tagPriority, q: 'prioritária' });
    assert.deepEqual(idsOf(readOnly), []);
    const sentView = await queue(cookies.u4, { view: 'enviados', q: 'Contato Unico MK83' });
    assert.deepEqual(idsOf(sentView), []);
    const counts = await queue(cookies.u4, { view: 'recebidos', q: 'Corpo neutro MK83' });
    assert.deepEqual(counts.json().counts, { recebidos: 2, naoLidos: 2, enviados: 0, encerrados: 0 });
  });

  it('owner scope: itens de outro usuário com mesmo contato ou texto nunca aparecem', async () => {
    const u4Assunto = await queue(cookies.u4, { view: 'recebidos', q: 'Assunto comum MK83' });
    assert.deepEqual(idsOf(u4Assunto), [ids.c1].sort());
    assert.ok(!JSON.stringify(u4Assunto.json()).includes(ids.c3), 'não revela item de outro usuário da mesma organização');
    assert.ok(!JSON.stringify(u4Assunto.json()).includes(ids.c4), 'não revela item de outra organização');
  });

  it('privilégios: o runtime não escreve nem apaga respostas; o histórico é imutável mesmo com privilégio do dono', async () => {
    await assert.rejects(withTenant(appPool, ids.orgA, (c) => c.query(
      `INSERT INTO public.email_thread_messages(organization_id, item_id, direction, body_text) VALUES($1, $2, 'recebida', 'x')`,
      [ids.orgA, ids.c3])), (err: { code?: string }) => err.code === '42501');
    await assert.rejects(withTenant(appPool, ids.orgA, (c) => c.query(
      `UPDATE public.email_thread_messages SET body_text = 'x' WHERE item_id = $1`, [ids.c3])), (err: { code?: string }) => err.code === '42501');
    await assert.rejects(admin.query(`UPDATE public.email_thread_messages SET body_text = 'x' WHERE item_id = $1`, [ids.c3]),
      /imutável/);
    await assert.rejects(admin.query(`DELETE FROM public.email_thread_messages WHERE item_id = $1`, [ids.c3]), /imutável/);
  });
});
