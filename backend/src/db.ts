import pg from 'pg';

export class HttpError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: Readonly<Record<string, unknown>>,
  ) {
    super(message);
  }
}

/**
 * Linha de log constante para erro de cliente ocioso do pool. Nunca inclui o erro bruto, SQL, host,
 * credenciais nem dados de usuário: o driver pode incluir qualquer um deles na mensagem.
 */
export const POOL_IDLE_CLIENT_ERROR_LOG = JSON.stringify({ event: 'db_pool_idle_client_error', action: 'client_discarded' });

export function createPool(
  db: { host: string; port: number; database: string; user: string; password: string },
  logLine: (line: string) => void = (line) => console.error(line),
): pg.Pool {
  const pool = new pg.Pool({ ...db, max: 10, idleTimeoutMillis: 30_000, connectionTimeoutMillis: 3_000 });
  // Sem listener, o EventEmitter do pool relança o erro e derruba o processo quando o banco fecha uma conexão ociosa.
  // O pg já remove o cliente inválido do pool antes de emitir este evento; o listener só registra o fato e mantém o serviço vivo.
  // A falha de readiness continua visível: a próxima consulta de readiness abre outra conexão e responde 503 se o banco estiver parado.
  pool.on('error', () => logLine(POOL_IDLE_CLIENT_ERROR_LOG));
  return pool;
}

/**
 * Executa `fn` em uma transação com o contexto da organização definido por `set_config(..., true)`.
 * O RLS do PostgreSQL usa esse valor; sem ele nenhuma linha de tenant é visível.
 */
export async function withTenant<T>(
  pool: pg.Pool,
  orgId: string,
  fn: (client: pg.PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("SELECT set_config('app.org_id', $1, true)", [orgId]);
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}
