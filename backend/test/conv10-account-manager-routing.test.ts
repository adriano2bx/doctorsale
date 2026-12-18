/**
 * CONV-10 (regra local) · gerente de contas no roteamento da entrada simulada · PostgreSQL descartável.
 * Regra: gerente do contato só recebe a conversa se estiver ativo, online (available), no tenant, com acesso ao
 * canal e à fila, em grupo de distribuição habilitado, com conv.view/conv.message e dentro da capacidade.
 * Gerente ativo sem presença disponível deixa a conversa na fila; demais casos não elegíveis usam CONV-08.
 *
 * Independência: o teste cria duas organizações sintéticas com sufixo aleatório (tenant A e tenant B), com perfis
 * padrão, canais, filas, usuários e contato próprios; não depende do seed principal nem de dados de demonstração.
 * Os slugs são atribuídos antes de qualquer escrita. Ao final, o hook `after` remove as linhas dessas duas
 * organizações tabela a tabela, filtrando por organization_id, e repete apenas as tabelas com violação de FK (23503).
 * Não usa session_replication_role: triggers e FKs continuam ativos, e a limpeza roda mesmo se o `before` falhar.
 *
 * Escopo da limpeza: cobre as tabelas com coluna organization_id existentes e as fixtures atuais deste teste.
 * Não cobre tabelas com triggers de imutabilidade (BEFORE UPDATE OR DELETE, por linha, p.ex. email_item_events,
 * internal_chat_messages, flow_timeline_events). Este teste não cria linhas nelas; se criar, o DELETE lança erro
 * (não-23503) e a limpeza falha explicitamente, sem remoção silenciosa.
 *
 * Método: cada cenário roda numa transação com ROLLBACK (nada persiste). O controle roda com o mesmo estado,
 * mas sem gerente no contato; os cenários não elegíveis devem produzir resultado idêntico ao controle.
 * Requer DATABASE_URL com papel que cria e apaga as fixtures (dono do banco de migração, sem superusuário).
 * O isolamento da limpeza vem do slug com sufixo aleatório e do filtro organization_id. Não há enforcement de RLS
 * aqui: o dono das tabelas não é restringido por política sem FORCE ROW LEVEL SECURITY, e o schema não usa FORCE.
 * O isolamento por papel de runtime (doctorsale_app) é provado no E2E via API
 * (tests/e2e/conv10-account-manager-routing.test.mjs).
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { distributeInbound } from '../src/distribution.js';

type UserKey = 'master' | 'agenteA' | 'agenteB' | 'semFila' | 'outroTenant';
type Presence = 'available' | 'paused' | 'offline' | 'none';

interface Ids {
  org: string;
  orgSlug: string;
  otherSlug: string;
  channelA: string;
  channelB: string;
  entrada: string;
  restrita: string;
  users: Record<UserKey, string>;
  masterProfile: string;
}

const dbUrl = process.env.DATABASE_URL;
const TAG = randomUUID().slice(0, 8);

describe('CONV-10 · gerente de contas no roteamento local (PostgreSQL descartável)', {
  skip: !dbUrl && 'defina DATABASE_URL (Postgres descartável com migrações aplicadas)',
}, () => {
  let admin: pg.Pool;
  let ids: Ids;
  // Slugs atribuídos antes de qualquer escrita: o hook `after` os usa mesmo se o `before` falhar no meio.
  const orgSlug = `conv10-a-${TAG}`;
  const otherSlug = `conv10-b-${TAG}`;

  // Remove as linhas das organizações sintéticas deste teste, sem privilégio extra e sem desabilitar triggers, FKs ou RLS:
  // - escopo: apenas slugs que terminam com o TAG deste processo; cada DELETE filtra por organization_id da organização;
  // - RLS: app.org_id é definido para a própria organização; não é o mecanismo de isolamento (ver cabeçalho);
  // - ordem de chaves estrangeiras: passadas repetidas; só 23503 é repetido, qualquer outro erro é lançado;
  // - sem progresso numa passada, falha explicitamente em vez de remover em ordem arbitrária;
  // - cada organização tem a própria transação; um erro numa organização não impede a tentativa das demais,
  //   e o primeiro erro é relançado ao final.
  // Retorna a contagem de linhas removidas por tabela, para a evidência.
  async function purgeSyntheticOrgs(slugs: string[]): Promise<Record<string, number>> {
    for (const s of slugs) assert.ok(s.endsWith(TAG), `slug fora do escopo deste teste: ${s.slice(0, 12)}…`);
    const removed: Record<string, number> = {};
    const orgs = (await admin.query<{ id: string; slug: string }>(
      'SELECT id, slug FROM public.organizations WHERE slug = ANY($1::text[])', [slugs])).rows;
    const tables = (await admin.query<{ table_name: string }>(
      `SELECT DISTINCT table_name FROM information_schema.columns
        WHERE table_schema='public' AND column_name='organization_id' AND table_name <> 'organizations'
        ORDER BY table_name`)).rows.map((r) => r.table_name);
    let firstError: unknown = null;
    for (const org of orgs) {
      const c = await admin.connect();
      try {
        await c.query('BEGIN');
        await c.query("SELECT set_config('app.org_id', $1, true)", [org.id]);
        let pending = tables;
        while (pending.length > 0) {
          const retry: string[] = [];
          for (const t of pending) {
            await c.query('SAVEPOINT purge_step');
            try {
              const r = await c.query(`DELETE FROM public."${t.replace(/"/g, '""')}" WHERE organization_id = $1`, [org.id]);
              removed[t] = (removed[t] ?? 0) + (r.rowCount ?? 0);
              await c.query('RELEASE SAVEPOINT purge_step');
            } catch (err) {
              await c.query('ROLLBACK TO SAVEPOINT purge_step');
              if ((err as { code?: string }).code !== '23503') throw err;
              retry.push(t);
            }
          }
          if (retry.length === pending.length) {
            throw new Error(`limpeza sem progresso; tabelas pendentes: ${retry.join(', ')}`);
          }
          pending = retry;
        }
        const r = await c.query('DELETE FROM public.organizations WHERE id = $1 AND slug = $2', [org.id, org.slug]);
        removed.organizations = (removed.organizations ?? 0) + (r.rowCount ?? 0);
        await c.query('COMMIT');
      } catch (err) {
        await c.query('ROLLBACK').catch(() => undefined);
        firstError ??= err;
      } finally {
        c.release();
      }
    }
    if (firstError) throw firstError;
    const left = Number((await admin.query<{ n: string }>(
      'SELECT count(*)::text AS n FROM public.organizations WHERE slug = ANY($1::text[])', [slugs])).rows[0].n);
    assert.equal(left, 0, 'as organizações sintéticas deste teste devem ter sido removidas');
    return removed;
  }

  async function createOrg(slug: string, name: string): Promise<string> {
    return (await admin.query<{ id: string }>(
      "INSERT INTO public.organizations (slug, name, org_type) VALUES ($1, $2, 'saude') RETURNING id", [slug, name])).rows[0].id;
  }

  async function createUser(org: string, email: string, name: string, role: 'master' | 'agente', profile: string): Promise<string> {
    return (await admin.query<{ id: string }>(
      `INSERT INTO public.users (organization_id, email_norm, full_name, role, password_hash, profile_id)
       VALUES ($1, $2, $3, $4, 'sintetico-sem-login', (SELECT id FROM public.access_profiles WHERE organization_id=$1 AND name=$5))
       RETURNING id`, [org, email, name, role, profile])).rows[0].id;
  }

  before(async () => {
    admin = new pg.Pool({ connectionString: dbUrl, max: 4 });
    const org = await createOrg(orgSlug, 'Organização sintética CONV-10 A');
    const other = await createOrg(otherSlug, 'Organização sintética CONV-10 B');
    await admin.query('SELECT public.access_create_default_profiles($1)', [org]);
    await admin.query('SELECT public.access_create_default_profiles($1)', [other]);

    const channelA = (await admin.query<{ id: string }>(
      "INSERT INTO public.channels (organization_id, name, kind) VALUES ($1, 'Canal sintético A', 'simulado') RETURNING id", [org])).rows[0].id;
    const channelB = (await admin.query<{ id: string }>(
      "INSERT INTO public.channels (organization_id, name, kind) VALUES ($1, 'Canal sintético B', 'simulado') RETURNING id", [org])).rows[0].id;
    const entrada = (await admin.query<{ id: string }>(
      "INSERT INTO public.queues (organization_id, channel_id, name, kind) VALUES ($1, $2, 'Entrada', 'entrada') RETURNING id",
      [org, channelA])).rows[0].id;
    const restrita = (await admin.query<{ id: string }>(
      "INSERT INTO public.queues (organization_id, channel_id, name, kind) VALUES ($1, $2, 'Retorno Restrito', 'restrita') RETURNING id",
      [org, channelB])).rows[0].id;

    const users = {} as Record<UserKey, string>;
    users.master = await createUser(org, `master-${TAG}@${orgSlug}.example.test`, 'Gerente sintético', 'master', 'Master');
    users.agenteA = await createUser(org, `agente-a-${TAG}@${orgSlug}.example.test`, 'Agente sintético A', 'agente', 'Agente');
    users.agenteB = await createUser(org, `agente-b-${TAG}@${orgSlug}.example.test`, 'Agente sintético B', 'agente', 'Agente');
    users.semFila = await createUser(org, `sem-fila-${TAG}@${orgSlug}.example.test`, 'Agente sem fila', 'agente', 'Agente');
    users.outroTenant = await createUser(other, `outro-${TAG}@${otherSlug}.example.test`, 'Agente outro tenant', 'agente', 'Agente');

    // Vínculos diretos: master em A e B; agenteA em A (fila Entrada); agenteB em B (fila Restrita); semFila em A sem fila.
    const linkChannel = (userId: string, channelId: string) => admin.query(
      'INSERT INTO public.user_channels (organization_id, user_id, channel_id) VALUES ($1,$2,$3)', [org, userId, channelId]);
    const linkQueue = (userId: string, queueId: string) => admin.query(
      'INSERT INTO public.user_queues (organization_id, user_id, queue_id) VALUES ($1,$2,$3)', [org, userId, queueId]);
    await linkChannel(users.master, channelA);
    await linkChannel(users.master, channelB);
    await linkChannel(users.agenteA, channelA);
    await linkChannel(users.agenteB, channelB);
    await linkChannel(users.semFila, channelA);
    await linkQueue(users.master, entrada);
    await linkQueue(users.master, restrita);
    await linkQueue(users.agenteA, entrada);
    await linkQueue(users.agenteB, restrita);

    ids = {
      org, orgSlug, otherSlug, channelA, channelB, entrada, restrita, users,
      masterProfile: (await admin.query<{ profile_id: string }>('SELECT profile_id FROM public.users WHERE id=$1', [users.master])).rows[0].profile_id,
    };
  });

  after(async () => {
    try {
      if (admin) await purgeSyntheticOrgs([orgSlug, otherSlug]);
    } finally {
      await admin?.end();
    }
  });

  // Transação sempre revertida: nenhum fixture de cenário ou atribuição persiste entre cenários.
  async function inTx<T>(fn: (c: pg.PoolClient) => Promise<T>): Promise<T> {
    const c = await admin.connect();
    try {
      await c.query('BEGIN');
      await c.query("SELECT set_config('app.org_id', $1, true)", [ids.org]);
      return await fn(c);
    } finally {
      await c.query('ROLLBACK');
      c.release();
    }
  }

  async function group(c: pg.PoolClient, channelId: string, queueId: string, members: string[], label: string) {
    const gid = (await c.query<{ id: string }>(
      'INSERT INTO public.access_groups (organization_id, name, distribution_enabled) VALUES ($1, $2, true) RETURNING id',
      [ids.org, `Conv10 ${label} ${randomUUID().slice(0, 8)}`])).rows[0].id;
    await c.query('INSERT INTO public.group_channels (organization_id, group_id, channel_id) VALUES ($1,$2,$3)', [ids.org, gid, channelId]);
    await c.query('INSERT INTO public.group_queues (organization_id, group_id, queue_id) VALUES ($1,$2,$3)', [ids.org, gid, queueId]);
    for (const userId of members) {
      await c.query('INSERT INTO public.group_members (organization_id, group_id, user_id) VALUES ($1,$2,$3)', [ids.org, gid, userId]);
    }
  }

  async function setPresence(c: pg.PoolClient, userId: string, state: Presence) {
    if (state === 'none') {
      await c.query('DELETE FROM public.agent_presence WHERE organization_id=$1 AND user_id=$2', [ids.org, userId]);
      return;
    }
    const paused = state === 'paused';
    await c.query(
      `INSERT INTO public.agent_presence (organization_id, user_id, availability, pause_reason, pause_started_at)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (organization_id, user_id) DO UPDATE SET availability=EXCLUDED.availability,
         pause_reason=EXCLUDED.pause_reason, pause_started_at=EXCLUDED.pause_started_at`,
      [ids.org, userId, state, paused ? 'Pausa sintética CONV-10' : null, paused ? new Date() : null]);
  }

  async function newContact(c: pg.PoolClient, managerId: string | null): Promise<string> {
    const phone = `00977${String(Math.floor(Math.random() * 1e6)).padStart(6, '0')}`;
    return (await c.query<{ id: string }>(
      `INSERT INTO public.contacts (organization_id, full_name, phone_digits, status, relationship, category, account_manager_id)
       VALUES ($1, 'Conv10 sintético', $2, 'Ativo', 'Paciente', 'Contato Frio', $3) RETURNING id`,
      [ids.org, phone, managerId])).rows[0].id;
  }

  // Estado base: canal A com distribuição; grupo A = {agenteA, master} no canal A e fila Entrada;
  // grupo B = {agenteB} no canal B e fila Restrita; master já tem um atendimento aberto (carga 1), agenteA carga 0.
  // Por isso o controle sem gerente escolhe agenteA, e um gerente elegível (master) precisa vencer essa escolha.
  async function baseFixture(c: pg.PoolClient, presence: Partial<Record<UserKey, Presence>>) {
    await c.query('UPDATE public.channels SET distribution_enabled=true WHERE id=$1', [ids.channelA]);
    await c.query('UPDATE public.queues SET distribution_enabled=true, active=true WHERE id=$1', [ids.entrada]);
    await group(c, ids.channelA, ids.entrada, [ids.users.agenteA, ids.users.master], 'grupo A');
    await group(c, ids.channelB, ids.restrita, [ids.users.agenteB], 'grupo B');
    const states: Record<Exclude<UserKey, 'outroTenant'>, Presence> = {
      master: 'available', agenteA: 'available', agenteB: 'available', semFila: 'available', ...presence,
    } as Record<Exclude<UserKey, 'outroTenant'>, Presence>;
    for (const key of ['master', 'agenteA', 'agenteB', 'semFila'] as const) {
      await setPresence(c, ids.users[key], states[key]);
    }
    const loadContact = await newContact(c, null);
    await c.query(
      `INSERT INTO public.conversations (organization_id, contact_id, channel_id, queue_id, status, assigned_user_id, accepted_at)
       VALUES ($1,$2,$3,$4,'em_atendimento',$5,now())`,
      [ids.org, loadContact, ids.channelA, ids.entrada, ids.users.master]);
  }

  async function route(c: pg.PoolClient, managerId: string | null) {
    const contactId = await newContact(c, managerId);
    const convId = (await c.query<{ id: string }>(
      `INSERT INTO public.conversations (organization_id, contact_id, channel_id, queue_id, status)
       VALUES ($1,$2,$3,$4,'fila') RETURNING id`, [ids.org, contactId, ids.channelA, ids.entrada])).rows[0].id;
    const result = await distributeInbound(c, {
      organizationId: ids.org, conversationId: convId, channelId: ids.channelA, queueId: ids.entrada,
    });
    const row = (await c.query<{ status: string; assigned_user_id: string | null }>(
      'SELECT status, assigned_user_id FROM public.conversations WHERE id=$1', [convId])).rows[0];
    const audit = (await c.query<{ distribution: string | null }>(
      `SELECT detail->>'distribution' AS distribution FROM public.audit_events
        WHERE object_id=$1 AND action='conversation_auto_assigned'`, [convId])).rows[0];
    return {
      result, status: row.status, assigned: row.assigned_user_id, distribution: audit?.distribution ?? null,
    };
  }

  type Outcome = Awaited<ReturnType<typeof route>>;

  interface Scenario {
    manager: UserKey | null;
    presence?: Partial<Record<UserKey, Presence>>;
    mutate?: (c: pg.PoolClient) => Promise<void>;
    lockManager?: boolean;
  }

  // Executa um cenário completo e reverte. lockManager segura a linha do gerente em outra conexão (NO KEY UPDATE)
  // para provar que o caminho do gerente não espera nem fura o bloqueio: cai na distribuição atual.
  async function scenario(s: Scenario): Promise<Outcome> {
    const managerId = s.manager ? ids.users[s.manager] : null;
    const blocker = s.lockManager && managerId ? await admin.connect() : null;
    try {
      if (blocker && managerId) {
        await blocker.query('BEGIN');
        await blocker.query('SELECT 1 FROM public.users WHERE id=$1 FOR NO KEY UPDATE', [managerId]);
      }
      return await inTx(async (c) => {
        await baseFixture(c, s.presence ?? {});
        if (s.mutate) await s.mutate(c);
        return route(c, managerId);
      });
    } finally {
      if (blocker) {
        await blocker.query('ROLLBACK');
        blocker.release();
      }
    }
  }

  const pick = (o: Outcome) => ({ result: o.result, status: o.status, assigned: o.assigned });

  it('controle sem gerente mantém a distribuição atual (menor carga: agenteA)', async () => {
    const control = await scenario({ manager: null });
    assert.equal(control.result, ids.users.agenteA);
    assert.equal(control.assigned, ids.users.agenteA);
    assert.equal(control.status, 'em_atendimento');
    assert.equal(control.distribution, 'least_open');
  });

  it('C-09 aplica teto global com exceção por usuário e deixa a distribuição ilimitada quando ambos são nulos', async () => {
    await inTx(async (c) => {
      await baseFixture(c, {});
      await c.query('UPDATE public.organizations SET distribution_capacity=1 WHERE id=$1', [ids.org]);
      await c.query('INSERT INTO public.user_conversation_capacities(organization_id,user_id,capacity) VALUES($1,$2,2)',
        [ids.org, ids.users.agenteA]);

      const first = await route(c, null);
      const second = await route(c, null);
      const capped = await route(c, null);
      assert.equal(first.assigned, ids.users.agenteA, 'exceção individual 2 prevalece sobre teto global 1');
      assert.equal(second.assigned, ids.users.agenteA, 'usuário permanece elegível até atingir sua exceção');
      assert.equal(capped.assigned, null, 'ambos os agentes atingiram suas capacidades efetivas');
      assert.equal(capped.status, 'fila');

      await c.query('UPDATE public.organizations SET distribution_capacity=NULL WHERE id=$1', [ids.org]);
      await c.query('DELETE FROM public.user_conversation_capacities WHERE organization_id=$1 AND user_id=$2', [ids.org, ids.users.agenteA]);
      const unlimitedA = await route(c, null);
      const unlimitedB = await route(c, null);
      assert.ok(unlimitedA.assigned, 'sem limite global nem individual, continua distribuindo');
      assert.ok(unlimitedB.assigned, 'a ausência do limite não bloqueia as atribuições seguintes');
    });
  });

  it('gerente elegível e disponível recebe a conversa, mesmo com mais carga que o outro agente', async () => {
    const out = await scenario({ manager: 'master' });
    assert.equal(out.result, ids.users.master);
    assert.equal(out.assigned, ids.users.master);
    assert.equal(out.status, 'em_atendimento');
    assert.equal(out.distribution, 'account_manager');
  });

  const NOT_ELIGIBLE: Array<[string, Scenario]> = [
    ['gerente sem acesso ao canal e à fila (grupo de outro canal)', { manager: 'agenteB' }],
    ['gerente sem grupo de distribuição habilitado', { manager: 'semFila' }],
    ['gerente sem conv.message no perfil', {
      manager: 'master',
      mutate: async (c) => {
        await c.query("DELETE FROM public.access_profile_permissions WHERE profile_id=$1 AND permission='conv.message'", [ids.masterProfile]);
      },
    }],
    ['gerente com capacidade esgotada', {
      manager: 'master',
      mutate: async (c) => {
        await c.query('INSERT INTO public.user_conversation_capacities (organization_id, user_id, capacity) VALUES ($1,$2,1)',
          [ids.org, ids.users.master]);
      },
    }],
    ['gerente inativo', {
      manager: 'master',
      mutate: async (c) => {
        await c.query("UPDATE public.users SET status='inativo' WHERE id=$1", [ids.users.master]);
      },
    }],
    ['gerente com linha bloqueada por outra transação (SKIP LOCKED)', { manager: 'master', lockManager: true }],
    ['canal sem distribuição automática', {
      manager: 'master',
      mutate: async (c) => {
        await c.query('UPDATE public.channels SET distribution_enabled=false WHERE id=$1', [ids.channelA]);
      },
    }],
  ];

  for (const [label, presence] of [
    ['offline', 'offline'], ['sem presença registrada', 'none'], ['em pausa', 'paused'],
  ] as const) {
    it(`gerente ativo ${label} mantém a conversa aguardando na fila`, async () => {
      const out = await scenario({ manager: 'master', presence: { master: presence } });
      assert.equal(out.result, null);
      assert.equal(out.assigned, null);
      assert.equal(out.status, 'fila');
      assert.equal(out.distribution, null);
    });
  }

  for (const [label, base] of NOT_ELIGIBLE) {
    it(`não encaminha ao gerente e conserva a distribuição atual: ${label}`, async () => {
      const control = await scenario({ ...base, manager: null, lockManager: false });
      const out = await scenario(base);
      assert.deepEqual(pick(out), pick(control), 'resultado deve ser idêntico ao controle sem gerente');
      assert.notEqual(out.assigned, ids.users.master, 'gerente não deve receber a conversa');
      assert.notEqual(out.distribution, 'account_manager');
    });
  }

  it('o banco recusa gerente de outro tenant no contato (FK composta)', async () => {
    const error = await inTx(async (c) => {
      await c.query('SAVEPOINT s');
      let caught: { code?: string } | null = null;
      try {
        await c.query(
          `INSERT INTO public.contacts (organization_id, full_name, phone_digits, status, relationship, category, account_manager_id)
           VALUES ($1, 'Conv10 tenant', '00977999999', 'Ativo', 'Paciente', 'Contato Frio', $2)`,
          [ids.org, ids.users.outroTenant]);
      } catch (err) {
        caught = err as { code?: string };
      }
      await c.query('ROLLBACK TO SAVEPOINT s');
      return caught;
    });
    assert.equal(error?.code, '23503', 'o banco deve recusar gerente de outro tenant');
  });

  it('usuário de outro tenant nunca recebe conversa da distribuição deste tenant', async () => {
    const out = await inTx(async (c) => {
      await baseFixture(c, {});
      return route(c, null);
    });
    assert.notEqual(out.assigned, ids.users.outroTenant);
    assert.equal(out.assigned, ids.users.agenteA);
  });
});
