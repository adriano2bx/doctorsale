/** CTT-21: persistent in-app reminders for scheduled contact activities; never sends channel messages. */
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type pg from 'pg';
import { audit } from './audit.js';
import { HttpError, withTenant } from './db.js';
import type { Permission } from './permissions.js';
import type { Principal } from './app.js';
import { contactVisibilitySql, loadUserAccess, lockUserAccessForWrite } from './access-scope.js';

const BATCH_SIZE = 500;
interface Deps {
  pool: pg.Pool;
  requireAuth: (req: FastifyRequest) => Promise<Principal>;
  need: (p: Principal, perm: Permission) => void;
  scheduler: ActivityReminderScheduler;
}

export interface ActivityReminderScheduler {
  ensureOrganization(orgId: string): Promise<void>;
  runNow(orgId: string): Promise<number>;
  close(): void;
}

export async function sweepActivityReminders(
  pool: pg.Pool,
  orgId: string,
  options: { waitForLock?: boolean } = {},
): Promise<number> {
  return withTenant(pool, orgId, async (c) => {
    const locked = options.waitForLock
      ? (await c.query(
        "SELECT pg_advisory_xact_lock(hashtextextended('contact-activity-reminders:' || $1, 0))", [orgId],
      )).rowCount === 1
      : (await c.query<{ locked: boolean }>(
        "SELECT pg_try_advisory_xact_lock(hashtextextended('contact-activity-reminders:' || $1, 0)) AS locked", [orgId],
      )).rows[0]?.locked;
    if (!locked) return 0;
    const created = (await c.query<{ id: string; activity_id: string }>(
      `INSERT INTO public.contact_activity_notifications (organization_id,activity_id,recipient_user_id)
       SELECT a.organization_id,a.id,a.responsible_user_id
         FROM public.contact_activities a
        WHERE a.organization_id=$1 AND a.state='scheduled'
          AND a.occurred_at-(a.reminder_offset_minutes*interval '1 minute')<=now()
          AND NOT EXISTS (SELECT 1 FROM public.contact_activity_notifications n WHERE n.organization_id=a.organization_id AND n.activity_id=a.id)
        ORDER BY a.occurred_at,a.id
        LIMIT ${BATCH_SIZE}
       ON CONFLICT (activity_id) DO NOTHING
       RETURNING id,activity_id`, [orgId],
    )).rows;
    for (const item of created) {
      await audit(c, { orgId, actorId: null, action: 'contact_activity_reminder_created', objectType: 'contact_activity', objectId: item.activity_id, detail: { count: 1 } });
    }
    return created.length;
  });
}

export function createActivityReminderScheduler(pool: pg.Pool, intervalMs = 5_000): ActivityReminderScheduler {
  const timers = new Map<string, NodeJS.Timeout>();
  const starting = new Map<string, Promise<void>>();
  const runSafely = async (orgId: string) => {
    try {
      let count: number;
      do { count = await sweepActivityReminders(pool, orgId); } while (count === BATCH_SIZE);
    } catch {
      console.error(JSON.stringify({ event: 'contact_activity_reminder_scheduler_failed' }));
    }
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
    async runNow(orgId) {
      // Called by the inbox endpoint: surface a transient DB failure instead of claiming the inbox is current.
      let total = 0, count: number;
      // Unlike the periodic worker, the HTTP read must wait for any in-flight sweep,
      // or it can return before that sweep commits its notifications.
      do { count = await sweepActivityReminders(pool, orgId, { waitForLock: true }); total += count; } while (count === BATCH_SIZE);
      return total;
    },
    close() { for (const timer of timers.values()) clearInterval(timer); timers.clear(); },
  };
}

export function registerActivityReminderRoutes(app: FastifyInstance, { pool, requireAuth, need, scheduler }: Deps): void {
  app.get('/api/notifications', async (req) => {
    const p = await requireAuth(req); need(p, 'contact.read');
    if (!p.permissions.has('contact.sensitive.read')) return { unreadCount: 0, items: [] };
    await scheduler.runNow(p.orgId);
    return withTenant(pool, p.orgId, async (c) => {
      // Serialize this sensitive read with user/profile/grant changes. The
      // session principal may have been revoked while the scheduler ran.
      await lockUserAccessForWrite(c, p.orgId);
      const access = await loadUserAccess(c, p.userId);
      if (!access?.userActive) throw new HttpError(401,'unauthenticated','Sessão inválida');
      if (!access.profileActive || !access.permissions.has('contact.read')) {
        throw new HttpError(403,'forbidden','Permissão insuficiente');
      }
      if (!access.permissions.has('contact.sensitive.read')) return { unreadCount: 0, items: [] };

      const visible = contactVisibilitySql('ct', access.contactView, 3, 4);
      const unreadCount = Number((await c.query<{ count: string }>(
        `SELECT count(*)::text AS count FROM public.contact_activity_notifications n
          JOIN public.contact_activities a ON a.id=n.activity_id AND a.organization_id=n.organization_id
          JOIN public.contacts ct ON ct.id=a.contact_id AND ct.organization_id=a.organization_id
         WHERE n.organization_id=$1 AND n.recipient_user_id=$2 AND n.read_at IS NULL AND ${visible}`,
        [p.orgId,p.userId,p.orgId,p.userId],
      )).rows[0].count);
      const items = (await c.query<{
        id:string;activity_id:string;contact_id:string;contact_name:string;activity_type:string;occurred_at:Date;created_at:Date;read_at:Date|null;state:string;
      }>(
        `SELECT n.id,n.activity_id,a.contact_id,ct.full_name AS contact_name,a.activity_type,a.occurred_at,n.created_at,n.read_at,a.state
           FROM public.contact_activity_notifications n
           JOIN public.contact_activities a ON a.id=n.activity_id AND a.organization_id=n.organization_id
           JOIN public.contacts ct ON ct.id=a.contact_id AND ct.organization_id=a.organization_id
          WHERE n.organization_id=$1 AND n.recipient_user_id=$2 AND ${visible}
          ORDER BY (n.read_at IS NULL) DESC,n.created_at DESC,n.id DESC LIMIT 50`, [p.orgId,p.userId,p.orgId,p.userId],
      )).rows;
      return { unreadCount, items: items.map(x => ({ id:x.id,activityId:x.activity_id,contactId:x.contact_id,contactName:x.contact_name,type:x.activity_type,scheduledAt:x.occurred_at,createdAt:x.created_at,readAt:x.read_at,state:x.state })) };
    });
  });

  app.post('/api/notifications/:id/read', async (req) => {
    const p = await requireAuth(req); need(p, 'contact.read');
    if (!p.permissions.has('contact.sensitive.read')) throw new HttpError(404,'not_found','Notificação não encontrada');
    const id = (req.params as { id:string }).id;
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) throw new HttpError(404,'not_found','Notificação não encontrada');
    return withTenant(pool, p.orgId, async (c) => {
      // Serialize this write with profile, user and group access changes, then
      // use the current grants and contact view rather than the session snapshot.
      await lockUserAccessForWrite(c, p.orgId);
      const access = await loadUserAccess(c, p.userId);
      if (!access?.userActive) throw new HttpError(401,'unauthenticated','Sessão inválida');
      if (!access.profileActive || !access.permissions.has('contact.read') || !access.permissions.has('contact.sensitive.read')) {
        throw new HttpError(403,'forbidden','Permissão insuficiente');
      }
      // Serialize the visibility check with account-manager changes. Otherwise a
      // concurrent reassignment can make an out-of-scope notification markable.
      const visible = (await c.query<{ id:string }>(
        `SELECT n.id FROM public.contact_activity_notifications n
          JOIN public.contact_activities a ON a.id=n.activity_id AND a.organization_id=n.organization_id
          JOIN public.contacts ct ON ct.id=a.contact_id AND ct.organization_id=a.organization_id
         WHERE n.id=$1 AND n.organization_id=$2 AND n.recipient_user_id=$3
           AND ${contactVisibilitySql('ct',access.contactView,4,5)} FOR UPDATE OF ct,n`,
        [id,p.orgId,p.userId,p.orgId,p.userId],
      )).rows[0];
      if (!visible) throw new HttpError(404,'not_found','Notificação não encontrada');
      const row = (await c.query<{ id:string;read_at:Date }>(
        `UPDATE public.contact_activity_notifications SET read_at=COALESCE(read_at,now())
          WHERE id=$1 AND organization_id=$2 AND recipient_user_id=$3 RETURNING id,read_at`, [id,p.orgId,p.userId],
      )).rows[0];
      if (!row) throw new HttpError(404,'not_found','Notificação não encontrada');
      await audit(c,{orgId:p.orgId,actorId:p.userId,action:'contact_activity_reminder_read',objectType:'activity_notification',objectId:row.id,detail:{count:1}});
      return { id:row.id,readAt:row.read_at };
    });
  });
}
