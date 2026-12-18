// CTT-23: contatos vinculados à empresa sem truncamento silencioso (cartão + GET /api/companies/:id/contacts).
// Dados sintéticos apenas. Roda contra a API de um ambiente QA descartável (BASE_URL).
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomInt } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { call, login, EMAIL, ORG_A, ORG_B } from './helpers.mjs';

// Saída opcional para o roteiro de navegador (respostas reais da API, sem dados reais).
const OUT_DIR = process.env.FIXTURE_DIR ?? null;

const check = (s, w) => { const n = [...s].reduce((a, d, i) => a + Number(d) * w[i], 0) % 11; return n < 2 ? 0 : 11 - n; };
const makeCnpj = (seed) => {
  const base = `87654321${String(seed).padStart(4, '0')}`;
  const a = check(base, [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  const b = check(`${base}${a}`, [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  return `${base}${a}${b}`;
};
const UUID_ANY = '00000000-0000-4000-8000-000000000001';
const CARD_KEYS = ['fullName', 'id', 'jobTitle', 'phoneMasked', 'status'];
const ALPHA = 'abcdefghijklmnopqrstuvwxyz';
const RUN_SUFFIX = randomInt(1000, 10000);
const letters3 = (n) => ALPHA[Math.floor(n / 676) % 26] + ALPHA[Math.floor(n / 26) % 26] + ALPHA[n % 26];

// Cria N contatos vinculados à empresa. Pares compartilham o nome (desempate por id); telefones são únicos.
async function seedContacts(cookie, companyId, n, run) {
  const created = [];
  for (let i = 0; i < n; i += 1) {
    const group = letters3(Math.floor(i / 2));
    const body = {
      fullName: `contato ${run} ${group}`,
      phone: `119${run}${String(i).padStart(4, '0')}`,
      companyId,
      jobTitle: `Cargo sintético ${i % 7}`,
      confirmSimilar: true,
    };
    const r = await call('POST', '/api/contacts', { cookie, body });
    assert.equal(r.status, 201, r.raw);
    created.push({ id: r.data.id, fullName: body.fullName, phone: body.phone, jobTitle: body.jobTitle });
  }
  return created;
}

const byNameThenId = (x, y) => {
  const a = x.fullName.toLowerCase(); const b = y.fullName.toLowerCase();
  if (a !== b) return a < b ? -1 : 1;
  return x.id < y.id ? -1 : x.id > y.id ? 1 : 0;
};

// Lê o cartão e segue o cursor até o fim. Conta páginas para provar a continuação.
async function readAllContacts(cookie, companyId) {
  const card = await call('GET', `/api/companies/${companyId}`, { cookie });
  assert.equal(card.status, 200, card.raw);
  assert.ok(Array.isArray(card.data.contacts));
  assert.ok(card.data.contacts.length <= 100, 'o cartão não pode devolver mais de 100 contatos');
  const items = [...card.data.contacts];
  let cursor = card.data.contactsNextCursor;
  let pages = 1;
  while (cursor) {
    const r = await call('GET', `/api/companies/${companyId}/contacts?cursor=${encodeURIComponent(cursor)}`, { cookie });
    assert.equal(r.status, 200, r.raw);
    assert.ok(r.data.items.length >= 1 && r.data.items.length <= 100, 'página fora do limite');
    items.push(...r.data.items);
    cursor = r.data.nextCursor;
    pages += 1;
    assert.ok(pages <= 10, 'paginação não termina');
  }
  return { card: card.data, items, pages };
}

function assertCoverage(items, created) {
  const ids = items.map((x) => x.id);
  assert.equal(new Set(ids).size, ids.length, 'contato repetido na concatenação de páginas');
  assert.equal(ids.length, created.length, 'contatos vinculados não cobertos (truncamento)');
  const expected = [...created].sort(byNameThenId).map((x) => x.id);
  assert.deepEqual(ids, expected, 'ordem diferente de (lower(nome), id)');
  for (const item of items) assert.deepEqual(Object.keys(item).sort(), CARD_KEYS, 'campos fora do contrato');
}

// Empresa nova com contatos sintéticos. Cada cenário usa um run próprio para evitar colisões.
async function scenario(cookie, label, n, seed) {
  const uniqueSeed = (seed + RUN_SUFFIX) % 10000;
  const company = await call('POST', '/api/companies', { cookie, body: {
    name: `Empresa CTT23 ${label} ${RUN_SUFFIX}`, legalName: `Razão CTT23 ${label} ${RUN_SUFFIX} Sintética LTDA`, cnpj: makeCnpj(uniqueSeed),
    relationship: 'Cliente', companySize: '10 a 20 funcionários',
  } });
  assert.equal(company.status, 201, company.raw);
  const run = String(1000 + (uniqueSeed % 9000)).padStart(4, '0');
  const created = await seedContacts(cookie, company.data.id, n, run);
  return { companyId: company.data.id, created, run };
}

test('cobertura exata: 0, 3, 100, 101 e 205 contatos, em ordem (lower(nome), id)', async () => {
  const a = await login(ORG_A, EMAIL.master);
  const cases = [[0, 9101], [3, 9102], [100, 9103], [101, 9104], [205, 9105]];
  for (const [n, seed] of cases) {
    const s = await scenario(a.cookie, `n${n}`, n, seed);
    const { card, items, pages } = await readAllContacts(a.cookie, s.companyId);
    assertCoverage(items, s.created);
    if (n === 0) { assert.equal(card.contactsNextCursor, null); assert.equal(pages, 1); }
    if (n === 3 || n === 100) { assert.equal(card.contactsNextCursor, null); assert.equal(pages, 1); }
    if (n === 101) { assert.equal(pages, 2); assert.equal(card.contacts.length, 100); assert.ok(card.contactsNextCursor); }
    if (n === 205) { assert.equal(pages, 3); assert.equal(card.contacts.length, 100); }
    if (n === 205 || n === 101) assert.equal(card.contactsNextCursor === null, false);
    // Resumo da empresa mantém o telefone mascarado; o cargo continua visível.
    if (n > 0) {
      const first = items[0];
      const stored = s.created.find((x) => x.id === first.id);
      assert.match(first.phoneMasked, /^\*+\d{2}$/);
      assert.ok(!JSON.stringify(card).includes(stored.phone));
      assert.equal(first.jobTitle, stored.jobTitle);
      assert.equal(first.status, 'Ativo');
    }
    if (OUT_DIR && (n === 0 || n === 3 || n === 101)) {
      mkdirSync(OUT_DIR, { recursive: true });
      const pagesOut = [];
      let cursor = card.contactsNextCursor;
      while (cursor) {
        const r = await call('GET', `/api/companies/${s.companyId}/contacts?cursor=${encodeURIComponent(cursor)}`, { cookie: a.cookie });
        pagesOut.push(r.data);
        cursor = r.data.nextCursor;
      }
      writeFileSync(`${OUT_DIR}/company-${n}.json`, JSON.stringify({ companyId: s.companyId, card, pages: pagesOut }, null, 2));
    }
  }
  if (OUT_DIR) writeFileSync(`${OUT_DIR}/me-master.json`, JSON.stringify(a.me, null, 2));
});

test('continuação do cartão: 101 contatos → cursor leva ao último, sem duplicar e sem OFFSET', async () => {
  const a = await login(ORG_A, EMAIL.master);
  const s = await scenario(a.cookie, 'cont101', 101, 9201);
  const first = await call('GET', `/api/companies/${s.companyId}`, { cookie: a.cookie });
  assert.equal(first.data.contacts.length, 100);
  assert.ok(typeof first.data.contactsNextCursor === 'string' && first.data.contactsNextCursor.length === 48);
  // O cursor é só o UUID da âncora em base64url: sem nome, telefone ou cargo.
  const decoded = Buffer.from(first.data.contactsNextCursor, 'base64url').toString('utf8');
  assert.match(decoded, /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
  const rest = await call('GET', `/api/companies/${s.companyId}/contacts?cursor=${encodeURIComponent(first.data.contactsNextCursor)}`, { cookie: a.cookie });
  assert.equal(rest.status, 200, rest.raw);
  assert.equal(rest.data.items.length, 1);
  assert.equal(rest.data.nextCursor, null);
  // Telefone e nome não aparecem no texto do cursor nem nas chaves de resposta extras.
  assert.ok(!first.data.contactsNextCursor.includes(s.created[0].phone));
});

test('erros controlados: cursor adulterado/de outra empresa, query repetida e tenant cruzado', async () => {
  const a = await login(ORG_A, EMAIL.master);
  const b = await login(ORG_B, EMAIL.qaMaster);
  const s = await scenario(a.cookie, 'erros', 101, 9301);
  const other = await scenario(a.cookie, 'outra', 3, 9302);
  const good = (await call('GET', `/api/companies/${s.companyId}`, { cookie: a.cookie })).data.contactsNextCursor;
  const base = `/api/companies/${s.companyId}/contacts`;

  const badCursor = async (label, path) => {
    const r = await call('GET', path, { cookie: a.cookie });
    assert.equal(r.status, 400, `${label}: ${r.status} ${r.raw}`);
    assert.equal(r.data.error.code, 'validation_error', label);
    // Erro não ecoa o cursor nem telefone/nome de contato.
    assert.ok(!r.raw.includes(s.created[0].phone), `${label}: telefone no erro`);
    assert.ok(!r.raw.includes(s.created[0].fullName), `${label}: nome no erro`);
  };

  const firstPage = await call('GET', base, { cookie: a.cookie });
  assert.equal(firstPage.status, 200, firstPage.raw);
  assert.equal(firstPage.data.items.length, 100);
  assert.ok(firstPage.data.nextCursor);
  assert.match(firstPage.data.items[0].phoneMasked, /^\*+\d{2}$/);
  assert.ok(!JSON.stringify(firstPage.data).includes(s.created[0].phone));
  await badCursor('cursor vazio', `${base}?cursor=`);
  await badCursor('tamanho errado', `${base}?cursor=${good.slice(0, 47)}`);
  await badCursor('caractere inválido', `${base}?cursor=${good.slice(0, 10)}!${good.slice(11)}`);
  await badCursor('base64 sem forma canônica', `${base}?cursor=${'A'.repeat(47)}B`);
  await badCursor('âncora inexistente', `${base}?cursor=${Buffer.from(UUID_ANY).toString('base64url')}`);
  await badCursor('âncora de outra empresa', `${base}?cursor=${Buffer.from(other.created[0].id).toString('base64url')}`);
  await badCursor('cursor repetido', `${base}?cursor=${good}&cursor=${good}`);
  // Cursor válido de uma empresa usado em outra empresa da mesma organização.
  await badCursor('cursor de empresa diferente', `/api/companies/${other.companyId}/contacts?cursor=${good}`);

  // Tenant cruzado: a empresa de A não existe para B (404, antes de qualquer leitura de cursor).
  const crossCard = await call('GET', `/api/companies/${s.companyId}`, { cookie: b.cookie });
  assert.equal(crossCard.status, 404, crossCard.raw);
  assert.equal(crossCard.data.contacts, undefined);
  const crossList = await call('GET', `${base}?cursor=${good}`, { cookie: b.cookie });
  assert.equal(crossList.status, 404, crossList.raw);
  assert.ok(!crossList.raw.includes(s.created[0].fullName));
  // Empresa inexistente: 404 nas duas rotas.
  const missing = await call('GET', `/api/companies/${UUID_ANY}/contacts?cursor=${good}`, { cookie: a.cookie });
  assert.equal(missing.status, 404, missing.raw);
  const missingCard = await call('GET', `/api/companies/${UUID_ANY}`, { cookie: a.cookie });
  assert.equal(missingCard.status, 404);

  // Âncora de outra organização: 400 controlado, sem dados da outra organização.
  const otherOrg = await login(ORG_B, EMAIL.qaMaster);
  const bContact = await call('POST', '/api/contacts', { cookie: otherOrg.cookie, body: { fullName: 'contato b sintetico', phone: `1197${String(Date.now() % 10000000).padStart(7, '0')}`, confirmSimilar: true } });
  assert.equal(bContact.status, 201, bContact.raw);
  await badCursor('âncora de outra organização', `${base}?cursor=${Buffer.from(bContact.data.id).toString('base64url')}`);

  // Sem sessão: 401, nenhum dado.
  const anon = await call('GET', `/api/companies/${s.companyId}`);
  assert.equal(anon.status, 401);
});

// 403 sem contact.read: a matriz do ambiente QA não tem usuário semeado sem essa permissão, e este teste
// não cria usuário nem altera perfis. Sem a variável abaixo, o caso fica como SKIP explícito (não é PASS).
test('403 sem contact.read nas duas rotas (requer usuário QA sem contact.read provisionado)', { skip: !process.env.QA_NO_CONTACT_READ_EMAIL ? 'não verificável: nenhum usuário QA sem contact.read provisionado; não semear usuário nem alterar permissões' : false }, async () => {
  const u = await login(ORG_A, process.env.QA_NO_CONTACT_READ_EMAIL);
  const a = await login(ORG_A, EMAIL.master);
  const s = await scenario(a.cookie, 'sem-permissao', 3, 9401);
  const card = await call('GET', `/api/companies/${s.companyId}`, { cookie: u.cookie });
  assert.equal(card.status, 403, card.raw);
  const list = await call('GET', `/api/companies/${s.companyId}/contacts?cursor=${Buffer.from(s.created[0].id).toString('base64url')}`, { cookie: u.cookie });
  assert.equal(list.status, 403, list.raw);
});
