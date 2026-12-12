/** Operação break-glass local para recuperar uma conta Master existente. Nunca expor senha ou e-mail em logs. */
import pg from 'pg';
import { readSecretFile } from './config.js';
import { audit } from './audit.js';
import { latestMigrationVersion } from './migrations.js';
import { hashPassword, normalizeEmail } from './security.js';

export const RESET_MASTER_CONFIRM_VALUE = 'RESET_MASTER_PASSWORD';
export const RESET_MASTER_LOCK_KEY = 'doctorsale:reset-master-password';
export const RESET_MASTER_AUDIT_ACTION = 'master_password_reset';
export const RESET_MASTER_PASSWORD_FILE = '/run/secrets/master_reset_password';
export const RESET_MASTER_EMAIL_FILE = '/run/secrets/master_reset_email';
const MIN_PASSWORD_LENGTH = 24;
const MAX_PASSWORD_LENGTH = 200;
const MAX_EMAIL_LENGTH = 254;
const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const MIGRATOR = 'doctorsale_migrator';

/** Erros de operação têm mensagens constantes, sem alvo, senha, credenciais de banco ou detalhes SQL. */
export class MasterPasswordResetError extends Error {}

export interface ResetMasterDbTarget {
  host: string;
  port: number;
  database: string;
  migratorPassword: string;
}

export interface ResetMasterInput {
  confirm: string | undefined;
  operatorRef: string | undefined;
  readEmail: () => string | undefined;
  readPassword: () => string;
  db: ResetMasterDbTarget;
}

export interface ResetMasterResult {
  state: 'reset';
  sessionsRevoked: number;
}

export function assertMasterResetConfirmed(confirm: string | undefined): void {
  if (confirm !== RESET_MASTER_CONFIRM_VALUE) {
    throw new MasterPasswordResetError('Confirmação ausente ou inválida; nenhuma alteração foi feita');
  }
}

function normalizeTargetEmail(raw: string | undefined): string {
  const email = normalizeEmail(raw ?? '');
  if (email.length === 0 || email.length > MAX_EMAIL_LENGTH || !EMAIL_SHAPE.test(email)) {
    throw new MasterPasswordResetError('Alvo ausente ou inválido; nenhuma alteração foi feita');
  }
  return email;
}

function validateNewPassword(raw: string): string {
  const password = raw.trim();
  if (password.length < MIN_PASSWORD_LENGTH || password.length > MAX_PASSWORD_LENGTH) {
    throw new MasterPasswordResetError('Senha ausente ou fora do tamanho permitido; nenhuma alteração foi feita');
  }
  return password;
}

function validateOperatorRef(raw: string | undefined): string {
  if (!raw || !/^[A-Za-z0-9][A-Za-z0-9._:-]{2,63}$/.test(raw)) {
    throw new MasterPasswordResetError('Identificador do operador ausente ou inválido; nenhuma alteração foi feita');
  }
  return raw;
}

/** Só altera uma conta Master ativa e inequívoca. A senha e o alvo são lidos apenas após todas as guardas. */
export async function resetExistingMasterPassword(input: ResetMasterInput): Promise<ResetMasterResult> {
  assertMasterResetConfirmed(input.confirm);
  const operatorRef = validateOperatorRef(input.operatorRef);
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
      [RESET_MASTER_LOCK_KEY],
    );
    if (!locked.rows[0]?.ok) throw new MasterPasswordResetError('Outra recuperação está em andamento; nenhuma alteração foi feita');

    const schema = await client.query<{ present: boolean }>(
      "SELECT to_regclass('public.schema_migrations') IS NOT NULL AS present",
    );
    if (!schema.rows[0]?.present) throw new MasterPasswordResetError('Schema indisponível; execute as migrações antes da recuperação');
    const latest = await client.query<{ version: string }>(
      'SELECT version FROM public.schema_migrations WHERE version = $1',
      [latestMigrationVersion()],
    );
    if (latest.rowCount === 0) throw new MasterPasswordResetError('Schema desatualizado; execute as migrações antes da recuperação');

    const email = normalizeTargetEmail(input.readEmail());
    const target = await client.query<{ id: string; organization_id: string }>(
      `SELECT id, organization_id FROM public.users
       WHERE email_norm = $1 AND role = 'master' AND status = 'ativo'
       ORDER BY id FOR UPDATE`,
      [email],
    );
    if (target.rowCount !== 1) {
      throw new MasterPasswordResetError('Alvo Master ausente ou ambíguo; nenhuma alteração foi feita');
    }

    const password = validateNewPassword(input.readPassword());
    const passwordHash = await hashPassword(password);
    const user = target.rows[0];
    const update = await client.query(
      `UPDATE public.users
          SET password_hash = $1, credential_version = credential_version + 1
        WHERE id = $2 AND organization_id = $3 AND role = 'master' AND status = 'ativo'`,
      [passwordHash, user.id, user.organization_id],
    );
    if (update.rowCount !== 1) throw new MasterPasswordResetError('Conta mudou durante a recuperação; nenhuma alteração foi feita');

    const revoked = await client.query<{ id: string }>(
      `UPDATE public.sessions SET revoked_at = now()
        WHERE user_id = $1 AND organization_id = $2 AND revoked_at IS NULL
        RETURNING id`,
      [user.id, user.organization_id],
    );
    await audit(client, {
      orgId: user.organization_id,
      actorId: null,
      action: RESET_MASTER_AUDIT_ACTION,
      objectType: 'user',
      objectId: user.id,
      detail: { by: operatorRef, reason: 'break_glass', count: revoked.rowCount ?? 0 },
    });
    await client.query('COMMIT');
    return { state: 'reset', sessionsRevoked: revoked.rowCount ?? 0 };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw err;
  } finally {
    await client.end();
  }
}

function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new MasterPasswordResetError(`Configuração ausente (${name}); nenhuma alteração foi feita`);
  return value;
}

async function main(): Promise<void> {
  const confirm = process.env.DOCTORSALE_MASTER_RESET_CONFIRM;
  // A confirmação é validada antes de abrir arquivos de segredo ou conectar ao banco.
  assertMasterResetConfirmed(confirm);
  const result = await resetExistingMasterPassword({
    confirm,
    operatorRef: process.env.DOCTORSALE_MASTER_RESET_OPERATOR,
    readEmail: () => readSecretFile(RESET_MASTER_EMAIL_FILE),
    readPassword: () => readSecretFile(RESET_MASTER_PASSWORD_FILE),
    db: {
      host: requiredEnv('DB_HOST'),
      port: Number(process.env.DB_PORT ?? 5432),
      database: requiredEnv('DB_NAME'),
      migratorPassword: readSecretFile(requiredEnv('DB_MIGRATOR_PASSWORD_FILE')),
    },
  });
  console.log(JSON.stringify({ event: 'master_password_reset_ok', state: result.state, sessions_revoked: result.sessionsRevoked }));
}

if (process.argv[1] && import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err: unknown) => {
    if (err instanceof MasterPasswordResetError) {
      console.error(JSON.stringify({ event: 'master_password_reset_refused', message: err.message }));
    } else {
      const code = (err as { code?: string }).code ?? 'unknown';
      console.error(JSON.stringify({ event: 'master_password_reset_failed', code, message: 'Falha na recuperação; nenhuma alteração foi confirmada' }));
    }
    process.exit(1);
  });
}
