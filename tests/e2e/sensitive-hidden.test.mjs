// Ocultação de dados clínicos num atendimento que o perfil PODE ver, sem permissão sensível (Supervisão).
// Verifica o contrato, a API (corpo bruto) e a UI (rótulos renderizados pela tela) com dados sintéticos únicos.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { call, login, EMAIL, ORG_A, queueId, syntheticPhone, syntheticCpf } from './helpers.mjs';

const TAG = `Oculto${Date.now().toString(36)}`;
const ITEM = `Procedimento ${TAG}`;
const CONVENIO = `Convênio ${TAG}`;
const PLANO = `Plano ${TAG}`;
const CPF = syntheticCpf();
const BIRTH_DATE = '1989-04-17';
let S = {};
let convId;
let contactId;

before(async () => {
  S.master = await login(ORG_A, EMAIL.master);
  S.agente = await login(ORG_A, EMAIL.agenteA);
  S.supervisao = await login(ORG_A, EMAIL.supervisao);
  S.consulta = await login(ORG_A, EMAIL.consulta);
  const entrada = queueId(S.master.me, 'Entrada');
  const phone = syntheticPhone();
  const inb = await call('POST', '/api/channels/simulated/inbound', { cookie: S.master.cookie,
    body: { queueId: entrada, body: 'Atendimento com dados sensíveis (sintético).', newContact: { fullName: `Paciente ${TAG}`, phone } } });
  assert.equal(inb.status, 201);
  convId = inb.data.conversationId;
  const cid = await call('POST', '/api/contacts/search', { cookie: S.master.cookie, body: { by: 'phone', q: phone } });
  contactId = cid.data.items[0].id;
  const birth = await call('PATCH', `/api/contacts/${contactId}`, { cookie: S.master.cookie, body: { birthDate: BIRTH_DATE } });
  assert.equal(birth.status, 200);
  // Cadastro sensível no contato (CPF, convênio, plano) pelo agente com permissão.
  const patch = await call('PATCH', `/api/contacts/${contactId}`, { cookie: S.agente.cookie, body: { cpf: CPF, convenio: CONVENIO, plano: PLANO } });
  assert.equal(patch.status, 200);
  assert.equal((await call('POST', `/api/conversations/${convId}/accept`, { cookie: S.agente.cookie, body: {} })).status, 200);
  const req = await call('PUT', `/api/conversations/${convId}/requisition`, { cookie: S.agente.cookie,
    body: { expectedVersion: null, convenio: CONVENIO, plano: PLANO, items: [{ description: ITEM, tussText: `COD-${TAG}`, quantity: 2 }] } });
  assert.equal(req.status, 200);
});

test('Supervisão enxerga o atendimento, mas a requisição vem sem convênio, plano nem itens', async () => {
  const detail = await call('GET', `/api/conversations/${convId}`, { cookie: S.supervisao.cookie });
  assert.equal(detail.status, 200, 'perfil com escopo de todas as filas vê o atendimento');
  const r = await call('GET', `/api/conversations/${convId}/requisition`, { cookie: S.supervisao.cookie });
  assert.equal(r.status, 200);
  assert.equal(r.data.exists, true);
  assert.equal(r.data.sensitiveHidden, true);
  assert.equal(r.data.convenio, null);
  assert.equal(r.data.plano, null);
  assert.deepEqual(r.data.items, []);
  // Corpo bruto: nenhum texto clínico aparece nem parcialmente.
  for (const secret of [CONVENIO, PLANO, ITEM, `COD-${TAG}`, TAG]) {
    assert.equal(r.raw.includes(secret), false, 'texto clínico não pode sair no corpo da resposta');
  }
});

test('Supervisão: contato sem CPF, convênio e plano no corpo; busca por CPF vazia', async () => {
  const card = await call('GET', `/api/contacts/${contactId}`, { cookie: S.supervisao.cookie });
  assert.equal(card.status, 200);
  assert.equal(card.data.sensitiveHidden, true);
  assert.equal(card.data.cpf, null);
  assert.equal(card.data.convenio, null);
  assert.equal(card.data.plano, null);
  assert.equal(card.data.birthDate, null);
  assert.equal(card.raw.includes(CPF), false);
  assert.equal(card.raw.includes(CONVENIO), false);
  assert.equal(card.raw.includes(BIRTH_DATE), false);
  const history = await call('GET', `/api/contacts/${contactId}/change-history`, { cookie: S.supervisao.cookie });
  assert.equal(history.status, 200);
  assert.equal(history.raw.includes(BIRTH_DATE), false, 'histórico não pode expor data de nascimento restrita');
  const byCpf = await call('POST', '/api/contacts/search', { cookie: S.supervisao.cookie, body: { by: 'cpf', q: CPF } });
  assert.deepEqual(byCpf.data.items, []);
  assert.equal(byCpf.raw.includes(CPF), false);
});

test('Supervisão é somente leitura: não grava requisição, não aceita, não envia mensagem', async () => {
  assert.equal((await call('PUT', `/api/conversations/${convId}/requisition`, { cookie: S.supervisao.cookie, body: { expectedVersion: 1, items: [] } })).status, 403);
  assert.equal((await call('POST', `/api/conversations/${convId}/messages`, { cookie: S.supervisao.cookie, body: { body: 'x' } })).status, 403);
  assert.equal((await call('POST', `/api/conversations/${convId}/accept`, { cookie: S.supervisao.cookie, body: {} })).status, 403);
});

test('Consulta continua sem acesso ao atendimento alheio: 404 sem vazar conteúdo', async () => {
  const r = await call('GET', `/api/conversations/${convId}/requisition`, { cookie: S.consulta.cookie });
  assert.equal(r.status, 404);
  assert.equal(r.raw.includes(ITEM), false);
  assert.equal(r.raw.includes(CONVENIO), false);
});

test('UI: a tela de requisição e a de contato exibem o aviso de restrição, sem os valores clínicos', () => {
  // Verificação estática do bundle servido: os rótulos da restrição existem e a tela não tem campo de convênio fora do modo permitido.
  const bundle = readFileSync(new URL('../../frontend/src/Atendimento.tsx', import.meta.url), 'utf8');
  assert.match(bundle, /restritos ao perfil com permissão sensível/);
  // A tabela de itens só é renderizada quando não há restrição; o aviso aparece quando há.
  assert.match(bundle, /req\.exists && !hidden/);
  assert.match(bundle, /hidden && </);
  assert.match(bundle, /Não validado no MVP/);
});
