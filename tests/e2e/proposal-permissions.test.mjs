// BL-01: permissions marked as suggestions remain unavailable even when legacy Master grants exist.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { call, login, EMAIL, ORG_A } from './helpers.mjs';

const DB = process.env.DOCTORSALE_E2E_DB_CONTAINER ?? '';
assert.ok(DB, 'DOCTORSALE_E2E_DB_CONTAINER deve apontar para o PostgreSQL QA isolado');
const sql = (query) => execFileSync('docker', ['exec', '-i', DB, 'psql', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres', '-d', 'doctorsale', '-tAc', query], { encoding: 'utf8' }).trim();
const q = (value) => `'${String(value).replaceAll("'", "''")}'`;

test('proposal permissions stay hidden and denied; approved list draft creation remains available', async () => {
  const master = await login(ORG_A, EMAIL.master);
  const blocked = [
    'conv.chat', 'lst.edit', 'dsp.pause', 'dsp.end', 'dsp.report', 'dsp.recipients.view',
    'flow.view_global', 'flow.edit', 'flow.assign', 'flow.move', 'flow.close', 'flow.task.assign', 'flow.value.view',
    'products.discount.approve',
  ];
  for (const permission of blocked) assert.ok(!master.me.permissions.includes(permission), `${permission} leaked as effective`);

  const catalog = await call('GET', '/api/access/catalog', { cookie: master.cookie });
  assert.equal(catalog.status, 200);
  for (const permission of blocked) {
    const entry = catalog.data.permissions.find((item) => item.key === permission);
    assert.equal(entry?.grantable, false, `${permission} must be unavailable`);
    assert.ok(entry?.availabilityNote, `${permission} needs an explanation`);
  }
  const masterOnly = catalog.data.permissions.find((item) => item.key === 'products.delete');
  assert.equal(masterOnly?.masterOnly, true);
  assert.match(masterOnly?.availabilityNote ?? '', /restrita ao perfil Master/);
  const id = '00000000-0000-4000-8000-000000000001';

  const delegatedDelete = await call('POST', '/api/access/profiles', {
    cookie: master.cookie,
    body: { name: `Sem delegação de exclusão ${Date.now()}`, conversationView: 'none', contactView: 'none', active: true, permissions: ['products.delete'] },
  });
  assert.equal(delegatedDelete.status, 400, delegatedDelete.raw);
  assert.equal(delegatedDelete.data?.error?.code, 'permission_master_only');

  // Simula um grant histórico e prova /api/me e runtime fail-closed; restaura exatamente o estado anterior.
  const agent = await login(ORG_A, EMAIL.agenteA);
  const profileId = agent.me.user.profile.id;
  const hadLegacyGrant = sql(`SELECT count(*) FROM public.access_profile_permissions WHERE profile_id=${q(profileId)} AND permission='products.delete'`);
  try {
    sql(`INSERT INTO public.access_profile_permissions(organization_id,profile_id,permission) VALUES(${q(agent.me.org.id)},${q(profileId)},'products.delete') ON CONFLICT DO NOTHING`);
    const withLegacyGrant = await login(ORG_A, EMAIL.agenteA);
    assert.ok(!withLegacyGrant.me.permissions.includes('products.delete'), 'grant legado não deve aparecer como efetivo em /api/me');
    const denied = await call('DELETE', `/api/products/${id}`, { cookie: withLegacyGrant.cookie });
    assert.equal(denied.status, 403, denied.raw);
    assert.equal(denied.data?.error?.code, 'permission_master_only');
  } finally {
    if (hadLegacyGrant === '0') sql(`DELETE FROM public.access_profile_permissions WHERE profile_id=${q(profileId)} AND permission='products.delete'`);
  }
  assert.equal(sql(`SELECT count(*) FROM public.access_profile_permissions WHERE profile_id=${q(profileId)} AND permission='products.delete'`), hadLegacyGrant);

  for (const [method, path, body] of [
    ['GET', '/api/chat/participants'],
    ['GET', '/api/dsp/metrics/by-channel'],
    ['GET', `/api/dsp/campaigns/${id}/recipients`],
    ['POST', `/api/dsp/campaigns/${id}/pause`, {}],
    ['POST', `/api/dsp/campaigns/${id}/end`, {}],
    ['PUT', `/api/lst/lists/${id}`, { revision: 1, name: 'QA' }],
    ['POST', `/api/lst/lists/${id}/duplicate`, {}],
    ['GET', '/api/flows?scope=global'],
    ['PATCH', `/api/flows/${id}`, {}],
    ['PUT', `/api/flows/${id}/assignment`, { responsibleUserId: id }],
    ['POST', `/api/flows/${id}/move`, { stageId: id, expectedVersion: 1 }],
    ['POST', '/api/flows', { valueCents: 1 }],
    ['POST', '/api/flow-tasks', { assigneeUserId: id }],
    ['POST', '/api/products/discount-approvals', { discountPolicyId: id, discountPercent: 20, limitPercent: 10, overrideReason: 'QA sintética' }],
  ]) {
    const response = await call(method, path, { cookie: master.cookie, ...(body ? { body } : {}) });
    assert.equal(response.status, 403, `${method} ${path}: ${response.raw}`);
    assert.equal(response.data?.error?.code, path.includes('scope=global') ? 'forbidden' : 'permission_unavailable');
  }

  const draft = await call('POST', '/api/lst/lists', {
    cookie: master.cookie, body: { name: `Rascunho aprovado QA ${Date.now()}`, channel: 'whatsapp', audience: { statuses: ['Ativo'] } },
  });
  assert.equal(draft.status, 201, draft.raw);
});
