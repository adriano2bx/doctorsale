// DSP-07 · verificação de atualização das migrações 0057 e 0058 em PostgreSQL descartável (rodada 4).
// Uso: node scripts/dsp07-upgrade-check.mjs (a partir de backend/), com as variáveis abaixo.
// Variáveis obrigatórias: PG_HOST (127.0.0.1 ou localhost), PG_PORT, PG_SUPERUSER_PASSWORD_FILE,
//   DB_MIGRATOR_PASSWORD_FILE, DB_APP_PASSWORD_FILE, DSP07_CONTROL_DB, DSP07_RUN_ID.
// Pré-condições: os papéis doctorsale_migrator e doctorsale_app já existem no cluster descartável, e o banco
//   DSP07_CONTROL_DB contém a tabela disposable_marker com uma linha cujo run_id é DSP07_RUN_ID. Sem isso, o script
//   recusa rodar. Essa verificação garante que o servidor é o descartável desta execução.
// Segurança: nomes de banco são gerados por UUID; o script só cria bancos cujo nome não existia antes e só remove
//   esses bancos, em finally, mesmo em falha. Nunca usa DROP DATABASE em nome preexistente ou configurado pelo usuário.
// Cenários (cada um em banco próprio):
//   A1) legado pré-0057: 0001..0056 aplicadas, campanha legada inserida SEM colunas novas, depois o runner oficial
//       (src/migrate.ts) aplica 0057 e 0058. Prova schedule_type='pontual' e recurrence_frequency IS NULL na linha legada
//       (legacyDefaultPontual), e que um INSERT sem schedule_type recebe 'pontual'.
//   A2) upgrade version-only: 0057 em definição permissiva simulada (aceita 'permanente') aplicada e registrada,
//       com campanha legada. O runner oficial pula 0057 e aplica apenas 0058.
//   B) fail-closed: mesmo legado de A2, mas com campanha 'permanente' existente. O runner falha com erro explícito,
//      a linha fica idêntica (snapshot antes/depois) e 0058 não é registrada. Depois, uma resolução simulada
//      de operador (fora da migração, só neste banco descartável) permite reaplicar a 0058.
// A 0057 permissiva é simulação (a definição exata da rodada 1 não foi recuperada, ver
//   artifacts/coordination/.../dsp07-migration-provenance-note.md). Dados sintéticos. Nenhum segredo é impresso.
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import pg from 'pg';

const here = dirname(fileURLToPath(import.meta.url));
const backendDir = join(here, '..');
const migrationsDir = join(backendDir, 'migrations');
const HOST = process.env.PG_HOST ?? '';
const PORT = Number(process.env.PG_PORT ?? 0);
const V0057 = '0057_dsp_campaign_schedule_type';
const V0058 = '0058_dsp_campaign_permanent_gate';
const RUN_ID = process.env.DSP07_RUN_ID ?? '';
const CONTROL_DB = process.env.DSP07_CONTROL_DB ?? '';

if (!['127.0.0.1', 'localhost'].includes(HOST)) throw new Error('recusado: o servidor precisa ser local');
if (!Number.isInteger(PORT) || PORT <= 0) throw new Error('recusado: PG_PORT inválida');
if (!RUN_ID || !CONTROL_DB) throw new Error('recusado: DSP07_RUN_ID e DSP07_CONTROL_DB são obrigatórios');
if (!/^[a-z0-9_]+$/.test(CONTROL_DB)) throw new Error('recusado: nome do banco de controle inválido');

const secret = (name) => readFileSync(process.env[name], 'utf8').trim();
const superPass = secret('PG_SUPERUSER_PASSWORD_FILE');
const migratorPass = secret('DB_MIGRATOR_PASSWORD_FILE');
const appPass = secret('DB_APP_PASSWORD_FILE');

const files = readdirSync(migrationsDir).filter((f) => /^\d{4}_[a-z0-9_]+\.sql$/.test(f)).sort();
const read = (f) => readFileSync(join(migrationsDir, f), 'utf8');
const version = (f) => f.replace(/\.sql$/, '');

// Definição permissiva simulada da 0057: mesmo texto da 0057 atual, com 'permanente' aceito pelo check de tipo.
const permissive0057 = read(`${V0057}.sql`).replace(
  "CHECK (schedule_type IN ('pontual', 'recorrente'))",
  "CHECK (schedule_type IN ('pontual', 'recorrente', 'permanente'))",
);
if (permissive0057 === read(`${V0057}.sql`)) throw new Error('simulação permissiva não aplicada: texto da 0057 mudou');

const superClient = (database) => new pg.Client({ host: HOST, port: PORT, user: 'postgres', password: superPass, database });

// Confirma que o servidor é o descartável desta execução antes de qualquer escrita.
{
  const ctl = superClient(CONTROL_DB);
  await ctl.connect();
  try {
    const r = await ctl.query('SELECT run_id FROM disposable_marker WHERE run_id = $1', [RUN_ID]);
    if (r.rowCount !== 1) throw new Error('recusado: marcador do descartável ausente no servidor');
  } finally {
    await ctl.end();
  }
}

// Bancos criados por esta execução. Só estes podem ser removidos.
const created = [];
const cleanup = [];

function newDbName() {
  return `dsp07up_${randomUUID().replaceAll('-', '')}`;
}

async function adminSql(sql, params = []) {
  const admin = superClient('postgres');
  await admin.connect();
  try { return await admin.query(sql, params); } finally { await admin.end(); }
}

async function createDb() {
  const name = newDbName();
  const exists = await adminSql('SELECT 1 FROM pg_database WHERE datname = $1', [name]);
  if (exists.rowCount !== 0) throw new Error('nome gerado já existe: abortando sem tocar no banco');
  await adminSql(`CREATE DATABASE ${name}`);
  created.push(name);
  await adminSql(`ALTER DATABASE ${name} OWNER TO doctorsale_migrator`);
  const owner = superClient(name);
  await owner.connect();
  try {
    await owner.query('ALTER SCHEMA public OWNER TO doctorsale_migrator');
    await owner.query(`GRANT CONNECT ON DATABASE ${name} TO doctorsale_app`);
  } finally {
    await owner.end();
  }
  return name;
}

async function dropOwnDb(name) {
  if (!created.includes(name)) throw new Error('recusado: banco não criado por esta execução');
  await adminSql(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
  const still = await adminSql('SELECT 1 FROM pg_database WHERE datname = $1', [name]);
  cleanup.push({ database: name, dropped: still.rowCount === 0 });
}

async function migratorFor(name) {
  const c = new pg.Client({ host: HOST, port: PORT, user: 'doctorsale_migrator', password: migratorPass, database: name });
  await c.connect();
  await c.query('CREATE TABLE IF NOT EXISTS public.schema_migrations (version text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())');
  return c;
}

async function applyInTx(c, version_, sql) {
  await c.query('BEGIN');
  try {
    await c.query(sql);
    await c.query('INSERT INTO public.schema_migrations (version) VALUES ($1)', [version_]);
    await c.query('COMMIT');
  } catch (err) {
    await c.query('ROLLBACK');
    throw err;
  }
}

async function buildUpTo0056(name) {
  const c = await migratorFor(name);
  for (const f of files.filter((x) => x < V0057 + '.sql')) await applyInTx(c, version(f), read(f));
  return c;
}

function runRunner(name) {
  const env = {
    ...process.env,
    DB_HOST: HOST, DB_PORT: String(PORT), DB_NAME: name, DB_APP_USER: 'doctorsale_app',
    POSTGRES_PASSWORD_FILE: process.env.PG_SUPERUSER_PASSWORD_FILE,
    DB_MIGRATOR_PASSWORD_FILE: process.env.DB_MIGRATOR_PASSWORD_FILE,
    DB_APP_PASSWORD_FILE: process.env.DB_APP_PASSWORD_FILE,
  };
  const r = spawnSync(process.execPath, ['--import', 'tsx', 'src/migrate.ts'], { cwd: backendDir, env, encoding: 'utf8' });
  const lastLine = (r.stdout || '').trim().split('\n').at(-1) || '';
  let parsed = {};
  try { parsed = JSON.parse(lastLine); } catch { parsed = { raw: 'saída não JSON' }; }
  const errLine = (r.stderr || '').trim().split('\n').at(-1) || '';
  return { exit: r.status, parsed, errLine };
}

async function probe(c, sql, params) {
  await c.query('BEGIN');
  try { await c.query(sql, params); await c.query('ROLLBACK'); return 'accepted'; }
  catch (err) { await c.query('ROLLBACK'); return err.code; }
}

const registered = async (c, v) => (await c.query('SELECT count(*)::int AS n FROM schema_migrations WHERE version = $1', [v])).rows[0].n;
const legacyRow = async (c, id) => (await c.query('SELECT id, name, status, schedule_type, recurrence_frequency FROM dsp_campaigns WHERE id = $1', [id])).rows[0];

const report = { scenarios: {}, pass: false };

// ---------- Cenário A1: campanha legada inserida antes da 0057 ----------
{
  let name;
  let c;
  try {
    name = await createDb();
    c = await buildUpTo0056(name);
    const org = await c.query(`INSERT INTO organizations(slug, name, org_type) VALUES ('dsp07r4-a1', 'Org legado sintético', 'saude') RETURNING id`);
    const orgId = org.rows[0].id;
    // Linha legada sem as colunas novas (existem só a partir da 0057).
    const legacy = await c.query(
      `INSERT INTO dsp_campaigns (organization_id, name, channel, status) VALUES ($1, 'Campanha legada sintética', 'whatsapp', 'draft') RETURNING id`,
      [orgId],
    );
    const legacyId = legacy.rows[0].id;
    const regBefore = await registered(c, V0057);
    await c.end();
    c = null;

    const run1 = runRunner(name);
    c = await migratorFor(name);
    const row = await legacyRow(c, legacyId);
    const checks = {
      legacy0057NotRegisteredBefore: regBefore === 0,
      runnerExit0: run1.exit === 0,
      runnerApplied0057then0058: JSON.stringify(run1.parsed.applied ?? null) === JSON.stringify([V0057, V0058]),
      legacyRowSchedulePontual: row.schedule_type === 'pontual',
      legacyRowRecurrenceNull: row.recurrence_frequency === null,
      legacyDefaultPontual: row.schedule_type === 'pontual' && row.recurrence_frequency === null,
      defaultInsertPontual: await (async () => {
        const ins = await c.query(
          `INSERT INTO dsp_campaigns (organization_id, name, channel, status) VALUES ($1, 'Campanha sem tipo sintética', 'whatsapp', 'draft') RETURNING schedule_type, recurrence_frequency`,
          [orgId],
        );
        return ins.rows[0].schedule_type === 'pontual' && ins.rows[0].recurrence_frequency === null;
      })(),
      rejectsPermanenteInsert: (await probe(c, `INSERT INTO dsp_campaigns (organization_id,name,channel,status,schedule_type) VALUES ($1,'x sint','whatsapp','draft','permanente')`, [orgId])) === '23514',
      rejectsPermanenteUpdate: (await probe(c, `UPDATE dsp_campaigns SET schedule_type = 'permanente' WHERE id = $1`, [legacyId])) === '23514',
      registered0057Once: (await registered(c, V0057)) === 1,
      registered0058Once: (await registered(c, V0058)) === 1,
    };
    const rerun = runRunner(name);
    checks.rerunAppliedNothing = rerun.exit === 0 && Array.isArray(rerun.parsed.applied) && rerun.parsed.applied.length === 0;
    report.scenarios.A1_legacy_pre0057_default = {
      runner1: { exit: run1.exit, applied: run1.parsed.applied ?? null },
      runner2: { exit: rerun.exit, applied: rerun.parsed.applied ?? null },
      checks,
      pass: Object.values(checks).every((v) => v === true),
    };
  } finally {
    await c?.end().catch(() => undefined);
    if (name) await dropOwnDb(name);
  }
}

// ---------- Cenário A2: upgrade version-only da 0057 (registrada, pulada pelo runner) ----------
{
  let name;
  let c;
  try {
    name = await createDb();
    c = await buildUpTo0056(name);
    await applyInTx(c, V0057, permissive0057);
    const org = await c.query(`INSERT INTO organizations(slug, name, org_type) VALUES ('dsp07r4-a2', 'Org legado sintético', 'saude') RETURNING id`);
    const legacy = await c.query(
      `INSERT INTO dsp_campaigns (organization_id, name, channel, status, schedule_type) VALUES ($1, 'Campanha legada sintética', 'whatsapp', 'draft', 'pontual') RETURNING id`,
      [org.rows[0].id],
    );
    const before = await legacyRow(c, legacy.rows[0].id);
    const regBefore = (await c.query('SELECT version FROM schema_migrations ORDER BY version')).rows.map((r) => r.version);
    await c.end();
    c = null;

    const run1 = runRunner(name);
    c = await migratorFor(name);
    const after = await legacyRow(c, legacy.rows[0].id);
    const regAfter = (await c.query('SELECT version FROM schema_migrations ORDER BY version')).rows.map((r) => r.version);
    const cons = await c.query(`SELECT conname FROM pg_constraint WHERE conrelid = 'public.dsp_campaigns'::regclass AND conname = 'dsp_campaigns_schedule_type_no_permanente_check'`);
    const checks = {
      legacy0057RegisteredVersionOnly: regBefore.includes(V0057),
      runnerExit0: run1.exit === 0,
      runnerAppliedOnly0058: JSON.stringify(run1.parsed.applied ?? null) === JSON.stringify([V0058]),
      version0057SkippedNotReapplied: regAfter.filter((v) => v === V0057).length === 1,
      legacyRowUnchanged: JSON.stringify(before) === JSON.stringify(after),
      constraint0058Present: cons.rowCount === 1,
      rejectsPermanenteInsert: (await probe(c, `INSERT INTO dsp_campaigns (organization_id,name,channel,status,schedule_type) VALUES ($1,'x sint','whatsapp','draft','permanente')`, [org.rows[0].id])) === '23514',
      rejectsPermanenteUpdate: (await probe(c, `UPDATE dsp_campaigns SET schedule_type = 'permanente' WHERE id = $1`, [legacy.rows[0].id])) === '23514',
      registered0058: regAfter.includes(V0058),
    };
    const rerun = runRunner(name);
    checks.rerunAppliedNothing = rerun.exit === 0 && Array.isArray(rerun.parsed.applied) && rerun.parsed.applied.length === 0;
    report.scenarios.A2_version_only_upgrade = {
      runner1: { exit: run1.exit, applied: run1.parsed.applied ?? null },
      runner2: { exit: rerun.exit, applied: rerun.parsed.applied ?? null },
      checks,
      pass: Object.values(checks).every((v) => v === true),
    };
  } finally {
    await c?.end().catch(() => undefined);
    if (name) await dropOwnDb(name);
  }
}

// ---------- Cenário B: fail-closed com linha permanente anterior à 0058 ----------
{
  let name;
  let c;
  try {
    name = await createDb();
    c = await buildUpTo0056(name);
    await applyInTx(c, V0057, permissive0057);
    const org = await c.query(`INSERT INTO organizations(slug, name, org_type) VALUES ('dsp07r4-b', 'Org fail-closed sintético', 'saude') RETURNING id`);
    const orgId = org.rows[0].id;
    await c.query(`INSERT INTO dsp_campaigns (organization_id, name, channel, status, schedule_type) VALUES ($1, 'Campanha pontual sintética', 'whatsapp', 'draft', 'pontual')`, [orgId]);
    const perm = await c.query(
      `INSERT INTO dsp_campaigns (organization_id, name, channel, status, schedule_type) VALUES ($1, 'Campanha permanente sintética', 'whatsapp', 'draft', 'permanente') RETURNING id`,
      [orgId],
    );
    const snapshot = async (cl) => (await cl.query('SELECT * FROM dsp_campaigns ORDER BY id')).rows;
    const before = await snapshot(c);
    await c.end();
    c = null;

    const run1 = runRunner(name);
    c = await migratorFor(name);
    const after = await snapshot(c);
    const checks = {
      runnerExitNonZero: run1.exit !== 0,
      explicitErrorMessage: /migração 0058 recusada: 1 campanha\(s\) com schedule_type=permanente.*nenhuma linha foi alterada/.test(run1.errLine),
      rowsUnchanged: JSON.stringify(before) === JSON.stringify(after),
      permanentePreserved: after.some((r) => r.id === perm.rows[0].id && r.schedule_type === 'permanente'),
      not_registered0058: (await registered(c, V0058)) === 0,
      constraintNotCreated: (await c.query(`SELECT 1 FROM pg_constraint WHERE conname = 'dsp_campaigns_schedule_type_no_permanente_check'`)).rowCount === 0,
      legacy0057StillRegisteredOnce: (await registered(c, V0057)) === 1,
    };
    // Resolução simulada de operador, fora da migração, só neste banco descartável; depois a 0058 é reaplicada.
    await c.query(`UPDATE dsp_campaigns SET schedule_type = 'pontual' WHERE id = $1`, [perm.rows[0].id]);
    await c.end();
    c = null;
    const run2 = runRunner(name);
    checks.reapplyAfterResolutionApplies0058Only = run2.exit === 0 && JSON.stringify(run2.parsed.applied ?? null) === JSON.stringify([V0058]);
    report.scenarios.B_failclosed = {
      runner1: { exit: run1.exit, errLine: run1.errLine },
      runner2: { exit: run2.exit, applied: run2.parsed.applied ?? null },
      checks,
      pass: Object.values(checks).every((v) => v === true),
    };
  } finally {
    await c?.end().catch(() => undefined);
    if (name) await dropOwnDb(name);
  }
}

report.legacyDefaultPontual = report.scenarios.A1_legacy_pre0057_default?.checks.legacyDefaultPontual === true;
report.versionOnly0057Skipped = report.scenarios.A2_version_only_upgrade?.checks.version0057SkippedNotReapplied === true;
report.created = created.length;
report.cleanup = cleanup;
report.cleanupAllDropped = cleanup.length === created.length && cleanup.every((x) => x.dropped === true);
report.pass = Object.values(report.scenarios).every((s) => s.pass) && report.cleanupAllDropped;
console.log(JSON.stringify(report, null, 2));
process.exit(report.pass ? 0 : 1);
