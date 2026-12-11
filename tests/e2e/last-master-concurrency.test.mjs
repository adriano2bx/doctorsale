// Regressão para REC §9 item 0: nunca deixar a organização sem Master ativo.
// Usa apenas a organização sintética clinica-qa. Rodar com --test-concurrency=1.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { call, login, EMAIL, ORG_B } from './helpers.mjs';

async function users(cookie) {
  return (await call('GET', '/api/access/users', { cookie })).data.items;
}

async function setUser(cookie, user, profileId) {
  return call('PUT', `/api/access/users/${user.id}`, {
    cookie,
    body: {
      profileId,
      status: 'ativo',
      groupIds: user.groupIds,
      channelIds: user.channelIds,
      queueIds: user.queueIds,
    },
  });
}

test('dois Masters não podem se remover simultaneamente', async () => {
  const originalMaster = await login(ORG_B, EMAIL.qaMaster);
  const listed = await users(originalMaster.cookie);
  const masterUser = listed.find((u) => u.name === 'Coordenação QA');
  const agentUser = listed.find((u) => u.name === 'Agente QA');
  assert.ok(masterUser && agentUser);
  const defaultAgentProfileId = agentUser.profile.id;
  const profiles = (await call('GET', '/api/access/profiles', { cookie: originalMaster.cookie })).data.items;
  const masterProfile = profiles.find((p) => p.isMaster);
  assert.ok(masterProfile);

  try {
    const promote = await setUser(originalMaster.cookie, agentUser, masterProfile.id);
    assert.equal(promote.status, 200);
    const secondMaster = await login(ORG_B, EMAIL.qa);

    // As duas sessões autenticam como Master antes de iniciar as atualizações.
    const [removeSecond, removeFirst] = await Promise.all([
      setUser(originalMaster.cookie, agentUser, defaultAgentProfileId),
      setUser(secondMaster.cookie, masterUser, defaultAgentProfileId),
    ]);
    const statuses = [removeSecond.status, removeFirst.status].sort();
    assert.deepEqual(statuses, [200, 409]);
    assert.equal(
      [removeSecond, removeFirst].find((r) => r.status === 409)?.data?.error?.code,
      'last_master',
    );

    const snapshots = await Promise.all([
      call('GET', '/api/access/users', { cookie: originalMaster.cookie }),
      call('GET', '/api/access/users', { cookie: secondMaster.cookie }),
    ]);
    const readable = snapshots.find((r) => r.status === 200);
    assert.ok(readable, 'um Master ativo deve continuar com acesso à lista de usuários');
    const current = readable.data.items;
    assert.ok(current.some((u) => u.profile.isMaster && u.status === 'ativo'));
  } finally {
    // Cleanup sem self_lockout: nunca usa a sessão do próprio alvo para alterar o perfil dele.
    // 1) Com a sessão do Master sobrevivente (Coordenação QA ou Agente QA, o que ainda lê usuários),
    //    promove Coordenação QA a Master, se a corrida a tiver rebaixado.
    // 2) Confirma Coordenação QA como Master ativo com uma sessão nova dela e só então
    //    devolve Agente QA ao perfil original.
    const survivors = [
      await login(ORG_B, EMAIL.qaMaster),
      await login(ORG_B, EMAIL.qa),
    ];
    const snapshots = await Promise.all(
      survivors.map((s) => call('GET', '/api/access/users', { cookie: s.cookie })),
    );
    const readableIndex = snapshots.findIndex((r) => r.status === 200);
    assert.notEqual(readableIndex, -1, 'um Master ativo deve continuar com acesso à lista de usuários');
    const survivorCookie = survivors[readableIndex].cookie;
    const current = snapshots[readableIndex].data.items;
    const coordinator = current.find((u) => u.name === 'Coordenação QA');
    assert.ok(coordinator, 'Coordenação QA deve existir na organização de QA');
    if (!(coordinator.profile.isMaster && coordinator.status === 'ativo')) {
      const promoted = await setUser(survivorCookie, coordinator, masterProfile.id);
      assert.equal(promoted.status, 200, 'restaura Coordenação QA como Master antes de limpar o agente');
    }

    const coordinatorSession = await login(ORG_B, EMAIL.qaMaster);
    const refreshed = await call('GET', '/api/access/users', { cookie: coordinatorSession.cookie });
    assert.equal(refreshed.status, 200, 'Coordenação QA deve conseguir ler a lista após a restauração');
    const coordinatorNow = refreshed.data.items.find((u) => u.name === 'Coordenação QA');
    assert.ok(
      coordinatorNow?.profile.isMaster && coordinatorNow.status === 'ativo',
      'Coordenação QA deve estar como Master ativo antes de restaurar o agente',
    );
    const agent = refreshed.data.items.find((u) => u.name === 'Agente QA');
    assert.ok(agent, 'Agente QA deve existir na organização de QA');
    if (agent.profile.id !== defaultAgentProfileId) {
      const restored = await setUser(coordinatorSession.cookie, agent, defaultAgentProfileId);
      assert.equal(restored.status, 200, 'restaura o perfil original do agente');
    }
  }
});
