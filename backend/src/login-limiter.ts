/**
 * Limite de tentativas de login por processo (em memória).
 *
 * Regra aprovada no MVP local: 5 falhas por chave (organização + e-mail) em 15 minutos.
 * Esta correção limita apenas a memória do processo: chaves vencidas são removidas e o número de chaves
 * tem teto (`maxKeys`). Não é limite compartilhado entre instâncias nem limite por IP; ambos seguem como gate
 * de produção (`docs/architecture/MVP-LOCAL-DECISIONS.md`, linha 35).
 *
 * Quando a tabela está cheia e a chave é nova, a tentativa é recusada (fail-closed). Descartar chaves antigas
 * permitiria zerar o contador de uma conta-alvo com um volume grande de chaves novas, o que quebraria a regra.
 */

export const LOGIN_MAX_FAILURES = 5;
export const LOGIN_WINDOW_MS = 15 * 60_000;
export const LOGIN_MAX_KEYS = 10_000;

export interface LoginLimiterOptions {
  maxFailures?: number;
  windowMs?: number;
  maxKeys?: number;
  now?: () => number;
}

export class LoginLimiter {
  private readonly failures = new Map<string, number[]>();
  private readonly maxFailures: number;
  private readonly windowMs: number;
  private readonly maxKeys: number;
  private readonly now: () => number;

  constructor(options: LoginLimiterOptions = {}) {
    this.maxFailures = options.maxFailures ?? LOGIN_MAX_FAILURES;
    this.windowMs = options.windowMs ?? LOGIN_WINDOW_MS;
    this.maxKeys = options.maxKeys ?? LOGIN_MAX_KEYS;
    this.now = options.now ?? Date.now;
  }

  /** Verdadeiro se a tentativa deve ser recusada antes de qualquer verificação de senha. */
  blocked(key: string): boolean {
    if (this.recent(key).length >= this.maxFailures) return true;
    return !this.failures.has(key) && this.isFull();
  }

  /** Registra uma falha. Com a tabela cheia e chave nova, a falha não é gravada (ver nota no cabeçalho). */
  fail(key: string): void {
    const times = this.recent(key);
    if (!this.failures.has(key) && this.isFull()) return;
    times.push(this.now());
    this.failures.set(key, times.slice(-this.maxFailures));
  }

  clear(key: string): void {
    this.failures.delete(key);
  }

  /** Número de chaves em memória. Exposto para teste de limite de memória. */
  get size(): number {
    return this.failures.size;
  }

  private recent(key: string): number[] {
    const since = this.now() - this.windowMs;
    const times = (this.failures.get(key) ?? []).filter((t) => t > since);
    if (times.length === 0) this.failures.delete(key);
    else this.failures.set(key, times);
    return times;
  }

  private isFull(): boolean {
    if (this.failures.size < this.maxKeys) return false;
    this.sweep();
    return this.failures.size >= this.maxKeys;
  }

  private sweep(): void {
    const since = this.now() - this.windowMs;
    for (const [key, times] of this.failures) {
      if (!times.some((t) => t > since)) this.failures.delete(key);
    }
  }
}
