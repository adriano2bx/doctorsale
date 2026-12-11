// PRD-01 to PRD-12: Produtos e Serviços; local, determinístico, sem integração real.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { call, login, EMAIL, ORG_A, ORG_B } from './helpers.mjs';

test('Produtos e Serviços: categorias, famílias, itens, estoque, pagamento e desconto', async () => {
  const masterA = await login(ORG_A, EMAIL.master);
  const masterB = await login(ORG_B, EMAIL.qaMaster);
  const consulta = await login(ORG_A, EMAIL.consulta);
  const suffix = Date.now().toString(36);

  // ============= CATEGORIES =============

  // Sem autenticação deve retornar 401
  assert.equal((await call('GET', '/api/products/categories')).status, 401);

  // Sem permissão deve retornar 403
  assert.equal((await call('GET', '/api/products/categories', { cookie: consulta.cookie })).status, 403);

  // Criar categoria (requer products.categories.manage)
  const categoryRes = await call('POST', '/api/products/categories', {
    cookie: masterA.cookie,
    body: { name: `Categoria QA ${suffix}`, description: 'Teste local' }
  });
  assert.equal(categoryRes.status, 201);
  assert.ok(categoryRes.data.id);
  const categoryId = categoryRes.data.id;

  // Listar categorias deve incluir a criada
  const listCatRes = await call('GET', '/api/products/categories', { cookie: masterA.cookie });
  assert.equal(listCatRes.status, 200);
  assert.ok(listCatRes.data.items.some(c => c.id === categoryId));

  // Isolamento: masterB não deve ver categoria de masterA
  const listCatB = await call('GET', '/api/products/categories', { cookie: masterB.cookie });
  assert.equal(listCatB.status, 200);
  assert.equal(listCatB.data.items.some(c => c.id === categoryId), false);

  // Editar categoria
  const updateCatRes = await call('PUT', `/api/products/categories/${categoryId}`, {
    cookie: masterA.cookie,
    body: { name: `Categoria Atualizada ${suffix}`, description: 'Descrição nova', active: true }
  });
  assert.equal(updateCatRes.status, 200);
  assert.equal(updateCatRes.data.name, `Categoria Atualizada ${suffix}`);

  // Inativar categoria
  const inactivateCatRes = await call('PUT', `/api/products/categories/${categoryId}`, {
    cookie: masterA.cookie,
    body: { name: `Categoria Atualizada ${suffix}`, description: 'Descrição nova', active: false }
  });
  assert.equal(inactivateCatRes.status, 200);
  assert.equal(inactivateCatRes.data.active, false);

  // Reativar categoria
  const reactivateCatRes = await call('PUT', `/api/products/categories/${categoryId}`, {
    cookie: masterA.cookie,
    body: { name: `Categoria Atualizada ${suffix}`, description: 'Descrição nova', active: true }
  });
  assert.equal(reactivateCatRes.status, 200);
  assert.equal(reactivateCatRes.data.active, true);

  // ============= FAMILIES =============

  // Criar primeira família
  const fam1Res = await call('POST', '/api/products/families', {
    cookie: masterA.cookie,
    body: { categoryId, name: `Família 1 ${suffix}`, description: 'Primeira família' }
  });
  assert.equal(fam1Res.status, 201);
  const familyId1 = fam1Res.data.id;

  // Criar segunda família
  const fam2Res = await call('POST', '/api/products/families', {
    cookie: masterA.cookie,
    body: { categoryId, name: `Família 2 ${suffix}` }
  });
  assert.equal(fam2Res.status, 201);
  const familyId2 = fam2Res.data.id;

  // Listar famílias da categoria
  const listFamRes = await call('GET', `/api/products/families?categoryId=${categoryId}`, { cookie: masterA.cookie });
  assert.equal(listFamRes.status, 200);
  assert.equal(listFamRes.data.items.length, 2);
  assert.ok(listFamRes.data.items.some(f => f.id === familyId1));
  assert.ok(listFamRes.data.items.some(f => f.id === familyId2));

  // Atualizar família
  const updateFamRes = await call('PUT', `/api/products/families/${familyId1}`, {
    cookie: masterA.cookie,
    body: { name: `Família Atualizada ${suffix}`, description: 'Descrição atualizada', active: true }
  });
  assert.equal(updateFamRes.status, 200);
  assert.equal(updateFamRes.data.name, `Família Atualizada ${suffix}`);

  // Inativar família
  const inactivateFamRes = await call('PUT', `/api/products/families/${familyId1}`, {
    cookie: masterA.cookie,
    body: { name: `Família Atualizada ${suffix}`, description: 'Descrição atualizada', active: false }
  });
  assert.equal(inactivateFamRes.status, 200);
  assert.equal(inactivateFamRes.data.active, false);

  // Reativar família
  const reactivateFamRes = await call('PUT', `/api/products/families/${familyId1}`, {
    cookie: masterA.cookie,
    body: { name: `Família Atualizada ${suffix}`, description: 'Descrição atualizada', active: true }
  });
  assert.equal(reactivateFamRes.status, 200);
  assert.equal(reactivateFamRes.data.active, true);

  // ============= PRODUCTS =============

  // Criar produto
  const productRes = await call('POST', '/api/products', {
    cookie: masterA.cookie,
    body: {
      type: 'product',
      categoryId,
      familyId: familyId1,
      name: `Produto QA ${suffix}`,
      sku: `SKU-PROD-${suffix.toUpperCase()}`,
      description: 'Teste de estoque',
      defaultValueCents: 10000,
      stockUnits: 50,
      stockLowThreshold: 10
    }
  });
  assert.equal(productRes.status, 201);
  assert.ok(productRes.data.id);
  assert.equal(productRes.data.type, 'product');
  const productId = productRes.data.id;

  // Verificar que produto foi criado com valores corretos
  assert.equal(productRes.data.name, `Produto QA ${suffix}`);
  assert.equal(productRes.data.defaultValueCents, 10000);
  assert.equal(productRes.data.stockUnits, 50);
  assert.equal(productRes.data.stockLowThreshold, 10);

  // Listar produtos
  const listProdsRes = await call('GET', '/api/products', { cookie: masterA.cookie });
  assert.equal(listProdsRes.status, 200);
  assert.ok(Array.isArray(listProdsRes.data.items));
  assert.ok(listProdsRes.data.items.some(p => p.id === productId));

  // Busca por nome
  const searchByNameRes = await call('GET', `/api/products?search=${suffix}`, { cookie: masterA.cookie });
  assert.equal(searchByNameRes.status, 200);
  assert.ok(searchByNameRes.data.items.some(p => p.id === productId));

  // Busca por SKU
  const searchBySKURes = await call('GET', `/api/products?search=SKU-PROD-${suffix.toUpperCase()}`, { cookie: masterA.cookie });
  assert.equal(searchBySKURes.status, 200);
  assert.ok(searchBySKURes.data.items.some(p => p.sku === `SKU-PROD-${suffix.toUpperCase()}`));

  // Filtrar por categoria
  const filterByCatRes = await call('GET', `/api/products?categoryId=${categoryId}`, { cookie: masterA.cookie });
  assert.equal(filterByCatRes.status, 200);
  assert.ok(filterByCatRes.data.items.length >= 1);

  // Listar apenas produtos
  const prodFilterRes = await call('GET', '/api/products?type=product', { cookie: masterA.cookie });
  assert.ok(prodFilterRes.data.items.every(p => p.type === 'product'));

  // Atualizar produto
  const updateProdRes = await call('PUT', `/api/products/${productId}`, {
    cookie: masterA.cookie,
    body: {
      categoryId,
      familyId: familyId1,
      name: `Produto Atualizado ${suffix}`,
      sku: `SKU-PROD-${suffix.toUpperCase()}`,
      description: 'Descrição atualizada',
      defaultValueCents: 15000
    }
  });
  assert.equal(updateProdRes.status, 200);
  assert.equal(updateProdRes.data.name, `Produto Atualizado ${suffix}`);
  assert.equal(updateProdRes.data.defaultValueCents, 15000);

  // Ajuste de estoque
  const stockRes = await call('POST', `/api/products/${productId}/stock-adjustment`, {
    cookie: masterA.cookie,
    body: { quantityChange: 10, reason: 'Recebimento QA' }
  });
  assert.equal(stockRes.status, 201);

  // Inativar produto
  const inactRes = await call('PATCH', `/api/products/${productId}/status`, {
    cookie: masterA.cookie,
    body: { active: false }
  });
  assert.equal(inactRes.status, 200);
  assert.equal(inactRes.data.active, false);

  // Reativar produto
  const reactRes = await call('PATCH', `/api/products/${productId}/status`, {
    cookie: masterA.cookie,
    body: { active: true }
  });
  assert.equal(reactRes.status, 200);
  assert.equal(reactRes.data.active, true);

  // Listar apenas ativos
  const activeFilterRes = await call('GET', '/api/products?status=active', { cookie: masterA.cookie });
  assert.ok(activeFilterRes.data.items.every(p => p.active === true));

  // ============= SERVICES =============

  // Criar serviço com capacidade limitada
  const serviceRes1 = await call('POST', '/api/products', {
    cookie: masterA.cookie,
    body: {
      type: 'service',
      categoryId,
      familyId: familyId2,
      name: `Serviço QA ${suffix}`,
      description: 'Teste de capacidade',
      defaultValueCents: 50000,
      capacityUnits: 100
    }
  });
  assert.equal(serviceRes1.status, 201);
  assert.equal(serviceRes1.data.type, 'service');
  assert.equal(serviceRes1.data.capacityUnits, 100);

  // Criar serviço ilimitado (capacityUnits null)
  const serviceRes2 = await call('POST', '/api/products', {
    cookie: masterA.cookie,
    body: {
      type: 'service',
      categoryId,
      familyId: familyId2,
      name: `Serviço Ilimitado ${suffix}`,
      description: 'Sem limite',
      defaultValueCents: 75000,
      capacityUnits: null
    }
  });
  assert.equal(serviceRes2.status, 201);
  assert.equal(serviceRes2.data.capacityUnits, null);

  // Listar apenas serviços
  const srvFilterRes = await call('GET', '/api/products?type=service', { cookie: masterA.cookie });
  assert.ok(srvFilterRes.data.items.every(p => p.type === 'service'));
  assert.ok(srvFilterRes.data.items.length >= 2);

  // ============= PAYMENT RULES =============

  // Criar regra de pagamento
  const ruleRes = await call('POST', '/api/products/payment-rules', {
    cookie: masterA.cookie,
    body: {
      name: `Regra QA ${suffix}`,
      method: 'credit_card',
      minValueCents: 10000,
      maxValueCents: 1000000,
      parcelsMin: 1,
      parcelsMax: 12,
      parcelMinValueCents: 10000,
      ratePercent: 2.5,
      monthlyInterestPercent: 0.0
    }
  });
  assert.equal(ruleRes.status, 201, JSON.stringify(ruleRes.data));

  // Listar regras
  const listRulesRes = await call('GET', '/api/products/payment-rules', { cookie: masterA.cookie });
  assert.equal(listRulesRes.status, 200);
  assert.ok(Array.isArray(listRulesRes.data.items));

  // ============= PAYMENT SIMULATOR =============

  // Simulador sem juros (apenas taxa)
  const simNoInterestRes = await call('POST', '/api/products/payment-simulator', {
    cookie: masterA.cookie,
    body: {
      totalCents: 100000,
      parcels: 12,
      monthlyInterestPercent: 0,
      ratePercent: 2.5
    }
  });
  assert.equal(simNoInterestRes.status, 200);
  assert.equal(simNoInterestRes.data.parcels, 12);
  assert.ok(Array.isArray(simNoInterestRes.data.installments));
  assert.equal(simNoInterestRes.data.installments.length, 12);
  assert.ok(simNoInterestRes.data.installments.every((inst) => inst.total > 0));
  // Com taxa, total final deve ser maior
  assert.ok(simNoInterestRes.data.totalFinalCents > simNoInterestRes.data.totalCents);

  // Simulador com juros
  const simWithInterestRes = await call('POST', '/api/products/payment-simulator', {
    cookie: masterA.cookie,
    body: {
      totalCents: 100000,
      parcels: 12,
      monthlyInterestPercent: 2.5,
      ratePercent: 0
    }
  });
  assert.equal(simWithInterestRes.status, 200);
  assert.ok(simWithInterestRes.data.totalFinalCents > simWithInterestRes.data.totalCents);

  // Simulador com taxa e juros
  const simWithBothRes = await call('POST', '/api/products/payment-simulator', {
    cookie: masterA.cookie,
    body: {
      totalCents: 100000,
      parcels: 12,
      monthlyInterestPercent: 2.0,
      ratePercent: 1.5
    }
  });
  assert.equal(simWithBothRes.status, 200);
  assert.ok(simWithBothRes.data.totalFinalCents > simWithBothRes.data.totalCents);

  // Simulador à vista (1 parcela)
  const simSingleParcelRes = await call('POST', '/api/products/payment-simulator', {
    cookie: masterA.cookie,
    body: {
      totalCents: 100000,
      parcels: 1,
      monthlyInterestPercent: 0,
      ratePercent: 2.5
    }
  });
  assert.equal(simSingleParcelRes.status, 200);
  assert.equal(simSingleParcelRes.data.installments.length, 1);

  // ============= PRICING SIMULATOR (PRD-12) =============

  // Simulador de preços sem categoria/família
  const pricingSimRes1 = await call('POST', '/api/products/pricing-simulator', {
    cookie: masterA.cookie,
    body: {
      totalCents: 100000
    }
  });
  assert.equal(pricingSimRes1.status, 200);
  assert.ok(pricingSimRes1.data.originalTotalCents === 100000);
  assert.ok(typeof pricingSimRes1.data.appliedDiscountCents === 'number');
  assert.ok(typeof pricingSimRes1.data.discountPercentApplied === 'number');
  assert.ok(pricingSimRes1.data.finalTotalCents >= 0);
  assert.ok(Array.isArray(pricingSimRes1.data.discountPolicies));
  assert.ok(Array.isArray(pricingSimRes1.data.paymentMethods));

  // Simulador com categoria
  const pricingSimRes2 = await call('POST', '/api/products/pricing-simulator', {
    cookie: masterA.cookie,
    body: {
      totalCents: 100000,
      categoryId: categoryId
    }
  });
  assert.equal(pricingSimRes2.status, 200);
  assert.ok(pricingSimRes2.data.originalTotalCents === 100000);
  assert.ok(Array.isArray(pricingSimRes2.data.discountPolicies));

  // Simulador com categoria e família
  const pricingSimRes3 = await call('POST', '/api/products/pricing-simulator', {
    cookie: masterA.cookie,
    body: {
      totalCents: 100000,
      categoryId: categoryId,
      familyId: familyId1
    }
  });
  assert.equal(pricingSimRes3.status, 200);
  assert.ok(pricingSimRes3.data.originalTotalCents === 100000);
  assert.ok(Array.isArray(pricingSimRes3.data.paymentMethods));

  // Verificar que paymentMethods contém método, eligibleParcels com parcels e installments
  if (pricingSimRes3.data.paymentMethods.length > 0) {
    const method = pricingSimRes3.data.paymentMethods[0];
    assert.ok(method.method);
    assert.ok(Array.isArray(method.eligibleParcels));
    if (method.eligibleParcels.length > 0) {
      const parcelOption = method.eligibleParcels[0];
      assert.ok(parcelOption.parcels > 0);
      assert.ok(Array.isArray(parcelOption.installments));
      assert.ok(parcelOption.totalFinalCents > 0);
    }
  }

  // Sem permissão, deve retornar 403
  assert.equal((await call('POST', '/api/products/pricing-simulator', { cookie: consulta.cookie, body: { totalCents: 100000 } })).status, 403);

  // Isolamento: masterB não deve ver resultados combinados com dados de masterA
  const pricingSimB = await call('POST', '/api/products/pricing-simulator', {
    cookie: masterB.cookie,
    body: { totalCents: 100000 }
  });
  assert.equal(pricingSimB.status, 200);
  assert.ok(typeof pricingSimB.data.originalTotalCents === 'number');

  // ============= DISCOUNT POLICIES =============

  // Criar política de desconto por faixa
  const discRes = await call('POST', '/api/products/discount-policies', {
    cookie: masterA.cookie,
    body: {
      name: `Desconto Valor ${suffix}`,
      description: 'Desconto em faixa de valor',
      criteria: 'value_range',
      discountType: 'percent',
      discountAmount: 10
    }
  });
  assert.equal(discRes.status, 201);

  // Listar políticas
  const listDiscRes = await call('GET', '/api/products/discount-policies', { cookie: masterA.cookie });
  assert.equal(listDiscRes.status, 200);
  assert.ok(Array.isArray(listDiscRes.data.items));

  // Criar segunda política de desconto (para testes)
  const discRes2 = await call('POST', '/api/products/discount-policies', {
    cookie: masterA.cookie,
    body: {
      name: `Desconto Categoria ${suffix}`,
      description: 'Desconto em categoria',
      criteria: 'category',
      categoryId,
      discountType: 'fixed_cents',
      discountAmount: 5000
    }
  });
  assert.equal(discRes2.status, 201, JSON.stringify(discRes2.data));

  // ============= CROSS-SELLING =============

  // Listar cross-selling do primeiro produto (vazio inicialmente)
  const listCrossSel1 = await call('GET', `/api/products/${productId}/cross-selling`, { cookie: masterA.cookie });
  assert.equal(listCrossSel1.status, 200);
  assert.ok(Array.isArray(listCrossSel1.data.items));
  assert.equal(listCrossSel1.data.items.length, 0);

  // Sem permissão deve retornar 403
  assert.equal((await call('GET', `/api/products/${productId}/cross-selling`, { cookie: consulta.cookie })).status, 403);

  // Adicionar cross-selling (produto com serviço ilimitado)
  const addCrossSell = await call('POST', `/api/products/${productId}/cross-selling`, {
    cookie: masterA.cookie,
    body: { targetProductId: serviceRes2.data.id, displayOrder: 1 }
  });
  assert.equal(addCrossSell.status, 201);
  assert.ok(addCrossSell.data.id);
  const crossSellingId1 = addCrossSell.data.id;

  // Adicionar segundo cross-selling para testar ordem
  const addCrossSell2 = await call('POST', `/api/products/${productId}/cross-selling`, {
    cookie: masterA.cookie,
    body: { targetProductId: serviceRes1.data.id, displayOrder: 2 }
  });
  assert.equal(addCrossSell2.status, 201);
  const crossSellingId2 = addCrossSell2.data.id;

  // Verificar que não pode adicionar cross-selling para si mesmo
  const selfCrossSell = await call('POST', `/api/products/${productId}/cross-selling`, {
    cookie: masterA.cookie,
    body: { targetProductId: productId }
  });
  assert.equal(selfCrossSell.status, 400);

  // Listar cross-selling agora deve incluir os adicionados
  const listCrossSelAfter = await call('GET', `/api/products/${productId}/cross-selling`, { cookie: masterA.cookie });
  assert.equal(listCrossSelAfter.status, 200);
  assert.equal(listCrossSelAfter.data.items.length, 2);
  assert.ok(listCrossSelAfter.data.items.some(cs => cs.product.id === serviceRes2.data.id));
  assert.ok(listCrossSelAfter.data.items.some(cs => cs.product.id === serviceRes1.data.id));

  // Testar que duplicado retorna erro
  const dupCrossSell = await call('POST', `/api/products/${productId}/cross-selling`, {
    cookie: masterA.cookie,
    body: { targetProductId: serviceRes2.data.id }
  });
  assert.equal(dupCrossSell.status, 409);

  // Atualizar ordem
  const updateOrder = await call('PUT', `/api/products/cross-selling/${crossSellingId1}`, {
    cookie: masterA.cookie,
    body: { displayOrder: 5 }
  });
  assert.equal(updateOrder.status, 200);
  assert.equal(updateOrder.data.displayOrder, 5);

  // Verificar reload mantém o cross-selling
  const reloadCheck = await call('GET', `/api/products/${productId}/cross-selling`, { cookie: masterA.cookie });
  assert.equal(reloadCheck.status, 200);
  assert.equal(reloadCheck.data.items.length, 2);

  // Remover primeiro cross-selling
  const delCrossSell = await call('DELETE', `/api/products/cross-selling/${crossSellingId1}`, {
    cookie: masterA.cookie
  });
  assert.equal(delCrossSell.status, 204);

  // Verificar que foi removido
  const listCrossSelAfterDel = await call('GET', `/api/products/${productId}/cross-selling`, { cookie: masterA.cookie });
  assert.equal(listCrossSelAfterDel.status, 200);
  assert.equal(listCrossSelAfterDel.data.items.length, 1);
  assert.equal(listCrossSelAfterDel.data.items[0].product.id, serviceRes1.data.id);

  // Remover segundo cross-selling
  const delCrossSell2 = await call('DELETE', `/api/products/cross-selling/${crossSellingId2}`, {
    cookie: masterA.cookie
  });
  assert.equal(delCrossSell2.status, 204);

  // Listar cross-selling novamente (deve estar vazio)
  const listCrossSelEmpty = await call('GET', `/api/products/${productId}/cross-selling`, { cookie: masterA.cookie });
  assert.equal(listCrossSelEmpty.status, 200);
  assert.equal(listCrossSelEmpty.data.items.length, 0);

  // Teste de isolamento: masterB não deve ver cross-selling de masterA
  const listCrossSelB = await call('GET', `/api/products/${productId}/cross-selling`, { cookie: masterB.cookie });
  assert.equal(listCrossSelB.status, 404); // Product não pertence a masterB

  // Só itens ativos podem ser vinculados; links existentes deixam de ser sugeridos enquanto item está inativo.
  const deactivateSource = await call('PATCH', `/api/products/${productId}/status`, { cookie: masterA.cookie, body: { active: false } });
  assert.equal(deactivateSource.status, 200);
  const inactiveSourceAdd = await call('POST', `/api/products/${productId}/cross-selling`, {
    cookie: masterA.cookie, body: { targetProductId: serviceRes1.data.id, displayOrder: 1 }
  });
  assert.equal(inactiveSourceAdd.status, 400);
  assert.equal(inactiveSourceAdd.data.error.code, 'inactive_product');
  assert.equal((await call('GET', `/api/products/${productId}/cross-selling`, { cookie: masterA.cookie })).data.items.length, 0);
  assert.equal((await call('PATCH', `/api/products/${productId}/status`, { cookie: masterA.cookie, body: { active: true } })).status, 200);

  const activeLink = await call('POST', `/api/products/${productId}/cross-selling`, {
    cookie: masterA.cookie, body: { targetProductId: serviceRes1.data.id, displayOrder: 1 }
  });
  assert.equal(activeLink.status, 201);
  assert.equal((await call('PATCH', `/api/products/${serviceRes1.data.id}/status`, { cookie: masterA.cookie, body: { active: false } })).status, 200);
  const inactiveTargetAdd = await call('POST', `/api/products/${productId}/cross-selling`, {
    cookie: masterA.cookie, body: { targetProductId: serviceRes1.data.id, displayOrder: 2 }
  });
  assert.equal(inactiveTargetAdd.status, 400);
  assert.equal(inactiveTargetAdd.data.error.code, 'inactive_product');
  const hiddenInactiveTarget = await call('GET', `/api/products/${productId}/cross-selling`, { cookie: masterA.cookie });
  assert.equal(hiddenInactiveTarget.status, 200);
  assert.equal(hiddenInactiveTarget.data.items.length, 0);
  assert.equal((await call('PATCH', `/api/products/${serviceRes1.data.id}/status`, { cookie: masterA.cookie, body: { active: true } })).status, 200);
  assert.equal((await call('DELETE', `/api/products/cross-selling/${activeLink.data.id}`, { cookie: masterA.cookie })).status, 204);

  // ============= PERMISSIONS =============

  // Consulta sem permissão deve ser negada
  assert.equal((await call('POST', '/api/products', { cookie: consulta.cookie, body: {} })).status, 403);
  assert.equal((await call('POST', '/api/products/categories', { cookie: consulta.cookie, body: {} })).status, 403);
  assert.equal((await call('POST', '/api/products/payment-rules', { cookie: consulta.cookie, body: {} })).status, 403);
  assert.equal((await call('POST', '/api/products/discount-policies', { cookie: consulta.cookie, body: {} })).status, 403);

  // GET sem permissão
  assert.equal((await call('GET', '/api/products', { cookie: consulta.cookie })).status, 403);
  assert.equal((await call('GET', '/api/products/categories', { cookie: consulta.cookie })).status, 403);

  // ============= MULTI-ORG ISOLATION =============

  // masterB (ORG_B) não deve ver products de masterA (ORG_A)
  const listProdsB = await call('GET', '/api/products', { cookie: masterB.cookie });
  assert.equal(listProdsB.status, 200);
  assert.equal(listProdsB.data.items.some(p => p.id === productId), false);
});
