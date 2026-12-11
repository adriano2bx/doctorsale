// Fila local Meus E-mails (EML-01, EML-06, EML-07, EML-08). Requer API local migrada até 0043 e fixture sintética.
// Dados 100% sintéticos (.example.test). Nenhuma conexão externa, nenhum envio real.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { call, login, EMAIL, ORG_A, ORG_B } from './helpers.mjs';

const SUBJ_NAO_LIDO = 'Retorno de exame (sintético)';
const SUBJ_OUTRO_USUARIO = 'Caixa do agente B (sintético)';
const SUBJ_OUTRA_ORG = 'Caixa de outra organização (sintético)';
const SUBJ_ENVIADO = 'Orientações enviadas (sintético)';
const TAG_EMAIL = 'Resolvido por e-mail';
const TAG_CONVERSA = 'Tag de conversa de teste';
const REASON_ATIVO = 'Atendido por telefone';
const REASON_INATIVO = 'Motivo inativo de teste';

const ids = (items) => items.map((i) => i.subject);

test('sem autenticação: fila, detalhe, leitura e encerramento retornam 401', async () => {
  assert.equal((await call('GET', '/api/email/queue')).status, 401);
  assert.equal((await call('GET', '/api/email/close-reasons')).status, 401);
  assert.equal((await call('POST', '/api/email/items/00000000-0000-4000-8000-000000000000/close', { body: {} })).status, 401);
});

test('EML-01: recebidos listam só a caixa do próprio usuário, sem itens de outro usuário ou de outra organização', async () => {
  const agent = await login(ORG_A, EMAIL.agenteA);
  const r = await call('GET', '/api/email/queue?view=recebidos', { cookie: agent.cookie });
  assert.equal(r.status, 200);
  assert.equal(r.data.view, 'recebidos');
  const subjects = ids(r.data.items);
  assert.ok(subjects.includes(SUBJ_NAO_LIDO), 'recebido aberto do próprio usuário aparece');
  assert.ok(!subjects.includes(SUBJ_OUTRO_USUARIO), 'caixa de outro usuário da mesma organização não aparece');
  assert.ok(!subjects.includes(SUBJ_OUTRA_ORG), 'item de outra organização não aparece');
  assert.ok(!subjects.includes(SUBJ_ENVIADO), 'enviado não entra em Recebidos');
  assert.ok(r.data.items.every((i) => i.direction === 'recebido' && i.state === 'aberto'));
  assert.equal(typeof r.data.counts.recebidos, 'number');
  assert.ok(r.data.counts.naoLidos <= r.data.counts.recebidos);
});

test('EML-01: filtro Não lidos e Lidos separa os recebidos pelo estado de leitura', async () => {
  const agent = await login(ORG_A, EMAIL.agenteA);
  const nao = await call('GET', '/api/email/queue?view=recebidos&read=nao_lidos', { cookie: agent.cookie });
  const lidos = await call('GET', '/api/email/queue?view=recebidos&read=lidos', { cookie: agent.cookie });
  assert.equal(nao.status, 200);
  assert.equal(lidos.status, 200);
  assert.ok(nao.data.items.every((i) => i.read === false));
  assert.ok(lidos.data.items.every((i) => i.read === true));
  assert.ok(ids(nao.data.items).includes(SUBJ_NAO_LIDO));
});

test('EML-07: filtro Enviados retorna só enviados e Encerrados só encerrados', async () => {
  const agent = await login(ORG_A, EMAIL.agenteA);
  const env = await call('GET', '/api/email/queue?view=enviados', { cookie: agent.cookie });
  assert.equal(env.status, 200);
  assert.ok(env.data.items.every((i) => i.direction === 'enviado'));
  assert.ok(ids(env.data.items).includes(SUBJ_ENVIADO));
  const enc = await call('GET', '/api/email/queue?view=encerrados', { cookie: agent.cookie });
  assert.equal(enc.status, 200);
  assert.ok(enc.data.items.every((i) => i.state === 'encerrado' && i.closedAt));
});

test('validação de parâmetros da fila: visão, leitura e tag inválidos retornam 400', async () => {
  const agent = await login(ORG_A, EMAIL.agenteA);
  assert.equal((await call('GET', '/api/email/queue?view=todas', { cookie: agent.cookie })).status, 400);
  assert.equal((await call('GET', '/api/email/queue?read=talvez', { cookie: agent.cookie })).status, 400);
  assert.equal((await call('GET', '/api/email/queue?tagId=nao-e-uuid', { cookie: agent.cookie })).status, 400);
  assert.equal((await call('GET', '/api/email/queue?view=recebidos&view=enviados', { cookie: agent.cookie })).status, 400);
});

test('EML-08: tags listadas são só do tipo e-mail, nunca de conversa', async () => {
  const agent = await login(ORG_A, EMAIL.agenteA);
  const r = await call('GET', '/api/email/tags', { cookie: agent.cookie });
  assert.equal(r.status, 200);
  const names = r.data.items.map((t) => t.name);
  assert.ok(names.includes(TAG_EMAIL));
  assert.ok(!names.includes(TAG_CONVERSA), 'tag de conversa não aparece para o canal e-mail');
});

test('motivos de encerramento: só ativos do canal e-mail', async () => {
  const agent = await login(ORG_A, EMAIL.agenteA);
  const r = await call('GET', '/api/email/close-reasons', { cookie: agent.cookie });
  assert.equal(r.status, 200);
  const names = r.data.items.map((x) => x.name);
  assert.ok(names.includes(REASON_ATIVO));
  assert.ok(!names.includes(REASON_INATIVO), 'motivo inativo não é oferecido');
});

test('detalhe: dono recebe corpo e histórico; outro usuário e outra organização recebem 404', async () => {
  const agent = await login(ORG_A, EMAIL.agenteA);
  const outro = await login(ORG_A, EMAIL.agenteB);
  const qa = await login(ORG_B, EMAIL.qa);
  const meu = (await call('GET', '/api/email/queue?view=recebidos', { cookie: agent.cookie })).data.items.find((i) => i.subject === SUBJ_NAO_LIDO);
  assert.ok(meu, 'item de teste disponível');
  const own = await call('GET', `/api/email/items/${meu.id}`, { cookie: agent.cookie });
  assert.equal(own.status, 200);
  assert.ok(typeof own.data.body === 'string' && own.data.body.length > 0);
  assert.equal((await call('GET', `/api/email/items/${meu.id}`, { cookie: outro.cookie })).status, 404);
  assert.equal((await call('GET', `/api/email/items/${meu.id}`, { cookie: qa.cookie })).status, 404);
  assert.equal((await call('GET', '/api/email/items/nao-e-uuid', { cookie: agent.cookie })).status, 404);
});

test('consulta (sem conv.close) lê só a própria caixa vazia e não encerra', async () => {
  const consulta = await login(ORG_A, EMAIL.consulta);
  const r = await call('GET', '/api/email/queue?view=recebidos', { cookie: consulta.cookie });
  assert.equal(r.status, 200);
  assert.equal(r.data.items.length, 0, 'sem caixa própria, nenhum item de outros usuários');
  const agent = await login(ORG_A, EMAIL.agenteA);
  const meu = (await call('GET', '/api/email/queue?view=recebidos', { cookie: agent.cookie })).data.items[0];
  const neg = await call('POST', `/api/email/items/${meu.id}/close`, { cookie: consulta.cookie, body: {} });
  assert.equal(neg.status, 403, 'sem conv.close, encerramento é negado antes da validação');
});

test('leitura: marcar lido e não lido em recebido aberto; enviado recusa com 409', async () => {
  const agent = await login(ORG_A, EMAIL.agenteA);
  const item = (await call('GET', '/api/email/queue?view=recebidos&read=nao_lidos', { cookie: agent.cookie })).data.items.find((i) => i.subject === SUBJ_NAO_LIDO);
  assert.ok(item);
  const marcado = await call('PATCH', `/api/email/items/${item.id}/read`, { cookie: agent.cookie, body: { read: true } });
  assert.equal(marcado.status, 200);
  assert.equal(marcado.data.read, true);
  const desmarcado = await call('PATCH', `/api/email/items/${item.id}/read`, { cookie: agent.cookie, body: { read: false } });
  assert.equal(desmarcado.status, 200);
  assert.equal(desmarcado.data.read, false);
  assert.equal((await call('PATCH', `/api/email/items/${item.id}/read`, { cookie: agent.cookie, body: { read: 'sim' } })).status, 400);
  const enviado = (await call('GET', '/api/email/queue?view=enviados', { cookie: agent.cookie })).data.items.find((i) => i.subject === SUBJ_ENVIADO);
  assert.equal((await call('PATCH', `/api/email/items/${enviado.id}/read`, { cookie: agent.cookie, body: { read: true } })).status, 409);
});

test('EML-06: encerrar exige motivo ativo e tag de e-mail; recusa tag de conversa e motivo inativo', async () => {
  const agent = await login(ORG_A, EMAIL.agenteA);
  const cat = fixtureCatalog();
  const item = (await call('GET', '/api/email/queue?view=recebidos', { cookie: agent.cookie })).data.items[0];
  assert.ok(item, 'há recebido aberto para testar');
  const url = `/api/email/items/${item.id}/close`;
  assert.equal((await call('POST', url, { cookie: agent.cookie, body: { tagId: cat.tagEmail } })).status, 400, 'sem motivo');
  assert.equal((await call('POST', url, { cookie: agent.cookie, body: { reasonId: cat.reasonAtivo } })).status, 400, 'sem tag');
  const semTag = await call('POST', url, { cookie: agent.cookie, body: { reasonId: cat.reasonAtivo, tagId: cat.tagConversa } });
  assert.equal(semTag.status, 400, 'tag de conversa recusada no canal e-mail (EML-08)');
  assert.equal(semTag.data.error.code, 'tag_required');
  const inativo = await call('POST', url, { cookie: agent.cookie, body: { reasonId: cat.reasonInativo, tagId: cat.tagEmail } });
  assert.equal(inativo.status, 400, 'motivo inativo recusado');
  assert.equal(inativo.data.error.code, 'reason_required');
  const aindaAberto = (await call('GET', '/api/email/queue?view=recebidos', { cookie: agent.cookie })).data.items.some((i) => i.id === item.id);
  assert.ok(aindaAberto, 'recusas não alteram o item');
});

test('EML-06: encerramento válido persiste estado, motivo e tag; segunda transição é bloqueada', async () => {
  const agent = await login(ORG_A, EMAIL.agenteA);
  const reason = (await call('GET', '/api/email/close-reasons', { cookie: agent.cookie })).data.items.find((r) => r.name === REASON_ATIVO);
  const tag = (await call('GET', '/api/email/tags', { cookie: agent.cookie })).data.items.find((t) => t.name === TAG_EMAIL);
  const item = (await call('GET', '/api/email/queue?view=recebidos', { cookie: agent.cookie })).data.items.find((i) => i.subject === SUBJ_NAO_LIDO);
  assert.ok(item && reason && tag, 'dados de teste disponíveis');
  const stale = await call('POST', `/api/email/items/${item.id}/close`, { cookie: agent.cookie, body: { reasonId: reason.id, tagId: tag.id, version: 999 } });
  assert.equal(stale.status, 409, 'versão obsoleta não encerra');
  const ok = await call('POST', `/api/email/items/${item.id}/close`, { cookie: agent.cookie, body: { reasonId: reason.id, tagId: tag.id, version: item.version } });
  assert.equal(ok.status, 200, JSON.stringify(ok.data));
  assert.equal(ok.data.state, 'encerrado');
  assert.equal(ok.data.version, item.version + 1);
  const again = await call('POST', `/api/email/items/${item.id}/close`, { cookie: agent.cookie, body: { reasonId: reason.id, tagId: tag.id } });
  assert.equal(again.status, 409, 'encerrado não encerra de novo');
  const aberto = (await call('GET', '/api/email/queue?view=recebidos', { cookie: agent.cookie })).data.items;
  assert.ok(!aberto.some((i) => i.id === item.id), 'saiu de Recebidos');
  const enc = (await call('GET', '/api/email/queue?view=encerrados', { cookie: agent.cookie })).data.items.find((i) => i.id === item.id);
  assert.ok(enc, 'aparece em Encerrados');
  assert.equal(enc.closeReason.name, REASON_ATIVO);
  assert.ok(enc.tags.some((t) => t.name === TAG_EMAIL));
  const filtrado = (await call('GET', `/api/email/queue?view=encerrados&tagId=${tag.id}`, { cookie: agent.cookie })).data.items;
  assert.ok(filtrado.some((i) => i.id === item.id), 'filtro por tag encontra o encerrado');
  const detalhe = await call('GET', `/api/email/items/${item.id}`, { cookie: agent.cookie });
  assert.equal(detalhe.data.state, 'encerrado');
  assert.equal((await call('PATCH', `/api/email/items/${item.id}/read`, { cookie: agent.cookie, body: { read: false } })).status, 409, 'encerrado não muda leitura');
});

test('isolamento: encerrar item de outro usuário ou de outra organização retorna 404', async () => {
  const agent = await login(ORG_A, EMAIL.agenteA);
  const outro = await login(ORG_A, EMAIL.agenteB);
  const qa = await login(ORG_B, EMAIL.qa);
  const reason = (await call('GET', '/api/email/close-reasons', { cookie: agent.cookie })).data.items.find((r) => r.name === REASON_ATIVO);
  const tag = (await call('GET', '/api/email/tags', { cookie: agent.cookie })).data.items.find((t) => t.name === TAG_EMAIL);
  const alheio = (await call('GET', '/api/email/queue?view=recebidos', { cookie: outro.cookie })).data.items.find((i) => i.subject === SUBJ_OUTRO_USUARIO);
  assert.ok(alheio, 'item do agente B existe para o próprio agente B');
  const body = { reasonId: reason.id, tagId: tag.id };
  assert.equal((await call('POST', `/api/email/items/${alheio.id}/close`, { cookie: agent.cookie, body })).status, 404);
  const doQa = (await call('GET', '/api/email/queue?view=recebidos', { cookie: qa.cookie })).data.items[0];
  assert.ok(doQa, 'há item da outra organização para testar');
  assert.equal((await call('POST', `/api/email/items/${doQa.id}/close`, { cookie: agent.cookie, body })).status, 404);
});

test('sem conv.view: usuário com perfil sem visão de conversas recebe 403 na fila', async () => {
  const master = await login(ORG_A, EMAIL.master);
  const agentLogin = await login(ORG_A, EMAIL.agenteB);
  const agentRow = (await call('GET', '/api/access/users', { cookie: master.cookie })).data.items.find((x) => x.id === agentLogin.me.user.id);
  assert.ok(agentRow);
  const profile = await call('POST', '/api/access/profiles', { cookie: master.cookie,
    body: { name: `Sem visão e-mail ${Date.now().toString(36)}`, conversationView: 'none', active: true, permissions: [] } });
  assert.equal(profile.status, 201);
  let changed = false;
  try {
    const put = (profileId) => call('PUT', `/api/access/users/${agentRow.id}`, { cookie: master.cookie,
      body: { profileId, status: 'ativo', groupIds: agentRow.groupIds, channelIds: agentRow.channelIds, queueIds: agentRow.queueIds } });
    assert.equal((await put(profile.data.id)).status, 200);
    changed = true;
    const r = await call('GET', '/api/email/queue?view=recebidos', { cookie: agentLogin.cookie });
    assert.equal(r.status, 403);
    assert.equal((await call('GET', '/api/email/close-reasons', { cookie: agentLogin.cookie })).status, 403);
  } finally {
    if (changed) {
      const restored = await call('PUT', `/api/access/users/${agentRow.id}`, { cookie: master.cookie,
        body: { profileId: agentRow.profile.id, status: 'ativo', groupIds: agentRow.groupIds, channelIds: agentRow.channelIds, queueIds: agentRow.queueIds } });
      assert.equal(restored.status, 200, 'perfil original restaurado');
    }
  }
});

/** Catálogo de ids da fixture sintética (arquivo JSON gerado por scripts/email-queue-fixture.ts). */
function fixtureCatalog() {
  const path = process.env.EMAIL_FIXTURE_SUMMARY;
  assert.ok(path, 'EMAIL_FIXTURE_SUMMARY deve apontar para o resumo da fixture');
  const summary = JSON.parse(readFileSync(path, 'utf8'));
  assert.equal(summary.ok, true);
  return summary.catalog;
}
