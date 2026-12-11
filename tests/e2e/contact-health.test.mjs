// CTT-10: sexo protegido e idade derivada da data de nascimento em Saúde.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { call, login, EMAIL, ORG_A, ORG_B, syntheticPhone } from './helpers.mjs';

test('CTT-10 persiste sexo, calcula idade e respeita a permissão de dado sensível', async () => {
  const master = await login(ORG_A, EMAIL.master);
  const consulta = await login(ORG_A, EMAIL.consulta);
  const created = await call('POST', '/api/contacts', { cookie: master.cookie, body: {
    fullName: `Contato Saúde QA ${Date.now()}`, phone: syntheticPhone(), birthDate: '2000-02-29', sex: 'Feminino',
  } });
  assert.equal(created.status, 201, created.raw);
  assert.equal(created.data.health.sex, 'Feminino');
  assert.ok(Number.isInteger(created.data.health.age));
  assert.ok(created.data.health.age >= new Date().getUTCFullYear() - 2001);
  assert.ok(created.data.health.age <= new Date().getUTCFullYear() - 2000);
  assert.equal(Object.hasOwn(created.data, 'sex'), false);

  const hidden = await call('GET', `/api/contacts/${created.data.id}`, { cookie: consulta.cookie });
  assert.equal(hidden.status, 200, hidden.raw);
  assert.equal(hidden.data.health, null);
  assert.equal(hidden.data.sensitiveHidden, true);

  const changed = await call('PATCH', `/api/contacts/${created.data.id}`, { cookie: master.cookie, body: { sex: 'Não informado' } });
  assert.equal(changed.status, 200, changed.raw);
  assert.equal(changed.data.health.sex, 'Não informado');
  assert.equal(Number.isInteger(changed.data.health.age), true);

  const cleared = await call('PATCH', `/api/contacts/${created.data.id}`, { cookie: master.cookie, body: { sex: null } });
  assert.equal(cleared.status, 200, cleared.raw);
  assert.equal(cleared.data.health.sex, null);
  assert.equal(cleared.data.health.age, changed.data.health.age);

  const tooLong = await call('PATCH', `/api/contacts/${created.data.id}`, { cookie: master.cookie, body: { sex: 'x'.repeat(81) } });
  assert.equal(tooLong.status, 400, tooLong.raw);
  const forbidden = await call('PATCH', `/api/contacts/${created.data.id}`, { cookie: consulta.cookie, body: { sex: 'Feminino' } });
  assert.equal(forbidden.status, 403, forbidden.raw);
});

const testDbContainer = process.env.DOCTORSALE_TEST_DB_CONTAINER;

function testDatabase() {
  assert.ok(testDbContainer, 'CTT-10 Business exige um Postgres descartável identificado');
  assert.match(testDbContainer, /^doctorsale-test-[a-z0-9-]+$/);
  const [container] = JSON.parse(execFileSync('docker', ['inspect', testDbContainer], { encoding: 'utf8' }));
  assert.equal(container.State?.Running, true);
  assert.equal(container.Config?.Labels?.['com.doctorsale.test'], 'true');
  assert.ok(Object.hasOwn(container.HostConfig?.Tmpfs ?? {}, '/var/lib/postgresql/data'));
  const mounts = container.Mounts ?? [];
  assert.ok(mounts.every((mount) => mount.Type === 'bind' && (mount.Destination === '/run/secrets' || mount.Destination.startsWith('/run/secrets/')) && mount.RW === false));
  return testDbContainer;
}

function setBusinessType(container, type) {
  execFileSync('docker', ['exec', '-i', container, 'psql', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres', '-d', 'doctorsale', '-c',
    `UPDATE public.organizations SET org_type = '${type}' WHERE slug = 'clinica-qa'`], { encoding: 'utf8' });
}

test('CTT-10 dados de Saúde não são servidos nem gravados em Negócios', { skip: !testDbContainer }, async () => {
  const container = testDatabase();
  setBusinessType(container, 'negocios');
  try {
    const business = await login(ORG_B, EMAIL.qaMaster);
    assert.equal(business.me.org.orgType, 'negocios');
    const contact = (await call('POST', '/api/contacts/search', { cookie: business.cookie, body: { by: 'name', q: 'Dora' } })).data.items[0];
    assert.ok(contact?.id);
    const card = await call('GET', `/api/contacts/${contact.id}`, { cookie: business.cookie });
    assert.equal(card.status, 200, card.raw);
    assert.equal(card.data.health, null);
    assert.equal(card.data.convenio, null);
    assert.equal(card.data.plano, null);
    const created = await call('POST', '/api/contacts', { cookie: business.cookie, body: {
      fullName: `Contato Saúde em Negócios ${Date.now()}`, phone: syntheticPhone(), sex: 'Feminino',
    } });
    assert.equal(created.status, 400, created.raw);
    const updated = await call('PATCH', `/api/contacts/${contact.id}`, { cookie: business.cookie, body: { sex: 'Feminino' } });
    assert.equal(updated.status, 400, updated.raw);
  } finally {
    setBusinessType(container, 'saude');
  }
});
