// P1-03/HSTS: respostas privadas da API não podem ser armazenadas em cache, e os cabeçalhos de segurança
// (incluindo HSTS) precisam continuar presentes em todas as respostas do proxy.
// Roda no host, contra a porta pública (mesma origem do navegador), como os demais testes e2e.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { BASE, ORG_A, EMAIL, SEED_PASSWORD, call } from './helpers.mjs';

/** Senha errada gerada por execução (garantidamente diferente da senha de seed); nunca armazenada como literal. */
const WRONG_PASSWORD = `errada-${randomBytes(8).toString('hex')}`;

const EXISTING_HEADERS = {
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'no-referrer',
  'strict-transport-security': 'max-age=31536000',
};

/** Requisição direta para ler cabeçalhos de resposta (o helper call não os expõe). */
async function raw(method, path, { body, cookie } = {}) {
  const headers = {};
  if (cookie) headers.cookie = cookie;
  if (body !== undefined) {
    headers['content-type'] = 'application/json';
    headers.origin = BASE;
    headers['sec-fetch-site'] = 'same-origin';
  }
  const res = await fetch(BASE + path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  await res.text();
  return res;
}

function assertNoStore(res, label) {
  assert.equal(res.headers.get('cache-control'), 'no-store', `${label}: Cache-Control deve ser no-store`);
}

function assertExistingHeadersKept(res, label) {
  for (const [name, value] of Object.entries(EXISTING_HEADERS)) {
    assert.equal(res.headers.get(name), value, `${label}: ${name} deve continuar igual`);
  }
  assert.match(res.headers.get('content-security-policy') ?? '', /default-src 'self'/, `${label}: CSP deve continuar`);
  assert.match(res.headers.get('content-security-policy') ?? '', /frame-ancestors 'none'/, `${label}: CSP deve manter frame-ancestors`);
}

test('login bem-sucedido: no-store, cookie HttpOnly e cabeçalhos existentes preservados', async () => {
  const res = await raw('POST', '/api/auth/login', { body: { orgSlug: ORG_A, email: EMAIL.agenteA, password: SEED_PASSWORD } });
  assert.equal(res.status, 200);
  assertNoStore(res, 'login 200');
  assertExistingHeadersKept(res, 'login 200');
  const cookie = res.headers.get('set-cookie') ?? '';
  assert.match(cookie, /ds_session=/);
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /SameSite=Strict/);
});

test('/api/me com sessão: no-store e cabeçalhos existentes preservados', async () => {
  const login = await call('POST', '/api/auth/login', { body: { orgSlug: ORG_A, email: EMAIL.consulta, password: SEED_PASSWORD } });
  assert.equal(login.status, 200);
  const res = await raw('GET', '/api/me', { cookie: login.cookie });
  assert.equal(res.status, 200);
  assertNoStore(res, '/api/me 200');
  assertExistingHeadersKept(res, '/api/me 200');
});

test('401 sem sessão (/api/me e rota protegida): no-store e cabeçalhos existentes preservados', async () => {
  const me = await raw('GET', '/api/me');
  assert.equal(me.status, 401);
  assertNoStore(me, '/api/me 401');
  assertExistingHeadersKept(me, '/api/me 401');

  const conv = await raw('GET', '/api/conversations?view=entrada');
  assert.equal(conv.status, 401);
  assertNoStore(conv, '/api/conversations 401');
  assertExistingHeadersKept(conv, '/api/conversations 401');
});

test('401 de login inválido: no-store', async () => {
  const res = await raw('POST', '/api/auth/login', { body: { orgSlug: ORG_A, email: EMAIL.master, password: WRONG_PASSWORD } });
  assert.equal(res.status, 401);
  assertNoStore(res, 'login 401');
  assertExistingHeadersKept(res, 'login 401');
});

test('a interface estática não recebe no-store por este ajuste (escopo restrito à API)', async () => {
  const res = await raw('GET', '/');
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('cache-control'), null);
  assertExistingHeadersKept(res, 'interface');
});
