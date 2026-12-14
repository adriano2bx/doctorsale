// Configurações › Usuários e Acesso (REC §9 item 2; PROP C-01, C-02, C-12, C-14, C-15; PRM-R1, R2, R4).
// Usa só a organização de QA sintética (clinica-qa). Altera o agente de QA e restaura tudo no finally.
// Rodar com --test-concurrency=1: os outros testes usam o mesmo agente de QA.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { call, login, EMAIL, ORG_B, queueId, syntheticPhone } from './helpers.mjs';

const tag = Date.now().toString(36);
const findByName = (list, name) => list.find((x) => x.name === name);

async function listUsers(cookie) {
  return (await call('GET', '/api/access/users', { cookie })).data.items;
}

test('Usuários e Acesso: autorização no servidor, Master fixo, GAP, Equipe (C-14), transferência (C-12) e sessão', async (t) => {
  const master = await login(ORG_B, EMAIL.qaMaster);
  const agent = await login(ORG_B, EMAIL.qa);
  const users0 = await listUsers(master.cookie);
  const masterRow = findByName(users0, 'Coordenação QA');
  const agentRow = findByName(users0, 'Agente QA');
  const profiles0 = (await call('GET', '/api/access/profiles', { cookie: master.cookie })).data.items;
  const masterProfile = profiles0.find((p) => p.isMaster);
  const agentDefaultProfile = agentRow.profile;
  const queueEntrada = queueId(master.me, 'Entrada QA');
  const createdProfiles = [];
  const createdGroups = [];

  // Estado de vínculo do agente de QA: escopo de canal e fila é preservado; só o perfil e os grupos variam.
  const assignAgent = (profileId, groupIds = agentRow.groupIds) => call('PUT', `/api/access/users/${agentRow.id}`, {
    cookie: master.cookie,
    body: { profileId, status: 'ativo', groupIds, channelIds: agentRow.channelIds, queueIds: agentRow.queueIds },
  });

  try {
    await t.test('catálogo: permissão de aprovação sem fluxo é apenas informativa e não pode ser concedida', async () => {
      const catalog = await call('GET', '/api/access/catalog', { cookie: master.cookie });
      assert.equal(catalog.status, 200);
      const permission = catalog.data.permissions.find((entry) => entry.key === 'dsp.approve_volume');
      assert.equal(permission?.grantable, false);
      assert.match(permission?.label ?? '', /➕/);
      const rejected = await call('POST', '/api/access/profiles', {
        cookie: master.cookie,
        body: { name: `Aprovação indisponível ${tag}`, conversationView: 'none', active: true, permissions: ['dsp.approve_volume'] },
      });
      assert.equal(rejected.status, 400);
      assert.equal(rejected.data.error.code, 'permission_unavailable');
    });

    await t.test('sem sessão ou sem access.view: 401 e 403 no servidor, mesmo com a interface oculta', async () => {
      assert.equal((await call('GET', '/api/access/profiles')).status, 401);
      assert.equal((await call('GET', '/api/access/profiles', { cookie: agent.cookie })).status, 403);
      assert.equal((await call('GET', '/api/access/users', { cookie: agent.cookie })).status, 403);
      const denied = await call('PUT', `/api/access/users/${agentRow.id}`, {
        cookie: agent.cookie,
        body: { profileId: masterProfile.id, status: 'ativo', groupIds: [], channelIds: [], queueIds: [] },
      });
      assert.equal(denied.status, 403);
      assert.equal((await call('POST', '/api/access/profiles', { cookie: agent.cookie, body: { name: 'Negado', conversationView: 'none', permissions: [] } })).status, 403);
    });

    await t.test('perfis padrão: nove modelos disponíveis sem permissões implícitas pelo nome', () => {
      assert.deepEqual(profiles0.map((p) => p.name).sort(), [
        'Administrador', 'Agente', 'Agente (consulta)', 'Analista', 'Financeiro', 'Gerente',
        'Master', 'Profissional de agenda', 'Supervisor',
      ].sort());
      const additional = profiles0.filter((p) => ['Administrador', 'Analista', 'Financeiro', 'Gerente', 'Profissional de agenda'].includes(p.name));
      for (const profile of additional) {
        assert.equal(profile.conversationView, 'none', `${profile.name} começa sem visão`);
        assert.deepEqual([...profile.permissions].sort(), profile.name === 'Administrador' ? ['contact.manager.edit'] : [],
          `${profile.name} só recebe os grants explicitamente previstos no perfil padrão`);
      }
      assert.equal(masterProfile.conversationView, 'all');
    });

    await t.test('perfil Master é fixo: não editado nem removido, nem pelo próprio Master', async () => {
      const put = await call('PUT', `/api/access/profiles/${masterProfile.id}`, {
        cookie: master.cookie, body: { name: 'Master', conversationView: 'none', permissions: [], active: true },
      });
      assert.equal(put.status, 409);
      assert.equal(put.data.error.code, 'master_fixed');
      const del = await call('DELETE', `/api/access/profiles/${masterProfile.id}`, { cookie: master.cookie });
      assert.equal(del.status, 409);
      assert.equal(del.data.error.code, 'master_fixed');
    });

    // Perfil de gestão sem ser Master: administra acesso, mas não altera o Master.
    const gestor = await call('POST', '/api/access/profiles', {
      cookie: master.cookie,
      body: { name: `Gestor QA ${tag}`, conversationView: 'scope', active: true, permissions: ['access.view', 'access.manage', 'conv.view', 'contact.read'] },
    });
    assert.equal(gestor.status, 201);
    createdProfiles.push(gestor.data.id);

    const gestorSemConsulta = await call('POST', '/api/access/profiles', {
      cookie: master.cookie,
      body: { name: `Gestor sem consulta QA ${tag}`, conversationView: 'scope', active: true, permissions: ['access.manage'] },
    });
    assert.equal(gestorSemConsulta.status, 201);
    createdProfiles.push(gestorSemConsulta.data.id);

    await t.test('vínculo: a sessão já aberta do agente vê o perfil novo na próxima chamada, sem novo login', async () => {
      assert.equal((await assignAgent(gestor.data.id)).status, 200);
      const me = await call('GET', '/api/me', { cookie: agent.cookie });
      assert.equal(me.status, 200);
      assert.equal(me.data.user.profile.name, `Gestor QA ${tag}`);
      assert.ok(me.data.permissions.includes('access.manage'));
      assert.ok(!me.data.permissions.includes('conv.accept'));
    });

    await t.test('só o Master altera o perfil Master: gestor recebe 403 master_only', async () => {
      const r = await call('PUT', `/api/access/users/${masterRow.id}`, {
        cookie: agent.cookie,
        body: { profileId: gestor.data.id, status: 'ativo', groupIds: [], channelIds: masterRow.channelIds, queueIds: masterRow.queueIds },
      });
      assert.equal(r.status, 403);
      assert.equal(r.data.error.code, 'master_only');
    });

    await t.test('o próprio usuário não se inativa nem perde a gestão de acesso (409 self_lockout)', async () => {
      const r = await call('PUT', `/api/access/users/${agentRow.id}`, {
        cookie: agent.cookie,
        body: { profileId: gestor.data.id, status: 'inativo', groupIds: [], channelIds: agentRow.channelIds, queueIds: agentRow.queueIds },
      });
      assert.equal(r.status, 409);
      assert.equal(r.data.error.code, 'self_lockout');
    });

    await t.test('o próprio usuário não perde access.view mantendo apenas access.manage', async () => {
      const r = await call('PUT', `/api/access/users/${agentRow.id}`, {
        cookie: agent.cookie,
        body: { profileId: gestorSemConsulta.data.id, status: 'ativo', groupIds: [], channelIds: agentRow.channelIds, queueIds: agentRow.queueIds },
      });
      assert.equal(r.status, 409);
      assert.equal(r.data.error.code, 'self_lockout');
      const me = await call('GET', '/api/me', { cookie: agent.cookie });
      assert.ok(me.data.permissions.includes('access.view'));
      assert.ok(me.data.permissions.includes('access.manage'));
    });

    // C-14: visão "Do meu grupo" depende de grupo marcado como Equipe.
    const visaoGrupo = await call('POST', '/api/access/profiles', {
      cookie: master.cookie,
      body: { name: `Visão grupo QA ${tag}`, conversationView: 'group', active: true,
        permissions: ['conv.view', 'conv.accept', 'conv.message', 'conv.close', 'contact.read'] },
    });
    assert.equal(visaoGrupo.status, 201);
    createdProfiles.push(visaoGrupo.data.id);
    assert.equal((await assignAgent(visaoGrupo.data.id)).status, 200);

    const inbound = await call('POST', '/api/channels/simulated/inbound', {
      cookie: master.cookie,
      body: { queueId: queueEntrada, body: 'Mensagem sintética de grupo', newContact: { fullName: `Grupo Sintético ${tag}`, phone: syntheticPhone() } },
    });
    assert.equal(inbound.status, 201);
    const convId = inbound.data.conversationId;
    assert.equal((await call('POST', `/api/conversations/${convId}/accept`, { cookie: master.cookie, body: {} })).status, 200);

    await t.test('Do meu grupo (C-14): sem grupo Equipe em comum, a conversa de outro agente não aparece (404)', async () => {
      assert.equal((await call('GET', `/api/conversations/${convId}`, { cookie: agent.cookie })).status, 404);
    });

    const equipe = await call('POST', '/api/access/groups', {
      cookie: master.cookie,
      body: { name: `Equipe QA ${tag}`, isEquipe: true, active: true, memberIds: [masterRow.id, agentRow.id], channelIds: [], queueIds: [] },
    });
    assert.equal(equipe.status, 201);
    createdGroups.push(equipe.data.id);

    await t.test('prévia PERM-05 usa o acesso efetivo sem trocar sessão nem abrir conteúdo', async () => {
      const withSensitive = await call('POST', '/api/access/profiles', {
        cookie: master.cookie,
        body: { name: `Prévia sensível QA ${tag}`, conversationView: 'group', contactView: 'all', active: true,
          permissions: ['conv.view', 'contact.read', 'contact.sensitive.read'] },
      });
      assert.equal(withSensitive.status, 201);
      createdProfiles.push(withSensitive.data.id);
      assert.equal((await assignAgent(withSensitive.data.id, [equipe.data.id])).status, 200);

      const allowed = await call('GET', `/api/access/users/${agentRow.id}/visibility-preview`, { cookie: master.cookie });
      assert.equal(allowed.status, 200);
      assert.equal(allowed.data.effective, true);
      assert.equal(allowed.data.conversations.canView, true);
      assert.equal(allowed.data.conversations.view, 'group');
      assert.ok(allowed.data.conversations.teamGroups.includes(`Equipe QA ${tag}`));
      assert.ok(allowed.data.channels.items.some((c) => c.name === 'Canal simulado QA'));
      assert.ok(allowed.data.queues.items.some((q) => q.name === 'Entrada QA'));
      assert.equal(allowed.data.contacts.canView, true);
      assert.equal(allowed.data.contacts.sensitiveData, true);
      assert.ok(allowed.data.contacts.sensitiveFields.includes('CPF'));
      assert.equal(allowed.data.email.canViewOwnLocalMailbox, true);
      assert.equal(allowed.data.email.canViewOtherUsers, false);
      assert.equal(allowed.data.email.externalChannelConnected, false);
      assert.equal(allowed.data.contentLoaded, false);
      assert.equal('conversationId' in allowed.data, false);

      const withoutSensitive = await call('POST', '/api/access/profiles', {
        cookie: master.cookie,
        body: { name: `Prévia sem dado sensível QA ${tag}`, conversationView: 'group', contactView: 'all', active: true,
          permissions: ['conv.view', 'contact.read'] },
      });
      assert.equal(withoutSensitive.status, 201);
      createdProfiles.push(withoutSensitive.data.id);
      assert.equal((await assignAgent(withoutSensitive.data.id, [equipe.data.id])).status, 200);
      const hidden = await call('GET', `/api/access/users/${agentRow.id}/visibility-preview`, { cookie: master.cookie });
      assert.equal(hidden.status, 200);
      assert.equal(hidden.data.contacts.canView, true);
      assert.equal(hidden.data.contacts.sensitiveData, false);
      assert.deepEqual(hidden.data.contacts.sensitiveFields, []);

      assert.equal((await call('GET', `/api/access/users/${agentRow.id}/visibility-preview`, { cookie: agent.cookie })).status, 403);
      assert.equal((await call('GET', `/api/access/users/99999999-9999-4999-8999-999999999999/visibility-preview`, { cookie: master.cookie })).status, 404);
      assert.equal((await assignAgent(visaoGrupo.data.id, [equipe.data.id])).status, 200);
    });

    await t.test('Do meu grupo (C-14): grupo marcado Equipe com os dois membros libera a visão', async () => {
      assert.equal((await call('GET', `/api/conversations/${convId}`, { cookie: agent.cookie })).status, 200);
    });

    await t.test('grupo sem a marcação Equipe não libera a visão; grupo inativo também não', async () => {
      const semEquipe = await call('PUT', `/api/access/groups/${equipe.data.id}`, {
        cookie: master.cookie,
        body: { name: `Equipe QA ${tag}`, isEquipe: false, active: true, memberIds: [masterRow.id, agentRow.id], channelIds: [], queueIds: [] },
      });
      assert.equal(semEquipe.status, 200);
      assert.equal((await call('GET', `/api/conversations/${convId}`, { cookie: agent.cookie })).status, 404);
      const inativo = await call('PUT', `/api/access/groups/${equipe.data.id}`, {
        cookie: master.cookie,
        body: { name: `Equipe QA ${tag}`, isEquipe: true, active: false, memberIds: [masterRow.id, agentRow.id], channelIds: [], queueIds: [] },
      });
      assert.equal(inativo.status, 200);
      assert.equal((await call('GET', `/api/conversations/${convId}`, { cookie: agent.cookie })).status, 404);
      await call('PUT', `/api/access/groups/${equipe.data.id}`, {
        cookie: master.cookie,
        body: { name: `Equipe QA ${tag}`, isEquipe: true, active: true, memberIds: [masterRow.id, agentRow.id], channelIds: [], queueIds: [] },
      });
    });

    // C-12, decisão A: transferência e perda de visão do remetente, com registro "Transferida por…".
    // Transferência não é concedida ao Master por padrão: a concessão é decisão do cliente (perfil de transferência aqui).
    const transfere = await call('POST', '/api/access/profiles', {
      cookie: master.cookie,
      body: { name: `Transfere QA ${tag}`, conversationView: 'scope', contactView: 'all', active: true,
        permissions: ['conv.view', 'conv.accept', 'conv.message', 'conv.close', 'conv.transfer', 'contact.read'] },
    });
    assert.equal(transfere.status, 201);
    createdProfiles.push(transfere.data.id);
    assert.equal((await assignAgent(transfere.data.id)).status, 200);

    const inbound2 = await call('POST', '/api/channels/simulated/inbound', {
      cookie: master.cookie,
      body: { queueId: queueEntrada, body: 'Transferência sintética', newContact: { fullName: `Transfere Sintético ${tag}`, phone: syntheticPhone() } },
    });
    assert.equal(inbound2.status, 201);
    const tId = inbound2.data.conversationId;
    assert.equal((await call('POST', `/api/conversations/${tId}/accept`, { cookie: agent.cookie, body: {} })).status, 200);

    await t.test('transferência para fila inexistente ou de outro canal é recusada (400); a conversa não muda', async () => {
      const r = await call('POST', `/api/conversations/${tId}/transfer`, { cookie: agent.cookie, body: { to: 'queue', queueId: '00000000-0000-4000-8000-000000000000' } });
      assert.equal(r.status, 400);
      assert.equal((await call('GET', `/api/conversations/${tId}`, { cookie: agent.cookie })).status, 200);
    });

    let contactId;
    await t.test('C-12: o remetente transfere a um agente com acesso; o destino vê, o remetente perde a visão', async () => {
      const tr = await call('POST', `/api/conversations/${tId}/transfer`, { cookie: agent.cookie, body: { to: 'user', userId: masterRow.id } });
      assert.equal(tr.status, 200);
      assert.equal(tr.data.transferredTo, 'user');
      assert.equal(tr.data.status, 'em_atendimento');
      assert.equal((await call('GET', `/api/conversations/${tId}`, { cookie: agent.cookie })).status, 404);
      const destino = await call('GET', `/api/conversations/${tId}`, { cookie: master.cookie });
      assert.equal(destino.status, 200);
      assert.equal(destino.data.assignedToMe, true);
      contactId = destino.data.contact.id;
    });

    await t.test('C-12: histórico do remetente mostra só "Transferida por…", sem protocolo nem fila (PRM-R4)', async () => {
      const h = await call('GET', `/api/contacts/${contactId}/history`, { cookie: agent.cookie });
      assert.equal(h.status, 200);
      assert.ok(!h.data.items.some((i) => i.id === tId));
      const registro = h.data.items.find((i) => i.transferred);
      assert.ok(registro, 'registro de transferência ausente');
      assert.equal(registro.label, 'Transferida por você');
      assert.equal(registro.id, null);
      assert.equal(registro.queueName, null);
    });

    await t.test('Master com conv.transfer (por padrão em 0055): transferência para fila funciona; depois o remetente perde a visão (C-12, PRM-R11)', async () => {
      // Migration 0055 concede conv.transfer ao Master por padrão. Antes disso, retornava 403.
      // C-12 opção A: o remetente perde a visão após qualquer transferência, inclusive para fila (a linha em conversation_hidden vale nos dois ramos).
      const r = await call('POST', `/api/conversations/${tId}/transfer`, { cookie: master.cookie, body: { to: 'queue', queueId: queueEntrada } });
      assert.equal(r.status, 200, `Master com conv.transfer deveria transferir a conversa (recebeu ${r.status})`);
      assert.equal((await call('GET', `/api/conversations/${tId}`, { cookie: master.cookie })).status, 404);
    });

    await t.test('sessão: perfil customizado sem concessão segue fail-closed; a permissão só aparece após concessão explícita', async () => {
      // Perfil customizado criado sem conv.transfer: nenhum grant automático para customizados (0056).
      // A regra de legado (Agente/Supervisão de organização anterior a 0055/0056) é coberta por
      // backend/test/conv-transfer-integration-real-migrations.test.ts, que aplica as migrations reais.
      const nomeSem = `Sem transferência QA ${tag}`;
      const semTransf = await call('POST', '/api/access/profiles', {
        cookie: master.cookie,
        body: { name: nomeSem, conversationView: 'scope', active: true,
          permissions: ['conv.view', 'conv.accept', 'conv.message', 'conv.close', 'contact.read'] },
      });
      assert.equal(semTransf.status, 201);
      createdProfiles.push(semTransf.data.id);
      assert.equal((await assignAgent(semTransf.data.id)).status, 200);
      const me = await call('GET', '/api/me', { cookie: agent.cookie });
      assert.equal(me.data.user.profile.name, nomeSem);
      assert.ok(!me.data.permissions.includes('conv.transfer'), 'perfil customizado sem concessão não deve ter conv.transfer');
      const concedido = await call('PUT', `/api/access/profiles/${semTransf.data.id}`, {
        cookie: master.cookie,
        body: { name: nomeSem, conversationView: 'scope', active: true,
          permissions: ['conv.view', 'conv.accept', 'conv.message', 'conv.close', 'contact.read', 'conv.transfer'] },
      });
      assert.equal(concedido.status, 200);
      const granted = await call('GET', '/api/me', { cookie: agent.cookie });
      assert.ok(granted.data.permissions.includes('conv.transfer'), 'a concessão explícita deve aparecer na sessão existente');
    });
    await t.test('recursos administrativos: canais e filas da organização só para quem tem access.view', async () => {
      assert.equal((await call('GET', '/api/access/resources', { cookie: agent.cookie })).status, 403);
      const r = await call('GET', '/api/access/resources', { cookie: master.cookie });
      assert.equal(r.status, 200);
      assert.ok(r.data.channels.some((c) => c.name === 'Canal simulado QA'));
      assert.ok(r.data.queues.some((q) => q.name === 'Entrada QA'));
    });

    await t.test('destinos de transferência: quem tem conv.transfer e visão recebe a lista; sem conv.transfer recebe 403', async () => {
      // Conversa própria desta etapa: tId já saiu da visão do Master e do Agente (C-12), então não serve de base.
      const inbound3 = await call('POST', '/api/channels/simulated/inbound', {
        cookie: master.cookie,
        body: { queueId: queueEntrada, body: 'Destinos sintéticos', newContact: { fullName: `Destinos Sintético ${tag}`, phone: syntheticPhone() } },
      });
      assert.equal(inbound3.status, 201);
      const dId = inbound3.data.conversationId;
      assert.equal((await call('POST', `/api/conversations/${dId}/accept`, { cookie: agent.cookie, body: {} })).status, 200);
      // Positivo: o Agente está no perfil de teste com conv.transfer explícito; o Master tem visão total.
      assert.equal((await call('GET', `/api/conversations/${dId}/transfer-targets`, { cookie: agent.cookie })).status, 200);
      assert.equal((await call('GET', `/api/conversations/${dId}/transfer-targets`, { cookie: master.cookie })).status, 200);
      // Negativo: mesmo usuário de QA, com o perfil "Agente (consulta)" (sem conv.transfer), recebe 403.
      // Usa o perfil da própria organização de QA; o usuário de consulta do seed pertence a outra org (clinica-demo).
      const consultaProfile = profiles0.find((p) => p.name === 'Agente (consulta)');
      assert.equal((await assignAgent(consultaProfile.id)).status, 200);
      assert.equal((await call('GET', `/api/conversations/${dId}/transfer-targets`, { cookie: agent.cookie })).status, 403);
      assert.equal((await assignAgent(agentDefaultProfile.id)).status, 200);
    });

  } finally {
    // Restaura o agente de QA e remove o que foi criado neste teste (perfis sem uso; grupos ficam inativos e sem membros).
    await assignAgent(agentDefaultProfile.id, []).catch(() => undefined);
    for (const gid of createdGroups) {
      await call('PUT', `/api/access/groups/${gid}`, {
        cookie: master.cookie,
        body: { name: `Equipe QA ${tag}`, isEquipe: false, active: false, memberIds: [], channelIds: [], queueIds: [] },
      });
    }
    for (const pid of createdProfiles) {
      await call('DELETE', `/api/access/profiles/${pid}`, { cookie: master.cookie });
    }
  }
});
