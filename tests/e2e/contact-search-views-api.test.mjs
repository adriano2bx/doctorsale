// CTT-01/02: POST /api/contacts/search devolve empresa e convênio somente quando autorizado.
// Saúde + contact.sensitive.read recebe convênio; sem a permissão e em Negócios a chave não entra no JSON.
// Não devolve CPF, e-mail, telefone completo, pause_reason nem identificadores extras.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { call, login, EMAIL, ORG_A, ORG_B } from './helpers.mjs';

const testDbContainer = process.env.DOCTORSALE_TEST_DB_CONTAINER;
const FORBIDDEN_KEYS = ['email', 'cpf', 'phone', 'pauseReason', 'pause_reason', 'phoneDigits', 'cpfDigits', 'organizationId', 'accountManagerId'];

function assertListSafe(item) {
  for (const key of FORBIDDEN_KEYS) assert.equal(Object.hasOwn(item, key), false, `campo ${key} não deve aparecer na lista`);
  assert.match(item.phoneMasked, /\*/, 'celular mascarado');
}

test('busca de contatos: convênio só com Saúde e contact.sensitive.read; empresa sempre que o contato tiver vínculo', async () => {
  const master = await login(ORG_A, EMAIL.master);
  const consulta = await login(ORG_A, EMAIL.consulta);

  const withSensitive = await call('POST', '/api/contacts/search', { cookie: master.cookie, body: { by: 'term', q: 'Ana' } });
  assert.equal(withSensitive.status, 200);
  const ana = withSensitive.data.items.find((x) => x.fullName === 'Ana Sintética');
  assert.ok(ana, 'contato sintético encontrado');
  assertListSafe(ana);
  assert.equal(ana.convenio, 'Convênio Sintético Alfa');
  assert.ok(Object.hasOwn(ana, 'companyName'), 'empresa presente como campo da lista (null quando não há vínculo)');

  const withoutSensitive = await call('POST', '/api/contacts/search', { cookie: consulta.cookie, body: { by: 'term', q: 'Ana' } });
  assert.equal(withoutSensitive.status, 200);
  const anaRestricted = withoutSensitive.data.items.find((x) => x.fullName === 'Ana Sintética');
  assert.ok(anaRestricted);
  assertListSafe(anaRestricted);
  assert.equal(Object.hasOwn(anaRestricted, 'convenio'), false, 'sem contact.sensitive.read a chave convenio não entra no JSON');
  assert.equal(JSON.stringify(withoutSensitive.data).includes('Convênio Sintético Alfa'), false, 'valor de convênio ausente da resposta inteira');
});

// Negócios: exige um Postgres descartável (mesmo padrão de contact-health); sem ele o caso fica marcado como skip.
test('busca de contatos em Negócios nunca devolve convênio', { skip: !testDbContainer }, async () => {
  assert.match(testDbContainer, /^doctorsale-test-[a-z0-9-]+$/);
  const [container] = JSON.parse(execFileSync('docker', ['inspect', testDbContainer], { encoding: 'utf8' }));
  assert.equal(container.Config?.Labels?.['com.doctorsale.test'], 'true');
  const setType = (type) => execFileSync('docker', ['exec', '-i', testDbContainer, 'psql', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres', '-d', 'doctorsale', '-c',
    `UPDATE public.organizations SET org_type = '${type}' WHERE slug = 'clinica-qa'`], { encoding: 'utf8' });
  setType('negocios');
  try {
    const business = await login(ORG_B, EMAIL.qaMaster);
    assert.equal(business.me.org.orgType, 'negocios');
    const res = await call('POST', '/api/contacts/search', { cookie: business.cookie, body: { by: 'term', q: 'Dora' } });
    assert.equal(res.status, 200);
    assert.ok(res.data.items.length > 0);
    for (const item of res.data.items) {
      assertListSafe(item);
      assert.equal(Object.hasOwn(item, 'convenio'), false);
    }
    assert.equal(JSON.stringify(res.data).includes('Convênio QA Sintético'), false);
  } finally {
    setType('saude');
  }
});
