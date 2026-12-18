import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type pg from 'pg';
import {
  CUSTOMER_PROMOTION_CONFIRM,
  CustomerPromotionError,
  promoteEvaluationTenant,
} from '../src/customer-promotion.ts';

const CONFIG = {
  confirm: CUSTOMER_PROMOTION_CONFIRM,
  slug: 'customer-test',
  name: 'Organização Sintética de Teste',
  orgType: 'saude',
  adminEmail: 'master.customer@example.test',
  adminName: 'Administrador Sintético',
};

class FakeClient {
  calls: Array<{ sql: string; values?: unknown[] }> = [];
  businessRows = 0;

  async query<T extends Record<string, unknown> = Record<string, unknown>>(
    sql: string,
    values?: unknown[],
  ): Promise<{ rows: T[]; rowCount: number | null }> {
    this.calls.push({ sql, values });
    const normalized = sql.replace(/\s+/g, ' ').trim();
    let rows: Record<string, unknown>[] = [];
    let rowCount = 0;

    if (normalized.includes('FROM public.organizations WHERE slug = $1 FOR UPDATE')) {
      rows = [{ id: 'org-1', org_type: 'saude' }]; rowCount = 1;
    } else if (normalized === 'SELECT count(*)::int AS n FROM public.organizations') {
      rows = [{ n: 1 }]; rowCount = 1;
    } else if (normalized.includes('FROM public.users WHERE organization_id = $1 FOR UPDATE')) {
      rows = [{ id: 'user-1', role: 'master', status: 'ativo', email_norm: 'master.customer@example.test' }]; rowCount = 1;
    } else if (normalized.includes('FROM pg_catalog.pg_class')) {
      rows = [{ table_name: 'users' }, { table_name: 'access_profiles' }, { table_name: 'contacts' }]; rowCount = 3;
    } else if (normalized.includes('FROM public."contacts"')) {
      rows = [{ n: this.businessRows }]; rowCount = 1;
    } else if (normalized.includes('FROM public.organizations WHERE slug = $1 AND id <> $2')) {
      rows = []; rowCount = 0;
    } else if (normalized.includes('FROM public.users WHERE email_norm = $1 AND id <> $2')) {
      rows = []; rowCount = 0;
    } else if (normalized.startsWith('DELETE FROM public.sessions')) {
      rows = []; rowCount = 2;
    } else if (normalized.startsWith('SELECT id, org_type FROM public.organizations WHERE slug = $1 AND name = $2')) {
      rows = []; rowCount = 0;
    }
    return { rows: rows as T[], rowCount };
  }
}

describe('promoção in-place da organização Evaluation', () => {
  it('deploy normal não executa queries quando a conversão não foi pedida', async () => {
    const db = new FakeClient();
    const result = await promoteEvaluationTenant(db as unknown as pg.Client, {});
    assert.deepEqual(result, { state: 'not_requested', revokedSessions: 0 });
    assert.equal(db.calls.length, 0);
  });

  it('exige confirmação exata antes de consultar ou alterar o banco', async () => {
    const db = new FakeClient();
    await assert.rejects(
      promoteEvaluationTenant(db as unknown as pg.Client, { ...CONFIG, confirm: 'promote' }),
      CustomerPromotionError,
    );
    assert.equal(db.calls.length, 0);
  });

  it('preserva o tenant, atualiza identidade, revoga sessões e registra a conversão', async () => {
    const db = new FakeClient();
    const result = await promoteEvaluationTenant(db as unknown as pg.Client, CONFIG);
    assert.deepEqual(result, { state: 'promoted', revokedSessions: 2 });
    assert.ok(db.calls.some(({ sql }) => sql.startsWith('UPDATE public.organizations')));
    assert.ok(db.calls.some(({ sql }) => sql.startsWith('UPDATE public.users')));
    assert.ok(db.calls.some(({ sql }) => sql.startsWith('DELETE FROM public.sessions')));
    assert.ok(db.calls.some(({ sql }) => sql.includes('evaluation_tenant_promoted')));
    assert.equal(db.calls.at(-1)?.sql, 'COMMIT');
  });

  it('recusa conteúdo operacional e reverte sem revelar dados do tenant', async () => {
    const db = new FakeClient();
    db.businessRows = 3;
    await assert.rejects(
      promoteEvaluationTenant(db as unknown as pg.Client, CONFIG),
      /contacts:3/,
    );
    assert.equal(db.calls.at(-1)?.sql, 'ROLLBACK');
    assert.equal(db.calls.some(({ sql }) => sql.startsWith('UPDATE public.organizations')), false);
  });
});
