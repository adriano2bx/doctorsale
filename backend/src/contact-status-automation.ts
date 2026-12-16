/** CTT-16: local, tenant-scoped contact inactivity and reactivation automation. */
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type pg from 'pg';
import { audit } from './audit.js';
import { HttpError, withTenant } from './db.js';
import type { Permission } from './permissions.js';
import type { Principal } from './app.js';
import { loadUserAccess, lockUserAccessForWrite } from './access-scope.js';

const SWEEP_BATCH_SIZE = 500;

interface Deps {
  pool: pg.Pool;
  requireAuth: (req: FastifyRequest) => Promise<Principal>;
  need: (p: Principal, perm: Permission) => void;
  scheduler: ContactStatusScheduler;
}

export interface ContactStatusScheduler {
  ensureOrganization(orgId: string): Promise<void>;
  runNow(orgId: string): Promise<void>;
  close(): void;
}

export async function sweepInactiveContacts(pool: pg.Pool, orgId: string): Promise<number> {
  return withTenant(pool, orgId, async (c) => {
    const locked = (await c.query<{ locked: boolean }>(
      "SELECT pg_try_advisory_xact_lock(hashtextextended('contact-status:' || $1, 0)) AS locked", [orgId],
    )).rows[0]?.locked;
    if (!locked) return 0;

    const settings = (await c.query<{ inactivity_days: number | null }>(
      'SELECT inactivity_days FROM public.contact_status_automation_settings WHERE organization_id=$1', [orgId],
    )).rows[0];
    const days = settings?.inactivity_days;
    if (!days) return 0;

    const options = (await c.query<{ system_code: string; name: string }>(
      `SELECT system_code,name FROM public.contact_qualification_options
       WHERE organization_id=$1 AND kind='status' AND active AND system_code IN ('status.inactive')`, [orgId],
    )).rows;
    const inactiveName = options.find((o) => o.system_code === 'status.inactive')?.name;
    if (!inactiveName) return 0;

    const changed = (await c.query<{ id: string; previous_status: string; new_status: string }>(
      `WITH eligible AS (
         SELECT ct.id,ct.status AS previous_status,$3::text AS new_status
         FROM public.contacts ct
         JOIN public.contact_qualification_options current_status
           ON current_status.organization_id=ct.organization_id AND current_status.kind='status'
          AND current_status.name=ct.status AND current_status.active
         WHERE ct.organization_id=$1
           AND current_status.system_code IS DISTINCT FROM 'status.inactive'
           AND current_status.system_code IS DISTINCT FROM 'status.lost'
           AND current_status.system_code IS DISTINCT FROM 'status.cancelled'
           AND extract(epoch FROM (now()-COALESCE((
             SELECT max(activity.at) FROM (
               SELECT ct.created_at AS at
               UNION ALL
               SELECT v.opened_at AS at FROM public.conversations v WHERE v.organization_id=$1 AND v.contact_id=ct.id
               UNION ALL
               SELECT m.created_at FROM public.conversations v JOIN public.messages m
                 ON m.organization_id=v.organization_id AND m.conversation_id=v.id
                WHERE v.organization_id=$1 AND v.contact_id=ct.id
               UNION ALL
               SELECT CASE WHEN a.state='completed' THEN a.completed_at ELSE a.occurred_at END
               FROM public.contact_activities a
               WHERE a.organization_id=$1 AND a.contact_id=ct.id AND a.state IN ('realized','completed')
             ) activity
           ),ct.created_at))) >= ($2::numeric * 86400)
         ORDER BY ct.id
         LIMIT ${SWEEP_BATCH_SIZE}
         FOR UPDATE OF ct SKIP LOCKED
       ), changed AS (
         UPDATE public.contacts ct SET status=eligible.new_status,updated_at=now()
         FROM eligible WHERE ct.id=eligible.id AND ct.status=eligible.previous_status
         RETURNING ct.id,eligible.previous_status,ct.status AS new_status
       ) SELECT id,previous_status,new_status FROM changed`, [orgId, days, inactiveName],
    )).rows;

    const reason = `Inativo automaticamente após ${days} dias sem atividade`;
    for (const row of changed) {
      await c.query(
        `INSERT INTO public.contact_status_history (organization_id,contact_id,previous_status,new_status,reason,actor_user_id)
         VALUES ($1,$2,$3,$4,$5,NULL)`, [orgId, row.id, row.previous_status, row.new_status, reason],
      );
      await audit(c, { orgId, actorId: null, action: 'contact_status_auto_inactive', objectType: 'contact', objectId: row.id, detail: { reason } });
    }
    return changed.length;
  });
}

export function createContactStatusScheduler(pool: pg.Pool, intervalMs = 60_000): ContactStatusScheduler {
  const timers = new Map<string, NodeJS.Timeout>();
  const starting = new Map<string, Promise<void>>();
  const runSafely = async (orgId: string) => {
    try {
      let count: number;
      do { count = await sweepInactiveContacts(pool, orgId); } while (count === SWEEP_BATCH_SIZE);
    }
    catch { console.error(JSON.stringify({ event: 'contact_status_automation_failed' })); }
  };
  return {
    async ensureOrganization(orgId) {
      if (timers.has(orgId)) return;
      const existing = starting.get(orgId);
      if (existing) return existing;
      const start = (async () => {
        await runSafely(orgId);
        if (!timers.has(orgId)) {
          const timer = setInterval(() => void runSafely(orgId), intervalMs);
          timer.unref();
          timers.set(orgId, timer);
        }
      })();
      starting.set(orgId, start);
      try { await start; } finally { starting.delete(orgId); }
    },
    async runNow(orgId) { await runSafely(orgId); },
    close() { for (const timer of timers.values()) clearInterval(timer); timers.clear(); },
  };
}

export function registerContactStatusAutomationRoutes(app: FastifyInstance, { pool, requireAuth, need, scheduler }: Deps): void {
  const lockAndReloadPermission = async (c: pg.PoolClient, principal: Principal, permission: Permission): Promise<Principal> => {
    await lockUserAccessForWrite(c, principal.orgId);
    const access = await loadUserAccess(c, principal.userId);
    if (!access?.userActive) throw new HttpError(401, 'unauthenticated', 'Sessão inválida');
    if (!access.profileActive || !access.permissions.has(permission)) throw new HttpError(403, 'forbidden', 'Permissão insuficiente');
    return { ...principal, profile: { ...principal.profile, isMaster: access.isMaster }, permissions: access.permissions };
  };
  app.get('/api/settings/contact-status-automation', async (req) => {
    const p = await requireAuth(req); need(p, 'access.view');
    return withTenant(pool, p.orgId, async (c) => {
      await lockAndReloadPermission(c, p, 'access.view');
      const row = (await c.query<{ inactivity_days: number | null }>(
        'SELECT inactivity_days FROM public.contact_status_automation_settings WHERE organization_id=$1', [p.orgId],
      )).rows[0];
      return { inactivityDays: row?.inactivity_days ?? null };
    });
  });

  app.put('/api/settings/contact-status-automation', async (req) => {
    const p = await requireAuth(req); need(p, 'access.manage');
    const body = (req.body ?? {}) as Record<string, unknown>;
    const days = body.inactivityDays;
    if (days !== null && (!Number.isSafeInteger(days) || (days as number) < 1 || (days as number) > 2_147_483_647)) {
      throw new HttpError(400, 'validation_error', 'Informe um prazo inteiro de pelo menos um dia ou deixe sem configuração');
    }
    const row = await withTenant(pool, p.orgId, async (c) => {
      const current = await lockAndReloadPermission(c, p, 'access.manage');
      await c.query("SELECT pg_advisory_xact_lock(hashtextextended('contact-status:' || $1, 0))", [current.orgId]);
      const saved = (await c.query<{ inactivity_days: number | null }>(
        `INSERT INTO public.contact_status_automation_settings (organization_id,inactivity_days,updated_by_user_id)
         VALUES ($1,$2,$3) ON CONFLICT (organization_id) DO UPDATE
           SET inactivity_days=EXCLUDED.inactivity_days,updated_by_user_id=EXCLUDED.updated_by_user_id,updated_at=now()
         RETURNING inactivity_days`, [current.orgId, days, current.userId],
      )).rows[0];
      await audit(c, { orgId: current.orgId, actorId: current.userId, action: 'contact_status_automation_updated', objectType: 'organization', detail: { active: days !== null } });
      return { inactivityDays: saved.inactivity_days };
    });
    await scheduler.ensureOrganization(p.orgId);
    await scheduler.runNow(p.orgId);
    return row;
  });
}
