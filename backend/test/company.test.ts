import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HttpError } from '../src/db.ts';
import { catalogCreateInput, catalogUpdateInput, companyInput, trimmedName } from '../src/company.ts';
import { PERMISSIONS, PERMISSION_CATALOG, isPermission } from '../src/permissions.ts';

function codeOf(fn: () => unknown): string {
  try {
    fn();
  } catch (err) {
    if (err instanceof HttpError) return `${err.status}:${err.code}`;
    throw err;
  }
  return 'ok';
}

test('nome da organização: aparado, 3 a 120 caracteres', () => {
  assert.deepEqual(companyInput({ name: '  Clínica Sintética QA  ' }), { name: 'Clínica Sintética QA' });
  assert.equal(codeOf(() => companyInput({ name: 'ab' })), '400:validation_error');
  assert.equal(codeOf(() => companyInput({ name: '   ' })), '400:validation_error');
  assert.equal(codeOf(() => companyInput({ name: 'x'.repeat(121) })), '400:validation_error');
  assert.equal(codeOf(() => companyInput({ name: 42 })), '400:validation_error');
  assert.equal(codeOf(() => companyInput({})), '400:validation_error');
});

test('tipo da organização não é editável pela API (ORG-TIPO)', () => {
  assert.equal(codeOf(() => companyInput({ name: 'Clínica Sintética QA', orgType: 'negocios' })), '409:org_type_locked');
  assert.equal(codeOf(() => companyInput({ name: 'Clínica Sintética QA', org_type: 'negocios' })), 'ok');
});

test('unidades e departamentos: nome de 3 a 80 caracteres; ativo é obrigatório na atualização', () => {
  assert.deepEqual(catalogCreateInput({ name: ' Matriz QA ' }), { name: 'Matriz QA' });
  assert.equal(codeOf(() => catalogCreateInput({ name: 'x'.repeat(81) })), '400:validation_error');
  assert.deepEqual(catalogUpdateInput({ name: 'Matriz QA', active: false }), { name: 'Matriz QA', active: false });
  assert.equal(codeOf(() => catalogUpdateInput({ name: 'Matriz QA' })), '400:validation_error');
  assert.equal(codeOf(() => catalogUpdateInput({ name: 'Matriz QA', active: 'não' })), '400:validation_error');
});

test('trimmedName aceita limites exatos', () => {
  assert.equal(trimmedName('abc', 3, 80, 'name'), 'abc');
  assert.equal(trimmedName('a'.repeat(80), 3, 80, 'name').length, 80);
  assert.equal(codeOf(() => trimmedName('😀😀', 3, 80, 'name')), '400:validation_error');
  assert.equal(trimmedName('😀😀😀', 3, 80, 'name'), '😀😀😀');
});

test('permissões de Sobre a Empresa estão no catálogo e são válidas', () => {
  for (const key of ['org.view', 'org.manage'] as const) {
    assert.ok(PERMISSIONS.includes(key));
    assert.ok(isPermission(key));
    assert.equal(PERMISSION_CATALOG[key].module, 'Sobre a Empresa');
  }
});
