/**
 * 0056 · identificação estável de perfis canônicos (PostgreSQL real, função access_create_default_profiles de 0056).
 * Requer DATABASE_URL (papel dono: fixtures e verificações). Sem a variável o bloco é pulado. Dados sintéticos apenas.
 *
 * Escopo deste arquivo: o comportamento da função atual em organizações NOVAS criadas por este arquivo, e o estado
 * de perfis customizados fixturados nessas organizações. Todas as asserções são restritas às organizações criadas
 * aqui: o banco é compartilhado com outras suítes, e grants podem ser revogados por admin (PUT de perfil substitui
 * a lista de permissões), então não se afirma nada sobre o banco inteiro.
 *
 * A aplicação real da migração 0056 sobre estado pré-0056 (colisão, upgrade, legados fail-closed) fica em
 * conv-transfer-integration-real-migrations.test.ts, que executa o arquivo SQL de 0056 dentro de transação revertida.
 *
 * Cobertura:
 *  - Master: marcado por is_master + canonical_profile_kind = 'master', com conv.transfer;
 *  - Agente e Supervisão: marcados ('agent', 'supervision') com conv.transfer;
 *  - Agente (consulta): sem marcador e sem conv.transfer;
 *  - custom com nome canônico: sem marcador (NULL), sem grant automático;
 *  - grant explícito em custom é preservado (estado).
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pg from 'pg';

const TAG = randomUUID().slice(0, 8);

describe('0056 · identificação estável de perfis canônicos (organizações criadas pelo teste)', {
  skip: !process.env.DATABASE_URL && 'defina DATABASE_URL',
}, () => {
  let admin: pg.Pool;
  let novaOrg = '';
  let customOrg = '';

  async function criarOrg(label: string): Promise<string> {
    const r = await admin.query(
      `INSERT INTO organizations(slug, name, org_type) VALUES($1, $2, 'negocios') RETURNING id`,
      [`c56-${label}-${TAG}`, `Org sintética ${label} ${TAG}`]);
    return r.rows[0].id;
  }

  before(async () => {
    admin = new pg.Pool({ connectionString: process.env.DATABASE_URL });
    novaOrg = await criarOrg('nova');
    customOrg = await criarOrg('custom');
    await admin.query('SELECT public.access_create_default_profiles($1::uuid)', [novaOrg]);
    // Organização de custom: sem perfis padrão (a função criaria 'Agente' e violaria o nome único da org).
    // Perfil customizado com nome canônico, criado depois, sem identificador
    const custom = await admin.query(
      `INSERT INTO access_profiles(organization_id, name, conversation_view, canonical_profile_kind)
       VALUES($1, 'Agente', 'scope', NULL) RETURNING id`, [customOrg]);
    await admin.query(
      `INSERT INTO access_profile_permissions(organization_id, profile_id, permission) VALUES($1, $2, 'conv.view')`,
      [customOrg, custom.rows[0].id]);
    // Perfil customizado com grant explícito de conv.transfer (opt-in manual)
    const optIn = await admin.query(
      `INSERT INTO access_profiles(organization_id, name, conversation_view) VALUES($1, 'Transferência opt-in', 'scope') RETURNING id`,
      [customOrg]);
    await admin.query(
      `INSERT INTO access_profile_permissions(organization_id, profile_id, permission) VALUES($1, $2, 'conv.transfer')`,
      [customOrg, optIn.rows[0].id]);
  });

  after(async () => {
    // Limpeza segura: apenas organizações sintéticas deste teste, perfis e grants filhos primeiro (ordem por FK).
    for (const org of [novaOrg, customOrg]) {
      if (!org) continue;
      await admin.query('DELETE FROM access_profile_permissions WHERE organization_id = $1', [org]);
      await admin.query('DELETE FROM access_profiles WHERE organization_id = $1', [org]);
      await admin.query('DELETE FROM organizations WHERE id = $1', [org]);
    }
    await admin?.end();
  });

  it('0056 registrada no histórico de migrações', async () => {
    const r = await admin.query(`SELECT count(*)::int AS n FROM public.schema_migrations WHERE version = '0056_canonical_profile_identifier'`);
    assert.equal(r.rows[0].n, 1);
  });

  it('nova organização: Master marcado por is_master e canonical_profile_kind = master, com conv.transfer', async () => {
    const r = await admin.query(`
      SELECT ap.is_master, ap.canonical_profile_kind,
             (SELECT count(*)::int FROM access_profile_permissions pp WHERE pp.profile_id = ap.id AND pp.permission = 'conv.transfer') AS grants
      FROM access_profiles ap WHERE ap.organization_id = $1 AND ap.name = 'Master'`, [novaOrg]);
    assert.equal(r.rows.length, 1, 'Master deve existir uma vez na organização nova');
    assert.equal(r.rows[0].is_master, true);
    assert.equal(r.rows[0].canonical_profile_kind, 'master', 'Master sem identificador canônico');
    assert.equal(r.rows[0].grants, 1, 'Master sem conv.transfer');
  });

  it('nova organização: Agente e Supervisão marcados com grant; Agente (consulta) sem marcador e sem grant', async () => {
    const r = await admin.query(`
      SELECT ap.name, ap.canonical_profile_kind,
             (SELECT count(*)::int FROM access_profile_permissions pp WHERE pp.profile_id = ap.id AND pp.permission = 'conv.transfer') AS grants
      FROM access_profiles ap WHERE ap.organization_id = $1 ORDER BY ap.name`, [novaOrg]);
    const map = Object.fromEntries(r.rows.map((x) => [x.name, x]));
    assert.deepEqual(Object.keys(map).sort(), ['Agente', 'Agente (consulta)', 'Master', 'Supervisão']);
    assert.deepEqual({ kind: map['Agente'].canonical_profile_kind, grants: map['Agente'].grants }, { kind: 'agent', grants: 1 });
    assert.deepEqual({ kind: map['Supervisão'].canonical_profile_kind, grants: map['Supervisão'].grants }, { kind: 'supervision', grants: 1 });
    assert.deepEqual({ kind: map['Agente (consulta)'].canonical_profile_kind, grants: map['Agente (consulta)'].grants },
      { kind: null, grants: 0 });
  });

  it('custom com nome canônico: sem identificador canônico e sem conv.transfer automático', async () => {
    const r = await admin.query(`
      SELECT ap.canonical_profile_kind,
             (SELECT count(*)::int FROM access_profile_permissions pp WHERE pp.profile_id = ap.id AND pp.permission = 'conv.transfer') AS grants
      FROM access_profiles ap WHERE ap.organization_id = $1 AND ap.name = 'Agente'`, [customOrg]);
    assert.equal(r.rows.length, 1);
    assert.deepEqual(r.rows[0], { canonical_profile_kind: null, grants: 0 });
  });

  it('grant explícito em custom é preservado (opt-in manual não é removido)', async () => {
    const r = await admin.query(`
      SELECT count(*)::int AS n FROM access_profile_permissions pp
      JOIN access_profiles ap ON ap.id = pp.profile_id
      WHERE ap.organization_id = $1 AND ap.name = 'Transferência opt-in' AND pp.permission = 'conv.transfer'`, [customOrg]);
    assert.equal(r.rows[0].n, 1, 'grant explícito de conv.transfer foi removido');
  });
});
