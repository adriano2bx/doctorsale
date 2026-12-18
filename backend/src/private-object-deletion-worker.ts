import type pg from 'pg';
import type { PrivateObjectStore } from './private-file-services.js';

interface DeletionJob { job_id: string; object_key: string }

/** Processes only opaque keys explicitly queued in PostgreSQL. It never lists bucket contents. */
export class PrivateObjectDeletionWorker {
  private timer: NodeJS.Timeout | undefined;
  private running = false;
  private closed = false;
  private completion: Promise<void> = Promise.resolve();

  constructor(
    private readonly pool: pg.Pool,
    private readonly objectStore: PrivateObjectStore,
    private readonly onError: () => void = () => undefined,
    private readonly intervalMs = 5_000,
  ) {}

  start(): void {
    if (this.timer) return;
    this.scheduleTick();
    this.timer = setInterval(() => this.scheduleTick(), this.intervalMs);
    this.timer.unref();
  }

  async close(): Promise<void> {
    this.closed = true;
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
    await this.completion;
  }

  private scheduleTick(): void {
    if (this.running || this.closed) return;
    this.running = true;
    this.completion = this.run().finally(() => { this.running = false; });
  }

  private async run(): Promise<void> {
    try {
      await this.pool.query('SELECT public.sweep_stale_private_file_uploads()');
      for (let i = 0; i < 10 && !this.closed; i += 1) {
        const job = (await this.pool.query<DeletionJob>('SELECT * FROM public.claim_private_object_deletion()')).rows[0];
        if (!job) break;
        try {
          await this.objectStore.delete(job.object_key);
          await this.pool.query('SELECT public.complete_private_object_deletion($1)', [job.job_id]);
        } catch {
          this.onError();
          try { await this.pool.query('SELECT public.retry_private_object_deletion($1, $2)', [job.job_id, 'storage_unavailable']); }
          catch { this.onError(); }
        }
      }
    } catch {
      this.onError();
    } finally { /* completion settles after the pool work ends; close() waits for it. */ }
  }
}
