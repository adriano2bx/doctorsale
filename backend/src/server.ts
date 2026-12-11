import { loadAppConfig } from './config.js';
import { createPool } from './db.js';
import { buildApp } from './app.js';
import { latestMigrationVersion } from './migrations.js';
import { LoginThrottleStore } from './login-throttle.js';
import { hashPassword } from './security.js';
import { assertRuntimeDatabaseRole } from './db-checks.js';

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
  // Recusa iniciar sem a configuração do limite de login no banco (migração 0041): nenhuma tentativa seria contada.
  stage = 'login_throttle';
  await new LoginThrottleStore(pool, cfg.loginThrottleKey).settings();
} catch (err) {
  await pool.end().catch(() => undefined);
  failStartup(stage, (err as Error).message);
}

const dummyHash = await hashPassword('equalizador-de-tempo-sem-uso');
const app = buildApp(cfg, pool, latestMigrationVersion(), dummyHash);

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
