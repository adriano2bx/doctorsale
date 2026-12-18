import { readFileSync } from 'node:fs';
import { parseLoginThrottleKey } from './login-throttle.js';
import type { ClamAvConfig, S3CompatibleConfig } from './private-file-services.js';

export type RuntimeEnv = 'development' | 'production';
export type DeploymentMode = 'evaluation' | 'customer';

/** Único usuário de banco aceito pelo runtime da API. O papel de migrações é separado e nunca roda a API. */
export const RUNTIME_DB_APP_USER = 'doctorsale_app';

export interface AppConfig {
  env: RuntimeEnv;
  deploymentMode: DeploymentMode;
  port: number;
  publicOrigin: string;
  cookieSecure: boolean;
  sessionTtlHours: number;
  simulatedChannel: boolean;
  /** Diretório privado persistente para bytes de arquivos de Produtos. */
  productFilesDir?: string;
  /** Private S3-compatible object storage; null disables document/product uploads outside local development. */
  privateObjectStorage: S3CompatibleConfig | null;
  /** clamd INSTREAM scanner; null causes uploads to fail closed. */
  malwareScanner: ClamAvConfig | null;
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

function optionalEnv(env: NodeJS.ProcessEnv, name: string): string | undefined {
  const value = env[name];
  return value === undefined || value === '' ? undefined : value;
}

function loadPrivateFileServices(env: NodeJS.ProcessEnv, runtime: RuntimeEnv): { privateObjectStorage: S3CompatibleConfig | null; malwareScanner: ClamAvConfig | null } {
  const storageNames = ['FILE_STORAGE_ENDPOINT', 'FILE_STORAGE_BUCKET', 'FILE_STORAGE_REGION', 'FILE_STORAGE_ACCESS_KEY_FILE', 'FILE_STORAGE_SECRET_KEY_FILE'] as const;
  const storagePresent = storageNames.map((name) => optionalEnv(env, name));
  const someStorage = storagePresent.some(Boolean);
  const privateObjectStorage = someStorage ? {
    endpoint: requireEnv(env, storageNames[0]),
    bucket: requireEnv(env, storageNames[1]),
    region: requireEnv(env, storageNames[2]),
    accessKeyId: readSecretFile(requireEnv(env, storageNames[3])),
    secretAccessKey: readSecretFile(requireEnv(env, storageNames[4])),
    allowInsecureLoopback: runtime === 'development',
  } : null;

  const scannerHost = optionalEnv(env, 'CLAMAV_HOST');
  const scannerPort = optionalEnv(env, 'CLAMAV_PORT');
  const malwareScanner = scannerHost || scannerPort ? {
    host: scannerHost ?? '',
    port: Number(scannerPort),
    timeoutMs: Number(env.CLAMAV_TIMEOUT_MS ?? 30_000),
    maxBytes: Number(env.CLAMAV_MAX_BYTES ?? 20 * 1024 * 1024),
  } : null;
  return { privateObjectStorage, malwareScanner };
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
  const deploymentModeValue = env.DOCTORSALE_DEPLOYMENT_MODE ?? (runtime === 'production' ? 'customer' : 'evaluation');
  if (deploymentModeValue !== 'evaluation' && deploymentModeValue !== 'customer') {
    throw new Error('DOCTORSALE_DEPLOYMENT_MODE deve ser evaluation ou customer');
  }
  const simulatedChannel = env.SIMULATED_CHANNEL === '1';
  if (runtime === 'production' && simulatedChannel) {
    throw new Error('Canal simulado não pode ser habilitado em produção');
  }
  if (deploymentModeValue === 'customer' && simulatedChannel) {
    throw new Error('Canal simulado não pode ser habilitado no modo customer');
  }
  const publicOrigin = assertPublicOrigin(requireEnv(env, 'PUBLIC_ORIGIN'), runtime);
  const fileServices = loadPrivateFileServices(env, runtime);
  const dbAppUser = requireEnv(env, 'DB_APP_USER');
  if (dbAppUser !== RUNTIME_DB_APP_USER) {
    throw new Error(`DB_APP_USER deve ser ${RUNTIME_DB_APP_USER}`);
  }
  return {
    env: runtime,
    deploymentMode: deploymentModeValue,
    port: Number(env.PORT ?? 3000),
    publicOrigin,
    cookieSecure: runtime === 'production',
    sessionTtlHours: 8,
    simulatedChannel,
    productFilesDir: env.PRODUCT_FILES_DIR ?? '/var/lib/doctorsale/product-files',
    ...fileServices,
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
