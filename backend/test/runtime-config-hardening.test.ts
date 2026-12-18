import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { assertRuntimeDatabaseRole } from '../src/db-checks.ts';

/*
 * Testes de startup fail-closed (A-02/A-03). Integração exige PostgreSQL DESCARTÁVEL e isolado:
 *   RUNTIME_CONFIG_TEST_ADMIN_URL=postgres://postgres:<senha>@127.0.0.1:<porta>/<banco>
 *   RUNTIME_CONFIG_TEST_DISPOSABLE=1   (confirmação explícita: o teste cria e apaga papéis de teste)
 * Sem essas variáveis, os blocos de banco são ignorados; os testes de configuração e de migrator rodam sempre.
 * Todos os papéis, senhas e chaves são sintéticos, gerados em memória, e nunca gravados fora de um diretório temporário.
 */

const BACKEND_DIR = fileURLToPath(new URL('..', import.meta.url));
const ADMIN_URL = process.env.RUNTIME_CONFIG_TEST_ADMIN_URL;
const DB_ENABLED = Boolean(ADMIN_URL) && process.env.RUNTIME_CONFIG_TEST_DISPOSABLE === '1';

const SYNTHETIC_THROTTLE_KEY = 'ab'.repeat(32);
const ROLE_APP = 'doctorsale_app';
const ROLE_SUPER = 'ds_rtcfg_super';
const ROLE_BYPASS = 'ds_rtcfg_bypass';
const ROLE_MEMBER = 'ds_rtcfg_member';
const ROLE_OWNER = 'ds_rtcfg_owner';
const TABLE_OWNED = 'ds_rtcfg_owned';
const ROLE_ATTRS: Record<string, string> = {
  [ROLE_APP]: 'LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE',
  [ROLE_SUPER]: 'LOGIN SUPERUSER',
  [ROLE_BYPASS]: 'LOGIN NOSUPERUSER BYPASSRLS',
  [ROLE_MEMBER]: 'LOGIN NOSUPERUSER NOBYPASSRLS',
  [ROLE_OWNER]: 'LOGIN NOSUPERUSER NOBYPASSRLS',
};
const TEST_ROLES = Object.keys(ROLE_ATTRS);

const MSG_DIVERGE = 'Papel de banco efetivo diverge do usuário de aplicação configurado';
const MSG_PRIVILEGED = 'Papel de aplicação com superusuário ou BYPASSRLS: startup recusado';
const MSG_OWNER = 'Papel de aplicação é dono de tabelas do schema public: startup recusado';

// Senhas e chaves existem só em memória e em diretório temporário removido ao fim.
const passwords = new Map<string, string>();
let dir = '';
let appPasswordFile = '';
let throttleKeyFile = '';
let adminPassword = '';

function newSecret(): string {
  return randomBytes(18).toString('hex');
}

function urlAs(role: string, password: string, port?: number): string {
  const u = new URL(ADMIN_URL as string);
  u.username = role;
  u.password = password;
  if (port !== undefined) u.port = String(port);
  return u.toString();
}

/** Nenhum segredo do teste pode aparecer em mensagem de erro ou saída de processo. */
function secretValues(): string[] {
  return [...passwords.values(), adminPassword, SYNTHETIC_THROTTLE_KEY].filter((s) => s.length > 0);
}

function assertNoSecrets(text: string): void {
  for (const secret of secretValues()) {
    assert.ok(!text.includes(secret), 'saída contém segredo sintético');
  }
}

async function checkAs(role: string, expectedRole?: string, password = passwords.get(role) as string, port?: number): Promise<void> {
  const pool = new pg.Pool({ connectionString: urlAs(role, password, port), max: 1, connectionTimeoutMillis: 3000 });
  try {
    await assertRuntimeDatabaseRole(pool, expectedRole);
  } finally {
    await pool.end();
  }
}

async function closedPort(): Promise<number> {
  const probe = createServer();
  await new Promise<void>((resolve) => probe.listen(0, '127.0.0.1', () => resolve()));
  const address = probe.address();
  const port = typeof address === 'object' && address !== null ? address.port : 0;
  await new Promise<void>((resolve) => probe.close(() => resolve()));
  return port;
}

// Testes sem banco: o migrator continua sem depender da checagem de runtime.
test('migrator não importa nem chama a checagem de papel do runtime', () => {
  const migrate = readFileSync(join(BACKEND_DIR, 'src', 'migrate.ts'), 'utf8');
  assert.doesNotMatch(migrate, /db-checks|assertRuntimeDatabaseRole/);
});

describe('papel de banco do runtime (PostgreSQL descartável)', { skip: !DB_ENABLED }, () => {
  let admin: pg.Client;

  before(async () => {
    const adminHost = new URL(ADMIN_URL as string).hostname;
    if (!['localhost', '127.0.0.1', '[::1]'].includes(adminHost)) {
      throw new Error('RUNTIME_CONFIG_TEST_ADMIN_URL deve apontar para loopback (instância descartável)');
    }
    adminPassword = decodeURIComponent(new URL(ADMIN_URL as string).password);
    dir = mkdtempSync(join(tmpdir(), 'ds-runtime-cfg-'));
    throttleKeyFile = join(dir, 'login_throttle_key.txt');
    writeFileSync(throttleKeyFile, `${SYNTHETIC_THROTTLE_KEY}\n`);

    admin = new pg.Client({ connectionString: ADMIN_URL });
    await admin.connect();
    const id = (name: string) => admin.escapeIdentifier(name);
    const lit = (value: string) => admin.escapeLiteral(value);
    await admin.query(`DROP TABLE IF EXISTS public.${id(TABLE_OWNED)}`);
    for (const role of [...TEST_ROLES].reverse()) await admin.query(`DROP ROLE IF EXISTS ${id(role)}`);
    for (const role of TEST_ROLES) {
      const password = newSecret();
      passwords.set(role, password);
      await admin.query(`CREATE ROLE ${id(role)} ${ROLE_ATTRS[role]} PASSWORD ${lit(password)}`);
    }
    await admin.query(`GRANT ${id(ROLE_SUPER)} TO ${id(ROLE_MEMBER)}`);
    await admin.query(`CREATE TABLE public.${id(TABLE_OWNED)} (id integer)`);
    await admin.query(`ALTER TABLE public.${id(TABLE_OWNED)} OWNER TO ${id(ROLE_OWNER)}`);

    appPasswordFile = join(dir, 'db_app_password.txt');
    writeFileSync(appPasswordFile, `${passwords.get(ROLE_APP)}\n`);
  });

  after(async () => {
    if (!admin) return;
    const id = (name: string) => admin.escapeIdentifier(name);
    await admin.query(`DROP TABLE IF EXISTS public.${id(TABLE_OWNED)}`).catch(() => undefined);
    for (const role of [...TEST_ROLES].reverse()) await admin.query(`DROP ROLE IF EXISTS ${id(role)}`).catch(() => undefined);
    await admin.end().catch(() => undefined);
    if (dir) rmSync(dir, { recursive: true, force: true });
  });

  test('papel de aplicação esperado, sem superusuário nem BYPASSRLS, é aceito', async () => {
    await checkAs(ROLE_APP);
  });

  test('papel efetivo diferente do configurado é recusado sem revelar nomes de papel', async () => {
    await assert.rejects(checkAs(ROLE_APP, 'ds_rtcfg_outro'), (err: Error) => {
      assertNoSecrets(err.message);
      return err.message === MSG_DIVERGE && !err.message.includes('ds_rtcfg_outro') && !err.message.includes(ROLE_APP);
    });
  });

  test('superusuário é recusado', async () => {
    await assert.rejects(checkAs(ROLE_SUPER, ROLE_SUPER), (err: Error) => err.message === MSG_PRIVILEGED);
  });

  test('papel com BYPASSRLS é recusado', async () => {
    await assert.rejects(checkAs(ROLE_BYPASS, ROLE_BYPASS), (err: Error) => err.message === MSG_PRIVILEGED);
  });

  test('membership em papel com superusuário é recusada mesmo sem atributo próprio', async () => {
    await assert.rejects(checkAs(ROLE_MEMBER, ROLE_MEMBER), (err: Error) => err.message === MSG_PRIVILEGED);
  });

  test('dono de tabela do schema public é recusado', async () => {
    await assert.rejects(checkAs(ROLE_OWNER, ROLE_OWNER), (err: Error) => err.message === MSG_OWNER);
  });

  test('senha incorreta recusa com código do PostgreSQL e sem ecoar a senha', async () => {
    const wrong = `senha-errada-${newSecret()}`;
    await assert.rejects(checkAs(ROLE_APP, ROLE_APP, wrong), (err: Error) => {
      assertNoSecrets(err.message);
      return err.message === 'Falha ao verificar papel de banco no startup (código 28P01)' && !err.message.includes(wrong);
    });
  });

  test('conexão recusada (porta fechada) falha com código de rede e mensagem fixa', async () => {
    const port = await closedPort();
    await assert.rejects(checkAs(ROLE_APP, ROLE_APP, passwords.get(ROLE_APP) as string, port), (err: Error) => {
      assertNoSecrets(err.message);
      return err.message === 'Falha ao verificar papel de banco no startup (código ECONNREFUSED)';
    });
  });

  // Processo real da API: a checagem roda antes do limite de login e o processo sai com código 1, sem escutar porta.
  function serverRun(overrides: Record<string, string | undefined> = {}): { status: number | null; output: string } {
    const u = new URL(ADMIN_URL as string);
    const env: Record<string, string> = {
      PATH: process.env.PATH ?? '',
      NODE_ENV: 'production',
      // Este fixture não aplica a migration 0093; o teste cobre papel e login throttle.
      DOCTORSALE_DEPLOYMENT_MODE: 'evaluation',
      PUBLIC_ORIGIN: 'https://doctorsale.example.test',
      PORT: '39123',
      DB_HOST: u.hostname.replace(/^\[|\]$/g, ''),
      DB_PORT: u.port || '5432',
      DB_NAME: u.pathname.slice(1),
      DB_APP_USER: ROLE_APP,
      DB_APP_PASSWORD_FILE: appPasswordFile,
      LOGIN_THROTTLE_KEY_FILE: throttleKeyFile,
    };
    for (const [key, value] of Object.entries(overrides)) {
      if (value === undefined) delete env[key];
      else env[key] = value;
    }
    const run = spawnSync(process.execPath, ['--import', 'tsx', 'src/server.ts'], {
      cwd: BACKEND_DIR,
      env,
      encoding: 'utf8',
      timeout: 60_000,
    });
    return { status: run.status, output: `${run.stdout ?? ''}\n${run.stderr ?? ''}` };
  }

  test('startup: papel de aplicação saudável passa a checagem de papel', () => {
    const run = serverRun();
    assert.equal(run.status, 1);
    assert.match(run.output, /"stage":"login_throttle"/);
    assert.doesNotMatch(run.output, /"stage":"runtime_role"/);
    assertNoSecrets(run.output);
  });

  test('startup: superusuário no papel de aplicação recusa com código 1', async () => {
    await admin.query(`ALTER ROLE ${admin.escapeIdentifier(ROLE_APP)} SUPERUSER`);
    try {
      const run = serverRun();
      assert.equal(run.status, 1);
      assert.match(run.output, /"stage":"runtime_role"/);
      assert.ok(run.output.includes(MSG_PRIVILEGED));
      assertNoSecrets(run.output);
    } finally {
      await admin.query(`ALTER ROLE ${admin.escapeIdentifier(ROLE_APP)} NOSUPERUSER`);
    }
  });

  test('startup: BYPASSRLS no papel de aplicação recusa com código 1', async () => {
    await admin.query(`ALTER ROLE ${admin.escapeIdentifier(ROLE_APP)} BYPASSRLS`);
    try {
      const run = serverRun();
      assert.equal(run.status, 1);
      assert.match(run.output, /"stage":"runtime_role"/);
      assert.ok(run.output.includes(MSG_PRIVILEGED));
      assertNoSecrets(run.output);
    } finally {
      await admin.query(`ALTER ROLE ${admin.escapeIdentifier(ROLE_APP)} NOBYPASSRLS`);
    }
  });

  test('startup: senha incorreta do papel de aplicação recusa com código do PostgreSQL', () => {
    const wrongFile = join(dir, 'wrong_app_password.txt');
    writeFileSync(wrongFile, `senha-errada-${newSecret()}\n`);
    const run = serverRun({ DB_APP_PASSWORD_FILE: wrongFile });
    assert.equal(run.status, 1);
    assert.match(run.output, /"stage":"runtime_role"/);
    assert.ok(run.output.includes('Falha ao verificar papel de banco no startup (código 28P01)'));
    assertNoSecrets(run.output);
  });

  test('startup: banco inacessível recusa com código de rede', async () => {
    const port = await closedPort();
    const run = serverRun({ DB_PORT: String(port) });
    assert.equal(run.status, 1);
    assert.ok(run.output.includes('Falha ao verificar papel de banco no startup (código ECONNREFUSED)'));
    assertNoSecrets(run.output);
  });

  test('startup: NODE_ENV ausente recusa antes de qualquer conexão', () => {
    const run = serverRun({ NODE_ENV: undefined });
    assert.equal(run.status, 1);
    assert.match(run.output, /"stage":"config"/);
    assert.ok(run.output.includes('NODE_ENV ausente'));
    assert.doesNotMatch(run.output, /"stage":"runtime_role"/);
    assertNoSecrets(run.output);
  });

  test('startup: NODE_ENV inválido recusa antes de qualquer conexão', () => {
    const run = serverRun({ NODE_ENV: 'staging' });
    assert.equal(run.status, 1);
    assert.ok(run.output.includes('NODE_ENV deve ser development ou production'));
    assert.doesNotMatch(run.output, /"stage":"runtime_role"/);
  });

  test('startup: DB_APP_USER divergente recusa antes de qualquer conexão', () => {
    const run = serverRun({ DB_APP_USER: 'postgres' });
    assert.equal(run.status, 1);
    assert.ok(run.output.includes('DB_APP_USER deve ser doctorsale_app'));
    assert.doesNotMatch(run.output, /"stage":"runtime_role"/);
    assertNoSecrets(run.output);
  });
});
