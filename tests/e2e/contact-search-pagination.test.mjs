// CTT-01: ordenação e paginação (carregar mais) da busca de contatos, só com dados sintéticos.
// Cria 25 contatos com prefixo aleatório (cruza a página de 20), percorre as páginas e confere: sem duplicar
// nem perder resultado, ordem exata (valor + desempate por id), allowlist de sort/dir, cursor atrelado à ordem,
// filtros combinados com paginação, convênio fora de quem não tem contact.sensitive.read e isolamento por organização.
// Busca exata (phone/cpf) continua limitada a 20 itens e sem cursor.
// Busca é POST /api/contacts/search com JSON no corpo (contrato MVP-LOCAL-HTTP); termos e filtros nunca vão na URL.
// Negócios exige Postgres descartável acessível pela rede (DOCTORSALE_TEST_DB_HOST + DOCTORSALE_TEST_DB_PASSWORD_FILE);
// sem ele o caso é skip. A conexão usa o pacote pg do backend (sem instalar nada) e nunca registra a senha.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { call, login, EMAIL, ORG_A, ORG_B, syntheticCpf } from './helpers.mjs';

const { Client } = createRequire(new URL('../../backend/package.json', import.meta.url))('pg');
const dbHost = process.env.DOCTORSALE_TEST_DB_HOST;
const dbPasswordFile = process.env.DOCTORSALE_TEST_DB_PASSWORD_FILE;
const FORBIDDEN_KEYS = ['email', 'cpf', 'phone', 'pauseReason', 'pause_reason', 'phoneDigits', 'cpfDigits', 'organizationId', 'accountManagerId'];
const randomLetters = (n) => Array.from({ length: n }, () => String.fromCharCode(97 + Math.floor(Math.random() * 26))).join('');
const CONVENIO = 'Convênio QA Paginação';
const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

const state = {};

before(async () => {
  const master = await login(ORG_A, EMAIL.master);
  state.master = master.cookie;
  state.tag = `pagqa${randomLetters(6)}`; // só letras: não confunde com telefone/CPF na busca term
  const base = 100000 + Math.floor(Math.random() * 800000);
  const specs = [];
  for (let i = 0; i < 23; i++) {
    specs.push({
      fullName: `${state.tag} ${String(i).padStart(2, '0')} Sintetica`,
      email: `${state.tag}.${i}@example.test`,
      origin: i % 2 ? 'Campanha' : 'Indicação',
      category: i % 3 === 0 ? 'Interessado' : 'Qualificado',
      convenio: i < 3 ? CONVENIO : undefined,
    });
  }
  // Par com nome idêntico: o desempate precisa ser pelo id.
  specs.push({ fullName: `${state.tag} Empate`, email: `${state.tag}.e1@example.test`, origin: 'Campanha', category: 'Qualificado' });
  specs.push({ fullName: `${state.tag} Empate`, email: `${state.tag}.e2@example.test`, origin: 'Campanha', category: 'Qualificado' });
  state.ids = [];
  for (const [index, spec] of specs.entries()) {
    const created = await call('POST', '/api/contacts', { cookie: master.cookie, body: {
      fullName: spec.fullName, phone: `00977${String(base + index).padStart(6, '0')}`, email: spec.email,
      origin: spec.origin, relationship: 'Paciente potencial', category: spec.category,
      confirmSimilar: true, // nomes com o mesmo prefixo são parecidos de propósito; a confirmação é explícita
      ...(spec.convenio ? { convenio: spec.convenio } : {}),
    } });
    assert.equal(created.status, 201, created.raw);
    state.ids.push(created.data.id);
  }
  // Contato com CPF, sem o prefixo, para as buscas exatas.
  state.cpf = syntheticCpf();
  const withCpf = await call('POST', '/api/contacts', { cookie: master.cookie, body: {
    fullName: `Contato CPF ${randomLetters(5)}`, phone: `00977${String(base + 900).padStart(6, '0')}`, cpf: state.cpf,
    confirmSimilar: true,
  } });
  assert.equal(withCpf.status, 201, withCpf.raw);
  state.cpfContactId = withCpf.data.id;
  state.phoneExact = `00977${String(base + 4).padStart(6, '0')}`;
  state.expectedIds = [...state.ids].sort();
});

// Percorre todas as páginas seguindo nextCursor; limite de segurança evita laço infinito.
async function walk(cookie, query, maxPages = 10) {
  const pages = [];
  let cursor = null;
  for (let n = 0; n < maxPages; n++) {
    const body = { ...query };
    if (cursor) body.cursor = cursor;
    const res = await call('POST', '/api/contacts/search', { cookie, body });
    assert.equal(res.status, 200, res.raw);
    pages.push(res.data.items);
    cursor = res.data.nextCursor;
    if (!cursor) return pages;
  }
  assert.fail('paginação não terminou dentro do limite de páginas');
}
const flatten = (pages) => pages.flat();
const valueOf = (item, key) => {
  const map = { name: item.fullName, status: item.status, origin: item.origin, relationship: item.relationship,
    accountManager: item.accountManagerName, company: item.companyName, convenio: item.convenio };
  return map[key] ?? '';
};
// Ordem esperada calculada aqui: valor (vazio quando nulo) e, no empate, id; a direção inverte os dois.
function expectedOrder(items, key, dir) {
  const sign = dir === 'desc' ? -1 : 1;
  return [...items].sort((x, y) => sign * (cmp(valueOf(x, key), valueOf(y, key)) || cmp(x.id, y.id)));
}

test('busca term pagina 25 resultados em 20 + 5 sem duplicar nem perder', async () => {
  const pages = await walk(state.master, { by: 'term', q: state.tag });
  assert.deepEqual(pages.map((p) => p.length), [20, 5]);
  const all = flatten(pages);
  assert.equal(new Set(all.map((i) => i.id)).size, all.length, 'nenhum contato repetido');
  assert.deepEqual([...all.map((i) => i.id)].sort(), state.expectedIds, 'todos os 25 criados, nenhum a mais');
  assert.deepEqual(all.map((i) => i.id), expectedOrder(all, 'name', 'asc').map((i) => i.id), 'ordem padrão: nome asc, id asc');
});

test('desc inverte a ordem e mantém o desempate por id', async () => {
  const all = flatten(await walk(state.master, { by: 'term', q: state.tag, sort: 'name', dir: 'desc' }));
  assert.equal(all.length, 25);
  assert.deepEqual(all.map((i) => i.id), expectedOrder(all, 'name', 'desc').map((i) => i.id));
  const empates = all.filter((i) => i.fullName.endsWith('Empate'));
  assert.equal(empates.length, 2);
  assert.ok(empates[0].id > empates[1].id, 'em nome repetido, id maior primeiro no desc');
});

test('ordenação por cada coluna visível segue (valor, id) e não perde resultado', async () => {
  for (const key of ['status', 'origin', 'relationship', 'accountManager', 'company']) {
    for (const dir of ['asc', 'desc']) {
      const all = flatten(await walk(state.master, { by: 'term', q: state.tag, sort: key, dir }));
      assert.equal(all.length, 25, `${key} ${dir}: total`);
      assert.deepEqual(all.map((i) => i.id), expectedOrder(all, key, dir).map((i) => i.id), `${key} ${dir}: ordem`);
    }
  }
  const convenio = flatten(await walk(state.master, { by: 'term', q: state.tag, sort: 'convenio', dir: 'desc' }));
  assert.equal(convenio.length, 25);
  assert.deepEqual(convenio.map((i) => i.id), expectedOrder(convenio, 'convenio', 'desc').map((i) => i.id));
});

test('paginação vale para name e email e aceita o mesmo sort/dir', async () => {
  const byName = await walk(state.master, { by: 'name', q: state.tag, sort: 'origin', dir: 'desc' });
  assert.deepEqual(byName.map((p) => p.length), [20, 5]);
  assert.deepEqual([...flatten(byName).map((i) => i.id)].sort(), state.expectedIds);
  const byEmail = flatten(await walk(state.master, { by: 'email', q: state.tag }));
  assert.equal(byEmail.length, 25);
  assert.deepEqual([...byEmail.map((i) => i.id)].sort(), state.expectedIds);
});

test('filtros combinados com paginação não duplicam nem perdem', async () => {
  const combined = await walk(state.master, { by: 'term', q: state.tag, relationship: 'Paciente potencial', status: 'Ativo' });
  assert.deepEqual(combined.map((p) => p.length), [20, 5]);
  const origin = flatten(await walk(state.master, { by: 'term', q: state.tag, origin: 'Campanha' }));
  assert.equal(origin.length, 13, '11 ímpares + 2 do par de empate');
  assert.ok(origin.every((i) => i.origin === 'Campanha'));
  const category = flatten(await walk(state.master, { by: 'term', q: state.tag, category: 'Interessado' }));
  assert.equal(category.length, 8);
  const convenio = flatten(await walk(state.master, { by: 'term', q: state.tag, convenio: CONVENIO, sort: 'name', dir: 'desc' }));
  assert.equal(convenio.length, 3);
  const firstContact = flatten(await walk(state.master, { by: 'term', q: state.tag, firstContact: true }));
  assert.ok(firstContact.every((i) => i.firstContact === true), 'firstContact=true só devolve contatos com selo');
});

test('limite de página é fixo: busca sem limit devolve 20 e cursor', async () => {
  const res = await call('POST', '/api/contacts/search', { cookie: state.master, body: { by: 'term', q: state.tag } });
  assert.equal(res.status, 200, res.raw);
  assert.equal(res.data.items.length, 20);
  assert.equal(typeof res.data.nextCursor, 'string');
});

test('limit não é campo suportado: body com limit retorna 400 validation_error, sem itens', async () => {
  // O contrato não tem limit; parseContactSearchBody rejeita campos desconhecidos. O tamanho da página segue fixo.
  const res = await call('POST', '/api/contacts/search', { cookie: state.master, body: { by: 'term', q: state.tag, limit: 100 } });
  assert.equal(res.status, 400, res.raw);
  assert.equal(res.data?.error?.code, 'validation_error', res.raw);
  assert.equal(res.data?.items, undefined, 'nenhum item devolvido na recusa');
  assert.equal(res.raw.includes(state.tag), false, 'o termo pesquisado não volta na resposta de erro');
});

test('sort, dir e cursor inválidos retornam 400 sem vazar detalhe', async () => {
  const base = { by: 'term', q: state.tag };
  const page1 = await call('POST', '/api/contacts/search', { cookie: state.master, body: { ...base, sort: 'name', dir: 'asc' } });
  const cursor = page1.data.nextCursor;
  const cases = [
    { ...base, sort: 'phone' }, { ...base, sort: 'name; DROP TABLE contacts' }, { ...base, sort: 'full_name' },
    { ...base, dir: 'sideways' }, { ...base, sort: ['name', 'origin'] }, { ...base, cursor: 'abc' },
    { ...base, cursor, sort: 'status' }, { ...base, cursor, dir: 'desc' },
    { by: 'phone', q: state.phoneExact, cursor }, { by: 'cpf', q: state.cpf, cursor },
  ];
  for (const body of cases) {
    const res = await call('POST', '/api/contacts/search', { cookie: state.master, body });
    assert.equal(res.status, 400, `${JSON.stringify(body)} deve ser 400, veio ${res.status}`);
  }
});

test('valores repetidos (lista) ou com forma de objeto retornam 400, sem concatenar nem zerar filtro', async () => {
  // Equivalente em JSON das antigas chaves repetidas e colchetes da query: um campo escalar recebe lista ou objeto.
  const tag = state.tag;
  const cases = [
    { by: 'term', q: [tag, tag] }, { by: 'term', q: [tag, 'outro'] }, { by: ['term', 'term'], q: tag }, { by: ['name', 'name'], q: tag },
    { by: ['term'], q: tag }, { by: 'term', q: [tag] }, { by: 'term', q: { a: tag } },
    { by: 'term', q: tag, status: ['Ativo', 'Inativo'] }, { by: 'term', q: tag, status: ['Ativo'] },
    { by: 'term', q: tag, origin: ['Campanha', 'Indicação'] },
    { by: 'term', q: tag, relationship: ['Paciente potencial', 'Paciente potencial'] },
    { by: 'term', q: tag, category: ['Interessado', 'Qualificado'] },
    { by: 'term', q: tag, convenio: [CONVENIO, CONVENIO] }, { by: 'term', q: tag, convenio: [CONVENIO] },
    { by: 'term', q: tag, firstContact: [true, false] }, { by: 'term', q: tag, firstContact: [true] },
    { by: 'term', q: tag, dir: ['asc', 'desc'] }, { by: 'term', q: tag, cursor: ['abc', 'abc'] },
  ];
  for (const body of cases) {
    const res = await call('POST', '/api/contacts/search', { cookie: state.master, body });
    assert.equal(res.status, 400, `${JSON.stringify(body)} deve ser 400, veio ${res.status}`);
    assert.equal(res.data?.error?.code, 'validation_error', JSON.stringify(body));
  }
  // Controle: o mesmo filtro sem repetição continua funcionando.
  const single = await call('POST', '/api/contacts/search', { cookie: state.master, body: { by: 'term', q: tag, origin: 'Campanha' } });
  assert.equal(single.status, 200, single.raw);
  assert.equal(single.data.items.length, 13, '11 ímpares + 2 do par de empate');
  assert.ok(single.data.items.every((i) => i.origin === 'Campanha'));
});

test('busca exata: phone e cpf devolvem no máximo 20, sem cursor', async () => {
  const phone = await call('POST', '/api/contacts/search', { cookie: state.master, body: { by: 'phone', q: state.phoneExact } });
  assert.equal(phone.status, 200);
  assert.equal(phone.data.items.length, 1);
  assert.equal(phone.data.nextCursor, null);
  const cpf = await call('POST', '/api/contacts/search', { cookie: state.master, body: { by: 'cpf', q: state.cpf } });
  assert.equal(cpf.status, 200);
  assert.equal(cpf.data.items.length, 1);
  assert.equal(cpf.data.items[0].id, state.cpfContactId);
  assert.equal(cpf.data.nextCursor, null);
  const consulta = await login(ORG_A, EMAIL.consulta);
  const denied = await call('POST', '/api/contacts/search', { cookie: consulta.cookie, body: { by: 'cpf', q: state.cpf } });
  assert.deepEqual(denied.data.items, [], 'sem contact.sensitive.read a busca por CPF continua vazia');
});

test('convênio: ordenação e chave só com Saúde e contact.sensitive.read', async () => {
  const master = flatten(await walk(state.master, { by: 'term', q: state.tag, sort: 'convenio' }));
  assert.ok(master.every((i) => Object.hasOwn(i, 'convenio')), 'quem tem permissão recebe a chave');
  assert.equal(master.filter((i) => i.convenio === CONVENIO).length, 3);

  const consulta = await login(ORG_A, EMAIL.consulta);
  const denied = await call('POST', '/api/contacts/search', { cookie: consulta.cookie, body: { by: 'term', q: state.tag, sort: 'convenio' } });
  assert.equal(denied.status, 400, 'ordenar por convênio sem permissão é recusado');
  const restricted = flatten(await walk(consulta.cookie, { by: 'term', q: state.tag, sort: 'name' }));
  assert.equal(restricted.length, 25);
  for (const item of restricted) {
    for (const key of FORBIDDEN_KEYS) assert.equal(Object.hasOwn(item, key), false, `campo ${key} não deve aparecer`);
    assert.equal(Object.hasOwn(item, 'convenio'), false, 'sem contact.sensitive.read a chave convenio não entra no JSON');
    assert.match(item.phoneMasked, /\*/, 'celular mascarado');
  }
  assert.equal(JSON.stringify(restricted).includes(CONVENIO), false, 'valor do convênio ausente das páginas');
});

test('cursor decodificado só traz ordenação, direção e UUID do último item', async () => {
  const byName = await call('POST', '/api/contacts/search', { cookie: state.master, body: { by: 'term', q: state.tag, sort: 'name', dir: 'asc' } });
  assert.equal(byName.status, 200, byName.raw);
  const nameCursor = byName.data.nextCursor;
  assert.equal(typeof nameCursor, 'string');
  const lastName = byName.data.items.at(-1);
  const decodedName = Buffer.from(nameCursor, 'base64url').toString('utf8');
  assert.deepEqual(Object.keys(JSON.parse(decodedName)).sort(), ['d', 'i', 's'], 'só metadados de ordenação e id');
  assert.equal(JSON.parse(decodedName).i, lastName.id, 'o id é o do último item devolvido');
  assert.equal(decodedName.includes(state.tag), false, 'nome sintético ausente do cursor decodificado');
  assert.equal(decodedName.includes(lastName.fullName), false, 'nome do último item ausente do cursor decodificado');

  const byConvenio = await call('POST', '/api/contacts/search', { cookie: state.master, body: { by: 'term', q: state.tag, sort: 'convenio', dir: 'desc' } });
  assert.equal(byConvenio.status, 200, byConvenio.raw);
  assert.equal(typeof byConvenio.data.nextCursor, 'string');
  const decodedConvenio = Buffer.from(byConvenio.data.nextCursor, 'base64url').toString('utf8');
  assert.equal(decodedConvenio.includes(CONVENIO), false, 'convênio sintético ausente do cursor decodificado');
  assert.equal(decodedConvenio.includes(state.tag), false, 'nome sintético ausente do cursor de convênio');
});

test('isolamento: outra organização não lê nem pagina os contatos', async () => {
  const other = await login(ORG_B, EMAIL.qaMaster);
  const pages = await walk(other.cookie, { by: 'term', q: state.tag });
  assert.deepEqual(pages, [[]]);
  // Cursor emitido pela organização A, reenviado pela B: o âncora não existe no tenant B, então nada é devolvido.
  const fromA = await call('POST', '/api/contacts/search', { cookie: state.master, body: { by: 'term', q: state.tag, sort: 'name' } });
  assert.equal(typeof fromA.data.nextCursor, 'string');
  const foreign = await call('POST', '/api/contacts/search', { cookie: other.cookie, body: { by: 'term', q: state.tag, sort: 'name', cursor: fromA.data.nextCursor } });
  assert.equal(foreign.status, 200);
  assert.deepEqual(foreign.data.items, [], 'cursor de outra organização não expõe contatos');
});

test('Negócios nunca ordena nem devolve convênio', { skip: !dbHost || !dbPasswordFile }, async () => {
  const pg = new Client({ host: dbHost, port: 5432, user: 'postgres', database: 'doctorsale', connectionTimeoutMillis: 5000,
    password: readFileSync(dbPasswordFile, 'utf8').trim() });
  await pg.connect();
  const setType = async (type) => {
    const r = await pg.query('UPDATE public.organizations SET org_type = $1 WHERE slug = $2', [type, ORG_B]);
    if (r.rowCount !== 1) throw new Error(`UPDATE de org_type afetou ${r.rowCount} linhas (esperado 1)`);
  };
  try {
    const original = await pg.query('SELECT org_type FROM public.organizations WHERE slug = $1', [ORG_B]);
    assert.equal(original.rowCount, 1, 'organização QA sintética precisa existir');
    assert.equal(original.rows[0].org_type, 'saude', 'org_type original deve ser saude para restaurar com segurança');
    await setType('negocios');
  } catch (err) {
    await pg.end();
    throw err;
  }
  try {
    const business = await login(ORG_B, EMAIL.qaMaster);
    assert.equal(business.me.org.orgType, 'negocios');
    const refused = await call('POST', '/api/contacts/search', { cookie: business.cookie, body: { by: 'term', q: 'Dora', sort: 'convenio' } });
    assert.equal(refused.status, 400);
    const res = await call('POST', '/api/contacts/search', { cookie: business.cookie, body: { by: 'term', q: 'Dora', sort: 'name' } });
    assert.equal(res.status, 200);
    assert.ok(res.data.items.length >= 1, 'Dora QA precisa ter ao menos um resultado para afirmar a ausência de convênio');
    for (const item of res.data.items) assert.equal(Object.hasOwn(item, 'convenio'), false);
    assert.equal(JSON.stringify(res.data).includes('Convênio QA Sintético'), false);
  } finally {
    try {
      await setType('saude');
    } finally {
      await pg.end();
    }
  }
});
