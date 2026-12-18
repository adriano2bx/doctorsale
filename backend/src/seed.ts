/**
 * Seed sintético do MVP local. Dados inventados, em domínio reservado (.example.test),
 * telefones e CPF fictícios (o CPF é inválido por desenho). Idempotente: não executa se a organização demo existir.
 * Recusa execução em produção e sem DOCTORSALE_SEED=1.
 */
import pg from 'pg';
import { readSecretFile } from './config.js';
import { hashPassword, normalizeEmail } from './security.js';
import { audit } from './audit.js';

type Db = pg.Client;

/** Perfil padrão de cada papel legado (mesmo mapeamento do backfill de 0004). */
const PROFILE_BY_ROLE: Record<string, string> = {
  master: 'Master',
  agente: 'Agente',
  consulta: 'Agente (consulta)',
  supervisao: 'Supervisor',
};

interface OrgSpec {
  slug: string;
  name: string;
  channels: Array<{ key: string; name: string }>;
  queues: Array<{ key: string; name: string; channel: string; kind: 'entrada' | 'restrita' }>;
  reasons: string[];
  users: Array<{ email: string; name: string; role: 'master' | 'agente' | 'consulta' | 'supervisao'; channels: string[]; queues: string[] }>;
  contacts: Array<{ name: string; phone: string; email?: string; cpf?: string; convenio?: string; plano?: string }>;
  openConversation?: { contact: string; queue: string; message: string };
}

const SPEC_A: OrgSpec = {
  slug: 'clinica-demo',
  name: 'Clínica Demonstrativa Saúde',
  channels: [
    { key: 'a', name: 'Canal simulado A' },
    { key: 'b', name: 'Canal simulado B (retorno)' },
  ],
  queues: [
    { key: 'entrada', name: 'Entrada', channel: 'a', kind: 'entrada' },
    { key: 'restrita', name: 'Retorno Restrito', channel: 'b', kind: 'restrita' },
  ],
  reasons: ['Atendimento concluído', 'Contato sem retorno', 'Encaminhado a outro canal'],
  users: [
    { email: 'coordenacao@clinica-demo.example.test', name: 'Coordenação Demonstrativa', role: 'master', channels: ['a', 'b'], queues: ['entrada', 'restrita'] },
    { email: 'agente.a@clinica-demo.example.test', name: 'Agente Demonstrativa A', role: 'agente', channels: ['a'], queues: ['entrada'] },
    { email: 'agente.b@clinica-demo.example.test', name: 'Agente Demonstrativa B', role: 'agente', channels: ['b'], queues: ['restrita'] },
    { email: 'agente.sem-fila@clinica-demo.example.test', name: 'Agente Sem Fila', role: 'agente', channels: ['a'], queues: [] },
    { email: 'consulta@clinica-demo.example.test', name: 'Consulta Demonstrativa', role: 'consulta', channels: ['a'], queues: ['entrada'] },
    { email: 'supervisao@clinica-demo.example.test', name: 'Supervisão Demonstrativa', role: 'supervisao', channels: ['a', 'b'], queues: ['entrada', 'restrita'] },
  ],
  contacts: [
    { name: 'Ana Sintética', phone: '00900000001', email: 'ana.sintetica@example.test', cpf: '00000000001', convenio: 'Convênio Sintético Alfa', plano: 'Plano Sintético 1' },
    { name: 'Bruno Sintético', phone: '00900000011', cpf: '00000000002', convenio: 'Convênio Sintético Beta', plano: 'Plano Sintético 2' },
    { name: 'Carla Sintética', phone: '00900000002' },
  ],
  openConversation: { contact: '00900000002', queue: 'entrada', message: 'Mensagem sintética de demonstração.' },
};

const SPEC_B: OrgSpec = {
  slug: 'clinica-qa',
  name: 'Clínica QA Saúde Sintética',
  channels: [{ key: 'qa', name: 'Canal simulado QA' }],
  queues: [{ key: 'entrada', name: 'Entrada QA', channel: 'qa', kind: 'entrada' }],
  reasons: ['Atendimento concluído'],
  users: [
    { email: 'coordenacao@clinica-qa.example.test', name: 'Coordenação QA', role: 'master', channels: ['qa'], queues: ['entrada'] },
    { email: 'agente@clinica-qa.example.test', name: 'Agente QA', role: 'agente', channels: ['qa'], queues: ['entrada'] },
  ],
  // Mesmo telefone do contato da organização A: o isolamento precisa impedir o vazamento por busca.
  contacts: [{ name: 'Dora QA', phone: '00900000001', cpf: '00000000001', convenio: 'Convênio QA Sintético', plano: 'Plano QA' }],
};

async function applySpec(db: Db, spec: OrgSpec, password: string): Promise<void> {
  const org = (await db.query<{ id: string }>(
    'INSERT INTO public.organizations (slug, name, org_type) VALUES ($1, $2, $3) RETURNING id',
    [spec.slug, spec.name, 'saude'],
  )).rows[0].id;

  await db.query('SELECT public.access_create_default_profiles($1)', [org]);

  const channelIds = new Map<string, string>();
  for (const ch of spec.channels) {
    const id = (await db.query<{ id: string }>(
      "INSERT INTO public.channels (organization_id, name, kind) VALUES ($1, $2, 'simulado') RETURNING id",
      [org, ch.name],
    )).rows[0].id;
    channelIds.set(ch.key, id);
  }

  const queueIds = new Map<string, { id: string; channel: string }>();
  for (const q of spec.queues) {
    const channelId = channelIds.get(q.channel)!;
    const id = (await db.query<{ id: string }>(
      'INSERT INTO public.queues (organization_id, channel_id, name, kind) VALUES ($1, $2, $3, $4) RETURNING id',
      [org, channelId, q.name, q.kind],
    )).rows[0].id;
    queueIds.set(q.key, { id, channel: channelId });
  }

  for (const reason of spec.reasons) {
    await db.query('INSERT INTO public.close_reasons (organization_id, name) VALUES ($1, $2)', [org, reason]);
  }

  const passwordHash = await hashPassword(password);
  const userIds = new Map<string, string>();
  for (const u of spec.users) {
    const id = (await db.query<{ id: string }>(
      `INSERT INTO public.users (organization_id, email_norm, full_name, role, password_hash, profile_id)
       VALUES ($1, $2, $3, $4, $5, (SELECT id FROM public.access_profiles WHERE organization_id = $1 AND name = $6)) RETURNING id`,
      [org, normalizeEmail(u.email), u.name, u.role, passwordHash, PROFILE_BY_ROLE[u.role]],
    )).rows[0].id;
    userIds.set(u.email, id);
    for (const ch of u.channels) {
      await db.query('INSERT INTO public.user_channels (organization_id, user_id, channel_id) VALUES ($1, $2, $3)', [org, id, channelIds.get(ch)]);
    }
    for (const q of u.queues) {
      await db.query('INSERT INTO public.user_queues (organization_id, user_id, queue_id) VALUES ($1, $2, $3)', [org, id, queueIds.get(q)!.id]);
    }
  }

  // A conta sintética de demonstração precisa cobrir jornadas positivas de dados sensíveis.
  // Isto representa concessão explícita do Master no tenant de fixture; migrations mantêm o perfil
  // Agente novo sem `contact.sensitive.read`, e a conta Agente (consulta) continua sem essa permissão.
  if (spec.slug === 'clinica-demo') {
    await db.query(
      `INSERT INTO public.access_profile_permissions (organization_id, profile_id, permission)
       SELECT $1, p.id, 'contact.sensitive.read'
         FROM public.access_profiles p
        WHERE p.organization_id = $1 AND p.canonical_profile_kind = 'agent'
       ON CONFLICT (profile_id, permission) DO NOTHING`,
      [org],
    );
  }

  const contactIds = new Map<string, string>();
  for (const c of spec.contacts) {
    const id = (await db.query<{ id: string }>(
      `INSERT INTO public.contacts (organization_id, full_name, phone_digits, email_norm, status, relationship, category)
       VALUES ($1, $2, $3, $4, 'Ativo', 'Paciente', 'Contato Frio') RETURNING id`,
      [org, c.name, c.phone, c.email ? normalizeEmail(c.email) : null],
    )).rows[0].id;
    contactIds.set(c.phone, id);
    if (c.cpf || c.convenio || c.plano) {
      await db.query(
        'INSERT INTO public.contact_sensitive (contact_id, organization_id, cpf_digits, convenio, plano) VALUES ($1, $2, $3, $4, $5)',
        [id, org, c.cpf ?? null, c.convenio ?? null, c.plano ?? null],
      );
    }
  }

  if (spec.openConversation) {
    const oc = spec.openConversation;
    const q = queueIds.get(oc.queue)!;
    const conv = (await db.query<{ id: string }>(
      `INSERT INTO public.conversations (organization_id, contact_id, channel_id, queue_id, status)
       VALUES ($1, $2, $3, $4, 'fila') RETURNING id`,
      [org, contactIds.get(oc.contact), q.channel, q.id],
    )).rows[0].id;
    await db.query(
      "INSERT INTO public.messages (organization_id, conversation_id, direction, body) VALUES ($1, $2, 'entrada', $3)",
      [org, conv, oc.message],
    );
    await db.query(
      "INSERT INTO public.conversation_events (organization_id, conversation_id, kind, label) VALUES ($1, $2, 'aberta', 'Conversa aberta (seed sintético)')",
      [org, conv],
    );
  }

  await audit(db, { orgId: org, actorId: null, action: 'seed_applied', objectType: 'organization', objectId: org, detail: { count: spec.users.length } });
}

/** Acrescenta usuários do roteiro que ainda não existem numa organização já semeada (seed idempotente). */
async function ensureUsers(db: Db, spec: OrgSpec, password: string): Promise<number> {
  const org = (await db.query<{ id: string }>('SELECT id FROM public.organizations WHERE slug = $1', [spec.slug])).rows[0];
  if (!org) return 0;
  const channelRows = (await db.query<{ id: string; name: string }>('SELECT id, name FROM public.channels WHERE organization_id = $1', [org.id])).rows;
  const queueRows = (await db.query<{ id: string; name: string }>('SELECT id, name FROM public.queues WHERE organization_id = $1', [org.id])).rows;
  const chId = (key: string) => channelRows.find((c) => c.name === spec.channels.find((x) => x.key === key)!.name)!.id;
  const qId = (key: string) => queueRows.find((q) => q.name === spec.queues.find((x) => x.key === key)!.name)!.id;
  let added = 0;
  for (const u of spec.users) {
    if ((await db.query('SELECT 1 FROM public.users WHERE organization_id = $1 AND email_norm = $2', [org.id, normalizeEmail(u.email)])).rowCount) continue;
    const id = (await db.query<{ id: string }>(
      `INSERT INTO public.users (organization_id, email_norm, full_name, role, password_hash, profile_id)
       VALUES ($1, $2, $3, $4, $5, (SELECT id FROM public.access_profiles WHERE organization_id = $1 AND name = $6)) RETURNING id`,
      [org.id, normalizeEmail(u.email), u.name, u.role, await hashPassword(password), PROFILE_BY_ROLE[u.role]],
    )).rows[0].id;
    for (const ch of u.channels) await db.query('INSERT INTO public.user_channels (organization_id, user_id, channel_id) VALUES ($1, $2, $3)', [org.id, id, chId(ch)]);
    for (const q of u.queues) await db.query('INSERT INTO public.user_queues (organization_id, user_id, queue_id) VALUES ($1, $2, $3)', [org.id, id, qId(q)]);
    added++;
  }
  return added;
}

/** Preserve legacy full-contact visibility in these explicitly synthetic QA tenants only. */
async function ensureFixtureContactViews(db: Db): Promise<void> {
  await db.query(
    `UPDATE public.access_profiles p
        SET contact_view = 'all'
       FROM public.organizations o
      WHERE o.id = p.organization_id
        AND o.slug = ANY($1::text[])
        AND (p.is_master OR EXISTS (
          SELECT 1 FROM public.access_profile_permissions pp
           WHERE pp.profile_id = p.id AND pp.permission = 'contact.read'
        ))`,
    [[SPEC_A.slug, SPEC_B.slug]],
  );
}

export async function seed(): Promise<'applied' | 'already_present'> {
  if (process.env.NODE_ENV === 'production') throw new Error('Seed recusado: NODE_ENV=production');
  if (process.env.DOCTORSALE_DEPLOYMENT_MODE === 'customer') {
    throw new Error('Seed recusado: DOCTORSALE_DEPLOYMENT_MODE=customer');
  }
  if (process.env.DOCTORSALE_SEED !== '1') throw new Error('Seed recusado: defina DOCTORSALE_SEED=1 (somente ambiente local)');

  const password = readSecretFile(process.env.SEED_PASSWORD_FILE ?? '');
  if (password.length < 16) throw new Error('Senha de seed ausente ou curta demais');

  const client = new pg.Client({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT ?? 5432),
    database: process.env.DB_NAME,
    user: 'doctorsale_migrator',
    password: readSecretFile(process.env.DB_MIGRATOR_PASSWORD_FILE ?? ''),
  });
  await client.connect();
  try {
    const exists = await client.query('SELECT 1 FROM public.organizations WHERE slug = $1', [SPEC_A.slug]);
    if (exists.rowCount) {
      await client.query('BEGIN');
      const added = (await ensureUsers(client, SPEC_A, password)) + (await ensureUsers(client, SPEC_B, password));
      await ensureFixtureContactViews(client);
      await client.query('COMMIT');
      return added > 0 ? 'applied' : 'already_present';
    }
    await client.query('BEGIN');
    await applySpec(client, SPEC_A, password);
    await applySpec(client, SPEC_B, password);
    await ensureFixtureContactViews(client);
    await client.query('COMMIT');
    return 'applied';
  } catch (err) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw err;
  } finally {
    await client.end();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  seed()
    .then((state) => console.log(JSON.stringify({ event: 'seed_ok', state })))
    .catch((err: Error) => {
      console.error(JSON.stringify({ event: 'seed_refused', message: err.message }));
      process.exit(1);
    });
}
