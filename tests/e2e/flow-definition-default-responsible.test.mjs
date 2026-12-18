// FLW-19: responsável padrão de modelos de processo. Usa somente tenants e dados sintéticos de QA.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { login, call, EMAIL, ORG_A, ORG_B } from './helpers.mjs';

const BASE = process.env.BASE_URL;
if (!BASE) throw new Error('BASE_URL obrigatório');
const DB = process.env.DOCTORSALE_E2E_DB_CONTAINER;
if (!DB) throw new Error('DOCTORSALE_E2E_DB_CONTAINER obrigatório');
const sql = (query) => execFileSync('docker', ['exec', '-i', DB, 'psql', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres', '-d', 'doctorsale', '-tAc', query], { encoding: 'utf8' }).trim();
let master;
let otherMaster;
let defaultUserId;
let definitionId;
let opportunityDefinitionId;

before(async () => {
  master = await login(ORG_A, EMAIL.master);
  otherMaster = await login(ORG_B, EMAIL.qaMaster);
  const options = await call('GET', '/api/contact-assignment-options', { cookie: master.cookie });
  assert.equal(options.status, 200, options.raw);
  defaultUserId = options.data.items.find((u) => u.id !== master.me.user.id)?.id;
  assert.ok(defaultUserId, 'fixture sintética tem outro usuário ativo na organização');
});

async function makeProcess(name) {
  const created = await call('POST', '/api/flow-definitions', {
    cookie: master.cookie, body: { kind: 'process', name },
  });
  assert.equal(created.status, 201, created.raw);
  for (const stage of [
    { name: 'Etapa inicial', percent: 0, role: 'open' },
    { name: 'Finalizado', percent: 100, role: 'finished' },
    { name: 'Perdido', percent: 100, role: 'lost' },
    { name: 'Cancelado', percent: 100, role: 'cancelled' },
  ]) {
    const r = await call('POST', `/api/flow-definitions/${created.data.id}/stages`, { cookie: master.cookie, body: stage });
    assert.equal(r.status, 201, r.raw);
  }
  const activated = await call('PATCH', `/api/flow-definitions/${created.data.id}`, { cookie: master.cookie, body: { active: true } });
  assert.equal(activated.status, 200, activated.raw);
  return created.data.id;
}

test('modelo de processo configura responsável padrão tenant-scoped e usa somente em novos flows', async () => {
  const suffix = Date.now().toString(36);
  definitionId = await makeProcess(`Processo padrão ${suffix}`);
  const opportunity = await call('POST', '/api/flow-definitions', {
    cookie: master.cookie, body: { kind: 'opportunity', name: `Oportunidade padrão ${suffix}` },
  });
  assert.equal(opportunity.status, 201, opportunity.raw);
  opportunityDefinitionId = opportunity.data.id;

  const initial = await call('GET', '/api/flows/config', { cookie: master.cookie });
  assert.equal(initial.status, 200, initial.raw);
  assert.equal(initial.data.definitions.find((d) => d.id === definitionId).defaultResponsibleUserId, null);

  const foreign = await call('PATCH', `/api/flow-definitions/${definitionId}`, {
    cookie: master.cookie, body: { defaultResponsibleUserId: otherMaster.me.user.id },
  });
  assert.equal(foreign.status, 400, foreign.raw);
  const wrongKind = await call('PATCH', `/api/flow-definitions/${opportunityDefinitionId}`, {
    cookie: master.cookie, body: { defaultResponsibleUserId: defaultUserId },
  });
  assert.equal(wrongKind.status, 400, wrongKind.raw);

  const configured = await call('PATCH', `/api/flow-definitions/${definitionId}`, {
    cookie: master.cookie, body: { defaultResponsibleUserId: defaultUserId },
  });
  assert.equal(configured.status, 200, configured.raw);
  assert.equal(configured.data.defaultResponsibleUserId, defaultUserId);
  const snapshot = await call('GET', '/api/flows/config', { cookie: master.cookie });
  const definition = snapshot.data.definitions.find((d) => d.id === definitionId);
  assert.equal(definition.defaultResponsibleUserId, defaultUserId);
  assert.ok(definition.defaultResponsibleName);

  const inherited = await call('POST', '/api/flows', {
    cookie: master.cookie,
    body: { kind: 'process', definitionId, title: `Flow herda padrão ${suffix}` },
  });
  assert.equal(inherited.status, 403, inherited.raw);
  assert.equal(inherited.data.error.code, 'permission_unavailable');
  assert.equal(sql(`SELECT count(*) FROM public.flows WHERE definition_id='${definitionId}' AND title='Flow herda padrão ${suffix}'`), '0',
    'atribuição herdada negada não pode persistir um Flow invisível');

  const override = await call('POST', '/api/flows', {
    cookie: master.cookie,
    body: { kind: 'process', definitionId, title: `Flow override explícito ${suffix}`, responsibleUserId: master.me.user.id },
  });
  assert.equal(override.status, 201, override.raw);
  assert.equal(override.data.responsible.userId, master.me.user.id,
    'o ator pode optar por ser responsável, mesmo quando o modelo sugere outro usuário');

  const cleared = await call('PATCH', `/api/flow-definitions/${definitionId}`, {
    cookie: master.cookie, body: { defaultResponsibleUserId: null },
  });
  assert.equal(cleared.status, 200, cleared.raw);
  assert.equal(cleared.data.defaultResponsibleUserId, null);
  const afterClear = await call('POST', '/api/flows', {
    cookie: master.cookie,
    body: { kind: 'process', definitionId, title: `Flow após limpar padrão ${suffix}` },
  });
  assert.equal(afterClear.status, 201, afterClear.raw);
  assert.equal(afterClear.data.responsible.userId, master.me.user.id);
  assert.equal(sql(`SELECT responsible_user_id FROM public.flows WHERE definition_id='${definitionId}' AND title='Flow após limpar padrão ${suffix}'`), master.me.user.id,
    'sem responsável padrão, o Flow criado permanece com o ator');

  const crossTenant = await call('PATCH', `/api/flow-definitions/${definitionId}`, {
    cookie: otherMaster.cookie, body: { defaultResponsibleUserId: null },
  });
  assert.equal(crossTenant.status, 404, crossTenant.raw);
});
