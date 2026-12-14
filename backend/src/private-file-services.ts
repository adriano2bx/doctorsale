import { createHash, createHmac } from 'node:crypto';
import net from 'node:net';

export interface PrivateObjectStore {
  put(key: string, bytes: Buffer, contentType: string): Promise<void>;
  get(key: string, maxBytes?: number): Promise<Buffer>;
  delete(key: string): Promise<void>;
}

export interface MalwareScanner {
  scan(bytes: Buffer): Promise<void>;
}

export class MalwareScanUnavailableError extends Error {
  constructor() { super('Varredura antimalware indisponível; upload bloqueado'); this.name = 'MalwareScanUnavailableError'; }
}

export class MalwareDetectedError extends Error {
  constructor() { super('Arquivo recusado pela varredura antimalware'); this.name = 'MalwareDetectedError'; }
}

export interface S3CompatibleConfig {
  endpoint: string;
  bucket: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  allowInsecureLoopback?: boolean;
  requestTimeoutMs?: number;
}

const HASH_EMPTY = createHash('sha256').update('').digest('hex');
const SAFE_OBJECT_KEY = /^[a-zA-Z0-9/_=-]{1,512}$/;
const SAFE_BUCKET = /^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/;
const SAFE_REGION = /^[a-z0-9-]{1,64}$/;

function sha256(value: string | Buffer): string {
  return createHash('sha256').update(value).digest('hex');
}

function hmac(key: Buffer | string, value: string): Buffer {
  return createHmac('sha256', key).update(value).digest();
}

function awsEncode(value: string): string {
  return encodeURIComponent(value).replace(/[!'()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);
}

function canonicalUri(pathname: string): string {
  return pathname.split('/').map(awsEncode).join('/');
}

function signingKey(secret: string, date: string, region: string): Buffer {
  const dateKey = hmac(`AWS4${secret}`, date);
  const regionKey = hmac(dateKey, region);
  const serviceKey = hmac(regionKey, 's3');
  return hmac(serviceKey, 'aws4_request');
}

function checkedEndpoint(raw: string, allowInsecureLoopback: boolean): URL {
  let endpoint: URL;
  try { endpoint = new URL(raw); } catch { throw new Error('S3_ENDPOINT inválido'); }
  if (endpoint.username || endpoint.password || endpoint.search || endpoint.hash) throw new Error('S3_ENDPOINT inválido');
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(endpoint.hostname);
  if (endpoint.protocol !== 'https:' && !(allowInsecureLoopback && local && endpoint.protocol === 'http:')) {
    throw new Error('S3_ENDPOINT deve usar HTTPS');
  }
  return endpoint;
}

/** S3 path-style client with AWS Signature Version 4; errors never include credentials or response bodies. */
export class S3CompatibleObjectStore implements PrivateObjectStore {
  private readonly endpoint: URL;
  private readonly timeoutMs: number;

  constructor(private readonly config: S3CompatibleConfig) {
    this.endpoint = checkedEndpoint(config.endpoint, config.allowInsecureLoopback === true);
    if (!SAFE_BUCKET.test(config.bucket) || !SAFE_REGION.test(config.region)
      || config.accessKeyId.length < 1 || config.secretAccessKey.length < 1) {
      throw new Error('Configuração do storage S3 inválida');
    }
    this.timeoutMs = config.requestTimeoutMs ?? 15_000;
    if (!Number.isInteger(this.timeoutMs) || this.timeoutMs < 1000 || this.timeoutMs > 120_000) {
      throw new Error('Timeout do storage S3 inválido');
    }
  }

  async put(key: string, bytes: Buffer, contentType: string): Promise<void> {
    await this.request('PUT', key, bytes, contentType);
  }

  async get(key: string, maxBytes = 20 * 1024 * 1024): Promise<Buffer> {
    const response = await this.request('GET', key);
    if (!Number.isInteger(maxBytes) || maxBytes < 1) throw new Error('Limite de leitura inválido');
    const declaredSize = Number(response.headers.get('content-length'));
    if (Number.isFinite(declaredSize) && declaredSize > maxBytes) {
      await response.body?.cancel().catch(() => undefined);
      throw new Error('Objeto excede o limite permitido');
    }
    if (!response.body) return Buffer.alloc(0);
    const reader = response.body.getReader();
    const chunks: Buffer[] = [];
    let size = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > maxBytes) {
          await reader.cancel().catch(() => undefined);
          throw new Error('Objeto excede o limite permitido');
        }
        chunks.push(Buffer.from(value));
      }
    } finally { reader.releaseLock(); }
    return Buffer.concat(chunks, size);
  }

  async delete(key: string): Promise<void> {
    await this.request('DELETE', key);
  }

  private async request(method: 'PUT' | 'GET' | 'DELETE', key: string, body?: Buffer, contentType = 'application/octet-stream'): Promise<Response> {
    if (!SAFE_OBJECT_KEY.test(key) || key.startsWith('/') || key.includes('//') || key.split('/').some((part) => part === '.' || part === '..')) {
      throw new Error('Chave de objeto inválida');
    }
    if (method === 'PUT' && !body) throw new Error('Conteúdo do objeto ausente');
    if (!/^[a-zA-Z0-9!#$&^_.+-]+\/[a-zA-Z0-9!#$&^_.+-]+$/.test(contentType)) throw new Error('Tipo de conteúdo inválido');

    const encodedKey = key.split('/').map(awsEncode).join('/');
    const prefix = this.endpoint.pathname.replace(/\/$/, '');
    const pathname = `${prefix}/${awsEncode(this.config.bucket)}/${encodedKey}`;
    const url = new URL(this.endpoint);
    url.pathname = pathname;
    const now = new Date();
    const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
    const shortDate = amzDate.slice(0, 8);
    const payloadHash = body ? sha256(body) : HASH_EMPTY;
    const signedHeaders = method === 'PUT' ? 'content-type;host;x-amz-content-sha256;x-amz-date' : 'host;x-amz-content-sha256;x-amz-date';
    const canonicalHeaders = method === 'PUT'
      ? `content-type:${contentType.trim()}\nhost:${url.host}\nx-amz-content-sha256:${payloadHash}\nx-amz-date:${amzDate}\n`
      : `host:${url.host}\nx-amz-content-sha256:${payloadHash}\nx-amz-date:${amzDate}\n`;
    const canonicalRequest = [method, canonicalUri(url.pathname), '', canonicalHeaders, signedHeaders, payloadHash].join('\n');
    const scope = `${shortDate}/${this.config.region}/s3/aws4_request`;
    const stringToSign = ['AWS4-HMAC-SHA256', amzDate, scope, sha256(canonicalRequest)].join('\n');
    const signature = createHmac('sha256', signingKey(this.config.secretAccessKey, shortDate, this.config.region)).update(stringToSign).digest('hex');
    const authorization = `AWS4-HMAC-SHA256 Credential=${this.config.accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;
    const headers: Record<string, string> = {
      authorization,
      'x-amz-content-sha256': payloadHash,
      'x-amz-date': amzDate,
    };
    if (method === 'PUT') headers['content-type'] = contentType;
    let response: Response;
    try {
      response = await fetch(url, { method, headers, body: body as BodyInit | undefined, signal: AbortSignal.timeout(this.timeoutMs), redirect: 'error' });
    } catch {
      throw new Error('Storage privado indisponível');
    }
    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);
      throw new Error('Operação no storage privado recusada');
    }
    if (method !== 'GET') await response.body?.cancel().catch(() => undefined);
    return response;
  }
}

export interface ClamAvConfig {
  host: string;
  port: number;
  timeoutMs?: number;
  maxBytes?: number;
}

/** clamd INSTREAM scanner. Uploads proceed only on an explicit `OK` response. */
export class ClamAvScanner implements MalwareScanner {
  private readonly timeoutMs: number;
  private readonly maxBytes: number;

  constructor(private readonly config: ClamAvConfig) {
    if (!config.host || !Number.isInteger(config.port) || config.port < 1 || config.port > 65535) throw new Error('Configuração ClamAV inválida');
    this.timeoutMs = config.timeoutMs ?? 30_000;
    this.maxBytes = config.maxBytes ?? 20 * 1024 * 1024;
    if (!Number.isInteger(this.timeoutMs) || this.timeoutMs < 1000 || this.timeoutMs > 120_000
      || !Number.isInteger(this.maxBytes) || this.maxBytes < 1 || this.maxBytes > 100 * 1024 * 1024) {
      throw new Error('Limites ClamAV inválidos');
    }
  }

  async scan(bytes: Buffer): Promise<void> {
    if (!bytes.length || bytes.length > this.maxBytes) throw new MalwareScanUnavailableError();
    await new Promise<void>((resolve, reject) => {
      const socket = net.createConnection({ host: this.config.host, port: this.config.port });
      let response = '';
      let settled = false;
      const fail = () => {
        if (settled) return;
        settled = true;
        socket.destroy();
        reject(new MalwareScanUnavailableError());
      };
      const timer = setTimeout(fail, this.timeoutMs);
      timer.unref();
      socket.on('error', fail);
      socket.on('data', (chunk: Buffer) => {
        if (settled) return;
        // clamd's INSTREAM reply is a short, fixed status line. Never let a broken or
        // compromised scanner make this API retain an unbounded response in memory.
        if (Buffer.byteLength(response, 'utf8') + chunk.byteLength > 1024) {
          fail();
          return;
        }
        response += chunk.toString('utf8');
        if (!response.includes('\0')) return;
        clearTimeout(timer);
        settled = true;
        socket.end();
        if (/^stream: OK\0$/.test(response)) resolve();
        else if (/^stream: .+ FOUND\0$/.test(response)) reject(new MalwareDetectedError());
        else reject(new MalwareScanUnavailableError());
      });
      socket.on('connect', () => {
        socket.write(Buffer.from('zINSTREAM\0'));
        const chunkSize = 64 * 1024;
        for (let offset = 0; offset < bytes.length; offset += chunkSize) {
          const chunk = bytes.subarray(offset, Math.min(offset + chunkSize, bytes.length));
          const header = Buffer.allocUnsafe(4);
          header.writeUInt32BE(chunk.length, 0);
          socket.write(header);
          socket.write(chunk);
        }
        socket.end(Buffer.alloc(4));
      });
    });
  }
}
