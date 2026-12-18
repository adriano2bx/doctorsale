import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, mkdirSync } from 'node:fs';
import { call, login, EMAIL, ORG_A, ORG_B, queueId, syntheticPhone, syntheticCpf } from './helpers.mjs';

const EVIDENCE = process.env.EVIDENCE_DIR ?? '';
let S = {}; // sessões e identificadores da jornada

before(async () => {
  S.master = await login(ORG_A, EMAIL.master);
  S.agenteA = await login(ORG_A, EMAIL.agenteA);
  S.agenteB = await login(ORG_A, EMAIL.agenteB);
  S.semFila = await login(ORG_A, EMAIL.semFila);
  S.consulta = await login(ORG_A, EMAIL.consulta);
  S.qa = await login(ORG_B, EMAIL.qa);
  S.entrada = queueId(S.master.me, 'Entrada');
  S.restrita = queueId(S.master.me, 'Retorno Restrito');
  assert.ok(S.entrada && S.restrita, 'filas do seed presentes');
});

// Rótulo fictício aleatório: nomes com sufixo numérico curto colidem com contatos já criados e disparam similar_contact.
const syntheticLabel = () => Array.from({ length: 8 }, () => 'abcdefghijklmnopqrstuvwxyz'[Math.floor(Math.random() * 26)]).join('');

async function inbound(body, queue = S.entrada, extra = {}) {
  const phone = syntheticPhone();
  const r = await call('POST', '/api/channels/simulated/inbound', {
    cookie: S.master.cookie,
    body: { queueId: queue, body, newContact: { fullName: `Contato Sintético ${syntheticLabel()}`, phone }, ...extra },
  });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  return { ...r.data, phone };
}

test('jornada completa: entrada, aceite, mensagens, requisição, encerramento', async () => {
  const inb = await inbound('Olá, gostaria de informações (sintético).');
  assert.equal(inb.reused, false);
  const list = await call('GET', '/api/conversations?view=entrada', { cookie: S.agenteA.cookie });
  assert.ok(list.data.items.some((i) => i.id === inb.conversationId), 'conversa chega à Entrada da fila do agente');

  const acc = await call('POST', `/api/conversations/${inb.conversationId}/accept`, { cookie: S.agenteA.cookie, body: {} });
  assert.equal(acc.status, 200);
  assert.equal(acc.data.status, 'em_atendimento');

  const msg = await call('POST', `/api/conversations/${inb.conversationId}/messages`, { cookie: S.agenteA.cookie, body: { body: 'Pode me dizer o horário?' } });
  assert.equal(msg.status, 201);
  const reply = await call('POST', `/api/conversations/${inb.conversationId}/simulated-reply`, { cookie: S.agenteA.cookie, body: { body: 'Pela manhã, se possível.' } });
  assert.equal(reply.status, 201);
  const detail = await call('GET', `/api/conversations/${inb.conversationId}`, { cookie: S.agenteA.cookie });
  assert.equal(detail.data.messages.length, 3);

  // Requisição: primeira gravação, versão obsoleta e atualização.
  const items = [{ description: 'Procedimento sintético A', tussText: 'COD-SINT-1', quantity: 1 }];
  const r1 = await call('PUT', `/api/conversations/${inb.conversationId}/requisition`, { cookie: S.agenteA.cookie, body: { expectedVersion: null, convenio: 'Convênio Sintético Teste', plano: 'Plano Teste', items } });
  assert.equal(r1.status, 200);
  assert.equal(r1.data.version, 1);
  const stale = await call('PUT', `/api/conversations/${inb.conversationId}/requisition`, { cookie: S.agenteA.cookie, body: { expectedVersion: null, items } });
  assert.equal(stale.status, 409);
  assert.equal(stale.data.error.code, 'version_conflict');
  const r2 = await call('PUT', `/api/conversations/${inb.conversationId}/requisition`, { cookie: S.agenteA.cookie, body: { expectedVersion: 1, items: [...items, { description: 'Segundo item', quantity: 2 }] } });
  assert.equal(r2.status, 200);
  assert.equal(r2.data.version, 2);
  const req = await call('GET', `/api/conversations/${inb.conversationId}/requisition`, { cookie: S.agenteA.cookie });
  assert.ok(req.data.items.every((i) => i.validationStatus === 'nao_validado'));

  // Encerramento: motivo obrigatório e depois válido.
  const noReason = await call('POST', `/api/conversations/${inb.conversationId}/close`, { cookie: S.agenteA.cookie, body: {} });
  assert.equal(noReason.status, 400);
  assert.equal(noReason.data.error.code, 'reason_required');
  const reasons = (await call('GET', '/api/close-reasons', { cookie: S.agenteA.cookie })).data.items;
  const invalidTag = await call('POST', `/api/conversations/${inb.conversationId}/close`, { cookie: S.agenteA.cookie,
    body: { reasonId: reasons[0].id, conversionTagId: '99999999-9999-4999-8999-999999999999' } });
  assert.equal(invalidTag.status, 400);
  assert.equal(invalidTag.data.error.code, 'conversion_tag_invalid');
  assert.equal((await call('GET', `/api/conversations/${inb.conversationId}`, { cookie: S.agenteA.cookie })).data.status, 'em_atendimento');
  const conversionTagName = `Conversão Sintética ${syntheticLabel()}`;
  const createdTag = await call('POST', '/api/settings/tags', { cookie: S.master.cookie,
    body: { name: conversionTagName, type: 'conversation', color: '#0F766E' } });
  assert.equal(createdTag.status, 201);
  const conversionTags = await call('GET', '/api/conversation-conversion-tags', { cookie: S.agenteA.cookie });
  assert.ok(conversionTags.data.items.some((tag) => tag.id === createdTag.data.id));
  const closed = await call('POST', `/api/conversations/${inb.conversationId}/close`, { cookie: S.agenteA.cookie,
    body: { reasonId: reasons[0].id, conversionTagId: createdTag.data.id } });
  assert.equal(closed.status, 200);
  assert.equal(closed.data.status, 'encerrada');
  assert.equal(closed.data.conversionTag.id, createdTag.data.id);
  const closedDetail = await call('GET', `/api/conversations/${inb.conversationId}`, { cookie: S.agenteA.cookie });
  assert.equal(closedDetail.data.conversionTag.name, conversionTagName);
  const enc = await call('GET', '/api/conversations?view=encerrados', { cookie: S.agenteA.cookie });
  assert.ok(enc.data.items.some((i) => i.id === inb.conversationId), 'conversa aparece em Encerrados do agente atribuído');
  const tl = await call('GET', `/api/conversations/${inb.conversationId}/timeline`, { cookie: S.agenteA.cookie });
  assert.ok(tl.data.items.some((e) => e.kind === 'encerrada' && e.label.includes(conversionTagName)));

  if (EVIDENCE) {
    mkdirSync(EVIDENCE, { recursive: true });
    writeFileSync(`${EVIDENCE}/marker.json`, JSON.stringify({ phone: inb.phone, conversationId: inb.conversationId, version: 2 }));
  }
});

test('concorrência: dois aceites simultâneos resultam em um 200 e um 409', async () => {
  const inb = await inbound('Mensagem para aceite concorrente.');
  const [a, b] = await Promise.all([
    call('POST', `/api/conversations/${inb.conversationId}/accept`, { cookie: S.agenteA.cookie, body: {} }),
    call('POST', `/api/conversations/${inb.conversationId}/accept`, { cookie: S.agenteA.cookie, body: {} }),
  ]);
  assert.deepEqual([a.status, b.status].sort(), [200, 409]);
});

test('concorrência: dois inbounds do mesmo contato reutilizam uma única conversa aberta', async () => {
  const phone = syntheticPhone();
  const body = { queueId: S.entrada, body: 'Mensagem concorrente.', newContact: { fullName: `Concorrência Sintética ${phone.slice(-6)}`, phone } };
  const [x, y] = await Promise.all([
    call('POST', '/api/channels/simulated/inbound', { cookie: S.master.cookie, body }),
    call('POST', '/api/channels/simulated/inbound', { cookie: S.master.cookie, body }),
  ]);
  assert.equal(x.status, 201);
  assert.equal(y.status, 201);
  assert.equal(x.data.conversationId, y.data.conversationId);
  assert.deepEqual([x.data.reused, y.data.reused].sort(), [false, true]);
});

test('concorrência: duas primeiras gravações de requisição simultâneas geram um 200 e um 409', async () => {
  const inb = await inbound('Requisição concorrente.');
  await call('POST', `/api/conversations/${inb.conversationId}/accept`, { cookie: S.agenteA.cookie, body: {} });
  const body = { expectedVersion: null, items: [{ description: 'Item concorrente', quantity: 1 }] };
  const [a, b] = await Promise.all([
    call('PUT', `/api/conversations/${inb.conversationId}/requisition`, { cookie: S.agenteA.cookie, body }),
    call('PUT', `/api/conversations/${inb.conversationId}/requisition`, { cookie: S.agenteA.cookie, body }),
  ]);
  assert.deepEqual([a.status, b.status].sort(), [200, 409]);
  const req = await call('GET', `/api/conversations/${inb.conversationId}/requisition`, { cookie: S.agenteA.cookie });
  assert.equal(req.data.items.length, 1, 'uma única requisição com um item');
});

test('isolamento de fila: agente sem a fila não vê nem abre a conversa (404)', async () => {
  const inb = await inbound('Conversa só da fila de entrada.');
  const list = await call('GET', '/api/conversations?view=entrada', { cookie: S.semFila.cookie });
  assert.equal(list.data.items.some((i) => i.id === inb.conversationId), false);
  assert.equal((await call('GET', `/api/conversations/${inb.conversationId}`, { cookie: S.semFila.cookie })).status, 404);
});

test('isolamento de canal: agente sem o canal da fila restrita recebe 404 (PRM-R1)', async () => {
  const inb = await inbound('Conversa do canal B.', S.restrita);
  assert.equal((await call('GET', `/api/conversations/${inb.conversationId}`, { cookie: S.agenteA.cookie })).status, 404);
  assert.equal((await call('GET', `/api/conversations/${inb.conversationId}`, { cookie: S.agenteB.cookie })).status, 200);
  assert.equal((await call('GET', `/api/conversations/${inb.conversationId}`, { cookie: S.master.cookie })).status, 200);
});

test('isolamento de organização: organização B não lê nem busca dados da A', async () => {
  const inb = await inbound('Conversa da organização A.');
  assert.equal((await call('GET', `/api/conversations/${inb.conversationId}`, { cookie: S.qa.cookie })).status, 404);
  const search = await call('POST', '/api/contacts/search', { cookie: S.qa.cookie, body: { by: 'phone', q: inb.phone } });
  assert.deepEqual(search.data.items, []);
  const byName = await call('POST', '/api/contacts/search', { cookie: S.qa.cookie, body: { by: 'name', q: 'Contato Sint' } });
  assert.ok(byName.data.items.every((i) => !i.fullName.startsWith('Contato Sint')), 'busca por nome não atravessa organizações');
});

test('mesmo telefone em duas organizações: busca retorna só o contato da própria organização', async () => {
  // O seed usa 00900000001 nas duas organizações (Ana na A, Dora na B).
  const qa = await call('POST', '/api/contacts/search', { cookie: S.qa.cookie, body: { by: 'phone', q: '00900000001' } });
  assert.equal(qa.data.items.length, 1);
  assert.equal(qa.data.items[0].fullName, 'Dora QA');
});

test('dados sensíveis: consulta não vê CPF, convênio nem itens; busca por CPF retorna vazia', async () => {
  const card = await call('POST', '/api/contacts/search', { cookie: S.consulta.cookie, body: { by: 'name', q: 'Ana Sint' } });
  assert.equal(card.data.items.length, 1);
  const detail = await call('GET', `/api/contacts/${card.data.items[0].id}`, { cookie: S.consulta.cookie });
  assert.equal(detail.data.sensitiveHidden, true);
  assert.equal(detail.data.cpf, null);
  assert.equal(detail.data.convenio, null);
  const byCpf = await call('POST', '/api/contacts/search', { cookie: S.consulta.cookie, body: { by: 'cpf', q: '00000000001' } });
  assert.deepEqual(byCpf.data.items, []);
  const byCpfA = await call('POST', '/api/contacts/search', { cookie: S.agenteA.cookie, body: { by: 'cpf', q: '00000000001' } });
  assert.equal(byCpfA.data.items.length, 1);
});

test('dados sensíveis: consulta não lê requisição de atendimento alheio (404) e não grava (403)', async () => {
  const inb = await inbound('Requisição para teste de consulta.');
  await call('POST', `/api/conversations/${inb.conversationId}/accept`, { cookie: S.agenteA.cookie, body: {} });
  await call('PUT', `/api/conversations/${inb.conversationId}/requisition`, { cookie: S.agenteA.cookie, body: { expectedVersion: null, items: [{ description: 'Item restrito', quantity: 1 }] } });
  // Pelo escopo, consulta não vê atendimento atribuído a outro agente: 404, sem revelar existência.
  const read = await call('GET', `/api/conversations/${inb.conversationId}/requisition`, { cookie: S.consulta.cookie });
  assert.equal(read.status, 404);
  // Sem requisition.write: negado antes de qualquer checagem de conversa.
  const write = await call('PUT', `/api/conversations/${inb.conversationId}/requisition`, { cookie: S.consulta.cookie, body: { expectedVersion: 1, items: [] } });
  assert.equal(write.status, 403);
});

test('contato: agente sem permissão sensível não grava CPF (403 sensitive_forbidden)', async () => {
  const r = await call('POST', '/api/contacts', { cookie: S.consulta.cookie, body: { fullName: 'Sem Permissão', phone: syntheticPhone(), cpf: syntheticCpf() } });
  assert.equal(r.status, 403);
});

test('contato: cadastro e edição com campos sensíveis pelo agente com permissão', async () => {
  const phone = syntheticPhone();
  const created = await call('POST', '/api/contacts', { cookie: S.agenteA.cookie, body: { fullName: `QA${phone.slice(-8)} Cadastro Sintético`, phone, cpf: syntheticCpf(), convenio: 'Convênio Sintético', plano: 'Plano Sintético' } });
  assert.equal(created.status, 201, created.raw);
  assert.equal(created.data.sensitiveHidden, false);
  const dup = await call('POST', '/api/contacts', { cookie: S.agenteA.cookie, body: { fullName: 'Duplicado Sintético', phone } });
  assert.equal(dup.status, 409);
  const patched = await call('PATCH', `/api/contacts/${created.data.id}`, { cookie: S.agenteA.cookie, body: { plano: 'Plano Alterado' } });
  assert.equal(patched.status, 200);
  assert.equal(patched.data.plano, 'Plano Alterado');
});

test('histórico do contato mostra só conversas visíveis ao usuário', async () => {
  const inb = await inbound('Histórico com escopo.', S.restrita);
  const contactId = (await call('POST', '/api/contacts/search', { cookie: S.master.cookie, body: { by: 'phone', q: inb.phone } })).data.items[0].id;
  const asA = await call('GET', `/api/contacts/${contactId}/history`, { cookie: S.agenteA.cookie });
  assert.equal(asA.data.items.some((i) => i.id === inb.conversationId), false);
  const asB = await call('GET', `/api/contacts/${contactId}/history`, { cookie: S.agenteB.cookie });
  assert.equal(asB.data.items.some((i) => i.id === inb.conversationId), true);
});

test('auditoria: a API não expõe trilha de auditoria (sem leitura pelo runtime)', async () => {
  for (const path of ['/api/audit', '/api/audit_events']) {
    assert.equal((await call('GET', path, { cookie: S.master.cookie })).status, 404);
  }
});
