// Configurações › Sobre a Empresa (REC §9 item 1; PROP §2 item 1 ✔; ORG-TIPO; C-07).
// Usa só a organização de QA sintética (clinica-qa). Altera o nome e restaura no finally.
// Unidades e departamentos criados não são excluídos (C-07): ficam inativos no banco de teste descartável.
// Rodar com --test-concurrency=1: o teste de Usuários e Acesso altera o mesmo agente de QA.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { call, login, EMAIL, ORG_A, ORG_B } from './helpers.mjs';

const tag = Date.now().toString(36);
const ORIGINAL_NAME = 'Clínica QA Saúde Sintética';

async function getCompany(cookie) {
  return (await call('GET', '/api/company', { cookie })).data;
}

async function listCatalog(cookie, resource) {
  return (await call('GET', `/api/company/${resource}`, { cookie })).data.items;
}

test('Sobre a Empresa: autorização no servidor, nome, unidades, departamentos, tipo fixo e escopo', async (t) => {
  const master = await login(ORG_B, EMAIL.qaMaster);
  const masterA = await login(ORG_A, EMAIL.master);
  const agent = await login(ORG_B, EMAIL.qa);
  const agentRow = (await call('GET', '/api/access/users', { cookie: master.cookie })).data.items
    .find((u) => u.name === 'Agente QA');
  const createdProfiles = [];
  const createdUnits = [];
  const createdDepartments = [];
  let renamedTo = null;

  try {
    await t.test('sem sessão e sem org.view: 401 e 403 no servidor, mesmo com a interface oculta', async () => {
      assert.equal((await call('GET', '/api/company')).status, 401);
      assert.equal((await call('GET', '/api/company', { cookie: agent.cookie })).status, 403);
      assert.equal((await call('PATCH', '/api/company', { cookie: agent.cookie, body: { name: 'Negado QA' } })).status, 403);
      assert.equal((await call('POST', '/api/company/units', { cookie: agent.cookie, body: { name: `Negada ${tag}` } })).status, 403);
      assert.equal((await call('PUT', '/api/company/departments/00000000-0000-4000-8000-000000000000', {
        cookie: agent.cookie, body: { name: 'Negado QA', active: false },
      })).status, 403);
    });

    await t.test('Master lê dados da empresa; tipo aparece como definido na ativação e não editável', async () => {
      const c = await getCompany(master.cookie);
      assert.equal(c.name, ORIGINAL_NAME);
      assert.equal(c.orgType, 'saude');
      assert.equal(c.orgTypeLabel, 'Saúde');
      assert.equal(c.orgTypeEditable, false);
    });

    await t.test('nome: validação, tipo recusado (ORG-TIPO) e alteração persistida após recarga', async () => {
      const short = await call('PATCH', '/api/company', { cookie: master.cookie, body: { name: 'ab' } });
      assert.equal(short.status, 400);
      assert.equal(short.data.error.code, 'validation_error');

      const locked = await call('PATCH', '/api/company', { cookie: master.cookie, body: { name: 'Nome QA', orgType: 'negocios' } });
      assert.equal(locked.status, 409);
      assert.equal(locked.data.error.code, 'org_type_locked');
      assert.equal((await getCompany(master.cookie)).orgType, 'saude', 'tipo não pode mudar por esta rota');

      renamedTo = `Clínica QA ${tag}`;
      const ok = await call('PATCH', '/api/company', { cookie: master.cookie, body: { name: `  ${renamedTo}  ` } });
      assert.equal(ok.status, 200);
      assert.equal(ok.data.name, renamedTo);
      // Recarga: nova sessão lê o valor gravado no banco.
      const again = await login(ORG_B, EMAIL.qaMaster);
      assert.equal((await getCompany(again.cookie)).name, renamedTo);
    });

    await t.test('unidades: criar, duplicar (sem distinguir maiúsculas), editar, inativar e reativar', async () => {
      const name = `Unidade QA ${tag}`;
      const created = await call('POST', '/api/company/units', { cookie: master.cookie, body: { name } });
      assert.equal(created.status, 201);
      assert.equal(created.data.active, true);
      createdUnits.push(created.data.id);

      const dup = await call('POST', '/api/company/units', { cookie: master.cookie, body: { name: name.toUpperCase() } });
      assert.equal(dup.status, 409);
      assert.equal(dup.data.error.code, 'duplicate_name');

      assert.equal((await call('POST', '/api/company/units', { cookie: master.cookie, body: { name: 'ab' } })).status, 400);

      const row = (await listCatalog(master.cookie, 'units')).find((x) => x.id === created.data.id);
      assert.equal(row?.name, name);

      const renamed = await call('PUT', `/api/company/units/${created.data.id}`, {
        cookie: master.cookie, body: { name: `${name} Norte`, active: true },
      });
      assert.equal(renamed.status, 200);
      assert.equal(renamed.data.name, `${name} Norte`);

      const missingActive = await call('PUT', `/api/company/units/${created.data.id}`, {
        cookie: master.cookie, body: { name: `${name} Norte` },
      });
      assert.equal(missingActive.status, 400);

      const inactive = await call('PUT', `/api/company/units/${created.data.id}`, {
        cookie: master.cookie, body: { name: `${name} Norte`, active: false },
      });
      assert.equal(inactive.status, 200);
      assert.equal(inactive.data.active, false);
      const listed = (await listCatalog(master.cookie, 'units')).find((x) => x.id === created.data.id);
      assert.equal(listed?.active, false, 'inativo continua listado (histórico preservado)');

      const reactivated = await call('PUT', `/api/company/units/${created.data.id}`, {
        cookie: master.cookie, body: { name: `${name} Norte`, active: true },
      });
      assert.equal(reactivated.data.active, true);
    });

    await t.test('departamentos: mesmo ciclo de criação, edição e inativação', async () => {
      const name = `Depto QA ${tag}`;
      const created = await call('POST', '/api/company/departments', { cookie: master.cookie, body: { name } });
      assert.equal(created.status, 201);
      createdDepartments.push(created.data.id);
      const dup = await call('POST', '/api/company/departments', { cookie: master.cookie, body: { name } });
      assert.equal(dup.status, 409);
      const inactive = await call('PUT', `/api/company/departments/${created.data.id}`, {
        cookie: master.cookie, body: { name, active: false },
      });
      assert.equal(inactive.status, 200);
      assert.equal(inactive.data.active, false);
      assert.ok((await listCatalog(master.cookie, 'departments')).some((x) => x.id === created.data.id && !x.active));
    });

    await t.test('escopo de organização: outra organização não vê nem altera unidades ou departamentos desta', async () => {
      const unitId = createdUnits[0];
      const otherList = await listCatalog(masterA.cookie, 'units');
      assert.equal(otherList.some((x) => x.id === unitId), false);
      const cross = await call('PUT', `/api/company/units/${unitId}`, {
        cookie: masterA.cookie, body: { name: 'Invasão QA', active: false },
      });
      assert.equal(cross.status, 404);
      const stillThere = (await listCatalog(master.cookie, 'units')).find((x) => x.id === unitId);
      assert.notEqual(stillThere?.name, 'Invasão QA');
      assert.equal(stillThere?.active, true);
    });

    await t.test('visão sem gestão: perfil com só org.view lê e recebe negação na escrita', async () => {
      const profile = await call('POST', '/api/access/profiles', {
        cookie: master.cookie,
        body: { name: `Somente leitura ${tag}`, conversationView: 'none', permissions: ['org.view'] },
      });
      assert.equal(profile.status, 201);
      createdProfiles.push(profile.data.id);
      const assign = await call('PUT', `/api/access/users/${agentRow.id}`, {
        cookie: master.cookie,
        body: { profileId: profile.data.id, status: 'ativo', groupIds: agentRow.groupIds, channelIds: agentRow.channelIds, queueIds: agentRow.queueIds },
      });
      assert.equal(assign.status, 200);
      try {
        const reader = await login(ORG_B, EMAIL.qa);
        assert.equal((await call('GET', '/api/company', { cookie: reader.cookie })).status, 200);
        assert.equal((await call('GET', '/api/company/units', { cookie: reader.cookie })).status, 200);
        assert.equal((await call('PATCH', '/api/company', { cookie: reader.cookie, body: { name: 'Negado QA' } })).status, 403);
        assert.equal((await call('POST', '/api/company/units', { cookie: reader.cookie, body: { name: `Negada ${tag}` } })).status, 403);
        assert.equal((await call('PUT', `/api/company/units/${createdUnits[0]}`, {
          cookie: reader.cookie, body: { name: 'Negado QA', active: false },
        })).status, 403);
      } finally {
        // Restaura o perfil original do agente de QA.
        await call('PUT', `/api/access/users/${agentRow.id}`, {
          cookie: master.cookie,
          body: { profileId: agentRow.profile.id, status: 'ativo', groupIds: agentRow.groupIds, channelIds: agentRow.channelIds, queueIds: agentRow.queueIds },
        });
      }
    });
  } finally {
    if (renamedTo !== null) {
      const restore = await call('PATCH', '/api/company', { cookie: master.cookie, body: { name: ORIGINAL_NAME } });
      assert.equal(restore.status, 200, 'nome da organização de QA restaurado');
    }
    for (const id of createdUnits) {
      await call('PUT', `/api/company/units/${id}`, { cookie: master.cookie, body: { name: `Unidade QA ${tag} Norte`, active: false } });
    }
    for (const id of createdDepartments) {
      await call('PUT', `/api/company/departments/${id}`, { cookie: master.cookie, body: { name: `Depto QA ${tag}`, active: false } });
    }
    for (const id of createdProfiles) {
      await call('DELETE', `/api/access/profiles/${id}`, { cookie: master.cookie });
    }
  }
});
