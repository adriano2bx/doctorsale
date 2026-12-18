import { loadAppConfig } from './config.js';
import { createPool } from './db.js';
import { buildApp } from './app.js';
import { latestMigrationVersion } from './migrations.js';
import { LoginThrottleStore } from './login-throttle.js';
import { hashPassword } from './security.js';
import { assertRuntimeDatabaseRole } from './db-checks.js';
import { ClamAvScanner, S3CompatibleObjectStore } from './private-file-services.js';

/** Recusa a inicialização com uma linha JSON de etapa e mensagem constante (sem segredos, sem valores de entrada). */
function failStartup(stage: string, message: string): never {
  console.error(JSON.stringify({ event: 'startup_failed', stage, message }));
  process.exit(1);
}

let cfg: ReturnType<typeof loadAppConfig>;
try {
  cfg = loadAppConfig();
} catch (err) {
  failStartup('config', (err as Error).message);
}

const pool = createPool(cfg.db);
let stage = 'runtime_role';
try {
  // Papel efetivo do processo da API: deve ser doctorsale_app, sem superusuário nem BYPASSRLS. O migrator não passa por aqui.
  await assertRuntimeDatabaseRole(pool);
  if (cfg.deploymentMode === 'customer') {
    stage = 'deployment_mode';
    const evaluationOrganization = await pool.query<{ present: boolean }>(
      'SELECT public.doctorsale_has_evaluation_org() AS present',
    );
    if (evaluationOrganization.rows[0]?.present) {
      throw new Error('Organização reservada de avaliação encontrada; inicialização customer recusada');
    }
  }
  // Recusa iniciar sem a configuração do limite de login no banco (migração 0041): nenhuma tentativa seria contada.
  stage = 'login_throttle';
  await new LoginThrottleStore(pool, cfg.loginThrottleKey).settings();
} catch (err) {
  await pool.end().catch(() => undefined);
  failStartup(stage, (err as Error).message);
}

const dummyHash = await hashPassword('equalizador-de-tempo-sem-uso');
let objectStore: S3CompatibleObjectStore | undefined;
let malwareScanner: ClamAvScanner | undefined;
try {
  if (cfg.privateObjectStorage) objectStore = new S3CompatibleObjectStore(cfg.privateObjectStorage);
  if (cfg.malwareScanner) malwareScanner = new ClamAvScanner(cfg.malwareScanner);
} catch {
  await pool.end().catch(() => undefined);
  failStartup('private_file_services', 'Configuração de armazenamento privado ou antimalware inválida');
}
const app = buildApp(cfg, pool, latestMigrationVersion(), dummyHash, undefined, { objectStore, malwareScanner });

const shutdown = async (signal: string) => {
  console.log(JSON.stringify({ event: 'shutdown', signal }));
  await app.close();
  await pool.end();
  process.exit(0);
};
process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));

await app.listen({ host: '0.0.0.0', port: cfg.port });
console.log(JSON.stringify({ event: 'listening', port: cfg.port, env: cfg.env, simulatedChannel: cfg.simulatedChannel }));
