import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { createPool, POOL_IDLE_CLIENT_ERROR_LOG } from '../src/db.ts';

/*
 * Regressão: erro 'error' emitido pelo pg.Pool para cliente ocioso (banco encerrou a conexão) não pode derrubar o processo.
 * Sem banco real: o pool não conecta (porta 9, nada escuta, e nenhuma consulta é feita). O evento é emitido diretamente.
 * Dados sintéticos: o canário é gerado por execução e não pode aparecer no log.
 */

const CANARY = `canario-erro-pool-${randomBytes(6).toString('hex')}`;
const CFG = { host: '127.0.0.1', port: 9, database: 'doctorsale', user: 'doctorsale_app', password: `senha-${CANARY}` };

test('pool tem listener de error registrado, sem o qual o processo cai ao perder conexão ociosa', () => {
  const pool = createPool(CFG, () => undefined);
  try {
    assert.ok(pool.listenerCount('error') >= 1);
  } finally {
    void pool.end().catch(() => undefined);
  }
});

test('evento error do pool não lança exceção e registra apenas a linha constante, sem dados sensíveis', async () => {
  const lines: string[] = [];
  const pool = createPool(CFG, (line) => lines.push(line));
  try {
    // Mesmo a mensagem do driver/PostgreSQL (que pode conter host, SQL ou dados) não pode chegar ao log.
    const failure = new Error(`terminating connection due to administrator command ${CANARY} host 127.0.0.1 SELECT 1`);
    assert.doesNotThrow(() => pool.emit('error', failure));
    assert.deepEqual(lines, [POOL_IDLE_CLIENT_ERROR_LOG]);
    assert.deepEqual(JSON.parse(lines[0]!), { event: 'db_pool_idle_client_error', action: 'client_discarded' });
    for (const line of lines) {
      assert.doesNotMatch(line, new RegExp(CANARY));
      assert.doesNotMatch(line, /127\.0\.0\.1|SELECT|terminating|administrator|senha/);
    }
  } finally {
    await pool.end().catch(() => undefined);
  }
});

test('erros repetidos do pool continuam sendo absorvidos (serviço segue vivo)', async () => {
  const lines: string[] = [];
  const pool = createPool(CFG, (line) => lines.push(line));
  try {
    for (let i = 0; i < 5; i += 1) {
      assert.doesNotThrow(() => pool.emit('error', new Error(`queda ${i} ${CANARY}`)));
    }
    assert.equal(lines.length, 5);
    assert.ok(lines.every((line) => line === POOL_IDLE_CLIENT_ERROR_LOG));
  } finally {
    await pool.end().catch(() => undefined);
  }
});
