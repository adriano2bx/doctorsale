import { randomUUID } from 'node:crypto';
/**
 * DSP-07 · invariantes das migrações 0057 (tipo e recorrência de campanha) e 0058 (barreira de permanente).
 * Requer DATABASE_URL (papel dono, usado só para fixtures e para checar o esquema).
 * Cobre: registro em schema_migrations, valores do catálogo, combinação tipo × frequência, gatilho e a barreira 0058.
 * Os cenários de atualização (registro legado version-only da 0057 e falha com linha permanente) são verificados por
 * backend/scripts/dsp07-upgrade-check.mjs, em bancos descartáveis próprios.
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { latestMigrationVersion } from '../src/migrations.js';

const MIGRATION = '0057_dsp_campaign_schedule_type';
const GATE = '0058_dsp_campaign_permanent_gate';

describe('DSP-07 · migração 0057: esquema, catálogo e gatilho', {
  skip: !process.env.DATABASE_URL && 'defina DATABASE_URL',
}, () => {
  let admin: pg.Pool;
  let orgId: string;

  async function insertCampaign(scheduleType: string | null, frequency: string | null, status = 'draft') {
    return admin.query(
      `INSERT INTO dsp_campaigns (organization_id, name, channel, status, schedule_type, recurrence_frequency)
       VALUES ($1, $2, 'whatsapp', $3, COALESCE($4, 'pontual'), $5) RETURNING id`,
      [orgId, `Migração DSP-07 ${randomUUID().slice(0, 6)}`, status, scheduleType, frequency],
    );
  }

  before(async () => {
    admin = new pg.Pool({ connectionString: process.env.DATABASE_URL });
    const r = await admin.query('INSERT INTO organizations(slug, name, org_type) VALUES($1, $2, $3) RETURNING id', [`dsp07-mig-${randomUUID().slice(0, 8)}`, 'Org migração DSP-07', 'saude']);
    orgId = r.rows[0].id;
  });

  after(async () => {
    await admin?.end();
  });

  it('0057 e 0058 estão registradas e o código informa a versão mais recente', async () => {
    for (const v of [MIGRATION, GATE]) {
      const r = await admin.query('SELECT count(*)::int AS n FROM public.schema_migrations WHERE version = $1', [v]);
      assert.equal(r.rows[0].n, 1, v);
    }
    assert.ok(latestMigrationVersion() > GATE, 'uma migration posterior a 0058 deve estar registrada no código');
  });

  it('0058: check nomeado de barreira existe e recusa permanente em toda a tabela', async () => {
    const r = await admin.query(`SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conname = 'dsp_campaigns_schedule_type_no_permanente_check'`);
    assert.equal(r.rowCount, 1);
    assert.match(r.rows[0].def, /schedule_type <> 'permanente'/);
  });

  it('colunas: schedule_type NOT NULL com padrão pontual; recurrence_frequency anulável', async () => {
    const r = await admin.query(
      `SELECT column_name, is_nullable, column_default FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'dsp_campaigns' AND column_name IN ('schedule_type', 'recurrence_frequency')
        ORDER BY column_name`,
    );
    const byName = Object.fromEntries(r.rows.map((row) => [row.column_name, row]));
    assert.equal(byName.schedule_type.is_nullable, 'NO');
    assert.match(byName.schedule_type.column_default, /'pontual'/);
    assert.equal(byName.recurrence_frequency.is_nullable, 'YES');
  });

  it('linha sem tipo informado recebe pontual e frequência nula (padrão do esquema)', async () => {
    const r = await admin.query(
      `INSERT INTO dsp_campaigns (organization_id, name, channel, status)
       VALUES ($1, $2, 'whatsapp', 'draft') RETURNING schedule_type, recurrence_frequency`,
      [orgId, `Migração DSP-07 padrão ${randomUUID().slice(0, 6)}`],
    );
    assert.deepEqual(r.rows[0], { schedule_type: 'pontual', recurrence_frequency: null });
  });

  it('aceita o catálogo: pontual e recorrente com frequência do catálogo', async () => {
    await insertCampaign('pontual', null);
    for (const f of ['semanal', 'quinzenal', 'mensal']) await insertCampaign('recorrente', f);
  });

  it('recusa permanente no banco, mesmo sem passar pela API (23514)', async () => {
    await assert.rejects(insertCampaign('permanente', null), (err: any) => err.code === '23514', 'permanente sem frequência');
    await assert.rejects(insertCampaign('permanente', 'mensal'), (err: any) => err.code === '23514', 'permanente com frequência');
    const sim = await insertCampaign('pontual', null, 'draft');
    await assert.rejects(
      admin.query(`UPDATE dsp_campaigns SET schedule_type = 'permanente' WHERE id = $1`, [sim.rows[0].id]),
      (err: any) => err.code === '23514',
      'UPDATE direto para permanente',
    );
    const kept = await admin.query('SELECT schedule_type FROM dsp_campaigns WHERE id = $1', [sim.rows[0].id]);
    assert.equal(kept.rows[0].schedule_type, 'pontual');
  });

  it('recusa tipo fora do catálogo, frequência fora do catálogo e combinações inválidas (23514)', async () => {
    const invalid: Array<[string | null, string | null]> = [
      ['diario', null],
      ['recorrente', null],
      ['recorrente', 'diaria'],
      ['pontual', 'mensal'],
    ];
    for (const [t, f] of invalid) {
      await assert.rejects(insertCampaign(t, f), (err: any) => err.code === '23514', `combinação recusada: ${t}/${f}`);
    }
  });

  it('gatilho: tipo e frequência não mudam fora de rascunho; mudam em rascunho', async () => {
    const draft = await insertCampaign('recorrente', 'mensal', 'draft');
    await admin.query(`UPDATE dsp_campaigns SET schedule_type = 'pontual', recurrence_frequency = NULL WHERE id = $1`, [draft.rows[0].id]);
    const sim = await insertCampaign('recorrente', 'mensal', 'draft');
    await admin.query(`UPDATE dsp_campaigns SET status = 'simulated', simulated_at = now() WHERE id = $1`, [sim.rows[0].id]);
    await assert.rejects(
      admin.query(`UPDATE dsp_campaigns SET recurrence_frequency = 'semanal' WHERE id = $1`, [sim.rows[0].id]),
      (err: any) => err.code === '42501',
    );
    const kept = await admin.query('SELECT schedule_type, recurrence_frequency FROM dsp_campaigns WHERE id = $1', [sim.rows[0].id]);
    assert.deepEqual(kept.rows[0], { schedule_type: 'recorrente', recurrence_frequency: 'mensal' });
  });
});
