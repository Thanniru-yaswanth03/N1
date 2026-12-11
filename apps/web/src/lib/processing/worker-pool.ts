import { ProcessingException } from './errors';

export interface GenericWorkerEntry {
  id: string;
  worker: Worker;
  busy: boolean;
  activeJobId: string | null;
  activeAttemptId: string | null;
  lastUsedAt: number;
  createdAt: number;
}

export interface WorkerExecutionOptions<TOut> {
  jobId: string;
  attemptId: string;
  timeoutMs?: number;
  signal?: AbortSignal;
  message: unknown;
  transferables?: Transferable[];
  onMessage: (
    event: MessageEvent,
    helpers: {
      worker: Worker;
      resolve: (value: TOut) => void;
      reject: (err: Error) => void;
    }
  ) => void;
}

/**
 * Reusable lazy Web Worker pool with idle cleanup, per-job timeouts,
 * crash teardown, attemptId stale-message defense, and explicit cancellation.
 */
export class SharedWorkerPool {
  private entries: GenericWorkerEntry[] = [];
  private disposed = false;
  private maxWorkers: number;
  private idleTimeoutMs: number;
  private idleSweepTimer: ReturnType<typeof setInterval> | null = null;
  private initDurationMs: number | null = null;
  private readonly factory: () => Worker;

  constructor(
    factory: () => Worker,
    options?: { maxWorkers?: number; idleTimeoutMs?: number }
  ) {
    this.factory = factory;
    this.maxWorkers = Math.max(1, Math.min(6, options?.maxWorkers ?? 2));
    this.idleTimeoutMs = options?.idleTimeoutMs ?? 20_000;
  }

  setMaxWorkers(nextMax: number): void {
    this.maxWorkers = Math.max(1, Math.min(6, nextMax));
    while (this.entries.length > this.maxWorkers) {
      const idleIdx = this.entries.findIndex(e => !e.busy);
      if (idleIdx === -1) break;
      const [removed] = this.entries.splice(idleIdx, 1);
      if (removed) this.terminateEntry(removed);
    }
  }

  getActiveWorkerCount(): number {
    return this.entries.filter(e => e.busy).length;
  }

  getTotalWorkerCount(): number {
    return this.entries.length;
  }

  getInitDurationMs(): number | null {
    return this.initDurationMs;
  }

  private ensureIdleSweep(): void {
    if (this.idleSweepTimer || typeof window === 'undefined') return;
    this.idleSweepTimer = setInterval(() => {
      const now = Date.now();
      for (let i = this.entries.length - 1; i >= 0; i -= 1) {
        const entry = this.entries[i]!;
        if (!entry.busy && now - entry.lastUsedAt > this.idleTimeoutMs) {
          this.entries.splice(i, 1);
          this.terminateEntry(entry);
        }
      }
      if (this.entries.length === 0 && this.idleSweepTimer) {
        clearInterval(this.idleSweepTimer);
        this.idleSweepTimer = null;
      }
    }, 5_000);
  }

  private terminateEntry(entry: GenericWorkerEntry): void {
    try {
      entry.worker.onmessage = null;
      entry.worker.onerror = null;
      entry.worker.terminate();
    } catch {
      // Ignore already terminated worker
    }
  }

  private acquireOrSpawn(): GenericWorkerEntry {
    const idle = this.entries.find(e => !e.busy);
    if (idle) {
      idle.lastUsedAt = Date.now();
      return idle;
    }

    const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const worker = this.factory();
    const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this.initDurationMs = Math.max(1, Math.round(t1 - t0));

    const entry: GenericWorkerEntry = {
      id: `wrk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      worker,
      busy: false,
      activeJobId: null,
      activeAttemptId: null,
      createdAt: Date.now(),
      lastUsedAt: Date.now(),
    };
    this.entries.push(entry);
    this.ensureIdleSweep();
    return entry;
  }

  runWithWorker<TOut>(opts: WorkerExecutionOptions<TOut>): Promise<TOut> {
    if (this.disposed) {
      return Promise.reject(new ProcessingException('CANCELLED', 'Worker pool has been disposed.'));
    }
    if (opts.signal?.aborted) {
      return Promise.reject(new ProcessingException('CANCELLED', 'Job cancelled before worker execution.'));
    }

    const entry = this.acquireOrSpawn();
    entry.busy = true;
    entry.activeJobId = opts.jobId;
    entry.activeAttemptId = opts.attemptId;

    return new Promise<TOut>((resolve, reject) => {
      let settled = false;
      let timer: ReturnType<typeof setTimeout> | null = null;

      const cleanup = (terminateWorker: boolean) => {
        if (timer) clearTimeout(timer);
        if (opts.signal) opts.signal.removeEventListener('abort', onAbort);
        entry.worker.onmessage = null;
        entry.worker.onerror = null;
        entry.busy = false;
        entry.activeJobId = null;
        entry.activeAttemptId = null;
        entry.lastUsedAt = Date.now();

        if (terminateWorker) {
          const idx = this.entries.indexOf(entry);
          if (idx !== -1) this.entries.splice(idx, 1);
          this.terminateEntry(entry);
        }
      };

      const safeResolve = (value: TOut) => {
        if (settled) return;
        settled = true;
        cleanup(false);
        resolve(value);
      };

      const safeReject = (err: Error, terminateWorker = false) => {
        if (settled) return;
        settled = true;
        cleanup(terminateWorker);
        reject(err);
      };

      const onAbort = () => {
        try {
          entry.worker.postMessage({
            type: 'CANCEL_JOB',
            kind: 'CANCEL_JOB',
            jobId: opts.jobId,
            attemptId: opts.attemptId,
          });
        } catch {
          // Safe worker termination below ensures cancellation
        }
        safeReject(new ProcessingException('CANCELLED', 'Processing cancelled by user.'), true);
      };

      if (opts.signal) {
        opts.signal.addEventListener('abort', onAbort, { once: true });
      }

      if (opts.timeoutMs && opts.timeoutMs > 0) {
        timer = setTimeout(() => {
          safeReject(
            new ProcessingException('WORKER_TIMEOUT', `Operation exceeded ${opts.timeoutMs}ms time budget.`),
            true
          );
        }, opts.timeoutMs);
      }

      entry.worker.onmessage = (event: MessageEvent) => {
        if (settled) return;
        opts.onMessage(event, {
          worker: entry.worker,
          resolve: safeResolve,
          reject: err => safeReject(err, false),
        });
      };

      entry.worker.onerror = ev => {
        safeReject(
          new ProcessingException(
            'WORKER_CRASHED',
            ev.message || 'Background worker terminated unexpectedly.'
          ),
          true
        );
      };

      try {
        if (opts.transferables && opts.transferables.length > 0) {
          entry.worker.postMessage(opts.message, opts.transferables);
        } else {
          entry.worker.postMessage(opts.message);
        }
      } catch (err) {
        safeReject(
          new ProcessingException(
            'INTERNAL_ERROR',
            err instanceof Error ? err.message : 'Failed to post job to background worker.'
          ),
          true
        );
      }
    });
  }

  cancelJob(jobId: string): boolean {
    const entry = this.entries.find(e => e.busy && e.activeJobId === jobId);
    if (!entry) return false;
    const idx = this.entries.indexOf(entry);
    if (idx !== -1) this.entries.splice(idx, 1);
    this.terminateEntry(entry);
    return true;
  }

  terminateIdle(): number {
    let terminated = 0;
    for (let i = this.entries.length - 1; i >= 0; i -= 1) {
      const entry = this.entries[i]!;
      if (!entry.busy) {
        this.entries.splice(i, 1);
        this.terminateEntry(entry);
        terminated += 1;
      }
    }
    return terminated;
  }

  dispose(): void {
    this.disposed = true;
    if (this.idleSweepTimer) {
      clearInterval(this.idleSweepTimer);
      this.idleSweepTimer = null;
    }
    for (const entry of this.entries) {
      this.terminateEntry(entry);
    }
    this.entries = [];
  }
}
