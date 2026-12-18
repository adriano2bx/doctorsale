import { test } from 'node:test';
import assert from 'node:assert/strict';

const BASE_URL = process.env.BASE_URL ?? 'http://127.0.0.1:18080';
const UUID = '11111111-1111-4111-8111-111111111111';
const SECURITY_HEADERS = {
  'strict-transport-security': 'max-age=31536000',
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'no-referrer',
};

async function request(path) {
  return fetch(new URL(path, BASE_URL), { signal: AbortSignal.timeout(5_000) });
}

function assertSecurityHeaders(response, label) {
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
    assert.equal(response.headers.get(name), value, `${label}: ${name}`);
  }
  const csp = response.headers.get('content-security-policy') ?? '';
  const expectedDirectives = [
    /(?:^|;\s*)default-src 'self'(?:;|$)/,
    /(?:^|;\s*)img-src 'self' data: blob:(?:;|$)/,
    /(?:^|;\s*)media-src 'self' blob:(?:;|$)/,
    /(?:^|;\s*)style-src 'self' 'unsafe-inline'(?:;|$)/,
    /(?:^|;\s*)script-src 'self'(?:;|$)/,
    /(?:^|;\s*)connect-src 'self'(?:;|$)/,
    /(?:^|;\s*)frame-ancestors 'none'(?:;|$)/,
    /(?:^|;\s*)base-uri 'none'(?:;|$)/,
    /(?:^|;\s*)form-action 'self'(?:;|$)/,
  ];
  for (const directive of expectedDirectives) {
    assert.match(csp, directive, `${label}: required CSP directive ${directive}`);
  }
}

test('web root returns security headers including HSTS', async () => {
  const response = await request('/');
  assert.equal(response.status, 200);
  assertSecurityHeaders(response, 'root');
});

test('API proxy errors remain private and retain security headers', async () => {
  const response = await request('/api/health/ready');
  assert.equal(response.status, 502, 'smoke upstream has no listener on the API port');
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assertSecurityHeaders(response, 'API');
});

test('special upload proxy locations retain HSTS and no-store on upstream failure', async () => {
  const routes = [
    `/api/products/${UUID}/files`,
    `/api/contacts/${UUID}/documents`,
    `/api/contacts/${UUID}/photo`,
  ];
  for (const route of routes) {
    const response = await request(route);
    assert.equal(response.status, 502, `${route}: smoke upstream has no listener on the API port`);
    assert.equal(response.headers.get('cache-control'), 'no-store', `${route}: cache control`);
    assertSecurityHeaders(response, route);
  }
});
