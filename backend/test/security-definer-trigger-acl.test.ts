import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';

describe('security-definer trigger ACLs', {
  skip: !(process.env.DATABASE_URL && process.env.DATABASE_APP_URL) && 'defina DATABASE_URL e DATABASE_APP_URL',
}, () => {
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

  it('PUBLIC and doctorsale_app cannot attach the SECURITY DEFINER dashboard trigger', async () => {
    const result = await admin.query<{ public_execute: boolean }>(`
      SELECT COALESCE(bool_or(a.grantee = 0 AND a.privilege_type = 'EXECUTE'), false) AS public_execute
        FROM pg_proc p
        CROSS JOIN LATERAL aclexplode(COALESCE(p.proacl, acldefault('f', p.proowner))) a
       WHERE p.oid = 'public.access_grant_dashboard_to_master()'::regprocedure`);
    assert.equal(result.rows[0]?.public_execute, false);

    const runtime = await app.query<{ execute_allowed: boolean }>(
      `SELECT has_function_privilege(current_user, 'public.access_grant_dashboard_to_master()', 'EXECUTE') AS execute_allowed`);
    assert.equal(runtime.rows[0].execute_allowed, false);

    const client = await app.connect();
    try {
      await client.query('CREATE TEMP TABLE dashboard_trigger_acl_probe (id uuid, organization_id uuid, is_master boolean)');
      await assert.rejects(
        client.query(`CREATE TRIGGER dashboard_trigger_acl_probe_trigger
          AFTER INSERT ON dashboard_trigger_acl_probe
          FOR EACH ROW EXECUTE FUNCTION public.access_grant_dashboard_to_master()`),
        (err: { code?: string }) => err.code === '42501',
      );
    } finally {
      client.release();
    }
  });
});
