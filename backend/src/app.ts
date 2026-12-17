import Fastify, { LogController, type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import type pg from 'pg';
import type { AppConfig } from './config.js';
import { HttpError, withTenant } from './db.js';
import { assertNoSearchQuery, parseContactSearchBody } from './contact-search-input.js';
import { audit } from './audit.js';
import {
  CONTACT_VIEW_LABELS, CONTACT_VIEWS, CONVERSATION_VIEW_LABELS, CONVERSATION_VIEWS, PERMISSION_CATALOG, PERMISSIONS,
  type ContactView, type ConversationView, type Permission, isContactView, isConversationView, isPermission,
} from './permissions.js';
import { contactVisibilitySql, loadUserAccess, lockUserAccessForWrite } from './access-scope.js';
import {
  CONVERSATION_VIEW_ORDER, viewLevelAllowed, assertPermissionAvailable, validatePermissionGrant, validateGrantablePermissions, validateMasterOnlyPermissionGrants, validateViewGrant, validateContactViewGrant,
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
import type { MalwareScanner, PrivateObjectStore } from './private-file-services.js';
import { PrivateObjectDeletionWorker } from './private-object-deletion-worker.js';
import { registerContactTimelineRoutes } from './contact-timeline.js';
import { registerProductRoutes } from './products.js';
import { registerContactDocumentRoutes } from './contact-documents.js';
import { registerContactPhotoRoutes } from './contact-photos.js';
import { registerDspLstRoutes } from './dsp-lst.js';
import { registerInternalChatRoutes } from './internal-chat.js';
import { pendencyView, registerConvPendingRoutes } from './conv-pending.js';
import { registerEmailQueueRoutes } from './email-queue.js';
import { conversationOriginView, moveOpenFlowByConversionTag, refreshChecklistAssignmentsForGroups, refreshChecklistAssignmentsForUsers, registerFlowRoutes } from './flows.js';
import { registerDashboardRoutes } from './dashboards.js';
import { professionalTags, registerContactTagRoutes, registerProfessionalTagRoutes } from './contact-tags.js';
import { registerContactOperations } from './contact-operations.js';
import { contactQualificationDefaults, registerContactQualificationRoutes, requireContactOption, type ContactOptionKind } from './contact-qualification-options.js';
import { parseContactSocialProfiles, type ContactSocialProfiles, type SocialProfileKey } from './contact-social-profiles.js';
import { createContactStatusScheduler, registerContactStatusAutomationRoutes } from './contact-status-automation.js';
import { createActivityReminderScheduler, registerActivityReminderRoutes } from './contact-activity-reminders.js';
import { registerPersonalQuickReplyRoutes } from './personal-quick-replies.js';
import { registerCompanyQuickReplyRoutes } from './company-quick-replies.js';
import { registerRequisitionSettingsRoutes } from './requisition-settings.js';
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
  contactView: ContactView;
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
const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;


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

function readCookie(header: string | undefined, name: string): string | null | undefined {
  if (!header) return undefined;
  let value: string | undefined;
  for (const part of header.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k !== name) continue;
    // Cookies with the same name can be injected from different paths/domains. Never choose one silently.
    if (value !== undefined) return null;
    value = rest.join('=');
  }
  return value;
}

function sessionCookie(name: string, token: string, maxAge: number, secure: boolean): string {
  return `${name}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure ? '; Secure' : ''}`;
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
  privateFiles: { objectStore?: PrivateObjectStore; malwareScanner?: MalwareScanner } = {},
): FastifyInstance {
  // `__Host-` requires Secure, Path=/ and no Domain; retain the non-prefixed name for HTTP local dev.
  const sessionCookieName = cfg.cookieSecure ? '__Host-ds_session' : 'ds_session';
  const app = Fastify({
    logger: { level: 'info', serializers: LOG_SERIALIZERS, redact: LOG_REDACT, ...(logStream ? { stream: logStream } : {}) },
    // Desliga as linhas automáticas do Fastify (que incluem URL com query); a linha 'request' abaixo é a única por requisição.
    logController: new LogController({ disableRequestLogging: true }),
    bodyLimit: 16 * 1024,
    trustProxy: false,
  });
  for (const contentType of ['application/octet-stream', 'image/png', 'image/jpeg', 'image/webp']) {
    app.addContentTypeParser(contentType, { parseAs: 'buffer', bodyLimit: 20 * 1024 * 1024 }, (_req, body, done) => done(null, body));
  }
  const throttle = new LoginThrottleStore(pool, cfg.loginThrottleKey);
  const stopLoginSweeper = throttle.startSweeper(() => app.log.warn({ event: 'login_throttle_sweep_error' }, 'varredura do limite de login falhou'));
  const contactStatusScheduler = createContactStatusScheduler(pool);
  const activityReminderScheduler = createActivityReminderScheduler(pool);
  const privateObjectDeletionWorker = privateFiles.objectStore
    ? new PrivateObjectDeletionWorker(pool, privateFiles.objectStore, () => app.log.error({ event: 'private_object_deletion_retry' }, 'limpeza de arquivo privado adiada'))
    : undefined;
  privateObjectDeletionWorker?.start();
  app.addHook('onClose', async () => { stopLoginSweeper(); contactStatusScheduler.close(); activityReminderScheduler.close(); await privateObjectDeletionWorker?.close(); });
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
    const fileUpload = (req.method === 'POST' && (/^\/api\/products\/[0-9a-f-]{36}\/files$/.test(req.url)
      || /^\/api\/(?:contacts|companies)\/[0-9a-f-]{36}\/documents$/.test(req.url)) && ct.toLowerCase() === 'application/octet-stream')
      || (req.method === 'PUT' && /^\/api\/contacts\/[0-9a-f-]{36}\/photo$/.test(req.url)
        && ['image/png', 'image/jpeg', 'image/webp'].includes(ct.split(';', 1)[0].trim().toLowerCase()));
    if (!(req.method === 'DELETE' && !hasBody) && !ct.toLowerCase().startsWith('application/json') && !fileUpload) {
      return reply.code(415).send({ error: { code: 'unsupported_media_type', message: 'Use application/json' } });
    }
  });

  app.setErrorHandler((err: Error & { statusCode?: number; validation?: unknown }, req, reply) => {
    if (err instanceof HttpError) {
      if (req.clearSessionCookie) reply.header('set-cookie', sessionCookie(sessionCookieName, '', 0, cfg.cookieSecure));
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
        contactView: acc.contactView,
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
    if (req.principal) return req.principal;
    const token = readCookie(req.headers.cookie, sessionCookieName);
    if (token === null) {
      req.clearSessionCookie = true;
      throw new HttpError(401, 'unauthenticated', 'Sessão inválida');
    }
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
    assertPermissionAvailable(perm, p.profile.isMaster);
    if (!p.permissions.has(perm)) throw new HttpError(403, 'forbidden', 'Permissão insuficiente');
  }

  /** Revalida grant e visão antes de escrever contato, mantendo o lock até o commit. */
  async function lockAndVerifyContactWrite(c: pg.PoolClient, p: Principal, required: readonly Permission[]): Promise<Principal> {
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

  /** Revalida acesso dentro da transação antes de ler dados do contato e mantém o lock até o fim. */
  async function lockAndLoadContactRead(c: pg.PoolClient, p: Principal): Promise<Principal> {
    await lockUserAccessForWrite(c, p.orgId);
    const access = await loadUserAccess(c, p.userId);
    if (!access?.userActive) throw new HttpError(401, 'unauthenticated', 'Sessão inválida');
    if (!access.profileActive || !access.permissions.has('contact.read')) {
      throw new HttpError(403, 'forbidden', 'Permissão insuficiente');
    }
    return {
      ...p,
      profile: { id: access.profileId, name: access.profileName, isMaster: access.isMaster },
      permissions: access.permissions,
      contactView: access.contactView,
      conversationView: access.conversationView,
      channelIds: access.channels.map((x) => x.id),
      queueIds: access.queues.map((x) => x.id),
      scope: { channels: access.channels, queues: access.queues },
    };
  }

  /** Revalida grants e escopos de qualquer rota de conversas antes da consulta/mutação. */
  async function lockAndLoadCurrentAccess(c: pg.PoolClient, p: Principal, required: readonly Permission[]): Promise<Principal> {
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

  /** Revalida gestão de acesso sob lock exclusivo, serializado com alterações de perfis/usuários/grupos. */
  async function lockAndLoadCurrentAccessForAdministration(c: pg.PoolClient, p: Principal, required: readonly Permission[]): Promise<Principal> {
    await c.query(
      "SELECT pg_advisory_xact_lock(hashtextextended('doctorsale:access-users:' || $1::text, 0))",
      [p.orgId],
    );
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

  // PERM-01/04: cada recurso de contato/empresa por ID passa pela visão do perfil antes de qualquer handler.
  // A resposta 404 não revela se o registro existe fora do escopo.
  app.addHook('preHandler', async (req) => {
    const path = req.url.split('?', 1)[0];
    const contactId = /^\/api\/contacts\/([0-9a-f-]{36})(?:\/|$)/i.exec(path)?.[1];
    const companyId = /^\/api\/companies\/([0-9a-f-]{36})(?:\/|$)/i.exec(path)?.[1];
    if (!contactId && !companyId) return;
    const p = await requireAuth(req);
    // Scope the existence probe with current access; handlers still enforce their route-specific grant.
    const visible = await withTenant(pool, p.orgId, async (c) => {
      const current = await lockAndLoadCurrentAccess(c, p, []);
      if (!['contact.read', 'contact.write', 'contact.sensitive.read'].some((perm) => current.permissions.has(perm as Permission))) return null;
      const entity = contactId ? 'public.contacts' : 'public.companies';
      const alias = contactId ? 'ct' : 'co';
      const id = contactId ?? companyId;
      const predicate = contactVisibilitySql(alias, current.contactView, 1, 3);
      const result = await c.query(
        `SELECT 1 FROM ${entity} ${alias} WHERE ${alias}.id = $2::uuid AND ${predicate}`,
        [current.orgId, id, current.userId],
      );
      return (result.rowCount ?? 0) > 0;
    });
    if (visible === false) throw new HttpError(404, 'not_found', contactId ? 'Contato não encontrado' : 'Empresa não encontrada');
  });

  registerContactQualificationRoutes(app, { pool, requireAuth, need });
  registerContactStatusAutomationRoutes(app, { pool, requireAuth, need, scheduler: contactStatusScheduler });
  registerActivityReminderRoutes(app, { pool, requireAuth, need, scheduler: activityReminderScheduler });
  registerPersonalQuickReplyRoutes(app, { pool, requireAuth, need });

  registerCompanyRoutes(app, { pool, requireAuth, need });
  registerContactCompanyRoutes(app, { pool, requireAuth, need });
  registerChannelRoutes(app, { pool, requireAuth, need, simulationEnabled: cfg.deploymentMode === 'evaluation' && cfg.simulatedChannel });
  registerTagRoutes(app, { pool, requireAuth, need });
  registerActivityTypeRoutes(app, { pool, requireAuth, need });
  registerContactActivityRoutes(app, { pool, requireAuth, need });
  registerContactTimelineRoutes(app, { pool, requireAuth, need, visibility });
  registerContactTagRoutes(app, { pool, requireAuth, need });
  registerProfessionalTagRoutes(app, { pool, requireAuth, need });
  registerContactOperations(app, { pool, requireAuth, need });
  registerProductRoutes(app, {
    pool, requireAuth, need, storageDir: cfg.productFilesDir ?? '/var/lib/doctorsale/product-files',
    objectStore: privateFiles.objectStore, malwareScanner: privateFiles.malwareScanner,
    allowLocalStorage: cfg.env === 'development',
  });
  registerContactDocumentRoutes(app, {
    pool, requireAuth, need, storageDir: cfg.productFilesDir ?? '/var/lib/doctorsale/product-files',
    objectStore: privateFiles.objectStore, malwareScanner: privateFiles.malwareScanner,
    allowLocalStorage: cfg.env === 'development',
  });
  registerContactPhotoRoutes(app, {
    pool, requireAuth, need, storageDir: cfg.productFilesDir ?? '/var/lib/doctorsale/product-files',
    objectStore: privateFiles.objectStore, malwareScanner: privateFiles.malwareScanner,
    allowLocalStorage: cfg.env === 'development',
  });
  registerDspLstRoutes(app, { pool, requireAuth, need, allowLocalSimulation: cfg.deploymentMode === 'evaluation' });
  registerInternalChatRoutes(app, { pool, requireAuth, need });
  registerConvPendingRoutes(app, { pool, requireAuth, need });
  registerEmailQueueRoutes(app, { pool, requireAuth, need });
  registerFlowRoutes(app, { pool, requireAuth, need, visibility });
  registerRequisitionSettingsRoutes(app, { pool, requireAuth, need });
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
      if (candidate && !await guardLoginStorage(() => throttle.markKnownAccount(digest, attemptId))) {
        throw loginStorageUnavailable();
      }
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
    reply.header('set-cookie', sessionCookie(sessionCookieName, token, ttlSeconds, cfg.cookieSecure));
    const p = await loadPrincipal(found.org_id, found.user_id, '');
    await contactStatusScheduler.ensureOrganization(p.orgId);
    await activityReminderScheduler.ensureOrganization(p.orgId);
    return me(p);
  });

  app.post('/api/auth/invitations/redeem', async (req, reply) => {
    const b = (req.body ?? {}) as Record<string, unknown>;
    const token = typeof b.token === 'string' && /^[A-Za-z0-9_-]{43}$/.test(b.token) ? b.token : null;
    const password = secretText(b, 'password', 16, 200);
    if (!token) bad('Convite inválido ou expirado');
    if (!password) bad('A senha deve ter de 16 a 200 caracteres');
    const tokenHash = hashToken(token);
    const valid = (await pool.query<{ valid: boolean }>(
      'SELECT public.user_invitation_token_valid($1) AS valid', [tokenHash])).rows[0]?.valid;
    if (!valid) throw new HttpError(400, 'invitation_invalid', 'Convite inválido, expirado ou já utilizado');
    const reserved = (await pool.query<{ allowed: boolean }>(
      'SELECT public.user_invitation_reserve_redeem($1) AS allowed', [tokenHash])).rows[0]?.allowed;
    if (!reserved) throw new HttpError(400, 'invitation_invalid', 'Convite inválido, expirado ou já utilizado');

    const passwordHash = await hashPassword(password);
    const redeemed = (await pool.query<{ state: string; org_id: string | null; user_id: string | null }>(
      'SELECT state, org_id, user_id FROM public.user_invitation_redeem($1, $2)', [tokenHash, passwordHash])).rows[0];
    if (redeemed?.state !== 'accepted' || !redeemed.org_id || !redeemed.user_id) {
      throw new HttpError(400, 'invitation_invalid', 'Convite inválido, expirado ou já utilizado');
    }

    const sessionToken = newSessionToken();
    const ttlSeconds = cfg.sessionTtlHours * 3600;
    await withTenant(pool, redeemed.org_id, async (c) => {
      const created = await c.query<{ created: boolean }>(
        `SELECT public.session_create_if_current($1, $2, 1, $3, $4, NULL) AS created`,
        [redeemed.org_id, redeemed.user_id, hashToken(sessionToken), ttlSeconds]);
      if (!created.rows[0]?.created) throw new HttpError(409, 'invitation_unavailable', 'Não foi possível ativar a conta');
      await c.query(
        `INSERT INTO public.agent_presence (organization_id,user_id,availability)
         VALUES ($1,$2,'available') ON CONFLICT (organization_id,user_id) DO NOTHING`, [redeemed.org_id, redeemed.user_id]);
      await audit(c, { orgId: redeemed.org_id, actorId: redeemed.user_id, action: 'user_invitation_accepted',
        objectType: 'user', objectId: redeemed.user_id });
    });
    const principal = await loadPrincipal(redeemed.org_id, redeemed.user_id, '');
    reply.header('set-cookie', sessionCookie(sessionCookieName, sessionToken, ttlSeconds, cfg.cookieSecure));
    await contactStatusScheduler.ensureOrganization(principal.orgId);
    await activityReminderScheduler.ensureOrganization(principal.orgId);
    return me(principal);
  });

  // CONV-01: com conversas em atendimento atribuídas ao ator, o destino precisa ser escolhido explicitamente.
  // Sem escolha: 409 recuperável (logout_disposition_required), sessão mantida, nada gravado. Contagem feita no servidor.
  // 'manter' revoga a sessão e preserva atribuições. 'devolver_fila' põe conversas em fila. 'pendentes' cria pendências
  // privadas do agente, sem observação/lembrete/envio externo, tudo na mesma transação que revoga a sessão.
  // Tudo ocorre sob lock por usuário e com a sessão revalidada: logouts concorrentes não geram estados contraditórios.
  // Sessões adicionais do mesmo usuário continuam ativas; a presença só vai a offline quando não resta nenhuma (regra anterior).
  app.post('/api/auth/logout', async (req, reply) => {
    const p = await requireAuth(req);
    const b = (req.body ?? {}) as Record<string, unknown>;
    if (b.disposition !== undefined && b.disposition !== 'manter' && b.disposition !== 'devolver_fila' && b.disposition !== 'pendentes') {
      throw new HttpError(400, 'validation_error', 'Destino inválido para as conversas abertas');
    }
    const disposition = b.disposition as 'manter' | 'devolver_fila' | 'pendentes' | undefined;
    if (disposition === 'pendentes') need(p, 'conv.transfer');
    const token = hashToken(readCookie(req.headers.cookie, sessionCookieName) ?? '');
    await withTenant(pool, p.orgId, async (c) => {
      // A criação de Pendentes é condicionada a conv.transfer. Recarregue o grant
      // sob o lock compartilhado dentro desta transação; o principal obtido antes
      // do handler pode ter sido revogado enquanto a requisição aguardava.
      const current = disposition === 'pendentes'
        ? await lockAndLoadCurrentAccess(c, p, ['conv.transfer'])
        : p;
      await c.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`logout:${p.userId}`]);
      const valid = (await c.query<{ session_id: string }>('SELECT session_id FROM public.session_resolve($1)', [token])).rows[0];
      if (!valid || valid.session_id !== current.sessionId) throw new HttpError(401, 'unauthenticated', 'Sessão inválida ou expirada');
      const open = (await c.query<{ id: string }>(
        `SELECT id FROM public.conversations
          WHERE organization_id = $1 AND assigned_user_id = $2 AND status = 'em_atendimento'
          ORDER BY id FOR UPDATE`,
        [current.orgId, current.userId])).rows;
      if (open.length > 0 && disposition === undefined) {
        const others = (await c.query<{ n: number }>(
          'SELECT count(*)::int AS n FROM public.sessions WHERE user_id=$1 AND revoked_at IS NULL AND expires_at>now()',
          [current.userId])).rows[0].n - 1;
        throw new HttpError(409, 'logout_disposition_required', 'Escolha o destino das conversas abertas antes de sair.', {
          openConversations: open.length, options: ['manter', 'devolver_fila', 'pendentes'], otherActiveSessions: others,
        });
      }
      if (open.length > 0 && disposition === 'devolver_fila') {
        await c.query(
          `UPDATE public.conversations SET status = 'fila', assigned_user_id = NULL, updated_at = now(), version = version + 1
            WHERE organization_id = $1 AND id = ANY($2::uuid[]) AND status = 'em_atendimento' AND assigned_user_id = $3`,
          [current.orgId, open.map((r) => r.id), current.userId]);
        for (const r of open) {
          // Linha do tempo: um evento por conversa, mesma transação. Rótulo genérico, sem conteúdo pessoal (0053).
          await c.query(
            `INSERT INTO public.conversation_events (organization_id, conversation_id, kind, actor_user_id, label)
             VALUES ($1, $2, 'logout_returned_to_queue', $3, 'Devolvida à fila ao sair')`,
            [current.orgId, r.id, current.userId]);
          await audit(c, { orgId: current.orgId, actorId: current.userId, action: 'conversation_returned_to_queue', objectType: 'conversation', objectId: r.id,
            detail: { reason: 'logout_devolver_fila' } });
        }
      }
      if (open.length > 0 && disposition === 'pendentes') {
        await c.query(
          `UPDATE public.conversations SET status = 'pendente', pending_visibility = 'agente', updated_at = now(), version = version + 1
            WHERE organization_id = $1 AND id = ANY($2::uuid[]) AND status = 'em_atendimento' AND assigned_user_id = $3`,
          [current.orgId, open.map((r) => r.id), current.userId]);
        for (const r of open) {
          await c.query(
            `INSERT INTO public.conversation_pendencies (organization_id, conversation_id, visibility, note, created_by_user_id)
             VALUES ($1, $2, 'agente', NULL, $3)`, [current.orgId, r.id, current.userId]);
          await c.query(
            `INSERT INTO public.conversation_events (organization_id, conversation_id, kind, actor_user_id, label)
             VALUES ($1, $2, 'pendente', $3, 'Enviada para pendentes ao sair')`, [current.orgId, r.id, current.userId]);
          await audit(c, { orgId: current.orgId, actorId: current.userId, action: 'conversation_pending', objectType: 'conversation', objectId: r.id,
            detail: { visibility: 'agente', reason: 'logout_pendentes' } });
        }
      }
      await c.query('SELECT public.session_revoke($1)', [token]);
      const active = (await c.query(
        'SELECT count(*)::int AS n FROM public.sessions WHERE user_id=$1 AND revoked_at IS NULL AND expires_at>now()',
        [current.userId],
      )).rows[0].n;
      if (active === 0) {
        await c.query(
          `UPDATE public.agent_presence SET availability='offline',pause_reason=NULL,pause_started_at=NULL,updated_at=now()
            WHERE organization_id=$1 AND user_id=$2`, [current.orgId, current.userId]);
      }
      await audit(c, { orgId: current.orgId, actorId: current.userId, action: 'logout', objectType: 'user', objectId: current.userId,
        detail: { reason: disposition ? `logout_${disposition}` : 'logout_sem_conversas', count: open.length } });
    });
    reply.header('set-cookie', sessionCookie(sessionCookieName, '', 0, cfg.cookieSecure));
    return reply.code(204).send();
  });

  app.get('/api/me', async (req) => me(await requireAuth(req)));

  app.get('/api/me/presence', async (req) => {
    const p = await requireAuth(req);
    need(p, 'conv.message');
    return withTenant(pool, p.orgId, async (c) => {
      const current = await lockAndLoadCurrentAccess(c, p, ['conv.message']);
      const state = (await c.query(
        'SELECT availability,pause_reason,pause_started_at,last_received_at FROM public.agent_presence WHERE organization_id=$1 AND user_id=$2',
        [current.orgId, current.userId],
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
      const current = await lockAndLoadCurrentAccess(c, p, ['conv.message']);
      const row = (await c.query(
        `INSERT INTO public.agent_presence (organization_id,user_id,availability,pause_reason,pause_started_at)
         VALUES ($1,$2,$3,$4,CASE WHEN $3='paused' THEN now() ELSE NULL END)
         ON CONFLICT (organization_id,user_id) DO UPDATE
           SET availability=EXCLUDED.availability,pause_reason=EXCLUDED.pause_reason,
               pause_started_at=EXCLUDED.pause_started_at,updated_at=now()
         RETURNING availability,pause_reason,pause_started_at,last_received_at`,
        [current.orgId, current.userId, b.availability, reason],
      )).rows[0];
      await audit(c, { orgId: current.orgId, actorId: current.userId, action: 'agent_presence_changed', objectType: 'user', objectId: current.userId,
        detail: { status: String(b.availability) } });
      return row;
    });
  });

  function me(p: Principal) {
    return {
      user: { id: p.userId, name: p.userName, profile: p.profile },
      org: { id: p.orgId, name: p.orgName, slug: p.orgSlug, orgType: p.orgType },
      conversationView: p.conversationView,
      // Legacy grants marked unavailable stay stored for traceability, but must not surface as effective UI rights.
      permissions: [...p.permissions].filter((key) => PERMISSION_CATALOG[key].grantable !== false).sort(),
      features: { simulatedChannel: cfg.simulatedChannel },
      scope: p.scope,
    };
  }

  app.get('/api/close-reasons', async (req) => {
    const p = await requireAuth(req);
    need(p, 'conv.view');
    if (p.permissions.has('conv.close')) need(p, 'conv.close');
    else need(p, 'conv.close.bulk');
    const rows = await withTenant(pool, p.orgId, async (c) => {
      const current = await lockAndLoadCurrentAccess(c, p, ['conv.view']);
      if (current.permissions.has('conv.close')) need(current, 'conv.close');
      else need(current, 'conv.close.bulk');
      return (await c.query<{ id: string; name: string }>(
        'SELECT id, name FROM public.close_reasons WHERE active ORDER BY name')).rows;
    });
    return { items: rows };
  });

  app.get('/api/conversation-conversion-tags', async (req) => {
    const p = await requireAuth(req);
    need(p, 'conv.view');
    if (p.permissions.has('conv.close')) need(p, 'conv.close');
    else need(p, 'conv.close.bulk');
    return withTenant(pool, p.orgId, async (c) => {
      const current = await lockAndLoadCurrentAccess(c, p, ['conv.view']);
      if (current.permissions.has('conv.close')) need(current, 'conv.close');
      else need(current, 'conv.close.bulk');
      return { items: (await c.query<{id:string;name:string;color:string}>(
        `SELECT id,name,color FROM public.tags
         WHERE tag_type='conversation' AND active ORDER BY name`)).rows };
    });
  });

  // CONV-36 / D-38: catálogo do tenant para classificação manual; leitura acompanha acesso a conversas.
  app.get('/api/conversation-tags', async (req) => {
    const p = await requireAuth(req);
    need(p, 'conv.view');
    return withTenant(pool, p.orgId, async (c) => {
      await lockAndLoadCurrentAccess(c, p, ['conv.view']);
      return { items: (await c.query<{id:string;name:string;color:string}>(
        `SELECT id,name,color FROM public.tags
         WHERE tag_type='conversation' AND active ORDER BY name`)).rows };
    });
  });

  app.put('/api/conversations/:id/tags', async (req) => {
    const p = await requireAuth(req);
    need(p, 'conv.view');
    need(p, 'conv.tag.apply');
    const id = uuidParam((req.params as Record<string,string>).id);
    const b = (req.body ?? {}) as Record<string,unknown>;
    if (!Number.isInteger(b.expectedVersion) || (b.expectedVersion as number) < 1 ||
        !Array.isArray(b.tagIds) || b.tagIds.length > 50 ||
        b.tagIds.some((tagId) => typeof tagId !== 'string' || !UUID.test(tagId))) {
      throw new HttpError(400, 'validation_error', 'Informe a versão atual e até 50 IDs de tags válidos.');
    }
    const tagIds = (b.tagIds as string[]).map((tagId) => tagId.toLowerCase());
    if (new Set(tagIds).size !== tagIds.length) throw new HttpError(400, 'validation_error', 'Não repita IDs de tags.');
    return withTenant(pool, p.orgId, async (c) => {
      const current = await lockAndLoadCurrentAccess(c, p, ['conv.view', 'conv.tag.apply']);
      const vis = visibility(current, 'c', 2);
      const conversation = (await c.query<{status:string;version:number}>(
        `SELECT c.status,c.version FROM public.conversations c WHERE c.id=$1 AND ${vis.sql} FOR UPDATE OF c`,
        [id, ...vis.params])).rows[0];
      if (!conversation) throw new HttpError(404, 'not_found', 'Recurso não encontrado');
      if (!['fila','em_atendimento','pendente'].includes(conversation.status)) {
        throw new HttpError(409, 'conversation_not_available', 'Tags só podem ser alteradas enquanto a conversa estiver aberta.');
      }
      if (conversation.version !== b.expectedVersion) throw new HttpError(409, 'version_conflict', 'A conversa foi alterada. Atualize e tente novamente.');
      const existing = (await c.query<{tag_id:string}>(
        'SELECT tag_id FROM public.conversation_tags WHERE conversation_id=$1 ORDER BY tag_id', [id])).rows.map((r) => r.tag_id.toLowerCase());
      const tags = tagIds.length ? (await c.query<{id:string;name:string;color:string}>(
        `SELECT id,name,color FROM public.tags
         WHERE organization_id=$1 AND tag_type='conversation' AND active AND id=ANY($2::uuid[]) ORDER BY name`,
        [p.orgId, tagIds])).rows : [];
      if (tags.length !== tagIds.length) throw new HttpError(400, 'tag_invalid', 'Uma ou mais tags estão inativas ou indisponíveis.');
      const oldSet = new Set(existing), newSet = new Set(tagIds);
      const addedCount = tagIds.filter((tagId) => !oldSet.has(tagId)).length;
      const removedCount = existing.filter((tagId) => !newSet.has(tagId)).length;
      if (addedCount === 0 && removedCount === 0) return { id, version: conversation.version, tags };
      await c.query('DELETE FROM public.conversation_tags WHERE conversation_id=$1', [id]);
      if (tagIds.length) await c.query(
        `INSERT INTO public.conversation_tags(organization_id,conversation_id,tag_id,applied_by_user_id)
         SELECT $1,$2,t.id,$4 FROM public.tags t
         WHERE t.organization_id=$1 AND t.tag_type='conversation' AND t.active AND t.id=ANY($3::uuid[])`,
        [p.orgId, id, tagIds, current.userId]);
      const version = (await c.query<{version:number}>(
        `UPDATE public.conversations SET version=version+1,updated_at=now()
         WHERE id=$1 RETURNING version`, [id])).rows[0].version;
      await c.query(
        `INSERT INTO public.conversation_events(organization_id,conversation_id,kind,actor_user_id,label)
         VALUES($1,$2,'tags_atualizadas',$3,'Tags da conversa atualizadas')`, [p.orgId,id,current.userId]);
      await audit(c,{orgId:p.orgId,actorId:current.userId,action:'conversation_tags_updated',objectType:'conversation',objectId:id,
        detail:{addedCount,removedCount}});
      return { id, version, tags };
    });
  });

  // Configuração local dos motivos; preserva referências históricas via inativação, sem exclusão.
  app.get('/api/settings/close-reasons', async (req) => {
    const p = await requireAuth(req);
    need(p, 'access.view');
    return withTenant(pool, p.orgId, async (c) => {
      await lockAndLoadCurrentAccess(c, p, ['access.view']);
      return { items: (await c.query<{id:string;name:string;active:boolean}>(
        'SELECT id,name,active FROM public.close_reasons ORDER BY active DESC, name')) .rows };
    });
  });

  app.post('/api/settings/close-reasons', async (req, reply) => {
    const p = await requireAuth(req);
    need(p, 'access.manage');
    const b = (req.body ?? {}) as Record<string, unknown>;
    if (typeof b.name !== 'string' || [...b.name.trim()].length < 3 || [...b.name.trim()].length > 80) {
      throw new HttpError(400, 'validation_error', 'O motivo deve ter entre 3 e 80 caracteres');
    }
    const name = b.name.trim();
    try {
      return await withTenant(pool, p.orgId, async (c) => {
        await lockAndLoadCurrentAccess(c, p, ['access.manage']);
        const row = (await c.query<{id:string;name:string;active:boolean}>(
          `INSERT INTO public.close_reasons (organization_id,name) VALUES ($1,$2)
           RETURNING id,name,active`, [p.orgId, name])).rows[0];
        await audit(c, {orgId:p.orgId,actorId:p.userId,action:'close_reason_created',objectType:'close_reason',objectId:row.id,detail:{}});
        return reply.code(201).send(row);
      });
    } catch (e) {
      if ((e as {code?:string}).code === '23505') throw new HttpError(409, 'duplicate_name', 'Já existe um motivo com esse nome');
      throw e;
    }
  });

  app.put('/api/settings/close-reasons/:id', async (req) => {
    const p = await requireAuth(req);
    need(p, 'access.manage');
    const id = uuidParam((req.params as Record<string,string>).id);
    const b = (req.body ?? {}) as Record<string, unknown>;
    if (typeof b.name !== 'string' || [...b.name.trim()].length < 3 || [...b.name.trim()].length > 80 || typeof b.active !== 'boolean') {
      throw new HttpError(400, 'validation_error', 'Informe nome entre 3 e 80 caracteres e estado válido');
    }
    const name = b.name.trim();
    const active = b.active;
    try {
      return await withTenant(pool, p.orgId, async (c) => {
        await lockAndLoadCurrentAccess(c, p, ['access.manage']);
        const current = (await c.query<{name:string}>(
          'SELECT name FROM public.close_reasons WHERE id=$1 AND organization_id=$2 FOR UPDATE', [id,p.orgId])).rows[0];
        if (!current) throw new HttpError(404, 'not_found', 'Motivo de encerramento não encontrado');
        if (current.name !== name) {
          const used = (await c.query<{used:boolean}>(
            'SELECT EXISTS (SELECT 1 FROM public.conversations WHERE organization_id=$1 AND close_reason_id=$2) AS used', [p.orgId,id])).rows[0]?.used;
          if (used) throw new HttpError(409, 'close_reason_in_use', 'Motivos já utilizados não podem ser renomeados; inative o motivo para preservar o histórico.');
        }
        const row = (await c.query<{id:string;name:string;active:boolean}>(
          `UPDATE public.close_reasons SET name=$3,active=$4
           WHERE id=$1 AND organization_id=$2 RETURNING id,name,active`, [id,p.orgId,name,active])).rows[0];
        if (!row) throw new HttpError(404, 'not_found', 'Motivo de encerramento não encontrado');
        await audit(c, {orgId:p.orgId,actorId:p.userId,action:'close_reason_updated',objectType:'close_reason',objectId:id,detail:{active}});
        return row;
      });
    } catch (e) {
      const err = e as {code?:string;constraint?:string};
      if (err.code === '23505') throw new HttpError(409, 'duplicate_name', 'Já existe um motivo com esse nome');
      if (err.code === '23514' && err.constraint === 'close_reason_name_immutable') throw new HttpError(409, 'close_reason_in_use', 'Motivos já utilizados não podem ser renomeados; inative o motivo para preservar o histórico.');
      throw e;
    }
  });

  app.put('/api/settings/close-reasons/:id/flow-rule', async (req) => {
    const p = await requireAuth(req); need(p, 'access.manage'); need(p, 'flow.config.manage');
    const id = uuidParam((req.params as Record<string,string>).id);
    const b = (req.body ?? {}) as Record<string, unknown>;
    const active = b.active;
    const definitionId = typeof b.definitionId === 'string' && UUID.test(b.definitionId) ? b.definitionId : null;
    const stageId = typeof b.stageId === 'string' && UUID.test(b.stageId) ? b.stageId : null;
    const responsibleUserId = typeof b.responsibleUserId === 'string' && UUID.test(b.responsibleUserId) ? b.responsibleUserId : null;
    if (typeof active !== 'boolean' || typeof b.allowSkip !== 'boolean' || !Number.isInteger(b.expectedRevision) ||
        (b.expectedRevision as number) < 0 || (active && (!definitionId || !stageId || !responsibleUserId))) {
      throw new HttpError(400, 'validation_error', 'Regra inválida ou revisão ausente.');
    }
    return withTenant(pool, p.orgId, async (c) => {
      await lockAndLoadCurrentAccess(c, p, ['access.manage', 'flow.config.manage']);
      const reason = (await c.query('SELECT id FROM public.close_reasons WHERE id=$1 AND organization_id=$2', [id,p.orgId])).rowCount;
      if (!reason) throw new HttpError(404, 'not_found', 'Motivo de encerramento não encontrado.');
      if (active) {
        const valid = (await c.query(`SELECT 1 FROM public.flow_definitions d JOIN public.flow_stages s
          ON s.definition_id=d.id AND s.organization_id=d.organization_id JOIN public.users u ON u.organization_id=d.organization_id
          WHERE d.id=$1 AND d.organization_id=$2 AND d.active AND s.id=$3 AND s.active AND s.role='open'
          AND u.id=$4 AND u.status='ativo'`, [definitionId,p.orgId,stageId,responsibleUserId])).rowCount;
        if (!valid) throw new HttpError(400, 'flow_destination_invalid', 'Modelo, etapa aberta ou responsável inativo/inválido.');
      }
      const current = (await c.query<{id:string;revision:number}>(
        'SELECT id,revision FROM public.close_reason_flow_rules WHERE organization_id=$1 AND close_reason_id=$2 FOR UPDATE', [p.orgId,id])).rows[0];
      if ((current?.revision ?? 0) !== b.expectedRevision) throw new HttpError(409, 'revision_conflict', 'A regra foi alterada. Recarregue e tente novamente.');
      let saved;
      if (current) saved = (await c.query(`UPDATE public.close_reason_flow_rules SET definition_id=COALESCE($3,definition_id),stage_id=COALESCE($4,stage_id),
          responsible_user_id=COALESCE($5,responsible_user_id),active=$6,allow_skip=$7,updated_at=now() WHERE id=$1 AND organization_id=$2
          RETURNING id,active,allow_skip,revision,definition_id,stage_id,responsible_user_id`,
        [current.id,p.orgId,definitionId,stageId,responsibleUserId,active,b.allowSkip])).rows[0];
      else {
        if ((b.expectedRevision as number) !== 0) throw new HttpError(409, 'revision_conflict', 'A regra ainda não existe.');
        if (!definitionId || !stageId || !responsibleUserId) throw new HttpError(400, 'validation_error', 'Informe modelo, etapa e responsável.');
        saved = (await c.query(`INSERT INTO public.close_reason_flow_rules
          (organization_id,close_reason_id,definition_id,stage_id,responsible_user_id,active,allow_skip,created_by_user_id)
          VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id,active,allow_skip,revision,definition_id,stage_id,responsible_user_id`,
          [p.orgId,id,definitionId,stageId,responsibleUserId,active,b.allowSkip,p.userId])).rows[0];
      }
      await audit(c,{orgId:p.orgId,actorId:p.userId,action:'close_reason_flow_rule_updated',objectType:'close_reason_flow_rule',objectId:saved.id,detail:{active,revision:saved.revision}});
      return saved;
    });
  });

  app.get('/api/settings/close-reasons/:id/flow-rule', async (req) => {
    const p=await requireAuth(req); need(p,'access.view'); need(p,'flow.config.manage');
    const id=uuidParam((req.params as Record<string,string>).id);
    return withTenant(pool,p.orgId,async(c)=>{
      await lockAndLoadCurrentAccess(c,p,['access.view','flow.config.manage']);
      const reason=(await c.query('SELECT id FROM public.close_reasons WHERE id=$1 AND organization_id=$2',[id,p.orgId])).rowCount;
      if(!reason)throw new HttpError(404,'not_found','Motivo de encerramento não encontrado.');
      const rule=(await c.query(`SELECT id,active,allow_skip,revision,definition_id,stage_id,responsible_user_id
        FROM public.close_reason_flow_rules WHERE organization_id=$1 AND close_reason_id=$2`,[p.orgId,id])).rows[0]??null;
      const definitions=(await c.query(`SELECT d.id,d.name,d.kind,s.id AS stage_id,s.name AS stage_name
        FROM public.flow_definitions d JOIN public.flow_stages s ON s.definition_id=d.id AND s.organization_id=d.organization_id
        WHERE d.organization_id=$1 AND d.active AND s.active AND s.role='open' ORDER BY d.kind,d.name,s.position`,[p.orgId])).rows;
      const users=(await c.query("SELECT id,full_name AS name FROM public.users WHERE organization_id=$1 AND status='ativo' ORDER BY lower(full_name),id",[p.orgId])).rows;
      return {rule,definitions,users};
    });
  });

  app.get('/api/settings/conversion-flow-rules', async (req) => {
    const p=await requireAuth(req);need(p,'access.view');need(p,'flow.config.manage');
    return withTenant(pool,p.orgId,async(c)=>{
      await lockAndLoadCurrentAccess(c,p,['access.view','flow.config.manage']);
      const tags=(await c.query(`SELECT t.id AS tag_id,t.name AS tag_name,t.color,t.active AS tag_active,r.id,r.active,r.revision,
          r.definition_id,d.name AS definition_name,d.kind,r.target_stage_id,s.name AS target_stage_name
        FROM public.tags t LEFT JOIN public.conversion_tag_flow_rules r ON r.tag_id=t.id AND r.organization_id=t.organization_id
        LEFT JOIN public.flow_definitions d ON d.id=r.definition_id AND d.organization_id=r.organization_id
        LEFT JOIN public.flow_stages s ON s.id=r.target_stage_id AND s.organization_id=r.organization_id
        WHERE t.organization_id=$1 AND t.tag_type='conversation' ORDER BY t.active DESC,lower(t.name),t.id`,[p.orgId])).rows;
      const destinations=(await c.query(`SELECT d.id AS definition_id,d.name AS definition_name,d.kind,s.id AS stage_id,s.name AS stage_name,s.role
        FROM public.flow_definitions d JOIN public.flow_stages s ON s.definition_id=d.id AND s.organization_id=d.organization_id
        WHERE d.organization_id=$1 AND d.active AND s.active
          AND ((d.kind='opportunity' AND s.role IN ('open','won')) OR (d.kind='process' AND s.role IN ('open','finished')))
        ORDER BY d.kind,lower(d.name),s.position,s.id`,[p.orgId])).rows;
      return {items:tags.map(t=>({tag:{id:t.tag_id,name:t.tag_name,color:t.color,active:t.tag_active},rule:t.id?{id:t.id,active:t.active,revision:t.revision,definitionId:t.definition_id,definitionName:t.definition_name,kind:t.kind,targetStageId:t.target_stage_id,targetStageName:t.target_stage_name}:null})),destinations};
    });
  });

  app.put('/api/settings/conversion-flow-rules/:tagId', async (req) => {
    const p=await requireAuth(req);need(p,'access.manage');need(p,'flow.config.manage');
    const tagId=uuidParam((req.params as Record<string,string>).tagId);const b=(req.body??{}) as Record<string,unknown>;
    const active=b.active;const definitionId=typeof b.definitionId==='string'&&UUID.test(b.definitionId)?b.definitionId:null;
    const targetStageId=typeof b.targetStageId==='string'&&UUID.test(b.targetStageId)?b.targetStageId:null;
    if(typeof active!=='boolean'||!Number.isInteger(b.expectedRevision)||(b.expectedRevision as number)<0||(active&&(!definitionId||!targetStageId)))
      throw new HttpError(400,'validation_error','Configuração da tag inválida ou revisão ausente.');
    return withTenant(pool,p.orgId,async(c)=>{
      await lockAndLoadCurrentAccess(c,p,['access.manage','flow.config.manage']);
      const tag=(await c.query(`SELECT id FROM public.tags WHERE id=$1 AND organization_id=$2 AND tag_type='conversation' AND active`,[tagId,p.orgId])).rowCount;
      if(!tag)throw new HttpError(404,'not_found','Tag de conversa ativa não encontrada.');
      if(active){
        const valid=(await c.query(`SELECT 1 FROM public.flow_definitions d JOIN public.flow_stages s ON s.definition_id=d.id AND s.organization_id=d.organization_id
          WHERE d.id=$1 AND d.organization_id=$2 AND d.active AND s.id=$3 AND s.active
            AND ((d.kind='opportunity' AND s.role IN ('open','won')) OR (d.kind='process' AND s.role IN ('open','finished')))`,[definitionId,p.orgId,targetStageId])).rowCount;
        if(!valid)throw new HttpError(400,'flow_destination_invalid','Modelo ou etapa destino incompatível/inativo.');
      }
      const current=(await c.query<{id:string;revision:number}>('SELECT id,revision FROM public.conversion_tag_flow_rules WHERE organization_id=$1 AND tag_id=$2 FOR UPDATE',[p.orgId,tagId])).rows[0];
      if((current?.revision??0)!==b.expectedRevision)throw new HttpError(409,'revision_conflict','A regra da tag foi alterada. Recarregue e tente novamente.');
      let saved;
      if(current){saved=(await c.query(`UPDATE public.conversion_tag_flow_rules SET definition_id=COALESCE($3,definition_id),target_stage_id=COALESCE($4,target_stage_id),active=$5,updated_at=now()
        WHERE id=$1 AND organization_id=$2 RETURNING id,active,revision,definition_id,target_stage_id`,[current.id,p.orgId,definitionId,targetStageId,active])).rows[0];}
      else{
        if((b.expectedRevision as number)!==0)throw new HttpError(409,'revision_conflict','A regra ainda não existe.');
        if(!definitionId||!targetStageId)throw new HttpError(400,'validation_error','Informe modelo e etapa destino.');
        saved=(await c.query(`INSERT INTO public.conversion_tag_flow_rules(organization_id,tag_id,definition_id,target_stage_id,active,created_by_user_id)
          VALUES($1,$2,$3,$4,$5,$6) RETURNING id,active,revision,definition_id,target_stage_id`,[p.orgId,tagId,definitionId,targetStageId,active,p.userId])).rows[0];
      }
      await audit(c,{orgId:p.orgId,actorId:p.userId,action:'conversion_tag_flow_rule_updated',objectType:'conversion_tag_flow_rule',objectId:saved.id,detail:{active,revision:saved.revision}});
      return saved;
    });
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
    const query = req.query as Record<string, unknown>;
    const view = String(query.view ?? 'entrada');
    const extra = VIEWS[view];
    if (!extra) bad('Visão inválida');
    const rawTagId = query.tagId;
    if (rawTagId !== undefined && typeof rawTagId !== 'string') bad('Filtro de tag inválido');
    const tagId = typeof rawTagId === 'string' ? uuidParamOrNull(rawTagId) : null;
    if (rawTagId !== undefined && tagId === null) bad('Filtro de tag inválido');
    const rows = await withTenant(pool, p.orgId, async (c) => {
      const current = await lockAndLoadCurrentAccess(c, p, ['conv.view']);
      const vis = visibility(current, 'c', 1, { closedByActor: true });
      const minhas = view === 'minhas' ? ' AND c.assigned_user_id = $3::uuid' : '';
      const params: unknown[] = [...vis.params];
      const tagFilter = tagId ? ` AND EXISTS (SELECT 1 FROM public.conversation_tags ctag
        WHERE ctag.conversation_id=c.id AND ctag.organization_id=c.organization_id AND ctag.tag_id=$${params.push(tagId)}::uuid)` : '';
      return (await c.query(
      `SELECT c.id, c.status, c.version, c.opened_at, c.accepted_at, c.closed_at, c.updated_at, c.queue_close_reason,
              q.id AS queue_id, q.name AS queue_name, ct.id AS contact_id, ct.full_name AS contact_name,
              ct.phone_digits, u.full_name AS assigned_name
       FROM public.conversations c
       JOIN public.queues q ON q.id = c.queue_id
       JOIN public.contacts ct ON ct.id = c.contact_id
       LEFT JOIN public.users u ON u.id = c.assigned_user_id
       WHERE ${vis.sql} AND ${extra}${minhas}${tagFilter}
       ORDER BY c.updated_at DESC LIMIT 100`, params)).rows;
    });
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
    return withTenant(pool, p.orgId, async (c) => {
      const current = await lockAndLoadCurrentAccess(c, p, ['conv.view']);
      const vis = visibility(current, 'c', 2, { closedByActor: true });
      const row = (await c.query(
        `SELECT c.id, c.status, c.version, c.opened_at, c.accepted_at, c.closed_at, c.assigned_user_id, c.queue_close_reason,
                c.origin_flow_id, c.conversion_tag_id,
                q.id AS queue_id, q.name AS queue_name, ch.id AS channel_id, ch.name AS channel_name,
                ct.id AS contact_id, ct.full_name AS contact_name, ct.phone_digits,
                u.full_name AS assigned_name, cr.id AS reason_id, cr.name AS reason_name,
                convtag.name AS conversion_tag_name, convtag.color AS conversion_tag_color
         FROM public.conversations c
         JOIN public.queues q ON q.id = c.queue_id
         JOIN public.channels ch ON ch.id = c.channel_id
         JOIN public.contacts ct ON ct.id = c.contact_id
         LEFT JOIN public.users u ON u.id = c.assigned_user_id
         LEFT JOIN public.close_reasons cr ON cr.id = c.close_reason_id
         LEFT JOIN public.tags convtag ON convtag.id = c.conversion_tag_id AND convtag.organization_id = c.organization_id
         WHERE c.id = $1 AND ${vis.sql}`, [id, ...vis.params])).rows[0];
      if (!row) throw new HttpError(404, 'not_found', 'Recurso não encontrado');
      const conversationTags = (await c.query<{id:string;name:string;color:string}>(
        `SELECT t.id,t.name,t.color FROM public.conversation_tags ct
         JOIN public.tags t ON t.id=ct.tag_id AND t.organization_id=ct.organization_id
         WHERE ct.conversation_id=$1 AND t.tag_type='conversation' ORDER BY t.name`, [id])).rows;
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
        assignedToMe: row.assigned_user_id === current.userId,
        closeReason: row.reason_id ? { id: row.reason_id, name: row.reason_name } : null,
        conversionTag: row.conversion_tag_id ? { id: row.conversion_tag_id, name: row.conversion_tag_name, color: row.conversion_tag_color } : null,
        tags: conversationTags,
        queueCloseReason: queueCloseReasonView(row.queue_close_reason),
        messages: messages.map((m) => ({
          id: m.id, direction: m.direction, body: m.body, authorName: m.author_name ?? null, createdAt: m.created_at,
          replyTo: m.quoted_id ? { id: m.quoted_id, direction: m.quoted_direction, body: m.quoted_body, authorName: m.quoted_author_name ?? null } : null,
          ...(m.direction === 'saida' ? { deliveryStatus: m.delivery_status, deliveryTimes: { sentAt: m.sent_at, deliveredAt: m.delivered_at, readAt: m.read_at, failedAt: m.failed_at } } : {}),
        })),
        requisitionExists: Boolean(req2),
        // FLW-12: origem do flow (título somente com flow.view e flow visível ao ator).
        origin: await conversationOriginView(c, current, row.origin_flow_id ?? null),
        // CONV-12: bloco da pendência (null fora de pendentes). A observação aparece só a quem já vê a conversa.
        pendency: await pendencyView(c, id, current.userId),
      };
    });
  });

  app.post('/api/conversations/:id/accept', async (req) => {
    const p = await requireAuth(req);
    need(p, 'conv.accept');
    const id = uuidParam((req.params as Record<string, string>).id);
    return withTenant(pool, p.orgId, async (c) => {
      const current = await lockAndLoadCurrentAccess(c, p, ['conv.accept']);
      const vis = visibility(current, 'c', 2);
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

  async function appendMessage(p: Principal, id: string, body: string, direction: 'entrada' | 'saida', required: Permission, replyToMessageId: string | null = null): Promise<Record<string, unknown>> {
    return withTenant(pool, p.orgId, async (c) => {
      const current = await lockAndLoadCurrentAccess(c, p, [required]);
      const vis = visibility(current, 'c', 2);
      const row = (await c.query<{ status: string; assigned_user_id: string | null }>(
        `SELECT c.status, c.assigned_user_id FROM public.conversations c WHERE c.id = $1 AND ${vis.sql} FOR UPDATE`,
        [id, ...vis.params])).rows[0];
      if (!row) {
        // Contrato §7: entrada em pendência "Do agente" de outro responde 409 a quem tem canal, fila e visão; demais casos seguem 404.
        if (direction === 'entrada' && current.conversationView !== 'none') {
          const privada = await c.query(
            `SELECT 1 FROM public.conversations c
             WHERE c.id = $1 AND c.status = 'pendente' AND c.pending_visibility = 'agente' AND c.assigned_user_id IS DISTINCT FROM $2
               AND ($3::boolean OR c.channel_id = ANY($4::uuid[])) AND ($5::boolean OR c.queue_id = ANY($6::uuid[]))
               AND NOT EXISTS (SELECT 1 FROM public.conversation_hidden h WHERE h.conversation_id = c.id AND h.user_id = $2)
             FOR UPDATE`,
            [id, current.userId, current.permissions.has('channels.view_all'), current.channelIds, current.permissions.has('queues.view_all'), current.queueIds]);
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
        if (row.status !== 'em_atendimento' || row.assigned_user_id !== current.userId) {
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
        [p.orgId, id, direction, direction === 'saida' ? current.userId : null, body, replyToMessageId])).rows[0];
      await c.query(
        `INSERT INTO public.conversation_events (organization_id, conversation_id, kind, actor_user_id, label)
         VALUES ($1, $2, $3, $4, $5)`,
        [p.orgId, id, direction === 'saida' ? 'mensagem_saida' : 'mensagem_entrada', direction === 'saida' ? current.userId : null,
          direction === 'saida' ? 'Mensagem enviada' : 'Mensagem recebida'],
      );
      await c.query('UPDATE public.conversations SET updated_at = now() WHERE id = $1', [id]);
      await audit(c, { orgId: p.orgId, actorId: direction === 'saida' ? current.userId : null,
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
    return reply.code(201).send(await appendMessage(p, id, body, 'saida', 'conv.message', replyToMessageId));
  });

  app.post('/api/conversations/:id/simulated-reply', async (req, reply) => {
    if (!cfg.simulatedChannel) throw new HttpError(404, 'not_found', 'Recurso não encontrado');
    const p = await requireAuth(req);
    need(p, 'conv.simulate');
    const id = uuidParam((req.params as Record<string, string>).id);
    const b=(req.body ?? {}) as Record<string, unknown>;
    const body = text(b, 'body', 1, 2000) ?? '';
    const replyToMessageId = b.replyToMessageId == null ? null : uuidParam(b.replyToMessageId);
    return reply.code(201).send(await appendMessage(p, id, body, 'entrada', 'conv.simulate', replyToMessageId));
  });

  app.post('/api/conversations/:id/messages/:messageId/simulated-delivery', async (req) => {
    if (!cfg.simulatedChannel) throw new HttpError(404, 'not_found', 'Recurso não encontrado');
    const p = await requireAuth(req); need(p, 'conv.simulate');
    const id = uuidParam((req.params as Record<string, string>).id);
    const messageId = uuidParam((req.params as Record<string, string>).messageId);
    const status = (req.body as Record<string, unknown> | null)?.status;
    if (status !== 'delivered' && status !== 'read' && status !== 'failed') bad('Status de entrega inválido');
    return withTenant(pool, p.orgId, async (c) => {
      const currentAccess = await lockAndLoadCurrentAccess(c, p, ['conv.simulate']);
      const vis = visibility(currentAccess, 'c', 2);
      const conv = (await c.query<{ status: string; assigned_user_id: string | null }>(
        `SELECT c.status,c.assigned_user_id FROM public.conversations c WHERE c.id=$1 AND ${vis.sql} FOR UPDATE`, [id, ...vis.params])).rows[0];
      if (!conv) throw new HttpError(404, 'not_found', 'Conversa não encontrada');
      if (conv.status !== 'em_atendimento' || conv.assigned_user_id !== currentAccess.userId) throw new HttpError(409, 'conversation_not_available', 'Conversa não está atribuída a você');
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
    return withTenant(pool, p.orgId, async (c) => {
      const current = await lockAndLoadCurrentAccess(c, p, ['conv.simulate', 'conv.message']);
      const vis = visibility(current, 'c', 2);
      const conv = (await c.query<{ status:string; assigned_user_id:string|null }>(
        `SELECT c.status,c.assigned_user_id FROM public.conversations c WHERE c.id=$1 AND ${vis.sql} FOR UPDATE`, [id,...vis.params])).rows[0];
      if (!conv) throw new HttpError(404, 'not_found', 'Conversa não encontrada');
      if (conv.status !== 'em_atendimento' || conv.assigned_user_id !== current.userId) throw new HttpError(409, 'conversation_not_available', 'Conversa não está atribuída a você');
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

  app.get('/api/conversations/:id/close-flow-preview', async (req) => {
    const p = await requireAuth(req); need(p,'conv.close');
    const id = uuidParam((req.params as Record<string,string>).id);
    const reasonId = (req.query as Record<string,unknown>).reasonId;
    if (typeof reasonId !== 'string' || !UUID.test(reasonId)) throw new HttpError(400,'validation_error','Motivo inválido.');
    return withTenant(pool,p.orgId,async(c)=>{
      const current = await lockAndLoadCurrentAccess(c,p,['conv.close']);
      const vis = visibility(current,'c',2);
      const conv=(await c.query<{version:number;status:string;contact_id:string}>(`SELECT c.version,c.status,c.contact_id FROM public.conversations c WHERE c.id=$1 AND ${vis.sql}`,[id,...vis.params])).rows[0];
      if(!conv) throw new HttpError(404,'not_found','Conversa não encontrada.');
      const rule=(await c.query<{id:string;revision:number;allow_skip:boolean;definition_id:string;definition_name:string;kind:string;stage_id:string;stage_name:string;responsible_user_id:string;responsible_name:string}>(
        `SELECT r.id,r.revision,r.allow_skip,r.definition_id,d.name AS definition_name,d.kind,r.stage_id,s.name AS stage_name,
          r.responsible_user_id,u.full_name AS responsible_name FROM public.close_reason_flow_rules r
         JOIN public.flow_definitions d ON d.id=r.definition_id AND d.organization_id=r.organization_id
         JOIN public.flow_stages s ON s.id=r.stage_id AND s.organization_id=r.organization_id
         JOIN public.users u ON u.id=r.responsible_user_id AND u.organization_id=r.organization_id
         WHERE r.organization_id=$1 AND r.close_reason_id=$2 AND r.active AND d.active AND s.active AND s.role='open' AND u.status='ativo'`,[p.orgId,reasonId])).rows[0];
      const rawTagId=(req.query as Record<string,unknown>).conversionTagId;
      let conversionFlow:null|Record<string,unknown>=null;
      if(rawTagId!==undefined){
        if(typeof rawTagId!=='string'||!UUID.test(rawTagId))throw new HttpError(400,'validation_error','Tag de conversão inválida.');
        const tag=(await c.query(`SELECT id FROM public.tags WHERE id=$1 AND organization_id=$2 AND tag_type='conversation' AND active`,[rawTagId,p.orgId])).rowCount;
        if(!tag)throw new HttpError(400,'conversion_tag_invalid','Tag de conversão inválida ou inativa.');
        const mapping=(await c.query<{id:string;revision:number;definition_id:string;definition_name:string;kind:string;target_stage_id:string;target_stage_name:string}>(
          `SELECT r.id,r.revision,r.definition_id,d.name AS definition_name,d.kind,r.target_stage_id,s.name AS target_stage_name
           FROM public.conversion_tag_flow_rules r JOIN public.flow_definitions d ON d.id=r.definition_id AND d.organization_id=r.organization_id
           JOIN public.flow_stages s ON s.id=r.target_stage_id AND s.organization_id=r.organization_id
           WHERE r.organization_id=$1 AND r.tag_id=$2 AND r.active AND d.active AND s.active FOR SHARE OF r,d,s`,[p.orgId,rawTagId])).rows[0];
        if(mapping){
          const matches=(await c.query<{version:number;stage_id:string;stage_name:string}>(
            `SELECT f.version,f.stage_id,s.name AS stage_name FROM public.flows f
             JOIN public.flow_stages s ON s.id=f.stage_id AND s.organization_id=f.organization_id
             WHERE f.organization_id=$1 AND f.contact_id=$2 AND f.definition_id=$3 AND f.status='open'
             ORDER BY f.id LIMIT 2`,[p.orgId,conv.contact_id,mapping.definition_id])).rows;
          conversionFlow={ruleId:mapping.id,ruleRevision:mapping.revision,definition:{id:mapping.definition_id,name:mapping.definition_name,kind:mapping.kind},targetStageId:mapping.target_stage_id,targetStageName:mapping.target_stage_name,candidateCount:matches.length,
            candidate:matches.length===1?{version:matches[0].version,stageId:matches[0].stage_id,stageName:matches[0].stage_name}:null};
        }
      }
      if(!rule) return {version:conv.version,flow:null,conversionFlow};
      return {version:conv.version,flow:{ruleId:rule.id,ruleRevision:rule.revision,allowSkip:rule.allow_skip,definition:{id:rule.definition_id,name:rule.definition_name,kind:rule.kind},stageId:rule.stage_id,stageName:rule.stage_name,responsibleUserId:rule.responsible_user_id,responsibleName:rule.responsible_name},conversionFlow};
    });
  });

  app.post('/api/conversations/:id/close', async (req) => {
    const p = await requireAuth(req);
    need(p, 'conv.close');
    const id = uuidParam((req.params as Record<string, string>).id);
    const b = (req.body ?? {}) as Record<string, unknown>;
    const reasonId = typeof b.reasonId === 'string' && UUID.test(b.reasonId) ? b.reasonId : null;
    if (!reasonId) throw new HttpError(400, 'reason_required', 'Informe o motivo de encerramento');
    const conversionTagId = b.conversionTagId === undefined || b.conversionTagId === null || b.conversionTagId === ''
      ? null : typeof b.conversionTagId === 'string' && UUID.test(b.conversionTagId) ? b.conversionTagId : null;
    if (b.conversionTagId !== undefined && b.conversionTagId !== null && b.conversionTagId !== '' && !conversionTagId) {
      throw new HttpError(400, 'validation_error', 'Tag de conversão inválida');
    }
    return withTenant(pool, p.orgId, async (c) => {
      const current = await lockAndLoadCurrentAccess(c, p, ['conv.close']);
      const vis = visibility(current, 'c', 2);
      const row = (await c.query<{ status: string; assigned_user_id: string | null; version: number; contact_id:string }>(
        `SELECT c.status, c.assigned_user_id, c.version,c.contact_id FROM public.conversations c WHERE c.id = $1 AND ${vis.sql} FOR UPDATE`,
        [id, ...vis.params])).rows[0];
      if (!row) throw new HttpError(404, 'not_found', 'Recurso não encontrado');
      if (row.status !== 'em_atendimento' || row.assigned_user_id !== p.userId) {
        throw new HttpError(409, 'conversation_not_available', 'Só o agente atribuído pode encerrar a conversa');
      }
      const reason = (await c.query<{id:string;name:string}>(
        'SELECT id,name FROM public.close_reasons WHERE id = $1 AND active FOR SHARE', [reasonId])).rows[0];
      if (!reason) throw new HttpError(400, 'reason_required', 'Motivo inválido ou inativo');
      const rule = (await c.query<{id:string;definition_id:string;stage_id:string;responsible_user_id:string;allow_skip:boolean;revision:number;kind:string}>(
        `SELECT r.id,r.definition_id,r.stage_id,r.responsible_user_id,r.allow_skip,r.revision,d.kind
         FROM public.close_reason_flow_rules r JOIN public.flow_definitions d ON d.id=r.definition_id AND d.organization_id=r.organization_id
         WHERE r.organization_id=$1 AND r.close_reason_id=$2 AND r.active FOR SHARE OF r,d`, [p.orgId,reasonId])).rows[0] ?? null;
      let conversionTag: {id:string;name:string;color:string}|null = null;
      let conversionRule: {id:string;revision:number;definition_id:string;target_stage_id:string}|null = null;
      let conversionCandidate: {id:string;version:number}|null = null;
      if(conversionTagId){
        conversionTag=(await c.query<{id:string;name:string;color:string}>(`SELECT id,name,color FROM public.tags
          WHERE id=$1 AND organization_id=$2 AND tag_type='conversation' AND active FOR SHARE`,[conversionTagId,p.orgId])).rows[0]??null;
        if(!conversionTag)throw new HttpError(400,'conversion_tag_invalid','Tag de conversão inválida ou inativa');
        conversionRule=(await c.query<{id:string;revision:number;definition_id:string;target_stage_id:string}>(
          `SELECT r.id,r.revision,r.definition_id,r.target_stage_id FROM public.conversion_tag_flow_rules r
           JOIN public.flow_definitions d ON d.id=r.definition_id AND d.organization_id=r.organization_id
           JOIN public.flow_stages s ON s.id=r.target_stage_id AND s.organization_id=r.organization_id
           WHERE r.organization_id=$1 AND r.tag_id=$2 AND r.active AND d.active AND s.active FOR SHARE OF r,d,s`,[p.orgId,conversionTagId])).rows[0]??null;
        if(conversionRule){
          const plan=b.conversionFlowPlan&&typeof b.conversionFlowPlan==='object'?b.conversionFlowPlan as Record<string,unknown>:null;
          if(!Number.isInteger(b.expectedVersion)||b.expectedVersion!==row.version||!plan||plan.ruleRevision!==conversionRule.revision)
            throw new HttpError(409,'version_conflict','A conversa ou a regra da tag mudou. Atualize a prévia antes de encerrar.');
          const matches=(await c.query<{id:string;version:number}>(`SELECT id,version FROM public.flows
            WHERE organization_id=$1 AND contact_id=$2 AND definition_id=$3 AND status='open' ORDER BY id LIMIT 2 FOR UPDATE`,
            [p.orgId,row.contact_id,conversionRule.definition_id])).rows;
          if(matches.length>1)throw new HttpError(409,'conversion_flow_ambiguous','Há mais de um Flow aberto desse modelo para o contato. Peça para resolver a duplicidade antes de encerrar com esta tag.');
          const expectedFlowVersion=matches[0]?.version??null;
          if(plan.flowVersion!==expectedFlowVersion)throw new HttpError(409,'conversion_flow_changed','Os Flows elegíveis mudaram. Atualize a prévia antes de encerrar.');
          conversionCandidate=matches[0]??null;
        }
      } else if(b.conversionFlowPlan!==undefined) {
        throw new HttpError(409,'conversion_flow_rule_changed','A tag de conversão selecionada mudou. Atualize a prévia.');
      }
      const plan = b.flowPlan && typeof b.flowPlan === 'object' ? b.flowPlan as Record<string,unknown> : null;
      let flow: {id:string;title:string;stageId:string;responsibleUserId:string}|null = null;
      if (rule) {
        if (!Number.isInteger(b.expectedVersion) || b.expectedVersion !== row.version || !plan || plan.ruleRevision !== rule.revision) {
          throw new HttpError(409, 'version_conflict', 'A conversa ou a regra mudou. Atualize a prévia antes de encerrar.');
        }
        if (plan.skip === true) {
          if (!rule.allow_skip) throw new HttpError(400, 'flow_skip_not_allowed', 'Esta regra exige a criação do Flow.');
        } else {
          const title = typeof plan.title === 'string' ? plan.title.trim() : '';
          if ((plan.stageId !== undefined && plan.stageId !== rule.stage_id) ||
              (plan.responsibleUserId !== undefined && plan.responsibleUserId !== rule.responsible_user_id)) {
            throw new HttpError(403, 'flow_assignment_unavailable', 'Etapa e responsável são definidos pela regra de Flow.');
          }
          const stageId = rule.stage_id;
          const responsibleUserId = rule.responsible_user_id;
          if (title.length < 3 || title.length > 120) throw new HttpError(400, 'flow_title_invalid', 'O título do Flow deve ter entre 3 e 120 caracteres.');
          const destination = (await c.query(`SELECT 1 FROM public.flow_definitions d JOIN public.flow_stages s ON s.definition_id=d.id
            JOIN public.users u ON u.organization_id=d.organization_id WHERE d.id=$1 AND d.organization_id=$2 AND d.active
            AND s.id=$3 AND s.active AND s.role='open' AND u.id=$4 AND u.status='ativo'`,
            [rule.definition_id,p.orgId,stageId,responsibleUserId])).rowCount;
          if (!destination) throw new HttpError(409, 'flow_destination_changed', 'O destino do Flow ficou indisponível. Atualize a prévia.');
          const created = (await c.query<{id:string}>(`INSERT INTO public.flows
            (organization_id,kind,definition_id,stage_id,title,status,responsible_user_id,created_by_user_id,contact_id)
            VALUES($1,$2,$3,$4,$5,'open',$6,$7,$8) RETURNING id`,
            [p.orgId,rule.kind,rule.definition_id,stageId,title,responsibleUserId,p.userId,row.contact_id])).rows[0];
          await c.query(`INSERT INTO public.flow_checklist_states(organization_id,flow_id,stage_id,item_id)
            SELECT $1,$2,$3,id FROM public.flow_stage_checklist_items WHERE organization_id=$1 AND stage_id=$3 AND active`,
            [p.orgId,created.id,stageId]);
          await c.query(`INSERT INTO public.flow_timeline_events(organization_id,flow_id,actor_user_id,event_type,origin,to_stage_id,close_reason_flow_rule_id)
            VALUES($1,$2,$3,'created','automation',$4,$5)`, [p.orgId,created.id,p.userId,stageId,rule.id]);
          flow = {id:created.id,title,stageId,responsibleUserId};
        }
      }
      if (b.flowPlan !== undefined && !rule) throw new HttpError(409, 'flow_rule_changed', 'A regra de Flow foi removida ou inativada. Atualize a conversa.');
      let conversionMove:null|{id:string;status:string;version:number;stageId:string}=null;
      if(conversionRule&&conversionCandidate) conversionMove=await moveOpenFlowByConversionTag(c,p,conversionCandidate.id,conversionRule.target_stage_id,conversionRule.id,conversionCandidate.version);
      const upd = await c.query<{ version: number }>(
        `UPDATE public.conversations SET status = 'encerrada', close_reason_id = $2, conversion_tag_id = $3, closed_at = now(),
                updated_at = now(), version = version + 1
         WHERE id = $1 RETURNING version`, [id, reasonId, conversionTagId]);
      await c.query(
        `INSERT INTO public.conversation_events (organization_id, conversation_id, kind, actor_user_id, label)
         VALUES ($1, $2, 'encerrada', $3, $4)`, [p.orgId, id, p.userId,
          `Atendimento encerrado · Motivo: ${reason.name}${conversionTag ? ` · Conversão: ${conversionTag.name}` : ''}`]);
      await audit(c, { orgId: p.orgId, actorId: p.userId, action: 'conversation_closed', objectType: 'conversation', objectId: id,
        detail: {reasonId,...(conversionTagId ? {conversionTagId} : {}),...(flow ? {flowCreated:true} : {}),...(conversionMove ? {flowMoved:true} : {})} });
      return { id, status: 'encerrada', version: upd.rows[0].version, closeReason: { id: reason.id, name: reason.name },
        conversionTag: conversionTag ? { id: conversionTag.id, name: conversionTag.name, color: conversionTag.color } : null, flow, conversionFlow:conversionMove };
    });
  });

  // CONV-40 (parcial): fechamento coletivo atômico, sem envio externo de texto.
  app.post('/api/conversations/close-bulk', async (req) => {
    const p = await requireAuth(req);
    need(p, 'conv.close.bulk');
    const b = (req.body ?? {}) as Record<string, unknown>;
    if (b.message !== undefined && b.message !== null && typeof b.message !== 'string') {
      throw new HttpError(400, 'validation_error', 'Mensagem de encerramento inválida.');
    }
    if (typeof b.message === 'string' && b.message.trim()) {
      throw new HttpError(409, 'provider_unavailable', 'Mensagem de encerramento indisponível: nenhum provedor de envio está conectado. Nenhuma mensagem foi enviada.');
    }
    if (!Array.isArray(b.items) || b.items.length < 1 || b.items.length > 100) {
      throw new HttpError(400, 'items_invalid', 'Informe de 1 a 100 conversas.');
    }
    const versions = new Map<string, number>();
    for (const item of b.items) {
      if (!item || typeof item !== 'object') throw new HttpError(400, 'items_invalid', 'Cada conversa deve conter id e versão.');
      const row = item as Record<string, unknown>;
      if (typeof row.id !== 'string' || !UUID.test(row.id) || !Number.isInteger(row.version) || (row.version as number) < 1 || versions.has(row.id.toLowerCase())) {
        throw new HttpError(400, 'items_invalid', 'IDs devem ser únicos e cada versão deve ser um inteiro positivo.');
      }
      versions.set(row.id.toLowerCase(), row.version as number);
    }
    const queueId = typeof b.queueId === 'string' && UUID.test(b.queueId) ? b.queueId : null;
    const reasonId = typeof b.reasonId === 'string' && UUID.test(b.reasonId) ? b.reasonId : null;
    const conversionTagId = b.conversionTagId === undefined || b.conversionTagId === null || b.conversionTagId === ''
      ? null : typeof b.conversionTagId === 'string' && UUID.test(b.conversionTagId) ? b.conversionTagId : null;
    if (!queueId || !reasonId) throw new HttpError(400, 'validation_error', 'Informe a fila e o motivo de encerramento.');
    if (b.conversionTagId !== undefined && b.conversionTagId !== null && b.conversionTagId !== '' && !conversionTagId) {
      throw new HttpError(400, 'validation_error', 'Tag de conversão inválida.');
    }
    const ids = [...versions.keys()].sort();
    return withTenant(pool, p.orgId, async (c) => {
      const current = await lockAndLoadCurrentAccess(c, p, ['conv.close.bulk']);
      const vis = visibility(current, 'c', 3);
      const locked = await c.query<{ id: string; status: string; version: number; queue_id: string }>(
        `SELECT c.id,c.status,c.version,c.queue_id FROM public.conversations c
         WHERE c.id=ANY($1::uuid[]) AND c.queue_id=$2 AND ${vis.sql}
         ORDER BY c.id FOR UPDATE OF c`, [ids, queueId, ...vis.params]);
      if (locked.rowCount !== ids.length) throw new HttpError(404, 'not_found', 'Uma ou mais conversas não foram encontradas.');
      for (const row of locked.rows) {
        if (!['fila', 'em_atendimento'].includes(row.status)) throw new HttpError(409, 'conversation_not_available', 'Uma ou mais conversas não podem ser encerradas neste estado.');
        if (row.version !== versions.get(row.id)) throw new HttpError(409, 'version_conflict', 'Uma ou mais conversas foram alteradas. Atualize a fila e tente novamente.');
      }
      const reason = (await c.query<{id:string;name:string}>(
        'SELECT id,name FROM public.close_reasons WHERE id=$1 AND active FOR SHARE', [reasonId])).rows[0];
      if (!reason) throw new HttpError(400, 'reason_required', 'Motivo inválido ou inativo.');
      let conversionTag: {id:string;name:string;color:string}|null = null;
      if (conversionTagId) {
        conversionTag = (await c.query<{id:string;name:string;color:string}>(
          `SELECT id,name,color FROM public.tags WHERE id=$1 AND tag_type='conversation' AND active FOR SHARE`, [conversionTagId])).rows[0] ?? null;
        if (!conversionTag) throw new HttpError(400, 'conversion_tag_invalid', 'Tag de conversão inválida ou inativa.');
      }
      const results: Array<{id:string;status:string;version:number}> = [];
      for (const row of locked.rows) {
        const updated = await c.query<{version:number}>(
          `UPDATE public.conversations SET status='encerrada',close_reason_id=$2,conversion_tag_id=$3,closed_at=now(),updated_at=now(),version=version+1
           WHERE id=$1 AND version=$4 RETURNING version`, [row.id, reasonId, conversionTagId, versions.get(row.id)]);
        if (updated.rowCount !== 1) throw new HttpError(409, 'version_conflict', 'Uma ou mais conversas foram alteradas.');
        await c.query(
          `INSERT INTO public.conversation_events(organization_id,conversation_id,kind,actor_user_id,label)
           VALUES($1,$2,'encerrada',$3,$4)`, [p.orgId,row.id,p.userId,`Atendimento encerrado em lote · Motivo: ${reason.name}${conversionTag ? ` · Conversão: ${conversionTag.name}` : ''}`]);
        await audit(c, { orgId:p.orgId, actorId:p.userId, action:'conversation_closed_bulk', objectType:'conversation', objectId:row.id,
          detail: conversionTagId ? {reasonId,conversionTagId,batchSize:ids.length} : {reasonId,batchSize:ids.length} });
        results.push({id:row.id,status:'encerrada',version:updated.rows[0].version});
      }
      return {count:results.length,items:results,closeReason:{id:reason.id,name:reason.name},conversionTag,
        messageSent:false,message:'Nenhuma mensagem foi enviada ao contato.'};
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
    return withTenant(pool, p.orgId, async (c) => {
      const current = await lockAndLoadCurrentAccess(c, p, ['conv.close_in_queue']);
      const vis = visibility(current, 'c', 2);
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
    return withTenant(pool, p.orgId, async (c) => {
      const current = await lockAndLoadCurrentAccess(c, p, ['conv.view']);
      const vis = visibility(current, 'c', 2, { closedByActor: true });
      const ok = (await c.query(`SELECT 1 FROM public.conversations c WHERE c.id = $1 AND ${vis.sql}`, [id, ...vis.params])).rowCount;
      if (!ok) throw new HttpError(404, 'not_found', 'Recurso não encontrado');
      const rows = (await c.query(
        `SELECT e.kind, e.label, e.observation, e.created_at,
                CASE WHEN f.id IS NOT NULL AND $2::boolean AND
                  ($3::boolean OR f.responsible_user_id = $4::uuid OR EXISTS (
                    SELECT 1 FROM public.flow_assignments fa WHERE fa.organization_id = f.organization_id
                      AND fa.flow_id = f.id AND fa.user_id = $4::uuid) OR
                   ($5::boolean AND (EXISTS (
                    SELECT 1 FROM public.flow_assignments fa JOIN public.group_members gm
                      ON gm.group_id = fa.group_id AND gm.organization_id = fa.organization_id AND gm.user_id = $4::uuid
                    JOIN public.access_groups g ON g.id = fa.group_id AND g.organization_id = fa.organization_id AND g.active AND g.is_equipe
                    WHERE fa.organization_id = f.organization_id AND fa.flow_id = f.id) OR EXISTS (
                    SELECT 1 FROM public.group_members m1 JOIN public.group_members m2
                      ON m2.group_id = m1.group_id AND m2.organization_id = m1.organization_id AND m2.user_id = $4::uuid
                    JOIN public.access_groups g ON g.id = m1.group_id AND g.organization_id = m1.organization_id AND g.active AND g.is_equipe
                    WHERE m1.organization_id = f.organization_id AND m1.user_id = f.responsible_user_id))))
                  THEN e.flow_id ELSE NULL::uuid END AS flow_id,
                u.full_name AS actor_name
         FROM public.conversation_events e LEFT JOIN public.users u ON u.id = e.actor_user_id AND u.organization_id = e.organization_id
         LEFT JOIN public.flows f ON f.id = e.flow_id AND f.organization_id = e.organization_id
         WHERE e.organization_id = $1 AND e.conversation_id = $6 ORDER BY e.created_at ASC`,
        [p.orgId, current.permissions.has('flow.view'), current.permissions.has('flow.view_global'), current.userId, current.permissions.has('flow.view_group'), id])).rows;
      return { items: rows.map((r) => ({ kind: r.kind, label: r.label, observation: r.observation ?? null, flowId: r.flow_id ?? null, actorName: r.actor_name ?? null, createdAt: r.created_at })) };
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
      const current = await lockAndLoadCurrentAccess(c, p, ['conv.simulate']);
      const q = (await c.query<{ channel_id: string }>(
        `SELECT q.channel_id FROM public.queues q
         WHERE q.id = $1 AND ($2::boolean OR q.channel_id = ANY($3::uuid[])) AND ($4::boolean OR q.id = ANY($5::uuid[]))`,
        [queueId, current.permissions.has('channels.view_all'), current.channelIds, current.permissions.has('queues.view_all'), current.queueIds])).rows[0];
      if (!q) throw new HttpError(404, 'not_found', 'Fila não encontrada');

      let cid = contactId;
      if (cid) {
        if (!(await c.query('SELECT 1 FROM public.contacts WHERE id = $1', [cid])).rowCount) {
          throw new HttpError(404, 'not_found', 'Contato não encontrado');
        }
      } else {
        await lockContactCreation(c,current.orgId);
        const existing = (await c.query<{ id: string }>('SELECT id FROM public.contacts WHERE phone_digits = $1', [newPhone])).rows[0];
        if (existing) cid = existing.id;
        else {
          if(nc&&!confirmNewContact) {
            const matches=await findSimilarContacts(c,current,{fullName:newName,phone:newPhone});
            if(matches.length) throw new HttpError(409,'similar_contact','Há contatos parecidos. Revise antes de criar outro cadastro.',{items:presentSimilarContacts(matches,current)});
          }
          const defaults = await contactQualificationDefaults(c,current.orgId);
          const inboundRelationshipCode = current.orgType === 'saude' ? 'relationship.patient_prospect' : 'relationship.prospect';
          const inboundRelationship = (await c.query<{ name: string }>(
            `SELECT name FROM public.contact_qualification_options
             WHERE organization_id=$1 AND kind='relationship' AND system_code=$2 AND active`,
            [current.orgId, inboundRelationshipCode])).rows[0];
          if (!inboundRelationship) throw new HttpError(503, 'unavailable', 'Relacionamento potencial indisponível para novos contatos de entrada');
          cid = (await c.query<{ id: string }>(
            `INSERT INTO public.contacts (organization_id, full_name, phone_digits, status, relationship, category)
             VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
            [current.orgId, newName, newPhone, defaults.status, inboundRelationship.name, defaults.category])).rows[0].id;
          await audit(c, { orgId: current.orgId, actorId: current.userId, action: 'contact_created', objectType: 'contact', objectId: cid, detail: { by: 'inbound' } });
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
          [current.orgId, cid, status.inactive_name, status.active_name],
        );
        await audit(c, { orgId: current.orgId, actorId: null, action: 'contact_status_auto_reactivated', objectType: 'contact', objectId: cid,
          detail: { reason: 'Conversa iniciada pelo contato' } });
      }

      const anyOpen = (await c.query<{ id: string }>(
        "SELECT id FROM public.conversations WHERE contact_id = $1 AND status IN ('fila', 'em_atendimento', 'pendente')", [cid])).rows[0];
      let convId: string;
      let reused = false;
      let effectiveQueueId = queueId;
      if (anyOpen) {
        const vis = visibility(current, 'c', 2);
        const visible = (await c.query(`SELECT 1 FROM public.conversations c WHERE c.id = $1 AND ${vis.sql}`, [anyOpen.id, ...vis.params])).rowCount;
        if (!visible) throw new HttpError(409, 'conversation_not_available', 'Contato já possui atendimento em andamento');
        convId = anyOpen.id;
        reused = true;
      } else {
        const preference = (await c.query<{ preferred_queue_id: string | null; compatible_id: string | null }>(
          `SELECT ct.preferred_queue_id,
                  CASE WHEN q.active AND q.kind='entrada' AND q.channel_id=$3
                              AND ($4::boolean OR q.channel_id=ANY($5::uuid[]))
                              AND ($6::boolean OR q.id=ANY($7::uuid[])) THEN q.id END AS compatible_id
             FROM public.contacts ct LEFT JOIN public.queues q ON q.id=ct.preferred_queue_id AND q.organization_id=ct.organization_id
            WHERE ct.id=$1 AND ct.organization_id=$2`, [cid, current.orgId, q.channel_id, current.permissions.has('channels.view_all'), current.channelIds,
            current.permissions.has('queues.view_all'), current.queueIds])).rows[0];
        if (preference?.compatible_id) effectiveQueueId = preference.compatible_id;
        else if (preference?.preferred_queue_id) await audit(c, { orgId: current.orgId, actorId: null,
          action: 'contact_preferred_queue_not_applied', objectType: 'contact', objectId: cid,
          detail: { reason: 'incompatible_or_inactive' } });
        convId = (await c.query<{ id: string }>(
          `INSERT INTO public.conversations (organization_id, contact_id, channel_id, queue_id, status)
           VALUES ($1, $2, $3, $4, 'fila') RETURNING id`, [current.orgId, cid, q.channel_id, effectiveQueueId])).rows[0].id;
        await c.query(
          `INSERT INTO public.conversation_events (organization_id, conversation_id, kind, label)
           VALUES ($1, $2, 'aberta', 'Conversa aberta pelo canal simulado')`, [current.orgId, convId]);
        const prior = Number((await c.query<{ n: string }>(
          'SELECT count(*)::text AS n FROM public.contact_interactions WHERE organization_id=$1 AND contact_id=$2', [current.orgId,cid])).rows[0].n);
        const interactionNo = prior + 1;
        await c.query(
          `INSERT INTO public.contact_interactions (organization_id, contact_id, conversation_id, interaction_no)
           VALUES ($1,$2,$3,$4)`, [current.orgId,cid,convId,interactionNo]);
        if (interactionNo === 1) {
          await c.query('UPDATE public.contacts SET first_contact_at=now(), first_contact_active=true WHERE id=$1', [cid]);
          await c.query(
            `INSERT INTO public.contact_first_contact_history (organization_id,contact_id,kind,conversation_id)
             VALUES ($1,$2,'registered',$3)`, [current.orgId,cid,convId]);
        } else if (interactionNo === 2) {
          const removed = await c.query(
            `UPDATE public.contacts SET first_contact_active=false, first_contact_removed_at=now()
             WHERE id=$1 AND first_contact_active=true RETURNING id`, [cid]);
          if (removed.rowCount) await c.query(
            `INSERT INTO public.contact_first_contact_history (organization_id,contact_id,kind,conversation_id)
             VALUES ($1,$2,'second_interaction_removed',$3)`, [current.orgId,cid,convId]);
        }
      }
      await c.query(
        `INSERT INTO public.messages (organization_id, conversation_id, direction, body) VALUES ($1, $2, 'entrada', $3)`,
        [current.orgId, convId, body]);
      await c.query(
        `INSERT INTO public.conversation_events (organization_id, conversation_id, kind, label)
         VALUES ($1, $2, 'mensagem_entrada', 'Mensagem recebida')`, [current.orgId, convId]);
      await audit(c, { orgId: current.orgId, actorId: current.userId, action: 'inbound_received', objectType: 'conversation', objectId: convId, detail: { count: 1 } });
      const distributedTo = reused ? null : await distributeInbound(c, {
        organizationId: current.orgId, conversationId: convId, channelId: q.channel_id, queueId: effectiveQueueId, defaultQueueId: queueId,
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
    return withTenant(pool, p.orgId, async (c) => {
      const current = await lockAndLoadCurrentAccess(c, p, ['requisition.read']);
      const vis = visibility(current, 'c', 2);
      if (!(await c.query(`SELECT 1 FROM public.conversations c WHERE c.id = $1 AND ${vis.sql}`, [id, ...vis.params])).rowCount) {
        throw new HttpError(404, 'not_found', 'Recurso não encontrado');
      }
      // Determine the grant before reading the requisition so profiles without it never load health fields.
      const sens = current.permissions.has('contact.sensitive.read');
      const r = (await c.query<{ id: string; version: number; convenio: string | null; plano: string | null; updated_at: Date }>(
        `SELECT id, version, ${sens ? 'convenio, plano' : 'NULL::text AS convenio, NULL::text AS plano'}, updated_at
           FROM public.requisitions WHERE conversation_id = $1`, [id])).rows[0];
      if (!r) return { exists: false };
      // Procedimentos e códigos TUSS são dados de saúde: só com contact.sensitive.read (contrato seção 4).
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
    try {
      return await withTenant(pool, p.orgId, async (c) => {
        const current = await lockAndLoadCurrentAccess(c, p, ['requisition.write', 'contact.sensitive.read']);
        const vis = visibility(current, 'c', 2);
        // Bloqueia primeiro a linha da conversa, que sempre existe; a primeira gravação concorrente fica em fila.
        const conv = (await c.query<{ status: string; assigned_user_id: string | null }>(
          `SELECT c.status, c.assigned_user_id FROM public.conversations c WHERE c.id = $1 AND ${vis.sql} FOR UPDATE`,
          [id, ...vis.params])).rows[0];
        if (!conv) throw new HttpError(404, 'not_found', 'Recurso não encontrado');
        if (conv.status !== 'em_atendimento' || conv.assigned_user_id !== current.userId) {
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
            [reqId, version, convenio !== undefined ? convenio : cur.convenio, plano !== undefined ? plano : cur.plano, current.userId]);
          await c.query('DELETE FROM public.requisition_items WHERE requisition_id = $1', [reqId]);
        } else {
          if (expected !== null) throw new HttpError(409, 'version_conflict', 'A requisição foi alterada. Recarregue antes de salvar.');
          reqId = (await c.query<{ id: string }>(
            `INSERT INTO public.requisitions (organization_id, conversation_id, version, convenio, plano, updated_by)
             VALUES ($1, $2, 1, $3, $4, $5) RETURNING id`,
            [p.orgId, id, convenio ?? null, plano ?? null, current.userId])).rows[0].id;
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
           VALUES ($1, $2, 'requisicao_salva', $3, $4)`, [p.orgId, id, current.userId, `Requisição salva (versão ${version})`]);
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
  // Data de nascimento é dado pessoal de alto impacto no cadastro e fica sob o mesmo gate de leitura sensível.
  const SENSITIVE_KEYS = ['birthDate', 'cpf', 'convenio', 'plano', 'sex', 'observations'] as const;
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
      `SELECT ct.id, ct.full_name, ct.phone_digits, ct.email_norm, ct.email_type,
              ${sens ? 'ct.birth_date' : 'NULL::date AS birth_date'}, ct.account_manager_id, am.full_name AS account_manager_name,
              CASE WHEN ($2::boolean OR (pq.id IS NOT NULL AND ($3::boolean OR pq.channel_id = ANY($4::uuid[])) AND ($5::boolean OR pq.id = ANY($6::uuid[])))) THEN pq.id END AS preferred_queue_id,
              CASE WHEN ($2::boolean OR (pq.id IS NOT NULL AND ($3::boolean OR pq.channel_id = ANY($4::uuid[])) AND ($5::boolean OR pq.id = ANY($6::uuid[])))) THEN pq.name END AS preferred_queue_name,
              ct.status, ct.origin, ct.relationship, ct.category,
              ct.first_contact_active, ct.first_contact_at,
              cp.activity AS professional_activity, cp.company_id, co.name AS company_name, cp.job_title,
              cp.work_mobile_digits, cp.work_phone_digits, cp.work_email_norm,
              csp.whatsapp AS social_whatsapp, csp.linkedin AS social_linkedin, csp.facebook AS social_facebook,
              csp.instagram AS social_instagram, csp.telegram AS social_telegram, csp.tiktok AS social_tiktok,
              ${sens ? 'cs.cpf_digits, cs.convenio, cs.plano, cs.sex' : 'NULL::text AS cpf_digits, NULL::text AS convenio, NULL::text AS plano, NULL::text AS sex'},
              ${sens && p.orgType === 'saude'
                ? `CASE WHEN ct.birth_date IS NULL OR ct.birth_date > CURRENT_DATE THEN NULL
                        ELSE EXTRACT(YEAR FROM age(CURRENT_DATE, ct.birth_date))::int END AS health_age`
                : 'NULL::int AS health_age'},
              ${sens ? 'obs.observation' : 'NULL::text'} AS observations,
              consent.event_type AS consent_event_type, consent.collection_channel AS consent_channel,
              consent.occurred_at AS consent_occurred_at
       FROM public.contacts ct ${sens ? 'LEFT JOIN public.contact_sensitive cs ON cs.contact_id = ct.id AND cs.organization_id=ct.organization_id' : ''}
       ${sens ? 'LEFT JOIN public.contact_observations obs ON obs.contact_id=ct.id AND obs.organization_id=ct.organization_id' : ''}
       LEFT JOIN public.users am ON am.id=ct.account_manager_id AND am.organization_id=ct.organization_id
       LEFT JOIN public.queues pq ON pq.id=ct.preferred_queue_id AND pq.organization_id=ct.organization_id
       LEFT JOIN public.contact_professional cp ON cp.contact_id=ct.id AND cp.organization_id=ct.organization_id
       LEFT JOIN public.contact_social_profiles csp ON csp.contact_id=ct.id AND csp.organization_id=ct.organization_id
       LEFT JOIN public.companies co ON co.id=cp.company_id AND co.organization_id=cp.organization_id
       LEFT JOIN LATERAL (
         SELECT event_type, collection_channel, occurred_at
           FROM public.contact_marketing_consent_events
          WHERE organization_id=ct.organization_id AND contact_id=ct.id
          ORDER BY revision DESC LIMIT 1
       ) consent ON true
       WHERE ct.id = $1 AND ct.organization_id = $7 AND ${contactVisibilitySql('ct',p.contactView,7,8)}`,
      [id, p.permissions.has('queues.view_all') && p.permissions.has('channels.view_all'), p.permissions.has('channels.view_all'), p.channelIds,
         p.permissions.has('queues.view_all'), p.queueIds,p.orgId,p.userId])).rows[0];
    if (!r) throw new HttpError(404, 'not_found', 'Contato não encontrado');
    const contactTags = sens ? (await c.query(
      `SELECT t.id,t.name,t.color,t.active FROM public.contact_tags ct JOIN public.tags t ON t.id=ct.tag_id AND t.organization_id=ct.organization_id
       WHERE ct.organization_id=$1 AND ct.contact_id=$2 ORDER BY lower(t.name),t.id`, [p.orgId,id])).rows : [];
    const profTags = sens ? await professionalTags(c,p.orgId,id) : [];
    return {
      id: r.id,
      fullName: r.full_name,
      phone: r.phone_digits,
      email: r.email_norm,
      emailType: r.email_type,
      birthDate: sens && r.birth_date ? new Date(r.birth_date).toISOString().slice(0, 10) : null,
      accountManager: r.account_manager_id ? { id: r.account_manager_id, name: r.account_manager_name } : null,
      preferredQueue: r.preferred_queue_id ? { id: r.preferred_queue_id, name: r.preferred_queue_name } : null,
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
      socialProfiles: { whatsapp:r.social_whatsapp??null, linkedin:r.social_linkedin??null, facebook:r.social_facebook??null,
        instagram:r.social_instagram??null, telegram:r.social_telegram??null, tiktok:r.social_tiktok??null },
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
      professionalTags: profTags,
      professionalTagsHidden: !sens,
    };
  }

  app.get('/api/contact-preferred-queue-options', async (req) => {
    const p = await requireAuth(req);
    need(p, 'contact.write');
    return withTenant(pool, p.orgId, async (c) => {
      const current = await lockAndLoadCurrentAccess(c, p, ['contact.write']);
      return { items: (await c.query<{ id: string; name: string; channelId: string }>(
      `SELECT q.id, q.name, q.channel_id AS "channelId"
         FROM public.queues q JOIN public.channels ch ON ch.id=q.channel_id AND ch.organization_id=q.organization_id
        WHERE q.organization_id=$1 AND q.active AND q.kind='entrada'
          AND ($2::boolean OR q.channel_id=ANY($3::uuid[])) AND ($4::boolean OR q.id=ANY($5::uuid[]))
        ORDER BY lower(q.name), q.id`, [current.orgId, current.permissions.has('channels.view_all'), current.channelIds,
        current.permissions.has('queues.view_all'), current.queueIds])).rows };
    });
  });

  async function saveContactSocialProfiles(c: pg.PoolClient, p: Principal, contactId: string, profiles: ContactSocialProfiles): Promise<void> {
    const keys = Object.keys(profiles) as SocialProfileKey[];
    if (!keys.length) return;
    const columns: Record<SocialProfileKey,string> = {
      whatsapp:'whatsapp', linkedin:'linkedin', facebook:'facebook', instagram:'instagram', telegram:'telegram', tiktok:'tiktok',
    };
    const values = keys.map((key) => profiles[key]);
    const updates = keys.map((key) => `${columns[key]}=EXCLUDED.${columns[key]}`);
    await c.query(
      `INSERT INTO public.contact_social_profiles (contact_id,organization_id,${keys.map((key) => columns[key]).join(',')},updated_by)
       VALUES ($1,$2,${values.map((_,i) => `$${i+3}`).join(',')},$${values.length+3})
       ON CONFLICT (contact_id) DO UPDATE SET ${updates.join(',')},updated_by=EXCLUDED.updated_by,updated_at=now()`,
      [contactId,p.orgId,...values,p.userId]);
  }

  async function saveProfessional(c:pg.PoolClient,p:Principal,contactId:string,v:Record<string,unknown>):Promise<void> {
    const keys=Object.keys(v); if(!keys.length)return;
    if(v.companyId){
      const visible=contactVisibilitySql('co',p.contactView,3,4);
      const valid=(await c.query(`SELECT 1 FROM public.companies co WHERE co.organization_id=$1 AND co.id=$2 AND ${visible}`,[p.orgId,v.companyId,p.orgId,p.userId])).rowCount;
      if(!valid)throw new HttpError(404,'not_found','Empresa não encontrada');
    }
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
    // A consulta de similaridade sem CPF não deve sequer juntar/ler a tabela sensível.
    const hasCpf = cpf !== null;
    const visible = contactVisibilitySql('ct', p.contactView, hasCpf ? 6 : 5, hasCpf ? 7 : 6);
    const cpfSimilarity = hasCpf
      ? `CASE WHEN $5::text IS NULL OR cs.cpf_digits IS NULL OR char_length(cs.cpf_digits)<>char_length($5) THEN 0
           ELSE 1.0::float8-(SELECT count(*)::float8/char_length($5) FROM generate_series(1,char_length($5)) pos WHERE substring(cs.cpf_digits,pos,1)<>substring($5,pos,1)) END`
      : '0::float8';
    const sameCpf = hasCpf ? '($5::text IS NOT NULL AND cs.cpf_digits=$5)' : 'false';
    const cpfCandidate = hasCpf ? 'OR ($5::text IS NOT NULL AND cs.cpf_digits OPERATOR(public.%) $5)' : '';
    const cpfOrder = hasCpf
      ? "CASE WHEN $5::text IS NULL THEN 0 ELSE public.similarity(COALESCE(cs.cpf_digits,''),$5) END"
      : '0::float8';
    const sensitiveJoin = hasCpf
      ? 'LEFT JOIN public.contact_sensitive cs ON cs.organization_id=ct.organization_id AND cs.contact_id=ct.id'
      : '';
    const rows = (await c.query<{
      id:string; full_name:string; phone_digits:string; name_similarity:number;
      phone_similarity:number; cpf_similarity:number; email_similarity:number;
      same_name:boolean; same_phone:boolean; same_cpf:boolean; same_email:boolean;
    }>(
      `SELECT ct.id,ct.full_name,ct.phone_digits,
         CASE WHEN $2::text IS NULL THEN 0 ELSE public.similarity(public.contact_similarity_normalize(ct.full_name),$2) END AS name_similarity,
         CASE WHEN $3::text IS NULL OR char_length(ct.phone_digits)<>char_length($3) THEN 0
           ELSE 1.0::float8-(SELECT count(*)::float8/char_length($3) FROM generate_series(1,char_length($3)) pos WHERE substring(ct.phone_digits,pos,1)<>substring($3,pos,1)) END AS phone_similarity,
         ${cpfSimilarity} AS cpf_similarity,
         CASE WHEN $4::text IS NULL THEN 0 ELSE public.similarity(COALESCE(ct.email_norm,''),$4) END AS email_similarity,
         ($2::text IS NOT NULL AND public.contact_similarity_normalize(ct.full_name)=$2) AS same_name,
         ($3::text IS NOT NULL AND ct.phone_digits=$3) AS same_phone,
         ${sameCpf} AS same_cpf,
         ($4::text IS NOT NULL AND ct.email_norm=$4) AS same_email
       FROM public.contacts ct
       ${sensitiveJoin}
       WHERE ct.organization_id=$1 AND ${visible} AND (
         ($2::text IS NOT NULL AND public.contact_similarity_normalize(ct.full_name) OPERATOR(public.%) $2)
         OR ($3::text IS NOT NULL AND ct.phone_digits OPERATOR(public.%) $3)
         OR ($4::text IS NOT NULL AND ct.email_norm OPERATOR(public.%) $4)
         ${cpfCandidate}
       )
       ORDER BY GREATEST(
         CASE WHEN $2::text IS NULL THEN 0 ELSE public.similarity(public.contact_similarity_normalize(ct.full_name),$2) END,
         CASE WHEN $3::text IS NULL THEN 0 ELSE public.similarity(ct.phone_digits,$3) END,
         ${cpfOrder},
         CASE WHEN $4::text IS NULL THEN 0 ELSE public.similarity(COALESCE(ct.email_norm,''),$4) END
       ) DESC,ct.id LIMIT 50`,
      hasCpf ? [p.orgId,name,phone,email,cpf,p.orgId,p.userId] : [p.orgId,name,phone,email,p.orgId,p.userId])).rows;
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
    const p=await requireAuth(req);need(p,'contact.write');need(p,'contact.read');
    const b=(req.body??{}) as Record<string,unknown>;
    const v=validateContactBody(b,true);
    const needsSensitive = SENSITIVE_KEYS.some((k) => b[k] !== undefined && b[k] !== null && b[k] !== '');
    if(needsSensitive) need(p,'contact.sensitive.read');
    const result=await withTenant(pool,p.orgId,async(c)=>{
      const required: Permission[] = ['contact.write','contact.read'];
      if(needsSensitive) required.push('contact.sensitive.read');
      const current = await lockAndVerifyContactWrite(c,p,required);
      const matches=await findSimilarContacts(c,current,v);
      const fields=['name','phone',...(v.email&&v.emailType!=='Coletivo'?['email']:[]),...(current.permissions.has('contact.sensitive.read')&&v.cpf?['cpf']:[])].join(',');
      await audit(c,{orgId:p.orgId,actorId:current.userId,action:'contact_similarity_checked',objectType:'contact',detail:{count:matches.length,fields}});
      return { matches, current };
    });
    return {items:presentSimilarContacts(result.matches,result.current)};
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
         LEFT JOIN public.companies co ON co.id = cp.company_id AND co.organization_id = cp.organization_id`;
  const contactSearchFrom = (joinSensitive: boolean) => `${CONTACT_SEARCH_FROM}${joinSensitive
    ? '\n         LEFT JOIN public.contact_sensitive sj ON sj.contact_id = ct.id AND sj.organization_id = ct.organization_id' : ''}`;

  // Uma única consulta por página: joins 1:1 (PK em contact_id, users.id e companies.id), sem duplicar linhas.
  // Busca paginada pede uma linha a mais para saber se há próxima página; essa linha extra nunca é devolvida.
  // Keyset ancorado por ID: o valor de ordenação do âncora é lido na própria consulta, com organization_id explícito
  // e sob RLS (app.org_id definido por withTenant), e com os mesmos filtros da busca. Âncora de outra organização
  // ou fora dos filtros não existe para esta consulta: a subconsulta devolve NULL e a página fica vazia.
  // A comparação de linha (valor, id) preserva o desempate por UUID nos dois sentidos.
  async function contactSearchPage(c: pg.PoolClient, o: {
    orgId: string; userId: string; contactView: ContactView; where: string; params: unknown[]; sort: ContactSortKey; dir: ContactSortDir;
    cursor: { i: string } | null; paged: boolean; showConvenio: boolean; joinSensitive: boolean;
  }): Promise<{ items: Record<string, unknown>[]; nextCursor: string | null }> {
    const expr = CONTACT_SORT_EXPR[o.sort];
    const from = contactSearchFrom(o.showConvenio || o.joinSensitive);
    const dirSql = o.dir === 'asc' ? 'ASC' : 'DESC';
    const params: unknown[] = [...o.params, o.orgId, o.userId];
    const visible = contactVisibilitySql('ct', o.contactView, params.length - 1, params.length);
    const where = `(${o.where}) AND (${visible})`;
    let keyset = '';
    if (o.cursor) {
      params.push(o.orgId, o.cursor.i);
      const orgParam = params.length - 1;
      const idParam = params.length;
      const anchorValue = `(SELECT ${expr} FROM ${from}
           WHERE ct.id = $${idParam}::uuid AND ct.organization_id = $${orgParam}::uuid AND (${where}))`;
      keyset = ` AND (${expr}, ct.id) ${o.dir === 'asc' ? '>' : '<'} (${anchorValue}, $${idParam}::uuid)`;
    }
    params.push(o.paged ? CONTACT_PAGE_SIZE + 1 : CONTACT_PAGE_SIZE);
    const convenioColumn = o.showConvenio ? ', sj.convenio AS convenio' : '';
    const r = await c.query<Record<string, unknown>>(
      `SELECT ct.id, ct.full_name, ct.phone_digits, ct.status, ct.origin, ct.relationship, ct.category,
              ct.first_contact_active, ct.first_contact_at,
              am.full_name AS account_manager_name, co.name AS company_name${convenioColumn}
         FROM ${from}
        WHERE (${where})${keyset}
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
    const sortRaw = input.sort;
    if (!Object.prototype.hasOwnProperty.call(CONTACT_SORT_EXPR, sortRaw)) bad('Ordenação inválida (sort)');
    const sort = sortRaw as ContactSortKey;
    const dir: ContactSortDir = input.dir;
    const paged = by === 'term' || by === 'name' || by === 'email';
    const cursorRaw = input.cursor;
    if (cursorRaw && !paged) bad('Paginação indisponível para esta busca');
    const cursor = cursorRaw ? decodeContactCursor(cursorRaw, sort, dir) : null;
    const onlyFirstContact = input.firstContact;
    if (by === 'term' && !q && !Object.values(filters).some(Boolean) && !convenio && !onlyFirstContact) bad('Informe uma busca ou filtro');
    let page: { items: Record<string, unknown>[]; nextCursor: string | null } = { items: [], nextCursor: null };
    await withTenant(pool, p.orgId, async (c) => {
      const current = await lockAndLoadContactRead(c, p);
      if (convenio && (current.orgType !== 'saude' || !current.permissions.has('contact.sensitive.read'))) {
        throw new HttpError(403, 'forbidden', 'Filtro de convênio indisponível para esta visão');
      }
      const showConvenio = current.orgType === 'saude' && current.permissions.has('contact.sensitive.read');
      if (sort === 'convenio' && !showConvenio) bad('Ordenação por convênio indisponível para esta visão');
      const convenioSearchPredicate = showConvenio ? '($9::text IS NULL OR sj.convenio = $9)' : '$9::text IS NULL';
      for (const key of ['status', 'origin', 'relationship', 'category'] as const) {
        if (filters[key]) await requireContactOption(c, current.orgId, key as ContactOptionKind, filters[key]!, true);
      }
      const run = (where: string, params: unknown[]) =>
        contactSearchPage(c, { orgId: current.orgId, userId: current.userId, contactView: current.contactView,
          where, params, sort, dir, cursor, paged, showConvenio, joinSensitive: by === 'cpf' && current.permissions.has('contact.sensitive.read') });
      if (by === 'term') {
        if (q && (q.length < 3 || q.length > 254)) bad('Busca exige de 3 a 254 caracteres');
        const pat = q ? `%${escapeLike(q.toLowerCase())}%` : null;
        const digits = normalizeDigits(q);
        const canSearchCpf = current.permissions.has('contact.sensitive.read');
        const cpfTermPredicate = canSearchCpf
          ? `OR ($2 <> '' AND $4::boolean AND EXISTS (
                   SELECT 1 FROM public.contact_sensitive cs
                   WHERE cs.organization_id=ct.organization_id AND cs.contact_id=ct.id AND cs.cpf_digits LIKE $3 ESCAPE '\\'
                 ))`
          : 'OR ($4::boolean AND FALSE)';
        page = await run(
          `($1::text IS NULL OR lower(ct.full_name) LIKE $1 ESCAPE '\\'
              OR lower(COALESCE(ct.email_norm, '')) LIKE $1 ESCAPE '\\'
              OR ($2 <> '' AND ct.phone_digits LIKE $3 ESCAPE '\\')
              ${cpfTermPredicate})
             AND ($5::text IS NULL OR ct.status = $5)
             AND ($6::text IS NULL OR ct.origin = $6)
             AND ($7::text IS NULL OR ct.relationship = $7)
             AND ($8::text IS NULL OR ct.category = $8)
             AND ${convenioSearchPredicate}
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
        if (current.permissions.has('contact.sensitive.read')) {
          page = await run('sj.cpf_digits = $1', [d]);
        }
      } else if (by === 'email') {
        if (q.length < 3 || q.length > 254) bad('Busca por e-mail exige de 3 a 254 caracteres');
        page = await run(`lower(ct.email_norm) LIKE $1 ESCAPE '\\'`, [`${escapeLike(q.toLowerCase())}%`]);
      } else {
        if (q.length < 3 || q.length > 120) bad('Busca por nome exige de 3 a 120 caracteres');
        page = await run(`lower(ct.full_name) LIKE $1 ESCAPE '\\'`, [`${escapeLike(q.toLowerCase())}%`]);
      }
      await audit(c, { orgId: current.orgId, actorId: current.userId, action: 'contact_search', objectType: 'contact', detail: { by, count: page.items.length } });
    });
    return { items: page.items.map(maskedFromCard), nextCursor: page.nextCursor };
  });
  function validateContactBody(b: Record<string, unknown>, partial: boolean) {
    const out: { fullName?: string; phone?: string; email?: string | null; emailType?: string; birthDate?: string | null; cpf?: string | null; convenio?: string | null; plano?: string | null; sex?: string | null; observations?: string | null; status?: string; origin?: string | null; relationship?: string; category?: string; statusReason?: string; preferredQueueId?: string | null } = {};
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
    if (b.preferredQueueId !== undefined) out.preferredQueueId = b.preferredQueueId === null || b.preferredQueueId === '' ? null : uuidParam(b.preferredQueueId);
    return out;
  }

  async function validatePreferredQueue(c: pg.PoolClient, p: Principal, id: string | null | undefined) {
    if (id === undefined || id === null) return;
    const row = (await c.query<{ id: string }>(
      `SELECT q.id FROM public.queues q
        WHERE q.id=$1 AND q.organization_id=$2 AND q.active AND q.kind='entrada'
          AND ($3::boolean OR q.channel_id=ANY($4::uuid[])) AND ($5::boolean OR q.id=ANY($6::uuid[]))`,
      [id, p.orgId, p.permissions.has('channels.view_all'), p.channelIds, p.permissions.has('queues.view_all'), p.queueIds])).rows[0];
    if (!row) throw new HttpError(404, 'not_found', 'Fila preferencial não encontrada');
  }

  app.post('/api/contacts', async (req, reply) => {
    const p = await requireAuth(req);
    need(p, 'contact.write');
    const b = (req.body ?? {}) as Record<string, unknown>;
    if(b.confirmSimilar!==undefined&&typeof b.confirmSimilar!=='boolean') bad('Confirmação de similaridade inválida');
    const confirmSimilar=b.confirmSimilar===true;
    const v = validateContactBody(b, false);
    let socialProfiles: ContactSocialProfiles;
    try { socialProfiles = parseContactSocialProfiles(b); }
    catch (error) { bad(error instanceof Error ? error.message : 'Link de rede social inválido'); }
    if (HEALTH_KEYS.some((k) => b[k] !== undefined) && p.orgType !== 'saude') bad('Dados de saúde só estão disponíveis para organizações Saúde');
    const professional=validateProfessional(b,false);
    const requestedManagerId = b.accountManagerId === undefined || b.accountManagerId === null || b.accountManagerId === ''
      ? null : uuidParam(b.accountManagerId);
    if (b.accountManagerId !== undefined) need(p, 'contact.manager.edit');
    const managerId = requestedManagerId ?? (p.contactView === 'mine' || p.contactView === 'group' ? p.userId : null);
    if (requestedManagerId && p.contactView === 'mine' && requestedManagerId !== p.userId) {
      throw new HttpError(403, 'forbidden', 'A visão Só os meus permite atribuir somente ao próprio usuário');
    }
    if (SENSITIVE_KEYS.some((k) => b[k] !== undefined && b[k] !== null && b[k] !== '')) {
      need(p, 'contact.sensitive.read');
    }
    try {
      const card = await withTenant(pool, p.orgId, async (c) => {
        const current = await lockAndVerifyContactWrite(c, p, [
          'contact.write',
          ...(b.accountManagerId !== undefined ? ['contact.manager.edit' as const] : []),
          ...(SENSITIVE_KEYS.some((key) => b[key] !== undefined && b[key] !== null && b[key] !== '') ? ['contact.sensitive.read' as const] : []),
        ]);
        const managerId = requestedManagerId ?? (current.contactView === 'mine' || current.contactView === 'group' ? current.userId : null);
        if (requestedManagerId && current.contactView === 'mine' && requestedManagerId !== current.userId) {
          throw new HttpError(403, 'forbidden', 'A visão Só os meus permite atribuir somente ao próprio usuário');
        }
        await lockContactCreation(c,p.orgId);
        const defaults = await contactQualificationDefaults(c, p.orgId);
        const status = v.status ?? defaults.status;
        const relationship = v.relationship ?? defaults.relationship;
        const category = v.category ?? defaults.category;
        for (const [kind, value] of [['status',status],['relationship',relationship],['category',category]] as const) await requireContactOption(c,p.orgId,kind,value);
        if (v.origin) await requireContactOption(c,p.orgId,'origin',v.origin);
        await validatePreferredQueue(c, current, v.preferredQueueId);
        if (managerId && !(await c.query("SELECT 1 FROM public.users WHERE id=$1 AND organization_id=$2 AND status='ativo'",[managerId,p.orgId])).rowCount) {
          bad('Gerente de contas ativo não encontrado nesta organização');
        }
        if (requestedManagerId && current.contactView === 'group' && requestedManagerId !== current.userId && !(await c.query(
          `SELECT 1 FROM public.group_members gm1 JOIN public.access_groups g ON g.id=gm1.group_id AND g.organization_id=$1 AND g.active AND g.is_equipe
             JOIN public.group_members gm2 ON gm2.group_id=g.id WHERE gm1.user_id=$2 AND gm2.user_id=$3 LIMIT 1`,
          [current.orgId,current.userId,requestedManagerId])).rowCount) {
          throw new HttpError(403, 'forbidden', 'A visão Do meu grupo permite atribuir somente a membros de grupos Equipe ativos');
        }
        if(!confirmSimilar) {
          const matches=await findSimilarContacts(c,current,v);
          if(matches.length) throw new HttpError(409,'similar_contact','Há contatos parecidos. Revise antes de criar outro cadastro.',{items:presentSimilarContacts(matches,current)});
        }
        const id = (await c.query<{ id: string }>(
          `INSERT INTO public.contacts (organization_id, full_name, phone_digits, email_norm, email_type, birth_date, account_manager_id, preferred_queue_id, status, origin, relationship, category)
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) RETURNING id`,
          [p.orgId, v.fullName, v.phone, v.email ?? null, v.emailType ?? 'Individual', v.birthDate ?? null, managerId, v.preferredQueueId ?? null, status, v.origin ?? null, relationship, category])).rows[0].id;
        await saveProfessional(c,current,id,professional);
        await saveContactSocialProfiles(c,p,id,socialProfiles);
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
        return contactCard(c, current, id);
      });
      return reply.code(201).send(card);
    } catch (err) {
      if(err instanceof HttpError&&err.code==='similar_contact') await withTenant(pool,p.orgId,c=>audit(c,{orgId:p.orgId,actorId:p.userId,action:'contact_similarity_blocked',objectType:'contact',detail:{by:'manual'}}));
      if ((err as { code?: string }).code === '23505') {
        const duplicate = await withTenant(pool, p.orgId, async (c) => {
          const current = await lockAndLoadCurrentAccess(c, p, []);
          if (!current.permissions.has('contact.read')) return null;
          const duplicateHasCpf = Boolean(v.cpf && current.permissions.has('contact.sensitive.read'));
          const emailTypeParam = duplicateHasCpf ? '$5' : '$4';
          const userParam = duplicateHasCpf ? 6 : 5;
          return (await c.query<{ id: string; full_name: string; match_field: string }>(
            `SELECT ct.id, ct.full_name,
                    CASE WHEN ct.phone_digits = $2 THEN 'telefone'
                         ${duplicateHasCpf ? "WHEN $4::text IS NOT NULL AND cs.cpf_digits = $4 THEN 'CPF'" : ''}
                         ELSE 'e-mail individual' END AS match_field
             FROM public.contacts ct
             ${duplicateHasCpf ? 'LEFT JOIN public.contact_sensitive cs ON cs.contact_id = ct.id AND cs.organization_id = ct.organization_id' : ''}
             WHERE ct.organization_id = $1 AND ${contactVisibilitySql('ct',current.contactView,1,userParam)}
               AND (ct.phone_digits = $2
                ${duplicateHasCpf ? 'OR ($4::text IS NOT NULL AND cs.cpf_digits = $4)' : ''}
                OR ($3::text IS NOT NULL AND ${emailTypeParam}::text = 'Individual' AND ct.email_norm = $3 AND ct.email_type = 'Individual'))
             ORDER BY CASE WHEN ct.phone_digits = $2 THEN 1
                           ${duplicateHasCpf ? 'WHEN $4::text IS NOT NULL AND cs.cpf_digits = $4 THEN 2' : ''} ELSE 3 END
             LIMIT 1`, duplicateHasCpf
            ? [current.orgId, v.phone, v.email ?? null, v.cpf, v.emailType ?? 'Individual', current.userId]
            : [current.orgId, v.phone, v.email ?? null, v.emailType ?? 'Individual', current.userId])).rows[0] ?? null;
        });
        const details = duplicate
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
      const current = await lockAndLoadContactRead(c, p);
      const card = await contactCard(c, current, id);
      if (current.permissions.has('contact.sensitive.read')) {
        await audit(c, { orgId: current.orgId, actorId: current.userId, action: 'contact_viewed', objectType: 'contact', objectId: id });
      }
      return card;
    });
  });

  app.get('/api/contacts/:id/status-history', async (req) => {
    const p = await requireAuth(req);
    need(p, 'contact.read');
    const id = uuidParam((req.params as Record<string, string>).id);
    return withTenant(pool, p.orgId, async (c) => {
      const current = await lockAndLoadContactRead(c, p);
      if (!(await c.query(`SELECT 1 FROM public.contacts ct WHERE ct.id=$1 AND ct.organization_id=$2 AND ${contactVisibilitySql('ct',current.contactView,2,3)}`,[id,current.orgId,current.userId])).rowCount) {
        throw new HttpError(404, 'not_found', 'Contato não encontrado');
      }
      const items = (await c.query(
        `SELECT h.previous_status AS "previousStatus", h.new_status AS "newStatus",
                CASE WHEN $3::boolean THEN h.reason ELSE NULL END AS reason,
                COALESCE(u.full_name,'Sistema') AS "actorName", h.created_at AS "createdAt"
         FROM public.contact_status_history h
         LEFT JOIN public.users u ON u.id=h.actor_user_id AND u.organization_id=h.organization_id
         WHERE h.organization_id=$1 AND h.contact_id=$2 ORDER BY h.created_at DESC, h.id DESC LIMIT 100`, [current.orgId,id,current.permissions.has('contact.sensitive.read')])).rows;
      return { items };
    });
  });

  app.get('/api/contacts/:id/change-history', async (req) => {
    const p = await requireAuth(req);
    need(p, 'contact.read');
    const id = uuidParam((req.params as Record<string, string>).id);
    return withTenant(pool, p.orgId, async (c) => {
      const current = await lockAndLoadContactRead(c, p);
      if (!(await c.query(`SELECT 1 FROM public.contacts ct WHERE ct.id=$1 AND ct.organization_id=$2 AND ${contactVisibilitySql('ct',current.contactView,2,3)}`,[id,current.orgId,current.userId])).rowCount) {
        throw new HttpError(404, 'not_found', 'Contato não encontrado');
      }
      const visibleFields = [
        'fullName','phone','email','emailType','status','origin','relationship','category',
        ...(current.permissions.has('contact.manager.edit') ? ['accountManager'] : []),
        'professionalActivity','companyId','jobTitle','workMobile','workPhone','workEmail',
        'social.whatsapp','social.linkedin','social.facebook','social.instagram','social.telegram','social.tiktok',
        ...(current.permissions.has('contact.sensitive.read') ? ['birthDate','cpf','observations'] : []),
        ...(current.permissions.has('contact.sensitive.read') && current.orgType === 'saude' ? ['convenio','plano','sex'] : []),
      ];
      const rows = (await c.query<{ changed_fields: string[]; actor_name: string; created_at: Date }>(
        `SELECT ARRAY(SELECT field FROM unnest(h.changed_fields) AS field WHERE field=ANY($3::text[])) AS changed_fields,
                u.full_name AS actor_name, h.created_at
           FROM public.contact_change_history h
           JOIN public.users u ON u.id=h.actor_user_id AND u.organization_id=h.organization_id
          WHERE h.organization_id=$1 AND h.contact_id=$2
            AND h.changed_fields && $3::text[]
          ORDER BY h.created_at DESC,h.id DESC LIMIT 100`, [current.orgId,id,visibleFields])).rows;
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
      const current = await lockAndLoadContactRead(c, p);
      if (!(await c.query(`SELECT 1 FROM public.contacts ct WHERE ct.id=$1 AND ct.organization_id=$2 AND ${contactVisibilitySql('ct',current.contactView,2,3)}`,[id,current.orgId,current.userId])).rowCount) {
        throw new HttpError(404, 'not_found', 'Contato não encontrado');
      }
      const items = (await c.query(
        `SELECT h.kind, h.occurred_at AS "occurredAt", u.full_name AS "actorName"
         FROM public.contact_first_contact_history h
         LEFT JOIN public.users u ON u.id=h.actor_user_id AND u.organization_id=h.organization_id
         WHERE h.organization_id=$1 AND h.contact_id=$2 ORDER BY h.occurred_at DESC, h.id DESC LIMIT 100`, [current.orgId,id])).rows;
      return { items };
    });
  });

  app.get('/api/contacts/:id/marketing-consent/history', async (req) => {
    const p = await requireAuth(req);
    need(p, 'contact.read');
    const id = uuidParam((req.params as Record<string, string>).id);
    return withTenant(pool, p.orgId, async (c) => {
      const current = await lockAndLoadContactRead(c, p);
      if (!(await c.query(`SELECT 1 FROM public.contacts ct WHERE ct.id=$1 AND ct.organization_id=$2 AND ${contactVisibilitySql('ct',current.contactView,2,3)}`,[id,current.orgId,current.userId])).rowCount) {
        throw new HttpError(404, 'not_found', 'Contato não encontrado');
      }
      const items = (await c.query(
        `SELECT e.revision, e.event_type AS "eventType", e.collection_channel AS channel,
                e.occurred_at AS "occurredAt", COALESCE(u.full_name,'Sistema') AS "actorName"
           FROM public.contact_marketing_consent_events e
           LEFT JOIN public.users u ON u.id=e.actor_user_id AND u.organization_id=e.organization_id
          WHERE e.organization_id=$1 AND e.contact_id=$2
          ORDER BY e.revision DESC LIMIT 100`, [current.orgId,id])).rows;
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
      // Serialize this write against concurrent profile, user and group grant/scope changes.
      await lockUserAccessForWrite(c, p.orgId);
      const access = await loadUserAccess(c, p.userId);
      if (!access?.userActive || !access.profileActive || !access.permissions.has('contact.write')) {
        throw new HttpError(403, 'forbidden', 'Permissão insuficiente');
      }
      if (!(await c.query(
        `SELECT ct.id FROM public.contacts ct
          WHERE ct.id=$1 AND ct.organization_id=$2 AND ${contactVisibilitySql('ct',access.contactView,2,3)}
          FOR UPDATE OF ct`, [id,p.orgId,p.userId])).rowCount) {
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
      // Keep permission and visibility current until the contact mutation commits.
      await lockUserAccessForWrite(c, p.orgId);
      const access = await loadUserAccess(c, p.userId);
      if (!access?.userActive || !access.profileActive || !access.permissions.has('contact.write')) {
        throw new HttpError(403, 'forbidden', 'Permissão insuficiente');
      }
      const current = (await c.query<{ first_contact_active: boolean; first_contact_at: Date | null }>(
        `SELECT ct.first_contact_active,ct.first_contact_at FROM public.contacts ct
          WHERE ct.id=$1 AND ct.organization_id=$2 AND ${contactVisibilitySql('ct',access.contactView,2,3)}
          FOR UPDATE OF ct`, [id,p.orgId,p.userId])).rows[0];
      if (!current) throw new HttpError(404, 'not_found', 'Contato não encontrado');
      if (current.first_contact_active) {
        await c.query('UPDATE public.contacts SET first_contact_active=false, first_contact_removed_at=now() WHERE id=$1 AND organization_id=$2', [id,p.orgId]);
        await c.query(
          `INSERT INTO public.contact_first_contact_history (organization_id,contact_id,kind,actor_user_id)
           VALUES ($1,$2,'manually_removed',$3)`, [p.orgId,id,p.userId]);
        await audit(c, { orgId:p.orgId, actorId:p.userId, action:'contact_first_contact_removed', objectType:'contact', objectId:id });
      }
      return { firstContact:false, firstContactAt:current.first_contact_at };
    });
  });

  app.patch('/api/contacts/:id/account-manager', async (req) => {
    const p = await requireAuth(req); need(p, 'contact.manager.edit');
    const id = uuidParam((req.params as Record<string, string>).id);
    const body = (req.body ?? {}) as Record<string, unknown>;
    if (!Object.hasOwn(body, 'accountManagerId')) bad('accountManagerId');
    const managerId = body.accountManagerId === null || body.accountManagerId === '' ? null : uuidParam(body.accountManagerId);
    return withTenant(pool,p.orgId,async(c)=>{
      const current = await lockAndVerifyContactWrite(c, p, ['contact.manager.edit']);
      const contact=(await c.query<{account_manager_id:string|null}>(`SELECT ct.account_manager_id FROM public.contacts ct
        WHERE ct.id=$1 AND ct.organization_id=$2 AND ${contactVisibilitySql('ct',current.contactView,2,3)} FOR UPDATE`,[id,current.orgId,current.userId])).rows[0];
      if(!contact)throw new HttpError(404,'not_found','Contato não encontrado');
      if(managerId){const valid=await c.query(`SELECT 1 FROM public.users u WHERE u.id=$1 AND u.organization_id=$2 AND u.status='ativo'
        AND ($3::text='all' OR ($3::text='mine' AND u.id=$4) OR ($3::text='group' AND (u.id=$4 OR EXISTS (
          SELECT 1 FROM public.group_members gm1 JOIN public.access_groups g ON g.id=gm1.group_id AND g.organization_id=$2 AND g.active AND g.is_equipe
          JOIN public.group_members gm2 ON gm2.group_id=g.id AND gm2.user_id=u.id WHERE gm1.user_id=$4))))`,[managerId,current.orgId,current.contactView,current.userId]);
        if(!valid.rowCount)throw new HttpError(404,'not_found','Gerente ativo não encontrado no escopo permitido');}
      if(contact.account_manager_id!==managerId){
        await c.query('UPDATE public.contacts SET account_manager_id=$3,updated_at=now() WHERE id=$1 AND organization_id=$2',[id,current.orgId,managerId]);
        await c.query(`INSERT INTO public.contact_change_history (organization_id,contact_id,actor_user_id,changed_fields) VALUES ($1,$2,$3,ARRAY['accountManager'])`,[current.orgId,id,current.userId]);
        await audit(c,{orgId:current.orgId,actorId:current.userId,action:'contact_account_manager_changed',objectType:'contact',objectId:id});
      }
      return {id,accountManagerId:managerId};
    });
  });

  app.patch('/api/contacts/:id', async (req) => {
    const p = await requireAuth(req);
    need(p, 'contact.write');
    const id = uuidParam((req.params as Record<string, string>).id);
    const b = (req.body ?? {}) as Record<string, unknown>;
    if (Object.hasOwn(b, 'accountManagerId')) need(p, 'contact.manager.edit');
    const managerId = Object.hasOwn(b, 'accountManagerId')
      ? (b.accountManagerId === null || b.accountManagerId === '' ? null : uuidParam(b.accountManagerId)) : undefined;
    const v = validateContactBody(b, true);
    let socialProfiles: ContactSocialProfiles;
    try { socialProfiles = parseContactSocialProfiles(b); }
    catch (error) { bad(error instanceof Error ? error.message : 'Link de rede social inválido'); }
    if (HEALTH_KEYS.some((k) => b[k] !== undefined) && p.orgType !== 'saude') bad('Dados de saúde só estão disponíveis para organizações Saúde');
    const professional=validateProfessional(b,true);
    if (SENSITIVE_KEYS.some((k) => b[k] !== undefined)) need(p, 'contact.sensitive.read');
    try {
      return await withTenant(pool, p.orgId, async (c) => {
        const currentAccess = await lockAndVerifyContactWrite(c, p, [
          'contact.write',
          ...(managerId !== undefined ? ['contact.manager.edit' as const] : []),
          ...(SENSITIVE_KEYS.some((key) => b[key] !== undefined) ? ['contact.sensitive.read' as const] : []),
        ]);
        const current = (await c.query<{
          full_name:string;phone_digits:string;email_norm:string|null;email_type:string;birth_date:string|null;
          status:string;origin:string|null;relationship:string;category:string;
          preferred_queue_id:string|null; account_manager_id:string|null;
        }>(
          `SELECT ct.full_name,ct.phone_digits,ct.email_norm,ct.email_type,to_char(ct.birth_date,'YYYY-MM-DD') AS birth_date,
                  ct.status,ct.origin,ct.relationship,ct.category,ct.preferred_queue_id,ct.account_manager_id
             FROM public.contacts ct
            WHERE ct.id = $1 AND ct.organization_id=$2 AND ${contactVisibilitySql('ct',currentAccess.contactView,2,3)} FOR UPDATE OF ct`, [id,currentAccess.orgId,currentAccess.userId])).rows[0];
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
        await validatePreferredQueue(c, currentAccess, v.preferredQueueId);
        track('preferredQueue',v.preferredQueueId!==undefined,current.preferred_queue_id,v.preferredQueueId);
        if (managerId !== undefined && managerId !== current.account_manager_id) {
          if (managerId) {
            const valid = await c.query(`SELECT 1 FROM public.users u WHERE u.id=$1 AND u.organization_id=$2 AND u.status='ativo'
              AND ($3::text='all' OR ($3::text='mine' AND u.id=$4) OR ($3::text='group' AND (u.id=$4 OR EXISTS (
                SELECT 1 FROM public.group_members gm1 JOIN public.access_groups g ON g.id=gm1.group_id AND g.organization_id=$2 AND g.active AND g.is_equipe
                JOIN public.group_members gm2 ON gm2.group_id=g.id AND gm2.user_id=u.id WHERE gm1.user_id=$4))))`,
              [managerId,currentAccess.orgId,currentAccess.contactView,currentAccess.userId]);
            if (!valid.rowCount) throw new HttpError(404,'not_found','Gerente ativo não encontrado no escopo permitido');
          }
          changedFields.add('accountManager');
        }

        const socialColumns: Record<SocialProfileKey,string> = {
          whatsapp:'whatsapp',linkedin:'linkedin',facebook:'facebook',instagram:'instagram',telegram:'telegram',tiktok:'tiktok',
        };
        const socialKeys = Object.keys(socialProfiles) as SocialProfileKey[];
        if (socialKeys.length) {
          const previous = (await c.query<Record<string,string|null>>(
            'SELECT whatsapp,linkedin,facebook,instagram,telegram,tiktok FROM public.contact_social_profiles WHERE organization_id=$1 AND contact_id=$2', [p.orgId,id])).rows[0] ?? {};
          for (const key of socialKeys) track(`social.${key}`,true,previous[socialColumns[key]],socialProfiles[key]);
        }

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
                  email_type = COALESCE($11, email_type), birth_date = CASE WHEN $12::boolean THEN $13::date ELSE birth_date END,
                  preferred_queue_id = CASE WHEN $14::boolean THEN $15::uuid ELSE preferred_queue_id END,
                  account_manager_id = CASE WHEN $16::boolean THEN $17::uuid ELSE account_manager_id END, updated_at = now()
           WHERE id = $1`,
          [id, v.fullName ?? null, v.phone ?? null, v.email !== undefined, v.email ?? null, v.status ?? null,
            b.origin !== undefined, v.origin ?? null, v.relationship ?? null, v.category ?? null, v.emailType ?? null,
            b.birthDate !== undefined, v.birthDate ?? null, v.preferredQueueId !== undefined, v.preferredQueueId ?? null,
            managerId !== undefined, managerId ?? null]);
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
        await saveProfessional(c,currentAccess,id,professional);
        await saveContactSocialProfiles(c,p,id,socialProfiles);
        if (changedFields.size) {
          await c.query(
            `INSERT INTO public.contact_change_history (organization_id,contact_id,actor_user_id,changed_fields)
             VALUES ($1,$2,$3,$4)`, [p.orgId,id,p.userId,[...changedFields]]);
        }
        await audit(c, { orgId: p.orgId, actorId: p.userId, action: 'contact_updated', objectType: 'contact', objectId: id,
          detail: { fields: Object.keys(b).length } });
        return contactCard(c, currentAccess, id);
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
        const current = await lockAndLoadContactRead(c, p);
        if (!current.permissions.has('conv.view')) throw new HttpError(403, 'forbidden', 'Permissão insuficiente');
        const vis = visibility(current, 'c', 2);
        const contactVis = contactVisibilitySql('ct',current.contactView,2,3);
        if (!(await c.query(`SELECT 1 FROM public.contacts ct WHERE ct.id=$1 AND ct.organization_id=$2 AND ${contactVis}`,[id,p.orgId,p.userId])).rowCount) {
          throw new HttpError(404,'not_found','Contato não encontrado');
        }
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
      const current = await lockAndLoadContactRead(c, p);
      if (!current.permissions.has('conv.view')) throw new HttpError(403, 'forbidden', 'Permissão insuficiente');
      const vis = visibility(current, 'c', 2);
      const contactVis = contactVisibilitySql('ct',current.contactView,2,3);
      if (!(await c.query(`SELECT 1 FROM public.contacts ct WHERE ct.id=$1 AND ct.organization_id=$2 AND ${contactVis}`,[id,p.orgId,p.userId])).rowCount) {
        throw new HttpError(404,'not_found','Contato não encontrado');
      }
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
    let observation: string | null = null;
    if (b.observation !== undefined && b.observation !== null) {
      if (typeof b.observation !== 'string') bad('Observação inválida');
      observation = (b.observation as string).trim() || null;
      if (observation && [...observation].length > 500) bad('A observação deve ter até 500 caracteres');
    }
    return withTenant(pool, p.orgId, async (c) => {
      const current = await lockAndLoadCurrentAccess(c, p, ['conv.transfer']);
      const vis = visibility(current, 'c', 2);
      const conv = (await c.query<{ status: string; assigned_user_id: string | null; channel_id: string; queue_id: string }>(
        `SELECT c.status, c.assigned_user_id, c.channel_id, c.queue_id FROM public.conversations c
         WHERE c.id = $1 AND ${vis.sql} FOR UPDATE`, [id, ...vis.params])).rows[0];
      if (!conv) throw new HttpError(404, 'not_found', 'Recurso não encontrado');
      if (conv.status !== 'em_atendimento' || conv.assigned_user_id !== current.userId) {
        throw new HttpError(409, 'conversation_not_available', 'Só o agente atribuído pode transferir a conversa');
      }
      let upd: { status: string; version: number };
      if (targetUserId) {
        if (targetUserId === current.userId) bad('Escolha outro agente de destino');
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
        const eligibleQueue = (await c.query(
          'SELECT 1 FROM public.queues WHERE id = $1 AND channel_id = $2 AND active FOR SHARE', [targetQueueId, conv.channel_id])).rowCount;
        if (!eligibleQueue) throw new HttpError(400, 'transfer_target_invalid', 'A fila de destino precisa estar ativa e no mesmo canal');
        upd = (await c.query<{ status: string; version: number }>(
          `UPDATE public.conversations SET status = 'fila', assigned_user_id = NULL, queue_id = $2,
                  updated_at = now(), version = version + 1
           WHERE id = $1 RETURNING status, version`, [id, targetQueueId])).rows[0];
      }
      await c.query(
        `INSERT INTO public.conversation_hidden (organization_id, conversation_id, user_id) VALUES ($1, $2, $3)
         ON CONFLICT DO NOTHING`, [p.orgId, id, current.userId]);
      const event = (await c.query<{ id: string }>(
        `INSERT INTO public.conversation_events (organization_id, conversation_id, kind, actor_user_id, label, observation)
         VALUES ($1, $2, 'transferida', $3, 'Conversa transferida', $4) RETURNING id`, [p.orgId, id, current.userId, observation])).rows[0];
      if (targetUserId) {
        await c.query(
          `INSERT INTO public.conversation_transfer_notifications (organization_id, conversation_id, event_id, recipient_user_id)
           VALUES ($1, $2, $3, $4)`, [p.orgId, id, event.id, targetUserId]);
      }
      await audit(c, { orgId: p.orgId, actorId: p.userId, action: 'conversation_transferred', objectType: 'conversation', objectId: id,
        detail: { by: toUser ? 'user' : 'queue', version: upd.version } });
      return { id, status: upd.status, version: upd.version, assignedToMe: false, transferredTo: toUser ? 'user' : 'queue' };
    });
  });

  app.get('/api/conversation-transfer-notifications', async (req) => {
    const p = await requireAuth(req);
    need(p, 'conv.view');
    return withTenant(pool, p.orgId, async (c) => {
      const current = await lockAndLoadCurrentAccess(c, p, ['conv.view']);
      const vis = visibility(current, 'c', 3);
      const rows = (await c.query(
        `SELECT n.id, c.id AS conversation_id, ct.full_name AS contact_name, e.observation,
                n.created_at, n.read_at
           FROM public.conversation_transfer_notifications n
           JOIN public.conversations c ON c.id=n.conversation_id AND c.organization_id=n.organization_id
           JOIN public.contacts ct ON ct.id=c.contact_id AND ct.organization_id=c.organization_id
           JOIN public.conversation_events e ON e.id=n.event_id AND e.organization_id=n.organization_id
          WHERE n.organization_id=$1 AND n.recipient_user_id=$2 AND ${vis.sql}
          ORDER BY (n.read_at IS NULL) DESC,n.created_at DESC,n.id DESC LIMIT 50`,
        [p.orgId, current.userId, ...vis.params])).rows;
      return { unreadCount: rows.filter((r) => !r.read_at).length, items: rows.map((r) => ({
        id: r.id, conversationId: r.conversation_id, contactName: r.contact_name,
        observation: r.observation ?? null, createdAt: r.created_at, readAt: r.read_at ?? null,
      })) };
    });
  });

  app.post('/api/conversation-transfer-notifications/:id/read', async (req) => {
    const p = await requireAuth(req);
    need(p, 'conv.view');
    const id = uuidParam((req.params as Record<string, string>).id);
    return withTenant(pool, p.orgId, async (c) => {
      const current = await lockAndLoadCurrentAccess(c, p, ['conv.view']);
      const vis = visibility(current, 'c', 4);
      const row = (await c.query(
        `UPDATE public.conversation_transfer_notifications n SET read_at=COALESCE(read_at,now())
          WHERE n.id=$1 AND n.organization_id=$2 AND n.recipient_user_id=$3 AND EXISTS (
            SELECT 1 FROM public.conversations c WHERE c.id=n.conversation_id AND c.organization_id=n.organization_id AND ${vis.sql}
          ) RETURNING n.id,n.read_at`, [id, p.orgId, current.userId, ...vis.params])).rows[0];
      if (!row) throw new HttpError(404, 'not_found', 'Notificação não encontrada');
      await audit(c, { orgId: p.orgId, actorId: p.userId, action: 'conversation_transfer_notification_read', objectType: 'conversation_transfer_notification', objectId: row.id, detail: { count: 1 } });
      return { id: row.id, readAt: row.read_at };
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
    const contactView = b.contactView === undefined ? 'none' : b.contactView;
    if (!isContactView(contactView)) bad('Nível de visão de contatos inválido');
    const perms = b.permissions;
    if (!Array.isArray(perms) || !perms.every(isPermission)) bad('Permissão inválida');
    const active = typeof b.active === 'boolean' ? b.active : true;
    return { name, conversationView: b.conversationView as ConversationView, contactView,
      permissions: [...new Set(perms as Permission[])], active };
  }

  async function profileRow(c: pg.PoolClient, id: string) {
    const r = (await c.query(
      `SELECT pr.id, pr.name, pr.is_master, pr.active, pr.conversation_view, pr.contact_view,
              COALESCE((SELECT array_agg(pp.permission::text ORDER BY pp.permission)
                        FROM public.access_profile_permissions pp WHERE pp.profile_id = pr.id), '{}'::text[]) AS permissions,
              (SELECT count(*)::int FROM public.users u WHERE u.profile_id = pr.id) AS users_count
       FROM public.access_profiles pr WHERE pr.id = $1`, [id])).rows[0];
    if (!r) throw new HttpError(404, 'not_found', 'Perfil não encontrado');
    return {
      id: r.id, name: r.name, isMaster: r.is_master, active: r.active,
      conversationView: r.conversation_view, contactView: r.is_master ? 'all' : r.contact_view,
      permissions: r.permissions as string[], usersCount: r.users_count as number,
    };
  }

  app.get('/api/access/catalog', async (req) => {
    const p = await requireAuth(req);
    need(p, 'access.view');
    return withTenant(pool, p.orgId, async (c) => {
      await lockAndLoadCurrentAccess(c, p, ['access.view']);
      return {
        permissions: PERMISSIONS.map((key) => ({
          key, module: PERMISSION_CATALOG[key].module, label: PERMISSION_CATALOG[key].label,
          grantable: PERMISSION_CATALOG[key].grantable !== false,
          ...(PERMISSION_CATALOG[key].availabilityNote ? { availabilityNote: PERMISSION_CATALOG[key].availabilityNote } : {}),
          ...(PERMISSION_CATALOG[key].masterOnly ? { masterOnly: true } : {}),
        })),
        conversationViews: (Object.keys(CONVERSATION_VIEW_LABELS) as ConversationView[]).map((key) => ({ key, label: CONVERSATION_VIEW_LABELS[key] })),
        contactViews: CONTACT_VIEWS.map((key) => ({ key, label: CONTACT_VIEW_LABELS[key] })),
      };
    });
  });

  app.get('/api/access/profiles', async (req) => {
    const p = await requireAuth(req);
    need(p, 'access.view');
    return withTenant(pool, p.orgId, async (c) => {
      await lockAndLoadCurrentAccess(c, p, ['access.view']);
      const ids = (await c.query<{ id: string }>('SELECT id FROM public.access_profiles ORDER BY is_master DESC, name')).rows;
      return { items: await Promise.all(ids.map((r) => profileRow(c, r.id))) };
    });
  });

  app.post('/api/access/profiles', async (req, reply) => {
    const p = await requireAuth(req);
    need(p, 'access.manage');
    const input = profileInput((req.body ?? {}) as Record<string, unknown>);
    if (input.permissions.includes('conv.close.bulk') && !p.profile.isMaster) {
      throw new HttpError(403, 'forbidden', 'Somente o perfil Master pode conceder encerramento em lote.');
    }
    if (input.permissions.includes('conv.tag.apply') && !p.profile.isMaster) {
      throw new HttpError(403, 'forbidden', 'Somente o perfil Master pode conceder aplicação de tags em conversas.');
    }
    // PRM-R6: Validate that actor can grant all requested permissions and view levels.
    validateGrantablePermissions(input.permissions, []);
    validateMasterOnlyPermissionGrants(input.permissions, []);
    validatePermissionGrant(input.permissions, p.profile.isMaster, p.permissions);
    validateViewGrant(input.conversationView, p.profile.isMaster, p.conversationView);
    validateContactViewGrant(input.contactView, p.profile.isMaster, p.contactView);
    try {
      const card = await withTenant(pool, p.orgId, async (c) => {
        const current = await lockAndLoadCurrentAccessForAdministration(c, p, ['access.manage']);
        if (input.permissions.includes('conv.close.bulk') && !current.profile.isMaster) {
          throw new HttpError(403, 'forbidden', 'Somente o perfil Master pode conceder encerramento em lote.');
        }
        if (input.permissions.includes('conv.tag.apply') && !current.profile.isMaster) {
          throw new HttpError(403, 'forbidden', 'Somente o perfil Master pode conceder aplicação de tags em conversas.');
        }
        validatePermissionGrant(input.permissions, current.profile.isMaster, current.permissions);
        validateViewGrant(input.conversationView, current.profile.isMaster, current.conversationView);
        validateContactViewGrant(input.contactView, current.profile.isMaster, current.contactView);
        const id = (await c.query<{ id: string }>(
          `INSERT INTO public.access_profiles (organization_id, name, conversation_view, contact_view, active)
           VALUES ($1, $2, $3, $4, $5) RETURNING id`, [p.orgId, input.name, input.conversationView, input.contactView, input.active])).rows[0].id;
        await c.query(
          `INSERT INTO public.access_profile_permissions (organization_id, profile_id, permission)
           SELECT $1, $2, unnest($3::text[])`, [p.orgId, id, input.permissions]);
        await audit(c, { orgId: p.orgId, actorId: p.userId, action: 'access_profile_created', objectType: 'profile', objectId: id,
          detail: { permissions: input.permissions.length, conversationView: input.conversationView, contactView: input.contactView } });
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
    if (input.permissions.includes('conv.close.bulk') && !p.profile.isMaster) {
      throw new HttpError(403, 'forbidden', 'Somente o perfil Master pode conceder encerramento em lote.');
    }
    if (input.permissions.includes('conv.tag.apply') && !p.profile.isMaster) {
      throw new HttpError(403, 'forbidden', 'Somente o perfil Master pode conceder aplicação de tags em conversas.');
    }
    // PRM-R6: Validate that actor can grant all requested permissions and view levels.
    validatePermissionGrant(input.permissions, p.profile.isMaster, p.permissions);
    validateViewGrant(input.conversationView, p.profile.isMaster, p.conversationView);
    validateContactViewGrant(input.contactView, p.profile.isMaster, p.contactView);
    try {
      return await withTenant(pool, p.orgId, async (c) => {
        const current = await lockAndLoadCurrentAccessForAdministration(c, p, ['access.manage']);
        if (input.permissions.includes('conv.close.bulk') && !current.profile.isMaster) {
          throw new HttpError(403, 'forbidden', 'Somente o perfil Master pode conceder encerramento em lote.');
        }
        if (input.permissions.includes('conv.tag.apply') && !current.profile.isMaster) {
          throw new HttpError(403, 'forbidden', 'Somente o perfil Master pode conceder aplicação de tags em conversas.');
        }
        validatePermissionGrant(input.permissions, current.profile.isMaster, current.permissions);
        validateViewGrant(input.conversationView, current.profile.isMaster, current.conversationView);
        validateContactViewGrant(input.contactView, current.profile.isMaster, current.contactView);
        const cur = (await c.query<{ is_master: boolean; name: string; active: boolean; conversation_view: ConversationView;
          conv_view: boolean; flow_view: boolean }>(
          `SELECT pr.is_master, pr.name, pr.active, pr.conversation_view,
                  EXISTS (SELECT 1 FROM public.access_profile_permissions pp WHERE pp.profile_id=pr.id AND pp.permission='conv.view') AS conv_view,
                  EXISTS (SELECT 1 FROM public.access_profile_permissions pp WHERE pp.profile_id=pr.id AND pp.permission='flow.view') AS flow_view
           FROM public.access_profiles pr WHERE pr.id = $1 FOR UPDATE`, [id])).rows[0];
        if (!cur) throw new HttpError(404, 'not_found', 'Perfil não encontrado');
        if (cur.is_master) throw new HttpError(409, 'master_fixed', 'O perfil Master é fixo e não pode ser alterado');
        const currentPermissions = (await c.query<{ permission: Permission }>(
          'SELECT permission::text AS permission FROM public.access_profile_permissions WHERE profile_id = $1', [id],
        )).rows.map((row) => row.permission);
        validateGrantablePermissions(input.permissions, currentPermissions);
        validateMasterOnlyPermissionGrants(input.permissions, currentPermissions);
        if (current.profile.id === id && (!input.active
            || !input.permissions.includes('access.manage')
            || !input.permissions.includes('access.view'))) {
          throw new HttpError(409, 'self_lockout', 'Você não pode desativar o próprio perfil nem remover seu acesso de consulta e gestão');
        }
        const removesOperationalAccess = (cur.active && !input.active)
          || (cur.conversation_view !== 'none' && input.conversationView === 'none')
          || (cur.conv_view && !input.permissions.includes('conv.view'))
          || (cur.flow_view && !input.permissions.includes('flow.view'));
        if (removesOperationalAccess) {
          const work = (await c.query<{ conversations: number; flows: number; tasks: number }>(
            `SELECT
               (SELECT count(*)::int FROM public.conversations cv JOIN public.users u ON u.id=cv.assigned_user_id
                 WHERE cv.organization_id=$1 AND u.profile_id=$2 AND u.status='ativo'
                   AND cv.status IN ('em_atendimento','pendente')) AS conversations,
               (SELECT count(DISTINCT f.id)::int FROM public.flows f
                 WHERE f.organization_id=$1 AND f.status='open'
                   AND (EXISTS (SELECT 1 FROM public.users u WHERE u.id=f.responsible_user_id AND u.profile_id=$2 AND u.status='ativo')
                     OR EXISTS (SELECT 1 FROM public.flow_assignments fa JOIN public.users u ON u.id=fa.user_id
                                WHERE fa.organization_id=$1 AND fa.flow_id=f.id AND u.profile_id=$2 AND u.status='ativo')))
                 AS flows,
               (SELECT count(*)::int FROM public.flow_tasks ft JOIN public.users u ON u.id=ft.assignee_user_id
                 WHERE ft.organization_id=$1 AND u.profile_id=$2 AND u.status='ativo' AND ft.status='open') AS tasks`,
            [p.orgId, id])).rows[0];
          if (work.conversations || work.flows || work.tasks) {
            throw new HttpError(409, 'profile_work_reassignment_required',
              'Antes de retirar acesso deste perfil, inative individualmente os usuários com trabalho aberto para devolver conversas à fila e transferir Flows e tarefas.',
              work);
          }
        }
        await c.query('UPDATE public.access_profiles SET name = $2, conversation_view = $3, contact_view = $4, active = $5 WHERE id = $1',
          [id, input.name, input.conversationView, input.contactView, input.active]);
        await c.query('DELETE FROM public.access_profile_permissions WHERE profile_id = $1', [id]);
        await c.query(
          `INSERT INTO public.access_profile_permissions (organization_id, profile_id, permission)
           SELECT $1, $2, unnest($3::text[])`, [p.orgId, id, input.permissions]);
        await audit(c, { orgId: p.orgId, actorId: p.userId, action: 'access_profile_updated', objectType: 'profile', objectId: id,
          detail: { permissions: input.permissions.length, conversationView: input.conversationView, contactView: input.contactView, active: input.active } });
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
      const current = await lockAndLoadCurrentAccessForAdministration(c, p, ['access.manage']);
      const cur = (await c.query<{ is_master: boolean }>('SELECT is_master FROM public.access_profiles WHERE id = $1 FOR UPDATE', [id])).rows[0];
      if (!cur) throw new HttpError(404, 'not_found', 'Perfil não encontrado');
      if (cur.is_master) throw new HttpError(409, 'master_fixed', 'O perfil Master é fixo e não pode ser removido');
      // C-07: item em uso não é excluído; deve ser inativado.
      if ((await c.query('SELECT 1 FROM public.users WHERE profile_id = $1 LIMIT 1', [id])).rowCount) {
        throw new HttpError(409, 'profile_in_use', 'Perfil em uso: inative o perfil em vez de excluir');
      }
      await c.query('DELETE FROM public.access_profiles WHERE id = $1', [id]);
      await audit(c, { orgId: p.orgId, actorId: current.userId, action: 'access_profile_deleted', objectType: 'profile', objectId: id });
    });
    return reply.code(204).send();
  });

  app.get('/api/access/invitations', async (req) => {
    const p = await requireAuth(req);
    need(p, 'access.view');
    return withTenant(pool, p.orgId, async (c) => {
      await lockAndLoadCurrentAccess(c, p, ['access.view']);
      const rows = (await c.query<{ id: string; email_norm: string; full_name: string; profile_id: string; profile_name: string;
        created_at: Date; expires_at: Date; accepted_at: Date | null; revoked_at: Date | null }>(
        `SELECT i.id,i.email_norm,i.full_name,i.profile_id,pr.name AS profile_name,
                i.created_at,i.expires_at,i.accepted_at,i.revoked_at
           FROM public.user_invitations i JOIN public.access_profiles pr ON pr.id=i.profile_id
          ORDER BY i.created_at DESC,i.id DESC LIMIT 200`)).rows;
      return { items: rows.map((r) => ({
        id: r.id, email: r.email_norm, fullName: r.full_name,
        profile: { id: r.profile_id, name: r.profile_name },
        createdAt: r.created_at, expiresAt: r.expires_at,
        status: r.accepted_at ? 'accepted' : r.revoked_at ? 'revoked' : r.expires_at <= new Date() ? 'expired' : 'pending',
      })) };
    });
  });

  app.post('/api/access/invitations', async (req, reply) => {
    const p = await requireAuth(req);
    need(p, 'access.manage');
    const b = (req.body ?? {}) as Record<string, unknown>;
    const fullName = text(b, 'fullName', 3, 120) ?? '';
    const email = normalizeEmail(text(b, 'email', 3, 254) ?? '');
    if (!EMAIL_SHAPE.test(email)) bad('E-mail inválido');
    const profileId = typeof b.profileId === 'string' && UUID.test(b.profileId) ? b.profileId : null;
    if (!profileId) bad('profileId inválido');
    const alreadyUser = (await pool.query<{ user_id: string }>(
      'SELECT user_id FROM public.auth_find_user($1, $2)', [p.orgSlug, email])).rows[0];
    if (alreadyUser) throw new HttpError(409, 'user_exists', 'Já existe uma conta com este e-mail nesta organização');

    const token = newSessionToken();
    const tokenHash = hashToken(token);
    const expiresAt = new Date(Date.now() + 24 * 60 * 60_000);
    try {
      const invitation = await withTenant(pool, p.orgId, async (c) => {
        const current = await lockAndLoadCurrentAccessForAdministration(c, p, ['access.manage']);
        await c.query("SELECT pg_advisory_xact_lock(hashtextextended('doctorsale:user-invitations:' || $1::text, 0))", [p.orgId]);
        const limits = (await c.query<{ pending: number; recent_by_actor: number }>(
          `SELECT count(*) FILTER (WHERE accepted_at IS NULL AND revoked_at IS NULL AND expires_at > now())::int AS pending,
                  count(*) FILTER (WHERE created_by_user_id=$2 AND created_at > now() - interval '1 hour')::int AS recent_by_actor
             FROM public.user_invitations WHERE organization_id=$1`, [p.orgId, p.userId])).rows[0];
        if (limits.pending >= 100 || limits.recent_by_actor >= 20) {
          throw new HttpError(429, 'invitation_limit', 'Limite temporário de convites atingido; tente novamente mais tarde');
        }
        const target = (await c.query<{ id: string; name: string; is_master: boolean; active: boolean;
          conversation_view: ConversationView; contact_view: ContactView; permissions: string[] }>(
          `SELECT pr.id,pr.name,pr.is_master,pr.active,pr.conversation_view,pr.contact_view,
                  COALESCE((SELECT array_agg(pp.permission::text ORDER BY pp.permission)
                            FROM public.access_profile_permissions pp WHERE pp.profile_id=pr.id),'{}'::text[]) AS permissions
             FROM public.access_profiles pr WHERE pr.id=$1`, [profileId])).rows[0];
        if (!target || !target.active) throw new HttpError(400, 'invitation_profile_invalid', 'Escolha um perfil ativo desta organização');
        if (target.is_master) throw new HttpError(400, 'master_invitation_forbidden', 'O perfil Master não pode ser atribuído por convite');
        if (!current.profile.isMaster) {
          validatePermissionGrant(target.permissions as Permission[], false, current.permissions);
          validateViewGrant(target.conversation_view, false, current.conversationView);
          validateContactViewGrant(target.contact_view, false, current.contactView);
        }
        const previous = (await c.query<{ id: string; expires_at: Date }>(
          `SELECT id,expires_at FROM public.user_invitations
            WHERE organization_id=$1 AND email_norm=$2 AND accepted_at IS NULL AND revoked_at IS NULL
            FOR UPDATE`, [p.orgId, email])).rows[0];
        if (previous && previous.expires_at > new Date()) {
          throw new HttpError(409, 'invitation_exists', 'Já existe um convite pendente para este e-mail');
        }
        if (previous) await c.query('UPDATE public.user_invitations SET revoked_at=now() WHERE id=$1', [previous.id]);
        const row = (await c.query<{ id: string; expires_at: Date }>(
          `INSERT INTO public.user_invitations
             (organization_id,email_norm,full_name,profile_id,token_hash,created_by_user_id,expires_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id,expires_at`,
          [p.orgId, email, fullName, profileId, tokenHash, p.userId, expiresAt])).rows[0];
        await audit(c, { orgId: p.orgId, actorId: p.userId, action: 'user_invitation_created',
          objectType: 'invitation', objectId: row.id, detail: { afterProfile: target.name } });
        return { id: row.id, expiresAt: row.expires_at, profileName: target.name };
      });
      // O token é mostrado uma única vez; só seu hash fica no banco. O operador compartilha o link por canal próprio.
      return reply.code(201).send({
        id: invitation.id, email, fullName, profile: { id: profileId, name: invitation.profileName },
        token, expiresAt: invitation.expiresAt,
      });
    } catch (err) {
      if ((err as { code?: string }).code === '23505') throw new HttpError(409, 'invitation_exists', 'Já existe uma conta ou convite para este e-mail');
      throw err;
    }
  });

  app.post('/api/access/invitations/:id/revoke', async (req) => {
    const p = await requireAuth(req);
    need(p, 'access.manage');
    const id = uuidParam((req.params as Record<string, string>).id);
    return withTenant(pool, p.orgId, async (c) => {
      const current = await lockAndLoadCurrentAccessForAdministration(c, p, ['access.manage']);
      const row = (await c.query<{ id: string }>(
        `UPDATE public.user_invitations SET revoked_at=now()
          WHERE id=$1 AND accepted_at IS NULL AND revoked_at IS NULL RETURNING id`, [id])).rows[0];
      if (!row) throw new HttpError(404, 'not_found', 'Convite pendente não encontrado');
      await audit(c, { orgId: p.orgId, actorId: current.userId, action: 'user_invitation_revoked',
        objectType: 'invitation', objectId: row.id });
      return { id: row.id, status: 'revoked' as const };
    });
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
    await refreshChecklistAssignmentsForGroups(c, orgId, [groupId]);
  }

  async function checkGroupRefs(c: pg.PoolClient, g: ReturnType<typeof groupInput>): Promise<void> {
    if (!(await idsExist(c, 'users', g.memberIds))) bad('Usuário do grupo inválido');
    if (!(await idsExist(c, 'channels', g.channelIds))) bad('Canal do grupo inválido');
    if (!(await idsExist(c, 'queues', g.queueIds))) bad('Fila do grupo inválida');
  }

  app.get('/api/access/groups', async (req) => {
    const p = await requireAuth(req);
    need(p, 'access.view');
    return withTenant(pool, p.orgId, async (c) => {
      await lockAndLoadCurrentAccess(c, p, ['access.view']);
      return { items: await groupRows(c) };
    });
  });

  app.post('/api/access/groups', async (req, reply) => {
    const p = await requireAuth(req);
    need(p, 'access.manage');
    const g = groupInput((req.body ?? {}) as Record<string, unknown>);
    try {
      const card = await withTenant(pool, p.orgId, async (c) => {
        const current = await lockAndLoadCurrentAccessForAdministration(c, p, ['access.manage']);
        await checkGroupRefs(c, g);
        // Equipe membership changes contact visibility for profiles with contact_view=group.
        // Only a principal with organization-wide contact visibility may administer it.
        if (!current.profile.isMaster && current.contactView !== 'all' && g.isEquipe) {
          throw new HttpError(403, 'forbidden', 'Visão global de contatos necessária para administrar grupos Equipe');
        }
        // Scope validation: non-Master can only assign resources within their scope.
        if (!current.profile.isMaster) {
          validateScopeAssignment(g.channelIds, [], current.channelIds, current.permissions.has('channels.view_all'), 'canais');
          validateScopeAssignment(g.queueIds, [], current.queueIds, current.permissions.has('queues.view_all'), 'filas');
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
        const current = await lockAndLoadCurrentAccessForAdministration(c, p, ['access.manage']);
        const currentGroup = (await c.query<{ is_equipe: boolean }>(
          'SELECT is_equipe FROM public.access_groups WHERE id = $1 FOR UPDATE', [id])).rows[0];
        if (!currentGroup) {
          throw new HttpError(404, 'not_found', 'Grupo não encontrado');
        }
        if (!current.profile.isMaster && current.contactView !== 'all' && g.isEquipe) {
          throw new HttpError(403, 'forbidden', 'Visão global de contatos necessária para administrar grupos Equipe');
        }
        await checkGroupRefs(c, g);
        // Scope validation: non-Master can only assign resources within their scope (or retain existing invisible ones).
        if (!current.profile.isMaster) {
          const currentChannels = (await c.query<{ id: string }>('SELECT channel_id AS id FROM public.group_channels WHERE group_id = $1', [id])).rows.map(r => r.id);
          const currentQueues = (await c.query<{ id: string }>('SELECT queue_id AS id FROM public.group_queues WHERE group_id = $1', [id])).rows.map(r => r.id);
          const currentMembers = (await c.query<{ id: string }>('SELECT user_id AS id FROM public.group_members WHERE group_id = $1', [id])).rows.map(r => r.id);
          validateScopeAssignment(g.channelIds, currentChannels, current.channelIds, current.permissions.has('channels.view_all'), 'canais');
          validateScopeAssignment(g.queueIds, currentQueues, current.queueIds, current.permissions.has('queues.view_all'), 'filas');
          validateNoInvisibleMembersExpansion(
            g.memberIds,
            currentMembers,
            g.channelIds,
            g.queueIds,
            current.channelIds,
            current.queueIds,
            current.permissions.has('channels.view_all'),
            current.permissions.has('queues.view_all')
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
      await lockAndLoadCurrentAccess(c, p, ['access.view']);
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

  // PERM-05: projeção somente leitura do acesso efetivo. Usa loadUserAccess (mesma fonte da sessão),
  // não cria sessão delegada nem devolve conversas, contatos, e-mails ou valores sensíveis do alvo.
  app.get('/api/access/users/:id/visibility-preview', async (req) => {
    const p = await requireAuth(req);
    need(p, 'access.view');
    const id = uuidParam((req.params as Record<string, string>).id);
    return withTenant(pool, p.orgId, async (c) => {
      await lockAndLoadCurrentAccess(c, p, ['access.view']);
      const target = await loadUserAccess(c, id);
      if (!target) throw new HttpError(404, 'not_found', 'Usuário não encontrado');

      const active = target.userActive && target.profileActive;
      const permissions = active ? target.permissions : new Set<Permission>();
      const channelViewAll = permissions.has('channels.view_all');
      const queueViewAll = permissions.has('queues.view_all');
      const effectiveChannels = !active ? [] : channelViewAll
        ? (await c.query<{ id: string; name: string }>('SELECT id, name FROM public.channels ORDER BY name')).rows
        : target.channels;
      const channelIds = new Set(effectiveChannels.map((x) => x.id));
      const effectiveQueues = !active ? [] : queueViewAll
        ? (await c.query<{ id: string; name: string; channel_id: string }>(
          'SELECT id, name, channel_id FROM public.queues WHERE $1::boolean OR channel_id = ANY($2::uuid[]) ORDER BY name',
          [channelViewAll, [...channelIds]])).rows.map((x) => ({ id: x.id, name: x.name, channelId: x.channel_id }))
        : target.queues.filter((x) => channelViewAll || channelIds.has(x.channelId));
      const conversationView = active && permissions.has('conv.view') ? target.conversationView : 'none';
      const equipeGroups = conversationView === 'group'
        ? (await c.query<{ name: string }>(
          `SELECT g.name FROM public.access_groups g JOIN public.group_members gm ON gm.group_id = g.id
           WHERE gm.user_id = $1 AND g.organization_id = $2 AND g.active AND g.is_equipe ORDER BY g.name`,
          [id, p.orgId])).rows.map((x) => x.name)
        : [];
      const contactView = active && permissions.has('contact.read') ? target.contactView : 'none';
      const canReadContacts = contactView !== 'none';
      const canReadSensitive = canReadContacts && permissions.has('contact.sensitive.read');
      const granted = [...permissions].filter((key) => PERMISSION_CATALOG[key].grantable !== false).sort();
      const unavailable = active
        ? [...target.permissions].filter((key) => PERMISSION_CATALOG[key].grantable === false).sort()
        : [];

      return {
        user: { id: target.userId, name: target.name, status: target.userActive ? 'ativo' : 'inativo',
          profile: target.profileName, profileActive: target.profileActive, isMaster: target.isMaster },
        effective: active,
        permissions: granted.map((key) => ({ key, module: PERMISSION_CATALOG[key].module, label: PERMISSION_CATALOG[key].label })),
        unavailablePermissions: unavailable,
        channels: { all: channelViewAll, items: effectiveChannels.map(({ id: resourceId, name }) => ({ id: resourceId, name })) },
        queues: { all: queueViewAll, items: effectiveQueues.map(({ id: resourceId, name, channelId }) => ({
          id: resourceId, name, channelName: effectiveChannels.find((channel) => channel.id === channelId)?.name ?? null,
        })) },
        conversations: {
          canView: active && permissions.has('conv.view') && conversationView !== 'none',
          view: conversationView,
          viewLabel: CONVERSATION_VIEW_LABELS[conversationView],
          teamGroups: equipeGroups,
          rules: ['Somente dentro do escopo efetivo de canais e filas.',
            'Transferências ocultadas para este usuário continuam fora da visão.',
            'Pendências privadas ficam visíveis somente ao agente responsável.'],
        },
        contacts: {
          canView: canReadContacts,
          scope: CONTACT_VIEW_LABELS[contactView],
          view: contactView,
          rules: contactView === 'mine' ? ['Contatos e empresas atribuídos ao próprio usuário.']
            : contactView === 'group' ? ['Atribuídos ao próprio usuário ou a membros de grupos Equipe ativos.']
              : contactView === 'all' ? ['Todos os contatos e empresas da organização.'] : [],
          sensitiveData: canReadSensitive,
          sensitiveFields: canReadSensitive ? ['CPF', 'data de nascimento', 'convênio', 'plano', 'sexo', 'observações'] : [],
        },
        email: {
          canViewOwnLocalMailbox: active && permissions.has('conv.view'),
          canViewOtherUsers: false,
          externalChannelConnected: false,
          note: 'A prévia não abre mensagens. E-mail externo e visão de caixas alheias não estão disponíveis nesta configuração.',
        },
        contentLoaded: false,
      };
    });
  });

  app.post('/api/access/users/:id/revoke-sessions', async (req) => {
    const p = await requireAuth(req);
    need(p, 'access.manage');
    const id = uuidParam((req.params as Record<string, string>).id);
    return withTenant(pool, p.orgId, async (c) => {
      const current = await lockAndLoadCurrentAccessForAdministration(c, p, ['access.manage']);
      const target = (await c.query<{ id: string; is_master: boolean }>(
        `SELECT u.id, pr.is_master
           FROM public.users u JOIN public.access_profiles pr ON pr.id = u.profile_id
          WHERE u.id = $1 FOR UPDATE OF u`, [id])).rows[0];
      if (!target) throw new HttpError(404, 'not_found', 'Usuário não encontrado');
      if (target.is_master && !current.profile.isMaster) {
        throw new HttpError(403, 'master_only', 'Somente o Master pode derrubar sessões de outro Master');
      }
      if (id === current.userId) {
        throw new HttpError(409, 'self_session_revoke', 'Use Sair para encerrar sua sessão atual');
      }
      const revoked = (await c.query<{ revoked_count: number }>(
        'SELECT public.session_revoke_user_sessions($1, $2)::int AS revoked_count', [p.orgId, id])).rows[0];
      const revokedCount = revoked.revoked_count;
      await audit(c, { orgId: p.orgId, actorId: current.userId, action: 'access_user_sessions_revoked',
        objectType: 'user', objectId: id, detail: { count: revokedCount } });
      return { revokedCount };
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
    const flowReplacementUserId = b.flowReplacementUserId === undefined || b.flowReplacementUserId === null || b.flowReplacementUserId === ''
      ? null : (typeof b.flowReplacementUserId === 'string' && UUID.test(b.flowReplacementUserId)
        ? b.flowReplacementUserId : bad('flowReplacementUserId inválido'));

    return withTenant(pool, p.orgId, async (c) => {
      // Serializa alterações de acesso dentro da organização para que duas remoções de Master
      // não contem, ao mesmo tempo, a mesma visão desatualizada de outros Masters ativos.
      // O lock transacional no PostgreSQL cobre todas as instâncias da API.
      const current = await lockAndLoadCurrentAccessForAdministration(c, p, ['access.manage']);
      const cur = (await c.query<{ profile_id: string; status: string; is_master: boolean; profile_name: string; contact_view: ContactView }>(
        `SELECT u.profile_id, u.status, pr.is_master, pr.name AS profile_name, pr.contact_view
         FROM public.users u JOIN public.access_profiles pr ON pr.id = u.profile_id WHERE u.id = $1 FOR UPDATE OF u`, [id])).rows[0];
      if (!cur) throw new HttpError(404, 'not_found', 'Usuário não encontrado');
      const target = (await c.query<{ name: string; is_master: boolean; active: boolean; grants_manage: boolean; grants_view: boolean;
        conversation_view: ConversationView; contact_view: ContactView; permissions: string[] }>(
        `SELECT pr.name, pr.is_master, pr.active, pr.conversation_view, pr.contact_view,
                EXISTS (SELECT 1 FROM public.access_profile_permissions pp WHERE pp.profile_id = pr.id AND pp.permission = 'access.manage') AS grants_manage,
                EXISTS (SELECT 1 FROM public.access_profile_permissions pp WHERE pp.profile_id = pr.id AND pp.permission = 'access.view') AS grants_view,
                COALESCE((SELECT array_agg(pp.permission::text ORDER BY pp.permission)
                          FROM public.access_profile_permissions pp WHERE pp.profile_id = pr.id), '{}'::text[]) AS permissions
         FROM public.access_profiles pr WHERE pr.id = $1`, [profileId])).rows[0];
      if (!target) bad('Perfil inválido');
      if (!target.active) throw new HttpError(409, 'profile_inactive', 'Perfil inativo não pode ser atribuído');

      // Perfil Master: só o Master altera o perfil Master e seus vínculos (REC §9 item 0).
      if ((cur.is_master || target.is_master) && !current.profile.isMaster) {
        throw new HttpError(403, 'master_only', 'Somente o Master altera o perfil Master');
      }

      // PRM-R6: Validate that actor can assign target profile (non-Master can only assign profiles with permissions they have).
      if (!current.profile.isMaster) {
        validatePermissionGrant(target.permissions as Permission[], false, current.permissions);
        validateViewGrant(target.conversation_view, false, current.conversationView);
        validateContactViewGrant(target.contact_view, false, current.contactView);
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
      if (id === current.userId && (status !== 'ativo' || !target.grants_manage || !target.grants_view)) {
        throw new HttpError(409, 'self_lockout', 'Você não pode inativar a si mesmo nem remover seu acesso de consulta e gestão');
      }
      if (!(await idsExist(c, 'channels', channelIds)) || !(await idsExist(c, 'queues', queueIds))) bad('Canal ou fila inválidos');
      const validGroups = (await c.query<{ n: number }>('SELECT count(*)::int AS n FROM public.access_groups WHERE id = ANY($1::uuid[])', [groupIds])).rows[0].n;
      if (validGroups !== groupIds.length) bad('Grupo inválido');

      // Scope validation: non-Master can only assign resources within their scope (or retain existing invisible ones).
      if (!current.profile.isMaster) {
        const currentChannels = (await c.query<{ id: string }>('SELECT channel_id AS id FROM public.user_channels WHERE user_id = $1', [id])).rows.map(r => r.id);
        const currentQueues = (await c.query<{ id: string }>('SELECT queue_id AS id FROM public.user_queues WHERE user_id = $1', [id])).rows.map(r => r.id);
        const currentGroupIds = (await c.query<{ id: string }>('SELECT group_id AS id FROM public.group_members WHERE user_id = $1', [id])).rows.map(r => r.id);
        // contact_view=group makes active Equipe membership an authorization grant over
        // every member's contacts. An access manager with narrower contact visibility
        // cannot add a user to a team outside their own visible group scope.
        if (target.contact_view === 'group' && status === 'ativo' && current.contactView !== 'all') {
          const outsideTeamGroups = (await c.query<{ id: string }>(
            `SELECT g.id FROM public.access_groups g
             WHERE g.organization_id = $1 AND g.id = ANY($2::uuid[]) AND g.active AND g.is_equipe
               AND ($3::text <> 'group' OR NOT EXISTS (
                 SELECT 1 FROM public.group_members gm
                  WHERE gm.organization_id = g.organization_id AND gm.group_id = g.id AND gm.user_id = $4
               ))`, [p.orgId, groupIds, current.contactView, current.userId])).rows.map(r => r.id);
          const targetAlreadyHadGroupView = cur.status === 'ativo' && cur.contact_view === 'group';
          if (outsideTeamGroups.some(groupId => !targetAlreadyHadGroupView || !currentGroupIds.includes(groupId))) {
            throw new HttpError(403, 'forbidden', 'Não é possível conceder visão de contatos por uma Equipe fora do seu próprio escopo');
          }
        }
        validateScopeAssignment(channelIds, currentChannels, current.channelIds, current.permissions.has('channels.view_all'), 'canais');
        validateScopeAssignment(queueIds, currentQueues, current.queueIds, current.permissions.has('queues.view_all'), 'filas');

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
          validateScopeAssignment(newChannelIds, [], current.channelIds, current.permissions.has('channels.view_all'), 'canais de grupo');
          validateScopeAssignment(newQueueIds, [], current.queueIds, current.permissions.has('queues.view_all'), 'filas de grupo');
        }
      }

      const handoff = { conversations: 0, flows: 0, tasks: 0 };
      let revokedSessions = 0;
      if (cur.status === 'ativo' && status === 'inativo') {
        // PRM-R9 / CONV-07: atendimentos do usuário inativado voltam à fila original;
        // histórico e autor da transição são preservados na timeline e auditoria.
        const openConversations = (await c.query<{ id: string }>(
          `SELECT id FROM public.conversations
           WHERE organization_id = $1 AND assigned_user_id = $2 AND status IN ('em_atendimento', 'pendente')
           ORDER BY id FOR UPDATE`, [p.orgId, id])).rows;

        // Flows e tarefas abertas formam uma única transferência de trabalho, sem mudar grants do usuário destino.
        const affectedFlows = (await c.query<{ id: string }>(
          `SELECT f.id FROM public.flows f
           WHERE f.organization_id = $1 AND f.status = 'open'
             AND (f.responsible_user_id = $2
               OR EXISTS (SELECT 1 FROM public.flow_assignments fa
                          WHERE fa.organization_id = f.organization_id AND fa.flow_id = f.id AND fa.user_id = $2)
               OR EXISTS (SELECT 1 FROM public.flow_tasks ft
                          WHERE ft.organization_id = f.organization_id AND ft.flow_id = f.id
                            AND ft.assignee_user_id = $2 AND ft.status = 'open'))
           ORDER BY f.id FOR UPDATE OF f`, [p.orgId, id])).rows;
        const flowIds = affectedFlows.map((row) => row.id);
        const openTasks = (await c.query<{ id: string }>(
          `SELECT id FROM public.flow_tasks
           WHERE organization_id = $1 AND assignee_user_id = $2 AND status = 'open'
             AND (flow_id IS NULL OR flow_id = ANY($3::uuid[]))
           ORDER BY id FOR UPDATE`, [p.orgId, id, flowIds])).rows;

        if (affectedFlows.length > 0 || openTasks.length > 0) {
          if (!flowReplacementUserId || flowReplacementUserId === id) {
            throw new HttpError(409, 'flow_reassignment_required',
              'Escolha um usuário ativo com acesso a Flows para receber o trabalho aberto.',
              { openFlows: affectedFlows.length, openTasks: openTasks.length });
          }
          const eligible = (await c.query<{ id: string }>(
            `SELECT u.id FROM public.users u
             JOIN public.access_profiles pr ON pr.id = u.profile_id AND pr.active
             JOIN public.access_profile_permissions pp ON pp.profile_id = pr.id AND pp.permission = 'flow.view'
             WHERE u.id = $1 AND u.organization_id = $2 AND u.status = 'ativo' FOR SHARE OF u`,
            [flowReplacementUserId, p.orgId])).rows[0];
          if (!eligible) throw new HttpError(400, 'flow_reassignment_target_invalid',
            'O destino precisa ser usuário ativo desta organização com permissão para ver Flows.');
        }

        if (openConversations.length > 0) {
          const ids = openConversations.map((row) => row.id);
          await c.query(
            `UPDATE public.conversation_pendencies
             SET note = NULL, resolved_at = now(), resolved_by_user_id = $3
             WHERE organization_id = $1 AND conversation_id = ANY($2::uuid[]) AND resolved_at IS NULL`,
            [p.orgId, ids, p.userId]);
          await c.query(
            `UPDATE public.conversations
             SET status = 'fila', assigned_user_id = NULL, pending_visibility = NULL,
                 updated_at = now(), version = version + 1
             WHERE organization_id = $1 AND id = ANY($2::uuid[]) AND assigned_user_id = $3
               AND status IN ('em_atendimento', 'pendente')`, [p.orgId, ids, id]);
          for (const conversationId of ids) {
            await c.query(
              `INSERT INTO public.conversation_events (organization_id, conversation_id, kind, actor_user_id, label)
               VALUES ($1, $2, 'transferida', $3, 'Devolvida à fila por inativação do responsável')`,
              [p.orgId, conversationId, p.userId]);
          }
          handoff.conversations = ids.length;
        }

        if (flowIds.length > 0) {
          await c.query(
            `UPDATE public.flows SET responsible_user_id = $3, updated_at = now(), version = version + 1
             WHERE organization_id = $1 AND id = ANY($2::uuid[]) AND status = 'open'`,
            [p.orgId, flowIds, flowReplacementUserId]);
          await c.query(
            'DELETE FROM public.flow_assignments WHERE organization_id = $1 AND flow_id = ANY($2::uuid[]) AND user_id = $3',
            [p.orgId, flowIds, id]);
          await c.query(
            `INSERT INTO public.flow_assignments (organization_id, flow_id, user_id)
             SELECT $1::uuid, f.id, $3::uuid FROM public.flows f WHERE f.organization_id = $1::uuid AND f.id = ANY($2::uuid[])
             ON CONFLICT DO NOTHING`, [p.orgId, flowIds, flowReplacementUserId]);
          await c.query(
            `INSERT INTO public.flow_timeline_events
               (organization_id, flow_id, actor_user_id, event_type, origin, changed_fields)
             SELECT $1::uuid, f.id, $3::uuid, 'assigned', 'manual', ARRAY['responsible']::text[]
             FROM public.flows f WHERE f.organization_id = $1::uuid AND f.id = ANY($2::uuid[])`,
            [p.orgId, flowIds, p.userId]);
        }
        await c.query(
          `UPDATE public.flow_tasks SET assignee_user_id = $3::uuid, updated_at = now()
           WHERE organization_id = $1::uuid AND assignee_user_id = $2::uuid AND status = 'open'
             AND (flow_id IS NULL OR flow_id = ANY($4::uuid[]))`,
          [p.orgId, id, flowReplacementUserId ?? id, flowIds]);
        handoff.flows = flowIds.length;
        handoff.tasks = openTasks.length;
        if (handoff.conversations || handoff.flows || handoff.tasks) {
          await audit(c, { orgId: p.orgId, actorId: p.userId, action: 'access_user_work_redistributed',
            objectType: 'user', objectId: id, detail: {
              conversations: handoff.conversations, flows: handoff.flows, tasks: handoff.tasks,
            } });
        }

        // Inactivation must permanently invalidate extant credentials: session_resolve
        // denies inactive accounts, but would accept an unexpired token again after reactivation.
        // This runs after row-locked handoff and in the same transaction as the status change.
        revokedSessions = (await c.query<{ revoked_count: number }>(
          'SELECT public.session_revoke_user_sessions($1, $2)::int AS revoked_count', [p.orgId, id])).rows[0].revoked_count;
      }

      await c.query(
        'UPDATE public.users SET full_name = COALESCE($2, full_name), status = $3, profile_id = $4 WHERE id = $1',
        [id, fullName ?? null, status, profileId]);
      const previousGroupIds = (await c.query<{ id: string }>('SELECT group_id AS id FROM public.group_members WHERE user_id = $1', [id])).rows.map(r => r.id);
      await c.query('DELETE FROM public.group_members WHERE user_id = $1', [id]);
      if (groupIds.length) {
        await c.query('INSERT INTO public.group_members (organization_id, group_id, user_id) SELECT $1, unnest($2::uuid[]), $3', [p.orgId, groupIds, id]);
      }
      await refreshChecklistAssignmentsForGroups(c, p.orgId, [...new Set([...previousGroupIds, ...groupIds])]);
      await refreshChecklistAssignmentsForUsers(c, p.orgId, [id]);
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
        ...(cur.status === 'ativo' && status === 'inativo' ? {
          handoffConversations: handoff.conversations, handoffFlows: handoff.flows, handoffTasks: handoff.tasks,
          revokedSessions,
        } : {}),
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
    return withTenant(pool, p.orgId, async (c) => {
      const current = await lockAndLoadCurrentAccess(c, p, ['access.view']);
      // R1/R2: access.view does not itself reveal every channel/queue. The access
      // editor receives only assignable resources; explicit view_all grants are
      // the organization-wide exceptions. Existing hidden assignments remain in
      // the user's draft as opaque IDs and are retained unless explicitly changed.
      const channels = current.permissions.has('channels.view_all')
        ? await c.query<{ id: string; name: string }>('SELECT id, name FROM public.channels ORDER BY name')
        : await c.query<{ id: string; name: string }>(
          'SELECT id, name FROM public.channels WHERE id = ANY($1::uuid[]) ORDER BY name', [current.channelIds]);
      const queues = current.permissions.has('queues.view_all')
        ? await c.query<{ id: string; name: string; channel_id: string }>(
          'SELECT id, name, channel_id FROM public.queues ORDER BY name')
        : await c.query<{ id: string; name: string; channel_id: string }>(
          'SELECT id, name, channel_id FROM public.queues WHERE id = ANY($1::uuid[]) ORDER BY name', [current.queueIds]);
      return {
        channels: channels.rows,
        queues: queues.rows.map((q) => ({ id: q.id, name: q.name, channelId: q.channel_id })),
      };
    });
  });

  // Destinos elegíveis de transferência (C-12): quem pode enxergar a conversa depois de recebê-la.
  app.get('/api/conversations/:id/transfer-targets', async (req) => {
    const p = await requireAuth(req);
    need(p, 'conv.transfer');
    const id = uuidParam((req.params as Record<string, string>).id);
    return withTenant(pool, p.orgId, async (c) => {
      const current = await lockAndLoadCurrentAccess(c, p, ['conv.transfer']);
      const vis = visibility(current, 'c', 2);
      const conv = (await c.query<{ channel_id: string; queue_id: string; status: string; assigned_user_id: string | null }>(
        `SELECT c.channel_id, c.queue_id, c.status, c.assigned_user_id FROM public.conversations c WHERE c.id = $1 AND ${vis.sql}`,
        [id, ...vis.params])).rows[0];
      if (!conv) throw new HttpError(404, 'not_found', 'Recurso não encontrado');
      const others = (await c.query<{ id: string }>('SELECT id FROM public.users WHERE id <> $1 AND status = $2 ORDER BY full_name', [current.userId, 'ativo'])).rows;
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
        'SELECT id, name FROM public.queues WHERE channel_id = $1 AND active ORDER BY name', [conv.channel_id])).rows;
      return { users, queues };
    });
  });

  return app;
}
