export class ApiError extends Error {
  constructor(public readonly status: number, public readonly code: string, message: string, public readonly details?: Record<string, unknown>) {
    super(message);
  }
}

/**
 * Evento global disparado quando uma chamada autenticada recebe 401 (sessão expirada, revogada ou inválida).
 * O shell (App.tsx) escuta e descarta o estado autenticado. O login é excluído: 401 ali é credencial inválida.
 */
export const SESSION_EXPIRED_EVENT = 'doctorsale:session-expired';

const LOGIN_PATH = '/api/auth/login';

/** Só 401 de chamada autenticada (fora do login) dispara o evento global. 403, 404, 409 e erros de rede não disparam. */
function signalIfSessionExpired(path: string, res: Response): void {
  if (res.status === 401 && !path.startsWith(LOGIN_PATH)) {
    window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
  }
}

/**
 * fetch autenticado para chamadas que não passam por api() (JSON, upload, download, arquivos binários).
 * Repassa input e init sem alterar headers, corpo ou credentials; só observa o status para o sinal de sessão.
 */
export async function authFetch(input: string, init?: RequestInit): Promise<Response> {
  const res = await fetch(input, init);
  signalIfSessionExpired(input, res);
  return res;
}

/** Chamada à API na mesma origem. Mutações enviam JSON, exigido pela proteção do servidor. */
export async function api<T>(method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', path: string, body?: unknown): Promise<T> {
  const init: RequestInit = { method, credentials: 'same-origin', headers: {} as Record<string, string> };
  if (method !== 'GET') {
    (init.headers as Record<string, string>)['content-type'] = 'application/json';
    init.body = JSON.stringify(body ?? {});
  }
  const res = await fetch(path, init);
  signalIfSessionExpired(path, res);
  if (res.status === 204) return undefined as T;
  const data = (await res.json().catch(() => ({}))) as { error?: { code: string; message: string; details?: Record<string, unknown> } } & T;
  if (!res.ok) {
    throw new ApiError(res.status, data.error?.code ?? 'error', data.error?.message ?? 'Falha na requisição', data.error?.details);
  }
  return data;
}

export interface Me {
  user: { id: string; name: string; profile: { id: string; name: string; isMaster: boolean } };
  conversationView: 'none' | 'mine' | 'group' | 'scope' | 'all';
  org: { id: string; name: string; slug: string; orgType: string };
  permissions: string[];
  features: { simulatedChannel: boolean };
  scope: {
    channels: Array<{ id: string; name: string }>;
    queues: Array<{ id: string; name: string; channelId: string }>;
  };
}

export const can = (me: Me, perm: string) => me.permissions.includes(perm);
