// CTT-01: ordenação allowlist, paginação por cursor, guardas de entrada e isolamento por organização. Dados sintéticos apenas.
import test from 'node:test';
import assert from 'node:assert/strict';
import { call, login, EMAIL, ORG_A, ORG_B } from './helpers.mjs';

const check = (s, w) => { const n = [...s].reduce((a, d, i) => a + Number(d) * w[i], 0) % 11; return n < 2 ? 0 : 11 - n; };
const makeCnpj = (seed) => {
  const base = `87654321${String(seed).padStart(4, '0')}`;
  const a = check(base, [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  const b = check(`${base}${a}`, [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  return `${base}${a}${b}`;
};
const RELS = ['Cliente potencial', 'Cliente', 'Parceiro', 'Prestador', 'Fornecedor'];
const NIL_UUID = '00000000-0000-0000-0000-000000000000';
const LIST_KEYS = ['accountManager', 'address', 'cnpj', 'companySize', 'createdAt', 'email', 'emailType', 'facebook', 'id', 'instagram', 'legalName', 'linkedin', 'municipalRegistration', 'name', 'phone', 'relationship', 'stateRegistration', 'status', 'updatedAt', 'website'];
const sortedBy = (rows, keyFn) => [...rows].sort((x, y) => { const a = keyFn(x), b = keyFn(y); return a < b ? -1 : a > b ? 1 : (x.id < y.id ? -1 : x.id > y.id ? 1 : 0); });

// Percorre todas as páginas com um limite pequeno; devolve os itens e as páginas lidas.
async function walk(cookie, query, limit) {
  const items = []; let cursor = null; let pages = 0;
  do {
    const qs = new URLSearchParams({ ...query, limit: String(limit) });
    if (cursor) qs.set('cursor', cursor);
    const r = await call('GET', `/api/companies?${qs}`, { cookie });
    assert.equal(r.status, 200, r.raw);
    items.push(...r.data.items); pages += 1;
    assert.equal(r.data.hasMore, Boolean(r.data.nextCursor));
    cursor = r.data.nextCursor;
    assert.ok(pages < 50, 'paginação não termina');
  } while (cursor);
  return { items, pages };
}

test('ordenação allowlist, paginação por cursor sem duplicidade e guardas de entrada', async () => {
  const a = await login(ORG_A, EMAIL.master);
  const b = await login(ORG_B, EMAIL.qaMaster);
  const tok = `Pg${Date.now().toString(36).toUpperCase()}${Math.floor(Math.random() * 1000)}`;
  const seed = (Date.now() % 9000) + 1000;
  // Nomes com a mesma base e sufixo de letra: a ordem é inequívoca em qualquer collation.
  const letters = ['D', 'A', 'E', 'B', 'C'];
  const created = [];
  for (let i = 0; i < letters.length; i += 1) {
    const r = await call('POST', '/api/companies', { cookie: a.cookie, body: {
      name: `Empresa ${tok}${letters[i]}`, legalName: `Razão ${tok}${letters[i]} Sintética LTDA`, cnpj: makeCnpj(seed + i),
      relationship: RELS[i % RELS.length], companySize: '10 a 20 funcionários',
    } });
    assert.equal(r.status, 201, r.raw);
    created.push(r.data);
  }
  const base = { q: tok };

  // 1. Nome asc/desc com páginas de 2: todos os itens, sem duplicar, na ordem exata.
  const nameAsc = await walk(a.cookie, { ...base, sort: 'name', dir: 'asc' }, 2);
  assert.deepEqual(nameAsc.items.map((x) => x.name), ['D', 'A', 'E', 'B', 'C'].map((l) => `Empresa ${tok}${l}`).sort((x, y) => x.toLowerCase() < y.toLowerCase() ? -1 : 1));
  assert.equal(new Set(nameAsc.items.map((x) => x.id)).size, 5);
  assert.equal(nameAsc.pages, 3);
  const nameDesc = await walk(a.cookie, { ...base, sort: 'name', dir: 'desc' }, 2);
  assert.deepEqual(nameDesc.items.map((x) => x.id), [...nameAsc.items].reverse().map((x) => x.id));

  // 2. Demais colunas da allowlist: ordenação por CNPJ e relacionamento com desempate por id.
  const cnpjAsc = await walk(a.cookie, { ...base, sort: 'cnpj', dir: 'asc' }, 2);
  assert.deepEqual(cnpjAsc.items.map((x) => x.id), sortedBy(created.map((c) => ({ ...c, k: c.cnpj })), (x) => x.k).map((x) => x.id));
  const relDesc = await walk(a.cookie, { ...base, sort: 'relationship', dir: 'desc' }, 1);
  assert.equal(relDesc.items.length, 5);
  assert.equal(new Set(relDesc.items.map((x) => x.id)).size, 5);
  const relKeys = relDesc.items.map((x) => x.relationship);
  assert.deepEqual([...relKeys].sort((x, y) => (x < y ? 1 : x > y ? -1 : 0)), relKeys);
  for (const col of ['legalName', 'status', 'manager']) {
    const r = await walk(a.cookie, { ...base, sort: col, dir: 'asc' }, 2);
    assert.equal(r.items.length, 5, col);
    assert.equal(new Set(r.items.map((x) => x.id)).size, 5, col);
  }

  // 3. Padrão sem parâmetros de ordenação continua por nome asc, e a lista não traz total global além da contagem filtrada.
  const def = await call('GET', `/api/companies?q=${encodeURIComponent(tok)}`, { cookie: a.cookie });
  assert.equal(def.status, 200, def.raw);
  assert.equal(def.data.sort, 'name');
  assert.equal(def.data.dir, 'asc');
  assert.equal(def.data.count, 5);
  assert.deepEqual(def.data.items.map((x) => x.id), nameAsc.items.map((x) => x.id));

  // 4. Forma pública: somente campos já expostos pela lista; sem campos internos.
  for (const item of nameAsc.items) assert.deepEqual(Object.keys(item).sort(), LIST_KEYS);

  // 5. Guardas: ordenação, direção, limite, deslocamento e cursor inválidos recusados.
  const guards = [
    { sort: 'id' }, { sort: 'name;DROP TABLE public.companies' }, { sort: "name' OR '1'='1" }, { sort: 'created_at' },
    { dir: 'sideways' }, { limit: '0' }, { limit: '101' }, { offset: '-1' }, { cursor: '!!' }, { cursor: 'x'.repeat(2000) },
    { managerId: 'nao-uuid' }, { limit: '1.5' }, { limit: '+5' }, { limit: ' 5' }, { offset: 'abc' }, { offset: '1e3' },
  ];
  for (const g of guards) {
    const r = await call('GET', `/api/companies?${new URLSearchParams({ ...base, ...g })}`, { cookie: a.cookie });
    assert.equal(r.status, 400, JSON.stringify(g));
  }
  const first = await call('GET', `/api/companies?${new URLSearchParams({ ...base, sort: 'name', limit: '2' })}`, { cookie: a.cookie });
  assert.ok(first.data.nextCursor);
  const cursorAsOther = await call('GET', `/api/companies?${new URLSearchParams({ ...base, sort: 'cnpj', limit: '2', cursor: first.data.nextCursor })}`, { cookie: a.cookie });
  assert.equal(cursorAsOther.status, 400, 'cursor de outra ordenação deve ser recusado');
  const cursorOtherDir = await call('GET', `/api/companies?${new URLSearchParams({ ...base, sort: 'name', dir: 'desc', limit: '2', cursor: first.data.nextCursor })}`, { cookie: a.cookie });
  assert.equal(cursorOtherDir.status, 400, 'cursor de outra direção deve ser recusado');
  const tampered = await call('GET', `/api/companies?${new URLSearchParams({ ...base, sort: 'name', limit: '2', cursor: Buffer.from('["name","asc","not-a-uuid"]').toString('base64url') })}`, { cookie: a.cookie });
  assert.equal(tampered.status, 400);
  // Formato antigo (4 posições, com valor da coluna) é recusado: o valor nunca mais vai ao cursor.
  const legacyCursor = Buffer.from(JSON.stringify(['name', 'asc', 'zzz', first.data.items[0].id]), 'utf8').toString('base64url');
  const legacy = await call('GET', `/api/companies?${new URLSearchParams({ ...base, sort: 'name', limit: '2', cursor: legacyCursor })}`, { cookie: a.cookie });
  assert.equal(legacy.status, 400, legacy.raw);
  const withOffset = await call('GET', `/api/companies?${new URLSearchParams({ ...base, limit: '2', offset: '2', cursor: first.data.nextCursor })}`, { cookie: a.cookie });
  assert.equal(withOffset.status, 400);

  // 5a. Conteúdo do cursor: somente [sort, dir, id] da última linha; nome, nome legal e CNPJ sintéticos não aparecem nele.
  for (const sort of ['name', 'legalName', 'cnpj', 'manager', 'status', 'relationship']) {
    for (const dir of ['asc', 'desc']) {
      const page = await call('GET', `/api/companies?${new URLSearchParams({ ...base, sort, dir, limit: '1' })}`, { cookie: a.cookie });
      assert.equal(page.status, 200, page.raw);
      assert.ok(page.data.nextCursor, `${sort}/${dir}`);
      const plain = Buffer.from(page.data.nextCursor, 'base64url').toString('utf8');
      assert.deepEqual(JSON.parse(plain), [sort, dir, page.data.items[0].id], `${sort}/${dir}`);
      const row = page.data.items[0];
      for (const marker of [tok, row.name, row.legalName, row.cnpj]) assert.equal(plain.includes(marker), false, `${sort}/${dir}: marcador no cursor`);
    }
  }

  // 5b. Parâmetro repetido (array na query string) em qualquer chave suportada: 400 controlado, nunca 500.
  const scalars = { q: tok, status: 'Ativa', relationship: 'Cliente', managerId: NIL_UUID, sort: 'name', dir: 'asc', limit: '2', offset: '0', cursor: first.data.nextCursor };
  for (const key of Object.keys(scalars)) {
    const qs = new URLSearchParams();
    qs.append(key, scalars[key]);
    qs.append(key, scalars[key]);
    const r = await call('GET', `/api/companies?${qs}`, { cookie: a.cookie });
    assert.equal(r.status, 400, `parâmetro repetido: ${key}`);
  }
  // 5c. managerId vazio não filtra (sem depender do cast UUID); UUID válido sem correspondência retorna vazio.
  const emptyManager = await call('GET', `/api/companies?${new URLSearchParams({ ...base, managerId: '', sort: 'name' })}`, { cookie: a.cookie });
  assert.equal(emptyManager.status, 200, emptyManager.raw);
  assert.equal(emptyManager.data.count, 5);
  const nilManager = await call('GET', `/api/companies?${new URLSearchParams({ ...base, managerId: NIL_UUID })}`, { cookie: a.cookie });
  assert.equal(nilManager.status, 200, nilManager.raw);
  assert.equal(nilManager.data.count, 0);
  // 5d. Timeline da empresa: limit e cursor repetidos também recebem 400 controlado.
  const timelineRepeatedLimit = await call('GET', `/api/companies/${created[0].id}/timeline?limit=1&limit=2`, { cookie: a.cookie });
  assert.equal(timelineRepeatedLimit.status, 400, timelineRepeatedLimit.raw);
  const timelineRepeatedCursor = await call('GET', `/api/companies/${created[0].id}/timeline?cursor=a&cursor=b`, { cookie: a.cookie });
  assert.equal(timelineRepeatedCursor.status, 400, timelineRepeatedCursor.raw);

  // 6. Termo com sintaxe SQL é tratado como texto: nenhum resultado e nenhuma alteração.
  const injected = await call('GET', `/api/companies?q=${encodeURIComponent("' OR 1=1 --")}&sort=name`, { cookie: a.cookie });
  assert.equal(injected.status, 200, injected.raw);
  assert.equal(injected.data.count, 0);
  assert.deepEqual(injected.data.items, []);

  // 7. Isolamento: a organização B não vê as empresas da A nem com cursor emitido pela A.
  const otherSeed = await call('POST', '/api/companies', { cookie: b.cookie, body: {
    name: `Empresa ${tok}Z`, legalName: `Razão ${tok}Z Sintética LTDA`, cnpj: makeCnpj(seed + 50), relationship: 'Cliente',
  } });
  assert.equal(otherSeed.status, 201, otherSeed.raw);
  const crossWalk = await walk(b.cookie, { ...base, sort: 'name', dir: 'asc' }, 2);
  assert.deepEqual(crossWalk.items.map((x) => x.id), [otherSeed.data.id]);
  // Cursor da A na B: a âncora não existe no tenant B; resposta 400 sem nenhum item.
  const crossCursor = await call('GET', `/api/companies?${new URLSearchParams({ ...base, sort: 'name', limit: '2', cursor: first.data.nextCursor })}`, { cookie: b.cookie });
  assert.equal(crossCursor.status, 400, crossCursor.raw);
  assert.equal(crossCursor.data?.items, undefined);

  // 8. Limites existentes preservados.
  const hundred = await call('GET', '/api/companies?limit=100', { cookie: a.cookie });
  assert.equal(hundred.status, 200, hundred.raw);
  assert.ok(hundred.data.items.length <= 100);

  // 8b. Âncora removida entre páginas: cursor recusado com 400, sem página parcial silenciosa.
  const staleTok = `${tok}S`;
  for (const [i, name] of [[1, '1'], [2, '2']]) {
    const r = await call('POST', '/api/companies', { cookie: a.cookie, body: {
      name: `Empresa ${staleTok}${name}`, legalName: `Razão ${staleTok}${name} Sintética LTDA`, cnpj: makeCnpj(seed + 60 + i), relationship: 'Cliente',
    } });
    assert.equal(r.status, 201, r.raw);
  }
  const staleFirst = await call('GET', `/api/companies?${new URLSearchParams({ q: staleTok, sort: 'name', limit: '1' })}`, { cookie: a.cookie });
  assert.equal(staleFirst.status, 200, staleFirst.raw);
  assert.ok(staleFirst.data.nextCursor);
  const removed = await call('DELETE', `/api/companies/${staleFirst.data.items[0].id}`, { cookie: a.cookie });
  assert.equal(removed.status, 204, removed.raw);
  const stale = await call('GET', `/api/companies?${new URLSearchParams({ q: staleTok, sort: 'name', limit: '1', cursor: staleFirst.data.nextCursor })}`, { cookie: a.cookie });
  assert.equal(stale.status, 400, stale.raw);

  // 9. Permissão: sem contact.read a lista não responde com dados.
  const restricted = await login(ORG_A, EMAIL.consulta);
  if (!restricted.me.permissions.includes('contact.read')) {
    const denied = await call('GET', '/api/companies?sort=name', { cookie: restricted.cookie });
    assert.notEqual(denied.status, 200);
  }
});
