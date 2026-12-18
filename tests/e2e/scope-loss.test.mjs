import { randomUUID } from 'node:crypto';
// Perda de escopo com conversa atribuída: só roda com um container descartável explicitamente identificado.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { call, login, EMAIL, ORG_A, queueId, syntheticPhone } from './helpers.mjs';

const testDbContainer = process.env.DOCTORSALE_TEST_DB_CONTAINER;

function verifyDisposableTestDb() {
  assert.ok(testDbContainer, 'defina DOCTORSALE_TEST_DB_CONTAINER para um Postgres de teste descartável');
  assert.match(testDbContainer, /^doctorsale-test-[a-z0-9-]+$/, 'o nome do container deve começar com doctorsale-test-');
  assert.ok(process.env.BASE_URL, 'defina BASE_URL explicitamente para a API descartável');
  const baseUrl = new URL(process.env.BASE_URL);
  assert.ok(['127.0.0.1', 'localhost'].includes(baseUrl.hostname), 'o teste só aceita uma API local');
  assert.notEqual(baseUrl.port, '18080', 'a porta 18080 pertence ao Compose principal e não pode ser usada neste teste');
  const [container] = JSON.parse(execFileSync('docker', ['inspect', testDbContainer], { encoding: 'utf8' }));
  assert.equal(container.State?.Running, true, 'o Postgres de teste precisa estar em execução');
  assert.equal(container.Config?.Labels?.['com.doctorsale.test'], 'true', 'o container precisa ter o rótulo com.doctorsale.test=true');
  const mounts = container.Mounts ?? [];
  assert.equal(mounts.some((mount) => mount.Type === 'volume'), false, 'o Postgres de teste não pode usar volumes persistentes');
  assert.equal(Object.hasOwn(container.HostConfig?.Tmpfs ?? {}, '/var/lib/postgresql/data'), true,
    'os dados do Postgres precisam ficar em tmpfs descartável');
  assert.equal(mounts.every((mount) => mount.Type === 'bind' && (mount.Destination === '/run/secrets' || mount.Destination.startsWith('/run/secrets/')) && mount.RW === false), true,
  'só são permitidos tmpfs de dados e secrets em bind mount somente leitura');
  return testDbContainer;
}

function psql(container, sql) {
  return execFileSync('docker', ['exec', '-i', container, 'psql', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres', '-d', 'doctorsale', '-tAc', sql], { encoding: 'utf8' }).trim();
}

test('perder a fila ou o canal remove a conversa atribuída do agente', { skip: !testDbContainer }, async () => {
  const container = verifyDisposableTestDb();
  const master = await login(ORG_A, EMAIL.master);
  const agente = await login(ORG_A, EMAIL.agenteA);
  const entrada = queueId(master.me, 'Entrada');
  const email = EMAIL.agenteA;
  let conversationId;
  try {
    const phone = syntheticPhone();
    const inb = await call('POST', '/api/channels/simulated/inbound', { cookie: master.cookie, body: { queueId: entrada, body: 'Escopo', newContact: { fullName: `Escopo Sintético ${randomUUID()}`, phone } } });
    assert.equal(inb.status, 201, inb.raw);
    conversationId = inb.data.conversationId;
    assert.equal((await call('POST', `/api/conversations/${conversationId}/accept`, { cookie: agente.cookie, body: {} })).status, 200);
    assert.equal((await call('GET', `/api/conversations/${conversationId}`, { cookie: agente.cookie })).status, 200);

    psql(container, `DELETE FROM user_queues USING users u WHERE user_queues.user_id = u.id AND u.email_norm = '${email}'`);
    assert.equal((await call('GET', `/api/conversations/${conversationId}`, { cookie: agente.cookie })).status, 404, 'perda de fila');
    psql(container, `INSERT INTO user_queues (organization_id, user_id, queue_id)
          SELECT u.organization_id, u.id, q.id FROM users u JOIN queues q ON q.organization_id = u.organization_id
          WHERE u.email_norm = '${email}' AND q.name = 'Entrada'`);
    assert.equal((await call('GET', `/api/conversations/${conversationId}`, { cookie: agente.cookie })).status, 200, 'escopo restabelecido');

    psql(container, `DELETE FROM user_channels USING users u WHERE user_channels.user_id = u.id AND u.email_norm = '${email}'`);
    assert.equal((await call('GET', `/api/conversations/${conversationId}`, { cookie: agente.cookie })).status, 404, 'perda de canal');
  } finally {
    psql(container, `INSERT INTO user_channels (organization_id, user_id, channel_id)
          SELECT u.organization_id, u.id, ch.id FROM users u JOIN channels ch ON ch.organization_id = u.organization_id
          WHERE u.email_norm = '${email}' AND ch.name = 'Canal simulado A' ON CONFLICT DO NOTHING`);
    psql(container, `INSERT INTO user_queues (organization_id, user_id, queue_id)
          SELECT u.organization_id, u.id, q.id FROM users u JOIN queues q ON q.organization_id = u.organization_id
          WHERE u.email_norm = '${email}' AND q.name = 'Entrada' ON CONFLICT DO NOTHING`);
    if (conversationId) {
      const current = await call('GET', `/api/conversations/${conversationId}`, { cookie: master.cookie });
      if (current.status === 200 && current.data.status !== 'encerrada') {
        const reasons = await call('GET', '/api/close-reasons', { cookie: master.cookie });
        assert.equal(reasons.status, 200, reasons.raw);
        assert.ok(reasons.data.items.length, 'fixture deve oferecer motivo sintético para encerrar a conversa de QA');
        const closed = await call('POST', `/api/conversations/${conversationId}/close`, { cookie: agente.cookie, body: {
          reasonId: reasons.data.items[0].id, expectedVersion: current.data.version,
        } });
        assert.equal(closed.status, 200, closed.raw);
      }
    }
  }
});
