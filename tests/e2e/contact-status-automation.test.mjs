// CTT-16: prazo configurável, reativação por inbound e proteção de Perdido/Cancelado.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { call, login, EMAIL, ORG_A, ORG_B, queueId, syntheticPhone } from './helpers.mjs';

test('status automático é configurável por tenant e inbound só reativa Inativo', async () => {
  const master = await login(ORG_A, EMAIL.master);
  const other = await login(ORG_B, EMAIL.qaMaster);
  const consulta = await login(ORG_A, EMAIL.consulta);

  const initial = await call('GET', '/api/settings/contact-status-automation', { cookie: master.cookie });
  assert.equal(initial.status, 200);
  assert.deepEqual(initial.data, { inactivityDays: null });
  assert.equal((await call('GET', '/api/settings/contact-status-automation', { cookie: consulta.cookie })).status, 403);
  assert.equal((await call('PUT', '/api/settings/contact-status-automation', { cookie: consulta.cookie, body: { inactivityDays: 7 } })).status, 403);
  assert.equal((await call('PUT', '/api/settings/contact-status-automation', { cookie: master.cookie, body: { inactivityDays: 0 } })).status, 400);

  const configured = await call('PUT', '/api/settings/contact-status-automation', { cookie: master.cookie, body: { inactivityDays: 2 } });
  assert.equal(configured.status, 200);
  assert.equal(configured.data.inactivityDays, 2);
  assert.deepEqual((await call('GET', '/api/settings/contact-status-automation', { cookie: other.cookie })).data, { inactivityDays: null });

  const phone = syntheticPhone();
  const contact = await call('POST', '/api/contacts', { cookie: master.cookie, body: { fullName: `Contato CTT16 ${phone}`, phone } });
  assert.equal(contact.status, 201);
  const queue = queueId(master.me, 'Entrada');
  assert.ok(queue);
  const inbound = () => call('POST', '/api/channels/simulated/inbound', {
    cookie: master.cookie,
    body: { queueId: queue, body: 'Mensagem sintética para CTT-16.', contactId: contact.data.id },
  });

  const inactive = await call('PATCH', `/api/contacts/${contact.data.id}`, {
    cookie: master.cookie, body: { status: 'Inativo', statusReason: 'Inativação sintética' },
  });
  assert.equal(inactive.status, 200);
  assert.equal((await inbound()).status, 201);
  const reactivated = await call('GET', `/api/contacts/${contact.data.id}`, { cookie: master.cookie });
  assert.equal(reactivated.data.status, 'Ativo');
  const history = await call('GET', `/api/contacts/${contact.data.id}/status-history`, { cookie: master.cookie });
  assert.equal(history.status, 200);
  assert.ok(history.data.items.some((x) => x.previousStatus === 'Inativo' && x.newStatus === 'Ativo'
    && x.reason === 'Conversa iniciada pelo contato' && x.actorName === 'Sistema'));

  for (const terminalStatus of ['Perdido', 'Cancelado']) {
    const changed = await call('PATCH', `/api/contacts/${contact.data.id}`, {
      cookie: master.cookie, body: { status: terminalStatus, statusReason: `Status sintético ${terminalStatus}` },
    });
    assert.equal(changed.status, 200);
    assert.equal((await inbound()).status, 201);
    const unchanged = await call('GET', `/api/contacts/${contact.data.id}`, { cookie: master.cookie });
    assert.equal(unchanged.data.status, terminalStatus);
  }

  const disabled = await call('PUT', '/api/settings/contact-status-automation', { cookie: master.cookie, body: { inactivityDays: null } });
  assert.equal(disabled.status, 200);
  assert.equal(disabled.data.inactivityDays, null);
});
