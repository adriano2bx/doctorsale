import type pg from 'pg';

export const CUSTOMER_PROMOTION_CONFIRM = 'PROMOTE_EXISTING_EVALUATION_TO_CUSTOMER';
const EVALUATION_SLUG = 'doctorsale-avaliacao';
const CUSTOMER_SLUG = /^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/;
const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const BASELINE_TABLES = new Set([
  'organizations', 'users', 'sessions', 'audit_events',
  'access_profiles', 'access_profile_permissions',
  'document_types', 'activity_types', 'activity_type_aliases', 'contact_qualification_options',
  // Runtime status created by login/presence. Sessions are revoked on promotion, so it is reset offline below.
  'agent_presence',
]);

export class CustomerPromotionError extends Error {}

export interface CustomerPromotionConfig {
  confirm?: string;
  slug?: string;
  name?: string;
  orgType?: string;
  adminEmail?: string;
  adminName?: string;
}

export interface CustomerPromotionResult {
  state: 'not_requested' | 'promoted' | 'already_promoted';
  revokedSessions: number;
}

function validateConfig(config: CustomerPromotionConfig): Required<CustomerPromotionConfig> {
  if (config.confirm !== CUSTOMER_PROMOTION_CONFIRM) {
    throw new CustomerPromotionError('Confirmação da conversão ausente ou inválida');
  }
  const slug = config.slug ?? '';
  const name = (config.name ?? '').trim();
  const orgType = config.orgType ?? '';
  const adminEmail = (config.adminEmail ?? '').trim().toLowerCase();
  const adminName = (config.adminName ?? '').normalize('NFKC').trim();
  if (!CUSTOMER_SLUG.test(slug) || slug === EVALUATION_SLUG) {
    throw new CustomerPromotionError('Código da organização Customer inválido');
  }
  if ([...name].length < 3 || [...name].length > 120) {
    throw new CustomerPromotionError('Nome da organização Customer inválido');
  }
  if (orgType !== 'saude' && orgType !== 'negocios') {
    throw new CustomerPromotionError('Tipo da organização Customer inválido');
  }
  if (adminEmail.length > 254 || !EMAIL_SHAPE.test(adminEmail)) {
    throw new CustomerPromotionError('E-mail do administrador Customer inválido');
  }
  if ([...adminName].length < 3 || [...adminName].length > 120 || /[\u0000-\u001f\u007f]/.test(adminName)) {
    throw new CustomerPromotionError('Nome do administrador Customer inválido');
  }
  return { confirm: config.confirm, slug, name, orgType, adminEmail, adminName };
}

/**
 * Promove a única organização de avaliação criada pelo bootstrap antigo, no mesmo banco.
 * Não remove dados de negócio: se houver algo além dos catálogos padrão/bootstrap, recusa e informa
 * apenas nomes de tabelas e contagens. Mantém o hash de senha do Master e revoga sessões antigas.
 */
export async function promoteEvaluationTenant(
  client: pg.Client,
  config: CustomerPromotionConfig,
): Promise<CustomerPromotionResult> {
  const hasValues = [config.slug, config.name, config.orgType, config.adminEmail, config.adminName]
    .some((value) => value !== undefined && value !== '');
  const requested = config.confirm !== undefined && config.confirm !== '';
  if (!requested && !hasValues) return { state: 'not_requested', revokedSessions: 0 };

  const input = validateConfig(config);
  await client.query('BEGIN');
  try {
    const reserved = await client.query<{ id: string; org_type: string }>(
      'SELECT id, org_type FROM public.organizations WHERE slug = $1 FOR UPDATE', [EVALUATION_SLUG],
    );
    if (reserved.rowCount === 0) {
      const existing = await client.query<{ id: string; org_type: string }>(
        'SELECT id, org_type FROM public.organizations WHERE slug = $1 AND name = $2', [input.slug, input.name],
      );
      if (existing.rowCount === 1) {
        await client.query('COMMIT');
        return { state: 'already_promoted', revokedSessions: 0 };
      }
      throw new CustomerPromotionError('Organização reservada de avaliação não encontrada');
    }
    if (reserved.rowCount !== 1) throw new CustomerPromotionError('Banco contém mais de uma organização reservada');
    const orgId = reserved.rows[0].id;
    if (reserved.rows[0].org_type !== input.orgType) {
      throw new CustomerPromotionError('Tipo informado difere do tipo imutável já definido para a organização');
    }

    const organizations = await client.query<{ n: number }>('SELECT count(*)::int AS n FROM public.organizations');
    if (Number(organizations.rows[0].n) !== 1) {
      throw new CustomerPromotionError('Conversão recusada: o banco contém outras organizações');
    }
    const users = await client.query<{ id: string; role: string; status: string; email_norm: string }>(
      'SELECT id, role, status, email_norm FROM public.users WHERE organization_id = $1 FOR UPDATE', [orgId],
    );
    if (users.rowCount !== 1 || users.rows[0].role !== 'master' || users.rows[0].status !== 'ativo') {
      throw new CustomerPromotionError('Conversão recusada: esperado exatamente um usuário Master ativo');
    }

    const scopedTables = await client.query<{ table_name: string }>(
      `SELECT c.relname AS table_name
         FROM pg_catalog.pg_class c
         JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
         JOIN pg_catalog.pg_attribute a ON a.attrelid = c.oid
        WHERE n.nspname = 'public' AND c.relkind IN ('r','p')
          AND a.attname = 'organization_id' AND NOT a.attisdropped
        ORDER BY c.relname`,
    );
    const blockers: string[] = [];
    for (const { table_name: table } of scopedTables.rows) {
      if (BASELINE_TABLES.has(table)) continue;
      const safeTable = table.replaceAll('"', '""');
      const count = await client.query<{ n: number }>(
        `SELECT count(*)::int AS n FROM public."${safeTable}" WHERE organization_id = $1`, [orgId],
      );
      const n = Number(count.rows[0].n);
      if (n > 0) blockers.push(`${table}:${n}`);
    }
    if (blockers.length > 0) {
      throw new CustomerPromotionError(`Conversão recusada: há dados de avaliação que precisam ser revisados (${blockers.join(', ')})`);
    }
    const slugConflict = await client.query<{ id: string }>(
      'SELECT id FROM public.organizations WHERE slug = $1 AND id <> $2', [input.slug, orgId],
    );
    if (slugConflict.rowCount) throw new CustomerPromotionError('Código da organização Customer já está em uso');
    const emailConflict = await client.query<{ id: string }>(
      'SELECT id FROM public.users WHERE email_norm = $1 AND id <> $2', [input.adminEmail, users.rows[0].id],
    );
    if (emailConflict.rowCount) throw new CustomerPromotionError('E-mail do administrador Customer já está em uso');

    const revoked = await client.query('DELETE FROM public.sessions WHERE organization_id = $1', [orgId]);
    await client.query(
      `UPDATE public.agent_presence
          SET availability = 'offline', pause_reason = NULL, pause_started_at = NULL, updated_at = now()
        WHERE organization_id = $1`, [orgId],
    );
    await client.query(
      'UPDATE public.organizations SET slug = $1, name = $2 WHERE id = $3', [input.slug, input.name, orgId],
    );
    await client.query(
      'UPDATE public.users SET email_norm = $1, full_name = $2 WHERE id = $3 AND organization_id = $4',
      [input.adminEmail, input.adminName, users.rows[0].id, orgId],
    );
    await client.query(
      `INSERT INTO public.audit_events (organization_id, actor_user_id, action, object_type, object_id, detail)
       VALUES ($1, $2, 'evaluation_tenant_promoted', 'organization', $4, $3::jsonb)`,
      [orgId, users.rows[0].id, JSON.stringify({ revokedSessions: revoked.rowCount ?? 0 }), orgId],
    );
    await client.query('COMMIT');
    return { state: 'promoted', revokedSessions: revoked.rowCount ?? 0 };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw err;
  }
}
