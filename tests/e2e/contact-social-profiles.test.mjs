// CTT-12 local: links informados manualmente nunca comprovam ativação de canal.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { call, login, EMAIL, ORG_A, ORG_B, syntheticPhone } from './helpers.mjs';

test('links sociais podem ser criados, editados, removidos e permanecem isolados por organização', async () => {
  const master = await login(ORG_A, EMAIL.master);
  const other = await login(ORG_B, EMAIL.qaMaster);
  const phone = syntheticPhone();
  const socialProfiles = {
    whatsapp: 'https://wa.me/5511999999999',
    linkedin: 'https://www.linkedin.com/in/perfil-sintetico',
    facebook: 'https://www.facebook.com/perfil-sintetico',
    instagram: 'https://www.instagram.com/perfil_sintetico',
    telegram: 'https://t.me/perfil_sintetico',
    tiktok: 'https://www.tiktok.com/@perfil_sintetico',
  };
  const created = await call('POST', '/api/contacts', {
    cookie: master.cookie,
    body: { fullName: `QA${phone.slice(-8)} Perfil social`, phone, ...socialProfiles },
  });
  assert.equal(created.status, 201, created.raw);
  assert.deepEqual(created.data.socialProfiles, socialProfiles);
  assert.equal(Object.hasOwn(created.data, 'activeChannels'), false, 'link salvo não pode atestar canal ativo');

  const changed = await call('PATCH', `/api/contacts/${created.data.id}`, {
    cookie: master.cookie,
    body: { instagram: null, telegram: 'https://telegram.me/perfil_sintetico' },
  });
  assert.equal(changed.status, 200, changed.raw);
  assert.equal(changed.data.socialProfiles.instagram, null);
  assert.equal(changed.data.socialProfiles.telegram, 'https://telegram.me/perfil_sintetico');
  assert.equal(changed.data.socialProfiles.linkedin, socialProfiles.linkedin, 'PATCH parcial preserva links não enviados');
  const history = await call('GET', `/api/contacts/${created.data.id}/change-history`, { cookie: master.cookie });
  assert.equal(history.status, 200, history.raw);
  assert.ok(history.data.items[0].fields.includes('social.instagram'));
  assert.ok(history.data.items[0].fields.includes('social.telegram'));
  assert.equal(JSON.stringify(history.data).includes('perfil_sintetico'), false, 'histórico não armazena o valor dos links');

  const invalid = await call('PATCH', `/api/contacts/${created.data.id}`, {
    cookie: master.cookie, body: { instagram: 'https://instagram.com.evil.example/perfil' },
  });
  assert.equal(invalid.status, 400);
  const isolated = await call('GET', `/api/contacts/${created.data.id}`, { cookie: other.cookie });
  assert.equal(isolated.status, 404);
});
