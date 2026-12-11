// A-03: busca de empresas por texto não pode ampliar resultados por CNPJ; dados sintéticos apenas.
import test from 'node:test';
import assert from 'node:assert/strict';
import { call, login, EMAIL, ORG_A, ORG_B } from './helpers.mjs';

const check = (s, w) => { const n = [...s].reduce((a, d, i) => a + Number(d) * w[i], 0) % 11; return n < 2 ? 0 : 11 - n; };
const makeCnpj = (seed) => {
  const base = `12345678${String(seed).padStart(4, '0')}`;
  const a = check(base, [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  const b = check(`${base}${a}`, [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  return `${base}${a}${b}`;
};
const companyBody = (name, cnpj) => ({
  name, legalName: `${name} Sintética LTDA`, cnpj, relationship: 'Cliente potencial', companySize: '10 a 20 funcionários',
});
const ids = (r) => r.data.items.map((x) => x.id).sort();

test('busca de empresa por nome, texto sem dígitos e CNPJ não ampliam resultados; isolamento por organização', async () => {
  const a = await login(ORG_A, EMAIL.master);
  const b = await login(ORG_B, EMAIL.qaMaster);
  // Token só com letras: um termo sem dígitos é exatamente o caso do defeito A-03.
  const tok = `Zq${Array.from({ length: 8 }, () => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'[Math.floor(Math.random() * 26)]).join('')}`;
  const seeds = [Math.floor(Math.random() * 9000) + 1000, Math.floor(Math.random() * 9000) + 1000, Math.floor(Math.random() * 9000) + 1000];
  const cnpjs = seeds.map(makeCnpj);

  const alfa = await call('POST', '/api/companies', { cookie: a.cookie, body: companyBody(`Empresa QA ${tok} Alfa`, cnpjs[0]) });
  const beta = await call('POST', '/api/companies', { cookie: a.cookie, body: companyBody(`Empresa QA ${tok} Beta`, cnpjs[1]) });
  const gama = await call('POST', '/api/companies', { cookie: a.cookie, body: companyBody(`Empresa QA ${tok} Gama`, cnpjs[2]) });
  for (const r of [alfa, beta, gama]) assert.equal(r.status, 201, r.raw);
  const otherOrg = await call('POST', '/api/companies', { cookie: b.cookie, body: companyBody(`Empresa QA ${tok} Outra Org`, makeCnpj(seeds[0] + 1)) });
  assert.equal(otherOrg.status, 201, otherOrg.raw);

  // 1. Nome: só as que contêm o nome, com contagem correta.
  const byName = await call('GET', `/api/companies?q=${encodeURIComponent(`${tok} Beta`)}`, { cookie: a.cookie });
  assert.equal(byName.status, 200, byName.raw);
  assert.deepEqual(ids(byName), [beta.data.id]);
  assert.equal(byName.data.count, 1);

  // 2. Termo comum: todas as três da organização, nenhuma de outra organização.
  const common = await call('GET', `/api/companies?q=${encodeURIComponent(`Empresa QA ${tok}`)}&limit=2`, { cookie: a.cookie });
  assert.equal(common.status, 200, common.raw);
  assert.equal(common.data.count, 3);
  assert.equal(common.data.items.length, 2);

  // 3. Texto sem dígitos que não existe no nome: zero resultados (antes casava todas pelo CNPJ).
  const missing = await call('GET', `/api/companies?q=${encodeURIComponent(`Inexistente ${tok}`)}`, { cookie: a.cookie });
  assert.equal(missing.status, 200, missing.raw);
  assert.equal(missing.data.count, 0);
  assert.deepEqual(missing.data.items, []);

  // 4. Texto com dígitos comuns a todos os CNPJs sintéticos, mas não ao nome: não amplia por CNPJ.
  const mixed = await call('GET', `/api/companies?q=${encodeURIComponent(`Gama ${tok} 12345678`)}`, { cookie: a.cookie });
  assert.equal(mixed.status, 200, mixed.raw);
  assert.equal(mixed.data.count, 0);

  // 5. Busca por CNPJ, com e sem pontuação, continua exata.
  const digits = cnpjs[1];
  const byDigits = await call('GET', `/api/companies?q=${digits}`, { cookie: a.cookie });
  assert.equal(byDigits.status, 200, byDigits.raw);
  assert.deepEqual(ids(byDigits), [beta.data.id]);
  const formatted = `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5, 8)}/${digits.slice(8, 12)}-${digits.slice(12)}`;
  const byFormatted = await call('GET', `/api/companies?q=${encodeURIComponent(formatted)}`, { cookie: a.cookie });
  assert.equal(byFormatted.status, 200, byFormatted.raw);
  assert.deepEqual(ids(byFormatted), [beta.data.id]);

  // 6. Isolamento: a organização B só enxerga a própria empresa com o mesmo termo.
  const isolated = await call('GET', `/api/companies?q=${encodeURIComponent(`Empresa QA ${tok}`)}`, { cookie: b.cookie });
  assert.equal(isolated.status, 200, isolated.raw);
  assert.deepEqual(ids(isolated), [otherOrg.data.id]);
  assert.equal(isolated.data.count, 1);
  const crossByDigits = await call('GET', `/api/companies?q=${digits}`, { cookie: b.cookie });
  assert.equal(crossByDigits.data.count, 0);

  // 7. Sem termo: lista completa com paginação consistente com a contagem.
  const all = await call('GET', '/api/companies?limit=100', { cookie: a.cookie });
  assert.equal(all.status, 200, all.raw);
  assert.equal(all.data.items.length, Math.min(100, all.data.count));
});
