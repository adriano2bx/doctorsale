// CTT-27 · importação/exportação e operação em lote; apenas contatos sintéticos.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { call, login, EMAIL, ORG_A, syntheticPhone } from './helpers.mjs';

test('CTT-27 importa atomicamente, exporta CSV seguro e aplica operação em lote', async () => {
  const master = await login(ORG_A, EMAIL.master);
  const reader = await login(ORG_A, EMAIL.consulta);
  const suffix = `qa${Date.now().toString(36)}`;
  const nameA = `=Contato QA ${suffix} A`;
  const nameB = `Contato QA ${suffix} B`;
  const phoneA = syntheticPhone();
  const phoneB = syntheticPhone();
  const csv = [
    'Nome,Celular,E-mail,Tipo de e-mail',
    `"${nameA}",${phoneA},ctt27-${suffix}-a@example.test,Individual`,
    `"${nameB}",${phoneB},ctt27-${suffix}-b@example.test,Individual`,
  ].join('\r\n');
  const searchByName = async (cookie, name) => call('POST', '/api/contacts/search', {
    cookie, body: { by: 'name', q: name },
  });

  const unauthorizedImport = await call('POST', '/api/contacts/import.csv', {
    cookie: reader.cookie, body: { csv },
  });
  assert.equal(unauthorizedImport.status, 403);
  const unauthorizedExport = await call('POST', '/api/contacts/export.csv', { cookie: reader.cookie, body: {} });
  assert.equal(unauthorizedExport.status, 403);
  const unauthorizedBulk = await call('POST', '/api/contacts/bulk', {
    cookie: reader.cookie, body: { contactIds: [master.me.user.id], action: 'assign_manager', accountManagerId: master.me.user.id },
  });
  assert.equal(unauthorizedBulk.status, 403);

  const invalidAtomic = await call('POST', '/api/contacts/import.csv', {
    cookie: master.cookie,
    body: { csv: `Nome,Celular\r\nContato QA inválido ${suffix},${syntheticPhone()}\r\nContato QA inválido ${suffix} B,123` },
  });
  assert.equal(invalidAtomic.status, 400);
  assert.deepEqual((await searchByName(master.cookie, `Contato QA inválido ${suffix}`)).data.items, []);

  const preview = await call('POST', '/api/contacts/import.csv?preview=true', { cookie: master.cookie, body: { csv } });
  assert.equal(preview.status, 200, preview.raw);
  assert.equal(preview.data.preview, true);
  assert.equal(preview.data.count, 2);
  assert.deepEqual((await searchByName(master.cookie, nameB)).data.items, [], 'prévia não grava contatos');

  const imported = await call('POST', '/api/contacts/import.csv', { cookie: master.cookie, body: { csv } });
  assert.equal(imported.status, 201, imported.raw);
  assert.equal(imported.data.count, 2);
  const duplicate = await call('POST', '/api/contacts/import.csv', { cookie: master.cookie, body: { csv } });
  assert.equal(duplicate.status, 409, duplicate.raw);

  const foundA = await searchByName(master.cookie, nameA);
  const foundB = await searchByName(master.cookie, nameB);
  const db = process.env.DOCTORSALE_E2E_DB_CONTAINER ?? '';
  assert.ok(db, 'defina o container PostgreSQL descartável do Compose QA');
  const sql = (query) => execFileSync('docker', ['exec', '-i', db, 'psql', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres', '-d', process.env.DOCTORSALE_E2E_DB_NAME ?? 'doctorsale', '-tAc', query], { encoding: 'utf8' }).trim();
  assert.equal(foundA.status, 200, foundA.raw);
  assert.equal(foundB.status, 200, foundB.raw);
  assert.equal(foundA.data.items.length, 1);
  assert.equal(foundB.data.items.length, 1);
  assert.equal(foundA.data.items[0].accountManagerName, null, 'a importação por Master com visão all não atribui gerente implicitamente');

  const exportResponse = await fetch(`${process.env.BASE_URL ?? 'http://127.0.0.1:18080'}/api/contacts/export.csv`, {
    method: 'POST',
    headers: { cookie: master.cookie, origin: process.env.BASE_URL ?? 'http://127.0.0.1:18080', 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' },
    body: JSON.stringify({ search: suffix }),
  });
  assert.equal(exportResponse.status, 200);
  assert.match(exportResponse.headers.get('content-type') ?? '', /text\/csv/);
  assert.ok((exportResponse.headers.get('cache-control') ?? '').split(',').map(x => x.trim()).includes('no-store'));
  const exported = await exportResponse.text();
  assert.ok(exported.includes(`"'=Contato QA ${suffix} A"`), 'valor iniciado por fórmula é neutralizado');
  assert.ok(exported.includes(`"${phoneA}"`) && exported.includes(`"${phoneB}"`));
  for (const sensitiveHeader of ['CPF', 'Convênio', 'Nascimento', 'Observação', 'Dados de Saúde']) {
    assert.ok(!exported.includes(sensitiveHeader), `exportação básica não inclui ${sensitiveHeader}`);
  }

  const bulk = await call('POST', '/api/contacts/bulk', {
    cookie: master.cookie,
    body: { contactIds: [foundA.data.items[0].id, foundB.data.items[0].id], action: 'assign_manager', accountManagerId: master.me.user.id },
  });
  assert.equal(bulk.status, 200, bulk.raw);
  assert.equal(bulk.data.count, 2);
  assert.equal((await searchByName(master.cookie, nameA)).data.items[0].accountManagerName, master.me.user.name);
  assert.equal((await call('POST', '/api/contacts/bulk', {
    cookie: master.cookie, body: { contactIds: [foundA.data.items[0].id, foundA.data.items[0].id], action: 'assign_manager', accountManagerId: master.me.user.id },
  })).status, 400, 'seleção duplicada é recusada');

  const ids = [foundA.data.items[0].id, foundB.data.items[0].id];
  const contactTag = await call('POST', '/api/settings/tags', {
    cookie: master.cookie, body: { name: `Contato QA ${suffix}`, type: 'contact', color: '#123456' },
  });
  assert.equal(contactTag.status, 201, contactTag.raw);
  const tagged = await call('POST', '/api/contacts/bulk', {
    cookie: master.cookie, body: { contactIds: ids, action: 'apply_tag', tagId: contactTag.data.id },
  });
  assert.equal(tagged.status, 200, tagged.raw);
  assert.equal(tagged.data.count, 2);
  assert.equal(sql(`SELECT count(*) FROM public.contact_tags WHERE tag_id='${contactTag.data.id}' AND contact_id=ANY(ARRAY['${ids[0]}','${ids[1]}']::uuid[])`), '2');
  for (const id of ids) {
    const cleared = await call('PUT', `/api/contacts/${id}/tags`, { cookie: master.cookie, body: { tagIds: [] } });
    assert.equal(cleared.status, 200, cleared.raw);
  }
  const deactivated = await call('PUT', `/api/settings/tags/${contactTag.data.id}`, {
    cookie: master.cookie, body: { name: contactTag.data.name, color: contactTag.data.color, active: false },
  });
  assert.equal(deactivated.status, 200, deactivated.raw);

  const list = await call('POST', '/api/lst/lists', {
    cookie: master.cookie, body: { name: `Lista QA ${suffix}`, channel: 'whatsapp', audience: { statuses: ['Ativo'] } },
  });
  assert.equal(list.status, 201, list.raw);
  const add = await call('POST', '/api/contacts/bulk', {
    cookie: master.cookie, body: { contactIds: ids, action: 'add_to_list', listId: list.data.id },
  });
  assert.equal(add.status, 403, add.raw);
  assert.equal(add.data.error.code, 'permission_unavailable');
  assert.equal(sql(`SELECT count(*) FROM public.lst_list_contacts WHERE list_id='${list.data.id}'`), '0');
  assert.equal(sql(`SELECT revision FROM public.lst_lists WHERE id='${list.data.id}'`), '1');
  const remove = await call('POST', '/api/contacts/bulk', {
    cookie: master.cookie, body: { contactIds: ids, action: 'remove_from_list', listId: list.data.id },
  });
  assert.equal(remove.status, 403, remove.raw);
  assert.equal(remove.data.error.code, 'permission_unavailable');
  assert.equal(sql(`SELECT count(*) FROM public.lst_list_contacts WHERE list_id='${list.data.id}'`), '0');
  assert.equal(sql(`SELECT revision FROM public.lst_lists WHERE id='${list.data.id}'`), '1');
});
