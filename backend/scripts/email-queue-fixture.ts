/**
 * Fixture local de Meus E-mails (EML-01/06/07/08). Mecanismo exclusivo de teste em banco descartável.
 * Dados 100% sintéticos: endereços em .example.test, assuntos e corpos inventados. Nenhuma conexão externa.
 * Recusa NODE_ENV=production e modo customer; exige DOCTORSALE_EMAIL_FIXTURE=1 (confirmação explícita de ambiente local).
 * Usa o papel de migração (dono das tabelas); o runtime nunca executa esta fixture.
 *
 * Uso: DOCTORSALE_EMAIL_FIXTURE=1 node --import tsx scripts/email-queue-fixture.ts
 * Saída: JSON com identificadores criados (sem endereços reais, sem segredos).
 */
import pg from 'pg';
import { readSecretFile } from '../src/config.js';
import { insertEmailFixture } from '../src/email-queue.js';

function required(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Variável obrigatória ausente: ${name}`);
  return v;
}

export async function runEmailFixture(): Promise<Record<string, unknown>> {
  if (process.env.NODE_ENV === 'production') throw new Error('Fixture recusada em produção');
  if (process.env.DOCTORSALE_DEPLOYMENT_MODE === 'customer') throw new Error('Fixture recusada no modo customer');
  if (process.env.DOCTORSALE_EMAIL_FIXTURE !== '1') throw new Error('Defina DOCTORSALE_EMAIL_FIXTURE=1 (somente ambiente local)');

  const client = new pg.Client({
    host: required('DB_HOST'),
    port: Number(process.env.DB_PORT ?? 5432),
    database: required('DB_NAME'),
    user: 'doctorsale_migrator',
    password: readSecretFile(required('DB_MIGRATOR_PASSWORD_FILE')),
  });
  await client.connect();
  try {
    await client.query('BEGIN');
    const orgOf = async (slug: string) => (await client.query<{ id: string }>(
      'SELECT id FROM public.organizations WHERE slug = $1', [slug])).rows[0]?.id;
    const userOf = async (orgId: string, email: string) => (await client.query<{ id: string }>(
      'SELECT id FROM public.users WHERE organization_id = $1 AND email_norm = $2', [orgId, email])).rows[0]?.id;

    const demo = await orgOf('clinica-demo');
    const qa = await orgOf('clinica-qa');
    if (!demo || !qa) throw new Error('Seed sintético ausente: rode o seed local antes da fixture');

    // Motivos de encerramento do canal e-mail (um inativo para testar a recusa de motivo inativo).
    for (const org of [demo, qa]) {
      await client.query(
        `INSERT INTO public.email_close_reasons (organization_id, name, active) VALUES
           ($1, 'Atendido por telefone', true), ($1, 'Sem retorno do contato', true),
           ($1, 'Encaminhado a outro setor', true), ($1, 'Motivo inativo de teste', false)
         ON CONFLICT DO NOTHING`, [org]);
    }

    // Tags: duas de E-mail (ativas) e uma de Conversa, para provar o isolamento por canal (EML-08).
    for (const org of [demo, qa]) {
      await client.query(
        `INSERT INTO public.tags (organization_id, name, tag_type, color, active) VALUES
           ($1, 'Resolvido por e-mail', 'email', '#2E7D32', true),
           ($1, 'Aguardando retorno', 'email', '#B26A00', true),
           ($1, 'Tag de conversa de teste', 'conversation', '#1F4E9E', true)
         ON CONFLICT DO NOTHING`, [org]);
    }

    const ownerA = await userOf(demo, 'agente.a@clinica-demo.example.test');
    const ownerB = await userOf(demo, 'agente.b@clinica-demo.example.test');
    const ownerQa = await userOf(qa, 'agente@clinica-qa.example.test');
    if (!ownerA || !ownerB || !ownerQa) throw new Error('Usuários sintéticos ausentes: rode o seed local antes da fixture');

    const ids: Record<string, string> = {};
    ids.recebidoNaoLido1 = await insertEmailFixture(client, {
      orgId: demo, ownerUserId: ownerA, address: 'agente.a.mail@clinica-demo.example.test', direction: 'recebido',
      subject: 'Retorno de exame (sintético)', counterpartAddress: 'paciente.sintetico1@contato.example.test',
      bodyText: 'Mensagem sintética de teste. Sem dados reais.' });
    ids.recebidoNaoLido2 = await insertEmailFixture(client, {
      orgId: demo, ownerUserId: ownerA, address: 'agente.a.mail@clinica-demo.example.test', direction: 'recebido',
      subject: 'Dúvida sobre orçamento (sintético)', counterpartAddress: 'contato.sintetico2@contato.example.test',
      bodyText: 'Texto fictício para testar a fila.' });
    ids.recebidoLido = await insertEmailFixture(client, {
      orgId: demo, ownerUserId: ownerA, address: 'agente.a.mail@clinica-demo.example.test', direction: 'recebido',
      subject: 'Confirmação de horário (sintético)', counterpartAddress: 'contato.sintetico3@contato.example.test',
      bodyText: 'Texto fictício já lido.', read: true });
    ids.enviado = await insertEmailFixture(client, {
      orgId: demo, ownerUserId: ownerA, address: 'agente.a.mail@clinica-demo.example.test', direction: 'enviado',
      subject: 'Orientações enviadas (sintético)', counterpartAddress: 'contato.sintetico4@contato.example.test',
      bodyText: 'Resposta fictícia enviada pelo usuário de teste.' });
    // Caixa de outro usuário: nunca deve aparecer para agente.a (PRM-R3 não promovida).
    ids.outroUsuario = await insertEmailFixture(client, {
      orgId: demo, ownerUserId: ownerB, address: 'agente.b.mail@clinica-demo.example.test', direction: 'recebido',
      subject: 'Caixa do agente B (sintético)', counterpartAddress: 'contato.sintetico5@contato.example.test',
      bodyText: 'Item de outro usuário para teste de isolamento.' });
    // Outra organização: nunca deve aparecer para a organização demo.
    ids.outraOrganizacao = await insertEmailFixture(client, {
      orgId: qa, ownerUserId: ownerQa, address: 'agente.qa.mail@clinica-qa.example.test', direction: 'recebido',
      subject: 'Caixa de outra organização (sintético)', counterpartAddress: 'contato.sintetico6@contato.example.test',
      bodyText: 'Item de outra organização para teste de isolamento.' });

    // Identificadores de catálogo usados pelos testes de recusa (motivo inativo, tag de conversa).
    const reasonRows = (await client.query<{ id: string; name: string }>(
      'SELECT id, name FROM public.email_close_reasons WHERE organization_id = $1', [demo])).rows;
    const tagRows = (await client.query<{ id: string; name: string }>(
      'SELECT id, name FROM public.tags WHERE organization_id = $1', [demo])).rows;
    const pick = <T extends { name: string }>(rows: T[], name: string) => rows.find((r) => r.name === name)?.id;
    const catalog = {
      reasonAtivo: pick(reasonRows, 'Atendido por telefone'),
      reasonInativo: pick(reasonRows, 'Motivo inativo de teste'),
      tagEmail: pick(tagRows, 'Resolvido por e-mail'),
      tagConversa: pick(tagRows, 'Tag de conversa de teste'),
    };
    await client.query('COMMIT');
    return { ok: true, ids, catalog, orgDemo: demo, orgQa: qa, agenteA: ownerA, ownerB, ownerQa };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw err;
  } finally {
    await client.end();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  runEmailFixture()
    .then((summary) => console.log(JSON.stringify(summary)))
    .catch((err: Error) => {
      console.error(JSON.stringify({ ok: false, message: err.message }));
      process.exit(1);
    });
}
