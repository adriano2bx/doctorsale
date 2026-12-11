/**
 * Integração real: aplica os arquivos reais das migrations 0055 e 0056 sobre dados sintéticos em estado pré-0056.
 *
 * Como funciona:
 *  - tudo roda numa única transação do papel dono (DATABASE_URL), revertida no fim: nenhuma organização sintética
 *    persiste, e a limpeza não depende de ordem de DELETE (evita 23503 com access_profiles);
 *  - o estado pré-0056 é obtido removendo a coluna canonical_profile_kind dentro da transação (rollback restaura);
 *  - os perfis legados são fixturas de dados (como existiriam antes das migrations), inseridos antes de 0055;
 *  - 0055 e 0056 NÃO são reescritas nem simuladas: o conteúdo de cada arquivo SQL é executado tal como está.
 *
 * Requer DATABASE_URL (papel dono). Dados sintéticos apenas ("Sintético"). Sem deploy, sem dados reais.
 *
 * Cenários:
 *  - legado (fail-closed): Agente, Agente (consulta) e Supervisão legados ficam sem identificador e sem conv.transfer;
 *    Master recebe por is_master;
 *  - colisão: Agente legado renomeado + custom 'Agente' criado depois (posição antiga <= 5): custom NULL e sem grant;
 *  - grant explícito de custom é preservado pelas duas migrations;
 *  - nova organização pela função de 0056: Master, Agente e Supervisão marcados com grant; Agente (consulta) não.
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import pg from 'pg';

const TAG = randomUUID().slice(0, 8);
const MIGRATIONS_DIR = join(import.meta.dirname, '../migrations');
const SQL_0055 = readFileSync(join(MIGRATIONS_DIR, '0055_conv_transfer_default_grants.sql'), 'utf8');
const SQL_0056 = readFileSync(join(MIGRATIONS_DIR, '0056_canonical_profile_identifier.sql'), 'utf8');

const ANTES = (minutos: number) => new Date(Date.now() - minutos * 60_000).toISOString();

describe('integração real: 0055 e 0056 (arquivos reais) em dados pré-0056, transação revertida', {
  skip: !process.env.DATABASE_URL && 'defina DATABASE_URL (papel dono, banco descartável)',
}, () => {
  let admin: pg.Pool;
  let client: pg.PoolClient | undefined;
  const ids: Record<string, string> = {};

  async function one<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T> {
    const r = await client!.query(sql, params);
    return r.rows[0] as T;
  }

  async function criarOrg(label: string): Promise<string> {
    const r = await one<{ id: string }>(
      `INSERT INTO organizations(slug, name, org_type) VALUES($1, $2, 'negocios') RETURNING id`,
      [`c55-${label}-${TAG}`, `Org sintética ${label} ${TAG}`]);
    return r.id;
  }

  async function perfil(org: string, name: string, view: string, minutosAtras: number, isMaster = false): Promise<string> {
    const r = await one<{ id: string }>(
      `INSERT INTO access_profiles(organization_id, name, is_master, conversation_view, created_at)
       VALUES($1, $2, $3, $4, $5) RETURNING id`, [org, name, isMaster, view, ANTES(minutosAtras)]);
    await client!.query(
      `INSERT INTO access_profile_permissions(organization_id, profile_id, permission) VALUES($1, $2, 'conv.view')`,
      [org, r.id]);
    return r.id;
  }

  async function grants(profileId: string): Promise<number> {
    return (await one<{ n: number }>(
      `SELECT count(*)::int AS n FROM access_profile_permissions WHERE profile_id = $1 AND permission = 'conv.transfer'`,
      [profileId])).n;
  }

  async function marcador(profileId: string): Promise<string | null> {
    return (await one<{ canonical_profile_kind: string | null }>(
      `SELECT canonical_profile_kind FROM access_profiles WHERE id = $1`, [profileId])).canonical_profile_kind;
  }

  before(async () => {
    admin = new pg.Pool({ connectionString: process.env.DATABASE_URL });
    client = await admin.connect();
    await client.query('BEGIN');
    // Estado pré-0056: remove a coluna dentro da transação (o rollback a restaura).
    await client.query('ALTER TABLE public.access_profiles DROP COLUMN IF EXISTS canonical_profile_kind');

    // Organização legada: perfis como existiam antes de 0055 (nenhum com conv.transfer).
    ids.legadoOrg = await criarOrg('legado');
    ids.legadoMaster = await perfil(ids.legadoOrg, 'Master', 'all', 30, true);
    ids.legadoAgente = await perfil(ids.legadoOrg, 'Agente', 'scope', 29);
    ids.legadoConsulta = await perfil(ids.legadoOrg, 'Agente (consulta)', 'scope', 28);
    ids.legadoSup = await perfil(ids.legadoOrg, 'Supervisão', 'all', 27);

    // Organização de colisão: Agente canônico é renomeado; depois existe um custom 'Agente' criado por último.
    ids.colisaoOrg = await criarOrg('colisao');
    ids.colisaoMaster = await perfil(ids.colisaoOrg, 'Master', 'all', 10, true);
    ids.colisaoAgenteRenomeado = await perfil(ids.colisaoOrg, 'Agente', 'scope', 9);
    await client.query(`UPDATE access_profiles SET name = 'Agente Operacional' WHERE id = $1`, [ids.colisaoAgenteRenomeado]);
    await perfil(ids.colisaoOrg, 'Agente (consulta)', 'scope', 8);
    await perfil(ids.colisaoOrg, 'Supervisão', 'all', 7);
    ids.colisaoCustomAgente = await perfil(ids.colisaoOrg, 'Agente', 'scope', 1);

    // Custom com grant explícito (opt-in manual anterior às migrations).
    ids.optInOrg = await criarOrg('optin');
    ids.optIn = await perfil(ids.optInOrg, 'Transferência manual', 'scope', 5);
    await client.query(
      `INSERT INTO access_profile_permissions(organization_id, profile_id, permission) VALUES($1, $2, 'conv.transfer')`,
      [ids.optInOrg, ids.optIn]);

    // Aplicação real: arquivos das migrations, sem reescrita.
    await client.query(SQL_0055);
    // Idempotência de 0055: o mesmo arquivo executado de novo não duplica grants nem altera o resultado.
    ids.grantsAposPrimeira0055 = String(await totalGrants());
    await client.query(SQL_0055);
    ids.grantsAposSegunda0055 = String(await totalGrants());
    await client.query(SQL_0056);
  });

  async function totalGrants(): Promise<number> {
    return (await one<{ n: number }>(`SELECT count(*)::int AS n FROM access_profile_permissions WHERE permission = 'conv.transfer'
      AND organization_id = ANY($1::uuid[])`, [[ids.legadoOrg, ids.colisaoOrg, ids.optInOrg]])).n;
  }

  after(async () => {
    try {
      if (client) await client.query('ROLLBACK');
    } finally {
      client?.release();
    }
    // Limpeza verificada: nenhuma organização sintética deste teste persistiu, e a coluna voltou ao estado anterior.
    const left = await admin.query(`SELECT count(*)::int AS n FROM organizations WHERE slug LIKE $1`, [`c55-%-${TAG}`]);
    const col = await admin.query(`SELECT count(*)::int AS n FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'access_profiles' AND column_name = 'canonical_profile_kind'`);
    await admin.end();
    assert.equal(left.rows[0].n, 0, 'organizações sintéticas persistiram após rollback');
    assert.equal(col.rows[0].n, 1, 'coluna canonical_profile_kind não restaurada após rollback');
  });

  it('0056 instalou a coluna e a função com marcador (arquivo real aplicado)', async () => {
    const def = await one<{ def: string }>(`SELECT pg_get_functiondef('public.access_create_default_profiles(uuid)'::regprocedure) AS def`);
    assert.match(def.def, /canonical_profile_kind/);
    const col = await one<{ n: number }>(`SELECT count(*)::int AS n FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'access_profiles' AND column_name = 'canonical_profile_kind'`);
    assert.equal(col.n, 1);
  });

  it('legado: Master marcado por is_master com conv.transfer; Agente, Agente (consulta) e Supervisão ficam NULL sem grant', async () => {
    assert.equal(await marcador(ids.legadoMaster), 'master');
    assert.equal(await grants(ids.legadoMaster), 1, 'Master legado sem conv.transfer após 0055');
    for (const k of ['legadoAgente', 'legadoConsulta', 'legadoSup']) {
      assert.equal(await marcador(ids[k]), null, `${k} recebeu identificador canônico em upgrade`);
      assert.equal(await grants(ids[k]), 0, `${k} recebeu conv.transfer automaticamente (fail-closed violado)`);
    }
  });

  it('colisão: custom com nome canônico criado depois NÃO recebe marcador nem conv.transfer; Agente renomeado também não', async () => {
    assert.equal(await marcador(ids.colisaoMaster), 'master');
    assert.equal(await grants(ids.colisaoMaster), 1);
    assert.equal(await marcador(ids.colisaoCustomAgente), null, 'custom "Agente" recebeu identificador canônico');
    assert.equal(await grants(ids.colisaoCustomAgente), 0, 'custom "Agente" recebeu conv.transfer (colisão por nome)');
    assert.equal(await marcador(ids.colisaoAgenteRenomeado), null, 'Agente renomeado recebeu identificador');
    assert.equal(await grants(ids.colisaoAgenteRenomeado), 0, 'Agente renomeado recebeu conv.transfer');
  });

  it('idempotência: reexecutar o arquivo de 0055 não duplica grants nem altera o total', async () => {
    assert.equal(ids.grantsAposSegunda0055, ids.grantsAposPrimeira0055, 'reexecução de 0055 alterou o total de grants');
    assert.equal(Number(ids.grantsAposPrimeira0055), 3, 'esperado: Master legado, Master da colisão e grant explícito pré-migração');
  });

  it('grant explícito pré-migração em custom é preservado por 0055 e 0056', async () => {
    assert.equal(await grants(ids.optIn), 1, 'grant explícito de conv.transfer foi removido');
    assert.equal(await marcador(ids.optIn), null);
  });

  it('nova organização após 0056: Master, Agente e Supervisão marcados com grant; Agente (consulta) sem marcador nem grant', async () => {
    const org = await criarOrg('nova');
    await client!.query('SELECT public.access_create_default_profiles($1::uuid)', [org]);
    const r = await client!.query(`SELECT ap.name, ap.canonical_profile_kind AS kind,
        (SELECT count(*)::int FROM access_profile_permissions pp WHERE pp.profile_id = ap.id AND pp.permission = 'conv.transfer') AS grants
      FROM access_profiles ap WHERE ap.organization_id = $1`, [org]);
    const m = Object.fromEntries(r.rows.map((x) => [x.name, { kind: x.kind, grants: x.grants }]));
    assert.deepEqual(m['Master'], { kind: 'master', grants: 1 });
    assert.deepEqual(m['Agente'], { kind: 'agent', grants: 1 });
    assert.deepEqual(m['Supervisão'], { kind: 'supervision', grants: 1 });
    assert.deepEqual(m['Agente (consulta)'], { kind: null, grants: 0 });
  });
});
