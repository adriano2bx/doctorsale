import { randomBytes } from 'node:crypto';
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { sweepInactiveContacts } from '../src/contact-status-automation.js';

describe('CTT-16 inactivity uses completed contact activity', () => {
  let pool: pg.Pool;
  let orgId = '';
  let userId = '';
  const suffix = randomBytes(5).toString('hex');

  before(async () => {
    pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
    const org = (await pool.query<{ id: string }>(
      `INSERT INTO public.organizations (slug,name,org_type)
       VALUES ($1,$2,'saude') RETURNING id`, [`ctt16-activity-${suffix}`, 'Org CTT16 Sintética'],
    )).rows[0];
    orgId = org.id;
    await pool.query('SELECT public.access_create_default_profiles($1)', [orgId]);
    const masterProfile = (await pool.query<{ id: string }>(
      'SELECT id FROM public.access_profiles WHERE organization_id=$1 AND is_master', [orgId],
    )).rows[0];
    userId = (await pool.query<{ id: string }>(
      `INSERT INTO public.users (organization_id,email_norm,full_name,role,password_hash,profile_id)
       VALUES ($1,$2,'Usuário Sintético','master','test-only-password-hash',$3) RETURNING id`,
      [orgId, `ctt16-${suffix}@test.invalid`, masterProfile.id],
    )).rows[0].id;
    await pool.query(
      'INSERT INTO public.contact_status_automation_settings (organization_id,inactivity_days,updated_by_user_id) VALUES ($1,30,$2)',
      [orgId, userId],
    );
  });

  after(async () => {
    if (orgId) {
      await pool.query('DELETE FROM public.audit_events WHERE organization_id=$1', [orgId]);
      await pool.query('DELETE FROM public.contact_status_history WHERE organization_id=$1', [orgId]);
      await pool.query('DELETE FROM public.contact_activities WHERE organization_id=$1', [orgId]);
      await pool.query('DELETE FROM public.contacts WHERE organization_id=$1', [orgId]);
      await pool.query('DELETE FROM public.contact_status_automation_settings WHERE organization_id=$1', [orgId]);
      await pool.query('DELETE FROM public.contact_qualification_options WHERE organization_id=$1', [orgId]);
      await pool.query('DELETE FROM public.access_profile_permissions WHERE organization_id=$1', [orgId]);
      await pool.query('DELETE FROM public.users WHERE organization_id=$1', [orgId]);
      await pool.query('DELETE FROM public.access_profiles WHERE organization_id=$1', [orgId]);
      await pool.query('DELETE FROM public.organizations WHERE id=$1', [orgId]);
    }
    await pool.end();
  });

  it('recent realized/completed activities reset inactivity; scheduled activity does not', async () => {
    let phoneSuffix = 0;
    const createOldContact = async (name: string): Promise<string> => (await pool.query<{ id: string }>(
      `INSERT INTO public.contacts (organization_id,full_name,phone_digits,status,relationship,category,created_at,updated_at)
       VALUES ($1,$2,$3,'Ativo','Paciente','Contato Frio',now()-interval '90 days',now()-interval '90 days') RETURNING id`,
      [orgId, name, String(1_000_000_000 + ++phoneSuffix)],
    )).rows[0].id;
    const addActivity = async (contactId: string, state: 'realized' | 'scheduled' | 'completed') => {
      const completed = state === 'completed';
      const occurredAt = state === 'scheduled' || completed ? "now()+interval '3 days'" : "now()-interval '2 days'";
      await pool.query(
        `INSERT INTO public.contact_activities
          (organization_id,contact_id,activity_type,description,occurred_at,responsible_user_id,recorded_by_user_id,
           state,reminder_offset_minutes,completed_at,completed_by_user_id)
         VALUES ($1::uuid,$2::uuid,'Ligação','Atividade sintética CTT-16',${occurredAt},$3::uuid,$3::uuid,$4::text,
           CASE WHEN $4::text='realized' THEN NULL ELSE 0 END,
           CASE WHEN $4::text='completed' THEN now()-interval '1 day' ELSE NULL END,
           CASE WHEN $4::text='completed' THEN $3::uuid ELSE NULL::uuid END)`,
        [orgId, contactId, userId, state],
      );
    };

    const realizedId = await createOldContact('Contato atividade realizada');
    const untouchedId = await createOldContact('Contato sem atividade');
    const scheduledId = await createOldContact('Contato atividade agendada');
    const completedId = await createOldContact('Contato atividade concluída');
    await addActivity(realizedId, 'realized');
    await addActivity(scheduledId, 'scheduled');
    await addActivity(completedId, 'completed');

    assert.equal(await sweepInactiveContacts(pool, orgId), 2);
    const statuses = (await pool.query<{ id: string; status: string }>(
      'SELECT id,status FROM public.contacts WHERE organization_id=$1', [orgId],
    )).rows;
    const byId = new Map(statuses.map((row) => [row.id, row.status]));
    assert.equal(byId.get(realizedId), 'Ativo');
    assert.equal(byId.get(untouchedId), 'Inativo');
    assert.equal(byId.get(scheduledId), 'Inativo');
    assert.equal(byId.get(completedId), 'Ativo');
  });
});
