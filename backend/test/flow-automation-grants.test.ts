/**
 * FLW-18 · grants de runtime por coluna (migração 0048) · PostgreSQL descartável com papel doctorsale_app.
 * Requer DATABASE_APP_URL (papel doctorsale_app, usado pela aplicação) e DATABASE_URL (privilegiado, só leitura de
 * catálogo). Sem as duas, o bloco é pulado. Dados sintéticos apenas: nenhuma escrita efetiva; as operações de
 * escrita usam WHERE false ou visam colunas proibidas, que falham antes de tocar dados.
 * Contrato: docs/contracts/LOCAL-FLOWS.md, seção 16.5.
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';

const RULE_INSERT_COLS = ['organization_id', 'source_definition_id', 'target_definition_id', 'created_by_user_id'];
const RULE_UPDATE_COLS = ['target_definition_id', 'active'];
const RULE_ALL_COLS = ['id', 'organization_id', 'trigger', 'source_definition_id', 'source_kind', 'target_definition_id',
  'target_kind', 'active', 'config_revision', 'created_by_user_id', 'created_at', 'updated_at'];
const EXEC_INSERT_COLS = ['organization_id', 'rule_id', 'source_flow_id', 'source_kind', 'status', 'reason_code',
  'created_flow_id', 'actor_user_id'];
const EXEC_ALL_COLS = ['id', 'organization_id', 'rule_id', 'source_flow_id', 'source_kind', 'status', 'reason_code',
  'created_flow_id', 'actor_user_id', 'created_at'];

const DENIED = '42501';

describe('FLW-18 · grants do runtime por coluna (0048) · doctorsale_app', { skip: !(process.env.DATABASE_URL && process.env.DATABASE_APP_URL) && 'defina DATABASE_URL e DATABASE_APP_URL' }, () => {
  let app: pg.Pool;
  let admin: pg.Pool;

  before(() => {
    app = new pg.Pool({ connectionString: process.env.DATABASE_APP_URL });
    admin = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  });

  after(async () => {
    await app.end();
    await admin.end();
  });

  async function colPriv(table: string, col: string, priv: 'INSERT' | 'UPDATE'): Promise<boolean> {
    const r = await app.query(
      'SELECT has_column_privilege(current_user, $1, $2, $3) AS ok', [`public.${table}`, col, priv]);
    return r.rows[0].ok as boolean;
  }

  async function expectDenied(sql: string): Promise<void> {
    await assert.rejects(app.query(sql), (err: any) => err.code === DENIED, `esperado 42501 em: ${sql}`);
  }

  it('o papel de sessão é doctorsale_app e não é superusuário nem bypassrls', async () => {
    const r = await app.query(
      `SELECT current_user AS u, r.rolsuper, r.rolbypassrls FROM pg_roles r WHERE r.rolname = current_user`);
    assert.equal(r.rows[0].u, 'doctorsale_app');
    assert.equal(r.rows[0].rolsuper, false);
    assert.equal(r.rows[0].rolbypassrls, false);
  });

  it('regras: INSERT só nas quatro colunas de criação da API', async () => {
    for (const c of RULE_INSERT_COLS) assert.equal(await colPriv('flow_automation_rules', c, 'INSERT'), true, `INSERT em ${c} deve ser permitido`);
    for (const c of RULE_ALL_COLS.filter((c) => !RULE_INSERT_COLS.includes(c))) {
      assert.equal(await colPriv('flow_automation_rules', c, 'INSERT'), false, `INSERT em ${c} deve ser negado`);
    }
  });

  it('regras: UPDATE só em target_definition_id e active', async () => {
    for (const c of RULE_UPDATE_COLS) assert.equal(await colPriv('flow_automation_rules', c, 'UPDATE'), true, `UPDATE em ${c} deve ser permitido`);
    for (const c of RULE_ALL_COLS.filter((c) => !RULE_UPDATE_COLS.includes(c))) {
      assert.equal(await colPriv('flow_automation_rules', c, 'UPDATE'), false, `UPDATE em ${c} deve ser negado`);
    }
  });

  it('regras: sem privilégio de tabela para UPDATE, DELETE nem TRUNCATE; SELECT de tabela permanece', async () => {
    const r = await app.query(`SELECT
        has_table_privilege(current_user, 'public.flow_automation_rules', 'SELECT') AS sel,
        has_table_privilege(current_user, 'public.flow_automation_rules', 'UPDATE') AS upd,
        has_table_privilege(current_user, 'public.flow_automation_rules', 'DELETE') AS del,
        has_table_privilege(current_user, 'public.flow_automation_rules', 'TRUNCATE') AS trn`);
    assert.deepEqual(r.rows[0], { sel: true, upd: false, del: false, trn: false });
  });

  it('execuções: INSERT só nas oito colunas de execução; created_at e id não são graváveis', async () => {
    for (const c of EXEC_INSERT_COLS) assert.equal(await colPriv('flow_automation_executions', c, 'INSERT'), true, `INSERT em ${c} deve ser permitido`);
    for (const c of EXEC_ALL_COLS.filter((c) => !EXEC_INSERT_COLS.includes(c))) {
      assert.equal(await colPriv('flow_automation_executions', c, 'INSERT'), false, `INSERT em ${c} deve ser negado`);
    }
  });

  it('execuções: sem UPDATE, DELETE nem TRUNCATE em nenhuma coluna; SELECT permanece', async () => {
    const r = await app.query(`SELECT
        has_table_privilege(current_user, 'public.flow_automation_executions', 'SELECT') AS sel,
        has_table_privilege(current_user, 'public.flow_automation_executions', 'UPDATE') AS upd,
        has_table_privilege(current_user, 'public.flow_automation_executions', 'DELETE') AS del,
        has_table_privilege(current_user, 'public.flow_automation_executions', 'TRUNCATE') AS trn`);
    assert.deepEqual(r.rows[0], { sel: true, upd: false, del: false, trn: false });
    for (const c of EXEC_ALL_COLS) assert.equal(await colPriv('flow_automation_executions', c, 'UPDATE'), false, `UPDATE em ${c} deve ser negado`);
  });

  it('privilégios permitidos executam (WHERE false: prova de permissão sem tocar dados)', async () => {
    await app.query(
      `INSERT INTO public.flow_automation_rules (organization_id, source_definition_id, target_definition_id, created_by_user_id)
       SELECT gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), gen_random_uuid() WHERE false`);
    await app.query('UPDATE public.flow_automation_rules SET target_definition_id = target_definition_id, active = active WHERE false');
    await app.query(
      `INSERT INTO public.flow_automation_executions (organization_id, rule_id, source_flow_id, source_kind, status, reason_code, created_flow_id, actor_user_id)
       SELECT gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), 'opportunity', 'skipped', 'no_contact', NULL, gen_random_uuid() WHERE false`);
    const n = await app.query('SELECT count(*)::int AS n FROM public.flow_automation_rules WHERE false');
    assert.equal(n.rows[0].n, 0);
  });

  it('colunas de identidade, configuração e revisão de regra são negadas ao runtime (UPDATE e INSERT)', async () => {
    await expectDenied('UPDATE public.flow_automation_rules SET config_revision = config_revision WHERE false');
    await expectDenied('UPDATE public.flow_automation_rules SET source_definition_id = source_definition_id WHERE false');
    await expectDenied('UPDATE public.flow_automation_rules SET trigger = trigger WHERE false');
    await expectDenied('UPDATE public.flow_automation_rules SET created_by_user_id = created_by_user_id WHERE false');
    await expectDenied('UPDATE public.flow_automation_rules SET updated_at = now() WHERE false');
    await expectDenied(
      `INSERT INTO public.flow_automation_rules (organization_id, source_definition_id, target_definition_id, created_by_user_id, active)
       SELECT gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), true WHERE false`);
    await expectDenied(
      `INSERT INTO public.flow_automation_rules (organization_id, source_definition_id, target_definition_id, created_by_user_id, config_revision)
       SELECT gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), 1 WHERE false`);
  });

  it('regras não podem ser excluídas pelo runtime', async () => {
    await expectDenied('DELETE FROM public.flow_automation_rules WHERE false');
  });

  it('execuções: UPDATE, DELETE e INSERT de coluna fora da lista são negados', async () => {
    await expectDenied('UPDATE public.flow_automation_executions SET status = status WHERE false');
    await expectDenied('DELETE FROM public.flow_automation_executions WHERE false');
    await expectDenied(
      `INSERT INTO public.flow_automation_executions (organization_id, rule_id, source_flow_id, source_kind, status, reason_code, actor_user_id, created_at)
       SELECT gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), 'opportunity', 'skipped', 'no_contact', gen_random_uuid(), now() WHERE false`);
  });

  it('a conferência de privilégio por coluna do próprio banco coincide com a lista esperada', async () => {
    // Confere no catálogo privilegiado: lista exata de colunas concedidas, sem concessão de tabela inteira.
    const r = await admin.query(`
      SELECT c.relname AS tabela, a.attname AS coluna, p.privilege_type AS priv
        FROM pg_attribute a
        JOIN pg_class c ON c.oid = a.attrelid
        CROSS JOIN LATERAL (VALUES ('INSERT'), ('UPDATE')) AS p(privilege_type)
       WHERE c.relname IN ('flow_automation_rules', 'flow_automation_executions')
         AND a.attnum > 0 AND NOT a.attisdropped
         AND has_column_privilege('doctorsale_app', a.attrelid, a.attnum, p.privilege_type)
         AND NOT has_table_privilege('doctorsale_app', a.attrelid, p.privilege_type)
       ORDER BY 1, 3, 2`);
    const got = r.rows.map((x) => `${x.tabela}:${x.priv}:${x.coluna}`);
    const expected = [
      ...RULE_INSERT_COLS.map((c) => `flow_automation_rules:INSERT:${c}`),
      ...RULE_UPDATE_COLS.map((c) => `flow_automation_rules:UPDATE:${c}`),
      ...EXEC_INSERT_COLS.map((c) => `flow_automation_executions:INSERT:${c}`),
    ].sort();
    assert.deepEqual(got.sort(), expected);
  });
});
