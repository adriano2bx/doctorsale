import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadAppConfig } from '../src/config.ts';

// Dados sintéticos. O segredo de banco é um arquivo temporário com valor fictício, removido ao fim.
const CANARY_ORIGIN = 'canario-origem-5a1d9e';
const SYNTHETIC_DB_SECRET = 'segredo-sintetico-config-3b7c';

// Chave sintética de 32 bytes (64 hexadecimais) para o limite de login. Não é segredo real.
const SYNTHETIC_THROTTLE_KEY = 'ab'.repeat(32);

let dir = '';
let secretFile = '';
let throttleKeyFile = '';

before(() => {
  dir = mkdtempSync(join(tmpdir(), 'ds-config-test-'));
  secretFile = join(dir, 'db_app_password.txt');
  writeFileSync(secretFile, `${SYNTHETIC_DB_SECRET}\n`);
  throttleKeyFile = join(dir, 'login_throttle_key.txt');
  writeFileSync(throttleKeyFile, `${SYNTHETIC_THROTTLE_KEY}\n`);
});

after(() => {
  if (dir) rmSync(dir, { recursive: true, force: true });
});

function env(runtime: 'development' | 'production' | undefined, publicOrigin: string | undefined): NodeJS.ProcessEnv {
  const out: NodeJS.ProcessEnv = {
    DB_HOST: 'db',
    DB_NAME: 'doctorsale',
    DB_APP_USER: 'doctorsale_app',
    DB_APP_PASSWORD_FILE: secretFile,
    LOGIN_THROTTLE_KEY_FILE: throttleKeyFile,
  };
  if (runtime !== undefined) out.NODE_ENV = runtime;
  if (publicOrigin !== undefined) out.PUBLIC_ORIGIN = publicOrigin;
  return out;
}

const MSG_PRODUCTION = 'PUBLIC_ORIGIN inválida: em produção use somente https://host ou https://host:porta, sem credenciais, caminho, query, fragmento, espaços ou barra final';
const MSG_DEVELOPMENT = 'PUBLIC_ORIGIN inválida: use https://host[:porta] ou http://localhost, http://127.0.0.1 ou http://[::1], sem credenciais, caminho, query, fragmento, espaços ou barra final';

/**
 * Espera recusa com a mensagem constante e exata da validação. Igualdade exata garante que
 * nenhum fragmento da entrada (host, porta, credencial, canário) aparece no erro.
 */
function assertRejectedSafely(fn: () => unknown, rejectedInput: string, runtime: 'development' | 'production' = 'production'): void {
  const expected = runtime === 'production' ? MSG_PRODUCTION : MSG_DEVELOPMENT;
  assert.throws(fn, (err: unknown) => err instanceof Error && err.message === expected, `entrada recusada: ${rejectedInput.length} caracteres`);
}

const PRODUCTION_VALID = [
  'https://clinica.example.test',
  'https://clinica.example.test:8443',
  'https://203.0.113.10',
  'https://[2001:db8::1]:8443',
];

test('produção: aceita somente https canônico, com ou sem porta explícita', () => {
  for (const origin of PRODUCTION_VALID) {
    const cfg = loadAppConfig(env('production', origin));
    assert.equal(cfg.publicOrigin, origin);
    assert.equal(cfg.env, 'production');
    assert.equal(cfg.cookieSecure, true);
  }
});

test('produção: recusa HTTP, inclusive localhost e loopback', () => {
  for (const origin of [
    'http://clinica.example.test',
    'http://clinica.example.test:8443',
    'http://localhost:3000',
    'http://127.0.0.1:18080',
    'http://[::1]:3000',
  ]) {
    assertRejectedSafely(() => loadAppConfig(env('production', origin)), origin);
  }
});

test('produção: recusa caminho, query, fragmento, credenciais e barra final', () => {
  for (const origin of [
    'https://clinica.example.test/',
    `https://clinica.example.test/${CANARY_ORIGIN}`,
    'https://clinica.example.test/api',
    `https://clinica.example.test?${CANARY_ORIGIN}=1`,
    `https://clinica.example.test#${CANARY_ORIGIN}`,
    `https://usuario:${CANARY_ORIGIN}@clinica.example.test`,
    `https://${CANARY_ORIGIN}@clinica.example.test`,
    'https://clinica.example.test?',
    'https://clinica.example.test#',
  ]) {
    assertRejectedSafely(() => loadAppConfig(env('production', origin)), origin);
  }
});

test('produção: recusa origem malformada, não canônica ou com espaços', () => {
  for (const origin of [
    ' https://clinica.example.test',
    'https://clinica.example.test ',
    'https://clinica .example.test',
    'https://CLINICA.example.test',
    'https://clinica.example.test:443',
    'https://clinica.example.test:',
    'https://',
    'https:///clinica.example.test',
    'https:\\\\clinica.example.test',
    'clinica.example.test',
    `${CANARY_ORIGIN}`,
    'ftp://clinica.example.test',
    'https://clínica.example.test',
    'https://clinica.example.test:99999',
  ]) {
    assertRejectedSafely(() => loadAppConfig(env('production', origin)), origin);
  }
});

test('produção: PUBLIC_ORIGIN vazia ou ausente continua recusada', () => {
  assert.throws(() => loadAppConfig(env('production', '')), /PUBLIC_ORIGIN/);
  assert.throws(() => loadAppConfig(env('production', undefined)), /PUBLIC_ORIGIN/);
});

test('modo customer recusa canal simulado mesmo em NODE_ENV=development', () => {
  const candidate = {
    ...env('development', 'http://127.0.0.1:18080'),
    DOCTORSALE_DEPLOYMENT_MODE: 'customer',
    SIMULATED_CHANNEL: '1',
  };
  assert.throws(
    () => loadAppConfig(candidate),
    (err: Error) => err.message === 'Canal simulado não pode ser habilitado no modo customer',
  );
});

test('evaluation em desenvolvimento continua permitindo canal simulado', () => {
  const candidate = {
    ...env('development', 'http://127.0.0.1:18080'),
    DOCTORSALE_DEPLOYMENT_MODE: 'evaluation',
    SIMULATED_CHANNEL: '1',
  };
  assert.equal(loadAppConfig(candidate).simulatedChannel, true);
});

test('desenvolvimento: preserva HTTP de loopback e HTTPS', () => {
  for (const origin of [
    'http://localhost:3000',
    'http://localhost',
    'http://127.0.0.1:18080',
    'http://127.0.0.1',
    'http://[::1]:3000',
    'https://clinica.example.test',
    'https://clinica.example.test:8443',
  ]) {
    const cfg = loadAppConfig(env('development', origin));
    assert.equal(cfg.publicOrigin, origin);
    assert.equal(cfg.env, 'development');
    assert.equal(cfg.cookieSecure, false);
  }
});

test('NODE_ENV ausente recusa: não há valor padrão para development', () => {
  assert.throws(
    () => loadAppConfig(env(undefined, 'http://127.0.0.1:18080')),
    (err: Error) => err.message === 'NODE_ENV ausente: defina development ou production explicitamente',
  );
});

test('NODE_ENV vazio recusa como ausente', () => {
  assert.throws(
    () => loadAppConfig({ ...env('development', 'http://127.0.0.1:18080'), NODE_ENV: '' }),
    /NODE_ENV ausente/,
  );
});

test('NODE_ENV com maiúsculas ou espaços recusa (sem normalização)', () => {
  for (const value of ['Production', 'DEVELOPMENT', ' production', 'production ', 'test']) {
    assert.throws(
      () => loadAppConfig({ ...env('development', 'http://127.0.0.1:18080'), NODE_ENV: value }),
      (err: Error) => err.message === 'NODE_ENV deve ser development ou production',
      `valor rejeitado: ${value.length} caracteres`,
    );
  }
});

test('DB_APP_USER divergente de doctorsale_app recusa', () => {
  for (const user of ['postgres', 'doctorsale_migrator', 'Doctorsale_App']) {
    const e = { ...env('development', 'http://127.0.0.1:18080'), DB_APP_USER: user };
    assert.throws(() => loadAppConfig(e), (err: Error) => err.message === 'DB_APP_USER deve ser doctorsale_app');
  }
});

test('DB_APP_USER ausente recusa com a mensagem de variável obrigatória', () => {
  const e = env('development', 'http://127.0.0.1:18080');
  delete e.DB_APP_USER;
  assert.throws(() => loadAppConfig(e), /Variável obrigatória ausente: DB_APP_USER/);
});

test('desenvolvimento: HTTP fora do loopback e formatos não canônicos continuam recusados', () => {
  for (const origin of [
    'http://clinica.example.test',
    'http://192.168.0.10:3000',
    'http://127.0.0.2:3000',
    'http://localhost/',
    `http://usuario:${CANARY_ORIGIN}@localhost:3000`,
    'http://localhost:3000/api',
    'http://LOCALHOST:3000',
    'http://localhost:80',
    'ftp://localhost',
  ]) {
    assertRejectedSafely(() => loadAppConfig(env('development', origin)), origin, 'development');
  }
});

test('NODE_ENV inválido continua recusado antes da validação de origem', () => {
  assert.throws(() => loadAppConfig(env('staging' as 'development', 'https://clinica.example.test')), /NODE_ENV/);
});

// ---------- Chave do limite de login (LOGIN_THROTTLE_KEY_FILE) ----------

function keyEnv(runtime: 'development' | 'production', keyFile: string | undefined): NodeJS.ProcessEnv {
  const out = env(runtime, runtime === 'production' ? 'https://doctorsale.example.test' : 'http://127.0.0.1:18080');
  if (keyFile === undefined) delete out.LOGIN_THROTTLE_KEY_FILE;
  else out.LOGIN_THROTTLE_KEY_FILE = keyFile;
  return out;
}

function writeKey(name: string, content: string): string {
  const file = join(dir, name);
  writeFileSync(file, content);
  return file;
}

for (const runtime of ['development', 'production'] as const) {
  test(`limite de login (${runtime}): chave de 32 bytes é carregada`, () => {
    const cfg = loadAppConfig(keyEnv(runtime, throttleKeyFile));
    assert.equal(cfg.loginThrottleKey.length, 32);
    assert.equal(cfg.loginThrottleKey.toString('hex'), SYNTHETIC_THROTTLE_KEY);
  });

  test(`limite de login (${runtime}): variável ausente recusa a inicialização`, () => {
    assert.throws(() => loadAppConfig(keyEnv(runtime, undefined)), /Variável obrigatória ausente: LOGIN_THROTTLE_KEY_FILE/);
  });

  test(`limite de login (${runtime}): arquivo ausente recusa sem revelar caminho`, () => {
    const missing = join(dir, 'nao-existe.txt');
    assert.throws(
      () => loadAppConfig(keyEnv(runtime, missing)),
      (err: Error) => err.message === 'LOGIN_THROTTLE_KEY indisponível: arquivo ausente ou ilegível' && !err.message.includes(dir),
    );
  });

  test(`limite de login (${runtime}): chave curta recusa com mensagem fixa e sem valor`, () => {
    const short = writeKey('short-key.txt', 'abcd1234\n');
    assert.throws(
      () => loadAppConfig(keyEnv(runtime, short)),
      (err: Error) => err.message.startsWith('LOGIN_THROTTLE_KEY curta') && !err.message.includes('abcd1234'),
    );
  });

  test(`limite de login (${runtime}): chave com caracteres inválidos recusa sem revelar valor`, () => {
    const bad = writeKey('bad-key.txt', `${'z'.repeat(64)}\n`);
    assert.throws(
      () => loadAppConfig(keyEnv(runtime, bad)),
      (err: Error) => err.message.startsWith('LOGIN_THROTTLE_KEY inválida') && !err.message.includes('zzzz'),
    );
  });

  test(`limite de login (${runtime}): chave longa demais recusa`, () => {
    const long = writeKey('long-key.txt', `${SYNTHETIC_THROTTLE_KEY}00\n`);
    assert.throws(() => loadAppConfig(keyEnv(runtime, long)), /LOGIN_THROTTLE_KEY inválida/);
  });
}
