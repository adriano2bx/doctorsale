/**
 * Verificações defensivas de banco, executadas com o papel de runtime (doctorsale_app) dentro do contêiner da API.
 * Não grava dados persistentes: escritas de teste rodam em transação e são revertidas.
 * Saída: apenas nomes de verificação e resultado (true/false). Nenhum dado de tenant é impresso.
 *
 * `assertRuntimeDatabaseRole` é chamada no startup do processo da API (server.ts). Nunca é chamada pelo migrator.
 * Importar este módulo não executa as verificações: só o ponto de entrada `node dist/db-checks.js` as executa.
 */
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import pg from 'pg';
import { loadAppConfig, RUNTIME_DB_APP_USER } from './config.js';

export type RuntimeRoleQueryable = Pick<pg.Pool, 'query'>;

interface RuntimeRoleRow {
  rolname: string;
  rolsuper: boolean;
  rolbypassrls: boolean;
  /** Verdadeiro se o papel efetivo ou qualquer papel do qual ele é membro (direta ou indiretamente) é superusuário ou BYPASSRLS. */
  privileged_in_chain: boolean;
  /** Verdadeiro se o papel efetivo é dono de alguma tabela do schema public (dono de tabela pode contornar RLS sem FORCE). */
  owns_public_tables: boolean;
}

const RUNTIME_ROLE_QUERY = `
WITH RECURSIVE chain(oid) AS (
  SELECT oid FROM pg_roles WHERE rolname = current_user
  UNION
  SELECT m.roleid FROM pg_auth_members m JOIN chain c ON m.member = c.oid
)
SELECT r.rolname,
       r.rolsuper,
       r.rolbypassrls,
       EXISTS (SELECT 1 FROM chain c JOIN pg_roles g ON g.oid = c.oid WHERE g.rolsuper OR g.rolbypassrls) AS privileged_in_chain,
       EXISTS (SELECT 1 FROM pg_tables t WHERE t.schemaname = 'public' AND t.tableowner = r.rolname) AS owns_public_tables
FROM pg_roles r
WHERE r.rolname = current_user`;

/**
 * Falha fechado se o papel efetivo da conexão não for o papel de aplicação esperado, se tiver superusuário ou BYPASSRLS
 * (direto ou por membership), ou se for dono de tabelas do schema public. Falha de conexão ou consulta também recusa.
 * As mensagens são constantes: nunca incluem nome de papel, host, senha, caminho de arquivo ou texto do driver.
 * Só o código de erro do PostgreSQL ou de rede (ex.: 28P01, ECONNREFUSED) aparece, quando é seguro.
 */
export async function assertRuntimeDatabaseRole(
  db: RuntimeRoleQueryable,
  expectedRole: string = RUNTIME_DB_APP_USER,
): Promise<void> {
  let row: RuntimeRoleRow | undefined;
  try {
    row = (await db.query<RuntimeRoleRow>(RUNTIME_ROLE_QUERY)).rows[0];
  } catch (err) {
    const code = (err as { code?: unknown }).code;
    const safe = typeof code === 'string' && /^[A-Z0-9]{1,12}$/.test(code) ? code : 'desconhecido';
    throw new Error(`Falha ao verificar papel de banco no startup (código ${safe})`);
  }
  if (!row) throw new Error('Papel de banco efetivo não encontrado no startup');
  if (row.rolname !== expectedRole) {
    throw new Error('Papel de banco efetivo diverge do usuário de aplicação configurado');
  }
  if (row.rolsuper || row.rolbypassrls || row.privileged_in_chain) {
    throw new Error('Papel de aplicação com superusuário ou BYPASSRLS: startup recusado');
  }
  if (row.owns_public_tables) {
    throw new Error('Papel de aplicação é dono de tabelas do schema public: startup recusado');
  }
}

export async function runDbChecks(): Promise<void> {
  const cfg = loadAppConfig();
  const pool = new pg.Pool({ ...cfg.db, max: 2 });
  const results: Record<string, boolean> = {};
  const orgA = process.env.CHECK_ORG_ID ?? '';
  const orgB = process.env.CHECK_OTHER_ORG_ID ?? '';

  const scalar = async <T = string>(sql: string, params: unknown[] = []): Promise<T> => {
    return (await pool.query(sql, params)).rows[0] as unknown as T;
  };

  try {
    const role = await scalar<{ rolname: string; rolsuper: boolean; rolbypassrls: boolean }>(
      'SELECT rolname, rolsuper, rolbypassrls FROM pg_roles WHERE rolname = current_user');
    results['runtime_role_is_app'] = role.rolname === RUNTIME_DB_APP_USER;
    results['runtime_not_superuser'] = role.rolsuper === false;
    results['runtime_no_bypassrls'] = role.rolbypassrls === false;

    const owner = await scalar<{ tableowner: string }>("SELECT tableowner FROM pg_tables WHERE tablename = 'contacts'");
    results['runtime_not_table_owner'] = owner.tableowner !== role.rolname;

    const rls = (await pool.query<{ relname: string; relrowsecurity: boolean }>(
      `SELECT relname, relrowsecurity FROM pg_class
       WHERE relname = ANY($1::text[]) AND relkind = 'r'`,
       [['users', 'contacts', 'conversations', 'messages', 'requisitions', 'requisition_items', 'sessions', 'contact_sensitive', 'contact_marketing_consent_events', 'contact_observations', 'contact_activity_notifications', 'contact_change_history', 'internal_chat_threads', 'internal_chat_messages', 'user_invitations', 'contact_social_profiles', 'product_files', 'private_object_deletion_queue', 'crm_documents', 'document_types', 'contact_photos', 'contact_professional_tags', 'conversation_tags', 'flow_checklist_assignments', 'flow_checklist_notifications']])).rows;
    results['rls_enabled_on_tenant_tables'] = rls.length === 25 && rls.every((r) => r.relrowsecurity);

    const priv = async (table: string, p: string) => (await scalar<{ ok: boolean }>(
      'SELECT has_table_privilege($1, $2) AS ok', [table, p])).ok;
    results['audit_insert_allowed'] = await priv('public.audit_events', 'INSERT');
    results['audit_no_select'] = !(await priv('public.audit_events', 'SELECT'));
    results['audit_no_update'] = !(await priv('public.audit_events', 'UPDATE'));
    results['audit_no_delete'] = !(await priv('public.audit_events', 'DELETE'));
    results['users_no_delete'] = !(await priv('public.users', 'DELETE'));
    results['messages_no_update'] = !(await priv('public.messages', 'UPDATE'));
    const messageColumnUpdates = await scalar<{ status: boolean; body: boolean; reply: boolean; conversation: boolean; direction: boolean; author: boolean; org: boolean; created: boolean }>(
      `SELECT has_column_privilege('public.messages','delivery_status','UPDATE') AS status,
              has_column_privilege('public.messages','body','UPDATE') AS body,
              has_column_privilege('public.messages','reply_to_message_id','UPDATE') AS reply,
              has_column_privilege('public.messages','conversation_id','UPDATE') AS conversation,
              has_column_privilege('public.messages','direction','UPDATE') AS direction,
              has_column_privilege('public.messages','author_user_id','UPDATE') AS author,
              has_column_privilege('public.messages','organization_id','UPDATE') AS org,
              has_column_privilege('public.messages','created_at','UPDATE') AS created`);
    results['message_delivery_columns_only_updateable'] = messageColumnUpdates.status &&
      !messageColumnUpdates.body && !messageColumnUpdates.reply && !messageColumnUpdates.conversation && !messageColumnUpdates.direction &&
      !messageColumnUpdates.author && !messageColumnUpdates.org && !messageColumnUpdates.created;
    results['requisition_items_no_update'] = !(await priv('public.requisition_items', 'UPDATE'));
    results['contact_health_sex_runtime_access'] = await scalar<{ can_read: boolean; can_insert: boolean; can_update: boolean }>(
      `SELECT has_column_privilege('public.contact_sensitive','sex','SELECT') AS can_read,
              has_column_privilege('public.contact_sensitive','sex','INSERT') AS can_insert,
              has_column_privilege('public.contact_sensitive','sex','UPDATE') AS can_update`)
      .then(x => x.can_read && x.can_insert && x.can_update);
    results['contact_change_history_select_insert_allowed'] = (await priv('public.contact_change_history', 'SELECT')) &&
      (await priv('public.contact_change_history', 'INSERT'));
    results['contact_change_history_append_only'] = !(await priv('public.contact_change_history', 'UPDATE')) &&
      !(await priv('public.contact_change_history', 'DELETE')) && !(await priv('public.contact_change_history', 'TRUNCATE'));
    results['contact_social_profiles_select_and_scoped_mutation_privileges'] = (await priv('public.contact_social_profiles', 'SELECT')) &&
      await scalar<{ ok: boolean }>(
        `SELECT has_column_privilege('public.contact_social_profiles','instagram','INSERT')
            AND has_column_privilege('public.contact_social_profiles','organization_id','INSERT')
            AND has_column_privilege('public.contact_social_profiles','instagram','UPDATE')
            AND NOT has_column_privilege('public.contact_social_profiles','organization_id','UPDATE')
            AND NOT has_column_privilege('public.contact_social_profiles','contact_id','UPDATE') AS ok`).then((x) => x.ok);
    results['contact_social_profiles_no_delete_truncate'] = !(await priv('public.contact_social_profiles', 'DELETE')) &&
      !(await priv('public.contact_social_profiles', 'TRUNCATE'));
    results['contact_social_profiles_tenant_rls'] = await scalar<{ ok: boolean }>(
      `SELECT relrowsecurity AND EXISTS (SELECT 1 FROM pg_policy WHERE polrelid=pg_class.oid AND polname='tenant_isolation') AS ok
         FROM pg_class WHERE relname='contact_social_profiles' AND relkind='r'`).then((x) => x.ok);
    results['marketing_consent_insert_allowed'] = await priv('public.contact_marketing_consent_events', 'INSERT');
    results['marketing_consent_no_update'] = !(await priv('public.contact_marketing_consent_events', 'UPDATE'));
    results['marketing_consent_no_delete'] = !(await priv('public.contact_marketing_consent_events', 'DELETE'));

    // Chat interno (CHT-01, migração 0038): leitura e inserção; sem UPDATE, DELETE ou TRUNCATE no runtime.
    // Os gatilhos da 0038 bloqueiam UPDATE/DELETE também para outros papéis, mas não TRUNCATE: essa parte depende do REVOKE.
    for (const table of ['internal_chat_threads', 'internal_chat_messages']) {
      results[`${table}_select_insert_allowed`] = (await priv(`public.${table}`, 'SELECT')) && (await priv(`public.${table}`, 'INSERT'));
      results[`${table}_no_update_delete_truncate`] = !(await priv(`public.${table}`, 'UPDATE')) &&
        !(await priv(`public.${table}`, 'DELETE')) && !(await priv(`public.${table}`, 'TRUNCATE'));
    }
    const chatNoCtx = await pool.connect();
    try {
      await chatNoCtx.query('BEGIN');
      const chatRows = (await chatNoCtx.query(
        `SELECT (SELECT count(*)::int FROM public.internal_chat_threads) + (SELECT count(*)::int FROM public.internal_chat_messages) AS n`)).rows[0].n as number;
      await chatNoCtx.query('ROLLBACK');
      results['internal_chat_no_context_sees_zero_rows'] = chatRows === 0;
    } finally {
      chatNoCtx.release();
    }
    // Flows e tarefas (FLW, migração 0040): RLS em todas as tabelas novas e privilégios mínimos do runtime.
    const flowTables = ['flow_definitions', 'flow_stages', 'flow_stage_checklist_items', 'flow_stage_assignments',
      'flow_close_reasons', 'flows', 'flow_assignments', 'flow_tags', 'flow_checklist_states', 'flow_tasks', 'flow_timeline_events',
      'flow_checklist_assignments', 'flow_checklist_notifications'];
    const flowRls = (await pool.query<{ relname: string; relrowsecurity: boolean }>(
      `SELECT relname, relrowsecurity FROM pg_class WHERE relname = ANY($1::text[]) AND relkind = 'r'`, [flowTables])).rows;
    results['flow_rls_enabled_on_all_tables'] = flowRls.length === flowTables.length && flowRls.every((r) => r.relrowsecurity);
    // Leitura e inserção nas tabelas de registro; atualização só onde o fluxo muda estado; nunca TRUNCATE.
    const flowNoDelete = ['flow_definitions', 'flow_stages', 'flow_stage_checklist_items', 'flow_close_reasons', 'flows', 'flow_checklist_states', 'flow_tasks'];
    results['flow_config_and_flows_no_delete_truncate'] = (await Promise.all(flowNoDelete.map(async (t) =>
      !(await priv(`public.${t}`, 'DELETE')) && !(await priv(`public.${t}`, 'TRUNCATE'))))).every(Boolean);
    results['flow_registry_select_insert_allowed'] = (await Promise.all(['flow_definitions', 'flow_stages', 'flows', 'flow_tasks', 'flow_timeline_events']
      .map(async (t) => (await priv(`public.${t}`, 'SELECT')) && (await priv(`public.${t}`, 'INSERT'))))).every(Boolean);
    results['flows_update_allowed_for_state_changes'] = (await priv('public.flows', 'UPDATE')) && (await priv('public.flow_tasks', 'UPDATE'));
    // Associações substituíveis (atribuições e tags) podem ser removidas e recriadas, sem TRUNCATE.
    results['flow_links_delete_only_replaceable'] = (await Promise.all(['flow_stage_assignments', 'flow_assignments', 'flow_tags']
      .map(async (t) => (await priv(`public.${t}`, 'DELETE')) && !(await priv(`public.${t}`, 'TRUNCATE'))))).every(Boolean);
    results['flow_checklist_assignments_replaceable'] = (await priv('public.flow_checklist_assignments', 'SELECT')) &&
      (await priv('public.flow_checklist_assignments', 'INSERT')) && (await priv('public.flow_checklist_assignments', 'DELETE')) &&
      !(await priv('public.flow_checklist_assignments', 'UPDATE')) && !(await priv('public.flow_checklist_assignments', 'TRUNCATE'));
    results['flow_checklist_notification_read_only_update'] = (await priv('public.flow_checklist_notifications', 'SELECT')) &&
      (await priv('public.flow_checklist_notifications', 'INSERT')) && !(await priv('public.flow_checklist_notifications', 'DELETE')) &&
      !(await priv('public.flow_checklist_notifications', 'UPDATE')) &&
      (await scalar<{ ok: boolean }>("SELECT has_column_privilege('public.flow_checklist_notifications','read_at','UPDATE') AS ok")).ok &&
      !(await scalar<{ ok: boolean }>("SELECT has_column_privilege('public.flow_checklist_notifications','recipient_user_id','UPDATE') AS ok")).ok;
    // Timeline append-only: sem UPDATE, DELETE ou TRUNCATE para o runtime; gatilho também bloqueia os demais papéis.
    results['flow_timeline_append_only'] = !(await priv('public.flow_timeline_events', 'UPDATE')) &&
      !(await priv('public.flow_timeline_events', 'DELETE')) && !(await priv('public.flow_timeline_events', 'TRUNCATE'));
    results['flow_timeline_immutable_trigger'] = (await scalar<{ ok: boolean }>(
      `SELECT EXISTS (SELECT 1 FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid
         WHERE c.relname = 'flow_timeline_events' AND NOT t.tgisinternal AND t.tgname = 'flow_timeline_events_immutable') AS ok`)).ok;
    results['flows_stage_and_lock_triggers'] = (await scalar<{ ok: boolean }>(
      `SELECT (SELECT count(*) FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid
         WHERE c.relname = 'flows' AND NOT t.tgisinternal AND t.tgname IN ('flows_stage_consistency', 'flows_lock_closed')) = 2 AS ok`)).ok;
    // Controle negativo: sem contexto de organização, nenhuma linha de Flows é visível.
    const flowNoCtx = await pool.connect();
    try {
      await flowNoCtx.query('BEGIN');
      const n = (await flowNoCtx.query(
        `SELECT (SELECT count(*) FROM public.flows)::int + (SELECT count(*) FROM public.flow_timeline_events)::int
              + (SELECT count(*) FROM public.flow_tasks)::int + (SELECT count(*) FROM public.flow_definitions)::int AS n`)).rows[0].n as number;
      await flowNoCtx.query('ROLLBACK');
      results['flow_no_context_sees_zero_rows'] = n === 0;
    } finally {
      flowNoCtx.release();
    }
    // Controle negativo de tenant: com contexto da organização A, inserir definição da organização B é recusado pelo RLS.
    if (orgA && orgB) {
      const fc = await pool.connect();
      try {
        await fc.query('BEGIN');
        await fc.query("SELECT set_config('app.org_id', $1, true)", [orgA]);
        let blocked = false;
        try {
          await fc.query("INSERT INTO public.flow_definitions (organization_id, kind, name, active) VALUES ($1, 'process', 'Teste Bloqueado', false)", [orgB]);
        } catch (err) {
          blocked = (err as { code?: string }).code === '42501';
        }
        results['flow_cross_tenant_insert_blocked'] = blocked;
        await fc.query('ROLLBACK');
      } finally {
        fc.release();
      }
    }

    const activityUpdates = await scalar<{ state: boolean; completed: boolean; description: boolean; occurred: boolean; owner: boolean; org: boolean }>(
      `SELECT has_column_privilege('public.contact_activities','state','UPDATE') AS state,
              has_column_privilege('public.contact_activities','completed_at','UPDATE') AS completed,
              has_column_privilege('public.contact_activities','description','UPDATE') AS description,
              has_column_privilege('public.contact_activities','occurred_at','UPDATE') AS occurred,
              has_column_privilege('public.contact_activities','responsible_user_id','UPDATE') AS owner,
              has_column_privilege('public.contact_activities','organization_id','UPDATE') AS org`);
    results['activity_completion_columns_only_updateable'] = activityUpdates.state && activityUpdates.completed && !activityUpdates.description && !activityUpdates.occurred && !activityUpdates.owner && !activityUpdates.org;
    results['notification_mark_read_allowed'] = await scalar<{ ok: boolean }>("SELECT has_column_privilege('public.contact_activity_notifications','read_at','UPDATE') AS ok").then(x=>x.ok);
    results['notification_other_columns_not_updateable'] = !(await scalar<{ ok: boolean }>("SELECT has_column_privilege('public.contact_activity_notifications','recipient_user_id','UPDATE') AS ok").then(x=>x.ok));

    // A-05 e A-07.1: o runtime não lê hashes nem escreve sessões diretamente; criação/revogação usam funções
    // SECURITY DEFINER com guardas. As colunas de identidade e contadores continuam legíveis.
    const colPriv = async (table: string, col: string, p: string) => (await scalar<{ ok: boolean }>(
      'SELECT has_column_privilege($1, $2, $3) AS ok', [table, col, p])).ok;
    results['users_password_hash_not_selectable'] = !(await colPriv('public.users', 'password_hash', 'SELECT'));
    const usersIdentityCols = ['id', 'organization_id', 'full_name', 'status', 'profile_id'];
    results['users_identity_columns_selectable'] = (await Promise.all(usersIdentityCols.map((c) => colPriv('public.users', c, 'SELECT')))).every(Boolean);
    results['sessions_token_hash_not_selectable'] = !(await colPriv('public.sessions', 'token_hash', 'SELECT'));
    results['sessions_update_denied'] = !(await scalar<{ ok: boolean }>("SELECT has_any_column_privilege('public.sessions','UPDATE') AS ok").then(x => x.ok));
    results['sessions_insert_denied'] = !(await priv('public.sessions', 'INSERT'));
    results['sessions_admin_revoke_function_callable'] = (await scalar<{ ok: boolean }>(
      "SELECT has_function_privilege('doctorsale_app', 'public.session_revoke_user_sessions(uuid,uuid)', 'EXECUTE') AS ok")).ok;
    const sessionsCounterCols = ['user_id', 'revoked_at', 'expires_at'];
    results['sessions_counter_columns_selectable'] = (await Promise.all(sessionsCounterCols.map((c) => colPriv('public.sessions', c, 'SELECT')))).every(Boolean);

    // Sem contexto de organização, nenhuma linha de tenant aparece (mesmo com dados existentes).
    const noCtx = await pool.connect();
    try {
      await noCtx.query('BEGIN');
      const n = (await noCtx.query('SELECT count(*)::int AS n FROM public.contacts')).rows[0].n as number;
      await noCtx.query('ROLLBACK');
      results['rls_no_context_sees_zero_rows'] = n === 0;
    } finally {
      noCtx.release();
    }

    if (orgA && orgB) {
      const c = await pool.connect();
      try {
        await c.query('BEGIN');
        await c.query("SELECT set_config('app.org_id', $1, true)", [orgA]);
        const own = (await c.query('SELECT count(*)::int AS n FROM public.contacts')).rows[0].n as number;
        results['rls_context_sees_own_org'] = own > 0;
        let blocked = false;
        const testPhone = `009${String(Date.now()).slice(-8)}`;
        try {
          await c.query(
            "INSERT INTO public.contacts (organization_id, full_name, phone_digits, status, relationship, category) VALUES ($1, 'Teste Bloqueado', $2, 'Ativo', 'Paciente', 'Contato Frio')",
            [orgB, testPhone]);
        } catch (err) {
          blocked = (err as { code?: string }).code === '42501';
        }
        results['rls_cross_tenant_insert_blocked'] = blocked;
        await c.query('ROLLBACK');
      } finally {
        c.release();
      }
    } else {
      results['rls_context_checks_skipped'] = false;
    }

    // Limite de login compartilhado (0041): runtime sem acesso direto às tabelas e com EXECUTE só nas funções.
    const throttleTables = ['login_throttle_config', 'login_throttle_meta', 'login_throttle_keys', 'login_throttle_failures'];
    for (const t of throttleTables) {
      const direct = (await Promise.all(['SELECT', 'INSERT', 'UPDATE', 'DELETE'].map((p) => priv(`public.${t}`, p)))).some(Boolean);
      results[`login_throttle_no_direct_access_${t}`] = !direct;
    }
    const throttleRls = await pool.query<{ n: number }>(
      'SELECT count(*)::int AS n FROM pg_class WHERE relname = ANY($1::text[]) AND relkind = $2 AND relrowsecurity',
      [throttleTables, 'r']);
    results['login_throttle_rls_enabled_on_all_tables'] = throttleRls.rows[0]?.n === throttleTables.length;
    const fnExec = async (signature: string) => (await scalar<{ ok: boolean }>(
      'SELECT has_function_privilege($1, $2) AS ok', [`public.${signature}`, 'EXECUTE'])).ok;
    for (const sig of ['login_throttle_settings()', 'login_throttle_reserve(bytea,uuid)', 'login_throttle_mark_known(bytea,uuid)', 'login_throttle_renew(bytea,uuid)',
      'login_throttle_fail(bytea,uuid)', 'login_throttle_clear(bytea,uuid,timestamptz)', 'login_throttle_sweep(integer)']) {
      results[`login_throttle_execute_${sig.split('(')[0]}`] = await fnExec(sig);
    }
    results['login_throttle_check_args_not_executable'] = !(await fnExec('login_throttle_check_args(bytea,uuid)'));
    const throttleSettings = (await pool.query<{ max_failures: number; window_ms: number; lease_ms: number; renew_ms: number; grace_ms: number; max_keys: number }>(
      'SELECT * FROM public.login_throttle_settings()')).rows[0];
    results['login_throttle_settings_local_defaults'] = throttleSettings !== undefined
      && throttleSettings.max_failures === 5 && throttleSettings.window_ms === 900000 && throttleSettings.lease_ms === 60000
      && throttleSettings.renew_ms === 5000 && throttleSettings.grace_ms === 5000 && throttleSettings.max_keys === 10000;
    // Negativos: acesso direto e argumentos inválidos são recusados antes de qualquer escrita.
    const expectCode = async (code: string, fn: () => Promise<unknown>): Promise<boolean> => {
      try {
        await fn();
        return false;
      } catch (err) {
        return (err as { code?: string }).code === code;
      }
    };
    results['login_throttle_direct_select_denied'] = await expectCode('42501', () => pool.query('SELECT 1 FROM public.login_throttle_keys LIMIT 1'));
    results['login_throttle_config_update_denied'] = await expectCode('42501', () =>
      pool.query('UPDATE public.login_throttle_config SET max_failures = 20'));
    results['login_throttle_short_key_rejected'] = await expectCode('22023', () =>
      pool.query('SELECT * FROM public.login_throttle_reserve($1, $2)', [Buffer.alloc(31), randomUUID()]));
    results['login_throttle_mark_known_short_key_rejected'] = await expectCode('22023', () =>
      pool.query('SELECT public.login_throttle_mark_known($1, $2)', [Buffer.alloc(31), randomUUID()]));
    results['login_throttle_bad_sweep_batch_rejected'] = await expectCode('22023', () =>
      pool.query('SELECT public.login_throttle_sweep($1)', [0]));
    results['login_throttle_future_start_rejected'] = await expectCode('22023', () =>
      pool.query("SELECT public.login_throttle_clear($1, $2, now() + interval '1 hour')", [Buffer.alloc(32), randomUUID()]));

    // CONV-12 (0054): pendências com RLS; runtime sem DELETE e sem alterar a visibilidade; estado 'pendente' no contrato.
    results['conv_pending_rls_enabled'] = (await scalar<{ ok: boolean }>(
      "SELECT relrowsecurity AS ok FROM pg_class WHERE relname = 'conversation_pendencies' AND relkind = 'r'")).ok === true;
    results['conv_pending_delete_denied'] = await expectCode('42501', () =>
      pool.query('DELETE FROM public.conversation_pendencies WHERE false'));
    results['conv_pending_visibility_update_denied'] = await expectCode('42501', () =>
      pool.query("UPDATE public.conversation_pendencies SET visibility = 'publica' WHERE false"));
    results['conv_pending_reminder_read_allowed'] = (await scalar<{ok:boolean}>(
      "SELECT has_column_privilege('public.conversation_pendencies','reminder_read_at','UPDATE') AS ok")).ok;
    results['conv_pending_reminder_schedule_immutable'] = !(await scalar<{ok:boolean}>(
      "SELECT has_column_privilege('public.conversation_pendencies','remind_at','UPDATE') AS ok")).ok;
    results['conv_pending_status_in_contract'] = (await scalar<{ ok: boolean }>(
      "SELECT pg_get_constraintdef(oid) LIKE '%pendente%' AS ok FROM pg_constraint WHERE conname = 'conversations_status_check'")).ok === true;

    // Convites de usuário (0062): tenant RLS, token-hash não selecionável pelo runtime, mutações restritas e funções públicas limitadas.
    results['user_invitations_rls_enabled'] = (await scalar<{ ok: boolean }>(
      "SELECT relrowsecurity AS ok FROM pg_class WHERE relname='user_invitations' AND relkind='r'")).ok === true;
    results['user_invitation_token_hash_not_selectable'] = !(await scalar<{ ok: boolean }>(
      "SELECT has_column_privilege('public.user_invitations','token_hash','SELECT') AS ok")).ok;
    results['user_invitation_revoke_only_update'] = (await scalar<{ ok: boolean }>(
      `SELECT has_column_privilege('public.user_invitations','revoked_at','UPDATE')
          AND NOT has_column_privilege('public.user_invitations','accepted_at','UPDATE') AS ok`)).ok;
    results['user_invitation_functions_callable'] = (await scalar<{ ok: boolean }>(
      `SELECT has_function_privilege('public.user_invitation_token_valid(text)','EXECUTE')
          AND has_function_privilege('public.user_invitation_reserve_redeem(text)','EXECUTE')
          AND has_function_privilege('public.user_invitation_redeem(text,text)','EXECUTE') AS ok`)).ok;
    results['user_invitation_redeem_attempts_not_updateable'] = !(await scalar<{ ok: boolean }>(
      "SELECT has_column_privilege('public.user_invitations','redeem_attempts','UPDATE') AS ok")).ok;
    results['user_invitation_direct_hash_select_denied'] = await expectCode('42501', () =>
      pool.query('SELECT token_hash FROM public.user_invitations LIMIT 1'));

    // Private object deletion queue (0070): tenant API may enqueue, only narrow functions can claim/complete/retry.
    results['private_object_deletion_queue_rls_enabled'] = (await scalar<{ ok: boolean }>(
      "SELECT relrowsecurity AS ok FROM pg_class WHERE relname='private_object_deletion_queue' AND relkind='r'")).ok === true;
    results['private_object_deletion_enqueue_allowed'] = await priv('public.private_object_deletion_queue', 'INSERT');
    results['private_object_deletion_direct_read_denied'] = !(await priv('public.private_object_deletion_queue', 'SELECT'));
    results['private_object_deletion_direct_update_denied'] = !(await priv('public.private_object_deletion_queue', 'UPDATE'));
    results['private_object_deletion_direct_delete_denied'] = !(await priv('public.private_object_deletion_queue', 'DELETE'));
    results['private_object_deletion_functions_callable'] = await scalar<{ ok: boolean }>(
      `SELECT has_function_privilege('public.claim_private_object_deletion()','EXECUTE')
          AND has_function_privilege('public.complete_private_object_deletion(uuid)','EXECUTE')
          AND has_function_privilege('public.retry_private_object_deletion(uuid,text)','EXECUTE')
          AND has_function_privilege('public.sweep_stale_private_file_uploads()','EXECUTE') AS ok`).then((x) => x.ok);
    results['product_file_storage_state_columns_present'] = await scalar<{ ok: boolean }>(
      `SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='product_files'
          AND column_name='storage_backend')
          AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='product_files'
          AND column_name='storage_status') AS ok`).then((x) => x.ok);

    // CTT-22: documentos CRM isolados por tenant; tipos são configuráveis e objetos não ficam publicamente legíveis.
    results['crm_documents_rls_enabled'] = (await scalar<{ ok: boolean }>(
      "SELECT relrowsecurity AS ok FROM pg_class WHERE relname='crm_documents' AND relkind='r'")).ok === true;
    results['document_types_rls_enabled'] = (await scalar<{ ok: boolean }>(
      "SELECT relrowsecurity AS ok FROM pg_class WHERE relname='document_types' AND relkind='r'")).ok === true;
    results['crm_documents_runtime_privileges_scoped'] = await scalar<{ ok: boolean }>(
      `SELECT has_table_privilege('doctorsale_app','public.crm_documents','SELECT,INSERT,UPDATE,DELETE')
          AND NOT has_table_privilege('doctorsale_app','public.crm_documents','TRUNCATE')
          AND has_table_privilege('doctorsale_app','public.document_types','SELECT,INSERT,UPDATE')
          AND NOT has_table_privilege('doctorsale_app','public.document_types','DELETE,TRUNCATE') AS ok`).then((x) => x.ok);
    results['document_stale_upload_sweeper_callable'] = await scalar<{ ok: boolean }>(
      `SELECT has_function_privilege('public.sweep_stale_private_file_uploads()','EXECUTE') AS ok`).then((x) => x.ok);
    results['document_types_seeded_for_org_types'] = await scalar<{ ok: boolean }>(
      `SELECT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname='seed_document_types_after_org_insert' AND NOT tgisinternal)
          AND position('saude' in pg_get_functiondef('public.seed_document_types_for_organization()'::regprocedure)) > 0
          AND position('ELSE' in pg_get_functiondef('public.seed_document_types_for_organization()'::regprocedure)) > 0
          AND position('Contrato social' in pg_get_functiondef('public.seed_document_types_for_organization()'::regprocedure)) > 0 AS ok`).then((x) => x.ok);

    results['contact_photos_rls_enabled'] = (await scalar<{ ok: boolean }>(
      "SELECT relrowsecurity AS ok FROM pg_class WHERE relname='contact_photos' AND relkind='r'")).ok === true;
    results['contact_photos_runtime_privileges_scoped'] = await scalar<{ ok: boolean }>(
      `SELECT has_table_privilege('doctorsale_app','public.contact_photos','SELECT,INSERT,UPDATE,DELETE')
          AND NOT has_table_privilege('doctorsale_app','public.contact_photos','TRUNCATE') AS ok`).then((x) => x.ok);
    results['contact_photos_single_ready_per_contact'] = await scalar<{ ok: boolean }>(
      `SELECT EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname='public' AND indexname='contact_photos_one_ready_per_contact'
          AND indexdef LIKE '%WHERE (storage_status = ''ready''::text)%') AS ok`).then((x) => x.ok);
    results['contact_photos_stale_upload_sweeper'] = await scalar<{ ok: boolean }>(
      `SELECT position('stale_photos' in pg_get_functiondef('public.sweep_stale_private_file_uploads()'::regprocedure)) > 0 AS ok`).then((x) => x.ok);
    results['contact_professional_tags_rls_enabled'] = (await scalar<{ ok: boolean }>(
      "SELECT relrowsecurity AS ok FROM pg_class WHERE relname='contact_professional_tags' AND relkind='r'")).ok === true;
    results['contact_professional_tags_runtime_privileges_scoped'] = await scalar<{ ok: boolean }>(
      `SELECT has_table_privilege('doctorsale_app','public.contact_professional_tags','SELECT,INSERT,DELETE')
          AND NOT has_table_privilege('doctorsale_app','public.contact_professional_tags','UPDATE')
          AND NOT has_table_privilege('doctorsale_app','public.contact_professional_tags','TRUNCATE') AS ok`).then((x) => x.ok);
    results['conversation_tags_rls_enabled'] = (await scalar<{ ok: boolean }>(
      "SELECT relrowsecurity AS ok FROM pg_class WHERE relname='conversation_tags' AND relkind='r'")).ok === true;
    results['conversation_tags_runtime_privileges_scoped'] = await scalar<{ ok: boolean }>(
      `SELECT has_table_privilege('doctorsale_app','public.conversation_tags','SELECT,INSERT,DELETE')
          AND NOT has_table_privilege('doctorsale_app','public.conversation_tags','UPDATE')
          AND NOT has_table_privilege('doctorsale_app','public.conversation_tags','TRUNCATE') AS ok`).then((x) => x.ok);

    const failed = Object.entries(results).filter(([, ok]) => !ok).map(([k]) => k);
    console.log(JSON.stringify({ event: 'db_checks', passed: Object.keys(results).length - failed.length, total: Object.keys(results).length, failed, results }));
    await pool.end();
    if (failed.length) process.exit(1);
  } catch (err) {
    console.error(JSON.stringify({ event: 'db_checks_error', name: (err as Error).name }));
    await pool.end().catch(() => undefined);
    process.exit(1);
  }
}

// Executa as verificações só quando este arquivo é o ponto de entrada (node dist/db-checks.js), nunca ao ser importado.
const isEntrypoint = process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isEntrypoint) {
  runDbChecks().catch((err: Error) => {
    console.error(JSON.stringify({ event: 'db_checks_error', name: err.name }));
    process.exit(1);
  });
}
