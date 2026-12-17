/**
 * Limite compartilhado de tentativas de login (aditivo local "limite compartilhado de login", 2026-12-09).
 *
 * Estado no PostgreSQL (migração 0041), compartilhado por todos os processos da API:
 * - chave = HMAC-SHA256(LOGIN_THROTTLE_KEY, codificação canônica [slug, e-mail normalizado]); só o digest é gravado;
 * - reserva com lease por chave (uma verificação de senha por vez), renovada enquanto a verificação roda;
 * - falha confirmada gravada depois da verificação; sucesso apaga só falhas anteriores ao início da própria tentativa;
 * - todo relógio de janela é o do banco (clock_timestamp()).
 *
 * Este módulo não registra e-mail, slug, IP, senha ou digest em logs. Erros de armazenamento são propagados
 * para a rota, que responde fail-closed (sem verificação de senha, sem sessão).
 */
import { createHmac } from 'node:crypto';
import type pg from 'pg';
import { normalizeEmail } from './security.js';

/** Verificações de senha simultâneas por processo (K). Valor local, a medir em QA. */
export const LOGIN_VERIFY_SLOTS = 4;
/** Intervalo de varredura por processo. Um único varredor ativo é garantido pelo banco. */
export const LOGIN_SWEEP_INTERVAL_MS = 60_000;
export const LOGIN_SWEEP_BATCH = 500;

const KEY_HEX_LENGTH = 64; // 32 bytes em hexadecimal

export interface LoginThrottleSettings {
  maxFailures: number;
  windowMs: number;
  leaseMs: number;
  renewMs: number;
  graceMs: number;
  maxKeys: number;
}

export type LoginReservation =
  | { outcome: 'allowed'; startedAt: string }
  | { outcome: 'busy'; retryAfterMs: number }
  | { outcome: 'blocked'; retryAfterMs: number }
  | { outcome: 'saturated' };

/**
 * Lê a chave dedicada: 64 caracteres hexadecimais (32 bytes). Mensagens fixas, sem valor nem caminho.
 */
export function parseLoginThrottleKey(raw: string): Buffer {
  const value = raw.trim();
  if (value.length < KEY_HEX_LENGTH) {
    throw new Error('LOGIN_THROTTLE_KEY curta: exige exatamente 32 bytes (64 caracteres hexadecimais)');
  }
  if (!/^[0-9a-fA-F]+$/.test(value) || value.length !== KEY_HEX_LENGTH) {
    throw new Error('LOGIN_THROTTLE_KEY inválida: exige exatamente 32 bytes (64 caracteres hexadecimais)');
  }
  return Buffer.from(value, 'hex');
}

/** Digest que identifica (organização, e-mail) no banco. A codificação em JSON de array não tem ambiguidade. */
export function loginThrottleDigest(key: Buffer, orgSlug: string, email: string): Buffer {
  return createHmac('sha256', key).update(JSON.stringify([orgSlug, normalizeEmail(email)])).digest();
}

export class LoginThrottleStore {
  private settingsCache: Promise<LoginThrottleSettings> | undefined;
  private slotsInUse = 0;

  constructor(
    private readonly pool: pg.Pool,
    private readonly key: Buffer | undefined,
  ) {
    // loadAppConfig valida a chave antes de o servidor iniciar. buildApp também é usado por testes
    // de rotas sem autenticação que constroem AppConfig parcial; nesse caso login fica indisponível.
  }

  get ready(): boolean { return this.key?.length === 32; }

  digest(orgSlug: string, email: string): Buffer {
    if (!this.ready || !this.key) throw new Error('LOGIN_THROTTLE_KEY indisponível');
    return loginThrottleDigest(this.key, orgSlug, email);
  }

  /**
   * Parâmetros vindos da tabela de configuração pela função de leitura. Cache só para sucesso: uma falha
   * é tentada de novo na próxima chamada, e nenhuma tentativa prossegue sem parâmetros.
   */
  settings(): Promise<LoginThrottleSettings> {
    if (!this.settingsCache) {
      this.settingsCache = this.pool
        .query<{ max_failures: number; window_ms: number; lease_ms: number; renew_ms: number; grace_ms: number; max_keys: number }>(
          'SELECT max_failures, window_ms, lease_ms, renew_ms, grace_ms, max_keys FROM public.login_throttle_settings()',
        )
        .then((r) => {
          const row = r.rows[0];
          if (!row) throw new Error('configuração do limite de login ausente');
          return {
            maxFailures: row.max_failures,
            windowMs: row.window_ms,
            leaseMs: row.lease_ms,
            renewMs: row.renew_ms,
            graceMs: row.grace_ms,
            maxKeys: row.max_keys,
          };
        })
        .catch((err: unknown) => {
          this.settingsCache = undefined;
          throw err;
        });
    }
    return this.settingsCache;
  }

  /**
   * Tenta ocupar uma das K vagas de verificação deste processo. Não espera: vaga ocupada devolve undefined.
   * A vaga é liberada pela função devolvida, em qualquer desfecho.
   */
  tryAcquireSlot(): (() => void) | undefined {
    if (this.slotsInUse >= LOGIN_VERIFY_SLOTS) return undefined;
    this.slotsInUse += 1;
    let released = false;
    return () => {
      if (released) return;
      released = true;
      this.slotsInUse -= 1;
    };
  }

  async reserve(digest: Buffer, attemptId: string): Promise<LoginReservation> {
    const r = await this.pool.query<{ r_outcome: string; r_started_at: string | null; r_retry_after_ms: string }>(
      'SELECT r_outcome, r_started_at, r_retry_after_ms FROM public.login_throttle_reserve($1, $2)',
      [digest, attemptId],
    );
    const row = r.rows[0];
    if (!row) throw new Error('reserva de limite sem resultado');
    if (row.r_outcome === 'allowed' && row.r_started_at) return { outcome: 'allowed', startedAt: row.r_started_at };
    if (row.r_outcome === 'busy' || row.r_outcome === 'blocked') {
      return { outcome: row.r_outcome, retryAfterMs: Number(row.r_retry_after_ms) };
    }
    if (row.r_outcome === 'saturated') return { outcome: 'saturated' };
    throw new Error('resultado de reserva desconhecido');
  }

  /** Marca que a chave corresponde a uma conta existente, enquanto o lease desta tentativa está ativo. */
  async markKnownAccount(digest: Buffer, attemptId: string): Promise<boolean> {
    const r = await this.pool.query<{ known: boolean }>(
      'SELECT public.login_throttle_mark_known($1, $2) AS known', [digest, attemptId],
    );
    return r.rows[0]?.known === true;
  }

  async renew(digest: Buffer, attemptId: string): Promise<boolean> {
    const r = await this.pool.query<{ ok: boolean }>('SELECT public.login_throttle_renew($1, $2) AS ok', [digest, attemptId]);
    return r.rows[0]?.ok === true;
  }

  async fail(digest: Buffer, attemptId: string): Promise<void> {
    await this.pool.query('SELECT public.login_throttle_fail($1, $2)', [digest, attemptId]);
  }

  async clear(digest: Buffer, attemptId: string, startedAt: string): Promise<void> {
    await this.pool.query('SELECT public.login_throttle_clear($1, $2, $3::timestamptz)', [digest, attemptId, startedAt]);
  }

  async sweep(batch: number = LOGIN_SWEEP_BATCH): Promise<number> {
    const r = await this.pool.query<{ removed: number }>('SELECT public.login_throttle_sweep($1) AS removed', [batch]);
    return r.rows[0]?.removed ?? 0;
  }

  /**
   * Renova o lease da tentativa a cada renewMs até o fim da verificação. Perda do lease não apaga nada:
   * a tentativa continua e registra a própria falha ou sucesso. Retorna a função que para a renovação.
   */
  startRenewal(digest: Buffer, attemptId: string, renewMs: number, onError: () => void): () => void {
    let stopped = false;
    let timer: NodeJS.Timeout | undefined;
    const tick = async () => {
      if (stopped) return;
      try {
        const ok = await this.renew(digest, attemptId);
        if (!ok) {
          stopped = true;
          onError();
          return;
        }
      } catch {
        onError();
      }
      if (!stopped) timer = setTimeout(() => void tick(), renewMs).unref();
    };
    timer = setTimeout(() => void tick(), renewMs).unref();
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
    };
  }

  /** Varredura periódica. Erros não carregam identificadores; a próxima rodada tenta de novo. */
  startSweeper(onError: () => void): () => void {
    const timer = setInterval(() => {
      this.sweep().catch(onError);
    }, LOGIN_SWEEP_INTERVAL_MS);
    timer.unref();
    return () => clearInterval(timer);
  }
}
