/**
 * Bootstrap da conta inicial de avaliação (dados sintéticos).
 *
 * Integração real: exige DOCTORSALE_BOOTSTRAP_TEST_PG_URL apontando para um PostgreSQL DESCARTÁVEL
 * em loopback, conectado como superusuário ao banco `postgres`. Sem a variável, a suíite é ignorada.
 * Cada caso cria um banco próprio (copiado de um modelo migrado) com identificador exclusivo e o remove ao final.
 * Exige cluster sem os papéis doctorsale_app e doctorsale_migrator: recusa execução se eles existirem e os remove ao final.
 * Senhas e e-mails são sintéticos e gerados em memória; nenhum segredo é impresso.
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID, scrypt as scryptCallback } from 'node:crypto';
import { promisify } from 'node:util';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Writable } from 'node:stream';
import pg from 'pg';
import { bootstrapAndMigrate } from '../src/migrate.ts';
import { latestMigrationVersion } from '../src/migrations.ts';
import { CUSTOMER_PROMOTION_CONFIRM, promoteEvaluationTenant } from '../src/customer-promotion.ts';
import { buildApp } from '../src/app.ts';
import { assertPublicOrigin, type AppConfig } from '../src/config.ts';
import {
  BOOTSTRAP_CONFIRM_VALUE,
  BOOTSTRAP_LOCK_KEY,
  BOOTSTRAP_ORG_SLUG,
  BootstrapError,
  MAX_PASSWORD_LENGTH,
  runInitialMasterBootstrap,
  type BootstrapOrganization,
  type BootstrapDbTarget,
} from '../src/bootstrap-admin.ts';
import { hashPassword, verifyPassword } from '../src/security.ts';
import {
  RESET_MASTER_CONFIRM_VALUE,
  resetExistingMasterPassword,
} from '../src/reset-master-password.ts';

const ADMIN_URL = process.env.DOCTORSALE_BOOTSTRAP_TEST_PG_URL;
const TAG = randomUUID().replace(/-/g, '').slice(0, 10);
const EMAIL = `master.${TAG}@avaliacao.example.test`;
const PASSWORD = `senha-sintetica-${TAG}-${randomBytes(6).toString('hex')}`;
const OTHER_PASSWORD = `outra-senha-sintetica-${randomBytes(12).toString('hex')}`;
const MIGRATOR_PASSWORD = randomBytes(24).toString('hex');
const APP_PASSWORD = randomBytes(24).toString('hex');
/** Origem sintética em HTTPS: produção exige https (assertPublicOrigin). */
const PUBLIC_ORIGIN = 'https://avaliacao-sintetica.example.test';
const legacyScrypt = promisify(scryptCallback) as (password: string, salt: Buffer, keylen: number, options: { N: number; r: number; p: number }) => Promise<Buffer>;

/** Senha sintética com tamanho exato, gerada em memória. */
function syntheticPassword(length: number): string {
  return `senha-sintetica-${TAG}-${randomBytes(length).toString('hex')}`.slice(0, length);
}

interface Snapshot {
  organizations: number;
  users: number;
  access_profiles: number;
  access_profile_permissions: number;
  audit_events: number;
  contacts: number;
  channels: number;
  queues: number;
  conversations: number;
  users_fingerprint: string;
}

function assertLoopbackDisposable(url: URL): void {
  // Guarda: nunca executar contra servidor não local ou banco diferente de `postgres` (administração).
  if (!['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)) throw new Error('teste recusado: servidor não é loopback');
  if (url.pathname !== '/postgres') throw new Error('teste recusado: a URL deve apontar para o banco postgres');
}

describe('bootstrap da conta inicial de avaliação (integração, banco descartável)', {
  skip: !ADMIN_URL && 'defina DOCTORSALE_BOOTSTRAP_TEST_PG_URL (PostgreSQL descartável em loopback)',
}, () => {
  const adminUrl = new URL(ADMIN_URL ?? 'postgres://invalid/postgres');
  const created: string[] = [];
  let createdRoles = false;
  let scratch = '';
  let template = '';
  let admin: pg.Client;
  let target: (database: string) => BootstrapDbTarget;

  function dbUrl(database: string): URL {
    const u = new URL(adminUrl.href);
    u.pathname = `/${database}`;
    return u;
  }

  /** Conexão do papel da API (doctorsale_app), loopback e banco descartável. Nunca registrada. */
  function appConnection(database: string) {
    return { host: adminUrl.hostname, port: Number(adminUrl.port || 5432), database, user: 'doctorsale_app', password: APP_PASSWORD };
  }

  /** Configuração da API como em produção: NODE_ENV=production, origem HTTPS, cookie Secure. Chave de login sintética. */
  function apiConfig(database: string): AppConfig {
    return {
      env: 'production',
      port: 0,
      publicOrigin: assertPublicOrigin(PUBLIC_ORIGIN, 'production'),
      cookieSecure: true,
      sessionTtlHours: 8,
      simulatedChannel: false,
      loginThrottleKey: randomBytes(32),
      db: appConnection(database),
    };
  }

  async function superClient(database: string): Promise<pg.Client> {
    const c = new pg.Client({ connectionString: dbUrl(database).href });
    await c.connect();
    return c;
  }

  async function freshDb(label: string, options: { fromTemplate?: boolean } = {}): Promise<BootstrapDbTarget> {
    const name = `ds_boot_${TAG}_${label}`;
    if (options.fromTemplate === false) {
      await admin.query(`CREATE DATABASE "${name}" OWNER doctorsale_migrator`);
    } else {
      await admin.query(`CREATE DATABASE "${name}" TEMPLATE "${template}" OWNER doctorsale_migrator`);
    }
    created.push(name);
    return target(name);
  }

  async function snapshot(database: string): Promise<Snapshot> {
    const c = await superClient(database);
    try {
      const count = async (table: string) => Number((await c.query<{ n: number }>(`SELECT count(*)::int AS n FROM public.${table}`)).rows[0].n);
      const fp = await c.query<{ fp: string }>(
        "SELECT coalesce(md5(string_agg(id::text || email_norm || password_hash, ',' ORDER BY id::text)), '') AS fp FROM public.users",
      );
      return {
        organizations: await count('organizations'),
        users: await count('users'),
        access_profiles: await count('access_profiles'),
        access_profile_permissions: await count('access_profile_permissions'),
        audit_events: await count('audit_events'),
        contacts: await count('contacts'),
        channels: await count('channels'),
        queues: await count('queues'),
        conversations: await count('conversations'),
        users_fingerprint: fp.rows[0].fp,
      };
    } finally {
      await c.end();
    }
  }

  function assertNoLeak(err: unknown): void {
    const message = (err as Error).message;
    assert.ok(!message.includes(EMAIL), 'mensagem de erro não pode conter o e-mail');
    assert.ok(!message.includes(PASSWORD), 'mensagem de erro não pode conter a senha');
    assert.ok(!message.includes(OTHER_PASSWORD), 'mensagem de erro não pode conter a senha');
  }

  before(async () => {
    if (!ADMIN_URL) return;
    assertLoopbackDisposable(adminUrl);
    const superPassword = decodeURIComponent(adminUrl.password);
    scratch = mkdtempSync(join(tmpdir(), `ds-boot-${TAG}-`));
    const secret = (name: string, value: string) => {
      const p = join(scratch, name);
      writeFileSync(p, value, { mode: 0o600 });
      return p;
    };
    const adminPwFile = secret('postgres_password', superPassword);
    const migratorFile = secret('db_migrator_password', MIGRATOR_PASSWORD);
    const appFile = secret('db_app_password', APP_PASSWORD);
    target = (database) => ({
      host: adminUrl.hostname,
      port: Number(adminUrl.port || 5432),
      database,
      migratorPassword: MIGRATOR_PASSWORD,
    });
    admin = new pg.Client({ connectionString: adminUrl.href });
    await admin.connect();
    // Os papéis são do cluster. O teste só os cria se não existirem e os remove ao final, para não alterar
    // senhas de outros serviços ou suítes que compartilhem o mesmo PostgreSQL.
    const existingRoles = await admin.query("SELECT rolname FROM pg_roles WHERE rolname IN ('doctorsale_migrator', 'doctorsale_app')");
    if (existingRoles.rowCount) {
      throw new Error('teste recusado: papéis doctorsale_* já existem; use um PostgreSQL descartável exclusivo');
    }
    createdRoles = true;
    template = `ds_boot_${TAG}_tpl`;
    await admin.query(`CREATE DATABASE "${template}"`);
    created.push(template);
    // Migrações reais (papéis, owner e versões) aplicadas uma única vez no modelo.
    const saved = { ...process.env };
    try {
      Object.assign(process.env, {
        NODE_ENV: 'production',
        DB_HOST: adminUrl.hostname,
        DB_PORT: adminUrl.port || '5432',
        DB_NAME: template,
        DB_APP_USER: 'doctorsale_app',
        POSTGRES_PASSWORD_FILE: adminPwFile,
        DB_MIGRATOR_PASSWORD_FILE: migratorFile,
        DB_APP_PASSWORD_FILE: appFile,
      });
      await bootstrapAndMigrate();
    } finally {
      for (const k of Object.keys(process.env)) if (!(k in saved)) delete process.env[k];
      Object.assign(process.env, saved);
    }
  });

  after(async () => {
    if (!ADMIN_URL) return;
    for (const name of created) {
      await admin.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`).catch(() => undefined);
    }
    if (createdRoles) {
      await admin.query('DROP ROLE IF EXISTS doctorsale_app').catch(() => undefined);
      await admin.query('DROP ROLE IF EXISTS doctorsale_migrator').catch(() => undefined);
    }
    await admin.end().catch(() => undefined);
    if (scratch) rmSync(scratch, { recursive: true, force: true });
  });

  function input(db: BootstrapDbTarget, overrides: Partial<{ confirm: string | undefined; email: string | undefined; adminName: string | undefined; password: string; readEmail: () => string | undefined; readAdminName: () => string | undefined; readPassword: () => string; organization: BootstrapOrganization }> = {}) {
    return {
      confirm: 'confirm' in overrides ? overrides.confirm : BOOTSTRAP_CONFIRM_VALUE,
      readEmail: overrides.readEmail ?? (() => ('email' in overrides ? overrides.email : EMAIL)),
      readAdminName: overrides.readAdminName ?? (() => ('adminName' in overrides ? overrides.adminName : `Nome Sintético de Teste ${TAG}`)),
      readPassword: overrides.readPassword ?? (() => overrides.password ?? PASSWORD),
      ...(overrides.organization ? { organization: overrides.organization } : {}),
      db,
    };
  }

  /** Leitores que contam chamadas. Usados para provar que o rerun não lê credenciais de bootstrap. */
  function counted(readers: { email?: () => string | undefined; adminName?: () => string | undefined; password?: () => string } = {}) {
    const reads = { email: 0, adminName: 0, password: 0 };
    return {
      reads,
      readEmail: () => { reads.email++; return readers.email ? readers.email() : EMAIL; },
      readAdminName: () => { reads.adminName++; return readers.adminName ? readers.adminName() : `Nome Sintético de Teste ${TAG}`; },
      readPassword: () => { reads.password++; return readers.password ? readers.password() : PASSWORD; },
    };
  }

  it('banco vazio: cria 1 organização, 1 Master ligado ao perfil Master e nenhum contato', async () => {
    const db = await freshDb('a');
    const before = await snapshot(db.database);
    assert.equal(before.organizations, 0);

    const state = await runInitialMasterBootstrap(input(db));
    assert.equal(state, 'created');

    const after = await snapshot(db.database);
    assert.equal(after.organizations, 1);
    assert.equal(after.users, 1);
    assert.equal(after.access_profiles, 9, 'perfis padrão via access_create_default_profiles');
    assert.equal(after.contacts, 0);
    assert.equal(after.channels, 0);
    assert.equal(after.queues, 0);
    assert.equal(after.conversations, 0);
    assert.equal(after.audit_events, 1);

    const c = await superClient(db.database);
    try {
      const org = (await c.query("SELECT slug, name, org_type FROM public.organizations")).rows[0];
      assert.equal(org.slug, BOOTSTRAP_ORG_SLUG);
      assert.equal(org.name, 'DoctorSale Avaliação Sintética');
      assert.equal(org.org_type, 'saude');

      const user = (await c.query(`
        SELECT u.email_norm, u.full_name, u.role, u.status, u.password_hash, p.name AS profile, p.is_master, p.canonical_profile_kind
        FROM public.users u JOIN public.access_profiles p ON p.id = u.profile_id`)).rows[0];
      assert.equal(user.email_norm, EMAIL);
      assert.equal(user.full_name, 'Master');
      assert.equal(user.role, 'master');
      assert.equal(user.status, 'ativo');
      assert.equal(user.profile, 'Master');
      assert.equal(user.is_master, true);
      assert.equal(user.canonical_profile_kind, 'master');
      assert.equal(await verifyPassword(PASSWORD, user.password_hash), true);

      // Não há vínculo de canal ou fila para o usuário inicial.
      const links = (await c.query(`SELECT (SELECT count(*) FROM public.user_channels)::int AS ch, (SELECT count(*) FROM public.user_queues)::int AS q`)).rows[0];
      assert.equal(links.ch, 0);
      assert.equal(links.q, 0);

      // A auditoria não carrega e-mail, nome ou senha.
      const audit = (await c.query("SELECT action, object_type, detail::text AS detail FROM public.audit_events")).rows[0];
      assert.equal(audit.action, 'bootstrap_initial_master');
      assert.equal(audit.object_type, 'organization');
      assert.deepEqual(JSON.parse(audit.detail), { count: 1 });

      // O caminho de login (auth_find_user) encontra a conta pelo slug e pelo e-mail.
      const found = (await c.query('SELECT user_role, user_status FROM public.auth_find_user($1, $2)', [BOOTSTRAP_ORG_SLUG, EMAIL])).rows;
      assert.equal(found.length, 1);
      assert.equal(found[0].user_role, 'master');
    } finally {
      await c.end();
    }
  });

  it('modo customer: cria exatamente a organização e o nome real fornecidos', async () => {
    const db = await freshDb('customer');
    const organization = { slug: `cliente-${TAG}`, name: `Cliente Sintético ${TAG}`, type: 'negocios' as const };
    const adminName = `Administrador Sintético ${TAG}`;
    assert.equal(await runInitialMasterBootstrap(input(db, { organization, adminName })), 'created');
    const c = await superClient(db.database);
    try {
      const createdOrg = (await c.query('SELECT slug, name, org_type FROM public.organizations')).rows[0];
      assert.deepEqual(createdOrg, { slug: organization.slug, name: organization.name, org_type: organization.type });
      const createdUser = (await c.query('SELECT full_name FROM public.users')).rows[0];
      assert.deepEqual(createdUser, { full_name: adminName });
    } finally {
      await c.end();
    }
  });

  it('converte no mesmo banco o tenant antigo e preserva a credencial do Master', async () => {
    const db = await freshDb('promotion');
    assert.equal(await runInitialMasterBootstrap(input(db)), 'created');
    const migrator = new pg.Client({
      host: adminUrl.hostname,
      port: Number(adminUrl.port || 5432),
      database: db.database,
      user: 'doctorsale_migrator',
      password: MIGRATOR_PASSWORD,
    });
    await migrator.connect();
    try {
      const before = (await migrator.query<{ password_hash: string }>('SELECT password_hash FROM public.users')).rows[0];
      const session = randomBytes(32).toString('hex');
      await migrator.query(
        'INSERT INTO public.sessions (organization_id, user_id, token_hash, expires_at) SELECT organization_id, id, $1, now() + interval \'1 hour\' FROM public.users',
        [session],
      );
      const config = {
        confirm: CUSTOMER_PROMOTION_CONFIRM,
        slug: `cliente-${TAG}`,
        name: `Cliente Sintético ${TAG}`,
        orgType: 'saude',
        adminEmail: `master.customer.${TAG}@cliente.example.test`,
        adminName: `Administrador Sintético ${TAG}`,
      };
      assert.deepEqual(await promoteEvaluationTenant(migrator, config), { state: 'promoted', revokedSessions: 1 });
      const org = (await migrator.query('SELECT slug, name, org_type FROM public.organizations')).rows[0];
      assert.deepEqual(org, { slug: config.slug, name: config.name, org_type: 'saude' });
      const user = (await migrator.query('SELECT email_norm, full_name, password_hash FROM public.users')).rows[0];
      assert.deepEqual(user, { email_norm: config.adminEmail, full_name: config.adminName, password_hash: before.password_hash });
      assert.equal(Number((await migrator.query('SELECT count(*)::int AS n FROM public.sessions')).rows[0].n), 0);
      assert.deepEqual(await promoteEvaluationTenant(migrator, config), { state: 'already_promoted', revokedSessions: 0 });
    } finally {
      await migrator.end();
    }
  });

  it('modo customer: rejeita nome genérico e reverte o banco vazio', async () => {
    const db = await freshDb('customer-name');
    const organization = { slug: `cliente-${TAG}`, name: `Cliente Sintético ${TAG}`, type: 'negocios' as const };
    await assert.rejects(runInitialMasterBootstrap(input(db, { organization, adminName: 'Master' })), /Nome real do administrador inicial/);
    const s = await snapshot(db.database);
    assert.equal(s.organizations, 0);
    assert.equal(s.users, 0);
  });

  it('segunda execução com usuário presente: nenhuma linha muda e a senha existente é preservada', async () => {
    const db = await freshDb('b');
    assert.equal(await runInitialMasterBootstrap(input(db)), 'created');
    const first = await snapshot(db.database);

    const state = await runInitialMasterBootstrap(input(db, { password: OTHER_PASSWORD }));
    assert.equal(state, 'skipped_users_present');
    const second = await snapshot(db.database);
    assert.deepEqual(second, first, 'rerun não pode alterar contagens nem a credencial do usuário existente');
  });

  it('rerun com usuário presente não lê e-mail, nome ou senha, mesmo quando estão ausentes', async () => {
    const db = await freshDb('b2');
    assert.equal(await runInitialMasterBootstrap(input(db)), 'created');
    const first = await snapshot(db.database);

    // Caso 1: variáveis ausentes (e-mail indefinido, senha sem valor, leitor lançaria se chamado).
    const absent = counted({
      email: () => undefined,
      adminName: () => { throw new Error('leitura indevida do nome'); },
      password: () => { throw new Error('leitura indevida da senha'); },
    });
    assert.equal(await runInitialMasterBootstrap({ confirm: BOOTSTRAP_CONFIRM_VALUE, readEmail: absent.readEmail, readAdminName: absent.readAdminName, readPassword: absent.readPassword, db }), 'skipped_users_present');
    assert.deepEqual(absent.reads, { email: 0, adminName: 0, password: 0 }, 'rerun com dados ausentes não pode ler nada');

    // Caso 2: variáveis presentes e diferentes: também não podem ser lidas.
    const present = counted({ password: () => OTHER_PASSWORD });
    assert.equal(await runInitialMasterBootstrap({ confirm: BOOTSTRAP_CONFIRM_VALUE, readEmail: present.readEmail, readAdminName: present.readAdminName, readPassword: present.readPassword, db }), 'skipped_users_present');
    assert.deepEqual(present.reads, { email: 0, adminName: 0, password: 0 }, 'rerun com dados presentes não pode ler nada');

    assert.deepEqual(await snapshot(db.database), first);
  });

  it('banco vazio: e-mail e senha são lidos uma vez cada, depois da verificação do banco', async () => {
    const db = await freshDb('b3');
    const c = counted();
    assert.equal(await runInitialMasterBootstrap({ confirm: BOOTSTRAP_CONFIRM_VALUE, readEmail: c.readEmail, readAdminName: c.readAdminName, readPassword: c.readPassword, db }), 'created');
    assert.deepEqual(c.reads, { email: 1, adminName: 0, password: 1 }, 'evaluation usa o nome sintético Master sem ler o campo customer');
  });

  it('banco vazio sem senha: falha fechada, nada criado', async () => {
    const db = await freshDb('b4');
    await assert.rejects(runInitialMasterBootstrap(input(db, { readPassword: () => { throw new Error('secret ausente'); } })));
    const s = await snapshot(db.database);
    assert.equal(s.organizations, 0);
    assert.equal(s.users, 0);
  });

  it('banco com organização e sem usuário: falha, pede investigação e não altera nada', async () => {
    const db = await freshDb('d');
    const c = await superClient(db.database);
    try {
      await c.query("INSERT INTO public.organizations (slug, name, org_type) VALUES ($1, $2, 'saude')", [`ds-orf-${TAG}`, `Órfã Sintética ${TAG}`]);
    } finally {
      await c.end();
    }
    const before = await snapshot(db.database);
    await assert.rejects(runInitialMasterBootstrap(input(db)), (err: unknown) => {
      assert.ok(err instanceof BootstrapError);
      assert.match(err.message, /investigação necessária/);
      assertNoLeak(err);
      return true;
    });
    assert.deepEqual(await snapshot(db.database), before);
  });

  it('confirmação ausente ou diferente: falha antes de ler a senha e antes de qualquer alteração', async () => {
    const db = await freshDb('e');
    for (const confirm of [undefined, '', 'create_initial_master', `${BOOTSTRAP_CONFIRM_VALUE} `, 'SIM']) {
      let read = 0;
      await assert.rejects(
        runInitialMasterBootstrap(input(db, { confirm, readPassword: () => { read++; return PASSWORD; } })),
        (err: unknown) => err instanceof BootstrapError && /Confirmação ausente ou inválida/.test(err.message),
      );
      assert.equal(read, 0, 'senha não pode ser lida sem confirmação');
    }
    const s = await snapshot(db.database);
    assert.equal(s.organizations, 0);
    assert.equal(s.users, 0);
  });

  it('e-mail inválido ou senha curta: falha sem alterar nada e sem refletir valores', async () => {
    const db = await freshDb('f');
    const badEmails = [undefined, '', 'sem-arroba', 'duas@@arrobas.example.test', 'com espaco@example.test', `${'x'.repeat(250)}@e.test`];
    for (const email of badEmails) {
      await assert.rejects(runInitialMasterBootstrap(input(db, { email })), (err: unknown) => {
        assert.ok(err instanceof BootstrapError);
        assert.match(err.message, /E-mail inicial ausente ou inválido/);
        if (email) assert.ok(!err.message.includes(email), 'mensagem não reflete o e-mail');
        return true;
      });
    }
    const shortPasswords = [`sintetica-${TAG}`, `   sintetica-${TAG}   `, ''];
    for (const password of shortPasswords) {
      await assert.rejects(runInitialMasterBootstrap(input(db, { password })), (err: unknown) => {
        assert.ok(err instanceof BootstrapError);
        assert.match(err.message, /Senha inicial ausente ou fora do tamanho/);
        if (password.trim()) assert.ok(!err.message.includes(password.trim()), 'mensagem não reflete a senha');
        return true;
      });
    }
    const s = await snapshot(db.database);
    assert.equal(s.organizations, 0);
    assert.equal(s.users, 0);
    assert.equal(s.audit_events, 0);
  });

  it('lock ocupado: falha sem alterar nada; liberado, o bootstrap cria a conta', async () => {
    const db = await freshDb('g');
    const holder = await superClient(db.database);
    await holder.query('BEGIN');
    await holder.query('SELECT pg_advisory_xact_lock(hashtextextended($1::text, 0))', [BOOTSTRAP_LOCK_KEY]);
    try {
      await assert.rejects(runInitialMasterBootstrap(input(db)), (err: unknown) => {
        assert.ok(err instanceof BootstrapError);
        assert.match(err.message, /concorrente em andamento/);
        assertNoLeak(err);
        return true;
      });
      assert.equal((await snapshot(db.database)).organizations, 0);
    } finally {
      await holder.query('ROLLBACK').catch(() => undefined);
      await holder.end();
    }
    assert.equal(await runInitialMasterBootstrap(input(db)), 'created');
    assert.equal((await snapshot(db.database)).users, 1);
  });

  it('falha no meio da transação: nenhuma organização, usuário ou perfil permanece', async () => {
    const db = await freshDb('h');
    const c = await superClient(db.database);
    try {
      await c.query(`
        CREATE FUNCTION public.ds_boot_test_fail() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
          IF NEW.action = 'bootstrap_initial_master' THEN RAISE EXCEPTION 'falha induzida de teste'; END IF;
          RETURN NEW;
        END $$;
        CREATE TRIGGER ds_boot_test_fail BEFORE INSERT ON public.audit_events
          FOR EACH ROW EXECUTE FUNCTION public.ds_boot_test_fail();`);
    } finally {
      await c.end();
    }
    await assert.rejects(runInitialMasterBootstrap(input(db)), (err: unknown) => {
      assertNoLeak(err);
      return true;
    });
    const s = await snapshot(db.database);
    assert.equal(s.organizations, 0);
    assert.equal(s.users, 0);
    assert.equal(s.access_profiles, 0);
    assert.equal(s.access_profile_permissions, 0);
  });

  it('senha de 200 caracteres: o bootstrap cria a conta e o POST /api/auth/login real autentica (doctorsale_app)', async () => {
    const password200 = syntheticPassword(MAX_PASSWORD_LENGTH);
    assert.equal(password200.length, 200);
    const db = await freshDb('login200');
    assert.equal(await runInitialMasterBootstrap(input(db, { password: password200 })), 'created');

    const logs: string[] = [];
    const logSink = new Writable({ write(chunk, _enc, cb) { logs.push(String(chunk)); cb(); } });
    const pool = new pg.Pool({ ...appConnection(db.database), max: 4 });
    const dummyHash = await hashPassword('equalizador-de-tempo-sem-uso');
    const app = buildApp(apiConfig(db.database), pool, latestMigrationVersion(), dummyHash, logSink);
    const login = (password: string) => app.inject({
      method: 'POST',
      url: '/api/auth/login',
      headers: { origin: PUBLIC_ORIGIN, 'content-type': 'application/json' },
      payload: JSON.stringify({ orgSlug: BOOTSTRAP_ORG_SLUG, email: EMAIL, password }),
    });
    try {
      // Mesmo tamanho, senha errada: 401 (prova que a verificação ocorre e não é aceitação por tamanho).
      const wrong = await login(`${password200.slice(0, 199)}x`);
      assert.equal(wrong.statusCode, 401);

      const res = await login(password200);
      assert.equal(res.statusCode, 200, `login recusado com status ${res.statusCode}`);
      const setCookie = String(res.headers['set-cookie'] ?? '');
      assert.match(setCookie, /^__Host-ds_session=[^;]+; Path=\/; HttpOnly; SameSite=Strict; Max-Age=28800; Secure$/);
      const cookie = setCookie.split(';')[0];

      const me = await app.inject({ method: 'GET', url: '/api/me', headers: { origin: PUBLIC_ORIGIN, cookie } });
      assert.equal(me.statusCode, 200, `sessão recusada em /api/me com status ${me.statusCode}`);

      const c = await superClient(db.database);
      try {
        const sessions = (await c.query<{ n: number }>('SELECT count(*)::int AS n FROM public.sessions')).rows[0].n;
        assert.equal(sessions, 1, 'uma sessão persistida para a conta criada');
      } finally {
        await c.end();
      }

      const text = logs.join('');
      assert.ok(!text.includes(password200), 'log não pode conter a senha');
      assert.ok(!text.includes(EMAIL), 'log não pode conter o e-mail');
      assert.ok(!text.includes(cookie.slice('__Host-ds_session='.length)), 'log não pode conter o token de sessão');
    } finally {
      await app.close();
      await pool.end();
    }
  });

  it('senha de 201 caracteres: recusada pelo bootstrap antes de qualquer escrita', async () => {
    const db = await freshDb('pw201');
    const before = await snapshot(db.database);
    const password201 = syntheticPassword(MAX_PASSWORD_LENGTH + 1);
    assert.equal(password201.length, 201);
    await assert.rejects(runInitialMasterBootstrap(input(db, { password: password201 })), (err: unknown) => {
      assert.ok(err instanceof BootstrapError);
      assert.match(err.message, /Senha inicial ausente ou fora do tamanho/);
      assertNoLeak(err);
      assert.ok(!err.message.includes(password201), 'mensagem não reflete a senha');
      return true;
    });
    assert.deepEqual(await snapshot(db.database), before, 'nenhuma linha pode ser escrita com senha acima do limite');
    const s = await snapshot(db.database);
    assert.equal(s.organizations, 0);
    assert.equal(s.users, 0);
    assert.equal(s.audit_events, 0);
  });

  it('recuperação Master troca a senha, revoga sessões, audita sem PII e bloqueia login verificado antes do reset', async () => {
    const db = await freshDb('reset-master');
    assert.equal(await runInitialMasterBootstrap(input(db)), 'created');
    const logs: string[] = [];
    const logSink = new Writable({ write(chunk, _enc, cb) { logs.push(String(chunk)); cb(); } });
    const pool = new pg.Pool({ ...appConnection(db.database), max: 4 });
    const app = buildApp(apiConfig(db.database), pool, latestMigrationVersion(), await hashPassword('senha-dummy-reset'), logSink);
    const login = (password: string) => app.inject({
      method: 'POST',
      url: '/api/auth/login',
      headers: { origin: PUBLIC_ORIGIN, 'content-type': 'application/json' },
      payload: JSON.stringify({ orgSlug: BOOTSTRAP_ORG_SLUG, email: EMAIL, password }),
    });
    try {
      assert.equal((await login(PASSWORD)).statusCode, 200);
      assert.equal((await login(PASSWORD)).statusCode, 200);
      const newPassword = `nova-senha-sintetica-${TAG}-${randomBytes(12).toString('hex')}`;
      const reset = await resetExistingMasterPassword({
        confirm: RESET_MASTER_CONFIRM_VALUE,
        operatorRef: `op-${TAG}`,
        readEmail: () => EMAIL,
        readPassword: () => newPassword,
        db,
      });
      assert.deepEqual(reset, { state: 'reset', sessionsRevoked: 2 });

      const c = await superClient(db.database);
      try {
        const user = (await c.query<{ id: string; organization_id: string; password_hash: string; credential_version: number }>(
          'SELECT id, organization_id, password_hash, credential_version FROM public.users WHERE email_norm = $1', [EMAIL],
        )).rows[0];
        assert.equal(user.credential_version, 2);
        assert.match(user.password_hash, /^\$argon2id\$/);
        assert.equal(await verifyPassword(PASSWORD, user.password_hash), false);
        assert.equal(await verifyPassword(newPassword, user.password_hash), true);
        assert.equal((await c.query('SELECT count(*)::int AS n FROM public.sessions WHERE revoked_at IS NULL')).rows[0].n, 0);
        const auditRow = (await c.query<{ action: string; actor_user_id: string | null; detail: string; object_id: string }>(
          `SELECT action, actor_user_id, detail::text AS detail, object_id::text AS object_id
             FROM public.audit_events WHERE action = 'master_password_reset'`,
        )).rows[0];
        assert.equal(auditRow.action, 'master_password_reset');
        assert.equal(auditRow.actor_user_id, null);
        assert.equal(auditRow.object_id, (await c.query('SELECT id::text FROM public.users WHERE email_norm = $1', [EMAIL])).rows[0].id);
        assert.deepEqual(JSON.parse(auditRow.detail), { by: `op-${TAG}`, reason: 'break_glass', count: 2 });

        // Simula uma autenticação antiga que terminou de verificar a senha antes do reset.
        const stale = await c.query<{ created: boolean }>(
          'SELECT public.session_create_if_current($1, $2, 1, $3, 3600, NULL) AS created',
          [user.organization_id, user.id, randomBytes(32).toString('hex')],
        );
        assert.equal(stale.rows[0].created, false);
      } finally {
        await c.end();
      }

      assert.equal((await login(PASSWORD)).statusCode, 401);
      assert.equal((await login(newPassword)).statusCode, 200);
      const output = logs.join('');
      assert.ok(!output.includes(newPassword));
      assert.ok(!output.includes(EMAIL));
    } finally {
      await app.close();
      await pool.end();
    }
  });

  it('login migra hash scrypt legado para Argon2id sem encerrar a sessão nem mudar a versão da credencial', async () => {
    const db = await freshDb('legacy-migration');
    assert.equal(await runInitialMasterBootstrap(input(db)), 'created');
    const salt = randomBytes(16);
    const hash = await legacyScrypt(PASSWORD, salt, 32, { N: 16384, r: 8, p: 1 });
    const legacyHash = `scrypt$16384$8$1$${salt.toString('base64')}$${hash.toString('base64')}`;
    const setup = await superClient(db.database);
    try {
      await setup.query('UPDATE public.users SET password_hash = $1 WHERE email_norm = $2', [legacyHash, EMAIL]);
    } finally {
      await setup.end();
    }

    const pool = new pg.Pool({ ...appConnection(db.database), max: 4 });
    const app = buildApp(apiConfig(db.database), pool, latestMigrationVersion(), await hashPassword('dummy-legacy-migration'), new Writable({ write(_chunk, _enc, cb) { cb(); } }));
    try {
      const result = await app.inject({
        method: 'POST',
        url: '/api/auth/login',
        headers: { origin: PUBLIC_ORIGIN, 'content-type': 'application/json' },
        payload: JSON.stringify({ orgSlug: BOOTSTRAP_ORG_SLUG, email: EMAIL, password: PASSWORD }),
      });
      assert.equal(result.statusCode, 200);
      const c = await superClient(db.database);
      try {
        const user = (await c.query<{ password_hash: string; credential_version: number }>(
          'SELECT password_hash, credential_version FROM public.users WHERE email_norm = $1', [EMAIL],
        )).rows[0];
        assert.match(user.password_hash, /^\$argon2id\$/);
        assert.equal(await verifyPassword(PASSWORD, user.password_hash), true);
        assert.equal(user.credential_version, 1);
        assert.equal((await c.query('SELECT count(*)::int AS n FROM public.sessions WHERE revoked_at IS NULL')).rows[0].n, 1);
      } finally {
        await c.end();
      }
    } finally {
      await app.close();
      await pool.end();
    }
  });

  it('schema sem migrações: falha sem criar tabelas nem contas', async () => {
    const db = await freshDb('i', { fromTemplate: false });
    await assert.rejects(runInitialMasterBootstrap(input(db)), (err: unknown) => {
      assert.ok(err instanceof BootstrapError);
      assert.match(err.message, /Schema ausente/);
      return true;
    });
    const c = await superClient(db.database);
    try {
      const r = (await c.query("SELECT to_regclass('public.users') AS t, to_regclass('public.organizations') AS o")).rows[0];
      assert.equal(r.t, null);
      assert.equal(r.o, null);
    } finally {
      await c.end();
    }
  });
});
