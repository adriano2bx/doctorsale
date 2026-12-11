import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { call, login, EMAIL, ORG_A, SEED_PASSWORD, BASE } from './helpers.mjs';

/** Senha errada gerada por execução (garantidamente diferente da senha de seed); nunca armazenada como literal. */
const WRONG_PASSWORD = `errada-${randomBytes(8).toString('hex')}`;

test('readiness e liveness pelo proxy', async () => {
  assert.equal((await call('GET', '/api/health/live')).status, 200);
  const ready = await call('GET', '/api/health/ready');
  assert.equal(ready.status, 200);
  assert.equal(ready.data.status, 'ready');
});

test('a interface é servida na mesma origem com CSP', async () => {
  const res = await fetch(`${BASE}/`);
  assert.equal(res.status, 200);
  assert.match(await res.text(), /id="root"/);
  assert.match(res.headers.get('content-security-policy') ?? '', /default-src 'self'/);
});

test('login inválido retorna 401 genérico, sem vazar existência de usuário', async () => {
  const wrong = await call('POST', '/api/auth/login', { body: { orgSlug: ORG_A, email: EMAIL.master, password: WRONG_PASSWORD } });
  const unknownOrg = await call('POST', '/api/auth/login', { body: { orgSlug: 'nao-existe', email: EMAIL.master, password: WRONG_PASSWORD } });
  assert.equal(wrong.status, 401);
  assert.equal(unknownOrg.status, 401);
  assert.equal(wrong.data.error.code, 'invalid_credentials');
  assert.equal(wrong.data.error.message, unknownOrg.data.error.message);
});

test('cookie de sessão é HttpOnly, SameSite=Strict e Path=/', async () => {
  const r = await call('POST', '/api/auth/login', { body: { orgSlug: ORG_A, email: EMAIL.agenteA, password: SEED_PASSWORD } });
  assert.equal(r.status, 200);
  const line = r.setCookie;
  assert.match(line, /HttpOnly/);
  assert.match(line, /SameSite=Strict/);
  assert.match(line, /Path=\//);
  assert.doesNotMatch(r.raw, /scrypt\$/);
  assert.equal(r.raw.includes(SEED_PASSWORD), false);
});

test('mutação de outra origem é recusada (403) e de tipo não JSON é recusada (415)', async () => {
  const s = await login(ORG_A, EMAIL.agenteA);
  const cross = await call('POST', '/api/auth/logout', { cookie: s.cookie, headers: { origin: 'http://evil.example.test' }, body: {} });
  assert.equal(cross.status, 403);
  assert.equal(cross.data.error.code, 'origin_denied');
  const cs = await call('POST', '/api/auth/logout', { cookie: s.cookie, headers: { 'sec-fetch-site': 'cross-site' }, body: {} });
  assert.equal(cs.status, 403);
  const form = await call('POST', '/api/auth/logout', { cookie: s.cookie, headers: { 'content-type': 'text/plain' }, rawBody: 'x' });
  assert.equal(form.status, 415);
  assert.equal((await call('GET', '/api/me', { cookie: s.cookie })).status, 200, 'sessão não deve cair com requisições recusadas');
});

test('sem sessão, rotas protegidas retornam 401', async () => {
  assert.equal((await call('GET', '/api/me')).status, 401);
  assert.equal((await call('GET', '/api/conversations?view=entrada')).status, 401);
});

test('logout revoga a sessão no servidor', async () => {
  const s = await login(ORG_A, EMAIL.consulta);
  const out = await call('POST', '/api/auth/logout', { cookie: s.cookie, body: {} });
  assert.equal(out.status, 204);
  assert.equal((await call('GET', '/api/me', { cookie: s.cookie })).status, 401);
});

test('limite de tentativas de login bloqueia após 5 falhas', async () => {
  const email = `limite.${Date.now()}@clinica-demo.example.test`;
  for (let i = 0; i < 5; i++) {
    assert.equal((await call('POST', '/api/auth/login', { body: { orgSlug: ORG_A, email, password: WRONG_PASSWORD } })).status, 401);
  }
  assert.equal((await call('POST', '/api/auth/login', { body: { orgSlug: ORG_A, email, password: SEED_PASSWORD } })).status, 429);
});
