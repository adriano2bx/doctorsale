/**
 * Bootstrap e migração.
 * 1. Conecta como superusuário do banco (somente aqui) para criar/atualizar os papéis com senhas de arquivo.
 * 2. Torna doctorsale_migrator dono do banco e do schema public.
 * 3. Conecta como doctorsale_migrator e aplica as migrações versionadas, uma vez cada, sob advisory lock.
 * Nenhuma senha é escrita em SQL textual nem em log.
 */
import pg from 'pg';
import { readSecretFile } from './config.js';
import { listMigrations } from './migrations.js';
import { promoteEvaluationTenant } from './customer-promotion.js';

const MIGRATOR = 'doctorsale_migrator';
const APP = 'doctorsale_app';

export interface BootstrapAndMigrateResult {
  applied: string[];
  customerPromotion: Awaited<ReturnType<typeof promoteEvaluationTenant>>;
}

function required(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Variável obrigatória ausente: ${name}`);
  return v;
}

export async function bootstrapAndMigrate(): Promise<BootstrapAndMigrateResult> {
  const host = required('DB_HOST');
  const port = Number(process.env.DB_PORT ?? 5432);
  const database = required('DB_NAME');
  const appUserEnv = required('DB_APP_USER');
  if (appUserEnv !== APP) throw new Error(`DB_APP_USER deve ser ${APP}`);

  const adminPassword = readSecretFile(required('POSTGRES_PASSWORD_FILE'));
  const migratorPassword = readSecretFile(required('DB_MIGRATOR_PASSWORD_FILE'));
  const appPassword = readSecretFile(required('DB_APP_PASSWORD_FILE'));

  const admin = new pg.Client({ host, port, database, user: 'postgres', password: adminPassword });
  await admin.connect();
  const applied: string[] = [];
  try {
    await admin.query('BEGIN');
    const roleSql = (name: string, password: string) => `
      DO $$ BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = ${admin.escapeLiteral(name)}) THEN
          CREATE ROLE ${admin.escapeIdentifier(name)};
        END IF;
      END $$;
      ALTER ROLE ${admin.escapeIdentifier(name)} WITH LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE
        PASSWORD ${admin.escapeLiteral(password)};`;
    await admin.query(roleSql(MIGRATOR, migratorPassword));
    await admin.query(roleSql(APP, appPassword));
    await admin.query(`ALTER DATABASE ${admin.escapeIdentifier(database)} OWNER TO ${admin.escapeIdentifier(MIGRATOR)}`);
    await admin.query(`ALTER SCHEMA public OWNER TO ${admin.escapeIdentifier(MIGRATOR)}`);
    await admin.query(`GRANT CONNECT ON DATABASE ${admin.escapeIdentifier(database)} TO ${admin.escapeIdentifier(APP)}`);
    await admin.query('COMMIT');
  } catch (err) {
    await admin.query('ROLLBACK').catch(() => undefined);
    throw err;
  } finally {
    await admin.end();
  }

  const migrator = new pg.Client({ host, port, database, user: MIGRATOR, password: migratorPassword });
  await migrator.connect();
  try {
    await migrator.query('SELECT pg_advisory_lock(70110001)');
    await migrator.query(`CREATE TABLE IF NOT EXISTS public.schema_migrations (
      version text PRIMARY KEY,
      applied_at timestamptz NOT NULL DEFAULT now())`);
    const done = new Set(
      (await migrator.query<{ version: string }>('SELECT version FROM public.schema_migrations')).rows.map((r) => r.version),
    );
    for (const m of listMigrations()) {
      if (done.has(m.version)) continue;
      await migrator.query('BEGIN');
      try {
        await migrator.query(m.sql);
        await migrator.query('INSERT INTO public.schema_migrations (version) VALUES ($1)', [m.version]);
        await migrator.query('COMMIT');
        applied.push(m.version);
      } catch (err) {
        await migrator.query('ROLLBACK');
        throw new Error(`Falha na migração ${m.version}: ${(err as Error).message}`);
      }
    }
    const customerPromotion = await promoteEvaluationTenant(migrator, {
      confirm: process.env.DOCTORSALE_CUSTOMER_PROMOTION_CONFIRM,
      slug: process.env.DOCTORSALE_CUSTOMER_ORG_SLUG,
      name: process.env.DOCTORSALE_CUSTOMER_ORG_NAME,
      orgType: process.env.DOCTORSALE_CUSTOMER_ORG_TYPE,
      adminEmail: process.env.DOCTORSALE_CUSTOMER_ADMIN_EMAIL,
      adminName: process.env.DOCTORSALE_CUSTOMER_ADMIN_NAME,
    });
    await migrator.query('SELECT pg_advisory_unlock(70110001)');
    return { applied, customerPromotion };
  } finally {
    await migrator.end();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  bootstrapAndMigrate()
    .then(({ applied, customerPromotion }) => {
      console.log(JSON.stringify({ event: 'migrate_ok', applied, customerPromotion }));
    })
    .catch((err: Error) => {
      console.error(JSON.stringify({ event: 'migrate_failed', message: err.message }));
      process.exit(1);
    });
}
