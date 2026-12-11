import { ProcessingJobStore } from './job-store';
import { getResourceClassLimit } from './resource-budget';
import {
  TERMINAL_JOB_STATES,
  type ProcessingJobRecord,
  type ProcessingPriority,
  type ProcessingResourceClass,
} from './types';

export interface ScheduledTaskEntry<TOut = unknown> {
  job: ProcessingJobRecord;
  controller: AbortController;
  execute: (helpers: {
    attemptId: string;
    signal: AbortSignal;
    waitIfPaused: () => Promise<void>;
    onProgress: (
      progress: number,
      stage?: string,
      units?: { completedUnits?: number; totalUnits?: number }
    ) => void;
  }) => Promise<TOut>;
  resolve: (val: TOut) => void;
  reject: (err: unknown) => void;
}

const PRIORITY_WEIGHT: Readonly<Record<ProcessingPriority, number>> = {
  foreground: 0,
  normal: 1,
  batch: 2,
};

export class AdaptiveJobScheduler {
  private queue: ScheduledTaskEntry[] = [];
  private active = new Map<string, ScheduledTaskEntry>();
  private pausedOwners = new Set<string>();
  private pausedJobWaiters = new Map<string, () => void>();
  private pausedJobIds = new Set<string>();
  private globalConcurrency = 2;
  private lowMemoryMode = false;
  private progressTimestamps = new Map<string, number>();

  constructor(
    private readonly jobStore: ProcessingJobStore,
    private readonly onActiveStateChanged?: (activeClasses: ProcessingResourceClass[]) => void
  ) {}

  setLimits(globalConcurrency: number, lowMemoryMode: boolean): void {
    this.globalConcurrency = Math.max(1, globalConcurrency);
    this.lowMemoryMode = lowMemoryMode;
    this.drain();
  }

  pauseOwner(ownerId: string): void {
    this.pausedOwners.add(ownerId);
    for (const entry of this.queue) {
      if (entry.job.ownerId === ownerId && entry.job.state === 'queued') {
        this.jobStore.transition(entry.job.id, 'paused');
      }
    }
  }

  resumeOwner(ownerId: string): void {
    this.pausedOwners.delete(ownerId);
    for (const entry of this.queue) {
      if (entry.job.ownerId === ownerId) {
        const latest = this.jobStore.getJob(entry.job.id);
        if (latest?.state === 'paused') {
          this.jobStore.transition(entry.job.id, 'queued');
        }
      }
    }
    this.drain();
  }

  enqueue<TOut>(entry: ScheduledTaskEntry<TOut>): void {
    this.queue.push(entry as ScheduledTaskEntry);
    this.queue.sort((a, b) => {
      const pDiff = PRIORITY_WEIGHT[a.job.priority] - PRIORITY_WEIGHT[b.job.priority];
      if (pDiff !== 0) return pDiff;
      return a.job.createdAt - b.job.createdAt;
    });
    this.drain();
  }

  pauseJob(jobId: string): boolean {
    const job = this.jobStore.getJob(jobId);
    if (!job || !job.supportsPause) return false;
    if (job.state === 'queued') {
      this.pausedJobIds.add(jobId);
      return this.jobStore.transition(jobId, 'paused', { stageLabel: 'paused' });
    }
    if (job.state === 'running' && this.active.has(jobId)) {
      this.pausedJobIds.add(jobId);
      return this.jobStore.transition(jobId, 'paused', { stageLabel: 'paused' });
    }
    return false;
  }

  resumeJob(jobId: string): boolean {
    const job = this.jobStore.getJob(jobId);
    if (!job || job.state !== 'paused') return false;
    this.pausedJobIds.delete(jobId);
    if (this.active.has(jobId)) {
      const ok = this.jobStore.transition(jobId, 'running', { stageLabel: 'resumed' });
      const wake = this.pausedJobWaiters.get(jobId);
      if (wake) {
        this.pausedJobWaiters.delete(jobId);
        wake();
      }
      return ok;
    }
    const ok = this.jobStore.transition(jobId, 'queued', { stageLabel: 'queued' });
    this.drain();
    return ok;
  }

  cancelJob(jobId: string, reason = 'Cancelled by user'): boolean {
    this.pausedJobIds.delete(jobId);
    const wake = this.pausedJobWaiters.get(jobId);
    if (wake) {
      this.pausedJobWaiters.delete(jobId);
      wake();
    }

    const qIdx = this.queue.findIndex(e => e.job.id === jobId);
    if (qIdx !== -1) {
      const [removed] = this.queue.splice(qIdx, 1);
      if (removed) {
        removed.controller.abort(reason);
        this.jobStore.transition(jobId, 'cancelled', { cancelReason: reason });
        removed.reject(new Error(reason));
        return true;
      }
    }

    const activeEntry = this.active.get(jobId);
    if (activeEntry) {
      this.jobStore.transition(jobId, 'cancelling', { cancelReason: reason });
      activeEntry.controller.abort(reason);
      return true;
    }

    return false;
  }

  cancelOwnerJobs(ownerId: string, reason = 'Owner disposed'): number {
    let count = 0;
    const queuedIds = this.queue.filter(e => e.job.ownerId === ownerId).map(e => e.job.id);
    const activeIds = Array.from(this.active.values())
      .filter(e => e.job.ownerId === ownerId)
      .map(e => e.job.id);
    for (const id of [...queuedIds, ...activeIds]) {
      if (this.cancelJob(id, reason)) count += 1;
    }
    return count;
  }

  getActiveResourceClasses(): ProcessingResourceClass[] {
    return Array.from(this.active.values()).map(e => e.job.resourceEstimate.resourceClass);
  }

  private countActiveByClass(rc: ProcessingResourceClass): number {
    let n = 0;
    for (const entry of this.active.values()) {
      if (entry.job.resourceEstimate.resourceClass === rc) n += 1;
    }
    return n;
  }

  private emitActiveChanged(): void {
    this.onActiveStateChanged?.(this.getActiveResourceClasses());
  }

  drain(): void {
    while (this.active.size < this.globalConcurrency && this.queue.length > 0) {
      const nextIdx = this.queue.findIndex(entry => {
        if (this.pausedOwners.has(entry.job.ownerId)) return false;
        if (this.pausedJobIds.has(entry.job.id)) return false;
        const latestState = this.jobStore.getJob(entry.job.id)?.state;
        if (latestState === 'paused') return false;
        const rc = entry.job.resourceEstimate.resourceClass;
        const classCap = getResourceClassLimit(rc, this.globalConcurrency, this.lowMemoryMode);
        return this.countActiveByClass(rc) < classCap;
      });

      if (nextIdx === -1) break;
      const [entry] = this.queue.splice(nextIdx, 1);
      if (!entry) break;

      const latest = this.jobStore.getJob(entry.job.id);
      if (!latest || TERMINAL_JOB_STATES.has(latest.state) || latest.state === 'cancelling') {
        continue;
      }

      this.runEntry(entry);
    }
  }

  private runEntry(entry: ScheduledTaskEntry): void {
    const attemptId = entry.job.attemptId;
    this.active.set(entry.job.id, entry);
    this.jobStore.transition(entry.job.id, 'running', { expectedAttemptId: attemptId });
    this.emitActiveChanged();

    const throttledProgress = (
      progress: number,
      stage?: string,
      units?: { completedUnits?: number; totalUnits?: number }
    ) => {
      const now = Date.now();
      const prev = this.progressTimestamps.get(entry.job.id) ?? 0;
      const currentJob = this.jobStore.getJob(entry.job.id);
      if (
        progress < 99 &&
        stage === currentJob?.stageLabel &&
        units?.completedUnits === currentJob?.completedUnits &&
        now - prev < 80
      ) {
        return;
      }
      this.progressTimestamps.set(entry.job.id, now);
      this.jobStore.updateProgress(entry.job.id, progress, stage, attemptId, units);
    };

    const waitIfPaused = async () => {
      if (!this.pausedJobIds.has(entry.job.id) || entry.controller.signal.aborted) return;
      await new Promise<void>(resolve => {
        const onAbort = () => {
          this.pausedJobWaiters.delete(entry.job.id);
          resolve();
        };
        entry.controller.signal.addEventListener('abort', onAbort, { once: true });
        this.pausedJobWaiters.set(entry.job.id, () => {
          entry.controller.signal.removeEventListener('abort', onAbort);
          resolve();
        });
      });
    };

    Promise.resolve()
      .then(() =>
        entry.execute({
          attemptId,
          signal: entry.controller.signal,
          waitIfPaused,
          onProgress: throttledProgress,
        })
      )
      .then(result => {
        const latest = this.jobStore.getJob(entry.job.id);
        if (
          entry.controller.signal.aborted ||
          !latest ||
          latest.state === 'cancelling' ||
          latest.state === 'cancelled'
        ) {
          this.jobStore.transition(entry.job.id, 'cancelled', {
            expectedAttemptId: attemptId,
            cancelReason: latest?.cancelReason || 'Cancelled during completion',
          });
          entry.reject(new Error('Processing cancelled'));
          return;
        }
        const ok = this.jobStore.transition(entry.job.id, 'completed', {
          expectedAttemptId: attemptId,
          output: result,
          stageLabel: 'completed',
        });
        if (ok) {
          entry.resolve(result);
        } else {
          entry.reject(new Error('Stale completion ignored cleanly'));
        }
      })
      .catch(err => {
        const latest = this.jobStore.getJob(entry.job.id);
        if (entry.controller.signal.aborted || latest?.state === 'cancelling') {
          this.jobStore.transition(entry.job.id, 'cancelled', {
            expectedAttemptId: attemptId,
            cancelReason: latest?.cancelReason || 'Cancelled by user',
          });
        } else {
          this.jobStore.transition(entry.job.id, 'failed', {
            expectedAttemptId: attemptId,
            error: err,
          });
        }
        entry.reject(err);
      })
      .finally(() => {
        this.active.delete(entry.job.id);
        this.pausedJobIds.delete(entry.job.id);
        this.pausedJobWaiters.delete(entry.job.id);
        this.progressTimestamps.delete(entry.job.id);
        this.emitActiveChanged();
        this.drain();
      });
  }
}
