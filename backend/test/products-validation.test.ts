// Validação pura de Produtos e Serviços (PRD-03, PRD-04, PRD-07): sem banco, sem rede.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parseProductWrite } from '../src/products.js';

const CAT = '11111111-1111-4111-8111-111111111111';
const FAM = '22222222-2222-4222-8222-222222222222';
const base = { categoryId: CAT, familyId: FAM, name: 'Produto Sintético', defaultValueCents: 12345 };

function codeOf(fn: () => unknown): { code?: string; status?: number; message: string } {
  try { fn(); } catch (e: any) { return { code: e.code, status: e.status, message: e.message }; }
  assert.fail('esperava erro de validação');
}

describe('PRD-03 · SKU obrigatório para produto, opcional para serviço, formato e unicidade no banco', () => {
  it('produto rejeita SKU ausente, vazio, com minúsculas ou espaços', () => {
    for (const sku of [undefined, null, '', 'prod-001', 'PROD 001', 'Ç-1']) {
      const r = codeOf(() => parseProductWrite({ ...base, type: 'product', sku, stockUnits: 1, stockLowThreshold: 0 }));
      assert.equal(r.code, 'validation_error', `sku=${String(sku)}`);
      assert.equal(r.status, 400);
      assert.match(r.message, /sku/);
    }
  });

  it('produto aceita SKU no formato A-Z, 0-9, hífen, underline e ponto', () => {
    const out = parseProductWrite({ ...base, type: 'product', sku: 'PROD-001_A.2', stockUnits: 1, stockLowThreshold: 0 });
    assert.equal(out.sku, 'PROD-001_A.2');
  });

  it('serviço aceita SKU ausente ou vazio e grava null', () => {
    for (const sku of [undefined, null, '']) {
      const out = parseProductWrite({ ...base, type: 'service', sku, capacityUnits: null });
      assert.equal(out.sku, null, `sku=${String(sku)}`);
    }
  });

  it('serviço com SKU preenchido segue o mesmo formato do produto', () => {
    assert.equal(parseProductWrite({ ...base, type: 'service', sku: 'SRV-001', capacityUnits: null }).sku, 'SRV-001');
    for (const sku of ['srv-001', 'SRV 001', 'Ç-1']) {
      const r = codeOf(() => parseProductWrite({ ...base, type: 'service', sku, capacityUnits: null }));
      assert.equal(r.code, 'validation_error', `sku=${sku}`);
      assert.match(r.message, /sku/);
    }
  });

  it('não preenche SKU automaticamente: produto sem SKU é erro e serviço fica sem SKU', () => {
    assert.equal(codeOf(() => parseProductWrite({ ...base, type: 'product', stockUnits: 1, stockLowThreshold: 0 })).code, 'validation_error');
    assert.equal(parseProductWrite({ ...base, type: 'service', capacityUnits: null }).sku, null);
  });

  it('edição de serviço sem o campo sku mantém o SKU atual', () => {
    const out = parseProductWrite({ ...base, capacityUnits: null }, { type: 'service', existing: { sku: 'SRV-009', capacityUnits: null } });
    assert.equal(out.sku, 'SRV-009');
  });
});

describe('PRD-03/PRD-04 · tipo, relações e valores', () => {
  it('produto exige estoque e alerta inteiros não negativos; serviço não aceita estoque obrigatório', () => {
    // PRD-07 (revisão F-02): saldo ausente ou vazio na criação = não informado, não zero
    const blank = parseProductWrite({ ...base, type: 'product', sku: 'P1' });
    assert.equal(blank.stockUnits, null);
    assert.equal(blank.stockInitialized, false);
    const zero = parseProductWrite({ ...base, type: 'product', sku: 'P1', stockUnits: 0 });
    assert.equal(zero.stockInitialized, true);
    assert.equal(zero.stockUnits, 0);
    // Edição: vazio em saldo já informado é recusado
    assert.equal(codeOf(() => parseProductWrite({ ...base, sku: 'P1', stockUnits: null }, { type: 'product', existing: { sku: 'P1', stockUnits: 3, stockLowThreshold: null, capacityUnits: null, stockInitialized: true } })).message.includes('stockUnits'), true);
    const svc = parseProductWrite({ ...base, type: 'service', sku: 'S1', capacityUnits: null });
    assert.equal(svc.stockUnits, null);
    assert.equal(svc.stockLowThreshold, null);
    assert.equal(svc.capacityUnits, null);
  });

  it('serviço: capacidade null (ilimitada) ou inteiro >= 0', () => {
    assert.equal(parseProductWrite({ ...base, type: 'service', sku: 'S1', capacityUnits: 10 }).capacityUnits, 10);
    assert.equal(codeOf(() => parseProductWrite({ ...base, type: 'service', sku: 'S1', capacityUnits: -1 })).message.includes('capacityUnits'), true);
  });

  it('valor em centavos inteiro e não negativo', () => {
    assert.equal(codeOf(() => parseProductWrite({ ...base, defaultValueCents: 12.5, type: 'service', sku: 'S1', capacityUnits: null })).message.includes('defaultValueCents'), true);
    assert.equal(codeOf(() => parseProductWrite({ ...base, defaultValueCents: -1, type: 'service', sku: 'S1', capacityUnits: null })).message.includes('defaultValueCents'), true);
  });

  it('categoria e família precisam ser UUID', () => {
    assert.equal(codeOf(() => parseProductWrite({ ...base, categoryId: 'x', type: 'service', sku: 'S1', capacityUnits: null })).message.includes('categoryId'), true);
    assert.equal(codeOf(() => parseProductWrite({ ...base, familyId: 'x', type: 'service', sku: 'S1', capacityUnits: null })).message.includes('familyId'), true);
  });

  it('tipo inválido é rejeitado na criação', () => {
    assert.equal(codeOf(() => parseProductWrite({ ...base, type: 'bundle', sku: 'X1' })).message.includes('type'), true);
  });
});

describe('PRD-03 · edição (PUT) com tipo fixo e estoque preservado quando ausente', () => {
  const existingProduct = { stockUnits: 7, stockLowThreshold: 3, capacityUnits: null };

  it('mantém estoque e alerta atuais quando o corpo não os envia', () => {
    const out = parseProductWrite({ ...base, sku: 'P1' }, { type: 'product', existing: existingProduct });
    assert.equal(out.stockUnits, 7);
    assert.equal(out.stockLowThreshold, 3);
  });

  it('aplica o novo estoque quando enviado', () => {
    const out = parseProductWrite({ ...base, sku: 'P1', stockUnits: 12, stockLowThreshold: 2 }, { type: 'product', existing: existingProduct });
    assert.equal(out.stockUnits, 12);
    assert.equal(out.stockLowThreshold, 2);
  });

  it('rejeita mudança de tipo', () => {
    const r = codeOf(() => parseProductWrite({ ...base, type: 'service', sku: 'P1' }, { type: 'product', existing: existingProduct }));
    assert.equal(r.message.includes('type'), true);
  });

  it('serviço: capacidade ausente mantém o valor atual, inclusive ilimitada (null)', () => {
    const out = parseProductWrite({ ...base, sku: 'S1' }, { type: 'service', existing: { stockUnits: null, stockLowThreshold: null, capacityUnits: null } });
    assert.equal(out.capacityUnits, null);
    const out2 = parseProductWrite({ ...base, sku: 'S1' }, { type: 'service', existing: { stockUnits: null, stockLowThreshold: null, capacityUnits: 4 } });
    assert.equal(out2.capacityUnits, 4);
  });

  it('edição não aceita SKU vazio, mesmo sendo a única mudança', () => {
    assert.equal(codeOf(() => parseProductWrite({ ...base, sku: '' }, { type: 'product', existing: existingProduct })).code, 'validation_error');
  });
});
