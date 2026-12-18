/**
 * Chaves permitidas em `detail`. Qualquer outra chave é descartada.
 * Não há campo para conteúdo de mensagem, descrição de item, CPF, telefone completo, convênio ou senha.
 */
// Usuários e Acesso (PRM-R7): nomes de perfil e contagens são registrados; nomes de pessoas e e-mails não.
const ALLOWED_DETAIL_KEYS = new Set([
  'by', 'count', 'reasonId', 'version', 'itemCount', 'reason', 'fields',
  'beforeProfile', 'afterProfile', 'status', 'channel', 'channels', 'queues', 'groups', 'users', 'active', 'distribution', 'permissions', 'conversationView',
  'conversations', 'flows', 'tasks', 'revokedSessions',
  // CONV-36: contagens de tags alteradas, sem gravar rótulos ou IDs das tags.
  'addedCount', 'removedCount',
  // C-08: comportamento é uma enumeração curta, não conteúdo livre de atividade.
  'behavior',
  // CONV-12: enumeração 'agente' | 'publica'. A observação da pendência nunca entra em auditoria.
  'visibility',
  // DSP-07: enumerações do tipo de campanha ('pontual' | 'recorrente' | 'permanente'); nunca conteúdo livre.
  'scheduleType',
]);

export type AuditDetail = Record<string, string | number | boolean>;

export interface AuditEntry {
  orgId: string | null;
  actorId: string | null;
  action: string;
  objectType: string;
  objectId?: string | null;
  detail?: AuditDetail;
}

export function sanitizeDetail(detail: AuditDetail = {}): AuditDetail {
  const out: AuditDetail = {};
  for (const [key, value] of Object.entries(detail)) {
    if (!ALLOWED_DETAIL_KEYS.has(key)) continue;
    out[key] = typeof value === 'string' ? value.slice(0, 64) : value;
  }
  return out;
}

/** Grava evento de auditoria. Usa o cliente da transação atual, ou o pool quando não há tenant. */
export async function audit(db: { query: (text: string, values?: unknown[]) => Promise<unknown> }, entry: AuditEntry): Promise<void> {
  await db.query(
    `INSERT INTO public.audit_events (organization_id, actor_user_id, action, object_type, object_id, detail)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
    [entry.orgId, entry.actorId, entry.action, entry.objectType, entry.objectId ?? null, JSON.stringify(sanitizeDetail(entry.detail))],
  );
}
