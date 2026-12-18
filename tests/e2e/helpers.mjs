// Utilitários de teste. Rodam no host, falam só com a porta pública (mesma origem do navegador).
import { readFileSync } from 'node:fs';
import { randomInt } from 'node:crypto';
import { fileURLToPath } from 'node:url';

export const BASE = process.env.BASE_URL ?? 'http://127.0.0.1:18080';
export const ORIGIN = process.env.TEST_ORIGIN ?? BASE;
export const SECRETS_DIR = process.env.SECRETS_DIR ?? fileURLToPath(new URL('../../secrets/', import.meta.url));
export const SEED_PASSWORD = readFileSync(`${SECRETS_DIR}seed_password.txt`, 'utf8').trim();

export const ORG_A = 'clinica-demo';
export const ORG_B = 'clinica-qa';
export const EMAIL = {
  master: 'coordenacao@clinica-demo.example.test',
  agenteA: 'agente.a@clinica-demo.example.test',
  agenteB: 'agente.b@clinica-demo.example.test',
  semFila: 'agente.sem-fila@clinica-demo.example.test',
  consulta: 'consulta@clinica-demo.example.test',
  supervisao: 'supervisao@clinica-demo.example.test',
  qa: 'agente@clinica-qa.example.test',
  qaMaster: 'coordenacao@clinica-qa.example.test',
};

/** Chamada HTTP. Mutações enviam Origin da própria origem e JSON, como um navegador faria. */
export async function call(method, path, { body, cookie, headers = {}, rawBody } = {}) {
  const h = { ...headers };
  if (cookie) h.cookie = cookie;
  if (method !== 'GET') {
    h['content-type'] = h['content-type'] ?? 'application/json';
    h.origin = h.origin ?? ORIGIN;
    h['sec-fetch-site'] = h['sec-fetch-site'] ?? 'same-origin';
  }
  const res = await fetch(BASE + path, {
    method,
    headers: h,
    body: rawBody ?? (method === 'GET' ? undefined : JSON.stringify(body ?? {})),
  });
  const raw = await res.text();
  let data = null;
  try { data = raw ? JSON.parse(raw) : null; } catch { data = null; }
  const setCookie = res.headers.getSetCookie?.() ?? [];
  const sessionLine = setCookie.find((c) => c.startsWith('ds_session=')) ?? null;
  const token = sessionLine ? sessionLine.split(';')[0] : null;
  return { status: res.status, data, raw, setCookie: sessionLine, cookie: token };
}

export async function login(orgSlug, email, password = SEED_PASSWORD) {
  const r = await call('POST', '/api/auth/login', { body: { orgSlug, email, password } });
  if (r.status !== 200 || !r.cookie) throw new Error(`login falhou (${r.status})`);
  const me = await call('GET', '/api/me', { cookie: r.cookie });
  return { cookie: r.cookie, me: me.data };
}

export const uniqueDigits = (n) => {
  if (!Number.isInteger(n) || n < 1 || n > 12) throw new RangeError('comprimento de dígitos sintéticos inválido');
  return String(randomInt(0, 10 ** n)).padStart(n, '0');
};
export const syntheticPhone = () => `00977${uniqueDigits(8)}`; // 13 dígitos sintéticos, sem formato de número real
export const syntheticCpf = () => `000${uniqueDigits(8)}`; // 11 dígitos, inválido por desenho; baixa colisão entre testes
export const queueId = (me, name) => me.scope.queues.find((q) => q.name === name)?.id;
