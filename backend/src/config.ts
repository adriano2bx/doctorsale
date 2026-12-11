import { readFileSync } from 'node:fs';
import { parseLoginThrottleKey } from './login-throttle.js';

export type RuntimeEnv = 'development' | 'production';

/** Único usuário de banco aceito pelo runtime da API. O papel de migrações é separado e nunca roda a API. */
export const RUNTIME_DB_APP_USER = 'doctorsale_app';

export interface AppConfig {
  env: RuntimeEnv;
  port: number;
  publicOrigin: string;
  cookieSecure: boolean;
  sessionTtlHours: number;
  simulatedChannel: boolean;
  /** Diretório privado persistente para bytes de arquivos de Produtos. */
  productFilesDir?: string;
  /** Chave HMAC do limite de login: exatamente 32 bytes, lida de LOGIN_THROTTLE_KEY_FILE. */
  loginThrottleKey: Buffer;
  db: {
    host: string;
    port: number;
    database: string;
    user: string;
    password: string;
  };
}

export function readSecretFile(path: string): string {
  return readFileSync(path, 'utf8').trim();
}

/** Lê a chave do limite de login. Falha fechado; a mensagem não contém caminho nem conteúdo do arquivo. */
export function readLoginThrottleKey(path: string): Buffer {
  let raw: string;
  try {
    raw = readSecretFile(path);
  } catch {
    throw new Error('LOGIN_THROTTLE_KEY indisponível: arquivo ausente ou ilegível');
  }
  return parseLoginThrottleKey(raw);
}

function requireEnv(env: NodeJS.ProcessEnv, name: string): string {
  const value = env[name];
  if (!value) throw new Error(`Variável obrigatória ausente: ${name}`);
  return value;
}

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

function isAcceptablePublicOrigin(value: string, runtime: RuntimeEnv): boolean {
  if (/\s/.test(value)) return false;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  // Igualdade exata com `url.origin` rejeita credenciais, caminho, query, fragmento, barra final,
  // host em maiúsculas e porta padrão explícita. Nada é normalizado: a entrada deve já estar canônica.
  if (url.origin !== value) return false;
  if (url.protocol === 'https:') return true;
  return runtime === 'development' && url.protocol === 'http:' && LOOPBACK_HOSTS.has(url.hostname);
}

/**
 * Valida PUBLIC_ORIGIN na forma exata enviada pelo navegador no cabeçalho `Origin`.
 * Falha fechado. A mensagem é constante e nunca ecoa o valor recebido.
 * Esta validação evita configuração insegura; não cria nem verifica TLS, HSTS ou proxy.
 */
export function assertPublicOrigin(value: string, runtime: RuntimeEnv): string {
  if (isAcceptablePublicOrigin(value, runtime)) return value;
  throw new Error(
    runtime === 'production'
      ? 'PUBLIC_ORIGIN inválida: em produção use somente https://host ou https://host:porta, sem credenciais, caminho, query, fragmento, espaços ou barra final'
      : 'PUBLIC_ORIGIN inválida: use https://host[:porta] ou http://localhost, http://127.0.0.1 ou http://[::1], sem credenciais, caminho, query, fragmento, espaços ou barra final',
  );
}

/**
 * NODE_ENV é obrigatório e explícito: ausente, vazio ou fora de development/production recusa a inicialização.
 * Não existe valor padrão; nenhum fallback assume desenvolvimento.
 */
export function requireRuntimeEnv(env: NodeJS.ProcessEnv): RuntimeEnv {
  const value = env.NODE_ENV;
  if (value === undefined || value === '') {
    throw new Error('NODE_ENV ausente: defina development ou production explicitamente');
  }
  if (value !== 'development' && value !== 'production') {
    throw new Error('NODE_ENV deve ser development ou production');
  }
  return value;
}

export function loadAppConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const runtime = requireRuntimeEnv(env);
  const simulatedChannel = env.SIMULATED_CHANNEL === '1';
  if (runtime === 'production' && simulatedChannel) {
    throw new Error('Canal simulado não pode ser habilitado em produção');
  }
  const publicOrigin = assertPublicOrigin(requireEnv(env, 'PUBLIC_ORIGIN'), runtime);
  const dbAppUser = requireEnv(env, 'DB_APP_USER');
  if (dbAppUser !== RUNTIME_DB_APP_USER) {
    throw new Error(`DB_APP_USER deve ser ${RUNTIME_DB_APP_USER}`);
  }
  return {
    env: runtime,
    port: Number(env.PORT ?? 3000),
    publicOrigin,
    cookieSecure: runtime === 'production',
    sessionTtlHours: 8,
    simulatedChannel,
    productFilesDir: env.PRODUCT_FILES_DIR ?? '/var/lib/doctorsale/product-files',
    loginThrottleKey: readLoginThrottleKey(requireEnv(env, 'LOGIN_THROTTLE_KEY_FILE')),
    db: {
      host: requireEnv(env, 'DB_HOST'),
      port: Number(env.DB_PORT ?? 5432),
      database: requireEnv(env, 'DB_NAME'),
      user: dbAppUser,
      password: readSecretFile(requireEnv(env, 'DB_APP_PASSWORD_FILE')),
    },
  };
}
