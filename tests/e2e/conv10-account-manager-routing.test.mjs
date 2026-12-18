// CONV-10 (regra local): gerente de contas no roteamento da entrada simulada, pela API real.
// Fonte da regra: docs/architecture/DECISIONS-DELEGATED-2026-12-08.md (BL-03/CONV-09/10) e
// docs/product/recursos-e-configuracoes.md (CONV-10). Gerente disponível e elegível recebe a conversa; gerente
// ativo offline/pausado aguarda na fila compatível conforme BL-03. Outros casos não elegíveis seguem CONV-08.
//
// Independência: o teste cria duas organizações sintéticas com sufixo aleatório (tenant A e tenant B), usuários com
// senha gerada nesta execução, canais, filas e grupos próprios. Não lê o seed principal nem SECRETS_DIR. Ao final,
// remove todas as linhas dessas duas organizações com DELETE filtrado por organization_id (sem
// session_replication_role; triggers e FKs ativos). Papel das fixtures e da limpeza: superusuário do contêiner descartável
// (docker exec como postgres), que é dono das tabelas; por isso o purge não depende de RLS. Ver QA do CONV-10.
//
// Oráculo da distribuição atual: antes de cada entrada, o teste calcula no banco o agente que a regra CONV-08
// escolheria sem gerente (menor carga, depois último recebimento, depois id) entre os membros do grupo
// habilitado com presença "available". Nos casos não elegíveis, a atribuição deve ser exatamente esse agente.
//
// Guardas: BASE_URL em loopback, porta diferente de 18080; DOCTORSALE_TEST_DB_CONTAINER com nome doctorsale-test-*,
// em execução, rótulo com.doctorsale.test=true, dados em tmpfs, sem volume persistente e secrets só em bind somente
// leitura (os secrets pertencem ao stack descartável, não são lidos por este arquivo).
//
// Execução (ambiente descartável; NUNCA a porta 18080):
//   BASE_URL=http://127.0.0.1:18290 DOCTORSALE_TEST_DB_CONTAINER=doctorsale-test-conv10-pg \
//     node --test --test-concurrency=1 tests/e2e/conv10-account-manager-routing.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const BASE = process.env.BASE_URL ?? '';
const testDbContainer = process.env.DOCTORSALE_TEST_DB_CONTAINER;
const testApiContainer = process.env.DOCTORSALE_TEST_API_CONTAINER;
const qaProject = process.env.DOCTORSALE_E2E_QA_PROJECT;
const BACKEND_DIR = fileURLToPath(new URL('../../backend/', import.meta.url));
const TAG = randomUUID().slice(0, 8);
const SLUG_A = `conv10-a-${TAG}`;
const SLUG_B = `conv10-b-${TAG}`;
const PASSWORD = `Conv10-${randomUUID()}`; // gerada nesta execução; nunca gravada em arquivo nem impressa

function verifyDisposableEnvironment() {
  assert.ok(BASE, 'defina BASE_URL explicitamente para a API descartável');
  const baseUrl = new URL(BASE);
  assert.ok(['127.0.0.1', 'localhost'].includes(baseUrl.hostname), 'o teste só aceita uma API em loopback');
  assert.match(baseUrl.port, /^\d+$/, 'BASE_URL precisa declarar a porta');
  assert.notEqual(baseUrl.port, '18080', 'a porta 18080 pertence ao Compose principal e não pode ser usada neste teste');
  assert.ok(testDbContainer, 'defina DOCTORSALE_TEST_DB_CONTAINER para um Postgres de teste descartável');
  if (!qaProject) assert.match(testDbContainer, /^doctorsale-test-[a-z0-9-]+$/, 'o nome do container deve começar com doctorsale-test-');
  const [container] = JSON.parse(execFileSync('docker', ['inspect', testDbContainer], { encoding: 'utf8' }));
  assert.equal(container.State?.Running, true, 'o Postgres de teste precisa estar em execução');
  if (qaProject) {
    assert.match(qaProject, /^doctorsale-[a-z0-9-]+$/, 'projeto QA explícito inválido');
    assert.equal(container.Config?.Labels?.['com.docker.compose.project'], qaProject, 'DB precisa pertencer exatamente ao projeto QA indicado');
    assert.equal(container.Config?.Labels?.['com.docker.compose.service'], 'db', 'container QA precisa ser o serviço db');
    assert.ok(testApiContainer, 'no projeto QA também indique o container api para hash sintético');
    const [api] = JSON.parse(execFileSync('docker', ['inspect', testApiContainer], { encoding: 'utf8' }));
    assert.equal(api.State?.Running, true, 'API QA precisa estar em execução');
    assert.equal(api.Config?.Labels?.['com.docker.compose.project'], qaProject, 'API precisa pertencer exatamente ao mesmo projeto QA');
    assert.equal(api.Config?.Labels?.['com.docker.compose.service'], 'api', 'container API QA inválido');
  } else {
    assert.equal(container.Config?.Labels?.['com.doctorsale.test'], 'true', 'o container precisa ter o rótulo com.doctorsale.test=true');
    assert.ok(Object.hasOwn(container.HostConfig?.Tmpfs ?? {}, '/var/lib/postgresql/data'), 'os dados do Postgres precisam ficar em tmpfs');
    const mounts = container.Mounts ?? [];
    assert.equal(mounts.some((m) => m.Type === 'volume'), false, 'o Postgres de teste não pode usar volumes persistentes');
    assert.equal(mounts.every((m) => m.Type === 'bind' && (m.Destination === '/run/secrets' || m.Destination.startsWith('/run/secrets/')) && m.RW === false), true,
      'só são permitidos secrets em bind mount somente leitura');
  }
}
verifyDisposableEnvironment();

// SQL fixo no banco descartável; argumentos seguem como array (sem shell).
function psql(sql) {
  return execFileSync('docker', ['exec', '-i', testDbContainer, 'psql', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres', '-d', 'doctorsale', '-tAc', sql],
    { encoding: 'utf8' }).trim();
}
function holdRevocation(sql) {
  const child = spawn('docker', ['exec', '-i', testDbContainer, 'psql', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres', '-d', 'doctorsale', '-At']);
  let output = '';
  let error = '';
  const ready = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('revogação sintética não confirmou o lock')), 5000);
    child.stdout.on('data', (chunk) => {
      output += chunk.toString();
      if (output.includes('REVOCATION_LOCK_HELD')) { clearTimeout(timer); resolve(); }
    });
    child.stderr.on('data', (chunk) => { error += chunk.toString(); });
    child.on('error', reject);
  });
  const done = new Promise((resolve, reject) => child.on('close', (code) => {
    if (code === 0) resolve();
    else reject(new Error(`revogação sintética falhou (${code}): ${error.slice(0, 300)}`));
  }));
  child.stdin.write(`BEGIN; ${sql}; SELECT 'REVOCATION_LOCK_HELD';\n`);
  let released = false;
  return { ready, done, release: () => { if (!released) { released = true; child.stdin.end('COMMIT;\n'); } } };
}
async function waitForAuthorizationLockWait() {
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline) {
    const waiting = psql(`SELECT count(*) FROM pg_stat_activity
      WHERE wait_event_type='Lock' AND query ILIKE '%pg_advisory_xact_lock_shared%'
        AND query ILIKE '%doctorsale:access-users:%'`);
    if (Number(waiting) > 0) return;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  throw new Error('requisição da API não aguardou o lock compartilhado de autorização');
}
const lit = (v) => `'${String(v).replace(/'/g, "''")}'`;

// Identidades sintéticas desta execução.
const ids = {
  orgA: randomUUID(), orgB: randomUUID(),
  chA: randomUUID(), chB: randomUUID(), entrada: randomUUID(), preferencial: randomUUID(), restrita: randomUUID(),
  master: randomUUID(), agenteA: randomUUID(), agenteB: randomUUID(), semFila: randomUUID(), outro: randomUUID(),
  groupA: randomUUID(),
};
const EMAIL = {
  master: `gerente-${TAG}@${SLUG_A}.example.test`,
  agenteA: `agente-a-${TAG}@${SLUG_A}.example.test`,
  agenteB: `agente-b-${TAG}@${SLUG_A}.example.test`,
  semFila: `sem-fila-${TAG}@${SLUG_A}.example.test`,
  outro: `outro-${TAG}@${SLUG_B}.example.test`,
};

// Hash de senha produzido pelo próprio código do backend (mesmo algoritmo do login).
function hashPassword(pw) {
  if (testApiContainer) return execFileSync('docker', ['exec', '-e', `CONV10_PW=${pw}`, testApiContainer, 'node', '--input-type=module', '-e',
    "import('./dist/security.js').then((m) => m.hashPassword(process.env.CONV10_PW)).then((h) => process.stdout.write(h))"], { encoding: 'utf8' });
  return execFileSync('node', ['--import', 'tsx', '-e',
    "import('./src/security.ts').then((m) => m.hashPassword(process.env.CONV10_PW)).then((h) => process.stdout.write(h))"],
  { cwd: BACKEND_DIR, env: { ...process.env, CONV10_PW: pw }, encoding: 'utf8' });
}

// HTTP mínimo, com Origin da própria origem em mutações, como um navegador faria.
async function call(method, path, { body, cookie } = {}) {
  const h = {};
  if (cookie) h.cookie = cookie;
  if (method !== 'GET') {
    h['content-type'] = 'application/json';
    h.origin = BASE;
    h['sec-fetch-site'] = 'same-origin';
  }
  const res = await fetch(BASE + path, { method, headers: h, body: method === 'GET' ? undefined : JSON.stringify(body ?? {}) });
  const raw = await res.text();
  let data = null;
  try { data = raw ? JSON.parse(raw) : null; } catch { data = null; }
  const line = (res.headers.getSetCookie?.() ?? []).find((c) => c.startsWith('ds_session=')) ?? null;
  return { status: res.status, data, raw, cookie: line ? line.split(';')[0] : null };
}
async function login(orgSlug, email) {
  const r = await call('POST', '/api/auth/login', { body: { orgSlug, email, password: PASSWORD } });
  assert.equal(r.status, 200, `login sintético deve funcionar (recebido ${r.status})`);
  assert.ok(r.cookie);
  const me = await call('GET', '/api/me', { cookie: r.cookie });
  return { cookie: r.cookie, me: me.data };
}

// Cria as duas organizações e seus usuários, numa única transação SQL.
function provision() {
  const hash = lit(hashPassword(PASSWORD));
  const profile = (org, name) => `(SELECT id FROM public.access_profiles WHERE organization_id=${lit(org)} AND name=${lit(name)})`;
  psql(`BEGIN;
    INSERT INTO public.organizations (id, slug, name, org_type) VALUES
      (${lit(ids.orgA)}, ${lit(SLUG_A)}, 'Organização sintética CONV-10 A', 'saude'),
      (${lit(ids.orgB)}, ${lit(SLUG_B)}, 'Organização sintética CONV-10 B', 'saude');
    SELECT public.access_create_default_profiles(${lit(ids.orgA)});
    SELECT public.access_create_default_profiles(${lit(ids.orgB)});
    INSERT INTO public.channels (id, organization_id, name, kind) VALUES
      (${lit(ids.chA)}, ${lit(ids.orgA)}, 'Canal sintético A', 'simulado'),
      (${lit(ids.chB)}, ${lit(ids.orgA)}, 'Canal sintético B', 'simulado');
    INSERT INTO public.queues (id, organization_id, channel_id, name, kind) VALUES
      (${lit(ids.entrada)}, ${lit(ids.orgA)}, ${lit(ids.chA)}, 'Entrada', 'entrada'),
      (${lit(ids.preferencial)}, ${lit(ids.orgA)}, ${lit(ids.chA)}, 'Preferencial', 'entrada'),
      (${lit(ids.restrita)}, ${lit(ids.orgA)}, ${lit(ids.chB)}, 'Retorno Restrito', 'restrita');
    INSERT INTO public.users (id, organization_id, email_norm, full_name, role, password_hash, profile_id) VALUES
      (${lit(ids.master)}, ${lit(ids.orgA)}, ${lit(EMAIL.master)}, 'Gerente sintético', 'master', ${hash}, ${profile(ids.orgA, 'Master')}),
      (${lit(ids.agenteA)}, ${lit(ids.orgA)}, ${lit(EMAIL.agenteA)}, 'Agente sintético A', 'agente', ${hash}, ${profile(ids.orgA, 'Agente')}),
      (${lit(ids.agenteB)}, ${lit(ids.orgA)}, ${lit(EMAIL.agenteB)}, 'Agente sintético B', 'agente', ${hash}, ${profile(ids.orgA, 'Agente')}),
      (${lit(ids.semFila)}, ${lit(ids.orgA)}, ${lit(EMAIL.semFila)}, 'Agente sem fila', 'agente', ${hash}, ${profile(ids.orgA, 'Agente')}),
      (${lit(ids.outro)}, ${lit(ids.orgB)}, ${lit(EMAIL.outro)}, 'Agente outro tenant', 'agente', ${hash}, ${profile(ids.orgB, 'Agente')});
    INSERT INTO public.user_channels (organization_id, user_id, channel_id) VALUES
      (${lit(ids.orgA)}, ${lit(ids.master)}, ${lit(ids.chA)}),
      (${lit(ids.orgA)}, ${lit(ids.master)}, ${lit(ids.chB)}),
      (${lit(ids.orgA)}, ${lit(ids.agenteA)}, ${lit(ids.chA)}),
      (${lit(ids.orgA)}, ${lit(ids.agenteB)}, ${lit(ids.chB)}),
      (${lit(ids.orgA)}, ${lit(ids.semFila)}, ${lit(ids.chA)});
    INSERT INTO public.user_queues (organization_id, user_id, queue_id) VALUES
      (${lit(ids.orgA)}, ${lit(ids.master)}, ${lit(ids.entrada)}),
      (${lit(ids.orgA)}, ${lit(ids.master)}, ${lit(ids.preferencial)}),
      (${lit(ids.orgA)}, ${lit(ids.master)}, ${lit(ids.restrita)}),
      (${lit(ids.orgA)}, ${lit(ids.agenteA)}, ${lit(ids.entrada)}),
      (${lit(ids.orgA)}, ${lit(ids.agenteB)}, ${lit(ids.restrita)});
    INSERT INTO public.access_groups (id, organization_id, name, distribution_enabled) VALUES
      (${lit(ids.groupA)}, ${lit(ids.orgA)}, 'Conv10 E2E grupo A ${TAG}', true);
    INSERT INTO public.group_channels (organization_id, group_id, channel_id) VALUES (${lit(ids.orgA)}, ${lit(ids.groupA)}, ${lit(ids.chA)});
    INSERT INTO public.group_queues (organization_id, group_id, queue_id) VALUES (${lit(ids.orgA)}, ${lit(ids.groupA)}, ${lit(ids.entrada)});
    INSERT INTO public.group_members (organization_id, group_id, user_id) VALUES
      (${lit(ids.orgA)}, ${lit(ids.groupA)}, ${lit(ids.master)}),
      (${lit(ids.orgA)}, ${lit(ids.groupA)}, ${lit(ids.agenteA)});
    UPDATE public.channels SET distribution_enabled = true WHERE id = ${lit(ids.chA)};
    COMMIT;`);
}

// Limpeza tenant-scoped: remove as linhas das duas organizações sintéticas (somente por slug deste teste), com
// DELETE filtrado por organization_id. Não usa session_replication_role: triggers, constraints e FKs permanecem
// ativos. Tabelas são apagadas em passadas repetidas enquanto houver violação de FK (23503); qualquer outro erro
// (inclusive bloqueio de trigger de imutabilidade) interrompe a limpeza e aparece no log. Tudo numa transação.
function purge() {
  const tables = psql(`SELECT DISTINCT table_name FROM information_schema.columns
                       WHERE table_schema='public' AND column_name='organization_id' AND table_name <> 'organizations'
                       ORDER BY table_name`)
    .split('\n').filter(Boolean);
  const slugs = `ARRAY[${lit(SLUG_A)}, ${lit(SLUG_B)}]::text[]`;
  const tableList = `ARRAY[${tables.map((t) => lit(t)).join(', ') || "''"}]::text[]`;
  psql(`DO $purge$
    DECLARE
      pending text[] := ${tableList};
      next_pending text[];
      t text;
      progress boolean;
    BEGIN
      WHILE cardinality(pending) > 0 LOOP
        next_pending := '{}';
        progress := false;
        FOREACH t IN ARRAY pending LOOP
          BEGIN
            EXECUTE format('DELETE FROM public.%I WHERE organization_id IN (SELECT id FROM public.organizations WHERE slug = ANY(%L::text[]))', t, ${slugs});
            progress := true;
          EXCEPTION WHEN foreign_key_violation THEN
            next_pending := array_append(next_pending, t);
          END;
        END LOOP;
        IF cardinality(next_pending) > 0 AND NOT progress THEN
          RAISE EXCEPTION 'limpeza CONV-10 bloqueada por FK em: %', next_pending;
        END IF;
        pending := next_pending;
      END LOOP;
      DELETE FROM public.organizations WHERE slug = ANY(${slugs});
      IF EXISTS (SELECT 1 FROM public.organizations WHERE slug = ANY(${slugs})) THEN
        RAISE EXCEPTION 'organizações CONV-10 ainda presentes após a limpeza';
      END IF;
    END
  $purge$;`);
}

// Estado de presença (login grava "available"; o teste define o estado explícito antes de cada entrada).
function setAvailability(userId, state) {
  if (state === 'paused') {
    psql(`UPDATE public.agent_presence SET availability='paused', pause_reason='Pausa sintética CONV-10', pause_started_at=now(), updated_at=now()
          WHERE user_id = ${lit(userId)}`);
    return;
  }
  psql(`INSERT INTO public.agent_presence (organization_id, user_id, availability)
        SELECT u.organization_id, u.id, ${lit(state)} FROM public.users u WHERE u.id = ${lit(userId)}
        ON CONFLICT (organization_id, user_id) DO UPDATE SET availability=EXCLUDED.availability,
          pause_reason=NULL, pause_started_at=NULL, updated_at=now()`);
}

// Oráculo da distribuição atual (CONV-08) entre os membros do grupo habilitado com presença "available".
function currentDistributionOracle() {
  return psql(`SELECT u.id FROM public.group_members gm
      JOIN public.users u ON u.id = gm.user_id AND u.organization_id = gm.organization_id
      JOIN public.agent_presence p ON p.user_id = u.id AND p.organization_id = u.organization_id
     WHERE gm.group_id = ${lit(ids.groupA)} AND u.status = 'ativo' AND p.availability = 'available'
     ORDER BY (SELECT count(*) FROM public.conversations c WHERE c.organization_id = u.organization_id
                 AND c.assigned_user_id = u.id AND c.status IN ('fila', 'em_atendimento')) ASC,
              p.last_received_at ASC NULLS FIRST, u.id ASC
     LIMIT 1`);
}

const assignedOf = (convId) => psql(`SELECT coalesce(assigned_user_id::text, '') || '|' || status FROM public.conversations WHERE id = ${lit(convId)}`);
const distributionAuditOf = (convId) => psql(`SELECT coalesce(detail->>'distribution', '') FROM public.audit_events
  WHERE object_id = ${lit(convId)} AND action = 'conversation_auto_assigned'`);

let cookies = {};

async function createContact(cookie, name, accountManagerId, preferredQueueId) {
  const body = { fullName: name, phone: `00977${String(Math.floor(Math.random() * 1e6)).padStart(6, '0')}` };
  if (accountManagerId) body.accountManagerId = accountManagerId;
  if (preferredQueueId) body.preferredQueueId = preferredQueueId;
  const r = await call('POST', '/api/contacts', { cookie, body });
  return { status: r.status, id: r.data?.id ?? r.data?.contact?.id ?? null, raw: r.raw };
}

async function enter(masterCookie, queue, contactId) {
  const r = await call('POST', '/api/channels/simulated/inbound', {
    cookie: masterCookie,
    body: { queueId: queue, body: `Mensagem sintética CONV-10 ${TAG}.`, contactId },
  });
  assert.equal(r.status, 201, `entrada simulada deve responder 201 (recebido ${r.status}: ${r.raw.slice(0, 160)})`);
  return r.data;
}

before(async () => {
  provision();
  const sessions = {
    master: await login(SLUG_A, EMAIL.master),
    agenteA: await login(SLUG_A, EMAIL.agenteA),
    agenteB: await login(SLUG_A, EMAIL.agenteB),
    semFila: await login(SLUG_A, EMAIL.semFila),
  };
  cookies = Object.fromEntries(Object.entries(sessions).map(([k, s]) => [k, s.cookie]));
  // Estado inicial explícito: master e agenteA disponíveis.
  setAvailability(ids.master, 'available');
  setAvailability(ids.agenteA, 'available');
  setAvailability(ids.agenteB, 'available');
  setAvailability(ids.semFila, 'available');
});

// Limpeza independente da falha dos testes; qualquer erro aparece no log, sem mascarar o resultado.
after(() => {
  if (!testDbContainer) return;
  try {
    purge();
  } catch (err) {
    console.error('falha na limpeza das organizações sintéticas CONV-10:', err.message.split('\n')[0]);
    throw err;
  }
});

test('CONV-10 · gerente elegível e disponível recebe a conversa', async () => {
  const contact = await createContact(cookies.master, `Contato sintético ${randomUUID().slice(0, 8)}`, ids.master);
  assert.equal(contact.status, 201, `contato com gerente deve ser criado (recebido ${contact.status}: ${contact.raw.slice(0, 160)})`);
  const entry = await enter(cookies.master, ids.entrada, contact.id);
  assert.equal(entry.distributed, true);
  assert.equal(assignedOf(entry.conversationId), `${ids.master}|em_atendimento`);
  assert.equal(distributionAuditOf(entry.conversationId), 'account_manager');
});

test('CONV-09 · fila preferencial compatível é salva e conserva conversa sem agentes elegíveis', async () => {
  setAvailability(ids.master, 'offline');
  const contact = await createContact(cookies.master, `Contato sintético ${randomUUID().slice(0, 8)}`, null, ids.preferencial);
  assert.equal(contact.status, 201, `fila preferencial válida deve ser aceita (${contact.raw.slice(0, 160)})`);
  const card = await call('GET', `/api/contacts/${contact.id}`, { cookie: cookies.master });
  assert.equal(card.data?.preferredQueue?.id, ids.preferencial);
  const entry = await enter(cookies.master, ids.entrada, contact.id);
  assert.equal(entry.distributed, false);
  assert.equal(assignedOf(entry.conversationId), '|fila');
  assert.equal(psql(`SELECT queue_id::text FROM public.conversations WHERE id=${lit(entry.conversationId)}`), ids.preferencial);
  setAvailability(ids.master, 'available');
});

test('CONV-09 · fila fora do escopo não aparece no catálogo nem pode ser atribuída por API', async () => {
  const options = await call('GET', '/api/contact-preferred-queue-options', { cookie: cookies.agenteA });
  assert.equal(options.status, 200);
  assert.equal(options.data.items.some((q) => q.id === ids.preferencial), false);
  const contact = await createContact(cookies.agenteA, `Contato sintético ${randomUUID().slice(0, 8)}`, null, ids.preferencial);
  assert.equal(contact.status, 404, `fila sem escopo deve parecer inexistente (${contact.raw.slice(0, 160)})`);
});

test('CONV-09 · revogação direta de fila serializa com cadastro de fila preferencial', async () => {
  psql(`INSERT INTO public.user_queues (organization_id,user_id,queue_id)
        VALUES (${lit(ids.orgA)},${lit(ids.agenteA)},${lit(ids.preferencial)}) ON CONFLICT DO NOTHING`);
  const name = `Corrida direta sintética ${randomUUID()}`;
  const revocation = holdRevocation(`SELECT pg_advisory_xact_lock(hashtextextended('doctorsale:access-users:' || ${lit(ids.orgA)}::text, 0)); DELETE FROM public.user_queues WHERE user_id=${lit(ids.agenteA)} AND queue_id=${lit(ids.preferencial)}`);
  try {
    await revocation.ready;
    const request = createContact(cookies.agenteA, name, null, ids.preferencial);
    await waitForAuthorizationLockWait();
    revocation.release();
    const response = await request;
    await revocation.done;
    assert.equal(response.status, 404, `fila revogada durante a requisição deve ser recusada (${response.raw.slice(0, 160)})`);
    assert.equal(psql(`SELECT count(*) FROM public.contacts WHERE organization_id=${lit(ids.orgA)} AND full_name=${lit(name)}`), '0');
  } finally {
    revocation.release();
    await revocation.done.catch(() => undefined);
  }
});

test('CONV-09 · revogação por grupo serializa com cadastro de fila preferencial', async () => {
  psql(`INSERT INTO public.group_queues (organization_id,group_id,queue_id)
        VALUES (${lit(ids.orgA)},${lit(ids.groupA)},${lit(ids.preferencial)}) ON CONFLICT DO NOTHING`);
  const name = `Corrida grupo sintética ${randomUUID()}`;
  const revocation = holdRevocation(`SELECT pg_advisory_xact_lock(hashtextextended('doctorsale:access-users:' || ${lit(ids.orgA)}::text, 0)); SELECT id FROM public.access_groups WHERE id=${lit(ids.groupA)} FOR UPDATE; DELETE FROM public.group_queues WHERE group_id=${lit(ids.groupA)} AND queue_id=${lit(ids.preferencial)}`);
  try {
    await revocation.ready;
    const request = createContact(cookies.agenteA, name, null, ids.preferencial);
    await waitForAuthorizationLockWait();
    revocation.release();
    const response = await request;
    await revocation.done;
    assert.equal(response.status, 404, `fila removida do grupo durante a requisição deve ser recusada (${response.raw.slice(0, 160)})`);
    assert.equal(psql(`SELECT count(*) FROM public.contacts WHERE organization_id=${lit(ids.orgA)} AND full_name=${lit(name)}`), '0');
  } finally {
    revocation.release();
    await revocation.done.catch(() => undefined);
  }
});

test('CONV-10 · gerente de conta offline deixa atendimento aguardando na fila padrão', async () => {
  setAvailability(ids.master, 'offline');
  const contact = await createContact(cookies.master, `Contato sintético ${randomUUID().slice(0, 8)}`, ids.master);
  assert.equal(contact.status, 201);
  const entry = await enter(cookies.master, ids.entrada, contact.id);
  assert.equal(entry.distributed, false);
  assert.equal(assignedOf(entry.conversationId), '|fila');
  assert.equal(psql(`SELECT queue_id::text FROM public.conversations WHERE id=${lit(entry.conversationId)}`), ids.entrada);
  setAvailability(ids.master, 'available');
});

test('CONV-10 · gerente de conta em pausa deixa atendimento aguardando na fila padrão', async () => {
  setAvailability(ids.master, 'paused');
  const contact = await createContact(cookies.master, `Contato sintético ${randomUUID().slice(0, 8)}`, ids.master);
  assert.equal(contact.status, 201);
  const entry = await enter(cookies.master, ids.entrada, contact.id);
  assert.equal(entry.distributed, false);
  assert.equal(assignedOf(entry.conversationId), '|fila');
  assert.equal(psql(`SELECT queue_id::text FROM public.conversations WHERE id=${lit(entry.conversationId)}`), ids.entrada);
  setAvailability(ids.master, 'available');
});

test('CONV-10 · sem gerente configurado, usa exatamente a distribuição atual', async () => {
  setAvailability(ids.master, 'available');
  const expected = currentDistributionOracle();
  assert.ok(expected, 'o oráculo deve encontrar um agente elegível no grupo');
  const contact = await createContact(cookies.master, `Contato sintético ${randomUUID().slice(0, 8)}`, null);
  assert.equal(contact.status, 201);
  const entry = await enter(cookies.master, ids.entrada, contact.id);
  assert.equal(assignedOf(entry.conversationId), `${expected}|em_atendimento`);
  assert.equal(distributionAuditOf(entry.conversationId), 'least_open');
});

const CASES = [
  ['gerente sem acesso ao canal e à fila (fora do grupo, sem vínculo ao canal A)', 'agenteB', (id) => setAvailability(id, 'available')],
  ['gerente sem grupo de distribuição habilitado', 'semFila', (id) => setAvailability(id, 'available')],
];

for (const [label, who, prepare] of CASES) {
  test(`CONV-10 · ${label} mantém a distribuição atual`, async () => {
    setAvailability(ids.master, 'available');
    setAvailability(ids.agenteA, 'available');
    const managerId = ids[who];
    prepare(managerId);
    const expected = currentDistributionOracle();
    assert.ok(expected, 'o oráculo deve encontrar um agente elegível no grupo');
    assert.notEqual(expected, managerId, 'o oráculo não pode apontar ao gerente neste caso');
    // Nome único por caso: a checagem de similaridade de contatos (409) não deve interferir no cenário.
    const contact = await createContact(cookies.master, `Contato sintético ${randomUUID().slice(0, 8)}`, managerId);
    assert.equal(contact.status, 201, `contato com gerente deve ser criado (recebido ${contact.status})`);
    const entry = await enter(cookies.master, ids.entrada, contact.id);
    const [assigned, status] = assignedOf(entry.conversationId).split('|');
    assert.equal(assigned, expected, `${label}: atribuição deve ser a distribuição atual`);
    assert.notEqual(assigned, managerId, `${label}: gerente não pode receber`);
    assert.equal(status, 'em_atendimento');
    assert.equal(distributionAuditOf(entry.conversationId), 'least_open');
    setAvailability(managerId, 'available');
  });
}

test('CONV-10 · gerente de outro tenant não pode ser atribuído ao contato', async () => {
  const name = `Contato tenant ${TAG}`;
  const countSql = `SELECT count(*) FROM public.contacts WHERE full_name = ${lit(name)}`;
  const before = psql(countSql);
  const contact = await createContact(cookies.master, name, ids.outro);
  assert.ok(contact.status >= 400 && contact.status < 500, `gerente de outro tenant deve ser recusado (recebido ${contact.status})`);
  assert.equal(psql(countSql), before, 'nenhum contato pode ser criado com gerente de outro tenant');
});
