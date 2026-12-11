import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { createServer, type AddressInfo, type Server, type Socket } from 'node:net';
import { Writable } from 'node:stream';
import type pg from 'pg';
import { buildApp, READINESS_TIMEOUT_MS } from '../src/app.ts';
import type { AppConfig } from '../src/config.ts';
import { createPool } from '../src/db.ts';

/*
 * Regressão da sonda de readiness (/api/health/ready). Sem banco real: pools falsos e um socket TCP local
 * que aceita conexões e nunca responde (banco travado). Nada sai de 127.0.0.1.
 * Dados sintéticos: o canário de erro de banco é gerado por execução e não pode aparecer na resposta.
 */

const MIGRATION = '0030_least_privilege_users_sessions';
const ORIGIN = 'http://127.0.0.1:18080';
const DB_CANARY = `canario-erro-banco-${randomBytes(6).toString('hex')}`;
// O nginx fecha em 15 s (proxy_read_timeout). A resposta precisa chegar bem antes disso.
const NGINX_PROXY_TIMEOUT_MS = 15_000;

const CFG: AppConfig = {
  env: 'development',
  port: 3000,
  publicOrigin: ORIGIN,
  cookieSecure: false,
  sessionTtlHours: 8,
  simulatedChannel: false,
  loginThrottleKey: Buffer.alloc(32, 7),
  db: { host: '127.0.0.1', port: 9, database: 'doctorsale', user: 'doctorsale_app', password: 'nao-usado' },
};
const DUMMY_HASH = 'nao-usado';
const quiet = () => new Writable({ write(_c, _e, cb) { cb(); } });

const EXPECTED_503 = { error: { code: 'unavailable', message: 'Serviço indisponível' } };

type QueryFn = (sql: string) => Promise<{ rows: unknown[]; rowCount: number }>;
interface FakeClient { query: QueryFn; release: (err?: Error | boolean) => void }
interface Probe { releases: (undefined | boolean)[]; connects: number }

/**
 * Pool falso. `connect` devolve um cliente cujo `query` segue o comportamento escolhido. `query` direto
 * (usado pelos agendadores em segundo plano) responde vazio, para não interferir nas asserções.
 */
function fakePool(connect: () => Promise<FakeClient>): { pool: pg.Pool; probe: Probe } {
  const probe: Probe = { releases: [], connects: 0 };
  const pool = {
    async connect() {
      probe.connects += 1;
      const c = await connect();
      const original = c.release;
      return { ...c, release: (err?: Error | boolean) => { probe.releases.push(err === undefined ? undefined : Boolean(err)); original(err); } };
    },
    async query() { return { rows: [], rowCount: 0 }; },
    on() { return this; },
  };
  return { pool: pool as unknown as pg.Pool, probe };
}

/** Cliente que responde a consulta de schema com a versão informada. */
const schemaClient = (version: string): FakeClient => ({
  query: async () => ({ rows: [{ version }], rowCount: 1 }),
  release: () => undefined,
});

/** Cliente cuja consulta nunca responde (banco travado durante a consulta). */
const hungClient = (): FakeClient => ({
  query: () => new Promise(() => undefined),
  release: () => undefined,
});

/** Cliente cuja consulta falha com mensagem que contém dados de banco (não podem sair na resposta). */
const failingClient = (): FakeClient => ({
  query: async () => { throw new Error(`relation public.schema_migrations: ${DB_CANARY} SELECT version`); },
  release: () => undefined,
});

async function readyStatus(app: ReturnType<typeof buildApp>) {
  const started = Date.now();
  const res = await app.inject({ method: 'GET', url: '/api/health/ready' });
  return { res, elapsed: Date.now() - started };
}

test('ready responde 200 quando o banco responde com o schema esperado', async () => {
  const { pool } = fakePool(async () => schemaClient(MIGRATION));
  const app = buildApp(CFG, pool, MIGRATION, DUMMY_HASH, quiet());
  try {
    const { res } = await readyStatus(app);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.json(), { status: 'ready', schema: MIGRATION });
  } finally {
    await app.close();
  }
});

test('ready responde 503 com formato genérico quando o schema diverge, sem expor a versão encontrada', async () => {
  const { pool, probe } = fakePool(async () => schemaClient('9999_outra_versao'));
  const app = buildApp(CFG, pool, MIGRATION, DUMMY_HASH, quiet());
  try {
    const { res } = await readyStatus(app);
    assert.equal(res.statusCode, 503);
    assert.deepEqual(res.json(), EXPECTED_503);
    assert.doesNotMatch(res.body, /9999_outra_versao|schema/);
    // Divergência de schema devolve o cliente ao pool normalmente (sem destruir).
    assert.deepEqual(probe.releases, [undefined]);
  } finally {
    await app.close();
  }
});

test('ready responde 503 quando a consulta falha, e o corpo não contém SQL nem texto do erro', async () => {
  const { pool, probe } = fakePool(async () => failingClient());
  const app = buildApp(CFG, pool, MIGRATION, DUMMY_HASH, quiet());
  try {
    const { res } = await readyStatus(app);
    assert.equal(res.statusCode, 503);
    assert.deepEqual(res.json(), EXPECTED_503);
    assert.doesNotMatch(res.body, /SELECT|schema_migrations|canario|relation/);
    assert.doesNotMatch(res.body, new RegExp(DB_CANARY));
    // Erro de consulta: o cliente é destruído, não devolvido ao pool com estado incerto.
    assert.deepEqual(probe.releases, [true]);
  } finally {
    await app.close();
  }
});

test('ready responde 503 em até READINESS_TIMEOUT_MS quando a consulta fica pendente, e destrói o cliente preso', async () => {
  const { pool, probe } = fakePool(async () => hungClient());
  const app = buildApp(CFG, pool, MIGRATION, DUMMY_HASH, quiet());
  try {
    const { res, elapsed } = await readyStatus(app);
    assert.equal(res.statusCode, 503);
    assert.deepEqual(res.json(), EXPECTED_503);
    assert.ok(elapsed < READINESS_TIMEOUT_MS + 1_000, `resposta em ${elapsed} ms, esperado perto de ${READINESS_TIMEOUT_MS} ms`);
    assert.ok(elapsed < NGINX_PROXY_TIMEOUT_MS, 'a resposta precisa sair antes do timeout do nginx');
    assert.deepEqual(probe.releases, [true]);
  } finally {
    await app.close();
  }
});

test('ready responde 503 quando a conexão do pool fica pendente (banco inacessível)', async () => {
  const { pool } = fakePool(() => new Promise<FakeClient>(() => undefined));
  const app = buildApp(CFG, pool, MIGRATION, DUMMY_HASH, quiet());
  try {
    const { res, elapsed } = await readyStatus(app);
    assert.equal(res.statusCode, 503);
    assert.deepEqual(res.json(), EXPECTED_503);
    assert.ok(elapsed < NGINX_PROXY_TIMEOUT_MS);
  } finally {
    await app.close();
  }
});

test('ready se recupera: 503 com banco indisponível e 200 depois que o banco volta', async () => {
  let up = false;
  const { pool } = fakePool(async () => (up ? schemaClient(MIGRATION) : failingClient()));
  const app = buildApp(CFG, pool, MIGRATION, DUMMY_HASH, quiet());
  try {
    assert.equal((await readyStatus(app)).res.statusCode, 503);
    up = true;
    const back = await readyStatus(app);
    assert.equal(back.res.statusCode, 200);
    assert.deepEqual(back.res.json(), { status: 'ready', schema: MIGRATION });
  } finally {
    await app.close();
  }
});

test('live responde 200 sem depender do banco, mesmo com a conexão travada', async () => {
  const { pool, probe } = fakePool(() => new Promise<FakeClient>(() => undefined));
  const app = buildApp(CFG, pool, MIGRATION, DUMMY_HASH, quiet());
  try {
    const res = await app.inject({ method: 'GET', url: '/api/health/live' });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.json(), { status: 'ok' });
    assert.equal(probe.connects, 0, 'liveness não deve abrir conexão com o banco');
  } finally {
    await app.close();
  }
});

test('ready com pool real e porta fechada (banco parado) responde 503 rapidamente', async () => {
  // Porta obtida e fechada: nada escuta nela, então a conexão é recusada.
  const closed = createServer();
  await new Promise<void>((resolve) => closed.listen(0, '127.0.0.1', () => resolve()));
  const port = (closed.address() as AddressInfo).port;
  await new Promise<void>((resolve) => closed.close(() => resolve()));

  const pool = createPool({ host: '127.0.0.1', port, database: 'doctorsale', user: 'doctorsale_app', password: 'nao-usado' });
  const app = buildApp(CFG, pool, MIGRATION, DUMMY_HASH, quiet());
  try {
    const { res, elapsed } = await readyStatus(app);
    assert.equal(res.statusCode, 503);
    assert.deepEqual(res.json(), EXPECTED_503);
    assert.ok(elapsed < NGINX_PROXY_TIMEOUT_MS);
  } finally {
    await app.close();
    await pool.end().catch(() => undefined);
  }
});

test('ready com pool real e banco travado (aceita TCP, nunca responde) responde 503 antes do timeout do nginx', async () => {
  // Simula o banco parado de forma que o TCP conecta mas o protocolo não avança: o caso que causava 504.
  const sockets = new Set<Socket>();
  const hole: Server = createServer((sock) => { sockets.add(sock); sock.on('error', () => undefined); });
  await new Promise<void>((resolve) => hole.listen(0, '127.0.0.1', () => resolve()));
  const port = (hole.address() as AddressInfo).port;

  const pool = createPool({ host: '127.0.0.1', port, database: 'doctorsale', user: 'doctorsale_app', password: 'nao-usado' });
  const app = buildApp(CFG, pool, MIGRATION, DUMMY_HASH, quiet());
  try {
    const { res, elapsed } = await readyStatus(app);
    assert.equal(res.statusCode, 503);
    assert.deepEqual(res.json(), EXPECTED_503);
    assert.ok(elapsed < NGINX_PROXY_TIMEOUT_MS, `resposta em ${elapsed} ms, acima do timeout do nginx`);
  } finally {
    await app.close();
    for (const s of sockets) s.destroy();
    await new Promise<void>((resolve) => hole.close(() => resolve()));
    await pool.end().catch(() => undefined);
  }
});
