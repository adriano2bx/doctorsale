// P1-01: cookie de sessão apresentado e inválido (malformado, expirado ou revogado) deve gerar 401 com expiração do cookie.
// Dados sintéticos (usuário de seed do roteiro). Só roda contra o stack de QA isolado: recusa o stack principal.
// Para o caso expirado, altera apenas a linha de sessão criada por este teste, no banco do projeto de QA.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { call, login, EMAIL, ORG_A, BASE, SEED_PASSWORD } from './helpers.mjs';

const MAIN_PORT_URL = 'http://127.0.0.1:18080';
const QA_PROJECT = process.env.DOCTORSALE_QA_PROJECT ?? 'doctorsale-verify';
if (BASE === MAIN_PORT_URL || QA_PROJECT === 'doctorsale-mvp') {
  throw new Error('auth-invalid-cookie: recusado, aponta para o stack principal (doctorsale-mvp / 18080)');
}

/** Atributos atuais do cookie de sessão (app.ts: sessionCookie). Expiração deve repetir Path, HttpOnly e SameSite. */
function assertExpiredCookie(setCookie) {
  assert.ok(setCookie, 'resposta 401 deveria remover o cookie com Set-Cookie');
  assert.match(setCookie, /^ds_session=;/);
  assert.match(setCookie, /Path=\//);
  assert.match(setCookie, /HttpOnly/);
  assert.match(setCookie, /SameSite=Strict/);
  assert.match(setCookie, /Max-Age=0/);
}

/** Atualiza a expiração da sessão deste teste no banco de QA (identificada pelo hash do token, não por usuário). */
function expireSessionInQaDb(token) {
  const tokenHash = createHash('sha256').update(token).digest('hex');
  const sql = `UPDATE public.sessions SET expires_at = now() - interval '1 minute' WHERE token_hash = '${tokenHash}' AND revoked_at IS NULL`;
  const out = execFileSync('docker', ['compose', '-p', QA_PROJECT, 'exec', '-T', 'db', 'psql', '-U', 'postgres', '-d', 'doctorsale', '-v', 'ON_ERROR_STOP=1', '-tAc', sql], { encoding: 'utf8' });
  assert.match(out, /^UPDATE 1/m, 'exatamente uma sessão de teste deveria ser expirada');
}

test('cookie malformado gera 401 com expiração do cookie', async () => {
  const r = await call('GET', '/api/me', { cookie: 'ds_session=token-malformado!!' });
  assert.equal(r.status, 401);
  assert.equal(r.data.error.code, 'unauthenticated');
  assertExpiredCookie(r.setCookie);
});

test('cookie revogado (após logout) gera 401 com expiração do cookie', async () => {
  const s = await login(ORG_A, EMAIL.consulta);
  assert.equal((await call('POST', '/api/auth/logout', { cookie: s.cookie, body: {} })).status, 204);
  const r = await call('GET', '/api/me', { cookie: s.cookie });
  assert.equal(r.status, 401);
  assertExpiredCookie(r.setCookie);
});

test('cookie expirado gera 401 com expiração do cookie', async () => {
  const s = await login(ORG_A, EMAIL.consulta);
  assert.equal((await call('GET', '/api/me', { cookie: s.cookie })).status, 200, 'antes de expirar, a sessão deve estar válida');
  expireSessionInQaDb(s.cookie.split('=').slice(1).join('='));
  const r = await call('GET', '/api/me', { cookie: s.cookie });
  assert.equal(r.status, 401);
  assert.equal(r.data.error.code, 'unauthenticated');
  assertExpiredCookie(r.setCookie);
});

test('pedido sem cookie não gera Set-Cookie', async () => {
  const r = await call('GET', '/api/me');
  assert.equal(r.status, 401);
  assert.equal(r.setCookie, null);
  assert.doesNotMatch(r.raw, /ds_session/);
});

test('fluxo normal segue: login com cookie novo, /api/me 200 e logout 204 com expiração', async () => {
  const login1 = await call('POST', '/api/auth/login', { body: { orgSlug: ORG_A, email: EMAIL.consulta, password: SEED_PASSWORD } });
  assert.equal(login1.status, 200);
  assert.match(login1.setCookie, /^ds_session=[^;]+;/);
  assert.match(login1.setCookie, /Max-Age=28800/);
  assert.match(login1.setCookie, /HttpOnly/);
  assert.equal((await call('GET', '/api/me', { cookie: login1.cookie })).status, 200);
  const out = await call('POST', '/api/auth/logout', { cookie: login1.cookie, body: {} });
  assert.equal(out.status, 204);
  assertExpiredCookie(out.setCookie);
  assert.equal((await call('GET', '/api/me', { cookie: login1.cookie })).status, 401);
});
