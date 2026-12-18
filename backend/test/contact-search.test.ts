import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { Writable } from 'node:stream';
import type pg from 'pg';
import { buildApp } from '../src/app.ts';
import type { AppConfig } from '../src/config.ts';
import { assertNoSearchQuery, parseContactSearchBody } from '../src/contact-search-input.ts';

// Dados sintéticos. Os canários são gerados a cada execução (node:crypto) e não podem aparecer em respostas de erro, logs ou URLs.
const ORIGIN = 'http://127.0.0.1:18080';

/** Sufixo aleatório por execução; nunca persistido nem exibido. */
const runtimeToken = (prefix: string) => `${prefix}-${randomBytes(6).toString('hex')}`;

/** CPF sintético de 11 dígitos com dígitos verificadores calculados na hora; não é exibido nem gravado. */
function syntheticCpf(): string {
  const d = Array.from(randomBytes(9), (b) => b % 10);
  if (d.every((x) => x === d[0])) d[0] = (d[0] + 1) % 10;
  for (let k = 9; k <= 10; k++) {
    let s = 0;
    for (let i = 0; i < k; i++) s += d[i] * (k + 1 - i);
    d[k] = ((s * 10) % 11) % 10;
  }
  return d.join('');
}

const CANARY = {
  term: runtimeToken('canario-termo-busca'),
  cpf: syntheticCpf(),
  phone: '00977000111',
  email: `canario.busca.${randomBytes(6).toString('hex')}@qa.example.test`,
  filter: runtimeToken('canario-filtro'),
  token: runtimeToken('canario-sessao'),
};

const CFG: AppConfig = {
  env: 'development',
  port: 3000,
  publicOrigin: ORIGIN,
  cookieSecure: false,
  sessionTtlHours: 8,
  simulatedChannel: false,
  db: { host: 'db', port: 5432, database: 'doctorsale', user: 'doctorsale_app', password: 'nao-usado' },
};

// Hash inerte: os testes de busca não passam pelo login.
const DUMMY_HASH = 'nao-usado';

const ORG_ID = '11111111-1111-4111-8111-111111111111';
const USER_ID = '22222222-2222-4222-8222-222222222222';
const SESSION_ID = '33333333-3333-4333-8333-333333333333';

type Row = Record<string, unknown>;
type Call = { sql: string; values: unknown[] };

/** Pool falso com sessão válida. Cada consulta fica registrada; nenhuma conexão real é aberta. */
function authPool(opts: {
  orgType: 'saude' | 'negocios'; permissions: string[]; permissionsAfterAccessLock?: string[];
  contactExists?: boolean; duplicateOnCreate?: boolean;
}) {
  const calls: Call[] = [];
  const respond = (sql: string): Row[] => {
    if (opts.duplicateOnCreate && sql.startsWith('INSERT INTO public.contacts')) {
      throw Object.assign(new Error('conflito sintético'), { code: '23505' });
    }
    if (opts.duplicateOnCreate && sql.startsWith('SELECT ct.id, ct.full_name,')) {
      return [{ id: '55555555-5555-4555-8555-555555555555', full_name: 'Contato sintético existente', match_field: 'telefone' }];
    }
    if (sql.includes('session_resolve')) return [{ session_id: SESSION_ID, org_id: ORG_ID, user_id: USER_ID }];
    if (sql.includes('FROM public.users u JOIN public.access_profiles p')) {
      return [{
        id: USER_ID, full_name: 'Usuário Sintético', status: 'ativo', profile_id: '44444444-4444-4444-8444-444444444444',
        profile_name: 'Agente sintético', is_master: false, profile_active: true, conversation_view: 'none', contact_view: 'all',
      }];
    }
    if (sql.includes('SELECT kind,name FROM public.contact_qualification_options')) {
      return [{ kind: 'status', name: 'Ativo' }, { kind: 'relationship', name: 'Paciente' }, { kind: 'category', name: 'Lead' }];
    }
    if (sql.includes('SELECT active FROM public.contact_qualification_options')) return [{ active: true }];
    if (sql.includes('access_profile_permissions')) {
      const afterAccessLock = calls.some((call) => call.sql.includes('pg_advisory_xact_lock_shared'));
      const permissions = afterAccessLock ? opts.permissionsAfterAccessLock ?? opts.permissions : opts.permissions;
      return permissions.map((permission) => ({ permission }));
    }
    if (sql.includes('FROM public.organizations')) return [{ name: 'Organização Sintética', slug: 'org-sintetica', org_type: opts.orgType }];
    if (opts.contactExists && sql.includes('FROM public.contacts')) return [{ '?column?': 1 }];
    return [];
  };
  const run = async (sql: string, values: unknown[] = []) => {
    calls.push({ sql, values });
    const rows = respond(sql);
    return { rows, rowCount: rows.length };
  };
  const client = { query: run, release() {} };
  const pool = {
    query: run,
    async connect() { return client; },
    on() { return this; },
  };
  return { pool: pool as unknown as pg.Pool, calls };
}

function captureStream() {
  const chunks: string[] = [];
  const stream = new Writable({
    write(chunk, _enc, cb) { chunks.push(chunk.toString()); cb(); },
  });
  return { stream, text: () => chunks.join('') };
}

const AUTH_HEADERS = { origin: ORIGIN, cookie: `ds_session=${CANARY.token}` };
const searchCalls = (calls: Call[]) => calls.filter((c) => c.sql.includes('FROM public.contacts ct'));

// ---------- Corpo: formato e tipos ----------

test('corpo que não é objeto JSON é recusado', () => {
  for (const body of [null, [], ['term'], 'texto', 42, true]) {
    assert.throws(() => parseContactSearchBody(body), (err: { status?: number; code?: string }) =>
      err.status === 400 && err.code === 'validation_error');
  }
});

test('by é obrigatório e restrito ao enum', () => {
  assert.throws(() => parseContactSearchBody({ q: 'abc' }), /Modo de busca inválido/);
  assert.throws(() => parseContactSearchBody({ by: 'nome' }), /Modo de busca inválido/);
  assert.throws(() => parseContactSearchBody({ by: ['name'] }), /Modo de busca inválido/);
  for (const by of ['phone', 'cpf', 'name', 'email', 'term']) {
    assert.equal(parseContactSearchBody({ by }).by, by);
  }
});

test('campos com tipo errado são recusados sem ecoar o valor', () => {
  const cases: Record<string, unknown>[] = [
    { by: 'term', q: 123 },
    { by: 'term', q: ['a'] },
    { by: 'term', q: null },
    { by: 'term', status: { x: CANARY.filter } },
    { by: 'term', convenio: 7 },
    { by: 'term', cursor: false },
    { by: 'term', firstContact: 'true' },
    { by: 'term', firstContact: 1 },
    { by: 'term', dir: 'ASC' },
    { by: 'term', dir: 'desc ' },
    { by: 'term', sort: 9 },
  ];
  for (const body of cases) {
    assert.throws(() => parseContactSearchBody(body), (err: { status?: number; message?: string }) => {
      assert.equal(err.status, 400);
      assert.ok(!String(err.message).includes(CANARY.filter), 'mensagem não ecoa o valor');
      return true;
    });
  }
});

test('campo desconhecido no corpo é recusado sem ecoar o nome nem o valor', () => {
  assert.throws(() => parseContactSearchBody({ by: 'term', [CANARY.term]: CANARY.filter }), (err: { message?: string }) => {
    assert.ok(!String(err.message).includes(CANARY.term));
    assert.ok(!String(err.message).includes(CANARY.filter));
    return true;
  });
});

test('campos válidos recebem padrões e são aparados', () => {
  const v = parseContactSearchBody({ by: 'term', q: '  Ana  ', status: ' ativo ', firstContact: true, dir: 'desc' });
  assert.deepEqual(v, {
    by: 'term', q: 'Ana', status: 'ativo', origin: '', relationship: '', category: '', convenio: '',
    firstContact: true, sort: 'name', dir: 'desc', cursor: '',
  });
  const d = parseContactSearchBody({ by: 'phone' });
  assert.equal(d.dir, 'asc');
  assert.equal(d.firstContact, false);
});

// ---------- URL: nenhum parâmetro de busca ----------

test('URL sem query string é aceita', () => {
  assert.doesNotThrow(() => assertNoSearchQuery('/api/contacts/search'));
});

test('qualquer parâmetro na URL é recusado, inclusive repetido ou desconhecido', () => {
  for (const url of [
    `/api/contacts/search?by=term`,
    `/api/contacts/search?q=${CANARY.term}`,
    `/api/contacts/search?q=a&q=b`,
    `/api/contacts/search?status[]=x`,
    `/api/contacts/search?qualquer=1`,
  ]) {
    assert.throws(() => assertNoSearchQuery(url), (err: { status?: number; message?: string }) => {
      assert.equal(err.status, 400);
      assert.ok(!String(err.message).includes(CANARY.term));
      return true;
    });
  }
});

// ---------- Rotas ----------

test('GET antigo com termos na URL não é mais rota de busca: responde 404 sem executar a busca', async () => {
  const { pool, calls } = authPool({ orgType: 'saude', permissions: ['contact.read'] });
  const app = buildApp(CFG, pool, 'x', DUMMY_HASH, captureStream().stream);
  try {
    const res = await app.inject({
      method: 'GET', url: `/api/contacts/search?by=term&q=${CANARY.term}`, headers: AUTH_HEADERS,
    });
    assert.equal(res.statusCode, 404);
    assert.equal(searchCalls(calls).length, 0);
  } finally {
    await app.close();
  }
});

test('data de nascimento exige contact.sensitive.read ao criar e editar contato', async () => {
  const { pool } = authPool({ orgType: 'saude', permissions: ['contact.read', 'contact.write'], contactExists: true });
  const app = buildApp(CFG, pool, 'x', DUMMY_HASH, captureStream().stream);
  try {
    const created = await app.inject({
      method: 'POST', url: '/api/contacts', headers: AUTH_HEADERS,
      payload: { fullName: `Contato ${CANARY.term}`, phone: CANARY.phone, birthDate: '1990-01-02' },
    });
    assert.equal(created.statusCode, 403);

    const updated = await app.inject({
      method: 'PATCH', url: '/api/contacts/99999999-9999-4999-8999-999999999999', headers: AUTH_HEADERS,
      payload: { birthDate: '1990-01-02' },
    });
    assert.equal(updated.statusCode, 403);
  } finally {
    await app.close();
  }
});

test('verificação de similaridade sem CPF não consulta contact_sensitive', async () => {
  const { pool, calls } = authPool({ orgType: 'saude', permissions: ['contact.write', 'contact.read'] });
  const app = buildApp(CFG, pool, 'x', DUMMY_HASH, captureStream().stream);
  try {
    const res = await app.inject({
      method: 'POST', url: '/api/contacts/similar', headers: AUTH_HEADERS,
      payload: { fullName: `Contato ${CANARY.term}`, phone: CANARY.phone },
    });
    assert.equal(res.statusCode, 200, res.body);
    const query = searchCalls(calls).find((c) => c.sql.includes('contact_similarity_normalize'));
    assert.ok(query, 'consulta de similaridade deveria executar');
    assert.ok(!query.sql.includes('contact_sensitive'));
    assert.ok(!query.sql.includes('cpf_digits'));
    assert.ok(!query.values.includes(CANARY.cpf));
  } finally {
    await app.close();
  }
});

test('verificação de similaridade exige leitura e nega perfil apenas de escrita antes da consulta', async () => {
  const { pool, calls } = authPool({ orgType: 'saude', permissions: ['contact.write'] });
  const app = buildApp(CFG, pool, 'x', DUMMY_HASH, captureStream().stream);
  try {
    const res = await app.inject({
      method: 'POST', url: '/api/contacts/similar', headers: AUTH_HEADERS,
      payload: { fullName: `Contato ${CANARY.term}`, phone: CANARY.phone },
    });
    assert.equal(res.statusCode, 403, res.body);
    assert.ok(!searchCalls(calls).some((c) => c.sql.includes('contact_similarity_normalize')),
      'a negação precisa ocorrer antes da consulta de candidatos');
    assert.ok(!res.body.includes(CANARY.term));
    assert.ok(!res.body.includes(CANARY.phone));
  } finally {
    await app.close();
  }
});

test('verificação de similaridade com CPF mantém a consulta protegida por grant', async () => {
  const { pool, calls } = authPool({ orgType: 'saude', permissions: ['contact.write', 'contact.read', 'contact.sensitive.read'] });
  const app = buildApp(CFG, pool, 'x', DUMMY_HASH, captureStream().stream);
  try {
    const res = await app.inject({
      method: 'POST', url: '/api/contacts/similar', headers: AUTH_HEADERS,
      payload: { fullName: `Contato ${CANARY.term}`, phone: CANARY.phone, cpf: CANARY.cpf },
    });
    assert.equal(res.statusCode, 200, res.body);
    const query = searchCalls(calls).find((c) => c.sql.includes('contact_similarity_normalize'));
    assert.ok(query, 'consulta de similaridade deveria executar');
    assert.ok(query.sql.includes('contact_sensitive'));
    assert.ok(query.sql.includes('cpf_digits'));
    assert.ok(query.values.includes(CANARY.cpf));
  } finally {
    await app.close();
  }
});

test('similaridade com CPF revalida contact.sensitive.read após o lock de acesso', async () => {
  const { pool, calls } = authPool({
    orgType: 'saude',
    permissions: ['contact.write', 'contact.read', 'contact.sensitive.read'],
    permissionsAfterAccessLock: ['contact.write', 'contact.read'],
  });
  const app = buildApp(CFG, pool, 'x', DUMMY_HASH, captureStream().stream);
  try {
    const res = await app.inject({
      method: 'POST', url: '/api/contacts/similar', headers: AUTH_HEADERS,
      payload: { fullName: `Contato ${CANARY.term}`, phone: CANARY.phone, cpf: CANARY.cpf },
    });
    assert.equal(res.statusCode, 403, res.body);
    assert.ok(calls.some((call) => call.sql.includes('pg_advisory_xact_lock_shared')),
      'a rota deve serializar a leitura contra alterações concorrentes de grants');
    assert.ok(!searchCalls(calls).some((call) => call.sql.includes('contact_similarity_normalize')),
      'a busca de candidatos não pode executar depois da revogação');
    assert.ok(!calls.some((call) => call.sql.includes('contact_sensitive') || call.sql.includes('cpf_digits')),
      'o CPF não pode ser consultado depois da revogação do grant sensível');
  } finally {
    await app.close();
  }
});

test('resposta de conflito de criação sem CPF não consulta contact_sensitive', async () => {
  const { pool, calls } = authPool({ orgType: 'saude', permissions: ['contact.write', 'contact.read'], duplicateOnCreate: true });
  const app = buildApp(CFG, pool, 'x', DUMMY_HASH, captureStream().stream);
  try {
    const res = await app.inject({
      method: 'POST', url: '/api/contacts', headers: AUTH_HEADERS,
      payload: { fullName: `Contato ${CANARY.term}`, phone: CANARY.phone, confirmSimilar: true },
    });
    assert.equal(res.statusCode, 409, res.body);
    const query = calls.find((c) => c.sql.startsWith('SELECT ct.id, ct.full_name,'));
    assert.ok(query, 'consulta de conflito deveria executar');
    assert.ok(!query.sql.includes('contact_sensitive'));
    assert.ok(!query.sql.includes('cpf_digits'));
    assert.ok(!query.values.includes(CANARY.cpf));
  } finally {
    await app.close();
  }
});

test('resposta de conflito de criação consulta CPF somente com grant e CPF enviado', async () => {
  const { pool, calls } = authPool({ orgType: 'saude', permissions: ['contact.write', 'contact.read', 'contact.sensitive.read'], duplicateOnCreate: true });
  const app = buildApp(CFG, pool, 'x', DUMMY_HASH, captureStream().stream);
  try {
    const res = await app.inject({
      method: 'POST', url: '/api/contacts', headers: AUTH_HEADERS,
      payload: { fullName: `Contato ${CANARY.term}`, phone: CANARY.phone, cpf: CANARY.cpf, confirmSimilar: true },
    });
    assert.equal(res.statusCode, 409, res.body);
    const query = calls.find((c) => c.sql.startsWith('SELECT ct.id, ct.full_name,'));
    assert.ok(query, 'consulta de conflito deveria executar');
    assert.ok(query.sql.includes('contact_sensitive'));
    assert.ok(query.sql.includes('cpf_digits'));
    assert.ok(query.values.includes(CANARY.cpf));
  } finally {
    await app.close();
  }
});

test('histórico do contato filtra data de nascimento sem contact.sensitive.read', async () => {
  const { pool, calls } = authPool({ orgType: 'saude', permissions: ['contact.read'], contactExists: true });
  const app = buildApp(CFG, pool, 'x', DUMMY_HASH, captureStream().stream);
  try {
    const res = await app.inject({
      method: 'GET', url: '/api/contacts/99999999-9999-4999-8999-999999999999/change-history', headers: AUTH_HEADERS,
    });
    assert.equal(res.statusCode, 200);
    const history = calls.find((call) => call.sql.includes('FROM public.contact_change_history h'));
    assert.ok(history, 'consulta ao histórico ocorreu');
    assert.ok(Array.isArray(history.values[2]));
    assert.equal((history.values[2] as string[]).includes('birthDate'), false);
  } finally {
    await app.close();
  }
});

test('card de contato sem contact.sensitive.read não seleciona nascimento, CPF, Saúde ou observações', async () => {
  const { pool, calls } = authPool({ orgType: 'saude', permissions: ['contact.read'], contactExists: true });
  const app = buildApp(CFG, pool, 'x', DUMMY_HASH, captureStream().stream);
  try {
    const res = await app.inject({ method: 'GET', url: '/api/contacts/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', headers: AUTH_HEADERS });
    assert.equal(res.statusCode, 200);
    assert.equal(res.json().birthDate, null);
    assert.equal(res.json().cpf, null);
    assert.equal(res.json().health, null);
    assert.equal(res.json().observations, null);
    const cardQuery = calls.find((c) => c.sql.includes('FROM public.contacts ct') && c.sql.includes('AS health_age'))?.sql;
    assert.ok(cardQuery);
    assert.ok(!cardQuery.includes('contact_sensitive'));
    assert.ok(!cardQuery.includes('contact_observations'));
    assert.ok(!cardQuery.includes('ct.birth_date'));
    assert.ok(!cardQuery.includes('cs.cpf_digits'));
  } finally {
    await app.close();
  }
});

test('card de contato com contact.sensitive.read seleciona dados permitidos', async () => {
  const { pool, calls } = authPool({ orgType: 'saude', permissions: ['contact.read', 'contact.sensitive.read'], contactExists: true });
  const app = buildApp(CFG, pool, 'x', DUMMY_HASH, captureStream().stream);
  try {
    const res = await app.inject({ method: 'GET', url: '/api/contacts/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', headers: AUTH_HEADERS });
    assert.equal(res.statusCode, 200);
    const cardQuery = calls.find((c) => c.sql.includes('FROM public.contacts ct') && c.sql.includes('AS health_age'))?.sql;
    assert.ok(cardQuery);
    assert.ok(cardQuery.includes('contact_sensitive'));
    assert.ok(cardQuery.includes('contact_observations'));
    assert.ok(cardQuery.includes('ct.birth_date'));
    assert.ok(cardQuery.includes('cs.cpf_digits'));
  } finally {
    await app.close();
  }
});

test('POST com corpo válido responde no formato existente e não usa a URL para termos', async () => {
  const { pool, calls } = authPool({ orgType: 'saude', permissions: ['contact.read'] });
  const app = buildApp(CFG, pool, 'x', DUMMY_HASH, captureStream().stream);
  try {
    const res = await app.inject({
      method: 'POST', url: '/api/contacts/search', headers: AUTH_HEADERS,
      payload: { by: 'term', q: CANARY.term, firstContact: true, sort: 'name', dir: 'asc' },
    });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.json(), { items: [], nextCursor: null });
    const search = searchCalls(calls);
    assert.equal(search.length, 1);
    assert.ok(search[0].values.includes(`%${CANARY.term}%`), 'o termo chega como parâmetro SQL, não pela URL');
  } finally {
    await app.close();
  }
});

test('POST com parâmetro na URL é recusado antes de qualquer consulta de busca', async () => {
  const { pool, calls } = authPool({ orgType: 'saude', permissions: ['contact.read'] });
  const app = buildApp(CFG, pool, 'x', DUMMY_HASH, captureStream().stream);
  try {
    const res = await app.inject({
      method: 'POST', url: `/api/contacts/search?q=${CANARY.term}`, headers: AUTH_HEADERS,
      payload: { by: 'term', q: CANARY.term },
    });
    assert.equal(res.statusCode, 400);
    assert.ok(!res.body.includes(CANARY.term));
    assert.equal(searchCalls(calls).length, 0);
  } finally {
    await app.close();
  }
});

test('POST sem contact.read responde 403 e não lê o corpo para busca', async () => {
  const { pool, calls } = authPool({ orgType: 'saude', permissions: [] });
  const app = buildApp(CFG, pool, 'x', DUMMY_HASH, captureStream().stream);
  try {
    const res = await app.inject({
      method: 'POST', url: '/api/contacts/search', headers: AUTH_HEADERS,
      payload: { by: 'term', q: CANARY.term },
    });
    assert.equal(res.statusCode, 403);
    assert.equal(searchCalls(calls).length, 0);
  } finally {
    await app.close();
  }
});

test('busca por CPF sem contact.sensitive.read não toca o CPF e responde vazio', async () => {
  const { pool, calls } = authPool({ orgType: 'saude', permissions: ['contact.read'] });
  const app = buildApp(CFG, pool, 'x', DUMMY_HASH, captureStream().stream);
  try {
    const res = await app.inject({
      method: 'POST', url: '/api/contacts/search', headers: AUTH_HEADERS,
      payload: { by: 'cpf', q: CANARY.cpf },
    });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.json(), { items: [], nextCursor: null });
    assert.equal(searchCalls(calls).filter((c) => c.sql.includes('cpf_digits')).length, 0);
  } finally {
    await app.close();
  }
});

test('busca comum sem contact.sensitive.read não junta nem referencia CPF sensível', async () => {
  const { pool, calls } = authPool({ orgType: 'saude', permissions: ['contact.read'] });
  const app = buildApp(CFG, pool, 'x', DUMMY_HASH, captureStream().stream);
  try {
    const res = await app.inject({
      method: 'POST', url: '/api/contacts/search', headers: AUTH_HEADERS,
      payload: { by: 'term', q: CANARY.term },
    });
    assert.equal(res.statusCode, 200, res.body);
    const query = searchCalls(calls).find((c) => c.sql.includes('FROM public.contacts ct'));
    assert.ok(query, 'consulta comum deveria executar');
    assert.ok(!query.sql.includes('contact_sensitive'));
    assert.ok(!query.sql.includes('cpf_digits'));
    assert.ok(!query.sql.includes('sj.'));
  } finally {
    await app.close();
  }
});

test('busca textual com CPF habilitado conserva o placeholder de autorização e o JOIN', async () => {
  const { pool, calls } = authPool({ orgType: 'saude', permissions: ['contact.read', 'contact.sensitive.read'] });
  const app = buildApp(CFG, pool, 'x', DUMMY_HASH, captureStream().stream);
  try {
    const res = await app.inject({
      method: 'POST', url: '/api/contacts/search', headers: AUTH_HEADERS,
      payload: { by: 'term', q: CANARY.term },
    });
    assert.equal(res.statusCode, 200, res.body);
    const query = searchCalls(calls).find((c) => c.sql.includes('FROM public.contacts ct'));
    assert.ok(query, 'busca textual deveria executar');
    assert.ok(query.sql.includes('contact_sensitive'));
    assert.ok(query.sql.includes('$4::boolean'));
    assert.equal(query.values[3], true);
  } finally {
    await app.close();
  }
});

test('busca direta por CPF junta contact_sensitive com contact.sensitive.read', async () => {
  const { pool, calls } = authPool({ orgType: 'negocios', permissions: ['contact.read', 'contact.sensitive.read'] });
  const app = buildApp(CFG, pool, 'x', DUMMY_HASH, captureStream().stream);
  try {
    const res = await app.inject({
      method: 'POST', url: '/api/contacts/search', headers: AUTH_HEADERS,
      payload: { by: 'cpf', q: CANARY.cpf },
    });
    assert.equal(res.statusCode, 200, res.body);
    const query = searchCalls(calls).find((c) => c.sql.includes('FROM public.contacts ct'));
    assert.ok(query, 'consulta por CPF deveria executar com grant');
    assert.ok(query.sql.includes('contact_sensitive'));
    assert.ok(query.sql.includes('cpf_digits'));
  } finally {
    await app.close();
  }
});

test('filtro de convênio exige contact.sensitive.read', async () => {
  const { pool, calls } = authPool({ orgType: 'saude', permissions: ['contact.read'] });
  const app = buildApp(CFG, pool, 'x', DUMMY_HASH, captureStream().stream);
  try {
    const res = await app.inject({
      method: 'POST', url: '/api/contacts/search', headers: AUTH_HEADERS,
      payload: { by: 'term', q: CANARY.term, convenio: CANARY.filter },
    });
    assert.equal(res.statusCode, 403);
    assert.equal(searchCalls(calls).length, 0);
  } finally {
    await app.close();
  }
});

test('filtro de convênio em organização de Negócios é recusado', async () => {
  const { pool, calls } = authPool({ orgType: 'negocios', permissions: ['contact.read', 'contact.sensitive.read'] });
  const app = buildApp(CFG, pool, 'x', DUMMY_HASH, captureStream().stream);
  try {
    const res = await app.inject({
      method: 'POST', url: '/api/contacts/search', headers: AUTH_HEADERS,
      payload: { by: 'term', q: CANARY.term, convenio: CANARY.filter },
    });
    assert.equal(res.statusCode, 400);
    assert.ok(!res.body.includes(CANARY.filter));
    assert.equal(searchCalls(calls).length, 0);
  } finally {
    await app.close();
  }
});

test('ordenação por convênio sem contact.sensitive.read é recusada', async () => {
  const { pool, calls } = authPool({ orgType: 'saude', permissions: ['contact.read'] });
  const app = buildApp(CFG, pool, 'x', DUMMY_HASH, captureStream().stream);
  try {
    const res = await app.inject({
      method: 'POST', url: '/api/contacts/search', headers: AUTH_HEADERS,
      payload: { by: 'term', q: CANARY.term, sort: 'convenio' },
    });
    assert.equal(res.statusCode, 400);
    assert.equal(searchCalls(calls).length, 0);
  } finally {
    await app.close();
  }
});

test('cursor em busca direta por telefone é recusado', async () => {
  const { pool } = authPool({ orgType: 'saude', permissions: ['contact.read'] });
  const app = buildApp(CFG, pool, 'x', DUMMY_HASH, captureStream().stream);
  try {
    const res = await app.inject({
      method: 'POST', url: '/api/contacts/search', headers: AUTH_HEADERS,
      payload: { by: 'phone', q: CANARY.phone, cursor: 'qualquer' },
    });
    assert.equal(res.statusCode, 400);
  } finally {
    await app.close();
  }
});

test('exportação CSV comum não consulta contact_sensitive', async () => {
  const { pool, calls } = authPool({ orgType: 'saude', permissions: ['contact.read', 'contact.export'] });
  const app = buildApp(CFG, pool, 'x', DUMMY_HASH, captureStream().stream);
  try {
    const res = await app.inject({ method: 'POST', url: '/api/contacts/export.csv', headers: AUTH_HEADERS, payload: {} });
    assert.equal(res.statusCode, 200);
    const exportQuery = calls.find((c) => c.sql.includes('FROM public.contacts ct') && c.sql.includes('LIMIT 50001'))?.sql;
    assert.ok(exportQuery);
    assert.ok(!exportQuery.includes('contact_sensitive'));
    assert.ok(!exportQuery.includes('cs.convenio'));
  } finally {
    await app.close();
  }
});

test('filtro de convênio na exportação lê contact_sensitive só com grant', async () => {
  const { pool, calls } = authPool({ orgType: 'saude', permissions: ['contact.read', 'contact.export', 'contact.sensitive.read'] });
  const app = buildApp(CFG, pool, 'x', DUMMY_HASH, captureStream().stream);
  try {
    const res = await app.inject({ method: 'POST', url: '/api/contacts/export.csv', headers: AUTH_HEADERS, payload: { convenio: 'Convênio sintético' } });
    assert.equal(res.statusCode, 200);
    const exportQuery = calls.find((c) => c.sql.includes('FROM public.contacts ct') && c.sql.includes('LIMIT 50001'))?.sql;
    assert.ok(exportQuery);
    assert.ok(exportQuery.includes('contact_sensitive'));
    assert.ok(exportQuery.includes('cs.convenio=$10'));
  } finally {
    await app.close();
  }
});

test('filtro sensível na exportação é recusado antes da consulta sem grant', async () => {
  const { pool, calls } = authPool({ orgType: 'saude', permissions: ['contact.read', 'contact.export'] });
  const app = buildApp(CFG, pool, 'x', DUMMY_HASH, captureStream().stream);
  try {
    const res = await app.inject({ method: 'POST', url: '/api/contacts/export.csv', headers: AUTH_HEADERS, payload: { convenio: 'Convênio sintético' } });
    assert.equal(res.statusCode, 403);
    assert.equal(calls.filter((c) => c.sql.includes('FROM public.contacts ct')).length, 0);
  } finally {
    await app.close();
  }
});

test('registros de log não contêm termos, filtros, CPF nem telefone da requisição', async () => {
  const { pool } = authPool({ orgType: 'saude', permissions: ['contact.read'] });
  const out = captureStream();
  const app = buildApp(CFG, pool, 'x', DUMMY_HASH, out.stream);
  try {
    await app.inject({
      method: 'POST', url: '/api/contacts/search', headers: AUTH_HEADERS,
      payload: { by: 'term', q: CANARY.term, status: CANARY.filter, cursor: CANARY.phone },
    });
    await app.inject({
      method: 'POST', url: '/api/contacts/search', headers: AUTH_HEADERS,
      payload: { by: 'email', q: CANARY.email, origin: CANARY.cpf },
    });
    const logs = out.text();
    for (const value of Object.values(CANARY)) assert.ok(!logs.includes(value), 'log não deve conter valores da busca');
  } finally {
    await app.close();
  }
});
