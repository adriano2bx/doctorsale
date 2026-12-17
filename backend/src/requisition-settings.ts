/** CPB-27 and ORC-02: requisition categories select an opportunity funnel and a quote design. */
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type pg from 'pg';
import { audit } from './audit.js';
import { HttpError, withTenant } from './db.js';
import { loadUserAccess, lockUserAccessForWrite } from './access-scope.js';
import type { Principal } from './app.js';
import type { Permission } from './permissions.js';

interface Deps {
  pool: pg.Pool;
  requireAuth: (req: FastifyRequest) => Promise<Principal>;
  need: (principal: Principal, permission: Permission) => void;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HEX = /^#[0-9a-f]{6}$/i;
const quoteFields = [
  'name', 'title', 'presentationMessage', 'titleStyle', 'titleBackgroundStart',
  'titleBackgroundEnd', 'titleColor', 'totalBandColor', 'actionColor', 'validityDays',
] as const;

function invalid(field: string): never {
  throw new HttpError(400, 'validation_error', `Campo inválido: ${field}`);
}

function text(value: unknown, field: string, min: number, max: number, allowEmpty = false): string {
  if (typeof value !== 'string') return invalid(field);
  const result = value.trim();
  if ((!allowEmpty && result.length < min) || result.length > max) return invalid(field);
  return result;
}

function color(value: unknown, field: string): string {
  const result = text(value, field, 7, 7);
  if (!HEX.test(result)) return invalid(field);
  return result.toUpperCase();
}

function validity(value: unknown): number {
  if (!Number.isInteger(value) || (value as number) < 1 || (value as number) > 365) return invalid('validityDays');
  return value as number;
}

function business(principal: Principal): void {
  if (principal.orgType !== 'negocios') {
    throw new HttpError(409, 'business_configuration_only', 'Esta configuração está disponível apenas para organizações de Negócios');
  }
}

async function ensureDefaults(c: pg.PoolClient, orgId: string): Promise<void> {
  let design = (await c.query<{ id: string }>(
    'SELECT id FROM public.quote_design_categories WHERE organization_id=$1 AND is_default', [orgId])).rows[0];
  if (!design) {
    await c.query(
      `INSERT INTO public.quote_design_categories (organization_id, name, title, is_default)
       VALUES ($1, 'Padrão', 'Sua proposta', true)
       ON CONFLICT (organization_id, name) DO NOTHING`, [orgId]);
    design = (await c.query<{ id: string }>(
      'SELECT id FROM public.quote_design_categories WHERE organization_id=$1 AND is_default', [orgId])).rows[0];
  }
  if (!design) throw new HttpError(409, 'default_quote_design_missing', 'A categoria de orçamento padrão requer revisão administrativa');
  let category = (await c.query<{ id: string }>(
    'SELECT id FROM public.requisition_categories WHERE organization_id=$1 AND is_default', [orgId])).rows[0];
  if (!category) {
    await c.query(
      `INSERT INTO public.requisition_categories (organization_id, name, quote_design_category_id, is_default)
       VALUES ($1, 'Padrão', $2, true)
       ON CONFLICT (organization_id, name) DO NOTHING`, [orgId, design.id]);
    category = (await c.query<{ id: string }>(
      'SELECT id FROM public.requisition_categories WHERE organization_id=$1 AND is_default', [orgId])).rows[0];
  }
  if (!category) throw new HttpError(409, 'default_requisition_category_missing', 'A categoria de requisição padrão requer revisão administrativa');
}

async function auditChange(c: pg.PoolClient, p: Principal, action: string, objectType: string, id: string, active?: boolean): Promise<void> {
  await audit(c, { orgId: p.orgId, actorId: p.userId, action, objectType, objectId: id,
    detail: active === undefined ? {} : { active } });
}

function quoteInput(body: Record<string, unknown>, partial: boolean) {
  const allowed = new Set<string>(quoteFields);
  if (Object.keys(body).some((key) => !allowed.has(key)) || (!partial && quoteFields.some((key) => !(key in body)))) invalid('body');
  const result: Record<string, unknown> = {};
  const set = (key: typeof quoteFields[number], value: unknown) => { if (key in body) result[key] = value; };
  if ('name' in body) set('name', text(body.name, 'name', 3, 80));
  if ('title' in body) set('title', text(body.title, 'title', 1, 120));
  if ('presentationMessage' in body) set('presentationMessage', text(body.presentationMessage, 'presentationMessage', 0, 1000, true));
  if ('titleStyle' in body) {
    if (body.titleStyle !== 'solid' && body.titleStyle !== 'gradient') invalid('titleStyle');
    set('titleStyle', body.titleStyle);
  }
  for (const key of ['titleBackgroundStart', 'titleBackgroundEnd', 'titleColor', 'totalBandColor', 'actionColor'] as const) {
    if (key in body) set(key, color(body[key], key));
  }
  if ('validityDays' in body) set('validityDays', validity(body.validityDays));
  return result;
}

export function registerRequisitionSettingsRoutes(app: FastifyInstance, { pool, requireAuth, need }: Deps): void {
  const authorize = async (req: FastifyRequest): Promise<Principal> => {
    const p = await requireAuth(req);
    need(p, 'flow.config.manage');
    business(p);
    return p;
  };
  const authorizeCurrent = async (c: pg.PoolClient, principal: Principal): Promise<void> => {
    await lockUserAccessForWrite(c, principal.orgId);
    const access = await loadUserAccess(c, principal.userId);
    if (!access?.userActive) throw new HttpError(401, 'unauthenticated', 'Sessão inválida');
    if (!access.profileActive || !access.permissions.has('flow.config.manage')) {
      throw new HttpError(403, 'forbidden', 'Permissão insuficiente');
    }
  };

  app.get('/api/settings/requisition-categories', async (req) => {
    const p = await authorize(req);
    return withTenant(pool, p.orgId, async (c) => {
      await authorizeCurrent(c, p);
      await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1::text, 89027))', [p.orgId]);
      await ensureDefaults(c, p.orgId);
      const quoteCategories = (await c.query(
        `SELECT id, name, title, presentation_message AS "presentationMessage", title_style AS "titleStyle",
                title_background_start AS "titleBackgroundStart", title_background_end AS "titleBackgroundEnd",
                title_color AS "titleColor", total_band_color AS "totalBandColor", action_color AS "actionColor",
                validity_days AS "validityDays", is_default AS "isDefault", active,
                created_at AS "createdAt", updated_at AS "updatedAt"
           FROM public.quote_design_categories WHERE organization_id=$1 ORDER BY is_default DESC, name, id`, [p.orgId])).rows;
      const categories = (await c.query(
        `SELECT r.id, r.name, r.flow_definition_id AS "flowDefinitionId", d.name AS "flowName",
                d.active AS "flowActive", r.quote_design_category_id AS "quoteDesignCategoryId",
                q.name AS "quoteDesignName", r.is_default AS "isDefault", r.active,
                r.created_at AS "createdAt", r.updated_at AS "updatedAt"
           FROM public.requisition_categories r
           JOIN public.quote_design_categories q ON q.id=r.quote_design_category_id AND q.organization_id=r.organization_id
           LEFT JOIN public.flow_definitions d ON d.id=r.flow_definition_id AND d.organization_id=r.organization_id
          WHERE r.organization_id=$1 ORDER BY r.is_default DESC, r.name, r.id`, [p.orgId])).rows;
      const funnels = (await c.query(
        `SELECT id, name, active FROM public.flow_definitions
          WHERE organization_id=$1 AND kind='opportunity' ORDER BY active DESC, name, id`, [p.orgId])).rows;
      return { categories, quoteCategories, funnels };
    });
  });

  app.post('/api/settings/quote-design-categories', async (req, reply) => {
    const p = await authorize(req);
    const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body as Record<string, unknown> : {};
    const input = quoteInput(body, false);
    return withTenant(pool, p.orgId, async (c) => {
      await authorizeCurrent(c, p);
      await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1::text, 89027))', [p.orgId]);
      await ensureDefaults(c, p.orgId);
      try {
        const row = (await c.query<{ id: string }>(
          `INSERT INTO public.quote_design_categories
            (organization_id,name,title,presentation_message,title_style,title_background_start,title_background_end,title_color,total_band_color,action_color,validity_days)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`,
          [p.orgId, input.name, input.title, input.presentationMessage, input.titleStyle,
            input.titleBackgroundStart, input.titleBackgroundEnd, input.titleColor, input.totalBandColor,
            input.actionColor, input.validityDays])).rows[0];
        await auditChange(c, p, 'quote_design_category_created', 'quote_design_category', row.id);
        return reply.code(201).send({ id: row.id });
      } catch (error) {
        if ((error as { code?: string }).code === '23505') throw new HttpError(409, 'duplicate_quote_design_category', 'Já existe categoria de orçamento com esse nome');
        throw error;
      }
    });
  });

  app.patch('/api/settings/quote-design-categories/:id', async (req) => {
    const p = await authorize(req);
    const id = (req.params as { id: string }).id;
    if (!UUID.test(id)) throw new HttpError(404, 'not_found', 'Categoria de orçamento não encontrada');
    const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body as Record<string, unknown> : {};
    const quoteBody = { ...body };
    delete quoteBody.active;
    const input = quoteInput(quoteBody, true);
    if ('active' in body && typeof body.active !== 'boolean') invalid('active');
    if (!Object.keys(input).length && !('active' in body)) invalid('body');
    return withTenant(pool, p.orgId, async (c) => {
      await authorizeCurrent(c, p);
      await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1::text, 89027))', [p.orgId]);
      const current = (await c.query<{ is_default: boolean }>(
        'SELECT is_default FROM public.quote_design_categories WHERE id=$1 AND organization_id=$2 FOR UPDATE', [id, p.orgId])).rows[0];
      if (!current) throw new HttpError(404, 'not_found', 'Categoria de orçamento não encontrada');
      if (current.is_default && 'name' in input) throw new HttpError(409, 'default_category_required', 'O nome da categoria padrão não pode ser alterado');
      if (current.is_default && body.active === false) throw new HttpError(409, 'default_category_required', 'A categoria padrão não pode ser inativada');
      if (body.active === false) {
        const inUse = (await c.query('SELECT 1 FROM public.requisition_categories WHERE organization_id=$1 AND quote_design_category_id=$2 AND active LIMIT 1', [p.orgId, id])).rowCount;
        if (inUse) throw new HttpError(409, 'quote_design_in_use', 'Desvincule a categoria das requisições antes de inativá-la');
      }
      const values = [p.orgId, id, input.name ?? null, input.title ?? null, input.presentationMessage ?? null,
        input.titleStyle ?? null, input.titleBackgroundStart ?? null, input.titleBackgroundEnd ?? null,
        input.titleColor ?? null, input.totalBandColor ?? null, input.actionColor ?? null,
        input.validityDays ?? null, body.active ?? null];
      try {
        const result = await c.query(
          `UPDATE public.quote_design_categories SET name=COALESCE($3,name), title=COALESCE($4,title),
             presentation_message=COALESCE($5,presentation_message), title_style=COALESCE($6,title_style),
             title_background_start=COALESCE($7,title_background_start), title_background_end=COALESCE($8,title_background_end),
             title_color=COALESCE($9,title_color), total_band_color=COALESCE($10,total_band_color),
             action_color=COALESCE($11,action_color), validity_days=COALESCE($12,validity_days),
             active=COALESCE($13,active), updated_at=now()
           WHERE id=$2 AND organization_id=$1`, values);
        if (!result.rowCount) throw new HttpError(404, 'not_found', 'Categoria de orçamento não encontrada');
      } catch (error) {
        if ((error as { code?: string }).code === '23505') throw new HttpError(409, 'duplicate_quote_design_category', 'Já existe categoria de orçamento com esse nome');
        throw error;
      }
      await auditChange(c, p, 'quote_design_category_updated', 'quote_design_category', id, body.active as boolean | undefined);
      return { id, ok: true };
    });
  });

  app.post('/api/settings/requisition-categories', async (req, reply) => {
    const p = await authorize(req);
    const b = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body as Record<string, unknown> : {};
    if (Object.keys(b).some((key) => !['name', 'flowDefinitionId', 'quoteDesignCategoryId'].includes(key))) invalid('body');
    const name = text(b.name, 'name', 3, 80);
    const flowId = b.flowDefinitionId === null ? null : typeof b.flowDefinitionId === 'string' && UUID.test(b.flowDefinitionId) ? b.flowDefinitionId : invalid('flowDefinitionId');
    const quoteId = typeof b.quoteDesignCategoryId === 'string' && UUID.test(b.quoteDesignCategoryId) ? b.quoteDesignCategoryId : invalid('quoteDesignCategoryId');
    return withTenant(pool, p.orgId, async (c) => {
      await authorizeCurrent(c, p);
      await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1::text, 89027))', [p.orgId]);
      await ensureDefaults(c, p.orgId);
      try {
        if (flowId && !(await c.query("SELECT 1 FROM public.flow_definitions WHERE id=$1 AND organization_id=$2 AND kind='opportunity' AND active", [flowId, p.orgId])).rowCount) {
          throw new HttpError(404, 'opportunity_funnel_not_found', 'Funil de oportunidade ativo não encontrado');
        }
        if (!(await c.query('SELECT 1 FROM public.quote_design_categories WHERE id=$1 AND organization_id=$2 AND active', [quoteId, p.orgId])).rowCount) {
          throw new HttpError(404, 'quote_design_category_not_found', 'Categoria de orçamento ativa não encontrada');
        }
        const row = (await c.query<{ id: string }>(
          `INSERT INTO public.requisition_categories (organization_id,name,flow_definition_id,quote_design_category_id)
           VALUES ($1,$2,$3,$4) RETURNING id`, [p.orgId, name, flowId, quoteId])).rows[0];
        await auditChange(c, p, 'requisition_category_created', 'requisition_category', row.id);
        return reply.code(201).send({ id: row.id });
      } catch (error) {
        if ((error as { code?: string }).code === '23505') throw new HttpError(409, 'duplicate_requisition_category', 'Já existe categoria de requisição com esse nome');
        throw error;
      }
    });
  });

  app.patch('/api/settings/requisition-categories/:id', async (req) => {
    const p = await authorize(req);
    const id = (req.params as { id: string }).id;
    if (!UUID.test(id)) throw new HttpError(404, 'not_found', 'Categoria de requisição não encontrada');
    const b = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body as Record<string, unknown> : {};
    if (Object.keys(b).some((key) => !['name', 'flowDefinitionId', 'quoteDesignCategoryId', 'active'].includes(key))) invalid('body');
    const name = b.name === undefined ? undefined : text(b.name, 'name', 3, 80);
    const flowId = !('flowDefinitionId' in b) ? undefined : b.flowDefinitionId === null ? null
      : typeof b.flowDefinitionId === 'string' && UUID.test(b.flowDefinitionId) ? b.flowDefinitionId : invalid('flowDefinitionId');
    const quoteId = b.quoteDesignCategoryId === undefined ? undefined
      : typeof b.quoteDesignCategoryId === 'string' && UUID.test(b.quoteDesignCategoryId) ? b.quoteDesignCategoryId : invalid('quoteDesignCategoryId');
    if (b.active !== undefined && typeof b.active !== 'boolean') invalid('active');
    if (name === undefined && flowId === undefined && quoteId === undefined && b.active === undefined) invalid('body');
    return withTenant(pool, p.orgId, async (c) => {
      await authorizeCurrent(c, p);
      await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1::text, 89027))', [p.orgId]);
      const current = (await c.query<{ is_default: boolean; flow_definition_id: string | null; quote_design_category_id: string }>(
        'SELECT is_default, flow_definition_id, quote_design_category_id FROM public.requisition_categories WHERE id=$1 AND organization_id=$2 FOR UPDATE', [id, p.orgId])).rows[0];
      if (!current) throw new HttpError(404, 'not_found', 'Categoria de requisição não encontrada');
      if (current.is_default && name !== undefined) throw new HttpError(409, 'default_category_required', 'O nome da categoria padrão não pode ser alterado');
      if (current.is_default && b.active === false) throw new HttpError(409, 'default_category_required', 'A categoria padrão não pode ser inativada');
      if (flowId) {
        const flow = await c.query("SELECT 1 FROM public.flow_definitions WHERE id=$1 AND organization_id=$2 AND kind='opportunity' AND active", [flowId, p.orgId]);
        if (!flow.rowCount) throw new HttpError(404, 'opportunity_funnel_not_found', 'Funil de oportunidade ativo não encontrado');
      }
      if (quoteId) {
        const quote = await c.query('SELECT 1 FROM public.quote_design_categories WHERE id=$1 AND organization_id=$2 AND active', [quoteId, p.orgId]);
        if (!quote.rowCount) throw new HttpError(404, 'quote_design_category_not_found', 'Categoria de orçamento ativa não encontrada');
      }
      if (b.active === true) {
        const effectiveQuoteId = quoteId ?? current.quote_design_category_id;
        if (!(await c.query('SELECT 1 FROM public.quote_design_categories WHERE id=$1 AND organization_id=$2 AND active', [effectiveQuoteId, p.orgId])).rowCount) {
          throw new HttpError(409, 'inactive_quote_design_category', 'Ative uma categoria de orçamento antes de reativar esta requisição');
        }
        const effectiveFlowId = flowId === undefined ? current.flow_definition_id : flowId;
        if (effectiveFlowId && !(await c.query("SELECT 1 FROM public.flow_definitions WHERE id=$1 AND organization_id=$2 AND kind='opportunity' AND active", [effectiveFlowId, p.orgId])).rowCount) {
          throw new HttpError(409, 'inactive_opportunity_funnel', 'Ative o funil de oportunidade antes de reativar esta requisição');
        }
      }
      try {
        await c.query(
          `UPDATE public.requisition_categories SET name=COALESCE($3,name),
             flow_definition_id=CASE WHEN $4::boolean THEN $5::uuid ELSE flow_definition_id END,
             quote_design_category_id=COALESCE($6,quote_design_category_id), active=COALESCE($7,active), updated_at=now()
           WHERE id=$2 AND organization_id=$1`,
          [p.orgId, id, name ?? null, flowId !== undefined, flowId ?? null, quoteId ?? null, b.active ?? null]);
      } catch (error) {
        if ((error as { code?: string }).code === '23505') throw new HttpError(409, 'duplicate_requisition_category', 'Já existe categoria de requisição com esse nome');
        throw error;
      }
      await auditChange(c, p, 'requisition_category_updated', 'requisition_category', id, b.active as boolean | undefined);
      return { id, ok: true };
    });
  });
}
