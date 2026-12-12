import Fastify, { LogController, type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import type pg from 'pg';
import type { AppConfig } from './config.js';
import { HttpError, withTenant } from './db.js';
import { assertNoSearchQuery, parseContactSearchBody } from './contact-search-input.js';
import { audit } from './audit.js';
import {
  CONVERSATION_VIEW_LABELS, CONVERSATION_VIEWS, PERMISSION_CATALOG, PERMISSIONS, type ConversationView, type Permission,
  isConversationView, isPermission,
} from './permissions.js';
import { loadUserAccess } from './access-scope.js';
import {
  CONVERSATION_VIEW_ORDER, viewLevelAllowed, validatePermissionGrant, validateViewGrant,
  validateScopeAssignment, validateNoInvisibleMembersExpansion,
} from './access-policy.js';
import { randomUUID } from 'node:crypto';
import { LoginThrottleStore, type LoginReservation } from './login-throttle.js';
import { registerCompanyRoutes } from './company.js';
import { registerContactCompanyRoutes, validateProfessional } from './contact-companies.js';
import { registerChannelRoutes } from './channels.js';
import { registerTagRoutes } from './tags.js';
import { registerActivityTypeRoutes } from './activity-types.js';
import { registerContactActivityRoutes } from './contact-activities.js';
import { registerContactTimelineRoutes } from './contact-timeline.js';
import { registerProductRoutes } from './products.js';
import { registerDspLstRoutes } from './dsp-lst.js';
import { registerInternalChatRoutes } from './internal-chat.js';
import { pendencyView, registerConvPendingRoutes } from './conv-pending.js';
import { registerEmailQueueRoutes } from './email-queue.js';
import { conversationOriginView, registerFlowRoutes } from './flows.js';
import { registerDashboardRoutes } from './dashboards.js';
import { registerContactTagRoutes } from './contact-tags.js';
import { contactQualificationDefaults, registerContactQualificationRoutes, requireContactOption, type ContactOptionKind } from './contact-qualification-options.js';
import { createContactStatusScheduler, registerContactStatusAutomationRoutes } from './contact-status-automation.js';
import { createActivityReminderScheduler, registerActivityReminderRoutes } from './contact-activity-reminders.js';
import { registerPersonalQuickReplyRoutes } from './personal-quick-replies.js';
import { registerCompanyQuickReplyRoutes } from './company-quick-replies.js';
import { distributeInbound } from './distribution.js';
import {
  checkMutationOrigin, escapeLike, hashPassword, hashToken, maskPhone, needsPasswordRehash, newSessionToken,
  normalizeDigits, normalizeEmail, verifyPassword,
} from './security.js';

export interface Principal {
  sessionId: string;
  orgId: string;
  orgName: string;
  orgSlug: string;
  orgType: string;
  userId: string;
  userName: string;
  profile: { id: string; name: string; isMaster: boolean };
  conversationView: ConversationView;
  permissions: ReadonlySet<Permission>;
  channelIds: string[];
  queueIds: string[];
  scope: { channels: Array<{ id: string; name: string }>; queues: Array<{ id: string; name: string; channelId: string }> };
}

declare module 'fastify' {
  interface FastifyRequest {
    principal?: Principal;
    /** Definido por requireAuth quando um cookie de sessão foi apresentado e não é mais válido (P1-01). */
    clearSessionCookie?: boolean;
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SESSION_COOKIE = 'ds_session';


function bad(message: string): never {
  throw new HttpError(400, 'validation_error', message);
}

function text(body: Record<string, unknown>, key: string, min: number, max: number, optional = false): string | undefined {
  const v = body[key];
  if (v === undefined || v === null || v === '') {
    if (optional) return undefined;
    bad(`Campo obrigatório: ${key}`);
  }
  if (typeof v !== 'string') bad(`Campo inválido: ${key}`);
  const t = v.trim();
  if (t.length < min || t.length > max) bad(`Tamanho inválido: ${key}`);
  return t;
}

/** Credencial: mede os limites sem aparar; espaços no início/fim fazem parte do valor. */
function secretText(body: Record<string, unknown>, key: string, min: number, max: number): string | undefined {
  const v = body[key];
  if (v === undefined || v === null || v === '') bad(`Campo obrigatório: ${key}`);
  if (typeof v !== 'string') bad(`Campo inválido: ${key}`);
  if (v.length < min || v.length > max) bad(`Tamanho inválido: ${key}`);
  return v;
}

function uuidParam(value: unknown): string {
  if (typeof value !== 'string' || !UUID.test(value)) throw new HttpError(404, 'not_found', 'Recurso não encontrado');
  return value;
}

function uuidParamOrNull(value: string): string | null {
  return UUID.test(value) ? value : null;
}

// Leitura escalar de query string: ausente vira ''; qualquer valor que não seja string (array de chaves repetidas,
// objeto de colchetes) vira 400. Assim repetição nunca é concatenada nem zera um filtro silenciosamente.
function scalarQuery(qs: Record<string, unknown>, key: string): string {
  const value = qs[key];
  if (value === undefined) return '';
  if (typeof value !== 'string') bad(`Parâmetro inválido (${key})`);
  return value;
}

// Confere a URL bruta: cada parâmetro listado aparece no máximo uma vez e sem sufixo de colchetes (ex.: q[]),
// porque o parser do Fastify ignora chaves com colchetes e isso transformaria um filtro em busca sem filtro.
function assertSingleQueryParams(url: string, keys: readonly string[]): void {
  const seen = new Set<string>();
  for (const key of new URL(url, 'http://localhost').searchParams.keys()) {
    const base = key.split('[')[0];
    if (!keys.includes(base)) continue;
    if (key !== base || seen.has(base)) bad(`Parâmetro repetido ou inválido (${base})`);
    seen.add(base);
  }
}

function readCookie(header: string | undefined, name: string): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === name) return rest.join('=');
  }
  return undefined;
}

function sessionCookie(token: string, maxAge: number, secure: boolean): string {
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure ? '; Secure' : ''}`;
}

/**
 * Filtro de visibilidade de conversa (fonte única; REC §11.1 e PROP PRM-R1, R2, R4, C-12 decisão A).
 * Condições, todas obrigatórias:
 *   1. Canal no escopo do usuário, salvo permissão channels.view_all (PRM-R1);
 *   2. Fila no escopo do usuário, salvo permissão queues.view_all (PRM-R2);
 *   3. Nível de visão do perfil (conversation_view):
 *      all = sem restrição além do escopo; scope = fila ou atribuída a mim;
 *      group = fila, atribuída a mim ou a membro de um grupo Equipe meu (C-14); mine = atribuída a mim; none = nada;
 *   4. Não ocultada para o usuário por transferência (C-12, decisão A).
 * Parâmetros: $start = canais, $start+1 = filas, $start+2 = usuário,
 *             $start+3 = channels.view_all, $start+4 = queues.view_all.
 * Todos os parâmetros aparecem no SQL, inclusive quando o nível não os usa (cláusula de ocultação).
 */
/**
 * Visibilidade padrão de conversas. `closedByActor` (somente leitura: lista Encerrados, detalhe e linha do tempo)
 * acrescenta o próprio ator de um encerramento da Entrada (queue_closed_by_user_id). Canal, fila, tenant e ocultação
 * continuam valendo; a condição nunca concede escrita, aceite ou transferência, que usam a visibilidade padrão.
 */
export function visibility(p: Principal, alias: string, start: number, opts: { closedByActor?: boolean } = {}): { sql: string; params: unknown[] } {
  const ch = `$${start}::uuid[]`;
  const qs = `$${start + 1}::uuid[]`;
  const uid = `$${start + 2}::uuid`;
  const chx = `$${start + 3}::boolean`;
  const qx = `$${start + 4}::boolean`;
  const a = alias;
  const actor = opts.closedByActor ? ` OR (${a}.status = 'encerrada' AND ${a}.queue_closed_by_user_id = ${uid})` : '';
  return {
    sql: `((${chx} OR ${a}.channel_id = ANY(${ch})) AND (${qx} OR ${a}.queue_id = ANY(${qs})) AND (${levelSql(p.conversationView, a, uid)}${actor})
      AND NOT EXISTS (SELECT 1 FROM public.conversation_hidden h WHERE h.conversation_id = ${a}.id AND h.user_id = ${uid}))`,
    params: [p.channelIds, p.queueIds, p.userId, p.permissions.has('channels.view_all'), p.permissions.has('queues.view_all')],
  };
}

/** CONV-39 / MK-29: os quatro motivos de encerramento na Entrada (UMOTE da referência). Código estável; rótulo fixo. */
export const QUEUE_CLOSE_REASONS = [
  { code: 'spam', label: 'Spam' },
  { code: 'contato_engano', label: 'Contato por engano' },
  { code: 'mensagem_duplicada', label: 'Mensagem duplicada' },
  { code: 'resolvido_outro_canal', label: 'Resolvido em outro canal' },
] as const;
const QUEUE_CLOSE_REASON_BY_CODE = new Map<string, { code: string; label: string }>(QUEUE_CLOSE_REASONS.map((r) => [r.code, r]));

function levelSql(view: ConversationView, a: string, uid: string): string {
  // CONV-12: pendência "Do agente" é só do remetente (assigned_user_id, em qualquer visão exceto 'none');
  // pendência "Pública" segue a visibilidade de fila (scope/group/all). Ambas respeitam canal, fila e tenant (fora daqui).
  const outroAgente = `(${a}.status = 'pendente' AND ${a}.pending_visibility = 'agente' AND ${a}.assigned_user_id IS DISTINCT FROM ${uid})`;
  const pendPublica = `(${a}.status = 'pendente' AND ${a}.pending_visibility = 'publica')`;
  switch (view) {
    case 'all':
      return `NOT ${outroAgente}`;
    case 'scope':
      return `((${a}.status = 'fila' OR ${a}.assigned_user_id = ${uid} OR ${pendPublica}) AND NOT ${outroAgente})`;
    case 'group':
      return `((${a}.status = 'fila' OR ${a}.assigned_user_id = ${uid} OR ${pendPublica} OR ${a}.assigned_user_id IN (
        SELECT gm2.user_id FROM public.group_members gm1
        JOIN public.access_groups g ON g.id = gm1.group_id AND g.is_equipe AND g.active
        JOIN public.group_members gm2 ON gm2.group_id = gm1.group_id
        WHERE gm1.user_id = ${uid})) AND NOT ${outroAgente})`;
    case 'mine':
      return `${a}.assigned_user_id = ${uid}`;
    default:
      return 'FALSE';
  }
}

/**
 * Logs da API: só método, padrão de rota, status e tipo de erro. Os serializadores abaixo substituem o
 * padrão do Fastify (que inclui URL com query string e stack) e a redação remove qualquer campo de
 * requisição ou erro que um serializador futuro venha a expor.
 */
const LOG_SERIALIZERS = {
  req: (req: { method?: string; routeOptions?: { url?: string } }) => ({
    method: req.method,
    route: req.routeOptions?.url ?? 'unmatched',
  }),
  res: (res: { statusCode?: number }) => ({ statusCode: res.statusCode }),
  // message e stack existem só para satisfazer o tipo do Fastify; saem como marcador fixo, nunca o conteúdo.
  err: (err: { name?: string; code?: string; statusCode?: number }) => ({
    type: err.name ?? 'Error',
    message: '[redigida]',
    stack: '[redigida]',
    code: err.code,
    statusCode: err.statusCode,
  }),
};

const LOG_REDACT = {
  paths: [
    'req.headers', 'req.query', 'req.body', 'req.url', 'req.remoteAddress',
    'headers', 'query', 'body', 'url', 'cookie', 'authorization', 'password', 'email', 'cpf', 'phone',
    'err.stack', 'err.message', 'stack',
  ],
  remove: true,
};

/** Conta retornada por auth_find_user (senha só para verificação, nunca em log ou resposta). */
interface LoginAccount {
  org_id: string; org_name: string; org_type: string; user_id: string; user_name: string;
  user_role: string; user_status: string; password_hash: string; credential_version: number;
}

/**
 * Resposta genérica de limite: a mesma para chave ocupada, chave bloqueada e vaga de processo esgotada.
 * Retry-After é o tempo até a próxima tentativa possível para esta chave, em segundos inteiros (mínimo 1).
 */
function tooManyAttempts(reply: FastifyReply, retryAfterMs: number) {
  return reply
    .code(429)
    .header('retry-after', String(Math.max(1, Math.ceil(retryAfterMs / 1000))))
    .send({ error: { code: 'too_many_attempts', message: 'Muitas tentativas. Aguarde antes de tentar novamente.' } });
}

/** Saturação de chaves ou falha de armazenamento do limite: 503 genérico, sem detalhe de causa. */
function loginStorageUnavailable(): HttpError {
  return new HttpError(503, 'unavailable', 'Serviço indisponível');
}

/**
 * Prazo da sonda de readiness. Fica abaixo do `proxy_read_timeout` do nginx (15 s), para que o
 * proxy receba 503 em vez de 504 quando o banco trava ou não responde.
 */
export const READINESS_TIMEOUT_MS = 3_000;

/**
 * Sonda de readiness: confere se o banco responde e se o schema é o esperado. Lança erro em qualquer
 * falha (conexão, consulta, prazo ou schema divergente); o chamador converte em 503 genérico.
 * Se o prazo vence com a conexão ou a consulta presas, o cliente é destruído (não devolvido ao pool),
 * para que consultas de readiness repetidas não esgotem as vagas do pool da aplicação.
 */
export async function checkReadiness(pool: pg.Pool, latestMigration: string): Promise<void> {
  let client: pg.PoolClient | undefined;
  let abandoned = false;
  let timer: NodeJS.Timeout | undefined;
  const probe = (async () => {
    const c = await pool.connect();
    if (abandoned) {
      c.release(true);
      return;
    }
    client = c;
    const r = await c.query<{ version: string }>('SELECT version FROM public.schema_migrations ORDER BY version DESC LIMIT 1');
    client = undefined;
    c.release();
    if (r.rows[0]?.version !== latestMigration) throw new Error('schema');
  })();
  // Resposta tardia (ou erro após o prazo) não pode virar rejeição não tratada.
  probe.catch(() => undefined);
  const deadline = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error('readiness_timeout')), READINESS_TIMEOUT_MS);
  });
  try {
    await Promise.race([probe, deadline]);
  } catch (err) {
    abandoned = true;
    client?.release(true);
    client = undefined;
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Monta a aplicação. `logStream` é opcional: sem ele, os logs vão para a saída padrão do processo
 * (comportamento de produção); os testes passam um destino próprio para inspecionar o conteúdo.
 */
export function buildApp(
  cfg: AppConfig,
  pool: pg.Pool,
  latestMigration: string,
  dummyHash: string,
  logStream?: NodeJS.WritableStream,
): FastifyInstance {
  const app = Fastify({
    logger: { level: 'info', serializers: LOG_SERIALIZERS, redact: LOG_REDACT, ...(logStream ? { stream: logStream } : {}) },
    // Desliga as linhas automáticas do Fastify (que incluem URL com query); a linha 'request' abaixo é a única por requisição.
    logController: new LogController({ disableRequestLogging: true }),
    bodyLimit: 16 * 1024,
    trustProxy: false,
  });
  app.addContentTypeParser('application/octet-stream', { parseAs: 'buffer', bodyLimit: 20 * 1024 * 1024 }, (_req, body, done) => done(null, body));
  const throttle = new LoginThrottleStore(pool, cfg.loginThrottleKey);
  const stopLoginSweeper = throttle.startSweeper(() => app.log.warn({ event: 'login_throttle_sweep_error' }, 'varredura do limite de login falhou'));
  const contactStatusScheduler = createContactStatusScheduler(pool);
  const activityReminderScheduler = createActivityReminderScheduler(pool);
  app.addHook('onClose', async () => { stopLoginSweeper(); contactStatusScheduler.close(); activityReminderScheduler.close(); });
  // Qualquer erro do armazenamento do limite vira 503 sem causa, sem identificador e sem log de conteúdo.
  const guardLoginStorage = async <T,>(fn: () => Promise<T>): Promise<T> => {
    try {
      return await fn();
    } catch {
      app.log.error({ event: 'login_throttle_unavailable' }, 'limite de login indisponível');
      throw loginStorageUnavailable();
    }
  };
  registerCompanyQuickReplyRoutes(app, { pool, requireAuth, need, visibility });


  // Log mínimo: método, padrão de rota e status. Sem query string, cabeçalhos, cookies ou corpo.
  app.addHook('onResponse', async (req, reply) => {
    if (req.url.startsWith('/api/health')) return;
    app.log.info({ method: req.method, route: req.routeOptions.url ?? 'unmatched', status: reply.statusCode }, 'request');
  });

  app.addHook('onRequest', async (req, reply) => {
    if (!req.url.startsWith('/api/')) return;
    if (req.method === 'GET' || req.method === 'HEAD') return;
    const originError = checkMutationOrigin(req.headers, cfg.publicOrigin);
    if (originError) return reply.code(403).send({ error: { code: 'origin_denied', message: 'Origem não permitida' } });
    const ct = req.headers['content-type'] ?? '';
    const hasBody = Number(req.headers['content-length'] ?? 0) > 0 || req.headers['transfer-encoding'] !== undefined;
    const fileUpload = req.method === 'POST' && /^\/api\/products\/[0-9a-f-]{36}\/files$/.test(req.url) && ct.toLowerCase() === 'application/octet-stream';
    if (!(req.method === 'DELETE' && !hasBody) && !ct.toLowerCase().startsWith('application/json') && !fileUpload) {
      return reply.code(415).send({ error: { code: 'unsupported_media_type', message: 'Use application/json' } });
    }
  });

  app.setErrorHandler((err: Error & { statusCode?: number; validation?: unknown }, req, reply) => {
    if (err instanceof HttpError) {
      if (req.clearSessionCookie) reply.header('set-cookie', sessionCookie('', 0, cfg.cookieSecure));
      return reply.code(err.status).send({ error: { code: err.code, message: err.message, ...(err.details ? { details: err.details } : {}) } });
    }
    if (err.validation || err.statusCode === 400) {
      return reply.code(400).send({ error: { code: 'validation_error', message: 'Requisição inválida' } });
    }
    if (err.statusCode === 413) {
      return reply.code(413).send({ error: { code: 'validation_error', message: 'Corpo muito grande' } });
    }
    // Sem stack, mensagem, SQL, corpo ou cookies. O código curto de classe ajuda a
    // separar falha de banco/rede de erro interno sem registrar valores sensíveis.
    const errCode = (err as Error & { code?: unknown }).code;
    const errConstraint = (err as Error & { constraint?: unknown }).constraint;
    app.log.error({
      route: req.routeOptions.url,
      errName: err.name,
      ...(typeof errCode === 'string' && /^[A-Z0-9]{2,10}$/.test(errCode) ? { errCode } : {}),
      ...(typeof errConstraint === 'string' && /^[A-Za-z0-9_]{1,100}$/.test(errConstraint) ? { errConstraint } : {}),
    }, 'internal_error');
    return reply.code(500).send({ error: { code: 'internal_error', message: 'Erro interno' } });
  });

  /** Acesso recalculado a cada requisição: alteração de perfil, escopo ou status vale na próxima chamada. */
  async function loadPrincipal(orgId: string, userId: string, sessionId: string): Promise<Principal> {
    return withTenant(pool, orgId, async (c) => {
      const acc = await loadUserAccess(c, userId);
      const org = (await c.query<{ name: string; slug: string; org_type: string }>(
        'SELECT name, slug, org_type FROM public.organizations WHERE id = $1', [orgId])).rows[0];
      if (!acc || !acc.userActive || !org) throw new HttpError(401, 'unauthenticated', 'Sessão inválida');
      return {
        sessionId, orgId, orgName: org.name, orgSlug: org.slug, orgType: org.org_type,
        userId, userName: acc.name,
        profile: { id: acc.profileId, name: acc.profileName, isMaster: acc.isMaster },
        conversationView: acc.conversationView,
        permissions: acc.permissions,
        channelIds: acc.channels.map((x) => x.id),
        queueIds: acc.queues.map((x) => x.id),
        scope: {
          channels: acc.channels.map((x) => ({ id: x.id, name: x.name })),
          queues: acc.queues.map((x) => ({ id: x.id, name: x.name, channelId: x.channelId })),
        },
      };
    });
  }

  async function requireAuth(req: FastifyRequest): Promise<Principal> {
    const token = readCookie(req.headers.cookie, SESSION_COOKIE);
    if (!token) throw new HttpError(401, 'unauthenticated', 'Sessão necessária');
    let p: Principal;
    try {
      const s = (await pool.query<{ session_id: string; org_id: string; user_id: string }>(
        'SELECT session_id, org_id, user_id FROM public.session_resolve($1)', [hashToken(token)],
      )).rows[0];
      if (!s) throw new HttpError(401, 'unauthenticated', 'Sessão inválida ou expirada');
      p = await loadPrincipal(s.org_id, s.user_id, s.session_id);
    } catch (err) {
      // Cookie apresentado que não autentica (malformado, expirado, revogado ou de usuário inativo): a resposta 401 o remove.
      if (err instanceof HttpError && err.status === 401) req.clearSessionCookie = true;
      throw err;
    }
    await contactStatusScheduler.ensureOrganization(p.orgId);
    await activityReminderScheduler.ensureOrganization(p.orgId);
    req.principal = p;
    return p;
  }

  function need(p: Principal, perm: Permission): void {
    if (!p.permissions.has(perm)) throw new HttpError(403, 'forbidden', 'Permissão insuficiente');
  }

  registerContactQualificationRoutes(app, { pool, requireAuth, need });
  registerContactStatusAutomationRoutes(app, { pool, requireAuth, need, scheduler: contactStatusScheduler });
  registerActivityReminderRoutes(app, { pool, requireAuth, need, scheduler: activityReminderScheduler });
  registerPersonalQuickReplyRoutes(app, { pool, requireAuth, need });

  registerCompanyRoutes(app, { pool, requireAuth, need });
  registerContactCompanyRoutes(app, { pool, requireAuth, need });
  registerChannelRoutes(app, { pool, requireAuth, need });
  registerTagRoutes(app, { pool, requireAuth, need });
  registerActivityTypeRoutes(app, { pool, requireAuth, need });
  registerContactActivityRoutes(app, { pool, requireAuth, need });
  registerContactTimelineRoutes(app, { pool, requireAuth, need, visibility });
  registerContactTagRoutes(app, { pool, requireAuth, need });
  registerProductRoutes(app, { pool, requireAuth, need, storageDir: cfg.productFilesDir ?? '/var/lib/doctorsale/product-files' });
  registerDspLstRoutes(app, { pool, requireAuth, need });
  registerInternalChatRoutes(app, { pool, requireAuth, need });
  registerConvPendingRoutes(app, { pool, requireAuth, need });
  registerEmailQueueRoutes(app, { pool, requireAuth, need });
  registerFlowRoutes(app, { pool, requireAuth, need, visibility });
  registerDashboardRoutes(app, { pool, requireAuth, need, visibility });

  // ---------- Saúde ----------
  app.get('/api/health/live', async () => ({ status: 'ok' }));

  app.get('/api/health/ready', async (_req, reply) => {
    try {
      await checkReadiness(pool, latestMigration);
      return { status: 'ready', schema: latestMigration };
    } catch {
      return reply.code(503).send({ error: { code: 'unavailable', message: 'Serviço indisponível' } });
    }
  });

  // ---------- Autenticação ----------
  app.post('/api/auth/login', async (req, reply) => {
    const b = (req.body ?? {}) as Record<string, unknown>;
    const orgSlug = text(b, 'orgSlug', 3, 40) ?? '';
    const emailRaw = text(b, 'email', 3, 254) ?? '';
    const password = secretText(b, 'password', 1, 200) ?? '';
    if (!/^[a-z0-9-]{3,40}$/.test(orgSlug)) bad('Código da organização inválido');
    if (!throttle.ready) throw loginStorageUnavailable();
    const email = normalizeEmail(emailRaw);
    const digest = throttle.digest(orgSlug, email);

    // K verificações por processo. Sem vaga: recusa genérica sem consultar o banco e sem contar falha.
    const releaseSlot = throttle.tryAcquireSlot();
    if (!releaseSlot) return tooManyAttempts(reply, 1000);

    const attemptId = randomUUID();
    let startedAt = '';
    let stopRenewal: () => void = () => undefined;
    let renewalLost = false;
    let candidate: LoginAccount | undefined;
    let accepted: LoginAccount | undefined;
    try {
      // Reserva antes de qualquer consulta de conta. Falha de armazenamento: 503, sem lookup, scrypt ou sessão.
      const settings = await guardLoginStorage(() => throttle.settings());
      const reservation: LoginReservation = await guardLoginStorage(() => throttle.reserve(digest, attemptId));
      if (reservation.outcome === 'saturated') throw loginStorageUnavailable();
      if (reservation.outcome === 'busy' || reservation.outcome === 'blocked') {
        return tooManyAttempts(reply, reservation.retryAfterMs);
      }
      startedAt = reservation.startedAt;
      stopRenewal = throttle.startRenewal(digest, attemptId, settings.renewMs, () => {
        renewalLost = true;
        app.log.warn({ event: 'login_throttle_renew_error' }, 'renovação do limite de login falhou');
      });

      candidate = (await pool.query<LoginAccount>('SELECT * FROM public.auth_find_user($1, $2)', [orgSlug, email])).rows[0];
      const ok = candidate
        ? await verifyPassword(password, candidate.password_hash)
        : (await verifyPassword(password, dummyHash), false);
      // A renovação perdida torna impossível provar exclusividade durante a verificação; não autentica.
      if (renewalLost) throw loginStorageUnavailable();
      if (!candidate || !ok || candidate.user_status !== 'ativo') {
        // Falha confirmada só é registrada depois do resultado da senha. Erro de infraestrutura antes disso não conta.
        await guardLoginStorage(() => throttle.fail(digest, attemptId));
        // Falha de conta conhecida é auditada com organização. Slug ou usuário inexistente não gera linha:
        // a auditoria exige organização e a consulta de login não a revela para contas inexistentes.
        if (candidate) {
          await audit(pool, { orgId: candidate.org_id, actorId: candidate.user_id, action: 'login_fail', objectType: 'user', objectId: candidate.user_id });
        }
        throw new HttpError(401, 'invalid_credentials', 'Dados de acesso inválidos');
      }
      await guardLoginStorage(() => throttle.clear(digest, attemptId, startedAt));
      accepted = candidate;
    } finally {
      stopRenewal();
      releaseSlot();
    }
    if (!accepted) throw new HttpError(401, 'invalid_credentials', 'Dados de acesso inválidos');
    const found = accepted;

    const token = newSessionToken();
    const ttlSeconds = cfg.sessionTtlHours * 3600;
    const replacementPasswordHash = needsPasswordRehash(found.password_hash) ? await hashPassword(password) : null;
    const sessionCreated = await withTenant(pool, found.org_id, async (c) => {
      const created = await c.query<{ created: boolean }>(
        `SELECT public.session_create_if_current($1, $2, $3, $4, $5, $6) AS created`,
        [found.org_id, found.user_id, found.credential_version, hashToken(token), ttlSeconds, replacementPasswordHash],
      );
      if (!created.rows[0]?.created) return false;
      await c.query(
        `INSERT INTO public.agent_presence (organization_id,user_id,availability)
         VALUES ($1,$2,'available')
         ON CONFLICT (organization_id,user_id) DO UPDATE
           SET availability='available',pause_reason=NULL,pause_started_at=NULL,updated_at=now()`,
        [found.org_id, found.user_id],
      );
      return true;
    });
    if (!sessionCreated) {
      await audit(pool, { orgId: found.org_id, actorId: found.user_id, action: 'login_fail', objectType: 'user', objectId: found.user_id });
      throw new HttpError(401, 'invalid_credentials', 'Dados de acesso inválidos');
    }
    await audit(pool, { orgId: found.org_id, actorId: found.user_id, action: 'login_ok', objectType: 'user', objectId: found.user_id });
    reply.header('set-cookie', sessionCookie(token, ttlSeconds, cfg.cookieSecure));
    const p = await loadPrincipal(found.org_id, found.user_id, '');
    await contactStatusScheduler.ensureOrganization(p.orgId);
    await activityReminderScheduler.ensureOrganization(p.orgId);
    return me(p);
  });

  // CONV-01: com conversas em atendimento atribuídas ao ator, o destino precisa ser escolhido explicitamente.
  // Sem escolha: 409 recuperável (logout_disposition_required), sessão mantida, nada gravado. Contagem feita no servidor.
  // 'manter' revoga a sessão e preserva atribuições. 'devolver_fila' revoga e, na mesma transação, põe as conversas
  // em fila (queue_id preservado, responsável limpo) com auditoria por conversa. "Enviar para pendentes" não é aceito (CONV-12).
  // Tudo ocorre sob lock por usuário e com a sessão revalidada: logouts concorrentes não geram estados contraditórios.
  // Sessões adicionais do mesmo usuário continuam ativas; a presença só vai a offline quando não resta nenhuma (regra anterior).
  app.post('/api/auth/logout', async (req, reply) => {
    const p = await requireAuth(req);
    const b = (req.body ?? {}) as Record<string, unknown>;
    if (b.disposition !== undefined && b.disposition !== 'manter' && b.disposition !== 'devolver_fila') {
      throw new HttpError(400, 'validation_error', 'Destino inválido para as conversas abertas');
    }
    const disposition = b.disposition as 'manter' | 'devolver_fila' | undefined;
    const token = hashToken(readCookie(req.headers.cookie, SESSION_COOKIE) ?? '');
    await withTenant(pool, p.orgId, async (c) => {
      await c.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`logout:${p.userId}`]);
      const valid = (await c.query<{ session_id: string }>('SELECT session_id FROM public.session_resolve($1)', [token])).rows[0];
      if (!valid || valid.session_id !== p.sessionId) throw new HttpError(401, 'unauthenticated', 'Sessão inválida ou expirada');
      const open = (await c.query<{ id: string }>(
        `SELECT id FROM public.conversations
          WHERE organization_id = $1 AND assigned_user_id = $2 AND status = 'em_atendimento'
          ORDER BY id FOR UPDATE`,
        [p.orgId, p.userId])).rows;
      if (open.length > 0 && disposition === undefined) {
        const others = (await c.query<{ n: number }>(
          'SELECT count(*)::int AS n FROM public.sessions WHERE user_id=$1 AND revoked_at IS NULL AND expires_at>now()',
          [p.userId])).rows[0].n - 1;
        throw new HttpError(409, 'logout_disposition_required', 'Escolha o destino das conversas abertas antes de sair.', {
          openConversations: open.length, options: ['manter', 'devolver_fila'], otherActiveSessions: others,
        });
      }
      if (open.length > 0 && disposition === 'devolver_fila') {
        await c.query(
          `UPDATE public.conversations SET status = 'fila', assigned_user_id = NULL, updated_at = now(), version = version + 1
            WHERE organization_id = $1 AND id = ANY($2::uuid[]) AND status = 'em_atendimento' AND assigned_user_id = $3`,
          [p.orgId, open.map((r) => r.id), p.userId]);
        for (const r of open) {
          // Linha do tempo: um evento por conversa, mesma transação. Rótulo genérico, sem conteúdo pessoal (0053).
          await c.query(
            `INSERT INTO public.conversation_events (organization_id, conversation_id, kind, actor_user_id, label)
             VALUES ($1, $2, 'logout_returned_to_queue', $3, 'Devolvida à fila ao sair')`,
            [p.orgId, r.id, p.userId]);
          await audit(c, { orgId: p.orgId, actorId: p.userId, action: 'conversation_returned_to_queue', objectType: 'conversation', objectId: r.id,
            detail: { reason: 'logout_devolver_fila' } });
        }
      }
      await c.query('SELECT public.session_revoke($1)', [token]);
      const active = (await c.query(
        'SELECT count(*)::int AS n FROM public.sessions WHERE user_id=$1 AND revoked_at IS NULL AND expires_at>now()',
        [p.userId],
      )).rows[0].n;
      if (active === 0) {
        await c.query(
          `UPDATE public.agent_presence SET availability='offline',pause_reason=NULL,pause_started_at=NULL,updated_at=now()
            WHERE organization_id=$1 AND user_id=$2`, [p.orgId, p.userId]);
      }
      await audit(c, { orgId: p.orgId, actorId: p.userId, action: 'logout', objectType: 'user', objectId: p.userId,
        detail: { reason: disposition ? `logout_${disposition}` : 'logout_sem_conversas', count: open.length } });
    });
    reply.header('set-cookie', sessionCookie('', 0, cfg.cookieSecure));
    return reply.code(204).send();
  });

  app.get('/api/me', async (req) => me(await requireAuth(req)));

  app.get('/api/me/presence', async (req) => {
    const p = await requireAuth(req);
    need(p, 'conv.message');
    return withTenant(pool, p.orgId, async (c) => {
      const state = (await c.query(
        'SELECT availability,pause_reason,pause_started_at,last_received_at FROM public.agent_presence WHERE user_id=$1',
        [p.userId],
      )).rows[0];
      return state ?? { availability: 'offline', pause_reason: null, pause_started_at: null, last_received_at: null };
    });
  });

  app.put('/api/me/presence', async (req) => {
    const p = await requireAuth(req);
    need(p, 'conv.message');
    const b = (req.body ?? {}) as Record<string, unknown>;
    if (b.availability !== 'available' && b.availability !== 'paused') bad('Status inválido');
    const reason = b.availability === 'paused' ? text(b, 'pauseReason', 3, 80) ?? '' : null;
    return withTenant(pool, p.orgId, async (c) => {
      const row = (await c.query(
        `INSERT INTO public.agent_presence (organization_id,user_id,availability,pause_reason,pause_started_at)
         VALUES ($1,$2,$3,$4,CASE WHEN $3='paused' THEN now() ELSE NULL END)
         ON CONFLICT (organization_id,user_id) DO UPDATE
           SET availability=EXCLUDED.availability,pause_reason=EXCLUDED.pause_reason,
               pause_started_at=EXCLUDED.pause_started_at,updated_at=now()
         RETURNING availability,pause_reason,pause_started_at,last_received_at`,
        [p.orgId, p.userId, b.availability, reason],
      )).rows[0];
      await audit(c, { orgId: p.orgId, actorId: p.userId, action: 'agent_presence_changed', objectType: 'user', objectId: p.userId,
        detail: { status: String(b.availability) } });
      return row;
    });
  });

  function me(p: Principal) {
    return {
      user: { id: p.userId, name: p.userName, profile: p.profile },
      org: { id: p.orgId, name: p.orgName, slug: p.orgSlug, orgType: p.orgType },
      conversationView: p.conversationView,
      permissions: [...p.permissions].sort(),
      features: { simulatedChannel: cfg.simulatedChannel },
      scope: p.scope,
    };
  }

  app.get('/api/close-reasons', async (req) => {
    const p = await requireAuth(req);
    const rows = await withTenant(pool, p.orgId, async (c) => (await c.query<{ id: string; name: string }>(
      'SELECT id, name FROM public.close_reasons WHERE active ORDER BY name')).rows);
    return { items: rows };
  });

  // ---------- Conversas ----------
  const VIEWS: Record<string, string> = {
    entrada: "c.status = 'fila'",
    minhas: "c.status = 'em_atendimento'",
    encerrados: "c.status = 'encerrada'",
  };

  app.get('/api/conversations', async (req) => {
    const p = await requireAuth(req);
    need(p, 'conv.view');
    const view = String((req.query as Record<string, unknown>).view ?? 'entrada');
    const extra = VIEWS[view];
    if (!extra) bad('Visão inválida');
    const vis = visibility(p, 'c', 1, { closedByActor: true });
    const minhas = view === 'minhas' ? ' AND c.assigned_user_id = $3::uuid' : '';
    const rows = await withTenant(pool, p.orgId, async (c) => (await c.query(
      `SELECT c.id, c.status, c.version, c.opened_at, c.accepted_at, c.closed_at, c.updated_at, c.queue_close_reason,
              q.id AS queue_id, q.name AS queue_name, ct.id AS contact_id, ct.full_name AS contact_name,
              ct.phone_digits, u.full_name AS assigned_name
       FROM public.conversations c
       JOIN public.queues q ON q.id = c.queue_id
       JOIN public.contacts ct ON ct.id = c.contact_id
       LEFT JOIN public.users u ON u.id = c.assigned_user_id
       WHERE ${vis.sql} AND ${extra}${minhas}
       ORDER BY c.updated_at DESC LIMIT 100`, vis.params)).rows);
    return { items: rows.map(listItem) };
  });

  function listItem(r: Record<string, unknown>) {
    return {
      id: r.id, status: r.status, version: r.version, openedAt: r.opened_at, acceptedAt: r.accepted_at,
      closedAt: r.closed_at, updatedAt: r.updated_at,
      queue: { id: r.queue_id, name: r.queue_name },
      contact: { id: r.contact_id, name: r.contact_name, phoneMasked: maskPhone(String(r.phone_digits)) },
      assignedTo: r.assigned_name ?? null,
      queueCloseReason: queueCloseReasonView(r.queue_close_reason),
    };
  }

  function queueCloseReasonView(code: unknown): { code: string; label: string } | null {
    if (typeof code !== 'string') return null;
    const r = QUEUE_CLOSE_REASON_BY_CODE.get(code);
    return r ? { code: r.code, label: r.label } : null;
  }

  // Colunas e junções das mensagens do detalhe (usadas pelo conjunto padrão e pela janela CONV-37 G1).
  const MESSAGE_SELECT = `SELECT m.id, m.direction, m.body, m.created_at, m.delivery_status, m.sent_at, m.delivered_at, m.read_at, m.failed_at, u.full_name AS author_name,
                qm.id AS quoted_id, qm.direction AS quoted_direction, qm.body AS quoted_body,
                qu.full_name AS quoted_author_name
         FROM public.messages m LEFT JOIN public.users u ON u.id = m.author_user_id
         LEFT JOIN public.messages qm ON qm.id = m.reply_to_message_id AND qm.conversation_id = m.conversation_id
         LEFT JOIN public.users qu ON qu.id = qm.author_user_id`;

  app.get('/api/conversations/:id', async (req) => {
    const p = await requireAuth(req);
    need(p, 'conv.view');
    const id = uuidParam((req.params as Record<string, string>).id);
    // CONV-37 G1: query opcional aroundMessageId. Ausente = conjunto padrão; repetida/colchetes = 400; id mal formado
    // ou inexistente, de outra conversa ou não visível = o mesmo 404 genérico (sem revelar existência).
    const rawAround = (req.query as Record<string, unknown>).aroundMessageId;
    if (rawAround !== undefined && typeof rawAround !== 'string') bad('Parâmetro inválido (aroundMessageId)');
    const aroundId = typeof rawAround === 'string' ? uuidParamOrNull(rawAround) : null;
    if (rawAround !== undefined && aroundId === null) throw new HttpError(404, 'not_found', 'Recurso não encontrado');
    const vis = visibility(p, 'c', 2, { closedByActor: true });
    return withTenant(pool, p.orgId, async (c) => {
      const row = (await c.query(
        `SELECT c.id, c.status, c.version, c.opened_at, c.accepted_at, c.closed_at, c.assigned_user_id, c.queue_close_reason,
                c.origin_flow_id,
                q.id AS queue_id, q.name AS queue_name, ch.id AS channel_id, ch.name AS channel_name,
                ct.id AS contact_id, ct.full_name AS contact_name, ct.phone_digits,
                u.full_name AS assigned_name, cr.id AS reason_id, cr.name AS reason_name
         FROM public.conversations c
         JOIN public.queues q ON q.id = c.queue_id
         JOIN public.channels ch ON ch.id = c.channel_id
         JOIN public.contacts ct ON ct.id = c.contact_id
         LEFT JOIN public.users u ON u.id = c.assigned_user_id
         LEFT JOIN public.close_reasons cr ON cr.id = c.close_reason_id
         WHERE c.id = $1 AND ${vis.sql}`, [id, ...vis.params])).rows[0];
      if (!row) throw new HttpError(404, 'not_found', 'Recurso não encontrado');
      let messages: Record<string, unknown>[];
      if (aroundId === null) {
        messages = (await c.query(
          `${MESSAGE_SELECT} WHERE m.conversation_id = $1 ORDER BY m.created_at ASC LIMIT 200`, [id])).rows;
      } else {
        // Janela: 100 anteriores, o alvo e até 99 posteriores, sempre na mesma conversa (o alvo é conferido aqui).
        const target = (await c.query(`${MESSAGE_SELECT} WHERE m.conversation_id = $1 AND m.id = $2`, [id, aroundId])).rows[0];
        if (!target) throw new HttpError(404, 'not_found', 'Recurso não encontrado');
        const before = (await c.query(
          `${MESSAGE_SELECT} WHERE m.conversation_id = $1 AND (m.created_at, m.id) < (SELECT created_at, id FROM public.messages WHERE id = $2)
           ORDER BY m.created_at DESC, m.id DESC LIMIT 100`, [id, aroundId])).rows.reverse();
        const after = (await c.query(
          `${MESSAGE_SELECT} WHERE m.conversation_id = $1 AND (m.created_at, m.id) > (SELECT created_at, id FROM public.messages WHERE id = $2)
           ORDER BY m.created_at ASC, m.id ASC LIMIT 99`, [id, aroundId])).rows;
        messages = [...before, target, ...after];
      }
      const req2 = (await c.query('SELECT 1 FROM public.requisitions WHERE conversation_id = $1', [id])).rowCount;
      return {
        id: row.id, status: row.status, version: row.version,
        openedAt: row.opened_at, acceptedAt: row.accepted_at, closedAt: row.closed_at,
        queue: { id: row.queue_id, name: row.queue_name },
        channel: { id: row.channel_id, name: row.channel_name },
        contact: { id: row.contact_id, name: row.contact_name, phoneMasked: maskPhone(String(row.phone_digits)) },
        assignedTo: row.assigned_name ?? null,
        assignedToMe: row.assigned_user_id === p.userId,
        closeReason: row.reason_id ? { id: row.reason_id, name: row.reason_name } : null,
        queueCloseReason: queueCloseReasonView(row.queue_close_reason),
        messages: messages.map((m) => ({
          id: m.id, direction: m.direction, body: m.body, authorName: m.author_name ?? null, createdAt: m.created_at,
          replyTo: m.quoted_id ? { id: m.quoted_id, direction: m.quoted_direction, body: m.quoted_body, authorName: m.quoted_author_name ?? null } : null,
          ...(m.direction === 'saida' ? { deliveryStatus: m.delivery_status, deliveryTimes: { sentAt: m.sent_at, deliveredAt: m.delivered_at, readAt: m.read_at, failedAt: m.failed_at } } : {}),
        })),
        requisitionExists: Boolean(req2),
        // FLW-12: origem do flow (título somente com flow.view e flow visível ao ator).
        origin: await conversationOriginView(c, p, row.origin_flow_id ?? null),
        // CONV-12: bloco da pendência (null fora de pendentes). A observação aparece só a quem já vê a conversa.
        pendency: await pendencyView(c, id),
      };
    });
  });

  app.post('/api/conversations/:id/accept', async (req) => {
    const p = await requireAuth(req);
    need(p, 'conv.accept');
    const id = uuidParam((req.params as Record<string, string>).id);
    const vis = visibility(p, 'c', 2);
    return withTenant(pool, p.orgId, async (c) => {
      const upd = await c.query<{ id: string; version: number }>(
        `UPDATE public.conversations c
         SET status = 'em_atendimento', assigned_user_id = $${vis.params.length + 2}::uuid,
             accepted_at = now(), updated_at = now(), version = c.version + 1
         WHERE c.id = $1 AND c.status = 'fila' AND ${vis.sql}
         RETURNING c.id, c.version`,
        [id, ...vis.params, p.userId],
      );
      if (upd.rowCount === 0) {
        const exists = await c.query('SELECT 1 FROM public.conversations c WHERE c.id = $1 AND ' + vis.sql, [id, ...vis.params]);
        if (!exists.rowCount) throw new HttpError(404, 'not_found', 'Recurso não encontrado');
        throw new HttpError(409, 'conversation_not_available', 'Conversa já foi aceita ou não está na fila');
      }
      await c.query(
        `INSERT INTO public.conversation_events (organization_id, conversation_id, kind, actor_user_id, label)
         VALUES ($1, $2, 'aceita', $3, 'Conversa aceita')`, [p.orgId, id, p.userId]);
      await audit(c, { orgId: p.orgId, actorId: p.userId, action: 'conversation_accepted', objectType: 'conversation', objectId: id });
      return { id, status: 'em_atendimento', version: upd.rows[0].version, assignedToMe: true };
    });
  });

  async function appendMessage(p: Principal, id: string, body: string, direction: 'entrada' | 'saida', replyToMessageId: string | null = null): Promise<Record<string, unknown>> {
    const vis = visibility(p, 'c', 2);
    return withTenant(pool, p.orgId, async (c) => {
      const row = (await c.query<{ status: string; assigned_user_id: string | null }>(
        `SELECT c.status, c.assigned_user_id FROM public.conversations c WHERE c.id = $1 AND ${vis.sql} FOR UPDATE`,
        [id, ...vis.params])).rows[0];
      if (!row) {
        // Contrato §7: entrada em pendência "Do agente" de outro responde 409 a quem tem canal, fila e visão; demais casos seguem 404.
        if (direction === 'entrada' && p.conversationView !== 'none') {
          const privada = await c.query(
            `SELECT 1 FROM public.conversations c
             WHERE c.id = $1 AND c.status = 'pendente' AND c.pending_visibility = 'agente' AND c.assigned_user_id IS DISTINCT FROM $2
               AND ($3::boolean OR c.channel_id = ANY($4::uuid[])) AND ($5::boolean OR c.queue_id = ANY($6::uuid[]))
               AND NOT EXISTS (SELECT 1 FROM public.conversation_hidden h WHERE h.conversation_id = c.id AND h.user_id = $2)
             FOR UPDATE`,
            [id, p.userId, p.permissions.has('channels.view_all'), p.channelIds, p.permissions.has('queues.view_all'), p.queueIds]);
          if (privada.rowCount) throw new HttpError(409, 'conversation_not_available', 'Conversa não está disponível para recebimento');
        }
        throw new HttpError(404, 'not_found', 'Recurso não encontrado');
      }
      // CONV-12: entrada em pendente é anexada sem mudar estado (contrato §7).
      if (direction === 'entrada') {
        // Entrada (simulada) em fila, em_atendimento ou pendente → permitida. Altera updated_at apenas.
        if (!['fila', 'em_atendimento', 'pendente'].includes(row.status)) {
          throw new HttpError(409, 'conversation_not_available', 'Conversa não está disponível para recebimento');
        }
      } else {
        // Saída exige atendimento e responsável é o ator.
        if (row.status !== 'em_atendimento' || row.assigned_user_id !== p.userId) {
          throw new HttpError(409, 'conversation_not_available', 'Aceite a conversa antes de responder');
        }
      }
      let replyTo: { id: string; direction: string; body: string; author_name: string | null } | null = null;
      if (replyToMessageId) {
        replyTo = (await c.query<{ id: string; direction: string; body: string; author_name: string | null }>(
          `SELECT m.id,m.direction,m.body,u.full_name AS author_name FROM public.messages m
           LEFT JOIN public.users u ON u.id=m.author_user_id WHERE m.id=$1 AND m.conversation_id=$2`, [replyToMessageId,id])).rows[0] ?? null;
        if (!replyTo) throw new HttpError(404, 'not_found', 'Mensagem citada não encontrada nesta conversa');
      }
      const msg = (await c.query(
        `INSERT INTO public.messages (organization_id, conversation_id, direction, author_user_id, body, reply_to_message_id, delivery_status, sent_at)
         VALUES ($1, $2, $3, $4, $5, $6, CASE WHEN $3 = 'saida' THEN 'sent' ELSE NULL END, CASE WHEN $3 = 'saida' THEN now() ELSE NULL END)
         RETURNING id, direction, body, created_at, delivery_status, sent_at, delivered_at, read_at, failed_at`,
        [p.orgId, id, direction, direction === 'saida' ? p.userId : null, body, replyToMessageId])).rows[0];
      await c.query(
        `INSERT INTO public.conversation_events (organization_id, conversation_id, kind, actor_user_id, label)
         VALUES ($1, $2, $3, $4, $5)`,
        [p.orgId, id, direction === 'saida' ? 'mensagem_saida' : 'mensagem_entrada', direction === 'saida' ? p.userId : null,
          direction === 'saida' ? 'Mensagem enviada' : 'Mensagem recebida'],
      );
      await c.query('UPDATE public.conversations SET updated_at = now() WHERE id = $1', [id]);
      await audit(c, { orgId: p.orgId, actorId: direction === 'saida' ? p.userId : null,
        action: direction === 'saida' ? 'message_sent' : 'inbound_received', objectType: 'conversation', objectId: id, detail: { count: 1 } });
      return { id: msg.id, direction: msg.direction, body: msg.body, createdAt: msg.created_at,
        // "simulado_local": o estado 'sent' existe só no simulador local; não houve entrega externa.
        ...(direction === 'saida' ? { deliveryStatus: msg.delivery_status, deliveryTimes: { sentAt: msg.sent_at, deliveredAt: msg.delivered_at, readAt: msg.read_at, failedAt: msg.failed_at }, channel: { mode: 'simulado_local', externalDelivery: false } } : {}),
        replyTo: replyTo ? { id: replyTo.id, direction: replyTo.direction, body: replyTo.body, authorName: replyTo.author_name } : null };
    });
  }

  app.post('/api/conversations/:id/messages', async (req, reply) => {
    const p = await requireAuth(req);
    need(p, 'conv.message');
    const id = uuidParam((req.params as Record<string, string>).id);
    const b=(req.body ?? {}) as Record<string, unknown>;
    const body = text(b, 'body', 1, 2000) ?? '';
    const replyToMessageId = b.replyToMessageId == null ? null : uuidParam(b.replyToMessageId);
    // Fail-closed: não há provedor de saída. A única confirmação possível é a simulação local em desenvolvimento;
    // qualquer outro caso recusa antes de gravar mensagem, evento, auditoria ou alterar a conversa.
    if (!(cfg.simulatedChannel && cfg.env === 'development')) {
      throw new HttpError(503, 'channel_not_configured', 'Canal de envio não configurado: nenhuma mensagem foi enviada nem registrada.');
    }
    return reply.code(201).send(await appendMessage(p, id, body, 'saida', replyToMessageId));
  });

  app.post('/api/conversations/:id/simulated-reply', async (req, reply) => {
    if (!cfg.simulatedChannel) throw new HttpError(404, 'not_found', 'Recurso não encontrado');
    const p = await requireAuth(req);
    need(p, 'conv.simulate');
    const id = uuidParam((req.params as Record<string, string>).id);
    const b=(req.body ?? {}) as Record<string, unknown>;
    const body = text(b, 'body', 1, 2000) ?? '';
    const replyToMessageId = b.replyToMessageId == null ? null : uuidParam(b.replyToMessageId);
    return reply.code(201).send(await appendMessage(p, id, body, 'entrada', replyToMessageId));
  });

  app.post('/api/conversations/:id/messages/:messageId/simulated-delivery', async (req) => {
    if (!cfg.simulatedChannel) throw new HttpError(404, 'not_found', 'Recurso não encontrado');
    const p = await requireAuth(req); need(p, 'conv.simulate');
    const id = uuidParam((req.params as Record<string, string>).id);
    const messageId = uuidParam((req.params as Record<string, string>).messageId);
    const status = (req.body as Record<string, unknown> | null)?.status;
    if (status !== 'delivered' && status !== 'read' && status !== 'failed') bad('Status de entrega inválido');
    const vis = visibility(p, 'c', 2);
    return withTenant(pool, p.orgId, async (c) => {
      const conv = (await c.query<{ status: string; assigned_user_id: string | null }>(
        `SELECT c.status,c.assigned_user_id FROM public.conversations c WHERE c.id=$1 AND ${vis.sql} FOR UPDATE`, [id, ...vis.params])).rows[0];
      if (!conv) throw new HttpError(404, 'not_found', 'Conversa não encontrada');
      if (conv.status !== 'em_atendimento' || conv.assigned_user_id !== p.userId) throw new HttpError(409, 'conversation_not_available', 'Conversa não está atribuída a você');
      const current = (await c.query<{ delivery_status: string | null }>(
        `SELECT delivery_status FROM public.messages WHERE id=$1 AND conversation_id=$2 AND direction='saida' FOR UPDATE`, [messageId,id])).rows[0];
      if (!current) throw new HttpError(404, 'not_found', 'Mensagem de saída não encontrada');
      if (current.delivery_status === status) return { id: messageId, deliveryStatus: status, unchanged: true };
      const valid = (current.delivery_status === 'sent' && ['delivered','read','failed'].includes(status)) ||
        (current.delivery_status === 'delivered' && status === 'read');
      if (!valid) throw new HttpError(409, 'delivery_transition_invalid', 'Transição de entrega inválida; estados não podem regredir');
      await c.query(
        `UPDATE public.messages SET delivery_status=$3,
          delivered_at=CASE WHEN $3 IN ('delivered','read') THEN COALESCE(delivered_at,now()) ELSE delivered_at END,
          read_at=CASE WHEN $3='read' THEN COALESCE(read_at,now()) ELSE NULL END,
          failed_at=CASE WHEN $3='failed' THEN now() ELSE NULL END
         WHERE id=$1 AND conversation_id=$2`, [messageId,id,status]);
      await c.query('UPDATE public.conversations SET updated_at=now() WHERE id=$1', [id]);
      await audit(c, { orgId:p.orgId, actorId:p.userId, action:'message_delivery_simulated', objectType:'message', objectId:messageId, detail:{status} });
      const times = (await c.query<{sent_at:string;delivered_at:string|null;read_at:string|null;failed_at:string|null}>(
        'SELECT sent_at,delivered_at,read_at,failed_at FROM public.messages WHERE id=$1', [messageId])).rows[0];
      return { id:messageId, deliveryStatus:status, deliveryTimes:{sentAt:times.sent_at,deliveredAt:times.delivered_at,readAt:times.read_at,failedAt:times.failed_at} };
    });
  });

  app.post('/api/conversations/:id/messages/:messageId/retry', async (req) => {
    if (!cfg.simulatedChannel) throw new HttpError(404, 'not_found', 'Recurso não encontrado');
    const p = await requireAuth(req); need(p, 'conv.simulate'); need(p, 'conv.message');
    const id = uuidParam((req.params as Record<string, string>).id);
    const messageId = uuidParam((req.params as Record<string, string>).messageId);
    const vis = visibility(p, 'c', 2);
    return withTenant(pool, p.orgId, async (c) => {
      const conv = (await c.query<{ status:string; assigned_user_id:string|null }>(
        `SELECT c.status,c.assigned_user_id FROM public.conversations c WHERE c.id=$1 AND ${vis.sql} FOR UPDATE`, [id,...vis.params])).rows[0];
      if (!conv) throw new HttpError(404, 'not_found', 'Conversa não encontrada');
      if (conv.status !== 'em_atendimento' || conv.assigned_user_id !== p.userId) throw new HttpError(409, 'conversation_not_available', 'Conversa não está atribuída a você');
      const updated = await c.query<{id:string;delivery_status:string;sent_at:string;delivered_at:string|null;read_at:string|null;failed_at:string|null}>(
        `UPDATE public.messages SET delivery_status='sent',sent_at=now(),delivered_at=NULL,read_at=NULL,failed_at=NULL
         WHERE id=$1 AND conversation_id=$2 AND direction='saida' AND delivery_status='failed'
         RETURNING id,delivery_status,sent_at,delivered_at,read_at,failed_at`, [messageId,id]);
      if (!updated.rowCount) {
        const exists = (await c.query('SELECT 1 FROM public.messages WHERE id=$1 AND conversation_id=$2 AND direction=\'saida\'', [messageId,id])).rowCount;
        if (!exists) throw new HttpError(404, 'not_found', 'Mensagem de saída não encontrada');
        throw new HttpError(409, 'message_not_failed', 'Somente mensagens com falha podem ser reenviadas');
      }
      await c.query('UPDATE public.conversations SET updated_at=now() WHERE id=$1', [id]);
      await audit(c, { orgId:p.orgId, actorId:p.userId, action:'message_retry_simulated', objectType:'message', objectId:messageId, detail:{status:'sent'} });
      const m = updated.rows[0];
      return { id:m.id, deliveryStatus:m.delivery_status, deliveryTimes:{sentAt:m.sent_at,deliveredAt:m.delivered_at,readAt:m.read_at,failedAt:m.failed_at} };
    });
  });

  app.post('/api/conversations/:id/close', async (req) => {
    const p = await requireAuth(req);
    need(p, 'conv.close');
    const id = uuidParam((req.params as Record<string, string>).id);
    const b = (req.body ?? {}) as Record<string, unknown>;
    const reasonId = typeof b.reasonId === 'string' && UUID.test(b.reasonId) ? b.reasonId : null;
    if (!reasonId) throw new HttpError(400, 'reason_required', 'Informe o motivo de encerramento');
    const vis = visibility(p, 'c', 2);
    return withTenant(pool, p.orgId, async (c) => {
      const row = (await c.query<{ status: string; assigned_user_id: string | null; version: number }>(
        `SELECT c.status, c.assigned_user_id, c.version FROM public.conversations c WHERE c.id = $1 AND ${vis.sql} FOR UPDATE`,
        [id, ...vis.params])).rows[0];
      if (!row) throw new HttpError(404, 'not_found', 'Recurso não encontrado');
      if (row.status !== 'em_atendimento' || row.assigned_user_id !== p.userId) {
        throw new HttpError(409, 'conversation_not_available', 'Só o agente atribuído pode encerrar a conversa');
      }
      const reason = (await c.query('SELECT id FROM public.close_reasons WHERE id = $1 AND active', [reasonId])).rowCount;
      if (!reason) throw new HttpError(400, 'reason_required', 'Motivo inválido ou inativo');
      const upd = await c.query<{ version: number }>(
        `UPDATE public.conversations SET status = 'encerrada', close_reason_id = $2, closed_at = now(),
                updated_at = now(), version = version + 1
         WHERE id = $1 RETURNING version`, [id, reasonId]);
      await c.query(
        `INSERT INTO public.conversation_events (organization_id, conversation_id, kind, actor_user_id, label)
         VALUES ($1, $2, 'encerrada', $3, 'Atendimento encerrado com motivo registrado')`, [p.orgId, id, p.userId]);
      await audit(c, { orgId: p.orgId, actorId: p.userId, action: 'conversation_closed', objectType: 'conversation', objectId: id, detail: { reasonId } });
      return { id, status: 'encerrada', version: upd.rows[0].version, closeReason: { id: reasonId } };
    });
  });

  // CONV-39 / MK-29: encerrar conversa ainda não aceita da Entrada, com um dos quatro motivos próprios e versão.
  // Não atribui o protocolo ao ator (assigned_user_id permanece NULL), grava o ator separadamente
  // (queue_closed_by_user_id) e não dispara mensagem, resposta rápida, Flow ou IA. Motivo CONV-38 não é aceito.
  app.post('/api/conversations/:id/close-in-queue', async (req) => {
    const p = await requireAuth(req);
    need(p, 'conv.close_in_queue');
    const id = uuidParam((req.params as Record<string, string>).id);
    const b = (req.body ?? {}) as Record<string, unknown>;
    if (b.queueReason === undefined || b.queueReason === null || b.queueReason === '') {
      throw new HttpError(400, 'reason_required', 'Informe o motivo de encerramento');
    }
    const reason = typeof b.queueReason === 'string' ? QUEUE_CLOSE_REASON_BY_CODE.get(b.queueReason) : undefined;
    if (!reason) throw new HttpError(400, 'reason_invalid', 'Motivo inválido para encerramento na Entrada');
    const expected = b.expectedVersion;
    if (!(Number.isInteger(expected) && (expected as number) >= 1)) throw new HttpError(400, 'version_required', 'Informe a versão da conversa');
    const vis = visibility(p, 'c', 2);
    return withTenant(pool, p.orgId, async (c) => {
      const row = (await c.query<{ status: string; version: number; queue_kind: string }>(
        `SELECT c.status, c.version, q.kind AS queue_kind
         FROM public.conversations c JOIN public.queues q ON q.id = c.queue_id AND q.organization_id = c.organization_id
         WHERE c.id = $1 AND ${vis.sql} FOR UPDATE OF c`,
        [id, ...vis.params])).rows[0];
      // Item fora do escopo de canal, fila ou tenant é tratado como inexistente.
      if (!row) throw new HttpError(404, 'not_found', 'Recurso não encontrado');
      if (row.status !== 'fila' || row.queue_kind !== 'entrada') {
        throw new HttpError(409, 'conversation_not_available', 'Só é possível encerrar sem aceitar uma conversa da Entrada que ainda não foi aceita');
      }
      if (row.version !== expected) throw new HttpError(409, 'version_conflict', 'A conversa foi alterada. Recarregue antes de encerrar.');
      const upd = await c.query<{ version: number }>(
        `UPDATE public.conversations SET status = 'encerrada', assigned_user_id = NULL, close_reason_id = NULL,
                queue_close_reason = $2, queue_closed_by_user_id = $3, closed_at = now(),
                updated_at = now(), version = version + 1
         WHERE id = $1 AND status = 'fila' AND assigned_user_id IS NULL AND version = $4 RETURNING version`,
        [id, reason.code, p.userId, expected]);
      if (upd.rowCount !== 1) throw new HttpError(409, 'version_conflict', 'A conversa foi alterada. Recarregue antes de encerrar.');
      await c.query(
        `INSERT INTO public.conversation_events (organization_id, conversation_id, kind, actor_user_id, label)
         VALUES ($1, $2, 'encerrada', $3, $4)`,
        [p.orgId, id, p.userId, `Encerrada na entrada, sem aceitar · Motivo: ${reason.label}`]);
      await audit(c, { orgId: p.orgId, actorId: p.userId, action: 'conversation_closed_in_queue', objectType: 'conversation', objectId: id,
        detail: { reason: reason.code, version: upd.rows[0].version } });
      return { id, status: 'encerrada', version: upd.rows[0].version, assignedToMe: false, closeReason: null,
        queueCloseReason: { code: reason.code, label: reason.label } };
    });
  });

  app.get('/api/conversations/:id/timeline', async (req) => {
    const p = await requireAuth(req);
    need(p, 'conv.view');
    const id = uuidParam((req.params as Record<string, string>).id);
    const vis = visibility(p, 'c', 2, { closedByActor: true });
    return withTenant(pool, p.orgId, async (c) => {
      const ok = (await c.query(`SELECT 1 FROM public.conversations c WHERE c.id = $1 AND ${vis.sql}`, [id, ...vis.params])).rowCount;
      if (!ok) throw new HttpError(404, 'not_found', 'Recurso não encontrado');
      const rows = (await c.query(
        `SELECT e.kind, e.label, e.created_at, u.full_name AS actor_name
         FROM public.conversation_events e LEFT JOIN public.users u ON u.id = e.actor_user_id
         WHERE e.conversation_id = $1 ORDER BY e.created_at ASC`, [id])).rows;
      return { items: rows.map((r) => ({ kind: r.kind, label: r.label, actorName: r.actor_name ?? null, createdAt: r.created_at })) };
    });
  });

  // ---------- Canal simulado (somente com SIMULATED_CHANNEL=1) ----------
  app.post('/api/channels/simulated/inbound', async (req, reply) => {
    if (!cfg.simulatedChannel) throw new HttpError(404, 'not_found', 'Recurso não encontrado');
    const p = await requireAuth(req);
    need(p, 'conv.simulate');
    const b = (req.body ?? {}) as Record<string, unknown>;
    const queueId = uuidParam(b.queueId);
    const body = text(b, 'body', 1, 2000) ?? '';
    const contactId = typeof b.contactId === 'string' ? uuidParam(b.contactId) : null;
    const nc = (b.newContact ?? null) as Record<string, unknown> | null;
    const confirmNewContact = b.confirmNewContact === true;
    if (!contactId && !nc) bad('Informe contactId ou newContact');
    const newName = nc ? text(nc, 'fullName', 3, 120) ?? '' : '';
    const newPhone = nc ? normalizeDigits(text(nc, 'phone', 10, 20) ?? '') : '';
    if (nc && !/^[0-9]{10,13}$/.test(newPhone)) bad('Telefone inválido');

    const attempt = async (): Promise<{ conversationId: string; reused: boolean; distributed: boolean }> => withTenant(pool, p.orgId, async (c) => {
      const q = (await c.query<{ channel_id: string }>(
        `SELECT q.channel_id FROM public.queues q
         WHERE q.id = $1 AND ($2::boolean OR q.channel_id = ANY($3::uuid[])) AND ($4::boolean OR q.id = ANY($5::uuid[]))`,
        [queueId, p.permissions.has('channels.view_all'), p.channelIds, p.permissions.has('queues.view_all'), p.queueIds])).rows[0];
      if (!q) throw new HttpError(404, 'not_found', 'Fila não encontrada');

      let cid = contactId;
      if (cid) {
        if (!(await c.query('SELECT 1 FROM public.contacts WHERE id = $1', [cid])).rowCount) {
          throw new HttpError(404, 'not_found', 'Contato não encontrado');
        }
      } else {
        await lockContactCreation(c,p.orgId);
        const existing = (await c.query<{ id: string }>('SELECT id FROM public.contacts WHERE phone_digits = $1', [newPhone])).rows[0];
        if (existing) cid = existing.id;
        else {
          if(nc&&!confirmNewContact) {
            const matches=await findSimilarContacts(c,p,{fullName:newName,phone:newPhone});
            if(matches.length) throw new HttpError(409,'similar_contact','Há contatos parecidos. Revise antes de criar outro cadastro.',{items:presentSimilarContacts(matches,p)});
          }
          const defaults = await contactQualificationDefaults(c,p.orgId);
          cid = (await c.query<{ id: string }>(
            `INSERT INTO public.contacts (organization_id, full_name, phone_digits, status, relationship, category)
             VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
            [p.orgId, newName, newPhone, defaults.status, defaults.relationship, defaults.category])).rows[0].id;
          await audit(c, { orgId: p.orgId, actorId: p.userId, action: 'contact_created', objectType: 'contact', objectId: cid, detail: { by: 'inbound' } });
        }
      }

      // Serializa interações concorrentes por contato para que o primeiro/segundo atendimento
      // recebido não seja contado duas vezes nem perca a transição do selo.
      await c.query('SELECT id FROM public.contacts WHERE id=$1 FOR UPDATE', [cid]);

      const status = (await c.query<{ current_status: string; inactive_name: string; active_name: string }>(
        `SELECT ct.status AS current_status,inactive.name AS inactive_name,active.name AS active_name
         FROM public.contacts ct
         JOIN public.contact_qualification_options inactive ON inactive.organization_id=ct.organization_id
           AND inactive.kind='status' AND inactive.system_code='status.inactive' AND inactive.active
         JOIN public.contact_qualification_options active ON active.organization_id=ct.organization_id
           AND active.kind='status' AND active.system_code='status.active' AND active.active
         WHERE ct.id=$1`, [cid],
      )).rows[0];
      if (status?.current_status === status.inactive_name) {
        await c.query('UPDATE public.contacts SET status=$2,updated_at=now() WHERE id=$1', [cid, status.active_name]);
        await c.query(
          `INSERT INTO public.contact_status_history (organization_id,contact_id,previous_status,new_status,reason,actor_user_id)
           VALUES ($1,$2,$3,$4,'Conversa iniciada pelo contato',NULL)`,
          [p.orgId, cid, status.inactive_name, status.active_name],
        );
        await audit(c, { orgId: p.orgId, actorId: null, action: 'contact_status_auto_reactivated', objectType: 'contact', objectId: cid,
          detail: { reason: 'Conversa iniciada pelo contato' } });
      }

      const anyOpen = (await c.query<{ id: string }>(
        "SELECT id FROM public.conversations WHERE contact_id = $1 AND status IN ('fila', 'em_atendimento', 'pendente')", [cid])).rows[0];
      let convId: string;
      let reused = false;
      if (anyOpen) {
        const vis = visibility(p, 'c', 2);
        const visible = (await c.query(`SELECT 1 FROM public.conversations c WHERE c.id = $1 AND ${vis.sql}`, [anyOpen.id, ...vis.params])).rowCount;
        if (!visible) throw new HttpError(409, 'conversation_not_available', 'Contato já possui atendimento em andamento');
        convId = anyOpen.id;
        reused = true;
      } else {
        convId = (await c.query<{ id: string }>(
          `INSERT INTO public.conversations (organization_id, contact_id, channel_id, queue_id, status)
           VALUES ($1, $2, $3, $4, 'fila') RETURNING id`, [p.orgId, cid, q.channel_id, queueId])).rows[0].id;
        await c.query(
          `INSERT INTO public.conversation_events (organization_id, conversation_id, kind, label)
           VALUES ($1, $2, 'aberta', 'Conversa aberta pelo canal simulado')`, [p.orgId, convId]);
        const prior = Number((await c.query<{ n: string }>(
          'SELECT count(*)::text AS n FROM public.contact_interactions WHERE organization_id=$1 AND contact_id=$2', [p.orgId,cid])).rows[0].n);
        const interactionNo = prior + 1;
        await c.query(
          `INSERT INTO public.contact_interactions (organization_id, contact_id, conversation_id, interaction_no)
           VALUES ($1,$2,$3,$4)`, [p.orgId,cid,convId,interactionNo]);
        if (interactionNo === 1) {
          await c.query('UPDATE public.contacts SET first_contact_at=now(), first_contact_active=true WHERE id=$1', [cid]);
          await c.query(
            `INSERT INTO public.contact_first_contact_history (organization_id,contact_id,kind,conversation_id)
             VALUES ($1,$2,'registered',$3)`, [p.orgId,cid,convId]);
        } else if (interactionNo === 2) {
          const removed = await c.query(
            `UPDATE public.contacts SET first_contact_active=false, first_contact_removed_at=now()
             WHERE id=$1 AND first_contact_active=true RETURNING id`, [cid]);
          if (removed.rowCount) await c.query(
            `INSERT INTO public.contact_first_contact_history (organization_id,contact_id,kind,conversation_id)
             VALUES ($1,$2,'second_interaction_removed',$3)`, [p.orgId,cid,convId]);
        }
      }
      await c.query(
        `INSERT INTO public.messages (organization_id, conversation_id, direction, body) VALUES ($1, $2, 'entrada', $3)`,
        [p.orgId, convId, body]);
      await c.query(
        `INSERT INTO public.conversation_events (organization_id, conversation_id, kind, label)
         VALUES ($1, $2, 'mensagem_entrada', 'Mensagem recebida')`, [p.orgId, convId]);
      await audit(c, { orgId: p.orgId, actorId: p.userId, action: 'inbound_received', objectType: 'conversation', objectId: convId, detail: { count: 1 } });
      const distributedTo = reused ? null : await distributeInbound(c, {
        organizationId: p.orgId, conversationId: convId, channelId: q.channel_id, queueId,
      });
      return { conversationId: convId, reused, distributed: distributedTo !== null };
    });

    try {
      return reply.code(201).send(await attempt());
    } catch (err) {
      // Corrida na abertura de conversa: o índice único venceu. Repete uma vez e reutiliza a aberta.
      if ((err as { code?: string }).code === '23505') {
        return reply.code(201).send(await attempt());
      }
      if(err instanceof HttpError&&err.code==='similar_contact') await withTenant(pool,p.orgId,c=>audit(c,{orgId:p.orgId,actorId:p.userId,action:'contact_similarity_blocked',objectType:'contact',detail:{by:'inbound'}}));
      throw err;
    }
  });

  // ---------- Requisição (manual; sem validação TUSS nem de cobertura) ----------
  app.get('/api/conversations/:id/requisition', async (req) => {
    const p = await requireAuth(req);
    need(p, 'requisition.read');
    const id = uuidParam((req.params as Record<string, string>).id);
    const vis = visibility(p, 'c', 2);
    return withTenant(pool, p.orgId, async (c) => {
      if (!(await c.query(`SELECT 1 FROM public.conversations c WHERE c.id = $1 AND ${vis.sql}`, [id, ...vis.params])).rowCount) {
        throw new HttpError(404, 'not_found', 'Recurso não encontrado');
      }
      const r = (await c.query<{ id: string; version: number; convenio: string | null; plano: string | null; updated_at: Date }>(
        'SELECT id, version, convenio, plano, updated_at FROM public.requisitions WHERE conversation_id = $1', [id])).rows[0];
      if (!r) return { exists: false };
      // Procedimentos e códigos TUSS são dados de saúde: só com contact.sensitive.read (contrato seção 4).
      const sens = p.permissions.has('contact.sensitive.read');
      const items = sens
        ? (await c.query(
            `SELECT position, description, tuss_text, quantity, validation_status
             FROM public.requisition_items WHERE requisition_id = $1 ORDER BY position`, [r.id])).rows
        : [];
      return {
        exists: true,
        version: r.version,
        sensitiveHidden: !sens,
        convenio: sens ? r.convenio : null,
        plano: sens ? r.plano : null,
        updatedAt: r.updated_at,
        items: items.map((i) => ({
          position: i.position, description: i.description, tussText: i.tuss_text,
          quantity: i.quantity, validationStatus: i.validation_status,
        })),
      };
    });
  });

  app.put('/api/conversations/:id/requisition', async (req) => {
    const p = await requireAuth(req);
    need(p, 'requisition.write');
    need(p, 'contact.sensitive.read');
    const id = uuidParam((req.params as Record<string, string>).id);
    const b = (req.body ?? {}) as Record<string, unknown>;
    const ev = b.expectedVersion;
    if (!(ev === null || (Number.isInteger(ev) && (ev as number) >= 1))) bad('expectedVersion inválido');
    const expected = ev as number | null;
    const convenio = b.convenio !== undefined ? (text(b, 'convenio', 1, 80, true) ?? null) : undefined;
    const plano = b.plano !== undefined ? (text(b, 'plano', 1, 80, true) ?? null) : undefined;
    if (!Array.isArray(b.items) || b.items.length > 20) bad('items deve ser uma lista de até 20 itens');
    const items = (b.items as unknown[]).map((raw, idx) => {
      if (!raw || typeof raw !== 'object') bad('Item inválido');
      const o = raw as Record<string, unknown>;
      const quantity = o.quantity;
      if (!Number.isInteger(quantity) || (quantity as number) < 1 || (quantity as number) > 99) bad('Quantidade inválida');
      return {
        position: idx + 1,
        description: text(o, 'description', 1, 200) ?? '',
        tussText: text(o, 'tussText', 1, 40, true) ?? null,
        quantity: quantity as number,
      };
    });
    const vis = visibility(p, 'c', 2);
    try {
      return await withTenant(pool, p.orgId, async (c) => {
        // Bloqueia primeiro a linha da conversa, que sempre existe; a primeira gravação concorrente fica em fila.
        const conv = (await c.query<{ status: string; assigned_user_id: string | null }>(
          `SELECT c.status, c.assigned_user_id FROM public.conversations c WHERE c.id = $1 AND ${vis.sql} FOR UPDATE`,
          [id, ...vis.params])).rows[0];
        if (!conv) throw new HttpError(404, 'not_found', 'Recurso não encontrado');
        if (conv.status !== 'em_atendimento' || conv.assigned_user_id !== p.userId) {
          throw new HttpError(409, 'conversation_not_available', 'Aceite a conversa para editar a requisição');
        }
        const cur = (await c.query<{ id: string; version: number; convenio: string | null; plano: string | null }>(
          'SELECT id, version, convenio, plano FROM public.requisitions WHERE conversation_id = $1 FOR UPDATE', [id])).rows[0];
        let reqId: string;
        let version: number;
        if (cur) {
          if (expected !== cur.version) throw new HttpError(409, 'version_conflict', 'A requisição foi alterada. Recarregue antes de salvar.');
          reqId = cur.id;
          version = cur.version + 1;
          await c.query(
            `UPDATE public.requisitions SET version = $2, convenio = $3, plano = $4, updated_by = $5, updated_at = now()
             WHERE id = $1`,
            [reqId, version, convenio !== undefined ? convenio : cur.convenio, plano !== undefined ? plano : cur.plano, p.userId]);
          await c.query('DELETE FROM public.requisition_items WHERE requisition_id = $1', [reqId]);
        } else {
          if (expected !== null) throw new HttpError(409, 'version_conflict', 'A requisição foi alterada. Recarregue antes de salvar.');
          reqId = (await c.query<{ id: string }>(
            `INSERT INTO public.requisitions (organization_id, conversation_id, version, convenio, plano, updated_by)
             VALUES ($1, $2, 1, $3, $4, $5) RETURNING id`,
            [p.orgId, id, convenio ?? null, plano ?? null, p.userId])).rows[0].id;
          version = 1;
        }
        for (const it of items) {
          await c.query(
            `INSERT INTO public.requisition_items (organization_id, requisition_id, position, description, tuss_text, quantity)
             VALUES ($1, $2, $3, $4, $5, $6)`,
            [p.orgId, reqId, it.position, it.description, it.tussText, it.quantity]);
        }
        await c.query(
          `INSERT INTO public.conversation_events (organization_id, conversation_id, kind, actor_user_id, label)
           VALUES ($1, $2, 'requisicao_salva', $3, $4)`, [p.orgId, id, p.userId, `Requisição salva (versão ${version})`]);
        await audit(c, { orgId: p.orgId, actorId: p.userId, action: 'requisition_saved', objectType: 'requisition', objectId: reqId,
          detail: { version, itemCount: items.length } });
        return { version };
      });
    } catch (err) {
      // Barreira final: UNIQUE(conversation_id) vence uma primeira gravação concorrente que escapou do bloqueio.
      if ((err as { code?: string }).code === '23505') {
        throw new HttpError(409, 'version_conflict', 'A requisição foi alterada. Recarregue antes de salvar.');
      }
      throw err;
    }
  });

  // ---------- Contatos ----------
  const SENSITIVE_KEYS = ['cpf', 'convenio', 'plano', 'sex', 'observations'] as const;
  const HEALTH_KEYS = ['convenio', 'plano', 'sex'] as const;
  function maskedFromCard(row: Record<string, unknown>) {
    return { id: row.id, fullName: row.full_name, phoneMasked: maskPhone(String(row.phone_digits)),
      status: row.status, origin: row.origin, relationship: row.relationship, category: row.category,
      firstContact: row.first_contact_active, firstContactAt: row.first_contact_at,
      accountManagerName: row.account_manager_name ?? null, companyName: row.company_name ?? null,
      ...(row.convenio !== undefined ? { convenio: row.convenio } : {}) };
  }

  async function contactCard(c: pg.PoolClient, p: Principal, id: string) {
    const sens = p.permissions.has('contact.sensitive.read');
    const r = (await c.query(
      `SELECT ct.id, ct.full_name, ct.phone_digits, ct.email_norm, ct.email_type, ct.birth_date, ct.account_manager_id, am.full_name AS account_manager_name,
              ct.status, ct.origin, ct.relationship, ct.category,
              ct.first_contact_active, ct.first_contact_at,
              cp.activity AS professional_activity, cp.company_id, co.name AS company_name, cp.job_title,
              cp.work_mobile_digits, cp.work_phone_digits, cp.work_email_norm,
              cs.cpf_digits, cs.convenio, cs.plano, cs.sex,
              CASE WHEN ct.birth_date IS NULL OR ct.birth_date > CURRENT_DATE THEN NULL
                   ELSE EXTRACT(YEAR FROM age(CURRENT_DATE, ct.birth_date))::int END AS health_age,
              ${sens ? 'obs.observation' : 'NULL::text'} AS observations,
              consent.event_type AS consent_event_type, consent.collection_channel AS consent_channel,
              consent.occurred_at AS consent_occurred_at
       FROM public.contacts ct LEFT JOIN public.contact_sensitive cs ON cs.contact_id = ct.id
       ${sens ? 'LEFT JOIN public.contact_observations obs ON obs.contact_id=ct.id AND obs.organization_id=ct.organization_id' : ''}
       LEFT JOIN public.users am ON am.id=ct.account_manager_id AND am.organization_id=ct.organization_id
       LEFT JOIN public.contact_professional cp ON cp.contact_id=ct.id AND cp.organization_id=ct.organization_id
       LEFT JOIN public.companies co ON co.id=cp.company_id AND co.organization_id=cp.organization_id
       LEFT JOIN LATERAL (
         SELECT event_type, collection_channel, occurred_at
           FROM public.contact_marketing_consent_events
          WHERE organization_id=ct.organization_id AND contact_id=ct.id
          ORDER BY revision DESC LIMIT 1
       ) consent ON true
       WHERE ct.id = $1`, [id])).rows[0];
    if (!r) throw new HttpError(404, 'not_found', 'Contato não encontrado');
    const contactTags = sens ? (await c.query(
      `SELECT t.id,t.name,t.color,t.active FROM public.contact_tags ct JOIN public.tags t ON t.id=ct.tag_id AND t.organization_id=ct.organization_id
       WHERE ct.organization_id=$1 AND ct.contact_id=$2 ORDER BY lower(t.name),t.id`, [p.orgId,id])).rows : [];
    return {
      id: r.id,
      fullName: r.full_name,
      phone: r.phone_digits,
      email: r.email_norm,
      emailType: r.email_type,
      birthDate: r.birth_date ? new Date(r.birth_date).toISOString().slice(0, 10) : null,
      accountManager: r.account_manager_id ? { id: r.account_manager_id, name: r.account_manager_name } : null,
      cpf: sens ? r.cpf_digits : null,
      convenio: sens && p.orgType === 'saude' ? r.convenio : null,
      plano: sens && p.orgType === 'saude' ? r.plano : null,
      health: sens && p.orgType === 'saude' ? { sex: r.sex ?? null, age: r.health_age ?? null } : null,
      observations: sens ? r.observations : null,
      status: r.status,
      origin: r.origin,
      relationship: r.relationship,
      category: r.category,
      professional: { activity:r.professional_activity??null, companyId:r.company_id??null, companyName:r.company_name??null,
        jobTitle:r.job_title??null, workMobile:r.work_mobile_digits??null, workPhone:r.work_phone_digits??null, workEmail:r.work_email_norm??null },
      firstContact: r.first_contact_active,
      firstContactAt: r.first_contact_at,
      marketingConsent: {
        status: r.consent_event_type === 'granted' ? 'granted' : r.consent_event_type === 'revoked' ? 'revoked' : 'not_recorded',
        channel: r.consent_event_type === 'granted' ? r.consent_channel : null,
        recordedAt: r.consent_occurred_at ?? null,
      },
      sensitiveHidden: !sens,
      contactTags: sens ? contactTags : [],
      contactTagsHidden: !sens,
    };
  }

  async function saveProfessional(c:pg.PoolClient,p:Principal,contactId:string,v:Record<string,unknown>):Promise<void> {
    const keys=Object.keys(v); if(!keys.length)return;
    if(v.companyId){const valid=(await c.query('SELECT 1 FROM public.companies WHERE organization_id=$1 AND id=$2',[p.orgId,v.companyId])).rowCount;if(!valid)throw new HttpError(400,'validation_error','Empresa vinculada indisponível');}
    const column:Record<string,string>={activity:'activity',companyId:'company_id',jobTitle:'job_title',workMobile:'work_mobile_digits',workPhone:'work_phone_digits',workEmail:'work_email_norm'};
    const names=keys.map(k=>column[k]); const vals=keys.map(k=>v[k]);
    const insCols=['contact_id','organization_id',...names,'updated_by'];
    const insVals=[contactId,p.orgId,...vals,p.userId]; const ph=insVals.map((_,i)=>`$${i+1}`);
    const updates=names.map(n=>`${n}=EXCLUDED.${n}`).concat(['updated_at=now()','updated_by=EXCLUDED.updated_by']);
    await c.query(`INSERT INTO public.contact_professional (${insCols.join(',')}) VALUES (${ph.join(',')}) ON CONFLICT (contact_id) DO UPDATE SET ${updates.join(',')}`,insVals);
  }

  interface SimilarContactInput { fullName?: string; phone?: string; email?: string | null; emailType?: string; cpf?: string | null }
  interface SimilarContact { id: string; full_name: string; phone_digits: string; reasons: string[] }
  async function lockContactCreation(c:pg.PoolClient,organizationId:string):Promise<void> {
    // Serialize creations per tenant so simultaneous fuzzy checks cannot both pass.
    await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1::text,14014))',[organizationId]);
  }
  async function findSimilarContacts(c: pg.PoolClient, p: Principal, input: SimilarContactInput): Promise<SimilarContact[]> {
    const name = input.fullName?.trim() ? input.fullName.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase() : null;
    const phone = input.phone ?? null;
    const email = input.email && input.emailType !== 'Coletivo' ? input.email.toLowerCase() : null;
    const cpf = input.cpf && p.permissions.has('contact.sensitive.read') ? input.cpf : null;
    if (!name && !phone && !email && !cpf) return [];
    // Baixo limiar apenas seleciona candidatos pelo índice; limiares por campo abaixo
    // reduzem alertas falsos sem bloquear o cadastro.
    await c.query("SELECT set_config('pg_trgm.similarity_threshold','0.25',true)");
    const rows = (await c.query<{
      id:string; full_name:string; phone_digits:string; name_similarity:number;
      phone_similarity:number; cpf_similarity:number; email_similarity:number;
      same_name:boolean; same_phone:boolean; same_cpf:boolean; same_email:boolean;
    }>(
      `SELECT ct.id,ct.full_name,ct.phone_digits,
         CASE WHEN $2::text IS NULL THEN 0 ELSE public.similarity(public.contact_similarity_normalize(ct.full_name),$2) END AS name_similarity,
         CASE WHEN $3::text IS NULL OR char_length(ct.phone_digits)<>char_length($3) THEN 0
           ELSE 1.0::float8-(SELECT count(*)::float8/char_length($3) FROM generate_series(1,char_length($3)) pos WHERE substring(ct.phone_digits,pos,1)<>substring($3,pos,1)) END AS phone_similarity,
         CASE WHEN $5::text IS NULL OR cs.cpf_digits IS NULL OR char_length(cs.cpf_digits)<>char_length($5) THEN 0
           ELSE 1.0::float8-(SELECT count(*)::float8/char_length($5) FROM generate_series(1,char_length($5)) pos WHERE substring(cs.cpf_digits,pos,1)<>substring($5,pos,1)) END AS cpf_similarity,
         CASE WHEN $4::text IS NULL THEN 0 ELSE public.similarity(COALESCE(ct.email_norm,''),$4) END AS email_similarity,
         ($2::text IS NOT NULL AND public.contact_similarity_normalize(ct.full_name)=$2) AS same_name,
         ($3::text IS NOT NULL AND ct.phone_digits=$3) AS same_phone,
         ($5::text IS NOT NULL AND cs.cpf_digits=$5) AS same_cpf,
         ($4::text IS NOT NULL AND ct.email_norm=$4) AS same_email
       FROM public.contacts ct
       LEFT JOIN public.contact_sensitive cs ON cs.organization_id=ct.organization_id AND cs.contact_id=ct.id
       WHERE ct.organization_id=$1 AND (
         ($2::text IS NOT NULL AND public.contact_similarity_normalize(ct.full_name) OPERATOR(public.%) $2)
         OR ($3::text IS NOT NULL AND ct.phone_digits OPERATOR(public.%) $3)
         OR ($4::text IS NOT NULL AND ct.email_norm OPERATOR(public.%) $4)
         OR ($5::text IS NOT NULL AND cs.cpf_digits OPERATOR(public.%) $5)
       )
       ORDER BY GREATEST(
         CASE WHEN $2::text IS NULL THEN 0 ELSE public.similarity(public.contact_similarity_normalize(ct.full_name),$2) END,
         CASE WHEN $3::text IS NULL THEN 0 ELSE public.similarity(ct.phone_digits,$3) END,
         CASE WHEN $5::text IS NULL THEN 0 ELSE public.similarity(COALESCE(cs.cpf_digits,''),$5) END,
         CASE WHEN $4::text IS NULL THEN 0 ELSE public.similarity(COALESCE(ct.email_norm,''),$4) END
       ) DESC,ct.id LIMIT 50`,
      [p.orgId,name,phone,email,cpf])).rows;
    return rows.map((r) => {
      const reasons:string[]=[];
      if(r.same_name) reasons.push('Nome igual'); else if(r.name_similarity>=0.82) reasons.push('Nome parecido');
      if(r.same_phone) reasons.push('Celular igual'); else if(r.phone_similarity>=0.90) reasons.push('Celular parecido');
      if(r.same_cpf) reasons.push('CPF igual'); else if(r.cpf_similarity>=0.90) reasons.push('CPF parecido');
      if(input.emailType!=='Coletivo') {
        if(r.same_email) reasons.push('E-mail igual'); else if(r.email_similarity>=0.70) reasons.push('E-mail parecido');
      }
      return {id:r.id,full_name:r.full_name,phone_digits:r.phone_digits,reasons,
        exactDuplicate:r.same_phone||r.same_cpf||(input.emailType!=='Coletivo'&&r.same_email)};
    }).filter((r)=>r.reasons.length>0)
      // Unique-key conflicts have their established duplicate_contact response; EML-14 is for near matches.
      .filter((r)=>!r.exactDuplicate)
      .slice(0,10);
  }

  function presentSimilarContacts(rows:SimilarContact[],p:Principal) {
    return rows.map((r)=>({
      ...(p.permissions.has('contact.read')?{contactId:r.id,fullName:r.full_name,phoneMasked:maskPhone(r.phone_digits)}:{}),
      reasons:r.reasons,
    }));
  }

  app.post('/api/contacts/similar',async(req)=>{
    const p=await requireAuth(req);need(p,'contact.write');
    const b=(req.body??{}) as Record<string,unknown>;
    const v=validateContactBody(b,true);
    if(SENSITIVE_KEYS.some((k) => b[k] !== undefined && b[k] !== null && b[k] !== '')) need(p,'contact.sensitive.read');
    const rows=await withTenant(pool,p.orgId,async(c)=>{
      const matches=await findSimilarContacts(c,p,v);
      const fields=['name','phone',...(v.email&&v.emailType!=='Coletivo'?['email']:[]),...(p.permissions.has('contact.sensitive.read')&&v.cpf?['cpf']:[])].join(',');
      await audit(c,{orgId:p.orgId,actorId:p.userId,action:'contact_similarity_checked',objectType:'contact',detail:{count:matches.length,fields}});
      return matches;
    });
    return {items:presentSimilarContacts(rows,p)};
  });

  // CTT-01: ordenação e paginação (keyset) no servidor. A ordenação usa allowlist fixa: cada chave vira uma
  // expressão constante do código; nada do usuário entra em SQL. Telefone fica fora da ordenação porque ordenar
  // pelos dígitos revelaria a parte mascarada. Convênio só pode ser ordenado com contact.sensitive.read em Saúde.
  const CONTACT_PAGE_SIZE = 20;
  type ContactSortKey = 'name' | 'status' | 'origin' | 'relationship' | 'accountManager' | 'company' | 'convenio';
  type ContactSortDir = 'asc' | 'desc';
  const CONTACT_SORT_EXPR: Record<ContactSortKey, string> = {
    name: "COALESCE(ct.full_name, '')",
    status: "COALESCE(ct.status, '')",
    origin: "COALESCE(ct.origin, '')",
    relationship: "COALESCE(ct.relationship, '')",
    accountManager: "COALESCE(am.full_name, '')",
    company: "COALESCE(co.name, '')",
    convenio: "COALESCE(sj.convenio, '')",
  };
  const CONTACT_CURSOR_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  // O cursor leva só ordenação, direção e o UUID do último item. Nenhum valor de nome, convênio, busca ou filtro
  // entra nele: a posição é recuperada do próprio contato no servidor (ver contactSearchPage).
  function encodeContactCursor(sort: ContactSortKey, dir: ContactSortDir, id: string) {
    return Buffer.from(JSON.stringify({ s: sort, d: dir, i: id }), 'utf8').toString('base64url');
  }

  // O cursor só vale para a mesma ordenação e direção; qualquer outra coisa vira 400.
  function decodeContactCursor(raw: string, sort: ContactSortKey, dir: ContactSortDir): { i: string } {
    let parsed: unknown;
    try { parsed = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8')); } catch { bad('Cursor inválido'); }
    const cur = (parsed ?? {}) as Record<string, unknown>;
    if (cur.s !== sort || cur.d !== dir || typeof cur.i !== 'string' || !CONTACT_CURSOR_UUID.test(cur.i)) bad('Cursor inválido');
    return { i: cur.i as string };
  }

  // Mesmas junções para a página e para a leitura do contato âncora, para que a expressão de ordenação seja idêntica.
  const CONTACT_SEARCH_FROM = `public.contacts ct
         LEFT JOIN public.users am ON am.id = ct.account_manager_id AND am.organization_id = ct.organization_id
         LEFT JOIN public.contact_professional cp ON cp.contact_id = ct.id AND cp.organization_id = ct.organization_id
         LEFT JOIN public.companies co ON co.id = cp.company_id AND co.organization_id = cp.organization_id
         LEFT JOIN public.contact_sensitive sj ON sj.contact_id = ct.id AND sj.organization_id = ct.organization_id`;

  // Uma única consulta por página: joins 1:1 (PK em contact_id, users.id e companies.id), sem duplicar linhas.
  // Busca paginada pede uma linha a mais para saber se há próxima página; essa linha extra nunca é devolvida.
  // Keyset ancorado por ID: o valor de ordenação do âncora é lido na própria consulta, com organization_id explícito
  // e sob RLS (app.org_id definido por withTenant), e com os mesmos filtros da busca. Âncora de outra organização
  // ou fora dos filtros não existe para esta consulta: a subconsulta devolve NULL e a página fica vazia.
  // A comparação de linha (valor, id) preserva o desempate por UUID nos dois sentidos.
  async function contactSearchPage(c: pg.PoolClient, o: {
    orgId: string; where: string; params: unknown[]; sort: ContactSortKey; dir: ContactSortDir;
    cursor: { i: string } | null; paged: boolean; showConvenio: boolean;
  }): Promise<{ items: Record<string, unknown>[]; nextCursor: string | null }> {
    const expr = CONTACT_SORT_EXPR[o.sort];
    const dirSql = o.dir === 'asc' ? 'ASC' : 'DESC';
    const params: unknown[] = [...o.params];
    let keyset = '';
    if (o.cursor) {
      params.push(o.orgId, o.cursor.i);
      const orgParam = params.length - 1;
      const idParam = params.length;
      const anchorValue = `(SELECT ${expr} FROM ${CONTACT_SEARCH_FROM}
           WHERE ct.id = $${idParam}::uuid AND ct.organization_id = $${orgParam}::uuid AND (${o.where}))`;
      keyset = ` AND (${expr}, ct.id) ${o.dir === 'asc' ? '>' : '<'} (${anchorValue}, $${idParam}::uuid)`;
    }
    params.push(o.paged ? CONTACT_PAGE_SIZE + 1 : CONTACT_PAGE_SIZE);
    const convenioColumn = o.showConvenio ? ', sj.convenio AS convenio' : '';
    const r = await c.query<Record<string, unknown>>(
      `SELECT ct.id, ct.full_name, ct.phone_digits, ct.status, ct.origin, ct.relationship, ct.category,
              ct.first_contact_active, ct.first_contact_at,
              am.full_name AS account_manager_name, co.name AS company_name${convenioColumn}
         FROM ${CONTACT_SEARCH_FROM}
        WHERE (${o.where})${keyset}
        ORDER BY ${expr} ${dirSql}, ct.id ${dirSql}
        LIMIT $${params.length}`, params);
    const rows = r.rows;
    if (!o.paged || rows.length <= CONTACT_PAGE_SIZE) return { items: rows, nextCursor: null };
    const items = rows.slice(0, CONTACT_PAGE_SIZE);
    const last = items[items.length - 1];
    return { items, nextCursor: encodeContactCursor(o.sort, o.dir, String(last.id)) };
  }

  // Busca por POST com JSON: nenhum termo, CPF ou filtro vai na URL. O GET antigo deixou de existir (404).
  app.post('/api/contacts/search', async (req) => {
    const p = await requireAuth(req);
    need(p, 'contact.read');
    assertNoSearchQuery(req.url);
    const input = parseContactSearchBody(req.body);
    const by = input.by;
    const q = input.q;
    const filters: Record<string, string | null> = {
      status: input.status || null, origin: input.origin || null,
      relationship: input.relationship || null, category: input.category || null,
    };
    const convenio = input.convenio;
    if (convenio) {
      if (p.orgType !== 'saude') bad('Filtro de convênio indisponível para esta organização');
      need(p, 'contact.sensitive.read');
      if (convenio.length > 80) bad('Filtro de convênio inválido');
    }
    const showConvenio = p.orgType === 'saude' && p.permissions.has('contact.sensitive.read');
    const sortRaw = input.sort;
    if (!Object.prototype.hasOwnProperty.call(CONTACT_SORT_EXPR, sortRaw)) bad('Ordenação inválida (sort)');
    const sort = sortRaw as ContactSortKey;
    const dir: ContactSortDir = input.dir;
    if (sort === 'convenio' && !showConvenio) bad('Ordenação por convênio indisponível para esta visão');
    const paged = by === 'term' || by === 'name' || by === 'email';
    const cursorRaw = input.cursor;
    if (cursorRaw && !paged) bad('Paginação indisponível para esta busca');
    const cursor = cursorRaw ? decodeContactCursor(cursorRaw, sort, dir) : null;
    const onlyFirstContact = input.firstContact;
    if (by === 'term' && !q && !Object.values(filters).some(Boolean) && !convenio && !onlyFirstContact) bad('Informe uma busca ou filtro');
    let page: { items: Record<string, unknown>[]; nextCursor: string | null } = { items: [], nextCursor: null };
    await withTenant(pool, p.orgId, async (c) => {
      for (const key of ['status', 'origin', 'relationship', 'category'] as const) {
        if (filters[key]) await requireContactOption(c, p.orgId, key as ContactOptionKind, filters[key]!, true);
      }
      const run = (where: string, params: unknown[]) =>
        contactSearchPage(c, { orgId: p.orgId, where, params, sort, dir, cursor, paged, showConvenio });
      if (by === 'term') {
        if (q && (q.length < 3 || q.length > 254)) bad('Busca exige de 3 a 254 caracteres');
        const pat = q ? `%${escapeLike(q.toLowerCase())}%` : null;
        const digits = normalizeDigits(q);
        const canSearchCpf = p.permissions.has('contact.sensitive.read');
        page = await run(
          `($1::text IS NULL OR lower(ct.full_name) LIKE $1 ESCAPE '\\'
              OR lower(COALESCE(ct.email_norm, '')) LIKE $1 ESCAPE '\\'
              OR ($2 <> '' AND ct.phone_digits LIKE $3 ESCAPE '\\')
              OR ($2 <> '' AND $4::boolean AND EXISTS (
                   SELECT 1 FROM public.contact_sensitive cs
                   WHERE cs.contact_id = ct.id AND cs.cpf_digits LIKE $3 ESCAPE '\\'
                 )))
             AND ($5::text IS NULL OR ct.status = $5)
             AND ($6::text IS NULL OR ct.origin = $6)
             AND ($7::text IS NULL OR ct.relationship = $7)
             AND ($8::text IS NULL OR ct.category = $8)
             AND ($9::text IS NULL OR sj.convenio = $9)
             AND (NOT $10::boolean OR ct.first_contact_active)`,
          [pat, digits.length >= 3 ? digits : '', `%${digits}%`, canSearchCpf,
            filters.status, filters.origin, filters.relationship, filters.category, convenio || null, onlyFirstContact]);
      } else if (by === 'phone') {
        const d = normalizeDigits(q);
        if (!/^[0-9]{10,13}$/.test(d)) bad('Telefone deve ter de 10 a 13 dígitos');
        page = await run('ct.phone_digits = $1', [d]);
      } else if (by === 'cpf') {
        const d = normalizeDigits(q);
        if (!/^[0-9]{11}$/.test(d)) bad('CPF deve ter 11 dígitos');
        if (p.permissions.has('contact.sensitive.read')) {
          page = await run('sj.cpf_digits = $1', [d]);
        }
      } else if (by === 'email') {
        if (q.length < 3 || q.length > 254) bad('Busca por e-mail exige de 3 a 254 caracteres');
        page = await run(`lower(ct.email_norm) LIKE $1 ESCAPE '\\'`, [`${escapeLike(q.toLowerCase())}%`]);
      } else {
        if (q.length < 3 || q.length > 120) bad('Busca por nome exige de 3 a 120 caracteres');
        page = await run(`lower(ct.full_name) LIKE $1 ESCAPE '\\'`, [`${escapeLike(q.toLowerCase())}%`]);
      }
      await audit(c, { orgId: p.orgId, actorId: p.userId, action: 'contact_search', objectType: 'contact', detail: { by, count: page.items.length } });
    });
    return { items: page.items.map(maskedFromCard), nextCursor: page.nextCursor };
  });
  function validateContactBody(b: Record<string, unknown>, partial: boolean) {
    const out: { fullName?: string; phone?: string; email?: string | null; emailType?: string; birthDate?: string | null; cpf?: string | null; convenio?: string | null; plano?: string | null; sex?: string | null; observations?: string | null; status?: string; origin?: string | null; relationship?: string; category?: string; statusReason?: string } = {};
    if (!partial || b.fullName !== undefined) out.fullName = text(b, 'fullName', 3, 120) ?? '';
    if (!partial || b.phone !== undefined) {
      const d = normalizeDigits(text(b, 'phone', 10, 20) ?? '');
      if (!/^[0-9]{10,13}$/.test(d)) bad('Telefone deve ter de 10 a 13 dígitos');
      out.phone = d;
    }
    if (b.email !== undefined) {
      const e = text(b, 'email', 3, 254, true);
      if (e !== undefined && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) bad('E-mail inválido');
      out.email = e ? normalizeEmail(e) : null;
    }
    if (b.emailType !== undefined) {
      const emailType = text(b, 'emailType', 1, 20) ?? '';
      if (!['Individual', 'Coletivo'].includes(emailType)) bad('Tipo de e-mail inválido');
      out.emailType = emailType;
    }
    if (b.birthDate !== undefined) {
      if (b.birthDate === null || b.birthDate === '') out.birthDate = null;
      else {
        const value = text(b, 'birthDate', 10, 10) ?? '';
        const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
        if (!match) bad('Data de nascimento inválida');
        const [, yearText, monthText, dayText] = match;
        const year = Number(yearText), month = Number(monthText), day = Number(dayText);
        const leapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
        const daysInMonth = [31, leapYear ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
        if (year < 1 || month < 1 || month > 12 || day < 1 || day > daysInMonth[month - 1]) bad('Data de nascimento inválida');
        out.birthDate = value;
      }
    }
    if (b.cpf !== undefined) {
      const cpf = typeof b.cpf === 'string' ? normalizeDigits(b.cpf) : '';
      if (b.cpf !== null && b.cpf !== '' && !/^[0-9]{11}$/.test(cpf)) bad('CPF deve ter 11 dígitos');
      out.cpf = cpf || null;
    }
    for (const k of ['convenio', 'plano'] as const) {
      if (b[k] !== undefined) out[k] = text(b, k, 1, 80, true) ?? null;
    }
    if (b.sex !== undefined) out.sex = b.sex === null || b.sex === '' ? null : text(b, 'sex', 1, 80, true) ?? null;
    if (b.observations !== undefined) out.observations = b.observations === null || b.observations === ''
      ? null : text(b, 'observations', 1, 2000) ?? null;
    for (const key of ['status', 'origin', 'relationship', 'category'] as const) {
      if (b[key] === undefined) continue;
      const value = text(b, key, 1, 80, true) ?? '';
      if (key === 'origin' && value === '') { out.origin = null; continue; }
      out[key] = value;
    }
    if (b.statusReason !== undefined) out.statusReason = text(b, 'statusReason', 3, 240) ?? '';
    return out;
  }

  app.post('/api/contacts', async (req, reply) => {
    const p = await requireAuth(req);
    need(p, 'contact.write');
    const b = (req.body ?? {}) as Record<string, unknown>;
    if(b.confirmSimilar!==undefined&&typeof b.confirmSimilar!=='boolean') bad('Confirmação de similaridade inválida');
    const confirmSimilar=b.confirmSimilar===true;
    const v = validateContactBody(b, false);
    if (HEALTH_KEYS.some((k) => b[k] !== undefined) && p.orgType !== 'saude') bad('Dados de saúde só estão disponíveis para organizações Saúde');
    const professional=validateProfessional(b,false);
    const managerId = b.accountManagerId === undefined || b.accountManagerId === null || b.accountManagerId === ''
      ? null : uuidParam(b.accountManagerId);
    if (managerId) need(p, 'contact.read');
    if (SENSITIVE_KEYS.some((k) => b[k] !== undefined && b[k] !== null && b[k] !== '')) {
      need(p, 'contact.sensitive.read');
    }
    try {
      const card = await withTenant(pool, p.orgId, async (c) => {
        await lockContactCreation(c,p.orgId);
        const defaults = await contactQualificationDefaults(c, p.orgId);
        const status = v.status ?? defaults.status;
        const relationship = v.relationship ?? defaults.relationship;
        const category = v.category ?? defaults.category;
        for (const [kind, value] of [['status',status],['relationship',relationship],['category',category]] as const) await requireContactOption(c,p.orgId,kind,value);
        if (v.origin) await requireContactOption(c,p.orgId,'origin',v.origin);
        if (managerId && !(await c.query("SELECT 1 FROM public.users WHERE id=$1 AND organization_id=$2 AND status='ativo'",[managerId,p.orgId])).rowCount) {
          bad('Gerente de contas ativo não encontrado nesta organização');
        }
        if(!confirmSimilar) {
          const matches=await findSimilarContacts(c,p,v);
          if(matches.length) throw new HttpError(409,'similar_contact','Há contatos parecidos. Revise antes de criar outro cadastro.',{items:presentSimilarContacts(matches,p)});
        }
        const id = (await c.query<{ id: string }>(
          `INSERT INTO public.contacts (organization_id, full_name, phone_digits, email_norm, email_type, birth_date, account_manager_id, status, origin, relationship, category)
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id`,
          [p.orgId, v.fullName, v.phone, v.email ?? null, v.emailType ?? 'Individual', v.birthDate ?? null, managerId, status, v.origin ?? null, relationship, category])).rows[0].id;
        await saveProfessional(c,p,id,professional);
        await c.query(
          `INSERT INTO public.contact_status_history (organization_id, contact_id, previous_status, new_status, reason, actor_user_id)
           VALUES ($1, $2, NULL, $3, 'Cadastro criado manualmente', $4)`, [p.orgId, id, status, p.userId]);
        if (v.cpf || v.convenio || v.plano || v.sex) {
          await c.query(
            'INSERT INTO public.contact_sensitive (contact_id, organization_id, cpf_digits, convenio, plano, sex) VALUES ($1, $2, $3, $4, $5, $6)',
            [id, p.orgId, v.cpf ?? null, v.convenio ?? null, v.plano ?? null, v.sex ?? null]);
        }
        if (v.observations) await c.query(
          'INSERT INTO public.contact_observations (contact_id,organization_id,observation,updated_by) VALUES ($1,$2,$3,$4)',
          [id,p.orgId,v.observations,p.userId]);
        await audit(c, { orgId: p.orgId, actorId: p.userId, action: 'contact_created', objectType: 'contact', objectId: id });
        return contactCard(c, p, id);
      });
      return reply.code(201).send(card);
    } catch (err) {
      if(err instanceof HttpError&&err.code==='similar_contact') await withTenant(pool,p.orgId,c=>audit(c,{orgId:p.orgId,actorId:p.userId,action:'contact_similarity_blocked',objectType:'contact',detail:{by:'manual'}}));
      if ((err as { code?: string }).code === '23505') {
        const duplicate = await withTenant(pool, p.orgId, async (c) => (await c.query<{ id: string; full_name: string; match_field: string }>(
          `SELECT ct.id, ct.full_name,
                  CASE WHEN ct.phone_digits = $2 THEN 'telefone'
                       WHEN $4::text IS NOT NULL AND cs.cpf_digits = $4 THEN 'CPF'
                       ELSE 'e-mail individual' END AS match_field
           FROM public.contacts ct
           LEFT JOIN public.contact_sensitive cs ON cs.contact_id = ct.id AND cs.organization_id = ct.organization_id
           WHERE ct.organization_id = $1
             AND (ct.phone_digits = $2
              OR ($4::text IS NOT NULL AND cs.cpf_digits = $4)
              OR ($3::text IS NOT NULL AND $5::text = 'Individual' AND ct.email_norm = $3 AND ct.email_type = 'Individual'))
           ORDER BY CASE WHEN ct.phone_digits = $2 THEN 1
                         WHEN $4::text IS NOT NULL AND cs.cpf_digits = $4 THEN 2 ELSE 3 END
           LIMIT 1`, [p.orgId, v.phone, v.email ?? null, v.cpf ?? null, v.emailType ?? 'Individual'])).rows[0] ?? null);
        const details = duplicate && p.permissions.has('contact.read')
          ? { contactId: duplicate.id, fullName: duplicate.full_name, matchField: duplicate.match_field }
          : undefined;
        throw new HttpError(409, 'duplicate_contact', 'Telefone, CPF ou e-mail individual já cadastrado', details);
      }
      throw err;
    }
  });

  app.get('/api/contacts/:id', async (req) => {
    const p = await requireAuth(req);
    need(p, 'contact.read');
    const id = uuidParam((req.params as Record<string, string>).id);
    return withTenant(pool, p.orgId, async (c) => {
      const card = await contactCard(c, p, id);
      if (p.permissions.has('contact.sensitive.read')) {
        await audit(c, { orgId: p.orgId, actorId: p.userId, action: 'contact_viewed', objectType: 'contact', objectId: id });
      }
      return card;
    });
  });

  app.get('/api/contacts/:id/status-history', async (req) => {
    const p = await requireAuth(req);
    need(p, 'contact.read');
    const id = uuidParam((req.params as Record<string, string>).id);
    return withTenant(pool, p.orgId, async (c) => {
      if (!(await c.query('SELECT 1 FROM public.contacts WHERE id=$1', [id])).rowCount) {
        throw new HttpError(404, 'not_found', 'Contato não encontrado');
      }
      const items = (await c.query(
        `SELECT h.previous_status AS "previousStatus", h.new_status AS "newStatus", h.reason,
                COALESCE(u.full_name,'Sistema') AS "actorName", h.created_at AS "createdAt"
         FROM public.contact_status_history h
         LEFT JOIN public.users u ON u.id=h.actor_user_id AND u.organization_id=h.organization_id
         WHERE h.organization_id=$1 AND h.contact_id=$2 ORDER BY h.created_at DESC, h.id DESC LIMIT 100`, [p.orgId,id])).rows;
      return { items };
    });
  });

  app.get('/api/contacts/:id/change-history', async (req) => {
    const p = await requireAuth(req);
    need(p, 'contact.read');
    const id = uuidParam((req.params as Record<string, string>).id);
    return withTenant(pool, p.orgId, async (c) => {
      if (!(await c.query('SELECT 1 FROM public.contacts WHERE id=$1', [id])).rowCount) {
        throw new HttpError(404, 'not_found', 'Contato não encontrado');
      }
      const visibleFields = [
        'fullName','phone','email','emailType','birthDate','status','origin','relationship','category',
        'professionalActivity','companyId','jobTitle','workMobile','workPhone','workEmail',
        ...(p.permissions.has('contact.sensitive.read') ? ['cpf','observations'] : []),
        ...(p.permissions.has('contact.sensitive.read') && p.orgType === 'saude' ? ['convenio','plano','sex'] : []),
      ];
      const rows = (await c.query<{ changed_fields: string[]; actor_name: string; created_at: Date }>(
        `SELECT ARRAY(SELECT field FROM unnest(h.changed_fields) AS field WHERE field=ANY($3::text[])) AS changed_fields,
                u.full_name AS actor_name, h.created_at
           FROM public.contact_change_history h
           JOIN public.users u ON u.id=h.actor_user_id AND u.organization_id=h.organization_id
          WHERE h.organization_id=$1 AND h.contact_id=$2
            AND h.changed_fields && $3::text[]
          ORDER BY h.created_at DESC,h.id DESC LIMIT 100`, [p.orgId,id,visibleFields])).rows;
      return { items: rows.map((row) => ({
        fields: row.changed_fields,
        actorName: row.actor_name,
        createdAt: row.created_at,
      })) };
    });
  });

  app.get('/api/contacts/:id/first-contact-history', async (req) => {
    const p = await requireAuth(req);
    need(p, 'contact.read');
    const id = uuidParam((req.params as Record<string, string>).id);
    return withTenant(pool, p.orgId, async (c) => {
      if (!(await c.query('SELECT 1 FROM public.contacts WHERE id=$1', [id])).rowCount) {
        throw new HttpError(404, 'not_found', 'Contato não encontrado');
      }
      const items = (await c.query(
        `SELECT h.kind, h.occurred_at AS "occurredAt", u.full_name AS "actorName"
         FROM public.contact_first_contact_history h
         LEFT JOIN public.users u ON u.id=h.actor_user_id AND u.organization_id=h.organization_id
         WHERE h.organization_id=$1 AND h.contact_id=$2 ORDER BY h.occurred_at DESC, h.id DESC LIMIT 100`, [p.orgId,id])).rows;
      return { items };
    });
  });

  app.get('/api/contacts/:id/marketing-consent/history', async (req) => {
    const p = await requireAuth(req);
    need(p, 'contact.read');
    const id = uuidParam((req.params as Record<string, string>).id);
    return withTenant(pool, p.orgId, async (c) => {
      if (!(await c.query('SELECT 1 FROM public.contacts WHERE id=$1', [id])).rowCount) {
        throw new HttpError(404, 'not_found', 'Contato não encontrado');
      }
      const items = (await c.query(
        `SELECT e.revision, e.event_type AS "eventType", e.collection_channel AS channel,
                e.occurred_at AS "occurredAt", COALESCE(u.full_name,'Sistema') AS "actorName"
           FROM public.contact_marketing_consent_events e
           LEFT JOIN public.users u ON u.id=e.actor_user_id AND u.organization_id=e.organization_id
          WHERE e.organization_id=$1 AND e.contact_id=$2
          ORDER BY e.revision DESC LIMIT 100`, [p.orgId,id])).rows;
      return { items };
    });
  });

  app.put('/api/contacts/:id/marketing-consent', async (req) => {
    const p = await requireAuth(req);
    need(p, 'contact.write');
    const id = uuidParam((req.params as Record<string, string>).id);
    const b = (req.body ?? {}) as Record<string, unknown>;
    const granted = b.granted;
    if (typeof granted !== 'boolean') bad('Informe se o contato concedeu consentimento');
    const allowedChannels = ['whatsapp','chatbot','manual'];
    const channel = granted ? b.channel : 'manual';
    if (granted && (typeof channel !== 'string' || !allowedChannels.includes(channel))) {
      bad('Informe o canal em que o consentimento foi coletado');
    }
    if (!granted && b.channel !== undefined && b.channel !== 'manual') bad('A revogação deve ser registrada manualmente');
    const collectionChannel = granted ? channel as 'whatsapp'|'chatbot'|'manual' : 'manual';
    return withTenant(pool, p.orgId, async (c) => {
      if (!(await c.query('SELECT id FROM public.contacts WHERE id=$1 FOR UPDATE', [id])).rowCount) {
        throw new HttpError(404, 'not_found', 'Contato não encontrado');
      }
      const current = (await c.query<{revision:number;event_type:string;collection_channel:string|null;occurred_at:Date}>(
        `SELECT revision,event_type,collection_channel,occurred_at FROM public.contact_marketing_consent_events
          WHERE organization_id=$1 AND contact_id=$2 ORDER BY revision DESC LIMIT 1`, [p.orgId,id])).rows[0];
      const nextType = granted ? 'granted' : 'revoked';
      if (current?.event_type !== nextType || (granted && current.collection_channel !== collectionChannel)) {
        await c.query(
          `INSERT INTO public.contact_marketing_consent_events
             (organization_id,contact_id,revision,event_type,collection_channel,actor_user_id)
           VALUES ($1,$2,$3,$4,$5,$6)`, [p.orgId,id,(current?.revision ?? 0)+1,nextType,collectionChannel,p.userId]);
        await audit(c, { orgId:p.orgId, actorId:p.userId, action:'contact_marketing_consent_changed',
          objectType:'contact', objectId:id, detail:{ status:nextType, ...(granted ? { channel:collectionChannel } : {}) } });
      }
      const latest = (await c.query<{revision:number;event_type:string;collection_channel:string|null;occurred_at:Date}>(
        `SELECT revision,event_type,collection_channel,occurred_at FROM public.contact_marketing_consent_events
          WHERE organization_id=$1 AND contact_id=$2 ORDER BY revision DESC LIMIT 1`, [p.orgId,id])).rows[0];
      return { status: latest?.event_type ?? 'not_recorded', channel:latest?.event_type==='granted'?latest.collection_channel:null,
        recordedAt:latest?.occurred_at ?? null };
    });
  });

  app.post('/api/contacts/:id/first-contact/remove', async (req) => {
    const p = await requireAuth(req);
    need(p, 'contact.write');
    const id = uuidParam((req.params as Record<string, string>).id);
    return withTenant(pool, p.orgId, async (c) => {
      const current = (await c.query<{ first_contact_active: boolean; first_contact_at: Date | null }>(
        'SELECT first_contact_active, first_contact_at FROM public.contacts WHERE id=$1 FOR UPDATE', [id])).rows[0];
      if (!current) throw new HttpError(404, 'not_found', 'Contato não encontrado');
      if (current.first_contact_active) {
        await c.query('UPDATE public.contacts SET first_contact_active=false, first_contact_removed_at=now() WHERE id=$1', [id]);
        await c.query(
          `INSERT INTO public.contact_first_contact_history (organization_id,contact_id,kind,actor_user_id)
           VALUES ($1,$2,'manually_removed',$3)`, [p.orgId,id,p.userId]);
        await audit(c, { orgId:p.orgId, actorId:p.userId, action:'contact_first_contact_removed', objectType:'contact', objectId:id });
      }
      return { firstContact:false, firstContactAt:current.first_contact_at };
    });
  });

  app.patch('/api/contacts/:id', async (req) => {
    const p = await requireAuth(req);
    need(p, 'contact.write');
    const id = uuidParam((req.params as Record<string, string>).id);
    const b = (req.body ?? {}) as Record<string, unknown>;
    if (Object.hasOwn(b, 'accountManagerId')) throw new HttpError(403, 'manager_change_forbidden', 'Alterar gerente de contas depende de permissão ainda não definida');
    const v = validateContactBody(b, true);
    if (HEALTH_KEYS.some((k) => b[k] !== undefined) && p.orgType !== 'saude') bad('Dados de saúde só estão disponíveis para organizações Saúde');
    const professional=validateProfessional(b,true);
    if (SENSITIVE_KEYS.some((k) => b[k] !== undefined)) need(p, 'contact.sensitive.read');
    try {
      return await withTenant(pool, p.orgId, async (c) => {
        const current = (await c.query<{
          full_name:string;phone_digits:string;email_norm:string|null;email_type:string;birth_date:string|null;
          status:string;origin:string|null;relationship:string;category:string;
        }>(
          `SELECT full_name,phone_digits,email_norm,email_type,to_char(birth_date,'YYYY-MM-DD') AS birth_date,
                  status,origin,relationship,category
             FROM public.contacts WHERE id = $1 FOR UPDATE`, [id])).rows[0];
        if (!current) {
          throw new HttpError(404, 'not_found', 'Contato não encontrado');
        }
        const changedFields = new Set<string>();
        const track = (field:string, touched:boolean, before:unknown, after:unknown) => {
          if (touched && (before ?? null) !== (after ?? null)) changedFields.add(field);
        };
        track('fullName',v.fullName!==undefined,current.full_name,v.fullName);
        track('phone',v.phone!==undefined,current.phone_digits,v.phone);
        track('email',v.email!==undefined,current.email_norm,v.email);
        track('emailType',v.emailType!==undefined,current.email_type,v.emailType);
        track('birthDate',b.birthDate!==undefined,current.birth_date,v.birthDate);
        track('status',v.status!==undefined,current.status,v.status);
        track('origin',b.origin!==undefined,current.origin,v.origin);
        track('relationship',v.relationship!==undefined,current.relationship,v.relationship);
        track('category',v.category!==undefined,current.category,v.category);

        if (SENSITIVE_KEYS.some((key) => b[key] !== undefined)) {
          const sensitive = (await c.query<{cpf_digits:string|null;convenio:string|null;plano:string|null;sex:string|null}>(
            'SELECT cpf_digits,convenio,plano,sex FROM public.contact_sensitive WHERE organization_id=$1 AND contact_id=$2', [p.orgId,id])).rows[0];
          track('cpf',b.cpf!==undefined,sensitive?.cpf_digits,v.cpf);
          track('convenio',b.convenio!==undefined,sensitive?.convenio,v.convenio);
          track('plano',b.plano!==undefined,sensitive?.plano,v.plano);
          track('sex',b.sex!==undefined,sensitive?.sex,v.sex);
          if (b.observations !== undefined) {
            const previous = (await c.query<{observation:string}>(
              'SELECT observation FROM public.contact_observations WHERE organization_id=$1 AND contact_id=$2', [p.orgId,id])).rows[0]?.observation ?? null;
            track('observations',true,previous,v.observations);
          }
        }

        const professionalFields: Array<[string,string]> = [
          ['professionalActivity','activity'],['companyId','company_id'],['jobTitle','job_title'],
          ['workMobile','work_mobile_digits'],['workPhone','work_phone_digits'],['workEmail','work_email_norm'],
        ];
        if (Object.keys(professional).length) {
          const previous = (await c.query<Record<string,unknown>>(
            `SELECT activity,company_id,job_title,work_mobile_digits,work_phone_digits,work_email_norm
               FROM public.contact_professional WHERE organization_id=$1 AND contact_id=$2`, [p.orgId,id])).rows[0] ?? {};
          for (const [field,column] of professionalFields) {
            if (Object.hasOwn(professional,field === 'professionalActivity' ? 'activity' : field)) {
              const key = field === 'professionalActivity' ? 'activity' : field;
              track(field,true,previous[column],professional[key]);
            }
          }
        }
        for (const kind of ['status','origin','relationship','category'] as const) {
          const value=v[kind];
          if (value && value!==current[kind]) await requireContactOption(c,p.orgId,kind,value);
        }
        const before = current;
        if (v.status !== undefined && v.status !== before.status && !v.statusReason) bad('Informe o motivo da mudança de status');
        if (v.status === undefined && b.statusReason !== undefined) bad('Motivo de status sem mudança de status');
        await c.query(
          `UPDATE public.contacts SET full_name = COALESCE($2, full_name), phone_digits = COALESCE($3, phone_digits),
                  email_norm = CASE WHEN $4::boolean THEN $5 ELSE email_norm END,
                  status = COALESCE($6, status), origin = CASE WHEN $7::boolean THEN $8 ELSE origin END,
                  relationship = COALESCE($9, relationship), category = COALESCE($10, category),
                  email_type = COALESCE($11, email_type), birth_date = CASE WHEN $12::boolean THEN $13::date ELSE birth_date END, updated_at = now()
           WHERE id = $1`,
          [id, v.fullName ?? null, v.phone ?? null, v.email !== undefined, v.email ?? null, v.status ?? null,
            b.origin !== undefined, v.origin ?? null, v.relationship ?? null, v.category ?? null, v.emailType ?? null,
            b.birthDate !== undefined, v.birthDate ?? null]);
        if (v.status !== undefined && v.status !== before.status) {
          await c.query(
            `INSERT INTO public.contact_status_history (organization_id, contact_id, previous_status, new_status, reason, actor_user_id)
             VALUES ($1,$2,$3,$4,$5,$6)`, [p.orgId,id,before.status,v.status,v.statusReason,p.userId]);
        }
        if (SENSITIVE_KEYS.some((k) => b[k] !== undefined)) {
          if (b.observations !== undefined) {
            if (v.observations === null) {
              await c.query('DELETE FROM public.contact_observations WHERE contact_id=$1 AND organization_id=$2',[id,p.orgId]);
            } else {
              await c.query(
                `INSERT INTO public.contact_observations (contact_id,organization_id,observation,updated_by)
                 VALUES ($1,$2,$3,$4) ON CONFLICT (contact_id) DO UPDATE SET observation=EXCLUDED.observation,updated_by=EXCLUDED.updated_by,updated_at=now()`,
                [id,p.orgId,v.observations,p.userId]);
            }
          }
          if (SENSITIVE_KEYS.some((k) => k !== 'observations' && b[k] !== undefined)) {
          const cur = (await c.query('SELECT cpf_digits, convenio, plano, sex FROM public.contact_sensitive WHERE contact_id = $1', [id])).rows[0];
          await c.query(
            `INSERT INTO public.contact_sensitive (contact_id, organization_id, cpf_digits, convenio, plano, sex)
             VALUES ($1, $2, $3, $4, $5, $6)
             ON CONFLICT (contact_id) DO UPDATE SET cpf_digits = EXCLUDED.cpf_digits, convenio = EXCLUDED.convenio,
               plano = EXCLUDED.plano, sex = EXCLUDED.sex, updated_at = now()`,
            [id, p.orgId,
              b.cpf !== undefined ? v.cpf ?? null : cur?.cpf_digits ?? null,
              b.convenio !== undefined ? v.convenio ?? null : cur?.convenio ?? null,
              b.plano !== undefined ? v.plano ?? null : cur?.plano ?? null,
              b.sex !== undefined ? v.sex ?? null : cur?.sex ?? null]);
          }
        }
        await saveProfessional(c,p,id,professional);
        if (changedFields.size) {
          await c.query(
            `INSERT INTO public.contact_change_history (organization_id,contact_id,actor_user_id,changed_fields)
             VALUES ($1,$2,$3,$4)`, [p.orgId,id,p.userId,[...changedFields]]);
        }
        await audit(c, { orgId: p.orgId, actorId: p.userId, action: 'contact_updated', objectType: 'contact', objectId: id,
          detail: { fields: Object.keys(b).length } });
        return contactCard(c, p, id);
      });
    } catch (err) {
      if ((err as { code?: string }).code === '23505') throw new HttpError(409, 'duplicate_contact', 'Telefone, CPF ou e-mail individual já cadastrado');
      throw err;
    }
  });

  app.get('/api/contacts/:id/history', async (req) => {
    const p = await requireAuth(req);
    need(p, 'contact.read');
    const id = uuidParam((req.params as Record<string, string>).id);
    const vis = visibility(p, 'c', 2);
    // CONV-37 (contrato local): com `q`, busca por palavra no corpo das mensagens dos protocolos visíveis.
    // Sem `q`, a resposta é a de antes. O termo nunca vai para auditoria, logs nem mensagens de erro.
    assertSingleQueryParams(req.url, ['q']);
    const hasQ = new URL(req.url, 'http://localhost').searchParams.has('q');
    if (hasQ) {
      need(p, 'conv.view');
      const term = scalarQuery(req.query as Record<string, unknown>, 'q').trim();
      const len = Array.from(term).length;
      if (len < 2 || len > 100) bad('Termo de busca (q) deve ter de 2 a 100 caracteres');
      return withTenant(pool, p.orgId, async (c) => {
        // CONV-37 (MK-25, referência uHist): todos os hits de mensagem nos 50 protocolos visíveis mais recentes
        // (mesmo conjunto do índice). Protocolos do mais recente ao mais antigo; hits de cada protocolo em ordem
        // cronológica. strpos recebe o termo como texto, sem LIKE: % e _ são literais.
        const termParam = `$${vis.params.length + 2}::text`;
        const rows = (await c.query<{ id: string; status: string; opened_at: Date; closed_at: Date | null; queue_name: string;
          channel_name: string; assigned_name: string | null; message_id: string; direction: string;
          message_created_at: Date; excerpt: string }>(
          `WITH protos AS (
             SELECT c.id, c.status, c.opened_at, c.closed_at, q.name AS queue_name, ch.name AS channel_name, u.full_name AS assigned_name
             FROM public.conversations c
             JOIN public.queues q ON q.id = c.queue_id
             JOIN public.channels ch ON ch.id = c.channel_id
             LEFT JOIN public.users u ON u.id = c.assigned_user_id
             WHERE c.contact_id = $1 AND ${vis.sql}
             ORDER BY c.opened_at DESC, c.id DESC LIMIT 50
           )
           SELECT pr.id, pr.status, pr.opened_at, pr.closed_at, pr.queue_name, pr.channel_name, pr.assigned_name,
                  m.id AS message_id, m.direction, m.created_at AS message_created_at,
                  substring(m.body FROM greatest(1, strpos(lower(m.body), lower(${termParam})) - 40) FOR 160) AS excerpt
           FROM protos pr
           JOIN public.messages m ON m.conversation_id = pr.id
           WHERE strpos(lower(m.body), lower(${termParam})) > 0
           ORDER BY pr.opened_at DESC, pr.id DESC, m.created_at ASC, m.id ASC`, [id, ...vis.params, term])).rows;
        return {
          items: rows.map((r) => ({
            id: r.id, status: r.status, openedAt: r.opened_at, closedAt: r.closed_at, queueName: r.queue_name,
            channelName: r.channel_name, assignedName: r.assigned_name ?? null, transferred: false,
            matchedMessage: { id: r.message_id, direction: r.direction, createdAt: r.message_created_at, excerpt: r.excerpt },
          })),
        };
      });
    }
    return withTenant(pool, p.orgId, async (c) => {
      const rows = (await c.query(
        `SELECT c.id, c.status, c.opened_at, c.closed_at, q.name AS queue_name, ch.name AS channel_name, u.full_name AS assigned_name
         FROM public.conversations c JOIN public.queues q ON q.id = c.queue_id
         JOIN public.channels ch ON ch.id = c.channel_id
         LEFT JOIN public.users u ON u.id = c.assigned_user_id
         WHERE c.contact_id = $1 AND ${vis.sql} ORDER BY c.opened_at DESC LIMIT 50`, [id, ...vis.params])).rows;
      // C-12, decisão A: a conversa transferida por mim some do histórico; fica só o registro "Transferida por…", sem protocolo.
      const transferred = (await c.query<{ created_at: Date }>(
        `SELECT h.created_at FROM public.conversation_hidden h
         JOIN public.conversations c ON c.id = h.conversation_id
         WHERE h.user_id = $1 AND c.contact_id = $2 ORDER BY h.created_at DESC LIMIT 50`, [p.userId, id])).rows;
      return {
        items: [
          ...rows.map((r) => ({ id: r.id, status: r.status, openedAt: r.opened_at, closedAt: r.closed_at, queueName: r.queue_name,
            channelName: r.channel_name, assignedName: r.assigned_name ?? null, transferred: false })),
          ...transferred.map((t) => ({ id: null, status: null, openedAt: t.created_at, closedAt: null, queueName: null, transferred: true, label: 'Transferida por você' })),
        ],
      };
    });
  });

  // ---------- Transferência (C-12, decisão A) ----------
  // Só quem tem a conversa atribuída transfere. Após transferir, o remetente perde a visão do protocolo
  // (mesmo com exceções de escopo) e mantém só o registro "Transferida por…" no histórico do contato.
  app.post('/api/conversations/:id/transfer', async (req) => {
    const p = await requireAuth(req);
    need(p, 'conv.transfer');
    const id = uuidParam((req.params as Record<string, string>).id);
    const b = (req.body ?? {}) as Record<string, unknown>;
    if (b.to !== 'user' && b.to !== 'queue') bad('Destino inválido (to: user ou queue)');
    const toUser = b.to === 'user';
    if (toUser && (typeof b.userId !== 'string' || !UUID.test(b.userId))) bad('userId inválido');
    if (!toUser && (typeof b.queueId !== 'string' || !UUID.test(b.queueId))) bad('queueId inválido');
    const targetUserId = toUser ? (b.userId as string) : null;
    const targetQueueId = toUser ? null : (b.queueId as string);
    const vis = visibility(p, 'c', 2);
    return withTenant(pool, p.orgId, async (c) => {
      const conv = (await c.query<{ status: string; assigned_user_id: string | null; channel_id: string; queue_id: string }>(
        `SELECT c.status, c.assigned_user_id, c.channel_id, c.queue_id FROM public.conversations c
         WHERE c.id = $1 AND ${vis.sql} FOR UPDATE`, [id, ...vis.params])).rows[0];
      if (!conv) throw new HttpError(404, 'not_found', 'Recurso não encontrado');
      if (conv.status !== 'em_atendimento' || conv.assigned_user_id !== p.userId) {
        throw new HttpError(409, 'conversation_not_available', 'Só o agente atribuído pode transferir a conversa');
      }
      let upd: { status: string; version: number };
      if (targetUserId) {
        if (targetUserId === p.userId) bad('Escolha outro agente de destino');
        const t = await loadUserAccess(c, targetUserId);
        // O destino precisa enxergar a conversa depois de receber: ativo, perfil com visão e escopo de canal e fila.
        const eligible = !!t && t.userActive && t.profileActive && t.conversationView !== 'none' && t.permissions.has('conv.view')
          && (t.permissions.has('channels.view_all') || t.channels.some((x) => x.id === conv.channel_id))
          && (t.permissions.has('queues.view_all') || t.queues.some((x) => x.id === conv.queue_id));
        if (!eligible) throw new HttpError(400, 'transfer_target_invalid', 'O destino não tem acesso a esta conversa');
        upd = (await c.query<{ status: string; version: number }>(
          `UPDATE public.conversations SET assigned_user_id = $2, updated_at = now(), version = version + 1
           WHERE id = $1 RETURNING status, version`, [id, targetUserId])).rows[0];
        await c.query('DELETE FROM public.conversation_hidden WHERE conversation_id = $1 AND user_id = $2', [id, targetUserId]);
      } else {
        const sameChannel = (await c.query('SELECT 1 FROM public.queues WHERE id = $1 AND channel_id = $2', [targetQueueId, conv.channel_id])).rowCount;
        if (!sameChannel) throw new HttpError(400, 'transfer_target_invalid', 'A fila de destino precisa estar no mesmo canal');
        upd = (await c.query<{ status: string; version: number }>(
          `UPDATE public.conversations SET status = 'fila', assigned_user_id = NULL, queue_id = $2,
                  updated_at = now(), version = version + 1
           WHERE id = $1 RETURNING status, version`, [id, targetQueueId])).rows[0];
      }
      await c.query(
        `INSERT INTO public.conversation_hidden (organization_id, conversation_id, user_id) VALUES ($1, $2, $3)
         ON CONFLICT DO NOTHING`, [p.orgId, id, p.userId]);
      await c.query(
        `INSERT INTO public.conversation_events (organization_id, conversation_id, kind, actor_user_id, label)
         VALUES ($1, $2, 'transferida', $3, 'Conversa transferida')`, [p.orgId, id, p.userId]);
      await audit(c, { orgId: p.orgId, actorId: p.userId, action: 'conversation_transferred', objectType: 'conversation', objectId: id,
        detail: { by: toUser ? 'user' : 'queue', version: upd.version } });
      return { id, status: upd.status, version: upd.version, assignedToMe: false, transferredTo: toUser ? 'user' : 'queue' };
    });
  });

  // ---------- Usuários e Acesso (REC §9 item 2; §11) ----------
  // Permissões: access.view lê; access.manage altera. O perfil Master é fixo (não editável nem removível)
  // e só o Master concede ou retira o perfil Master (REC §9 item 0).

  const UUID_ARRAY_MAX = 500;

  function uuidList(b: Record<string, unknown>, key: string): string[] {
    const v = b[key];
    if (!Array.isArray(v) || v.length > UUID_ARRAY_MAX || !v.every((x) => typeof x === 'string' && UUID.test(x))) {
      bad(`Lista inválida: ${key}`);
    }
    return [...new Set(v as string[])];
  }

  /** Confirma que todos os ids existem na organização (RLS restringe o SELECT ao tenant). */
  async function idsExist(c: pg.PoolClient, table: 'users' | 'channels' | 'queues', ids: string[]): Promise<boolean> {
    if (ids.length === 0) return true;
    const n = (await c.query<{ n: number }>(`SELECT count(*)::int AS n FROM public.${table} WHERE id = ANY($1::uuid[])`, [ids])).rows[0].n;
    return n === ids.length;
  }

  function profileInput(b: Record<string, unknown>) {
    const name = text(b, 'name', 3, 80) ?? '';
    if (!isConversationView(b.conversationView)) bad('Nível de visão inválido');
    const perms = b.permissions;
    if (!Array.isArray(perms) || !perms.every(isPermission)) bad('Permissão inválida');
    const active = typeof b.active === 'boolean' ? b.active : true;
    return { name, conversationView: b.conversationView as ConversationView, permissions: [...new Set(perms as Permission[])], active };
  }

  async function profileRow(c: pg.PoolClient, id: string) {
    const r = (await c.query(
      `SELECT pr.id, pr.name, pr.is_master, pr.active, pr.conversation_view,
              COALESCE((SELECT array_agg(pp.permission::text ORDER BY pp.permission)
                        FROM public.access_profile_permissions pp WHERE pp.profile_id = pr.id), '{}'::text[]) AS permissions,
              (SELECT count(*)::int FROM public.users u WHERE u.profile_id = pr.id) AS users_count
       FROM public.access_profiles pr WHERE pr.id = $1`, [id])).rows[0];
    if (!r) throw new HttpError(404, 'not_found', 'Perfil não encontrado');
    return {
      id: r.id, name: r.name, isMaster: r.is_master, active: r.active, conversationView: r.conversation_view,
      permissions: r.permissions as string[], usersCount: r.users_count as number,
    };
  }

  app.get('/api/access/catalog', async (req) => {
    const p = await requireAuth(req);
    need(p, 'access.view');
    return {
      permissions: PERMISSIONS.map((key) => ({ key, module: PERMISSION_CATALOG[key].module, label: PERMISSION_CATALOG[key].label })),
      conversationViews: (Object.keys(CONVERSATION_VIEW_LABELS) as ConversationView[]).map((key) => ({ key, label: CONVERSATION_VIEW_LABELS[key] })),
    };
  });

  app.get('/api/access/profiles', async (req) => {
    const p = await requireAuth(req);
    need(p, 'access.view');
    return withTenant(pool, p.orgId, async (c) => {
      const ids = (await c.query<{ id: string }>('SELECT id FROM public.access_profiles ORDER BY is_master DESC, name')).rows;
      return { items: await Promise.all(ids.map((r) => profileRow(c, r.id))) };
    });
  });

  app.post('/api/access/profiles', async (req, reply) => {
    const p = await requireAuth(req);
    need(p, 'access.manage');
    const input = profileInput((req.body ?? {}) as Record<string, unknown>);
    // PRM-R6: Validate that actor can grant all requested permissions and view levels.
    validatePermissionGrant(input.permissions, p.profile.isMaster, p.permissions);
    validateViewGrant(input.conversationView, p.profile.isMaster, p.conversationView);
    try {
      const card = await withTenant(pool, p.orgId, async (c) => {
        const id = (await c.query<{ id: string }>(
          `INSERT INTO public.access_profiles (organization_id, name, conversation_view, active)
           VALUES ($1, $2, $3, $4) RETURNING id`, [p.orgId, input.name, input.conversationView, input.active])).rows[0].id;
        await c.query(
          `INSERT INTO public.access_profile_permissions (organization_id, profile_id, permission)
           SELECT $1, $2, unnest($3::text[])`, [p.orgId, id, input.permissions]);
        await audit(c, { orgId: p.orgId, actorId: p.userId, action: 'access_profile_created', objectType: 'profile', objectId: id,
          detail: { permissions: input.permissions.length, conversationView: input.conversationView } });
        return profileRow(c, id);
      });
      return reply.code(201).send(card);
    } catch (err) {
      if ((err as { code?: string }).code === '23505') throw new HttpError(409, 'duplicate_name', 'Já existe perfil com este nome');
      throw err;
    }
  });

  app.put('/api/access/profiles/:id', async (req) => {
    const p = await requireAuth(req);
    need(p, 'access.manage');
    const id = uuidParam((req.params as Record<string, string>).id);
    const input = profileInput((req.body ?? {}) as Record<string, unknown>);
    // PRM-R6: Validate that actor can grant all requested permissions and view levels.
    validatePermissionGrant(input.permissions, p.profile.isMaster, p.permissions);
    validateViewGrant(input.conversationView, p.profile.isMaster, p.conversationView);
    try {
      return await withTenant(pool, p.orgId, async (c) => {
        const cur = (await c.query<{ is_master: boolean; name: string }>(
          'SELECT is_master, name FROM public.access_profiles WHERE id = $1 FOR UPDATE', [id])).rows[0];
        if (!cur) throw new HttpError(404, 'not_found', 'Perfil não encontrado');
        if (cur.is_master) throw new HttpError(409, 'master_fixed', 'O perfil Master é fixo e não pode ser alterado');
        if (!input.active && p.profile.id === id) throw new HttpError(409, 'self_lockout', 'Você não pode desativar o próprio perfil');
        await c.query('UPDATE public.access_profiles SET name = $2, conversation_view = $3, active = $4 WHERE id = $1',
          [id, input.name, input.conversationView, input.active]);
        await c.query('DELETE FROM public.access_profile_permissions WHERE profile_id = $1', [id]);
        await c.query(
          `INSERT INTO public.access_profile_permissions (organization_id, profile_id, permission)
           SELECT $1, $2, unnest($3::text[])`, [p.orgId, id, input.permissions]);
        await audit(c, { orgId: p.orgId, actorId: p.userId, action: 'access_profile_updated', objectType: 'profile', objectId: id,
          detail: { permissions: input.permissions.length, conversationView: input.conversationView, active: input.active } });
        return profileRow(c, id);
      });
    } catch (err) {
      if ((err as { code?: string }).code === '23505') throw new HttpError(409, 'duplicate_name', 'Já existe perfil com este nome');
      throw err;
    }
  });

  app.delete('/api/access/profiles/:id', async (req, reply) => {
    const p = await requireAuth(req);
    need(p, 'access.manage');
    const id = uuidParam((req.params as Record<string, string>).id);
    await withTenant(pool, p.orgId, async (c) => {
      const cur = (await c.query<{ is_master: boolean }>('SELECT is_master FROM public.access_profiles WHERE id = $1 FOR UPDATE', [id])).rows[0];
      if (!cur) throw new HttpError(404, 'not_found', 'Perfil não encontrado');
      if (cur.is_master) throw new HttpError(409, 'master_fixed', 'O perfil Master é fixo e não pode ser removido');
      // C-07: item em uso não é excluído; deve ser inativado.
      if ((await c.query('SELECT 1 FROM public.users WHERE profile_id = $1 LIMIT 1', [id])).rowCount) {
        throw new HttpError(409, 'profile_in_use', 'Perfil em uso: inative o perfil em vez de excluir');
      }
      await c.query('DELETE FROM public.access_profiles WHERE id = $1', [id]);
      await audit(c, { orgId: p.orgId, actorId: p.userId, action: 'access_profile_deleted', objectType: 'profile', objectId: id });
    });
    return reply.code(204).send();
  });

  async function groupRows(c: pg.PoolClient) {
    const rows = (await c.query(
      `SELECT g.id, g.name, g.is_equipe, g.active,
              ARRAY(SELECT gm.user_id::text FROM public.group_members gm WHERE gm.group_id = g.id ORDER BY gm.user_id) AS member_ids,
              ARRAY(SELECT gc.channel_id::text FROM public.group_channels gc WHERE gc.group_id = g.id ORDER BY gc.channel_id) AS channel_ids,
              ARRAY(SELECT gq.queue_id::text FROM public.group_queues gq WHERE gq.group_id = g.id ORDER BY gq.queue_id) AS queue_ids
       FROM public.access_groups g ORDER BY g.name`)).rows;
    return rows.map((r) => ({
      id: r.id, name: r.name, isEquipe: r.is_equipe, active: r.active,
      memberIds: r.member_ids as string[], channelIds: r.channel_ids as string[], queueIds: r.queue_ids as string[],
    }));
  }

  function groupInput(b: Record<string, unknown>) {
    const name = text(b, 'name', 3, 80) ?? '';
    return {
      name,
      isEquipe: typeof b.isEquipe === 'boolean' ? b.isEquipe : false,
      active: typeof b.active === 'boolean' ? b.active : true,
      memberIds: uuidList(b, 'memberIds'),
      channelIds: uuidList(b, 'channelIds'),
      queueIds: uuidList(b, 'queueIds'),
    };
  }

  async function writeGroupLinks(c: pg.PoolClient, orgId: string, groupId: string, g: ReturnType<typeof groupInput>) {
    await c.query('DELETE FROM public.group_members WHERE group_id = $1', [groupId]);
    await c.query('DELETE FROM public.group_channels WHERE group_id = $1', [groupId]);
    await c.query('DELETE FROM public.group_queues WHERE group_id = $1', [groupId]);
    if (g.memberIds.length) {
      await c.query('INSERT INTO public.group_members (organization_id, group_id, user_id) SELECT $1, $2, unnest($3::uuid[])', [orgId, groupId, g.memberIds]);
    }
    if (g.channelIds.length) {
      await c.query('INSERT INTO public.group_channels (organization_id, group_id, channel_id) SELECT $1, $2, unnest($3::uuid[])', [orgId, groupId, g.channelIds]);
    }
    if (g.queueIds.length) {
      await c.query('INSERT INTO public.group_queues (organization_id, group_id, queue_id) SELECT $1, $2, unnest($3::uuid[])', [orgId, groupId, g.queueIds]);
    }
  }

  async function checkGroupRefs(c: pg.PoolClient, g: ReturnType<typeof groupInput>): Promise<void> {
    if (!(await idsExist(c, 'users', g.memberIds))) bad('Usuário do grupo inválido');
    if (!(await idsExist(c, 'channels', g.channelIds))) bad('Canal do grupo inválido');
    if (!(await idsExist(c, 'queues', g.queueIds))) bad('Fila do grupo inválida');
  }

  app.get('/api/access/groups', async (req) => {
    const p = await requireAuth(req);
    need(p, 'access.view');
    return withTenant(pool, p.orgId, async (c) => ({ items: await groupRows(c) }));
  });

  app.post('/api/access/groups', async (req, reply) => {
    const p = await requireAuth(req);
    need(p, 'access.manage');
    const g = groupInput((req.body ?? {}) as Record<string, unknown>);
    try {
      const card = await withTenant(pool, p.orgId, async (c) => {
        await checkGroupRefs(c, g);
        // Scope validation: non-Master can only assign resources within their scope.
        if (!p.profile.isMaster) {
          validateScopeAssignment(g.channelIds, [], p.channelIds, p.permissions.has('channels.view_all'), 'canais');
          validateScopeAssignment(g.queueIds, [], p.queueIds, p.permissions.has('queues.view_all'), 'filas');
        }
        const id = (await c.query<{ id: string }>(
          'INSERT INTO public.access_groups (organization_id, name, is_equipe, active) VALUES ($1, $2, $3, $4) RETURNING id',
          [p.orgId, g.name, g.isEquipe, g.active])).rows[0].id;
        await writeGroupLinks(c, p.orgId, id, g);
        await audit(c, { orgId: p.orgId, actorId: p.userId, action: 'access_group_created', objectType: 'group', objectId: id,
          detail: { count: g.memberIds.length, channels: g.channelIds.length, queues: g.queueIds.length } });
        return (await groupRows(c)).find((x) => x.id === id);
      });
      return reply.code(201).send(card);
    } catch (err) {
      if ((err as { code?: string }).code === '23505') throw new HttpError(409, 'duplicate_name', 'Já existe grupo com este nome');
      throw err;
    }
  });

  app.put('/api/access/groups/:id', async (req) => {
    const p = await requireAuth(req);
    need(p, 'access.manage');
    const id = uuidParam((req.params as Record<string, string>).id);
    const g = groupInput((req.body ?? {}) as Record<string, unknown>);
    try {
      return await withTenant(pool, p.orgId, async (c) => {
        if (!(await c.query('SELECT 1 FROM public.access_groups WHERE id = $1 FOR UPDATE', [id])).rowCount) {
          throw new HttpError(404, 'not_found', 'Grupo não encontrado');
        }
        await checkGroupRefs(c, g);
        // Scope validation: non-Master can only assign resources within their scope (or retain existing invisible ones).
        if (!p.profile.isMaster) {
          const currentChannels = (await c.query<{ id: string }>('SELECT channel_id AS id FROM public.group_channels WHERE group_id = $1', [id])).rows.map(r => r.id);
          const currentQueues = (await c.query<{ id: string }>('SELECT queue_id AS id FROM public.group_queues WHERE group_id = $1', [id])).rows.map(r => r.id);
          const currentMembers = (await c.query<{ id: string }>('SELECT user_id AS id FROM public.group_members WHERE group_id = $1', [id])).rows.map(r => r.id);
          validateScopeAssignment(g.channelIds, currentChannels, p.channelIds, p.permissions.has('channels.view_all'), 'canais');
          validateScopeAssignment(g.queueIds, currentQueues, p.queueIds, p.permissions.has('queues.view_all'), 'filas');
          validateNoInvisibleMembersExpansion(
            g.memberIds,
            currentMembers,
            g.channelIds,
            g.queueIds,
            p.channelIds,
            p.queueIds,
            p.permissions.has('channels.view_all'),
            p.permissions.has('queues.view_all')
          );
        }
        await c.query('UPDATE public.access_groups SET name = $2, is_equipe = $3, active = $4 WHERE id = $1', [id, g.name, g.isEquipe, g.active]);
        await writeGroupLinks(c, p.orgId, id, g);
        await audit(c, { orgId: p.orgId, actorId: p.userId, action: 'access_group_updated', objectType: 'group', objectId: id,
          detail: { count: g.memberIds.length, channels: g.channelIds.length, queues: g.queueIds.length, active: g.active } });
        return (await groupRows(c)).find((x) => x.id === id);
      });
    } catch (err) {
      if ((err as { code?: string }).code === '23505') throw new HttpError(409, 'duplicate_name', 'Já existe grupo com este nome');
      throw err;
    }
  });

  app.get('/api/access/users', async (req) => {
    const p = await requireAuth(req);
    need(p, 'access.view');
    // Sem e-mail e sem dados pessoais além do nome: o administrador identifica pelo nome e pelo perfil.
    return withTenant(pool, p.orgId, async (c) => {
      const rows = (await c.query(
        `SELECT u.id, u.full_name, u.status, u.profile_id, pr.name AS profile_name, pr.is_master,
                ARRAY(SELECT gm.group_id::text FROM public.group_members gm WHERE gm.user_id = u.id ORDER BY gm.group_id) AS group_ids,
                ARRAY(SELECT uc.channel_id::text FROM public.user_channels uc WHERE uc.user_id = u.id ORDER BY uc.channel_id) AS channel_ids,
                ARRAY(SELECT uq.queue_id::text FROM public.user_queues uq WHERE uq.user_id = u.id ORDER BY uq.queue_id) AS queue_ids
         FROM public.users u JOIN public.access_profiles pr ON pr.id = u.profile_id
         ORDER BY u.full_name`)).rows;
      return {
        items: rows.map((r) => ({
          id: r.id, name: r.full_name, status: r.status,
          profile: { id: r.profile_id, name: r.profile_name, isMaster: r.is_master },
          groupIds: r.group_ids as string[], channelIds: r.channel_ids as string[], queueIds: r.queue_ids as string[],
          isSelf: r.id === p.userId,
        })),
      };
    });
  });

  app.put('/api/access/users/:id', async (req) => {
    const p = await requireAuth(req);
    need(p, 'access.manage');
    const id = uuidParam((req.params as Record<string, string>).id);
    const b = (req.body ?? {}) as Record<string, unknown>;
    const profileId = typeof b.profileId === 'string' && UUID.test(b.profileId) ? b.profileId : null;
    if (!profileId) bad('profileId inválido');
    if (b.status !== 'ativo' && b.status !== 'inativo') bad('Status inválido');
    const status = b.status as string;
    const fullName = b.fullName !== undefined ? text(b, 'fullName', 3, 120) ?? '' : undefined;
    const groupIds = uuidList(b, 'groupIds');
    const channelIds = uuidList(b, 'channelIds');
    const queueIds = uuidList(b, 'queueIds');

    return withTenant(pool, p.orgId, async (c) => {
      // Serializa alterações de acesso dentro da organização para que duas remoções de Master
      // não contem, ao mesmo tempo, a mesma visão desatualizada de outros Masters ativos.
      // O lock transacional no PostgreSQL cobre todas as instâncias da API.
      await c.query(
        "SELECT pg_advisory_xact_lock(hashtextextended('doctorsale:access-users:' || $1::text, 0))",
        [p.orgId],
      );
      const cur = (await c.query<{ profile_id: string; status: string; is_master: boolean; profile_name: string }>(
        `SELECT u.profile_id, u.status, pr.is_master, pr.name AS profile_name
         FROM public.users u JOIN public.access_profiles pr ON pr.id = u.profile_id WHERE u.id = $1 FOR UPDATE OF u`, [id])).rows[0];
      if (!cur) throw new HttpError(404, 'not_found', 'Usuário não encontrado');
      const target = (await c.query<{ name: string; is_master: boolean; active: boolean; grants_manage: boolean; grants_view: boolean; conversation_view: ConversationView; permissions: string[] }>(
        `SELECT pr.name, pr.is_master, pr.active, pr.conversation_view,
                EXISTS (SELECT 1 FROM public.access_profile_permissions pp WHERE pp.profile_id = pr.id AND pp.permission = 'access.manage') AS grants_manage,
                EXISTS (SELECT 1 FROM public.access_profile_permissions pp WHERE pp.profile_id = pr.id AND pp.permission = 'access.view') AS grants_view,
                COALESCE((SELECT array_agg(pp.permission::text ORDER BY pp.permission)
                          FROM public.access_profile_permissions pp WHERE pp.profile_id = pr.id), '{}'::text[]) AS permissions
         FROM public.access_profiles pr WHERE pr.id = $1`, [profileId])).rows[0];
      if (!target) bad('Perfil inválido');
      if (!target.active) throw new HttpError(409, 'profile_inactive', 'Perfil inativo não pode ser atribuído');

      // Perfil Master: só o Master altera o perfil Master e seus vínculos (REC §9 item 0).
      if ((cur.is_master || target.is_master) && !p.profile.isMaster) {
        throw new HttpError(403, 'master_only', 'Somente o Master altera o perfil Master');
      }

      // PRM-R6: Validate that actor can assign target profile (non-Master can only assign profiles with permissions they have).
      if (!p.profile.isMaster) {
        validatePermissionGrant(target.permissions as Permission[], false, p.permissions);
        validateViewGrant(target.conversation_view, false, p.conversationView);
      }
      // Sempre existe ao menos um Master ativo (REC §9 item 0).
      const keepsMaster = target.is_master && status === 'ativo';
      if (cur.is_master && cur.status === 'ativo' && !keepsMaster) {
        const others = (await c.query<{ n: number }>(
          `SELECT count(*)::int AS n FROM public.users u JOIN public.access_profiles pr ON pr.id = u.profile_id
           WHERE pr.is_master AND u.status = 'ativo' AND u.id <> $1`, [id])).rows[0].n;
        if (others === 0) throw new HttpError(409, 'last_master', 'Deve existir ao menos um Master ativo');
      }
      // Não se tranca fora: manter gestão sem leitura ainda impediria abrir as telas de acesso.
      if (id === p.userId && (status !== 'ativo' || !target.grants_manage || !target.grants_view)) {
        throw new HttpError(409, 'self_lockout', 'Você não pode inativar a si mesmo nem remover seu acesso de consulta e gestão');
      }
      if (!(await idsExist(c, 'channels', channelIds)) || !(await idsExist(c, 'queues', queueIds))) bad('Canal ou fila inválidos');
      const validGroups = (await c.query<{ n: number }>('SELECT count(*)::int AS n FROM public.access_groups WHERE id = ANY($1::uuid[])', [groupIds])).rows[0].n;
      if (validGroups !== groupIds.length) bad('Grupo inválido');

      // Scope validation: non-Master can only assign resources within their scope (or retain existing invisible ones).
      if (!p.profile.isMaster) {
        const currentChannels = (await c.query<{ id: string }>('SELECT channel_id AS id FROM public.user_channels WHERE user_id = $1', [id])).rows.map(r => r.id);
        const currentQueues = (await c.query<{ id: string }>('SELECT queue_id AS id FROM public.user_queues WHERE user_id = $1', [id])).rows.map(r => r.id);
        const currentGroupIds = (await c.query<{ id: string }>('SELECT group_id AS id FROM public.group_members WHERE user_id = $1', [id])).rows.map(r => r.id);
        validateScopeAssignment(channelIds, currentChannels, p.channelIds, p.permissions.has('channels.view_all'), 'canais');
        validateScopeAssignment(queueIds, currentQueues, p.queueIds, p.permissions.has('queues.view_all'), 'filas');

        // Validate that new groups don't provide access outside manager's scope
        const newGroupIds = groupIds.filter(gid => !currentGroupIds.includes(gid));
        if (newGroupIds.length > 0) {
          const groupResources = (await c.query<{ channel_id: string; queue_id: string }>(
            `(SELECT channel_id, NULL AS queue_id FROM public.group_channels WHERE group_id = ANY($1::uuid[]))
             UNION ALL
             (SELECT NULL AS channel_id, queue_id FROM public.group_queues WHERE group_id = ANY($1::uuid[]))`,
            [newGroupIds])).rows;
          const newChannelIds = groupResources.filter(r => r.channel_id).map(r => r.channel_id!);
          const newQueueIds = groupResources.filter(r => r.queue_id).map(r => r.queue_id!);
          validateScopeAssignment(newChannelIds, [], p.channelIds, p.permissions.has('channels.view_all'), 'canais de grupo');
          validateScopeAssignment(newQueueIds, [], p.queueIds, p.permissions.has('queues.view_all'), 'filas de grupo');
        }
      }

      await c.query(
        'UPDATE public.users SET full_name = COALESCE($2, full_name), status = $3, profile_id = $4 WHERE id = $1',
        [id, fullName ?? null, status, profileId]);
      await c.query('DELETE FROM public.group_members WHERE user_id = $1', [id]);
      if (groupIds.length) {
        await c.query('INSERT INTO public.group_members (organization_id, group_id, user_id) SELECT $1, unnest($2::uuid[]), $3', [p.orgId, groupIds, id]);
      }
      await c.query('DELETE FROM public.user_channels WHERE user_id = $1', [id]);
      if (channelIds.length) {
        await c.query('INSERT INTO public.user_channels (organization_id, user_id, channel_id) SELECT $1, $2, unnest($3::uuid[])', [p.orgId, id, channelIds]);
      }
      await c.query('DELETE FROM public.user_queues WHERE user_id = $1', [id]);
      if (queueIds.length) {
        await c.query('INSERT INTO public.user_queues (organization_id, user_id, queue_id) SELECT $1, $2, unnest($3::uuid[])', [p.orgId, id, queueIds]);
      }
      // PRM-R7 (registro de alteração): perfil antes e depois, status e contagens. Sem nomes de pessoas.
      await audit(c, { orgId: p.orgId, actorId: p.userId, action: 'access_user_updated', objectType: 'user', objectId: id, detail: {
        beforeProfile: cur.profile_name, afterProfile: target.name, status,
        groups: groupIds.length, channels: channelIds.length, queues: queueIds.length,
      } });
      return (await c.query(
        `SELECT u.id, u.full_name, u.status, pr.id AS profile_id, pr.name AS profile_name, pr.is_master
         FROM public.users u JOIN public.access_profiles pr ON pr.id = u.profile_id WHERE u.id = $1`, [id])).rows[0];
    }).then((r) => ({
      id: r.id, name: r.full_name, status: r.status,
      profile: { id: r.profile_id, name: r.profile_name, isMaster: r.is_master },
    }));
  });

  // Recursos da organização para os vínculos de grupos e usuários (somente administração).
  app.get('/api/access/resources', async (req) => {
    const p = await requireAuth(req);
    need(p, 'access.view');
    return withTenant(pool, p.orgId, async (c) => ({
      channels: (await c.query<{ id: string; name: string }>('SELECT id, name FROM public.channels ORDER BY name')).rows,
      queues: (await c.query<{ id: string; name: string; channel_id: string }>(
        'SELECT id, name, channel_id FROM public.queues ORDER BY name')).rows.map((q) => ({ id: q.id, name: q.name, channelId: q.channel_id })),
    }));
  });

  // Destinos elegíveis de transferência (C-12): quem pode enxergar a conversa depois de recebê-la.
  app.get('/api/conversations/:id/transfer-targets', async (req) => {
    const p = await requireAuth(req);
    need(p, 'conv.transfer');
    const id = uuidParam((req.params as Record<string, string>).id);
    const vis = visibility(p, 'c', 2);
    return withTenant(pool, p.orgId, async (c) => {
      const conv = (await c.query<{ channel_id: string; queue_id: string; status: string; assigned_user_id: string | null }>(
        `SELECT c.channel_id, c.queue_id, c.status, c.assigned_user_id FROM public.conversations c WHERE c.id = $1 AND ${vis.sql}`,
        [id, ...vis.params])).rows[0];
      if (!conv) throw new HttpError(404, 'not_found', 'Recurso não encontrado');
      const others = (await c.query<{ id: string }>('SELECT id FROM public.users WHERE id <> $1 AND status = $2 ORDER BY full_name', [p.userId, 'ativo'])).rows;
      const eligible: Array<{ id: string; name: string }> = [];
      for (const o of others) {
        const t = await loadUserAccess(c, o.id);
        if (!t || !t.userActive || !t.profileActive || t.conversationView === 'none' || !t.permissions.has('conv.view')) continue;
        const okCh = t.permissions.has('channels.view_all') || t.channels.some((x) => x.id === conv.channel_id);
        const okQ = t.permissions.has('queues.view_all') || t.queues.some((x) => x.id === conv.queue_id);
        if (okCh && okQ) eligible.push({ id: t.userId, name: t.name });
      }
      // CONV-11: disponibilidade só informa o estado; não entra no filtro de elegibilidade.
      // Ausência de linha em agent_presence conta como offline. Motivo e horário da pausa não são lidos nem devolvidos.
      const presence = new Map((await c.query<{ user_id: string; availability: 'available' | 'paused' | 'offline' }>(
        'SELECT user_id, availability FROM public.agent_presence WHERE organization_id = $1 AND user_id = ANY($2::uuid[])',
        [p.orgId, eligible.map((u) => u.id)])).rows.map((r) => [r.user_id, r.availability]));
      const users = eligible.map((u) => ({ ...u, availability: presence.get(u.id) ?? 'offline' }));
      const queues = (await c.query<{ id: string; name: string }>(
        'SELECT id, name FROM public.queues WHERE channel_id = $1 ORDER BY name', [conv.channel_id])).rows;
      return { users, queues };
    });
  });

  return app;
}
