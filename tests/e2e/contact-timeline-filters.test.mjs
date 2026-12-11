// CTT-20: filtros da linha do tempo do contato com fixtures sintéticas isoladas.
// Não importa helpers.mjs (o padrão dele aponta para o stack principal, porta 18080).
// Só contata BASE_URL quando ele é http loopback (localhost, 127.0.0.1 ou [::1]), sem credenciais,
// path, query ou hash, e fora da porta 18080. Qualquer outro valor deixa os testes skipped com diagnóstico,
// sem ler SECRETS_DIR nem fazer requisição.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
const MAIN_STACK_PORT = '18080';

function targetSkipReason(raw, secretsDir) {
  if (!raw) return 'BASE_URL não definido: exige alvo QA isolado pré-aprovado; nenhum serviço foi contatado';
  let url;
  try { url = new URL(raw); } catch { return 'BASE_URL não é URL absoluta; nenhuma requisição foi feita'; }
  if (url.protocol !== 'http:') return `BASE_URL com protocolo ${url.protocol} recusado (somente http loopback); nenhuma requisição foi feita`;
  if (!LOOPBACK_HOSTS.has(url.hostname)) return `BASE_URL fora do loopback (${url.hostname}) recusado; nenhuma requisição foi feita`;
  if (url.username || url.password) return 'BASE_URL com credenciais embutidas recusado; nenhuma requisição foi feita';
  if (url.pathname !== '/' || url.search || url.hash) return 'BASE_URL deve conter somente a origem (sem path, query ou hash); nenhuma requisição foi feita';
  if (url.port === MAIN_STACK_PORT) return `BASE_URL usa a porta ${MAIN_STACK_PORT} (stack principal), proibida para este QA`;
  if (!secretsDir) return 'SECRETS_DIR não definido: senha sintética precisa de caminho explícito';
  return false;
}

function targetOrigin(raw) {
  return new URL(raw).origin;
}

const TARGET = process.env.BASE_URL ?? '';
const SECRETS_DIR = process.env.SECRETS_DIR ?? '';
const SKIP_REASON = targetSkipReason(TARGET, SECRETS_DIR);
const opts = { skip: SKIP_REASON };
const ORIGIN = SKIP_REASON ? '' : targetOrigin(TARGET);

test('CTT-20 · validação pura do alvo aceita só loopback http e recusa o resto (sem rede)', async () => {
  const dir = '/caminho/sintetico';
  const accepted = [
    ['http://127.0.0.1:18280', 'http://127.0.0.1:18280'],
    ['http://localhost:18281', 'http://localhost:18281'],
    ['http://localhost:18281/', 'http://localhost:18281'],
    ['http://[::1]:18282', 'http://[::1]:18282'],
    ['http://[::1]:18282/', 'http://[::1]:18282'],
  ];
  for (const [u, origin] of accepted) {
    assert.equal(targetSkipReason(u, dir), false, `aceito: ${u}`);
    assert.equal(targetOrigin(u), origin, `origem normalizada de ${u}`);
    assert.equal(new URL('/api/me', origin).href, `${origin}/api/me`, `requisição sem barra dupla para ${u}`);
    assert.equal(new URL('/api/contacts/x/timeline?filter=all', targetOrigin(u)).href, `${origin}/api/contacts/x/timeline?filter=all`, `query preservada para ${u}`);
  }
  const rejected = [
    '', 'nao e url', 'https://127.0.0.1:18280', 'http://example.com:18280', 'http://10.0.0.5:18280',
    'http://127.0.0.1.nip.io:18280', 'http://user:senha@127.0.0.1:18280', 'http://127.0.0.1:18280/api',
    'http://127.0.0.1:18280/?x=1', 'http://127.0.0.1:18280/#h', 'http://127.0.0.1:18080', 'http://localhost:18080/',
  ];
  for (const u of rejected) {
    assert.notEqual(targetSkipReason(u, dir), false, `recusado: ${u}`);
  }
  assert.notEqual(targetSkipReason('http://127.0.0.1:18280', ''), false, 'sem SECRETS_DIR não roda');
});

const ORG_A = 'clinica-demo';
const ORG_B = 'clinica-qa';
const EMAIL = {
  master: 'coordenacao@clinica-demo.example.test',
  agenteA: 'agente.a@clinica-demo.example.test',
  consulta: 'consulta@clinica-demo.example.test',
  qaMaster: 'coordenacao@clinica-qa.example.test',
};
const NIL_UUID = '00000000-0000-0000-0000-000000000000';
const MS_MIN = 60_000;

let seedPassword = null;
function password() {
  if (seedPassword === null) seedPassword = readFileSync(join(SECRETS_DIR, 'seed_password.txt'), 'utf8').trim();
  return seedPassword;
}

async function call(method, path, { body, cookie } = {}) {
  const h = {};
  if (cookie) h.cookie = cookie;
  if (method !== 'GET') {
    h['content-type'] = 'application/json';
    h.origin = ORIGIN;
    h['sec-fetch-site'] = 'same-origin';
  }
  const res = await fetch(new URL(path, ORIGIN), {
    method,
    headers: h,
    body: method === 'GET' ? undefined : JSON.stringify(body ?? {}),
  });
  const raw = await res.text();
  let data = null;
  try { data = raw ? JSON.parse(raw) : null; } catch { data = null; }
  const line = (res.headers.getSetCookie?.() ?? []).find((c) => c.startsWith('ds_session='));
  return { status: res.status, data, cookie: line ? line.split(';')[0] : null };
}

async function login(orgSlug, email) {
  const r = await call('POST', '/api/auth/login', { body: { orgSlug, email, password: password() } });
  assert.equal(r.status, 200, `login ${orgSlug}/${email} deve funcionar no alvo QA`);
  const me = await call('GET', '/api/me', { cookie: r.cookie });
  assert.equal(me.status, 200);
  return { cookie: r.cookie, me: me.data };
}

// Fixture única por execução: contato novo sintético, mudança de status, duas atividades realizadas/programadas
// (uma programada concluída), e, se houver permissão e fila, uma conversa inbound simulada.
let fixturePromise = null;
function fixture() {
  if (!fixturePromise) fixturePromise = buildFixture();
  return fixturePromise;
}

async function buildFixture() {
  const actor = await login(ORG_A, EMAIL.agenteA);
  const master = await login(ORG_A, EMAIL.master);
  const stamp = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const phoneDigits = String(100000 + Math.floor(Math.random() * 900000));

  const created = await call('POST', '/api/contacts', {
    cookie: actor.cookie,
    body: { fullName: `Contato Sintético CTT20 ${stamp}`, phone: `00977${phoneDigits}` },
  });
  assert.equal(created.status, 201, 'fixture: contato sintético criado');
  const contactId = created.data.id;

  const qual = await call('GET', '/api/contact-qualification-options', { cookie: actor.cookie });
  assert.equal(qual.status, 200, 'fixture: opções de qualificação lidas');
  const defaultStatus = qual.data.defaults.status;
  const otherStatus = qual.data.items.status.find((o) => o.active && o.name !== defaultStatus)?.name ?? null;

  const reason = `Motivo sintético CTT20 ${stamp}`;
  let statusChange = null;
  if (otherStatus) {
    const patched = await call('PATCH', `/api/contacts/${contactId}`, {
      cookie: actor.cookie,
      body: { status: otherStatus, statusReason: reason },
    });
    assert.equal(patched.status, 200, 'fixture: mudança de status sintética');
    statusChange = { to: otherStatus, reason };
  }

  const descRealized = `Atividade realizada sintética ${stamp}`;
  const realized = await call('POST', `/api/contacts/${contactId}/activities`, {
    cookie: actor.cookie,
    body: {
      mode: 'realized', type: 'Ligação', description: descRealized,
      occurredAt: new Date(Date.now() - 2 * MS_MIN).toISOString(),
    },
  });
  assert.equal(realized.status, 201, 'fixture: atividade realizada criada');

  const scheduled = await call('POST', `/api/contacts/${contactId}/activities`, {
    cookie: actor.cookie,
    body: {
      mode: 'scheduled', type: 'Reunião Presencial', description: `Atividade programada sintética ${stamp}`,
      occurredAt: new Date(Date.now() + 60 * MS_MIN).toISOString(),
      reminderOffsetMinutes: 60, responsibleUserId: master.me.user.id,
    },
  });
  assert.equal(scheduled.status, 201, 'fixture: atividade programada criada');

  const toComplete = await call('POST', `/api/contacts/${contactId}/activities`, {
    cookie: actor.cookie,
    body: {
      mode: 'scheduled', type: 'Proposta/Orçamento', description: `Atividade a concluir sintética ${stamp}`,
      occurredAt: new Date(Date.now() + 90 * MS_MIN).toISOString(),
      reminderOffsetMinutes: 15, responsibleUserId: actor.me.user.id,
    },
  });
  assert.equal(toComplete.status, 201, 'fixture: atividade programada para concluir criada');
  const completed = await call('POST', `/api/contacts/${contactId}/activities/${toComplete.data.id}/complete`, { cookie: actor.cookie });
  assert.equal(completed.status, 200, 'fixture: atividade programada concluída');

  let conversationId = null;
  const queue = actor.me.scope?.queues?.[0];
  const canSimulate = actor.me.permissions.includes('conv.simulate');
  if (canSimulate && queue) {
    const inbound = await call('POST', '/api/channels/simulated/inbound', {
      cookie: actor.cookie,
      body: { queueId: queue.id, body: `Mensagem sintética CTT20 ${stamp}`, contactId },
    });
    assert.equal(inbound.status, 201, 'fixture: inbound simulado criado');
    conversationId = inbound.data.conversationId;
  }

  return {
    actor, master, contactId, statusChange, conversationId, canSimulate: canSimulate && !!queue,
    ids: {
      realized: `activity:${realized.data.id}`,
      scheduled: `activity:${scheduled.data.id}`,
      completed: `activity:${toComplete.data.id}`,
    },
    descRealized,
  };
}

function timeline(cookie, contactId, filter) {
  const q = filter ? `?filter=${filter}` : '';
  return call('GET', `/api/contacts/${contactId}/timeline${q}`, { cookie });
}

function activityIds(items) {
  return items.filter((x) => x.kind === 'activity').map((x) => x.id).sort();
}

function assertSortedDesc(items) {
  for (let i = 1; i < items.length; i++) {
    assert.ok(
      Date.parse(items[i - 1].occurredAt) >= Date.parse(items[i].occurredAt),
      `ordenação DESC quebrada entre índices ${i - 1} e ${i}`,
    );
  }
}

test('CTT-20 · filtro Todas inclui atividades de todos os estados e as demais fontes disponíveis', opts, async (t) => {
  const f = await fixture();
  const r = await timeline(f.actor.cookie, f.contactId, 'all');
  assert.equal(r.status, 200);
  assert.deepEqual(r.data.unavailableSources, ['E-mails', 'Flows', 'Agenda de Serviços'], 'fontes indisponíveis declaradas');
  assert.deepEqual(activityIds(r.data.items), [f.ids.realized, f.ids.scheduled, f.ids.completed].sort(), 'Todas: exatamente as três atividades da fixture');
  if (f.statusChange) {
    assert.ok(r.data.items.some((x) => x.kind === 'status' && x.label.endsWith(`→ ${f.statusChange.to}`) && x.description === f.statusChange.reason), 'Todas: mudança de status da fixture');
  } else {
    t.diagnostic('sem segunda opção de status ativa no alvo: mudança de status não provada');
  }
  if (f.conversationId) {
    assert.ok(r.data.items.some((x) => x.kind === 'conversation' && x.conversationId === f.conversationId), 'Todas: conversa da fixture');
    assert.ok(r.data.items.some((x) => x.kind === 'first_contact'), 'Todas: primeiro contato registrado pela conversa');
  } else {
    t.diagnostic('sem permissão conv.simulate ou fila no escopo: conversa e primeiro contato não provados');
  }
});

test('CTT-20 · filtro Programadas inclui apenas atividades programadas não concluídas', opts, async () => {
  const f = await fixture();
  const r = await timeline(f.actor.cookie, f.contactId, 'scheduled');
  assert.equal(r.status, 200);
  assert.deepEqual(activityIds(r.data.items), [f.ids.scheduled], 'Programadas: somente a programada pendente');
  assert.ok(r.data.items.every((x) => x.kind === 'activity'), 'Programadas: sem status, conversa ou primeiro contato');
  assert.ok(!r.data.items.some((x) => x.id === f.ids.realized || x.id === f.ids.completed), 'Programadas: exclui realizada e concluída');
});

test('CTT-20 · filtro Realizadas inclui atividades realizadas e concluídas, exclui pendentes', opts, async () => {
  const f = await fixture();
  const r = await timeline(f.actor.cookie, f.contactId, 'realized');
  assert.equal(r.status, 200);
  assert.deepEqual(activityIds(r.data.items), [f.ids.realized, f.ids.completed].sort(), 'Realizadas: realizada e concluída da fixture');
  assert.ok(r.data.items.every((x) => x.kind === 'activity'), 'Realizadas: sem fontes não-atividade');
  assert.ok(!r.data.items.some((x) => x.id === f.ids.scheduled), 'Realizadas: exclui a programada pendente');
});

test('CTT-20 · filtro Coletadas exclui atividades manuais e inclui eventos coletados', opts, async (t) => {
  const f = await fixture();
  const r = await timeline(f.actor.cookie, f.contactId, 'collected');
  assert.equal(r.status, 200);
  assert.equal(r.data.items.filter((x) => x.kind === 'activity').length, 0, 'Coletadas: nenhuma atividade manual');
  const allowed = new Set(['status', 'first_contact', 'conversation']);
  assert.ok(r.data.items.every((x) => allowed.has(x.kind)), 'Coletadas: apenas status, primeiro contato e conversa');
  if (f.statusChange) {
    assert.ok(r.data.items.some((x) => x.kind === 'status' && x.description === f.statusChange.reason), 'Coletadas: mudança de status da fixture');
  } else t.diagnostic('mudança de status não provada');
  if (f.conversationId) {
    assert.ok(r.data.items.some((x) => x.kind === 'conversation' && x.conversationId === f.conversationId), 'Coletadas: conversa da fixture');
  } else t.diagnostic('conversa não provada (sem conv.simulate ou fila)');
});

test('CTT-20 · ordenação cronológica DESC em todos os filtros, com posições conhecidas da fixture', opts, async () => {
  const f = await fixture();
  for (const filter of ['all', 'scheduled', 'realized', 'collected']) {
    const r = await timeline(f.actor.cookie, f.contactId, filter);
    assert.equal(r.status, 200, filter);
    assertSortedDesc(r.data.items);
  }
  const all = (await timeline(f.actor.cookie, f.contactId, 'all')).data.items;
  const pos = (id) => all.findIndex((x) => x.id === id);
  assert.ok(pos(f.ids.scheduled) < pos(f.ids.realized), 'programada (futura) vem antes da realizada de 2 min atrás');
  assert.ok(pos(f.ids.completed) < pos(f.ids.realized), 'concluída agora vem antes da realizada de 2 min atrás');
});

test('CTT-20 · descrição de atividade só aparece com contact.sensitive.read', opts, async (t) => {
  const f = await fixture();
  const r = await timeline(f.actor.cookie, f.contactId, 'realized');
  const item = r.data.items.find((x) => x.id === f.ids.realized);
  assert.equal(item?.description, f.descRealized, 'agente com permissão vê a descrição sintética');
  const consulta = await login(ORG_A, EMAIL.consulta);
  if (!consulta.me.permissions.includes('contact.read')) {
    const denied = await timeline(consulta.cookie, f.contactId, 'all');
    assert.equal(denied.status, 403, 'sem contact.read a timeline é negada');
    t.diagnostic('perfil consulta sem contact.read: validado apenas o 403');
    return;
  }
  const v = await timeline(consulta.cookie, f.contactId, 'all');
  assert.equal(v.status, 200);
  assert.deepEqual(activityIds(v.data.items), [f.ids.realized, f.ids.scheduled, f.ids.completed].sort(), 'visibilidade: mesmas atividades do contato');
  if (!consulta.me.permissions.includes('contact.sensitive.read')) {
    for (const a of v.data.items.filter((x) => x.kind === 'activity')) assert.equal(a.description, null, 'sem sensível: description null');
  } else t.diagnostic('consulta possui contact.sensitive.read: descrição não restringida neste alvo');
});

test('CTT-20 · conversas na linha do tempo exigem conv.view', opts, async (t) => {
  const f = await fixture();
  const consulta = await login(ORG_A, EMAIL.consulta);
  if (!consulta.me.permissions.includes('contact.read')) { t.diagnostic('consulta sem contact.read: teste não aplicável'); return; }
  const r = await timeline(consulta.cookie, f.contactId, 'collected');
  assert.equal(r.status, 200);
  if (!consulta.me.permissions.includes('conv.view')) {
    assert.equal(r.data.items.filter((x) => x.kind === 'conversation').length, 0, 'sem conv.view: nenhuma conversa');
  } else {
    const visible = new Set();
    for (const view of ['entrada', 'minhas', 'encerrados']) {
      const list = await call('GET', `/api/conversations?view=${view}`, { cookie: consulta.cookie });
      assert.equal(list.status, 200, `lista de conversas visíveis (${view})`);
      for (const conversation of list.data.items.filter((x) => x.contact.id === f.contactId)) visible.add(conversation.id);
    }
    const fromTimeline = r.data.items.filter((x) => x.kind === 'conversation').map((x) => x.conversationId).sort();
    assert.deepEqual(fromTimeline, [...visible].sort(), 'timeline contém somente as conversas visíveis em todas as visões');
  }
});

test('CTT-20 · isolamento: outra organização recebe 404 para contato da fixture, em todos os filtros', opts, async () => {
  const f = await fixture();
  const other = await login(ORG_B, EMAIL.qaMaster);
  for (const filter of [null, 'all', 'scheduled', 'realized', 'collected']) {
    const r = await timeline(other.cookie, f.contactId, filter);
    assert.equal(r.status, 404, `ORG_B não vê contato de ORG_A (filter=${filter})`);
    assert.equal(r.data?.items, undefined, 'resposta 404 não traz itens');
  }
});

test('CTT-20 · validação: filtro inválido, contato inexistente, malformado e sem autenticação', opts, async () => {
  const f = await fixture();
  assert.equal((await timeline(f.actor.cookie, f.contactId, 'unknown')).status, 400, 'filtro inválido → 400');
  assert.equal((await timeline(f.actor.cookie, NIL_UUID, 'all')).status, 404, 'contato inexistente → 404');
  assert.equal((await timeline(f.actor.cookie, 'nao-e-uuid', 'all')).status, 404, 'id malformado → 404');
  assert.equal((await timeline(null, f.contactId, 'all')).status, 401, 'sem sessão → 401');
});
