import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  RESET_MASTER_CONFIRM_VALUE,
  MasterPasswordResetError,
  assertMasterResetConfirmed,
  resetExistingMasterPassword,
} from '../src/reset-master-password.ts';

describe('guardas do reset break-glass da conta Master', () => {
  it('exige confirmação exata antes de ler credenciais ou abrir conexão', async () => {
    let emailReads = 0;
    let passwordReads = 0;
    for (const confirm of [undefined, '', 'reset_master_password', `${RESET_MASTER_CONFIRM_VALUE} `]) {
      assert.throws(() => assertMasterResetConfirmed(confirm), MasterPasswordResetError);
      await assert.rejects(resetExistingMasterPassword({
        confirm,
        operatorRef: 'operator-synthetic-01',
        readEmail: () => { emailReads++; return 'synthetic@example.test'; },
        readPassword: () => { passwordReads++; return 'synthetic-password-that-is-long-enough'; },
        db: { host: '127.0.0.1', port: 1, database: 'unused', migratorPassword: 'unused' },
      }), MasterPasswordResetError);
    }
    assert.equal(emailReads, 0);
    assert.equal(passwordReads, 0);
  });

  it('aceita somente a confirmação literal documentada', () => {
    assert.doesNotThrow(() => assertMasterResetConfirmed(RESET_MASTER_CONFIRM_VALUE));
  });

  it('recusa identificador do operador ausente ou fora do formato sem conectar', async () => {
    for (const operatorRef of [undefined, '', 'x', 'operator with spaces']) {
      await assert.rejects(resetExistingMasterPassword({
        confirm: RESET_MASTER_CONFIRM_VALUE,
        operatorRef,
        readEmail: () => 'synthetic@example.test',
        readPassword: () => 'synthetic-password-that-is-long-enough',
        db: { host: '127.0.0.1', port: 1, database: 'unused', migratorPassword: 'unused' },
      }), MasterPasswordResetError);
    }
  });
});
