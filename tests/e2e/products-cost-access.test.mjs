// PRM-R10 / D-31: cost and gross margin stay behind products.cost.view.
// Uses only synthetic QA organization/users/products; restores the QA agent profile.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { call, login, EMAIL, ORG_B } from './helpers.mjs';

const suffix = `cost-${Date.now().toString(36)}`;
const itemBody = (categoryId, familyId, costCents) => ({
  type: 'product', categoryId, familyId, name: `Item sintético ${suffix}`, sku: `COST-${suffix.toUpperCase()}`,
  description: 'Fixture de QA', defaultValueCents: 10000, stockUnits: 0, stockLowThreshold: null, costCents,
});

test('PRM-R10: custo e margem somente com products.cost.view', async () => {
  const master = await login(ORG_B, EMAIL.qaMaster);
  const agent = await login(ORG_B, EMAIL.qa);
  const users = (await call('GET', '/api/access/users', { cookie: master.cookie })).data.items;
  const target = users.find((u) => u.name === 'Agente QA');
  assert.ok(target, 'agente sintético deve existir');
  const oldProfileId = target.profile.id;
  const oldAssignment = { profileId: oldProfileId, status: target.status, groupIds: target.groupIds,
    channelIds: target.channelIds, queueIds: target.queueIds };
  const profiles = [];
  let productId;
  try {
    const category = await call('POST', '/api/products/categories', { cookie: master.cookie, body: { name: `Categoria ${suffix}` } });
    assert.equal(category.status, 201, category.raw);
    const family = await call('POST', '/api/products/families', { cookie: master.cookie, body: { categoryId: category.data.id, name: `Família ${suffix}` } });
    assert.equal(family.status, 201, family.raw);
    const created = await call('POST', '/api/products', { cookie: master.cookie, body: itemBody(category.data.id, family.data.id, 2500) });
    assert.equal(created.status, 201, created.raw);
    productId = created.data.id;
    assert.equal(created.data.costCents, 2500);
    assert.equal(created.data.grossMarginCents, 7500);
    assert.equal(created.data.grossMarginPercent, 75);

    const noCost = await call('POST', '/api/access/profiles', { cookie: master.cookie, body: {
      name: `Catálogo sem custo ${suffix}`, conversationView: 'none', active: true, permissions: ['products.view', 'products.edit', 'products.export'],
    } });
    assert.equal(noCost.status, 201, noCost.raw); profiles.push(noCost.data.id);
    const assignNoCost = await call('PUT', `/api/access/users/${target.id}`, { cookie: master.cookie,
      body: { ...oldAssignment, profileId: noCost.data.id } });
    assert.equal(assignNoCost.status, 200, assignNoCost.raw);
    const restricted = await login(ORG_B, EMAIL.qa);
    const restrictedList = await call('GET', '/api/products', { cookie: restricted.cookie, body: undefined });
    assert.equal(restrictedList.status, 200, restrictedList.raw);
    const hidden = restrictedList.data.items.find((x) => x.id === productId);
    assert.ok(hidden);
    for (const key of ['costCents', 'grossMarginCents', 'grossMarginPercent']) assert.equal(Object.hasOwn(hidden, key), false, `${key} deve ser omitido`);
    const restrictedExport = await call('GET', `/api/products/export.csv?search=${encodeURIComponent(itemBody(category.data.id, family.data.id, 2500).sku)}`, { cookie: restricted.cookie });
    assert.equal(restrictedExport.status, 200, restrictedExport.raw);
    assert.match(restrictedExport.raw, /Nome/);
    assert.doesNotMatch(restrictedExport.raw, /Custo \(centavos\)|2500/);
    const forbiddenUpdate = await call('PUT', `/api/products/${productId}`, { cookie: restricted.cookie, body: { ...itemBody(category.data.id, family.data.id, 1000) } });
    assert.equal(forbiddenUpdate.status, 403, forbiddenUpdate.raw);
    const afterDenied = await call('GET', '/api/products', { cookie: master.cookie });
    assert.equal(afterDenied.data.items.find((x) => x.id === productId).costCents, 2500);

    const withCost = await call('POST', '/api/access/profiles', { cookie: master.cookie, body: {
      name: `Catálogo financeiro ${suffix}`, conversationView: 'none', active: true, permissions: ['products.view', 'products.edit', 'products.cost.view'],
    } });
    assert.equal(withCost.status, 201, withCost.raw); profiles.push(withCost.data.id);
    const assignCost = await call('PUT', `/api/access/users/${target.id}`, { cookie: master.cookie,
      body: { ...oldAssignment, profileId: withCost.data.id } });
    assert.equal(assignCost.status, 200, assignCost.raw);
    const financeUser = await login(ORG_B, EMAIL.qa);
    const visible = await call('GET', '/api/products', { cookie: financeUser.cookie });
    const item = visible.data.items.find((x) => x.id === productId);
    assert.equal(item.costCents, 2500);
    assert.equal(item.grossMarginCents, 7500);
    assert.equal(item.grossMarginPercent, 75);

    const changed = await call('PUT', `/api/products/${productId}`, { cookie: financeUser.cookie,
      body: { ...itemBody(category.data.id, family.data.id, 12000) } });
    assert.equal(changed.status, 200, changed.raw);
    assert.equal(changed.data.costCents, 12000);
    assert.equal(changed.data.grossMarginCents, -2000);
    assert.equal(changed.data.grossMarginPercent, -20);
    assert.equal(JSON.stringify(changed.data).includes('12000'), true);

    const zeroPrice = await call('PUT', `/api/products/${productId}`, { cookie: financeUser.cookie,
      body: { ...itemBody(category.data.id, family.data.id, 1000), defaultValueCents: 0 } });
    assert.equal(zeroPrice.status, 200, zeroPrice.raw);
    assert.equal(zeroPrice.data.grossMarginCents, -1000);
    assert.equal(zeroPrice.data.grossMarginPercent, null);
  } finally {
    await call('PUT', `/api/access/users/${target.id}`, { cookie: master.cookie, body: oldAssignment });
    for (const id of profiles) await call('DELETE', `/api/access/profiles/${id}`, { cookie: master.cookie });
    if (productId) await call('DELETE', `/api/products/${productId}`, { cookie: master.cookie });
  }
});
