/**
 * Configurações › Sobre a Empresa (REC §9 item 1; PROP §2 item 1 ✔: nome, unidades de negócio e departamentos).
 * Leitura exige org.view; qualquer alteração exige org.manage. Ambas são verificadas no servidor.
 * - Tipo da organização (ORG-TIPO) é definido na ativação e não pode ser alterado: a API recusa e o banco não concede UPDATE.
 * - Unidades e departamentos são criados, listados, editados e inativados. Não há exclusão (C-07): inativar é a única remoção.
 * Fora desta fatia (proposta, sem decisão aprovada): CNPJ, logotipo, fuso horário, idioma, feriados e escopo por unidade.
 */
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type pg from 'pg';
import { HttpError, withTenant } from './db.js';
import { audit } from './audit.js';
import type { Permission } from './permissions.js';
import type { Principal } from './app.js';
import { loadUserAccess, lockUserAccessForWrite } from './access-scope.js';

export interface CompanyDeps {
  pool: pg.Pool;
  requireAuth: (req: FastifyRequest) => Promise<Principal>;
  need: (p: Principal, perm: Permission) => void;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ORG_TYPE_LABEL: Record<string, string> = { saude: 'Saúde', negocios: 'Negócios' };

/** Recursos de catálogo. Nomes de tabela vêm só desta constante (nunca da requisição). */
const RESOURCES = {
  units: { table: 'public.org_business_units', objectType: 'business_unit', auditPrefix: 'org_unit', singular: 'unidade' },
  departments: { table: 'public.org_departments', objectType: 'department', auditPrefix: 'org_department', singular: 'departamento' },
} as const;
type ResourceKey = keyof typeof RESOURCES;

interface CatalogRow { id: string; name: string; active: boolean }

function invalid(field: string): never {
  throw new HttpError(400, 'validation_error', `Campo inválido: ${field}`);
}

/** Texto aparado, com tamanho entre min e max. Espelha as restrições do banco. */
export function trimmedName(value: unknown, min: number, max: number, field: string): string {
  if (typeof value !== 'string') invalid(field);
  const t = value.trim();
  // PostgreSQL char_length conta code points; String.length conta unidades UTF-16.
  // Alinhar as duas validações evita aceitar aqui um valor que o CHECK rejeita no banco.
  const length = [...t].length;
  if (length < min || length > max) invalid(field);
  return t;
}

export function companyInput(body: Record<string, unknown>): { name: string } {
  if ('orgType' in body) {
    throw new HttpError(409, 'org_type_locked', 'O tipo da organização é definido na ativação e não pode ser alterado');
  }
  return { name: trimmedName(body.name, 3, 120, 'name') };
}

export function catalogCreateInput(body: Record<string, unknown>): { name: string } {
  return { name: trimmedName(body.name, 3, 80, 'name') };
}

export function catalogUpdateInput(body: Record<string, unknown>): { name: string; active: boolean } {
  if (typeof body.active !== 'boolean') invalid('active');
  return { name: trimmedName(body.name, 3, 80, 'name'), active: body.active };
}

function uuidParam(value: unknown): string {
  if (typeof value !== 'string' || !UUID.test(value)) throw new HttpError(404, 'not_found', 'Recurso não encontrado');
  return value;
}

function duplicateOrThrow(err: unknown, label: string): never {
  if ((err as { code?: string }).code === '23505') {
    throw new HttpError(409, 'duplicate_name', `Já existe ${label} com este nome`);
  }
  throw err;
}

function mapRow(r: CatalogRow): CatalogRow {
  return { id: r.id, name: r.name, active: r.active };
}

export function registerCompanyRoutes(app: FastifyInstance, deps: CompanyDeps): void {
  const { pool, requireAuth, need } = deps;

  async function lockAndLoadAccess(c: pg.PoolClient, p: Principal, required: readonly Permission[]): Promise<Principal> {
    await lockUserAccessForWrite(c, p.orgId);
    const access = await loadUserAccess(c, p.userId);
    if (!access?.userActive) throw new HttpError(401, 'unauthenticated', 'Sessão inválida');
    if (!access.profileActive) throw new HttpError(403, 'forbidden', 'Permissão insuficiente');
    const current: Principal = {
      ...p,
      profile: { id: access.profileId, name: access.profileName, isMaster: access.isMaster },
      permissions: access.permissions,
      conversationView: access.conversationView,
      contactView: access.contactView,
      channelIds: access.channels.map((x) => x.id),
      queueIds: access.queues.map((x) => x.id),
      scope: { channels: access.channels, queues: access.queues },
    };
    for (const permission of required) need(current, permission);
    return current;
  }

  app.get('/api/company', async (req) => {
    const p = await requireAuth(req);
    need(p, 'org.view');
    return withTenant(pool, p.orgId, async (c) => {
      const current = await lockAndLoadAccess(c, p, ['org.view']);
      const org = (await c.query<{ name: string; org_type: string }>(
        'SELECT name, org_type FROM public.organizations WHERE id = $1', [current.orgId])).rows[0];
      if (!org) throw new HttpError(404, 'not_found', 'Organização não encontrada');
      return {
        id: current.orgId,
        name: org.name,
        orgType: org.org_type,
        orgTypeLabel: ORG_TYPE_LABEL[org.org_type] ?? org.org_type,
        orgTypeEditable: false,
      };
    });
  });

  app.patch('/api/company', async (req) => {
    const p = await requireAuth(req);
    need(p, 'org.manage');
    const input = companyInput((req.body ?? {}) as Record<string, unknown>);
    return withTenant(pool, p.orgId, async (c) => {
      const current = await lockAndLoadAccess(c, p, ['org.manage']);
      const row = (await c.query<{ name: string; org_type: string }>(
        'UPDATE public.organizations SET name = $2 WHERE id = $1 RETURNING name, org_type', [current.orgId, input.name])).rows[0];
      if (!row) throw new HttpError(404, 'not_found', 'Organização não encontrada');
      await audit(c, { orgId: current.orgId, actorId: current.userId, action: 'organization_updated', objectType: 'organization',
        objectId: current.orgId, detail: { fields: 'name' } });
      return {
        id: current.orgId,
        name: row.name,
        orgType: row.org_type,
        orgTypeLabel: ORG_TYPE_LABEL[row.org_type] ?? row.org_type,
        orgTypeEditable: false,
      };
    });
  });

  for (const key of Object.keys(RESOURCES) as ResourceKey[]) {
    const r = RESOURCES[key];
    const base = `/api/company/${key}`;

    app.get(base, async (req) => {
      const p = await requireAuth(req);
      need(p, 'org.view');
      return withTenant(pool, p.orgId, async (c) => {
        await lockAndLoadAccess(c, p, ['org.view']);
        const rows = (await c.query<CatalogRow>(
          `SELECT id, name, active FROM ${r.table} ORDER BY lower(name)`)).rows;
        return { items: rows.map(mapRow) };
      });
    });

    app.post(base, async (req, reply) => {
      const p = await requireAuth(req);
      need(p, 'org.manage');
      const input = catalogCreateInput((req.body ?? {}) as Record<string, unknown>);
      try {
        const row = await withTenant(pool, p.orgId, async (c) => {
          const current = await lockAndLoadAccess(c, p, ['org.manage']);
          const created = (await c.query<CatalogRow>(
            `INSERT INTO ${r.table} (organization_id, name, active) VALUES ($1, $2, true) RETURNING id, name, active`,
            [current.orgId, input.name])).rows[0];
          await audit(c, { orgId: current.orgId, actorId: current.userId, action: `${r.auditPrefix}_created`, objectType: r.objectType,
            objectId: created.id, detail: { active: true } });
          return mapRow(created);
        });
        return reply.code(201).send(row);
      } catch (err) {
        duplicateOrThrow(err, r.singular);
      }
    });

    app.put(`${base}/:id`, async (req) => {
      const p = await requireAuth(req);
      need(p, 'org.manage');
      const id = uuidParam((req.params as Record<string, string>).id);
      const input = catalogUpdateInput((req.body ?? {}) as Record<string, unknown>);
      try {
        return await withTenant(pool, p.orgId, async (c) => {
          const current = await lockAndLoadAccess(c, p, ['org.manage']);
          // RLS restringe a linha à organização; id de outra organização resulta em 404.
          const row = (await c.query<CatalogRow>(
            `UPDATE ${r.table} SET name = $2, active = $3, updated_at = now() WHERE id = $1 RETURNING id, name, active`,
            [id, input.name, input.active])).rows[0];
          if (!row) throw new HttpError(404, 'not_found', `${capitalize(r.singular)} não encontrado(a)`);
          await audit(c, { orgId: current.orgId, actorId: current.userId, action: `${r.auditPrefix}_updated`, objectType: r.objectType,
            objectId: id, detail: { active: input.active } });
          return mapRow(row);
        });
      } catch (err) {
        duplicateOrThrow(err, r.singular);
      }
    });
  }
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
