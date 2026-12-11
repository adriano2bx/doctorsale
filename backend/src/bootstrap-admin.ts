/**
 * Bootstrap da conta inicial de AVALIAÇÃO (job CLI one-shot, dados sintéticos).
 *
 * Cria, somente em banco realmente vazio, uma organização sintética `DoctorSale Avaliação Sintética`
 * (saude, slug doctorsale-avaliacao), os perfis padrão via access_create_default_profiles e um único
 * usuário `Master` ligado ao perfil Master canônico. Não cria contatos, canais, filas, conversas nem
 * dados de cliente ou paciente. Não altera permissões existentes.
 *
 * Regras (fail-closed):
 *  - confirmação literal DOCTORSALE_BOOTSTRAP_CONFIRM=CREATE_INITIAL_MASTER, verificada antes de qualquer leitura;
 *  - e-mail em DOCTORSALE_BOOTSTRAP_ADMIN_EMAIL, validado sem refletir o valor;
 *  - senha lida de /run/secrets/initial_admin_password, com de 24 a 200 caracteres (após trim), o mesmo limite
 *    máximo que POST /api/auth/login aceita; assim toda senha criada aqui pode ser usada para entrar;
 *  - papel doctorsale_migrator (mesmas variáveis DB do serviço migrate), sem superusuário e sem segredo do app;
 *  - advisory lock transacional não bloqueante: concorrência falha sem alterar nada;
 *  - qualquer usuário presente: sai com sucesso, sem alterar nada e sem ler ou redefinir credenciais;
 *  - organização sem usuário: falha e pede investigação, sem alterar nada;
 *  - criação inteira em uma única transação.
 *
 * Nenhum valor de senha ou e-mail entra em erro, log ou auditoria.
 */
import pg from 'pg';
import { readSecretFile } from './config.js';
import { hashPassword, normalizeEmail } from './security.js';
import { audit } from './audit.js';
import { latestMigrationVersion } from './migrations.js';

export const BOOTSTRAP_CONFIRM_VALUE = 'CREATE_INITIAL_MASTER';
export const BOOTSTRAP_PASSWORD_FILE = '/run/secrets/initial_admin_password';
export const BOOTSTRAP_ORG_SLUG = 'doctorsale-avaliacao';
export const BOOTSTRAP_ORG_NAME = 'DoctorSale Avaliação Sintética';
export const BOOTSTRAP_USER_NAME = 'Master';
export const BOOTSTRAP_LOCK_KEY = 'doctorsale:bootstrap-initial-master';
export const BOOTSTRAP_AUDIT_ACTION = 'bootstrap_initial_master';
const MIGRATOR = 'doctorsale_migrator';
const MIN_PASSWORD_LENGTH = 24;
/** Igual ao limite de `secretText(b, 'password', 1, 200)` em POST /api/auth/login (src/app.ts). Mudar um exige mudar o outro. */
export const MAX_PASSWORD_LENGTH = 200;
const MAX_EMAIL_LENGTH = 254;
const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Erro cuja mensagem é constante e segura para log. Qualquer outro erro é reduzido ao SQLSTATE. */
export class BootstrapError extends Error {}

export type BootstrapState = 'created' | 'skipped_users_present';

export interface BootstrapDbTarget {
  host: string;
  port: number;
  database: string;
  migratorPassword: string;
}

export interface BootstrapInput {
  /** Valor bruto de DOCTORSALE_BOOTSTRAP_CONFIRM. */
  confirm: string | undefined;
  /** Lido somente no ramo de banco vazio (após conexão, lock, schema e contagens). Nunca registrado. */
  readEmail: () => string | undefined;
  /** Lido somente no ramo de banco vazio (após conexão, lock, schema e contagens). Nunca registrado. */
  readPassword: () => string;
  db: BootstrapDbTarget;
}

export function assertBootstrapConfirmed(confirm: string | undefined): void {
  if (confirm !== BOOTSTRAP_CONFIRM_VALUE) {
    throw new BootstrapError('Confirmação ausente ou inválida: defina DOCTORSALE_BOOTSTRAP_CONFIRM com o valor exigido na documentação');
  }
}

export function normalizeBootstrapEmail(raw: string | undefined): string {
  const email = normalizeEmail(raw ?? '');
  if (email.length === 0 || email.length > MAX_EMAIL_LENGTH || !EMAIL_SHAPE.test(email)) {
    throw new BootstrapError('E-mail inicial ausente ou inválido: defina DOCTORSALE_BOOTSTRAP_ADMIN_EMAIL com um endereço válido');
  }
  return email;
}

export function assertBootstrapPassword(raw: string): string {
  const password = raw.trim();
  if (password.length < MIN_PASSWORD_LENGTH || password.length > MAX_PASSWORD_LENGTH) {
    throw new BootstrapError(
      `Senha inicial ausente ou fora do tamanho permitido: use de ${MIN_PASSWORD_LENGTH} a ${MAX_PASSWORD_LENGTH} caracteres no segredo initial_admin_password (limite do login)`,
    );
  }
  return password;
}

async function countRows(client: pg.Client, sql: string, values: unknown[] = []): Promise<number> {
  const { rows } = await client.query<{ n: number }>(sql, values);
  return Number(rows[0].n);
}

/**
 * Executa o bootstrap. Retorna `created` quando criou a conta, ou `skipped_users_present` quando já havia
 * usuário (nenhuma linha é alterada). Lança BootstrapError com mensagem constante em qualquer recusa.
 */
export async function runInitialMasterBootstrap(input: BootstrapInput): Promise<BootstrapState> {
  assertBootstrapConfirmed(input.confirm);
  const client = new pg.Client({
    host: input.db.host,
    port: input.db.port,
    database: input.db.database,
    user: MIGRATOR,
    password: input.db.migratorPassword,
  });
  await client.connect();
  try {
    await client.query('BEGIN');
    const locked = await client.query<{ ok: boolean }>(
      'SELECT pg_try_advisory_xact_lock(hashtextextended($1::text, 0)) AS ok',
      [BOOTSTRAP_LOCK_KEY],
    );
    if (!locked.rows[0].ok) {
      throw new BootstrapError('Bootstrap concorrente em andamento: nada foi alterado');
    }

    const { rows: schema } = await client.query<{ present: boolean }>(
      "SELECT to_regclass('public.schema_migrations') IS NOT NULL AS present",
    );
    if (!schema[0].present) {
      throw new BootstrapError('Schema ausente: execute o serviço migrate antes do bootstrap; nada foi alterado');
    }
    const applied = await client.query<{ version: string }>('SELECT version FROM public.schema_migrations WHERE version = $1', [latestMigrationVersion()]);
    if (applied.rowCount === 0) {
      throw new BootstrapError('Schema desatualizado: execute o serviço migrate até a última migração; nada foi alterado');
    }

    if ((await countRows(client, 'SELECT count(*)::int AS n FROM public.users')) > 0) {
      await client.query('ROLLBACK');
      return 'skipped_users_present';
    }
    if ((await countRows(client, 'SELECT count(*)::int AS n FROM public.organizations')) > 0) {
      throw new BootstrapError('Banco com organização e sem usuário: investigação necessária; nada foi alterado');
    }

    // Banco realmente vazio: só agora as credenciais da conta inicial são lidas e validadas.
    // Falha de validação aqui reverte a transação (nada foi criado).
    const email = normalizeBootstrapEmail(input.readEmail());
    const password = assertBootstrapPassword(input.readPassword());
    // O scrypt roda dentro da transação com o lock já adquirido; ocorre só neste ramo.
    const passwordHash = await hashPassword(password);

    const org = (await client.query<{ id: string }>(
      "INSERT INTO public.organizations (slug, name, org_type) VALUES ($1, $2, 'saude') RETURNING id",
      [BOOTSTRAP_ORG_SLUG, BOOTSTRAP_ORG_NAME],
    )).rows[0].id;

    await client.query('SELECT public.access_create_default_profiles($1)', [org]);
    const master = (await client.query<{ id: string }>(
      'SELECT id FROM public.access_profiles WHERE organization_id = $1 AND is_master',
      [org],
    )).rows[0].id;

    await client.query(
      `INSERT INTO public.users (organization_id, email_norm, full_name, role, password_hash, profile_id)
       VALUES ($1, $2, $3, 'master', $4, $5)`,
      [org, email, BOOTSTRAP_USER_NAME, passwordHash, master],
    );

    await audit(client, {
      orgId: org,
      actorId: null,
      action: BOOTSTRAP_AUDIT_ACTION,
      objectType: 'organization',
      objectId: org,
      detail: { count: 1 },
    });

    await client.query('COMMIT');
    return 'created';
  } catch (err) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw err;
  } finally {
    await client.end();
  }
}

function requiredEnv(name: string): string {
  const v = process.env[name];
  if (!v) throw new BootstrapError(`Variável obrigatória ausente: ${name}`);
  return v;
}

function readPasswordSecret(): string {
  try {
    return readSecretFile(BOOTSTRAP_PASSWORD_FILE);
  } catch {
    throw new BootstrapError('Segredo initial_admin_password ausente ou ilegível');
  }
}

async function main(): Promise<void> {
  const state = await runInitialMasterBootstrap({
    confirm: process.env.DOCTORSALE_BOOTSTRAP_CONFIRM,
    readEmail: () => process.env.DOCTORSALE_BOOTSTRAP_ADMIN_EMAIL,
    readPassword: readPasswordSecret,
    db: {
      host: requiredEnv('DB_HOST'),
      port: Number(process.env.DB_PORT ?? 5432),
      database: requiredEnv('DB_NAME'),
      migratorPassword: readSecretFile(requiredEnv('DB_MIGRATOR_PASSWORD_FILE')),
    },
  });
  if (state === 'created') {
    console.log(JSON.stringify({ event: 'bootstrap_ok', state, organization: BOOTSTRAP_ORG_SLUG }));
  } else {
    console.log(JSON.stringify({ event: 'bootstrap_skipped', state, reason: 'usuario_existente' }));
  }
}

if (process.argv[1] && import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err: unknown) => {
    if (err instanceof BootstrapError) {
      console.error(JSON.stringify({ event: 'bootstrap_refused', message: err.message }));
    } else {
      // Erro de driver pode carregar valores de parâmetros: registra somente o código SQL.
      const code = (err as { code?: string }).code ?? 'desconhecido';
      console.error(JSON.stringify({ event: 'bootstrap_failed', message: 'Falha de banco no bootstrap; nada foi confirmado', code }));
    }
    process.exit(1);
  });
}
