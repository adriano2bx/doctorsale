// CONV-11: disponibilidade dos agentes nos destinos de transferência (GET /api/conversations/:id/transfer-targets).
// Contrato esperado (fonte: docs/product/recursos-e-configuracoes.md, CONV-11; docs/contracts/MVP-LOCAL-HTTP.md):
//   - cada agente elegível traz `availability` em {available, paused, offline};
//   - só aparecem destinos com acesso ao canal e à fila da conversa;
//   - `pause_reason` e `pause_started_at` nunca são expostos por esta rota;
//   - mudar a disponibilidade não altera o conjunto de destinos válidos (agentes e filas).
//
// Estado atual: este teste foi escrito antes da implementação. As asserções de `availability`
// devem falhar no código atual; essa falha é a linha de base e não deve ser corrigida aqui.
//
// Dados: somente organização sintética de demonstração (clinica-demo) e identidades do seed.
// Mutações: presença do agente de teste (PUT /api/me/presence e, para o estado offline, SQL no
// banco descartável), mensagens de entrada sintéticas e restauração da linha de presença ao final.
// Permissão: a migração 0055 (2026-12-10) concede conv.transfer aos perfis padrão Master, Agente e Supervisão.
// A rota /transfer-targets exige essa permissão. O fixture verifica se a permissão existe antes do teste
// e restaura o estado exato no finally (remove somente se ela não existia antes). Não altera migrations,
// catálogo de permissões nem o perfil do produto. O caso negativo (Agente (consulta), 403) não recebe
// a concessão (confirmado como explicitamente sem conv.transfer na 0055).
// Sem alteração de grupos, canais ou filas.
//
// Guardas (mesmo padrão de scope-loss e contact-health): BASE_URL explícito em loopback e porta
// diferente de 18080; DOCTORSALE_TEST_DB_CONTAINER com nome doctorsale-test-*, em execução, com
// label com.doctorsale.test=true, dados em tmpfs, sem volume persistente e com secrets só em bind
// somente leitura. Sem essas condições o arquivo falha ao carregar, antes de qualquer mutação.
//
// Execução (ambiente descartável; NUNCA a porta 18080, que é o stack principal):
//   BASE_URL=http://127.0.0.1:18280 DOCTORSALE_TEST_DB_CONTAINER=doctorsale-test-xxxx SECRETS_DIR=<raiz>/secrets/ \
//     node --test --test-concurrency=1 tests/e2e/conversation-transfer-availability.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { BASE, call, login, EMAIL, ORG_A, queueId, syntheticPhone } from './helpers.mjs';

const AVAILABILITY = new Set(['available', 'paused', 'offline']);
const FORBIDDEN_KEYS = ['pause_reason', 'pause_started_at', 'pauseReason', 'pauseStartedAt'];
const ORG_SLUG = 'clinica-demo';
const AGENT_EMAIL = EMAIL.agenteA;
const testDbContainer = process.env.DOCTORSALE_TEST_DB_CONTAINER;
const tag = Date.now().toString(36);
const pauseMarker = `Pausa sintética ${tag}`; // único por execução; não deve aparecer na resposta da rota

// Guardas de ambiente: falham no carregamento do arquivo se o alvo não for um ambiente descartável.
function verifyDisposableEnvironment() {
  assert.ok(process.env.BASE_URL, 'defina BASE_URL explicitamente para a API descartável');
  const baseUrl = new URL(process.env.BASE_URL);
  assert.ok(['127.0.0.1', 'localhost'].includes(baseUrl.hostname), 'o teste só aceita uma API em loopback');
  assert.match(baseUrl.port, /^\d+$/, 'BASE_URL precisa declarar a porta');
  assert.notEqual(baseUrl.port, '18080', 'a porta 18080 pertence ao Compose principal e não pode ser usada neste teste');
  assert.ok(testDbContainer, 'defina DOCTORSALE_TEST_DB_CONTAINER para um Postgres de teste descartável');
  assert.match(testDbContainer, /^doctorsale-test-[a-z0-9-]+$/, 'o nome do container deve começar com doctorsale-test-');
  const [container] = JSON.parse(execFileSync('docker', ['inspect', testDbContainer], { encoding: 'utf8' }));
  assert.equal(container.State?.Running, true, 'o Postgres de teste precisa estar em execução');
  assert.equal(container.Config?.Labels?.['com.doctorsale.test'], 'true', 'o container precisa ter o rótulo com.doctorsale.test=true');
  assert.ok(Object.hasOwn(container.HostConfig?.Tmpfs ?? {}, '/var/lib/postgresql/data'), 'os dados do Postgres precisam ficar em tmpfs');
  const mounts = container.Mounts ?? [];
  assert.equal(mounts.some((m) => m.Type === 'volume'), false, 'o Postgres de teste não pode usar volumes persistentes');
  assert.equal(mounts.every((m) => m.Type === 'bind' && (m.Destination === '/run/secrets' || m.Destination.startsWith('/run/secrets/')) && m.RW === false), true,
    'só são permitidos secrets em bind mount somente leitura');
}
verifyDisposableEnvironment();

// SQL no banco descartável. Argumentos seguem como array (sem shell); o SQL é fixo, sem entrada externa.
function psql(sql) {
  return execFileSync('docker', ['exec', '-i', testDbContainer, 'psql', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres', '-d', 'doctorsale', '-tAc', sql],
    { encoding: 'utf8' }).trim();
}
const agentRef = `(SELECT u.id FROM public.users u JOIN public.organizations o ON o.id = u.organization_id
                   WHERE o.slug = '${ORG_SLUG}' AND u.email_norm = '${AGENT_EMAIL}')`;
const dbAvailability = () => psql(`SELECT coalesce((SELECT availability FROM public.agent_presence WHERE user_id = ${agentRef}), 'offline')`);
const dbPresenceRow = () => psql(`SELECT coalesce((SELECT row_to_json(p)::text FROM public.agent_presence p WHERE p.user_id = ${agentRef}), '')`);

// conv.transfer no perfil Master de clinica-demo (a permissão é por perfil, não por usuário).
const masterProfileRef = `(SELECT pr.id FROM public.access_profiles pr JOIN public.organizations o ON o.id = pr.organization_id
                           WHERE o.slug = '${ORG_SLUG}' AND pr.is_master)`;
const transferGrantExists = () => psql(`SELECT count(*) FROM public.access_profile_permissions
                                        WHERE profile_id = ${masterProfileRef} AND permission = 'conv.transfer'`);
const grantTransferToMaster = () => psql(`INSERT INTO public.access_profile_permissions (organization_id, profile_id, permission)
                                          SELECT pr.organization_id, pr.id, 'conv.transfer' FROM public.access_profiles pr
                                          JOIN public.organizations o ON o.id = pr.organization_id
                                          WHERE o.slug = '${ORG_SLUG}' AND pr.is_master
                                          ON CONFLICT (profile_id, permission) DO NOTHING`);

// Restaura a permissão exatamente como estava: remove somente se a linha não existia antes.
function restoreTransferGrant(existedBefore) {
  if (existedBefore === '0') {
    psql(`DELETE FROM public.access_profile_permissions
          WHERE profile_id = ${masterProfileRef} AND permission = 'conv.transfer'`);
  }
}

// Restaura a linha de presença exatamente como estava antes do teste (ou remove, se não existia).
function restorePresence(snapshot) {
  if (snapshot === '') {
    psql(`DELETE FROM public.agent_presence WHERE user_id = ${agentRef}`);
    return;
  }
  const literal = snapshot.replace(/'/g, "''");
  psql(`INSERT INTO public.agent_presence SELECT * FROM json_populate_record(NULL::public.agent_presence, '${literal}'::json)
        ON CONFLICT (organization_id, user_id) DO UPDATE SET availability = EXCLUDED.availability,
          pause_reason = EXCLUDED.pause_reason, pause_started_at = EXCLUDED.pause_started_at,
          last_received_at = EXCLUDED.last_received_at, updated_at = EXCLUDED.updated_at`);
}

// Lê os destinos e devolve o corpo bruto, para inspecionar chaves e valores vazados.
async function targets(cookie, convId) {
  const r = await call('GET', `/api/conversations/${convId}/transfer-targets`, { cookie });
  return { status: r.status, data: r.data, raw: r.raw };
}

// Identidades dos destinos, sem disponibilidade: usado para provar que não mudaram.
const identity = (data) => ({
  users: data.users.map((u) => u.id).sort(),
  queues: data.queues.map((q) => q.id).sort(),
});

// Procura chaves proibidas em qualquer nível do objeto.
function findForbiddenKeys(value, path = '') {
  const hits = [];
  if (Array.isArray(value)) value.forEach((v, i) => hits.push(...findForbiddenKeys(v, `${path}[${i}]`)));
  else if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      if (FORBIDDEN_KEYS.includes(k)) hits.push(`${path}.${k}`);
      hits.push(...findForbiddenKeys(v, `${path}.${k}`));
    }
  }
  return hits;
}

test('CONV-11: disponibilidade dos agentes nos destinos de transferência', async (t) => {
  // Snapshot antes de qualquer login, pois o login grava presença "available".
  const presenceSnapshot = dbPresenceRow();
  const transferGrantBefore = transferGrantExists();

  const master = await login(ORG_A, EMAIL.master);
  const agentA = await login(ORG_A, EMAIL.agenteA); // canal a + fila Entrada: destino válido de convA
  const agentB = await login(ORG_A, EMAIL.agenteB); // canal b + fila Retorno Restrito: fora de convA
  const semFila = await login(ORG_A, EMAIL.semFila); // canal a, sem fila: fora de convA
  const entrada = queueId(master.me, 'Entrada');
  const restrita = queueId(master.me, 'Retorno Restrito');
  const agentAId = agentA.me.user.id;
  const agentBId = agentB.me.user.id;
  const semFilaId = semFila.me.user.id;
  const masterId = master.me.user.id;

  // Conversas sintéticas: uma no canal a (Entrada) e outra no canal b (Retorno Restrito).
  const inbound = (queue, suffix) => call('POST', '/api/channels/simulated/inbound', {
    cookie: master.cookie,
    body: { queueId: queue, body: `Mensagem sintética CONV-11 ${suffix}.`, newContact: { fullName: `Transfere CONV11 ${tag} ${suffix}`, phone: syntheticPhone() }, confirmNewContact: true },
  });
  const convA = await inbound(entrada, 'A');
  const convB = await inbound(restrita, 'B');
  assert.equal(convA.status, 201, convA.raw);
  assert.equal(convB.status, 201, convB.raw);
  const idA = convA.data.conversationId;
  const idB = convB.data.conversationId;

  try {
    // Casos positivos: o Master de clinica-demo tem conv.transfer por padrão (migration 0055).
    // A concessão abaixo é idempotente e garante que o banco descartável sem 0055 também funcione.
    grantTransferToMaster();

    await t.test('sem sessão: 401; agente sem conv.transfer: 403 (rota não expõe destinos)', async () => {
      assert.equal((await targets(undefined, idA)).status, 401);
      // Perfil "Agente (consulta)" não tem conv.transfer no catálogo atual; se a matriz mudar, ajustar este caso.
      const consulta = await login(ORG_A, EMAIL.consulta);
      assert.equal((await targets(consulta.cookie, idA)).status, 403);
    });

    await t.test('linha de base: destinos válidos de convA (fila Entrada, canal a) e sem o remetente', async () => {
      const r = await targets(master.cookie, idA);
      assert.equal(r.status, 200, r.raw);
      const ids = r.data.users.map((u) => u.id);
      assert.ok(ids.includes(agentAId), 'agente com canal a e fila Entrada deve ser destino');
      assert.ok(!ids.includes(masterId), 'o próprio remetente não é destino');
      assert.deepEqual(r.data.queues.map((q) => q.name), ['Entrada'], 'só filas do canal da conversa');
    });

    await t.test('CONV-11: cada agente elegível traz availability em {available, paused, offline}', async () => {
      const r = await targets(master.cookie, idA);
      assert.equal(r.status, 200, r.raw);
      assert.ok(r.data.users.length > 0);
      for (const u of r.data.users) {
        assert.ok(AVAILABILITY.has(u.availability), `availability inválida para ${u.id}: ${String(u.availability)}`);
      }
    });

    await t.test('CONV-11: disponibilidade acompanha a presença do próprio agente (login = available) e o banco', async () => {
      const r = await targets(master.cookie, idA);
      const row = r.data.users.find((u) => u.id === agentAId);
      assert.ok(row, 'agente A deve estar nos destinos');
      assert.equal(row.availability, 'available');
      assert.equal(dbAvailability(), 'available');
    });

    const before = identity((await targets(master.cookie, idA)).data);

    await t.test('pausa do agente A aparece como paused, sem vazar motivo nem horário', async () => {
      const pause = await call('PUT', '/api/me/presence', { cookie: agentA.cookie, body: { availability: 'paused', pauseReason: pauseMarker } });
      assert.equal(pause.status, 200, pause.raw);
      const r = await targets(master.cookie, idA);
      assert.equal(r.status, 200, r.raw);
      const row = r.data.users.find((u) => u.id === agentAId);
      assert.equal(row?.availability, 'paused');
      assert.equal(dbAvailability(), 'paused', 'API e banco devem concordar');
      assert.deepEqual(findForbiddenKeys(r.data), [], 'pause_reason/pause_started_at não devem aparecer na rota');
      assert.ok(!r.raw.includes(pauseMarker), 'o texto do motivo de pausa não deve aparecer na resposta');
    });

    await t.test('retorno a disponível reflete available e mantém o mesmo conjunto de destinos', async () => {
      assert.equal((await call('PUT', '/api/me/presence', { cookie: agentA.cookie, body: { availability: 'available' } })).status, 200);
      const r = await targets(master.cookie, idA);
      assert.equal(r.data.users.find((u) => u.id === agentAId)?.availability, 'available');
      assert.equal(dbAvailability(), 'available');
      assert.deepEqual(identity(r.data), before, 'mudar disponibilidade não pode alterar destinos válidos');
    });

    await t.test('encerrar a sessão do agente A: availability continua em um dos três estados válidos', async () => {
      // Com outra sessão ativa do mesmo agente, o servidor mantém available; sem ela, offline.
      // O caso offline exato é fixado no subteste seguinte, por SQL, sem depender de sessões de outras suítes.
      assert.equal((await call('POST', '/api/auth/logout', { cookie: agentA.cookie, body: {} })).status, 204);
      const r = await targets(master.cookie, idA);
      const row = r.data.users.find((u) => u.id === agentAId);
      assert.ok(row, 'agente A continua destino após sair');
      assert.ok(['available', 'offline'].includes(row.availability), `estado inesperado após logout: ${String(row.availability)}`);
      assert.deepEqual(identity(r.data), before, 'logout não pode alterar destinos válidos');
    });

    await t.test('offline determinístico por SQL: a API responde offline e coincide com o banco', async () => {
      psql(`INSERT INTO public.agent_presence (organization_id, user_id, availability, pause_reason, pause_started_at)
            SELECT u.organization_id, u.id, 'offline', NULL, NULL FROM public.users u
            JOIN public.organizations o ON o.id = u.organization_id
            WHERE o.slug = '${ORG_SLUG}' AND u.email_norm = '${AGENT_EMAIL}'
            ON CONFLICT (organization_id, user_id) DO UPDATE SET availability = 'offline',
              pause_reason = NULL, pause_started_at = NULL, updated_at = now()`);
      assert.equal(dbAvailability(), 'offline');
      const r = await targets(master.cookie, idA);
      assert.equal(r.status, 200, r.raw);
      const row = r.data.users.find((u) => u.id === agentAId);
      assert.ok(row, 'agente offline continua na lista de destinos');
      assert.equal(row.availability, 'offline');
      assert.equal(row.availability, dbAvailability(), 'API e banco devem concordar');
      assert.deepEqual(findForbiddenKeys(r.data), []);
      assert.deepEqual(identity(r.data), before, 'offline não pode alterar destinos válidos');
    });

    await t.test('CONV-11: sem acesso ao canal ou à fila da conversa, o usuário não aparece', async () => {
      const r = await targets(master.cookie, idA);
      const ids = r.data.users.map((u) => u.id);
      assert.ok(!ids.includes(agentBId), 'agente B (só canal b) não é destino de convA');
      assert.ok(!ids.includes(semFilaId), 'agente sem fila não é destino de convA');
    });

    await t.test('destino por canal/fila: conversa do canal b lista só filas do canal b e agente B; agente A fica de fora', async () => {
      const r = await targets(master.cookie, idB);
      assert.equal(r.status, 200, r.raw);
      const ids = r.data.users.map((u) => u.id);
      assert.ok(!ids.includes(agentAId), 'agente A não tem canal b');
      assert.ok(ids.includes(agentBId), 'agente B tem canal b e fila Retorno Restrito');
      assert.deepEqual(r.data.queues.map((q) => q.name), ['Retorno Restrito'], 'só filas do canal b');
      assert.ok(r.data.users.every((u) => AVAILABILITY.has(u.availability)), 'availability em todos os destinos');
    });

    await t.test('nenhuma chave de pausa aparece nas respostas, em nenhuma das conversas', async () => {
      for (const id of [idA, idB]) {
        const r = await targets(master.cookie, id);
        assert.equal(r.status, 200, r.raw);
        assert.deepEqual(findForbiddenKeys(r.data), []);
        for (const key of FORBIDDEN_KEYS) assert.ok(!r.raw.includes(`"${key}"`), `chave ${key} exposta`);
      }
    });
  } finally {
    // Restaura a linha de presença do agente A e a permissão conv.transfer do Master exatamente como estavam
    // antes do teste (SQL, banco descartável). A permissão é restaurada mesmo se a presença falhar.
    try {
      restorePresence(presenceSnapshot);
    } finally {
      restoreTransferGrant(transferGrantBefore);
    }
  }
});
