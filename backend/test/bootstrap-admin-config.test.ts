import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  BOOTSTRAP_MODE_CUSTOMER,
  BOOTSTRAP_MODE_EVALUATION,
  BOOTSTRAP_ORG_NAME,
  BOOTSTRAP_ORG_SLUG,
  BootstrapError,
  resolveBootstrapOrganization,
} from '../src/bootstrap-admin.ts';

describe('configuração do bootstrap da organização', () => {
  it('exige modo explícito no CLI', () => {
    assert.throws(() => resolveBootstrapOrganization(undefined, {}), BootstrapError);
    assert.throws(() => resolveBootstrapOrganization('outro', {}), BootstrapError);
  });

  it('mantém evaluation sintético e rejeita misturar dados de cliente', () => {
    assert.deepEqual(resolveBootstrapOrganization(BOOTSTRAP_MODE_EVALUATION, {}), {
      slug: BOOTSTRAP_ORG_SLUG, name: BOOTSTRAP_ORG_NAME, type: 'saude',
    });
    assert.throws(() => resolveBootstrapOrganization(BOOTSTRAP_MODE_EVALUATION, { slug: 'cliente-x' }), BootstrapError);
  });

  it('exige e valida slug, nome e tipo para customer', () => {
    assert.deepEqual(resolveBootstrapOrganization(BOOTSTRAP_MODE_CUSTOMER, {
      slug: 'cliente-exemplo', name: 'Cliente Exemplo', type: 'negocios',
    }), { slug: 'cliente-exemplo', name: 'Cliente Exemplo', type: 'negocios' });
    assert.throws(() => resolveBootstrapOrganization(BOOTSTRAP_MODE_CUSTOMER, { slug: 'cliente-x', name: 'Cliente X' }), BootstrapError);
    assert.throws(() => resolveBootstrapOrganization(BOOTSTRAP_MODE_CUSTOMER, {
      slug: 'Cliente_X', name: 'Cliente X', type: 'saude',
    }), BootstrapError);
    assert.throws(() => resolveBootstrapOrganization(BOOTSTRAP_MODE_CUSTOMER, {
      slug: 'cliente-x', name: 'Cliente X', type: 'outro',
    }), BootstrapError);
  });
});
