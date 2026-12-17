import { before, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { Writable } from 'node:stream';
import type pg from 'pg';
import { buildApp } from '../src/app.ts';
import type { AppConfig } from '../src/config.ts';
import { hashPassword } from '../src/security.ts';

// Dados sintéticos. Os canários são gerados a cada execução (node:crypto) e não podem aparecer em nenhuma saída de log.
const ORIGIN = 'http://127.0.0.1:18080';
const SLUG = 'clinica-sintetica';

/** Sufixo aleatório por execução; nunca persistido nem exibido. */
const runtimeToken = (prefix: string) => `${prefix}-${randomBytes(6).toString('hex')}`;
const SENHA_AUTH_1 = `senha-${randomBytes(12).toString('hex')}`; // gerada por execução; não armazenada como literal
const SENHA_AUTH_2 = `senha-${randomBytes(12).toString('hex')}`; // gerada por execução; não armazenada como literal
const SENHA_AUTH_3 = `senha-${randomBytes(12).toString('hex')}`; // gerada por execução; não armazenada como literal
const SENHA_AUTH_4 = `senha-${randomBytes(12).toString('hex')}`; // gerada por execução; não armazenada como literal
const SENHA_AUTH_5 = `senha-${randomBytes(12).toString('hex')}`; // gerada por execução; não armazenada como literal
const SENHA_AUTH_6 = `senha-${randomBytes(12).toString('hex')}`; // gerada por execução; não armazenada como literal

/** CPF sintético de 11 dígitos com dígitos verificadores calculados na hora; não é exibido nem gravado. */
function syntheticCpf(): string {
  const d = Array.from(randomBytes(9), (b) => b % 10);
  if (d.every((x) => x === d[0])) d[0] = (d[0] + 1) % 10;
  for (let k = 9; k <= 10; k++) {
    let s = 0;
    for (let i = 0; i < k; i++) s += d[i] * (k + 1 - i);
    d[k] = ((s * 10) % 11) % 10;
  }
  return d.join('');
}

const CANARY = {
  email: `canario.email.${randomBytes(6).toString('hex')}@qa.example.test`,
  password: runtimeToken('canario-senha'),
  cookie: runtimeToken('canario-cookie'),
  authorization: runtimeToken('canario-authorization'),
  header: runtimeToken('canario-cabecalho'),
  query: runtimeToken('canario-query'),
  cpf: syntheticCpf(),
  phone: '00977000111',
  path: runtimeToken('canario-caminho'),
  dbMessage: runtimeToken('canario-erro-banco'),
};
const CANARY_VALUES = Object.values(CANARY);

const CFG: AppConfig = {
  env: 'development',
  port: 3000,
  publicOrigin: ORIGIN,
  cookieSecure: false,
  sessionTtlHours: 8,
  simulatedChannel: false,
  loginThrottleKey: Buffer.alloc(32, 7),
  db: { host: 'db', port: 5432, database: 'doctorsale', user: 'doctorsale_app', password: 'nao-usado' },
};

type Row = Record<string, unknown>;
type Handler = (sql: string, values: unknown[]) => Row[] | Promise<Row[]>;

/** Pool falso: registra cada consulta e responde pelo handler. Nenhuma conexão real é aberta. */
function fakePool(handler: Handler) {
  const calls: { sql: string; values: unknown[] }[] = [];
  const states = new Map<string, { failures: number; leased: boolean }>();
  const pool = {
    async query(sql: string, values: unknown[] = []) {
      calls.push({ sql, values });
      if (sql.includes('login_throttle_settings')) return { rows: [{ max_failures: 5, window_ms: 900000, lease_ms: 60000, renew_ms: 5000, grace_ms: 5000, max_keys: 10000 }], rowCount: 1 };
      if (sql.includes('login_throttle_reserve')) {
        const key = Buffer.from(values[0] as Buffer).toString('hex');
        const state = states.get(key) ?? { failures: 0, leased: false };
        states.set(key, state);
        if (state.leased) return { rows: [{ r_outcome: 'busy', r_started_at: null, r_retry_after_ms: '1000' }], rowCount: 1 };
        if (state.failures >= 5) return { rows: [{ r_outcome: 'blocked', r_started_at: null, r_retry_after_ms: '900000' }], rowCount: 1 };
        state.leased = true;
        return { rows: [{ r_outcome: 'allowed', r_started_at: new Date().toISOString(), r_retry_after_ms: '0' }], rowCount: 1 };
      }
      if (sql.includes('login_throttle_fail') || sql.includes('login_throttle_clear')) {
        const key = Buffer.from(values[0] as Buffer).toString('hex');
        const state = states.get(key);
        if (state) {
          state.leased = false;
          if (sql.includes('login_throttle_fail')) state.failures += 1;
          else state.failures = 0;
        }
        return { rows: [], rowCount: 1 };
      }
      if (sql.includes('login_throttle_renew')) return { rows: [{ ok: true }], rowCount: 1 };
      if (sql.includes('login_throttle_mark_known')) return { rows: [{ known: true }], rowCount: 1 };
      const rows = await handler(sql, values);
      return { rows, rowCount: rows.length };
    },
    async connect() {
      throw new Error('conexão de transação não usada nestes testes');
    },
    on() { return this; },
  };
  return { pool: pool as unknown as pg.Pool, calls };
}

function captureStream() {
  const chunks: string[] = [];
  const stream = new Writable({
    write(chunk, _enc, cb) { chunks.push(chunk.toString()); cb(); },
  });
  return { stream, text: () => chunks.join('') };
}

/** Destino de log descartável para testes que não inspecionam logs. */
const quiet = () => captureStream().stream;

function parseLines(text: string): Record<string, unknown>[] {
  return text.split('\n').filter(Boolean).map((line) => JSON.parse(line) as Record<string, unknown>);
}

const auditInserts = (calls: { sql: string; values: unknown[] }[]) =>
  calls.filter((c) => c.sql.includes('audit_events'));

let correctHash: string;
let dummyHash: string;
before(async () => {
  correctHash = await hashPassword(SENHA_AUTH_1);
  dummyHash = await hashPassword('equalizador-de-teste');
});

/** Conta conhecida (existe em organização existente), com hash real. */
function knownAccountHandler(): Handler {
  return (sql) => {
    if (sql.includes('session_create_if_current')) return [{ created: true }];
    if (sql.includes('auth_find_user')) {
      return [{
        org_id: '11111111-1111-4111-8111-111111111111', org_name: 'Clínica Sintética', org_type: 'saude',
        user_id: '22222222-2222-4222-8222-222222222222', user_name: 'Usuário Sintético', user_role: 'agente',
        user_status: 'ativo', password_hash: correctHash, credential_version: 1,
      }];
    }
    return [];
  };
}

/** Nenhuma conta encontrada: vale para slug inexistente e para e-mail inexistente (a consulta não distingue). */
const unknownHandler: Handler = () => [];

function loginBody(orgSlug: string, email: string, password: string) {
  return { orgSlug, email, password };
}

// ---------- DEF-02: auditoria de falha de login ----------

test('DEF-02 regressão: slug inexistente não grava linha de auditoria', async () => {
  const { pool, calls } = fakePool(unknownHandler);
  const app = buildApp(CFG, pool, '0030_least_privilege_users_sessions', dummyHash, quiet());
  try {
    const res = await app.inject({
      method: 'POST', url: '/api/auth/login', headers: { origin: ORIGIN },
      payload: loginBody('slug-sintetico-inexistente', CANARY.email, CANARY.password),
    });
    assert.equal(res.statusCode, 401);
    assert.equal(auditInserts(calls).length, 0, 'organização desconhecida não pode gerar linha de auditoria');
  } finally {
    await app.close();
  }
});

test('DEF-02 regressão: usuário inexistente também não grava linha sem organização', async () => {
  const { pool, calls } = fakePool(unknownHandler);
  const app = buildApp(CFG, pool, '0030_least_privilege_users_sessions', dummyHash, quiet());
  try {
    const res = await app.inject({
      method: 'POST', url: '/api/auth/login', headers: { origin: ORIGIN },
      payload: loginBody(SLUG, 'conta-inexistente@qa.example.test', CANARY.password),
    });
    assert.equal(res.statusCode, 401);
    assert.equal(auditInserts(calls).length, 0);
  } finally {
    await app.close();
  }
});

test('DEF-02 regressão: senha errada de conta conhecida continua auditada, com organização e ator', async () => {
  const { pool, calls } = fakePool(knownAccountHandler());
  const app = buildApp(CFG, pool, '0030_least_privilege_users_sessions', dummyHash, quiet());
  try {
    const res = await app.inject({
      method: 'POST', url: '/api/auth/login', headers: { origin: ORIGIN },
      payload: loginBody(SLUG, 'conta.sintetica@qa.example.test', SENHA_AUTH_2),
    });
    assert.equal(res.statusCode, 401);
    assert.ok(calls.some((c) => c.sql.includes('login_throttle_mark_known')), 'identidade existente deve ser protegida do descarte de chaves não confirmadas');
    const audits = auditInserts(calls);
    assert.equal(audits.length, 1);
    assert.equal(audits[0].values[0], '11111111-1111-4111-8111-111111111111', 'organização registrada');
    assert.equal(audits[0].values[1], '22222222-2222-4222-8222-222222222222', 'ator registrado');
    assert.equal(audits[0].values[2], 'login_fail');
  } finally {
    await app.close();
  }
});

test('DEF-02: resposta pública é igual para slug inexistente e senha errada', async () => {
  const a = fakePool(unknownHandler);
  const b = fakePool(knownAccountHandler());
  const appA = buildApp(CFG, a.pool, 'x', dummyHash, quiet());
  const appB = buildApp(CFG, b.pool, 'x', dummyHash, quiet());
  try {
    const r1 = await appA.inject({ method: 'POST', url: '/api/auth/login', headers: { origin: ORIGIN }, payload: loginBody('slug-inexistente', 'a@x.test', SENHA_AUTH_3) });
    const r2 = await appB.inject({ method: 'POST', url: '/api/auth/login', headers: { origin: ORIGIN }, payload: loginBody(SLUG, 'a@x.test', SENHA_AUTH_4) });
    assert.equal(r1.statusCode, r2.statusCode);
    assert.deepEqual(r1.json(), r2.json());
  } finally {
    await appA.close();
    await appB.close();
  }
});

// ---------- DEF-01: limite de tentativas na rota ----------

test('DEF-01 regressão na rota: após cinco falhas, a sexta tentativa é recusada sem consultar o banco', async () => {
  const { pool, calls } = fakePool(knownAccountHandler());
  const app = buildApp(CFG, pool, 'x', dummyHash, quiet());
  try {
    const payload = loginBody(SLUG, 'conta.sintetica@qa.example.test', SENHA_AUTH_5);
    for (let i = 0; i < 5; i++) {
      const r = await app.inject({ method: 'POST', url: '/api/auth/login', headers: { origin: ORIGIN }, payload });
      assert.equal(r.statusCode, 401);
    }
    const before = calls.filter((c) => c.sql.includes('auth_find_user')).length;
    const blocked = await app.inject({ method: 'POST', url: '/api/auth/login', headers: { origin: ORIGIN }, payload });
    assert.equal(blocked.statusCode, 429);
    assert.equal(calls.filter((c) => c.sql.includes('auth_find_user')).length, before, 'chave bloqueada não chega ao banco');
  } finally {
    await app.close();
  }
});

test('limite compartilhado: storage indisponível responde 503 sem lookup de conta ou sessão', async () => {
  const { pool, calls } = fakePool(unknownHandler);
  const query = pool.query.bind(pool);
  pool.query = async (sql: string, values?: unknown[]) => {
    if (sql.includes('login_throttle_settings')) throw new Error('erro sintético de storage');
    return query(sql, values);
  };
  const app = buildApp(CFG, pool, 'x', dummyHash, quiet());
  try {
    const res = await app.inject({ method: 'POST', url: '/api/auth/login', headers: { origin: ORIGIN }, payload: loginBody(SLUG, CANARY.email, CANARY.password) });
    assert.equal(res.statusCode, 503);
    assert.equal(res.json().error.code, 'unavailable');
    assert.equal(calls.some(c => c.sql.includes('auth_find_user')), false);
    assert.equal(calls.some(c => c.sql.includes('sessions')), false);
  } finally { await app.close(); }
});

// ---------- DEF-03: logs observáveis e sanitizados ----------

test('DEF-03: logs registram método, rota parametrizada e status, e não contêm canários', async () => {
  const out = captureStream();
  const { pool } = fakePool((sql) => {
    // Falha forçada de banco com canário na mensagem: deve virar 500 sem vazar o texto.
    if (sql.includes('auth_find_user')) throw new Error(`${CANARY.dbMessage} ${CANARY.email} ${CANARY.password}`);
    return [];
  });
  const app = buildApp(CFG, pool, 'x', dummyHash, out.stream);
  const statuses: number[] = [];
  try {
    // 1) Login com canários em query, cabeçalhos, cookie e corpo (e-mail, senha, CPF, telefone).
    const login = await app.inject({
      method: 'POST',
      url: `/api/auth/login?q=${CANARY.query}`,
      headers: {
        origin: ORIGIN,
        cookie: `ds_session=${CANARY.cookie}`,
        authorization: `Bearer ${CANARY.authorization}`,
        'x-canario': CANARY.header,
      },
      payload: { orgSlug: 'clinica-erro', email: CANARY.email, password: CANARY.password, cpf: CANARY.cpf, telefone: CANARY.phone },
    });
    statuses.push(login.statusCode);

    // 2) Rota protegida com canário no cookie, na query e no caminho.
    const me = await app.inject({
      method: 'GET',
      url: `/api/me?q=${CANARY.query}`,
      headers: { cookie: `ds_session=${CANARY.cookie}`, authorization: `Bearer ${CANARY.authorization}` },
    });
    statuses.push(me.statusCode);

    const contact = await app.inject({
      method: 'GET',
      url: `/api/contacts/${CANARY.path}`,
      headers: { cookie: `ds_session=${CANARY.cookie}` },
    });
    statuses.push(contact.statusCode);

    // 3) JSON malformado com canário: erro de validação, sem eco do corpo.
    const malformed = await app.inject({
      method: 'POST', url: '/api/auth/login', headers: { origin: ORIGIN, 'content-type': 'application/json' },
      payload: `{"email":"${CANARY.email}",`,
    });
    statuses.push(malformed.statusCode);
  } finally {
    await app.close();
  }

  const text = out.text();
  const lines = parseLines(text);
  assert.ok(lines.length >= 4, `esperava ao menos 4 linhas de log, obteve ${lines.length}`);

  // Rota parametrizada e status são preservados.
  const requestLines = lines.filter((l) => l.msg === 'request');
  assert.ok(requestLines.some((l) => l.route === '/api/auth/login' && l.method === 'POST' && l.status === 500));
  assert.ok(requestLines.some((l) => l.route === '/api/me' && l.method === 'GET' && l.status === 401));
  assert.ok(requestLines.some((l) => l.route === '/api/contacts/:id' && l.status === statuses[2]));
  for (const line of requestLines) {
    assert.deepEqual(Object.keys(line).filter((k) => !['level', 'time', 'msg', 'pid', 'hostname', 'method', 'route', 'status'].includes(k)), []);
  }
  assert.ok(lines.some((l) => l.msg === 'internal_error' && l.route === '/api/auth/login' && l.errName === 'Error'));
  assert.ok(lines.every((l) => !('errCode' in l) || /^[A-Z0-9]{2,10}$/.test(l.errCode)), 'código de erro logado deve ser curto e técnico');
  assert.ok(lines.every((l) => !('errConstraint' in l) || /^[A-Za-z0-9_]{1,100}$/.test(l.errConstraint)), 'constraint logada deve ser só identificador técnico');

  // Nenhum canário, nenhuma stack e nenhuma URL com query string.
  for (const value of CANARY_VALUES) {
    assert.equal(text.includes(value), false, `canário ${value.slice(0, 12)}… apareceu nos logs`);
  }
  assert.equal(/\bat [\w.<>]+ \(/.test(text), false, 'stack trace não pode aparecer nos logs');
  assert.equal(text.includes('?q='), false, 'query string não pode aparecer nos logs');
  assert.equal(text.includes('ds_session'), false, 'cookie não pode aparecer nos logs');
  assert.equal(text.toLowerCase().includes('authorization'), false, 'cabeçalho Authorization não pode aparecer nos logs');
});

test('DEF-03: requisição sem erro gera log mínimo com método, rota e status', async () => {
  const out = captureStream();
  const { pool } = fakePool(unknownHandler);
  const app = buildApp(CFG, pool, 'x', dummyHash, out.stream);
  try {
    const r = await app.inject({ method: 'GET', url: '/api/me' });
    assert.equal(r.statusCode, 401);
  } finally {
    await app.close();
  }
  const lines = parseLines(out.text()).filter((l) => l.msg === 'request');
  assert.equal(lines.length, 1);
  assert.equal(lines[0].route, '/api/me');
  assert.equal(lines[0].method, 'GET');
  assert.equal(lines[0].status, 401);
});

// ---------- P1-01: cookie de sessão inválido é removido na resposta 401 ----------

test('P1-01: cookie apresentado que não resolve gera 401 com expiração do cookie, mesmos atributos', async () => {
  const { pool } = fakePool(unknownHandler);
  const app = buildApp(CFG, pool, 'x', dummyHash, quiet());
  try {
    const r = await app.inject({ method: 'GET', url: '/api/me', headers: { cookie: 'ds_session=token-sintetico-invalido' } });
    assert.equal(r.statusCode, 401);
    const setCookie = String(r.headers['set-cookie'] ?? '');
    assert.match(setCookie, /^ds_session=;/);
    assert.match(setCookie, /Path=\//);
    assert.match(setCookie, /HttpOnly/);
    assert.match(setCookie, /SameSite=Strict/);
    assert.match(setCookie, /Max-Age=0/);
    assert.doesNotMatch(setCookie, /Secure/, 'CFG de teste usa cookieSecure: false');
  } finally {
    await app.close();
  }
});

test('P1-01: sem cookie, o 401 não envia Set-Cookie', async () => {
  const { pool } = fakePool(unknownHandler);
  const app = buildApp(CFG, pool, 'x', dummyHash, quiet());
  try {
    const r = await app.inject({ method: 'GET', url: '/api/me' });
    assert.equal(r.statusCode, 401);
    assert.equal(r.headers['set-cookie'], undefined);
  } finally {
    await app.close();
  }
});

test('P1-01: cookie vazio (ds_session=) não gera Set-Cookie', async () => {
  const { pool } = fakePool(unknownHandler);
  const app = buildApp(CFG, pool, 'x', dummyHash, quiet());
  try {
    const r = await app.inject({ method: 'GET', url: '/api/me', headers: { cookie: 'ds_session=' } });
    assert.equal(r.statusCode, 401);
    assert.equal(r.headers['set-cookie'], undefined);
  } finally {
    await app.close();
  }
});

test('P1-04: cookies de sessão duplicados são rejeitados e limpos sem resolver sessão', async () => {
  const { pool, calls } = fakePool(unknownHandler);
  const app = buildApp(CFG, pool, 'x', dummyHash, quiet());
  try {
    const r = await app.inject({ method: 'GET', url: '/api/me', headers: { cookie: 'ds_session=primeiro; ds_session=segundo' } });
    assert.equal(r.statusCode, 401);
    assert.match(String(r.headers['set-cookie'] ?? ''), /^ds_session=;/);
    assert.equal(calls.some((call) => call.sql.includes('session_resolve')), false);
  } finally {
    await app.close();
  }
});

test('T-06: cookie seguro usa __Host-, Secure e Path=/ e é lido/expirado nesse nome', async () => {
  const secureConfig: AppConfig = { ...CFG, env: 'production', publicOrigin: 'https://auth.example.test', cookieSecure: true };
  const { pool } = fakePool(unknownHandler);
  const app = buildApp(secureConfig, pool, 'x', dummyHash, quiet());
  try {
    const r = await app.inject({ method: 'GET', url: '/api/me', headers: { cookie: '__Host-ds_session=token-sintetico-invalido' } });
    assert.equal(r.statusCode, 401);
    const setCookie = String(r.headers['set-cookie'] ?? '');
    assert.match(setCookie, /^__Host-ds_session=;/);
    assert.match(setCookie, /Path=\//);
    assert.match(setCookie, /HttpOnly/);
    assert.match(setCookie, /SameSite=Strict/);
    assert.match(setCookie, /Max-Age=0/);
    assert.match(setCookie, /Secure/);
    assert.doesNotMatch(setCookie, /Domain=/i);
  } finally { await app.close(); }
});

test('T-06: cookie sem prefixo de host não autentica em configuração segura', async () => {
  const secureConfig: AppConfig = { ...CFG, env: 'production', publicOrigin: 'https://auth.example.test', cookieSecure: true };
  const { pool, calls } = fakePool(unknownHandler);
  const app = buildApp(secureConfig, pool, 'x', dummyHash, quiet());
  try {
    const r = await app.inject({ method: 'GET', url: '/api/me', headers: { cookie: 'ds_session=token-antigo' } });
    assert.equal(r.statusCode, 401);
    assert.equal(r.headers['set-cookie'], undefined);
    assert.equal(calls.some((call) => call.sql.includes('session_resolve')), false);
  } finally { await app.close(); }
});

// ---------- P1-02: senha não é aparada no login ----------

function accountWithHashHandler(hash: string): Handler {
  return (sql) => {
    if (sql.includes('session_create_if_current')) return [{ created: true }];
    if (sql.includes('auth_find_user')) {
      return [{
        org_id: '11111111-1111-4111-8111-111111111111', org_name: 'Clínica Sintética', org_type: 'saude',
        user_id: '22222222-2222-4222-8222-222222222222', user_name: 'Usuário Sintético', user_role: 'agente',
        user_status: 'ativo', password_hash: hash, credential_version: 1,
      }];
    }
    return [];
  };
}

/** Pool falso com cliente de transação: registra BEGIN/set_config/INSERT também, para alcançar a auditoria de login_ok. */
function fakePoolWithClient(handler: Handler) {
  const { pool, calls } = fakePool(handler);
  const client = {
    async query(sql: string, values: unknown[] = []) {
      calls.push({ sql, values });
      const rows = await handler(sql, values);
      return { rows, rowCount: rows.length };
    },
    release() {},
  };
  (pool as unknown as { connect: () => Promise<typeof client> }).connect = async () => client;
  return { pool, calls };
}

const actionsOf = (calls: { sql: string; values: unknown[] }[]) =>
  auditInserts(calls).map((c) => c.values[2]);

test('P1-02: senha com espaços autentica só com o valor exato; variante aparada é recusada', async () => {
  const spaced = ' senha sintetica com espacos ';
  const hash = await hashPassword(spaced);
  const exact = fakePoolWithClient(accountWithHashHandler(hash));
  const appExact = buildApp(CFG, exact.pool, 'x', dummyHash, quiet());
  const trimmed = fakePoolWithClient(accountWithHashHandler(hash));
  const appTrimmed = buildApp(CFG, trimmed.pool, 'x', dummyHash, quiet());
  try {
    const rExact = await appExact.inject({ method: 'POST', url: '/api/auth/login', headers: { origin: ORIGIN },
      payload: loginBody(SLUG, 'conta.sintetica@qa.example.test', spaced) });
    assert.notEqual(rExact.json().error?.code, 'invalid_credentials', 'valor exato deve passar na verificação de senha');
    assert.ok(actionsOf(exact.calls).includes('login_ok'), 'valor exato deve registrar login_ok');
    assert.equal(actionsOf(exact.calls).includes('login_fail'), false, 'valor exato não registra login_fail');

    const rTrimmed = await appTrimmed.inject({ method: 'POST', url: '/api/auth/login', headers: { origin: ORIGIN },
      payload: loginBody(SLUG, 'conta.sintetica@qa.example.test', spaced.trim()) });
    assert.equal(rTrimmed.statusCode, 401);
    assert.equal(rTrimmed.json().error.code, 'invalid_credentials');
    assert.ok(actionsOf(trimmed.calls).includes('login_fail'), 'variante aparada registra login_fail');
    assert.equal(actionsOf(trimmed.calls).includes('login_ok'), false, 'variante aparada não registra login_ok');
  } finally {
    await appExact.close();
    await appTrimmed.close();
  }
});

test('P1-02: senha sem espaços autentica com o valor exato e registra login_ok; senha errada registra login_fail', async () => {
  const plain = SENHA_AUTH_6;
  const hash = await hashPassword(plain);
  const { pool, calls } = fakePoolWithClient(accountWithHashHandler(hash));
  const app = buildApp(CFG, pool, 'x', dummyHash, quiet());
  try {
    const rOk = await app.inject({ method: 'POST', url: '/api/auth/login', headers: { origin: ORIGIN },
      payload: loginBody(SLUG, 'conta.sintetica@qa.example.test', plain) });
    assert.notEqual(rOk.json().error?.code, 'invalid_credentials', 'valor exato deve passar na verificação de senha');
    assert.ok(actionsOf(calls).includes('login_ok'), 'valor exato deve registrar login_ok');
    assert.equal(actionsOf(calls).includes('login_fail'), false, 'valor exato não registra login_fail');

    const before = calls.length;
    const rWrong = await app.inject({ method: 'POST', url: '/api/auth/login', headers: { origin: ORIGIN },
      payload: loginBody(SLUG, 'conta.sintetica@qa.example.test', plain + 'x') });
    assert.equal(rWrong.statusCode, 401);
    assert.equal(rWrong.json().error.code, 'invalid_credentials');
    const wrongActions = actionsOf(calls.slice(before));
    assert.ok(wrongActions.includes('login_fail'), 'senha errada registra login_fail');
    assert.equal(wrongActions.includes('login_ok'), false, 'senha errada não registra login_ok');
  } finally {
    await app.close();
  }
});

test('P1-02: senha vazia continua recusada com 400 e senha não textual também', async () => {
  const { pool } = fakePool(unknownHandler);
  const app = buildApp(CFG, pool, 'x', dummyHash, quiet());
  try {
    const rEmpty = await app.inject({ method: 'POST', url: '/api/auth/login', headers: { origin: ORIGIN },
      payload: loginBody(SLUG, 'conta.sintetica@qa.example.test', '') });
    assert.equal(rEmpty.statusCode, 400);
    const rNumber = await app.inject({ method: 'POST', url: '/api/auth/login', headers: { origin: ORIGIN },
      payload: { orgSlug: SLUG, email: 'conta.sintetica@qa.example.test', password: 12345 } });
    assert.equal(rNumber.statusCode, 400);
  } finally {
    await app.close();
  }
});
