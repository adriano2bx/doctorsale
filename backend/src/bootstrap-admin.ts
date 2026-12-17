/**
 * Bootstrap one-shot da organização e conta Master iniciais.
 *
 * Cria, somente em banco realmente vazio, uma organização configurada explicitamente em modo `evaluation`
 * (sintética) ou `customer` (valores informados pelo operador), os perfis padrão via access_create_default_profiles e um único
 * usuário ligado ao perfil Master canônico. `evaluation` usa o nome sintético `Master`; `customer` exige o nome da pessoa autorizada.
 * Não cria contatos, canais, filas, conversas nem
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
export const BOOTSTRAP_MODE_EVALUATION = 'evaluation';
export const BOOTSTRAP_MODE_CUSTOMER = 'customer';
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
  /** Lido somente no ramo customer de banco vazio. Deve ser o nome real do administrador autorizado. Nunca registrado. */
  readAdminName: () => string | undefined;
  /** Lido somente no ramo de banco vazio (após conexão, lock, schema e contagens). Nunca registrado. */
  readPassword: () => string;
  db: BootstrapDbTarget;
  organization?: BootstrapOrganization;
}

export interface BootstrapOrganization {
  slug: string;
  name: string;
  type: 'saude' | 'negocios';
}

const CUSTOMER_SLUG = /^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/;

export function validateBootstrapOrganization(value: BootstrapOrganization): BootstrapOrganization {
  if (!CUSTOMER_SLUG.test(value.slug)) {
    throw new BootstrapError('Slug da organização inválido: use 3 a 40 caracteres minúsculos, números ou hífens internos');
  }
  const name = value.name.trim();
  if ([...name].length < 3 || [...name].length > 120) {
    throw new BootstrapError('Nome da organização inválido: use de 3 a 120 caracteres');
  }
  if (value.type !== 'saude' && value.type !== 'negocios') {
    throw new BootstrapError('Tipo da organização inválido: use saude ou negocios');
  }
  return { slug: value.slug, name, type: value.type };
}

export function resolveBootstrapOrganization(mode: string | undefined, values: {
  slug?: string;
  name?: string;
  type?: string;
}): BootstrapOrganization {
  if (mode === BOOTSTRAP_MODE_EVALUATION) {
    if (values.slug || values.name || values.type) {
      throw new BootstrapError('Modo evaluation não aceita dados de organização; remova DOCTORSALE_BOOTSTRAP_ORG_*');
    }
    return { slug: BOOTSTRAP_ORG_SLUG, name: BOOTSTRAP_ORG_NAME, type: 'saude' };
  }
  if (mode !== BOOTSTRAP_MODE_CUSTOMER) {
    throw new BootstrapError('Defina DOCTORSALE_BOOTSTRAP_MODE como evaluation ou customer');
  }
  if (!values.slug || !values.name || !values.type) {
    throw new BootstrapError('Modo customer exige DOCTORSALE_BOOTSTRAP_ORG_SLUG, DOCTORSALE_BOOTSTRAP_ORG_NAME e DOCTORSALE_BOOTSTRAP_ORG_TYPE');
  }
  if (values.slug === BOOTSTRAP_ORG_SLUG) {
    throw new BootstrapError('Código de organização reservado para evaluation');
  }
  return validateBootstrapOrganization({ slug: values.slug, name: values.name, type: values.type as BootstrapOrganization['type'] });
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

export function normalizeBootstrapAdminName(raw: string | undefined): string {
  const name = (raw ?? '').normalize('NFKC').trim();
  const generic = new Set(['master', 'admin', 'administrator', 'administrador', 'user', 'usuário', 'usuario', 'cliente', 'customer']);
  if ([...name].length < 2 || [...name].length > 120 || /[\u0000-\u001f\u007f]/.test(name) || generic.has(name.toLocaleLowerCase('pt-BR'))) {
    throw new BootstrapError('Nome real do administrador inicial ausente ou inválido: defina DOCTORSALE_BOOTSTRAP_ADMIN_NAME');
  }
  return name;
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
  const organization = validateBootstrapOrganization(input.organization ?? {
    slug: BOOTSTRAP_ORG_SLUG,
    name: BOOTSTRAP_ORG_NAME,
    type: 'saude',
  });
  if (organization.slug === BOOTSTRAP_ORG_SLUG && (organization.name !== BOOTSTRAP_ORG_NAME || organization.type !== 'saude')) {
    throw new BootstrapError('Organização reservada de avaliação inválida');
  }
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
    const fullName = organization.slug === BOOTSTRAP_ORG_SLUG
      ? BOOTSTRAP_USER_NAME
      : normalizeBootstrapAdminName(input.readAdminName());
    const password = assertBootstrapPassword(input.readPassword());
    // O scrypt roda dentro da transação com o lock já adquirido; ocorre só neste ramo.
    const passwordHash = await hashPassword(password);

    const org = (await client.query<{ id: string }>(
      'INSERT INTO public.organizations (slug, name, org_type) VALUES ($1, $2, $3) RETURNING id',
      [organization.slug, organization.name, organization.type],
    )).rows[0].id;

    await client.query('SELECT public.access_create_default_profiles($1)', [org]);
    const master = (await client.query<{ id: string }>(
      'SELECT id FROM public.access_profiles WHERE organization_id = $1 AND is_master',
      [org],
    )).rows[0].id;

    await client.query(
      `INSERT INTO public.users (organization_id, email_norm, full_name, role, password_hash, profile_id)
       VALUES ($1, $2, $3, 'master', $4, $5)`,
      [org, email, fullName, passwordHash, master],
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
  const organization = resolveBootstrapOrganization(process.env.DOCTORSALE_BOOTSTRAP_MODE, {
    slug: process.env.DOCTORSALE_BOOTSTRAP_ORG_SLUG,
    name: process.env.DOCTORSALE_BOOTSTRAP_ORG_NAME,
    type: process.env.DOCTORSALE_BOOTSTRAP_ORG_TYPE,
  });
  const state = await runInitialMasterBootstrap({
    confirm: process.env.DOCTORSALE_BOOTSTRAP_CONFIRM,
    readEmail: () => process.env.DOCTORSALE_BOOTSTRAP_ADMIN_EMAIL,
    readAdminName: () => process.env.DOCTORSALE_BOOTSTRAP_ADMIN_NAME,
    readPassword: readPasswordSecret,
    organization,
    db: {
      host: requiredEnv('DB_HOST'),
      port: Number(process.env.DB_PORT ?? 5432),
      database: requiredEnv('DB_NAME'),
      migratorPassword: readSecretFile(requiredEnv('DB_MIGRATOR_PASSWORD_FILE')),
    },
  });
  if (state === 'created') {
    console.log(JSON.stringify({ event: 'bootstrap_ok', state }));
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
