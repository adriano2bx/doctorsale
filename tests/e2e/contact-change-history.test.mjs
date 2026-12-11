// CTT-26 · Histórico de alterações do contato: GET /api/contacts/:id/change-history.
// Contrato (docs/contracts/MVP-LOCAL-HTTP.md): {items:[{fields:string[],actorName,createdAt}]}, só nomes de campos,
// sem valores anteriores/novos; eventos só para alterações efetivas via PATCH; campos sensíveis (cpf, convenio, plano,
// sex, observations) exigem contact.sensitive.read; eventos que só contêm campos sensíveis são omitidos; tenant-scoped (404);
// até 100 itens, mais recentes primeiro.
//
// Execução (após API QA pronta, sem subir containers por este teste):
//   node --test --test-concurrency=1 tests/e2e/contact-change-history.test.mjs
//
// Dados: somente identidades sintéticas do seed (helpers.mjs) e valores sintéticos únicos por execução.
// Cada teste cria o próprio contato, então nenhum depende da ordem ou do estado de outras specs.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { call, login, EMAIL, ORG_A, ORG_B, syntheticPhone, syntheticCpf } from './helpers.mjs';

const TAG = `Hist${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
const SENSITIVE_FIELDS = ['cpf', 'convenio', 'plano', 'sex', 'observations'];
const S = {};

before(async () => {
  S.master = await login(ORG_A, EMAIL.master);
  S.agente = await login(ORG_A, EMAIL.agenteA);
  S.supervisao = await login(ORG_A, EMAIL.supervisao);
  S.qaMaster = await login(ORG_B, EMAIL.qaMaster);
});

async function createContact(label, cookie = S.master.cookie) {
  const r = await call('POST', '/api/contacts', {
    cookie,
    body: { fullName: `Histórico ${label} ${TAG}`, phone: syntheticPhone() },
  });
  assert.equal(r.status, 201, r.raw);
  return r.data.id;
}

const patch = (cookie, id, body) => call('PATCH', `/api/contacts/${id}`, { cookie, body });
const history = (cookie, id) => call('GET', `/api/contacts/${id}/change-history`, { cookie });

test('alteração efetiva registra somente nomes de campos, ator e horário', async () => {
  const id = await createContact('ator');
  const t0 = Date.now();
  const r = await patch(S.agente.cookie, id, { fullName: `Histórico ator editado ${TAG}` });
  assert.equal(r.status, 200, r.raw);
  const h = await history(S.master.cookie, id);
  assert.equal(h.status, 200, h.raw);
  assert.equal(h.data.items.length, 1, 'uma alteração efetiva deve gerar exatamente um evento');
  const [ev] = h.data.items;
  assert.deepEqual(Object.keys(ev).sort(), ['actorName', 'createdAt', 'fields'], 'formato do evento');
  assert.deepEqual(ev.fields, ['fullName']);
  assert.equal(ev.actorName, S.agente.me.user.name, 'ator deve ser quem fez o PATCH');
  const at = Date.parse(ev.createdAt);
  assert.ok(Number.isFinite(at), 'createdAt deve ser data ISO');
  // Tolerância de 5 s para diferença de relógio entre banco e host de teste.
  assert.ok(at >= t0 - 5000 && at <= Date.now() + 5000, 'horário deve cair na janela da requisição');
});

test('PATCH sem alteração efetiva não gera evento', async () => {
  const id = await createContact('sem-mudanca');
  const nome = `Histórico sem mudança ${TAG}`;
  assert.equal((await patch(S.master.cookie, id, { fullName: nome })).status, 200);
  assert.equal((await history(S.master.cookie, id)).data.items.length, 1);
  // Mesmo valor enviado de novo: não é alteração efetiva.
  assert.equal((await patch(S.master.cookie, id, { fullName: nome })).status, 200);
  const depois = await history(S.master.cookie, id);
  assert.equal(depois.data.items.length, 1, 'regravar o mesmo valor não pode criar evento');
});

test('criação de contato não gera evento de histórico de alterações', async () => {
  const id = await createContact('criacao');
  const h = await history(S.master.cookie, id);
  assert.equal(h.status, 200, h.raw);
  assert.deepEqual(h.data.items, []);
});

test('resposta não traz valores anteriores nem novos, nem para quem tem contact.sensitive.read', async () => {
  const id = await createContact('sem-valores');
  const novoNome = `Nome sintético novo ${TAG}`;
  const cpf = syntheticCpf();
  const obs = `Observação sintética ${TAG}`;
  assert.equal((await patch(S.master.cookie, id, { fullName: novoNome, cpf, observations: obs })).status, 200);
  for (const cookie of [S.master.cookie, S.agente.cookie]) {
    const h = await history(cookie, id);
    assert.equal(h.status, 200, h.raw);
    // O TAG está em todo valor sintético e em nenhum nome de campo ou ator: se aparecer, um valor vazou.
    assert.equal(h.raw.includes(TAG), false, 'nenhum valor pode aparecer no corpo bruto');
    assert.equal(h.raw.includes(cpf), false, 'CPF não pode aparecer no corpo bruto');
    for (const ev of h.data.items) {
      assert.ok(Array.isArray(ev.fields) && ev.fields.every((f) => typeof f === 'string'), 'fields deve ser string[]');
    }
  }
});

test('sem contact.sensitive.read: chaves sensíveis somem e evento só sensível é omitido', async () => {
  const id = await createContact('sensivel');
  const nome = `Histórico público ${TAG}`;
  assert.equal((await patch(S.master.cookie, id, { fullName: nome })).status, 200);            // evento 1: fullName
  assert.equal((await patch(S.master.cookie, id, { cpf: syntheticCpf() })).status, 200);      // evento 2: só CPF
  assert.equal((await patch(S.master.cookie, id, { fullName: `${nome} 2`, observations: `Obs ${TAG}` })).status, 200); // evento 3

  const master = await history(S.master.cookie, id);
  assert.equal(master.status, 200, master.raw);
  assert.deepEqual(
    master.data.items.map((i) => [...i.fields].sort()),
    [['fullName', 'observations'], ['cpf'], ['fullName']],
    'com permissão sensível, todos os eventos e campos aparecem (mais recentes primeiro)',
  );

  const sup = await history(S.supervisao.cookie, id);
  assert.equal(sup.status, 200, sup.raw);
  assert.deepEqual(
    sup.data.items.map((i) => i.fields),
    [['fullName'], ['fullName']],
    'sem permissão sensível, o evento só-CPF some e o evento misto mostra apenas fullName',
  );
  const flat = sup.data.items.flatMap((i) => i.fields);
  for (const f of SENSITIVE_FIELDS) assert.equal(flat.includes(f), false, `campo sensível ${f} não pode aparecer`);
  assert.equal(sup.raw.includes(`Obs ${TAG}`), false);
});

test('cada campo sensível, isolado, aparece só para quem tem contact.sensitive.read', async () => {
  const id = await createContact('campos-sensiveis');
  const valores = {
    cpf: syntheticCpf(),
    convenio: `Convênio sintético ${TAG}`,
    plano: `Plano sintético ${TAG}`,
    sex: `Sexo sintético ${TAG}`,
    observations: `Observação sintética ${TAG}`,
  };
  for (const campo of SENSITIVE_FIELDS) {
    const r = await patch(S.master.cookie, id, { [campo]: valores[campo] });
    assert.equal(r.status, 200, `${campo}: ${r.raw}`);
  }
  const master = await history(S.master.cookie, id);
  assert.equal(master.status, 200, master.raw);
  assert.deepEqual(master.data.items.map((i) => i.fields), SENSITIVE_FIELDS.slice().reverse().map((f) => [f]));

  const agente = await history(S.agente.cookie, id);
  assert.deepEqual(agente.data.items.map((i) => i.fields), SENSITIVE_FIELDS.slice().reverse().map((f) => [f]),
    'agente com contact.sensitive.read vê todos os campos sensíveis');

  const sup = await history(S.supervisao.cookie, id);
  assert.equal(sup.status, 200, sup.raw);
  assert.deepEqual(sup.data.items, [], 'Supervisão não vê eventos que só contêm campos sensíveis');
  for (const v of Object.values(valores)) assert.equal(sup.raw.includes(v), false);
});

test('perfil sem escrita não altera o contato e não gera evento', async () => {
  const id = await createContact('somente-leitura');
  const r = await patch(S.supervisao.cookie, id, { fullName: `Tentativa ${TAG}` });
  assert.equal(r.status, 403, r.raw);
  const h = await history(S.master.cookie, id);
  assert.equal(h.data.items.length, 0, 'PATCH negado não pode gerar evento');
});

test('permissão contact.read basta para ler o histórico; sem sessão retorna 401', async () => {
  const id = await createContact('leitura');
  assert.equal((await history(S.supervisao.cookie, id)).status, 200);
  const semSessao = await call('GET', `/api/contacts/${id}/change-history`);
  assert.equal(semSessao.status, 401, semSessao.raw);
  assert.equal(semSessao.data?.error?.code, 'unauthenticated');
});

test('tenant isolation: contato de outra organização ou inexistente responde 404 idêntico', async () => {
  const idA = await createContact('tenant-a');
  assert.equal((await patch(S.master.cookie, idA, { fullName: `Tenant A editado ${TAG}` })).status, 200);
  const idB = await createContact('tenant-b', S.qaMaster.cookie);

  const cruzadoA = await history(S.qaMaster.cookie, idA);
  const cruzadoB = await history(S.master.cookie, idB);
  const inexistente = await history(S.master.cookie, randomUUID());

  for (const [nome, r] of [['outro tenant (A visto por B)', cruzadoA], ['outro tenant (B visto por A)', cruzadoB], ['inexistente', inexistente]]) {
    assert.equal(r.status, 404, `${nome}: ${r.raw}`);
    assert.equal(r.data?.error?.code, 'not_found', nome);
    assert.equal(r.raw.includes(TAG), false, `${nome}: corpo não pode vazar dados do tenant`);
  }
  assert.deepEqual(cruzadoA.data.error, inexistente.data.error, 'erro de outro tenant deve ser idêntico ao de ID inexistente');
});

test('ordenação: mais recente primeiro', async () => {
  const id = await createContact('ordem');
  assert.equal((await patch(S.master.cookie, id, { fullName: `Ordem A ${TAG}` })).status, 200);
  assert.equal((await patch(S.master.cookie, id, { observations: `Ordem obs ${TAG}` })).status, 200);
  assert.equal((await patch(S.master.cookie, id, { fullName: `Ordem B ${TAG}` })).status, 200);
  const h = await history(S.master.cookie, id);
  assert.equal(h.status, 200, h.raw);
  assert.deepEqual(h.data.items.map((i) => i.fields), [['fullName'], ['observations'], ['fullName']]);
  const datas = h.data.items.map((i) => Date.parse(i.createdAt));
  for (let i = 1; i < datas.length; i++) assert.ok(datas[i - 1] >= datas[i], 'createdAt deve ser não crescente');
});

test('limite: no máximo 100 eventos, os 100 mais recentes', async () => {
  const id = await createContact('limite');
  // Nomes alternados garantem alteração efetiva em cada PATCH: 101 eventos ao todo.
  for (let i = 0; i < 101; i++) {
    const r = await patch(S.master.cookie, id, { fullName: `Limite ${i % 2 ? 'par' : 'impar'} ${TAG}` });
    assert.equal(r.status, 200, `PATCH ${i}: ${r.raw}`);
  }
  const h = await history(S.master.cookie, id);
  assert.equal(h.status, 200, h.raw);
  assert.equal(h.data.items.length, 100, 'o histórico retorna no máximo 100 itens');
  const datas = h.data.items.map((i) => Date.parse(i.createdAt));
  for (let i = 1; i < datas.length; i++) assert.ok(datas[i - 1] >= datas[i], 'createdAt deve ser não crescente');
});
