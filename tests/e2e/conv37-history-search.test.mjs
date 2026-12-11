// CONV-37: busca por palavra no histórico do contato (GET /api/contacts/:id/history?q=<termo>).
// Contrato: docs/contracts/MVP-LOCAL-HTTP.md. Sem q, a resposta é a anterior (contact.read; sem matchedMessage).
// Com q: exige contact.read + conv.view; q aparado com 2–100 caracteres; substring sem distinção de caixa;
// curinga literal; até 50 protocolos visíveis com correspondência, uma mensagem por protocolo (a mais recente);
// sem registros de transferência. O cenário "protocolo oculto após transferência" NÃO é coberto aqui (lacuna:
// nenhum perfil semeado tem conv.transfer e não se concede permissão para teste).
//
// Dados: somente organização sintética de demonstração (clinica-demo) e identidades do seed, com contatos e
// mensagens sintéticos criados por esta execução. Nenhuma migration, permissão ou seed permanente é alterado.
//
// Guardas: BASE_URL explícito em loopback e porta diferente de 18080 (stack principal). Sem isso o arquivo falha
// antes de qualquer chamada.
//
// Execução (ambiente descartável):
//   BASE_URL=http://127.0.0.1:18381 SECRETS_DIR=<raiz>/secrets/ node --test --test-concurrency=1 tests/e2e/conv37-history-search.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { BASE, SECRETS_DIR, call, login, EMAIL, ORG_A, ORG_B, queueId, syntheticPhone } from './helpers.mjs';

// pg vem de backend/node_modules (no runner de QA, esse diretório fica montado em somente leitura).
const requireBackend = createRequire(fileURLToPath(new URL('../../backend/package.json', import.meta.url)));

const base = new URL(BASE);
// Dois ambientes aceitos: loopback (desenvolvimento local) ou o host da API dentro da rede Docker --internal
// do QA (QA_INTERNAL_NETWORK=1, sem portas publicadas). Porta 18080 é sempre recusada (stack principal).
const internalOk = process.env.QA_INTERNAL_NETWORK === '1' && base.hostname === 'doctorsale-test-conv37-api';
if ((!['127.0.0.1', 'localhost'].includes(base.hostname) && !internalOk) || base.port === '18080') {
  throw new Error('Guarda: BASE_URL deve ser loopback ou a API da rede interna de QA, e nunca a porta 18080 (stack principal)');
}

const marker = `CONV37${Date.now().toString(36)}`;
const TOKEN = `${marker}Alfa`;

async function inbound(master, queue, body, name) {
  return call('POST', '/api/channels/simulated/inbound', {
    cookie: master.cookie,
    body: { queueId: queue, body, newContact: { fullName: `Contato ${name} ${marker}`, phone: syntheticPhone() }, confirmNewContact: true },
  });
}

async function searchRaw(cookie, id, q) {
  return call('GET', `/api/contacts/${id}/history?q=${q}`, { cookie });
}

test('CONV-37: busca por palavra no histórico do contato', async () => {
  const master = await login(ORG_A, EMAIL.master);
  const agentA = await login(ORG_A, EMAIL.agenteA);
  const entry = queueId(master.me, 'Entrada');

  // Etapa 0: fixtures de permissão (somente nomes de permissão; sem dados pessoais).
  for (const [who, session] of [['agente A', agentA], ['master', master]]) {
    const perms = session.me.permissions ?? [];
    for (const needed of ['contact.read', 'conv.view', 'conv.accept', 'conv.message']) {
      assert.ok(perms.includes(needed), `etapa 0 (${who}): perfil deve ter ${needed}`);
    }
  }

  // Conversa X: duas mensagens com o termo (caixa diferente); a busca deve devolver a mais recente.
  const x = await inbound(master, entry, `Primeira menção ${TOKEN} do contato.`, 'X');
  assert.equal(x.status, 201);
  const convX = x.data.conversationId;
  assert.equal((await call('POST', `/api/conversations/${convX}/accept`, { cookie: agentA.cookie, body: {} })).status, 200);
  const detailX = (await call('GET', `/api/conversations/${convX}`, { cookie: agentA.cookie })).data;
  const contactId = detailX.contact.id;
  const first = await call('POST', `/api/conversations/${convX}/messages`, { cookie: agentA.cookie, body: { body: `Resposta ${TOKEN.toLowerCase()} do agente.` } });
  assert.equal(first.status, 201);
  const latest = await call('POST', `/api/conversations/${convX}/messages`, { cookie: agentA.cookie, body: { body: `Segunda menção ${TOKEN.toUpperCase()} do agente, mais recente.` } });
  assert.equal(latest.status, 201);

  // Conversa Y: mensagem que não contém o termo; não deve aparecer na busca.
  const y = await inbound(master, entry, `Sem a palavra de busca ${marker}Beta.`, 'Y');
  assert.equal(y.status, 201);

  // Sem q: resposta anterior, sem matchedMessage.
  const plain = await call('GET', `/api/contacts/${contactId}/history`, { cookie: agentA.cookie });
  assert.equal(plain.status, 200);
  assert.ok(plain.data.items.length >= 1);
  for (const item of plain.data.items) assert.equal(Object.hasOwn(item, 'matchedMessage'), false);

  // Com q (caixa mista, aparado): TODOS os hits de mensagem do protocolo X, em ordem cronológica (MK-25).
  // Os hits esperados vêm do próprio detalhe da conversa, na ordem em que a API devolve as mensagens.
  const detailNow = (await call('GET', `/api/conversations/${convX}`, { cookie: agentA.cookie })).data;
  const expectedIds = detailNow.messages.filter((m) => m.body.toLowerCase().includes(TOKEN.toLowerCase())).map((m) => m.id);
  assert.equal(expectedIds.length, 3, 'fixture: três mensagens da conversa X contêm o termo (entrada inicial, duas do agente)');
  assert.equal(expectedIds[expectedIds.length - 1], latest.data.id, 'fixture: a última é a mensagem mais recente do agente');
  const hit = await call('GET', `/api/contacts/${contactId}/history?q=${encodeURIComponent(`  ${TOKEN.toLowerCase()} `)}`, { cookie: agentA.cookie });
  assert.equal(hit.status, 200);
  assert.deepEqual(hit.data.items.map((i) => i.matchedMessage.id), expectedIds, 'todos os hits da conversa, em ordem cronológica');
  for (const item of hit.data.items) {
    assert.equal(item.id, convX, 'cada hit traz o id da conversa');
    assert.equal(item.transferred, false);
    assert.equal(typeof item.channelName, 'string', 'canal real do schema');
    assert.ok(item.matchedMessage.createdAt);
    assert.ok(['entrada', 'saida'].includes(item.matchedMessage.direction));
    assert.equal(item.matchedMessage.excerpt.toLowerCase().includes(TOKEN.toLowerCase()), true);
    assert.ok(Array.from(item.matchedMessage.excerpt).length <= 160, 'trecho até 160 caracteres');
    assert.equal(Object.hasOwn(item, 'phone'), false);
  }
  assert.equal(hit.data.items[hit.data.items.length - 1].matchedMessage.direction, 'saida', 'último hit é a resposta do agente');

  // Curinga literal: % e _ não funcionam como LIKE.
  const wildcardPct = await searchRaw(agentA.cookie, contactId, encodeURIComponent(`${marker}%`));
  assert.equal(wildcardPct.status, 200);
  assert.deepEqual(wildcardPct.data.items, []);
  const wildcardUnd = await searchRaw(agentA.cookie, contactId, encodeURIComponent(`${marker}_`));
  assert.deepEqual(wildcardUnd.data.items, []);

  // Contato válido sem resultados: lista vazia.
  const none = await searchRaw(agentA.cookie, '00000000-0000-4000-8000-000000000000', encodeURIComponent(TOKEN));
  assert.equal(none.status, 200);
  assert.deepEqual(none.data.items, []);

  // Validação controlada: 400 e termo não ecoado na resposta.
  const tooShort = await searchRaw(agentA.cookie, contactId, encodeURIComponent(' a '));
  assert.equal(tooShort.status, 400);
  const tooLong = await searchRaw(agentA.cookie, contactId, encodeURIComponent(`${marker}${'x'.repeat(120)}`));
  assert.equal(tooLong.status, 400);
  assert.equal(tooLong.raw.includes(marker), false, 'termo não aparece na resposta de erro');
  assert.equal((await searchRaw(agentA.cookie, contactId, `${encodeURIComponent(TOKEN)}&q=${encodeURIComponent(TOKEN)}`)).status, 400, 'q repetido');
  assert.equal((await searchRaw(agentA.cookie, contactId, `${encodeURIComponent(TOKEN)}&q[]=zz`)).status, 400, 'q com colchetes');

  // Sem sessão: 401.
  assert.equal((await searchRaw(undefined, contactId, encodeURIComponent(TOKEN))).status, 401);

  // A transferência real (POST /transfer) não é exercitada: exige conv.transfer, que nenhum perfil semeado
  // possui e que não é concedida para teste. A condição C-12 resultante (conversa oculta) é coberta pelo
  // teste seguinte, com linha direta em conversation_hidden no banco descartável.
});

// C-12, decisão A: após transferir, o remetente perde a visão do protocolo. Simula-se a condição final
// (linha em conversation_hidden para o remetente) sem chamar transfer e sem conceder permissão.
// Requer o banco descartável da rede interna: QA_DB_HOST=doctorsale-test-conv37-db e QA_DB_HIDDEN=1.
test('C-12: conversa oculta ao remetente não aparece na busca; sem q, só o registro "Transferida por você"',
  { skip: process.env.QA_DB_HIDDEN !== '1' && 'defina QA_DB_HIDDEN=1 (banco descartável da rede interna)' }, async () => {
  const dbHost = process.env.QA_DB_HOST;
  assert.equal(dbHost, 'doctorsale-test-conv37-db', 'guarda: somente o banco descartável de QA');
  const pg = requireBackend('pg');
  const db = new pg.Client({ host: dbHost, port: 5432, database: 'doctorsale', user: 'postgres',
    password: readFileSync(`${SECRETS_DIR}postgres_password.txt`, 'utf8').trim() });
  await db.connect();
  const master = await login(ORG_A, EMAIL.master);
  const agentA = await login(ORG_A, EMAIL.agenteA);
  const entry = queueId(master.me, 'Entrada');
  const marker = `CONV37C12${Date.now().toString(36)}`;
  const TOKEN = `${marker}Dupla`;
  const agentAId = agentA.me.user.id;
  let hiddenConv = null;
  try {
    // X: primeira conversa do contato, com o termo; encerrada antes da segunda, para que o inbound abra outra.
    const x = await call('POST', '/api/channels/simulated/inbound', {
      cookie: master.cookie,
      body: { queueId: entry, body: `Primeira ${TOKEN} do contato.`, newContact: { fullName: `Contato C12 ${marker}`, phone: syntheticPhone() }, confirmNewContact: true },
    });
    assert.equal(x.status, 201, 'etapa 1: criar conversa X');
    const convX = x.data.conversationId;
    assert.equal((await call('POST', `/api/conversations/${convX}/accept`, { cookie: agentA.cookie, body: {} })).status, 200, 'etapa 1: aceitar X');
    const contactId = (await call('GET', `/api/conversations/${convX}`, { cookie: agentA.cookie })).data.contact.id;
    const reasons = (await call('GET', '/api/close-reasons', { cookie: agentA.cookie })).data.items;
    assert.ok(reasons.length > 0, 'etapa 1: há motivo de encerramento ativo');
    assert.equal((await call('POST', `/api/conversations/${convX}/close`, { cookie: agentA.cookie, body: { reasonId: reasons[0].id } })).status, 200, 'etapa 1: encerrar X');

    // Y: nova conversa do mesmo contato, aberta e aceita pelo mesmo agente, com o termo.
    const y = await call('POST', '/api/channels/simulated/inbound', {
      cookie: master.cookie,
      body: { queueId: entry, body: `Segunda ${TOKEN} visível.`, contactId },
    });
    assert.equal(y.status, 201, 'etapa 2: criar conversa Y');
    assert.equal(y.data.reused, false, 'etapa 2: Y é conversa nova, não X');
    const convY = y.data.conversationId;
    assert.equal((await call('POST', `/api/conversations/${convY}/accept`, { cookie: agentA.cookie, body: {} })).status, 200, 'etapa 2: aceitar Y');

    const q = encodeURIComponent(TOKEN);
    const before = await call('GET', `/api/contacts/${contactId}/history?q=${q}`, { cookie: agentA.cookie });
    assert.equal(before.status, 200, 'etapa 3: busca antes de ocultar');
    assert.deepEqual(before.data.items.map((i) => i.id).sort(), [convX, convY].sort(), 'etapa 3: X e Y pesquisáveis antes da condição C-12');

    // Condição C-12: X oculta para o remetente (linha direta no banco descartável; sem transfer, sem grant).
    const ins = await db.query(`INSERT INTO public.conversation_hidden (organization_id, conversation_id, user_id)
      SELECT c.organization_id, c.id, $2 FROM public.conversations c WHERE c.id = $1`, [convX, agentAId]);
    assert.equal(ins.rowCount, 1, 'etapa 4: linha de ocultação inserida');
    hiddenConv = convX;

    // (1) com q: a conversa oculta não aparece; sem registros de transferência.
    const withQ = await call('GET', `/api/contacts/${contactId}/history?q=${q}`, { cookie: agentA.cookie });
    assert.equal(withQ.status, 200, 'aceite 1: busca com q');
    assert.equal(withQ.data.items.some((i) => i.id === convX), false, 'aceite 1: conversa oculta não aparece com q');
    assert.equal(withQ.data.items.some((i) => i.transferred), false, 'aceite 1: com q, sem registro de transferência');

    // (2) sem q: X aparece somente como registro de transferência, sem id, status ou fila.
    const plain = await call('GET', `/api/contacts/${contactId}/history`, { cookie: agentA.cookie });
    assert.equal(plain.status, 200, 'aceite 2: histórico sem q');
    assert.equal(plain.data.items.some((i) => i.id === convX), false, 'aceite 2: X não aparece como protocolo');
    const transferred = plain.data.items.filter((i) => i.transferred);
    assert.equal(transferred.length, 1, 'aceite 2: um registro de transferência');
    assert.deepEqual(
      { id: transferred[0].id, status: transferred[0].status, queueName: transferred[0].queueName, closedAt: transferred[0].closedAt, transferred: transferred[0].transferred, label: transferred[0].label },
      { id: null, status: null, queueName: null, closedAt: null, transferred: true, label: 'Transferida por você' },
      'aceite 2: registro sem id, status, fila; rótulo fixo');
    assert.ok(transferred[0].openedAt, 'aceite 2: registro traz a data');

    // (3) outra conversa visível do mesmo contato continua pesquisável com q.
    const other = plain.data.items.find((i) => i.id === convY);
    assert.ok(other, 'aceite 3: Y aparece no histórico sem q');
    assert.equal(other.transferred, false);
    assert.deepEqual(withQ.data.items.map((i) => i.id), [convY], 'aceite 3: Y continua pesquisável com q');
    assert.equal(withQ.data.items[0].matchedMessage.excerpt.toLowerCase().includes(TOKEN.toLowerCase()), true);

    // Reversibilidade: sem a linha de ocultação, X volta a ser pesquisável (a causa era a linha).
    await db.query('DELETE FROM public.conversation_hidden WHERE conversation_id = $1 AND user_id = $2', [convX, agentAId]);
    hiddenConv = null;
    const restored = await call('GET', `/api/contacts/${contactId}/history?q=${q}`, { cookie: agentA.cookie });
    assert.deepEqual(restored.data.items.map((i) => i.id).sort(), [convX, convY].sort(), 'reversibilidade: X volta após remover a linha');
  } finally {
    if (hiddenConv) await db.query('DELETE FROM public.conversation_hidden WHERE conversation_id = $1 AND user_id = $2', [hiddenConv, agentAId]);
    await db.end();
  }
});

// CONV-37 G1: janela ao redor de um resultado (GET /api/conversations/:id?aroundMessageId=<UUID>).
// Contrato: docs/contracts/MVP-LOCAL-HTTP.md, seção "Janela ao redor de um resultado de busca".
// Conversa sintética com 250 mensagens: alvos no início (1), no meio (150) e no fim (250). Sem a query, a resposta
// continua sendo as 200 mensagens mais antigas. Alvo de outra conversa, de outra organização, inexistente ou
// malformado devolve o MESMO 404 genérico (corpo idêntico ao de um UUID inexistente).
// Dados: somente mensagens sintéticas criadas por esta execução, via API, em organizações de demonstração.
test('CONV-37 G1: janela cronológica ao redor do resultado em conversa com mais de 200 mensagens', async () => {
  const master = await login(ORG_A, EMAIL.master);
  const agentA = await login(ORG_A, EMAIL.agenteA);
  const entry = queueId(master.me, 'Entrada');
  const TOTAL = 250;

  const x = await inbound(master, entry, `Abertura ${marker}Janela.`, 'Janela');
  assert.equal(x.status, 201, 'etapa 1: criar conversa');
  const convId = x.data.conversationId;
  assert.equal((await call('POST', `/api/conversations/${convId}/accept`, { cookie: agentA.cookie, body: {} })).status, 200, 'etapa 1: aceitar');
  const opening = (await call('GET', `/api/conversations/${convId}`, { cookie: agentA.cookie })).data.messages;
  assert.equal(opening.length, 1, 'etapa 1: uma mensagem de entrada');
  const ids = [opening[0].id];
  for (let n = 2; n <= TOTAL; n += 1) {
    const r = await call('POST', `/api/conversations/${convId}/messages`, { cookie: agentA.cookie, body: { body: `Mensagem sintética ${n} de ${marker}.` } });
    assert.equal(r.status, 201, `etapa 2: mensagem ${n}`);
    ids.push(r.data.id);
  }

  // Sem query: as 200 mensagens mais antigas, em ordem (comportamento anterior preservado).
  const plain = await call('GET', `/api/conversations/${convId}`, { cookie: agentA.cookie });
  assert.equal(plain.status, 200);
  assert.deepEqual(plain.data.messages.map((m) => m.id), ids.slice(0, 200), 'sem query: 200 mais antigas, em ordem');

  // Janelas: início (sem anteriores), meio (100 anteriores + alvo + 99 posteriores = 200) e fim (100 anteriores + alvo).
  const cases = [['início', 0], ['meio', 149], ['fim', TOTAL - 1]];
  for (const [label, t] of cases) {
    const r = await call('GET', `/api/conversations/${convId}?aroundMessageId=${ids[t]}`, { cookie: agentA.cookie });
    assert.equal(r.status, 200, `${label}: status 200`);
    assert.deepEqual(Object.keys(r.data).sort(), Object.keys(plain.data).sort(), `${label}: mesmo envelope e campos`);
    const expected = ids.slice(Math.max(0, t - 100), Math.min(TOTAL, t + 100));
    assert.deepEqual(r.data.messages.map((m) => m.id), expected, `${label}: janela exata, ascendente, alvo no centro`);
    assert.ok(r.data.messages.length <= 200, `${label}: até 200 mensagens`);
    assert.ok(r.data.messages.some((m) => m.id === ids[t]), `${label}: alvo presente`);
    const times = r.data.messages.map((m) => Date.parse(m.createdAt));
    assert.ok(times.every((v, i) => i === 0 || v >= times[i - 1]), `${label}: createdAt não decresce`);
  }
  assert.deepEqual(
    cases.map(([label, t]) => [label, ids.slice(Math.max(0, t - 100), Math.min(TOTAL, t + 100)).length]),
    [['início', 100], ['meio', 200], ['fim', 101]],
    'tamanhos esperados das janelas',
  );

  // Negativos: mesmo 404 genérico, com corpo idêntico, para alvo de outra conversa, de outra organização,
  // inexistente e malformado. Parâmetro repetido: 400. Sem sessão: 401.
  const otherConv = await inbound(master, entry, `Outra conversa ${marker}.`, 'Outra');
  assert.equal(otherConv.status, 201, 'negativo: criar outra conversa da mesma organização');
  const otherConvMsg = (await call('GET', `/api/conversations/${otherConv.data.conversationId}`, { cookie: master.cookie })).data.messages[0].id;

  const qa = await login(ORG_B, EMAIL.qaMaster);
  const qaInbound = await call('POST', '/api/channels/simulated/inbound', {
    cookie: qa.cookie,
    body: { queueId: qa.me.scope.queues[0].id, body: `Organização B ${marker}.`, newContact: { fullName: `Contato B ${marker}`, phone: syntheticPhone() }, confirmNewContact: true },
  });
  assert.equal(qaInbound.status, 201, 'negativo: criar conversa da outra organização');
  const otherOrgMsg = (await call('GET', `/api/conversations/${qaInbound.data.conversationId}`, { cookie: qa.cookie })).data.messages[0].id;

  const notFoundId = '00000000-0000-4000-8000-000000000000';
  const reference = await call('GET', `/api/conversations/${convId}?aroundMessageId=${notFoundId}`, { cookie: agentA.cookie });
  assert.equal(reference.status, 404, 'negativo: UUID inexistente → 404');
  assert.equal(reference.data.error.code, 'not_found');
  for (const [label, value] of [['outra conversa', otherConvMsg], ['outra organização', otherOrgMsg], ['malformado', 'nao-e-um-uuid']]) {
    const r = await call('GET', `/api/conversations/${convId}?aroundMessageId=${value}`, { cookie: agentA.cookie });
    assert.equal(r.status, 404, `negativo (${label}): 404`);
    assert.equal(r.raw, reference.raw, `negativo (${label}): corpo idêntico ao 404 genérico`);
    assert.equal(r.raw.includes(value), false, `negativo (${label}): o id não é ecoado`);
  }
  const repeated = await call('GET', `/api/conversations/${convId}?aroundMessageId=${ids[0]}&aroundMessageId=${ids[1]}`, { cookie: agentA.cookie });
  assert.equal(repeated.status, 400, 'parâmetro repetido: 400');
  assert.equal(repeated.data.error.code, 'validation_error');
  assert.equal((await call('GET', `/api/conversations/${convId}?aroundMessageId=${ids[0]}`)).status, 401, 'sem sessão: 401');
});
