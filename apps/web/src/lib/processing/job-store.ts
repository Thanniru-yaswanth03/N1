import { normalizeProcessingError, ProcessingException } from './errors';
import {
  TERMINAL_JOB_STATES,
  type ProcessingJobRecord,
  type ProcessingJobState,
  type ProcessingPriority,
  type ResourceEstimate,
  type SanitizedProcessingError,
} from './types';

export const VALID_JOB_TRANSITIONS: Readonly<Record<ProcessingJobState, ReadonlySet<ProcessingJobState>>> = {
  queued: new Set(['preparing', 'running', 'paused', 'cancelling', 'cancelled', 'failed', 'interrupted']),
  preparing: new Set(['running', 'cancelling', 'cancelled', 'failed', 'interrupted']),
  running: new Set(['paused', 'cancelling', 'completed', 'failed', 'cancelled', 'interrupted']),
  paused: new Set(['queued', 'running', 'cancelling', 'cancelled', 'interrupted']),
  cancelling: new Set(['cancelled', 'interrupted']),
  completed: new Set(),
  failed: new Set(['queued']), // Retry creates a fresh attemptId while preserving job handle
  cancelled: new Set(),
  interrupted: new Set(['queued']),
};

export type JobStoreListener = (jobs: readonly ProcessingJobRecord[]) => void;

export class ProcessingJobStore {
  private jobs = new Map<string, ProcessingJobRecord>();
  private listeners = new Set<JobStoreListener>();
  private recentErrors: SanitizedProcessingError[] = [];
  private lastJobDurationMs: number | null = null;

  private notify(): void {
    const snapshot = this.getAllJobs();
    for (const listener of this.listeners) {
      try {
        listener(snapshot);
      } catch {
        // Isolate subscriber exceptions
      }
    }
  }

  subscribe(listener: JobStoreListener): () => void {
    this.listeners.add(listener);
    listener(this.getAllJobs());
    return () => {
      this.listeners.delete(listener);
    };
  }

  createJob<TConfig, TOutput>(params: {
    id?: string;
    operationId: string;
    operationTitle?: string;
    toolSlug?: string;
    operationVersion: string;
    ownerId: string;
    labelSafe?: string;
    config: TConfig;
    inputAssetIds: string[];
    priority?: ProcessingPriority;
    totalUnits?: number;
    supportsPause?: boolean;
    supportsRetry?: boolean;
    supportsDetach?: boolean;
    resourceEstimate: ResourceEstimate;
  }): ProcessingJobRecord<TConfig, TOutput> {
    const id = params.id ?? `job_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const attemptId = `att_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const record: ProcessingJobRecord<TConfig, TOutput> = {
      id,
      operationId: params.operationId,
      operationTitle: params.operationTitle,
      toolSlug: params.toolSlug,
      operationVersion: params.operationVersion,
      ownerId: params.ownerId,
      labelSafe: params.labelSafe,
      config: params.config,
      inputAssetIds: [...params.inputAssetIds],
      outputAssetIds: [],
      state: 'queued',
      priority: params.priority ?? 'normal',
      attemptId,
      retryCount: 0,
      createdAt: Date.now(),
      progress: 0,
      completedUnits: typeof params.totalUnits === 'number' ? 0 : undefined,
      totalUnits: params.totalUnits,
      estimatedRemainingMs: null,
      supportsPause: Boolean(params.supportsPause),
      supportsRetry: params.supportsRetry ?? true,
      supportsDetach: Boolean(params.supportsDetach),
      resourceEstimate: params.resourceEstimate,
    };

    this.jobs.set(id, record as ProcessingJobRecord);
    this.notify();
    return record;
  }

  getJob(jobId: string): ProcessingJobRecord | undefined {
    const existing = this.jobs.get(jobId);
    return existing ? { ...existing } : undefined;
  }

  getAllJobs(): ProcessingJobRecord[] {
    return Array.from(this.jobs.values()).map(j => ({ ...j }));
  }

  /**
   * Atomically validates legal transitions and attemptId ownership.
   * Rejects stale worker messages after terminal completion or cancellation.
   */
  transition(
    jobId: string,
    nextState: ProcessingJobState,
    options?: {
      expectedAttemptId?: string;
      progress?: number;
      stageLabel?: string;
      output?: unknown;
      outputAssetIds?: string[];
      error?: unknown;
      cancelReason?: string;
    }
  ): boolean {
    const job = this.jobs.get(jobId);
    if (!job) return false;

    if (options?.expectedAttemptId && job.attemptId !== options.expectedAttemptId) {
      return false;
    }

    // Never allow a cancelling/cancelled job to transition into completed
    if ((job.state === 'cancelling' || TERMINAL_JOB_STATES.has(job.state)) && nextState === 'completed') {
      return false;
    }

    const allowed = VALID_JOB_TRANSITIONS[job.state];
    if (!allowed.has(nextState)) {
      return false;
    }

    const now = Date.now();
    job.state = nextState;

    if (nextState === 'running' && !job.startedAt) {
      job.startedAt = now;
    }
    if (nextState === 'queued' && options?.expectedAttemptId === undefined && job.retryCount >= 0) {
      // Retry resets lifecycle markers cleanly with a fresh attemptId
      job.retryCount += 1;
      job.attemptId = `att_${now}_${Math.random().toString(36).slice(2, 6)}`;
      job.error = undefined;
      job.progress = 0;
      job.startedAt = undefined;
      job.completedAt = undefined;
      job.cancelledAt = undefined;
      job.cancelReason = undefined;
      job.estimatedRemainingMs = null;
      if (typeof job.totalUnits === 'number') {
        job.completedUnits = 0;
      }
    }

    if (typeof options?.progress === 'number') {
      job.progress = Math.max(0, Math.min(100, Math.round(options.progress)));
    }
    if (options?.stageLabel !== undefined) {
      job.stageLabel = options.stageLabel;
    }
    if (nextState === 'completed') {
      job.completedAt = now;
      job.progress = 100;
      job.estimatedRemainingMs = 0;
      if (typeof job.totalUnits === 'number') {
        job.completedUnits = job.totalUnits;
      }
      job.output = options?.output;
      if (options?.outputAssetIds) {
        job.outputAssetIds = [...options.outputAssetIds];
      }
      if (job.startedAt) {
        this.lastJobDurationMs = Math.max(1, now - job.startedAt);
      }
    }
    if (nextState === 'failed') {
      job.completedAt = now;
      const sanitized = normalizeProcessingError(options?.error);
      job.error = sanitized;
      this.recentErrors = [sanitized, ...this.recentErrors].slice(0, 12);
    }
    if (nextState === 'cancelling') {
      job.cancelReason = options?.cancelReason ?? 'Cancelled by user';
    }
    if (nextState === 'cancelled') {
      job.cancelledAt = now;
      job.completedAt = now;
      job.cancelReason = options?.cancelReason ?? job.cancelReason ?? 'Cancelled by user';
    }
    if (nextState === 'interrupted') {
      job.completedAt = now;
      const sanitized = normalizeProcessingError(
        new ProcessingException('INTERNAL_ERROR', options?.cancelReason || 'Execution interrupted.')
      );
      job.error = sanitized;
    }

    this.notify();
    return true;
  }

  updateProgress(
    jobId: string,
    progress: number,
    stageLabel?: string,
    expectedAttemptId?: string,
    units?: { completedUnits?: number; totalUnits?: number }
  ): boolean {
    const job = this.jobs.get(jobId);
    if (!job) return false;
    if (TERMINAL_JOB_STATES.has(job.state) || job.state === 'cancelling') return false;
    if (expectedAttemptId && job.attemptId !== expectedAttemptId) return false;

    const clamped = Math.max(0, Math.min(99, Math.round(progress)));
    let changed = job.progress !== clamped || job.stageLabel !== stageLabel;

    job.progress = clamped;
    if (stageLabel !== undefined) job.stageLabel = stageLabel;

    if (typeof units?.totalUnits === 'number') {
      if (job.totalUnits !== units.totalUnits) changed = true;
      job.totalUnits = units.totalUnits;
    }
    if (typeof units?.completedUnits === 'number') {
      if (job.completedUnits !== units.completedUnits) changed = true;
      job.completedUnits = units.completedUnits;
    }

    // Only compute measured ETA when actual meaningful progress/units exist (never fake countdowns)
    if (job.startedAt && clamped >= 10 && clamped < 99) {
      const elapsedMs = Date.now() - job.startedAt;
      if (
        typeof job.completedUnits === 'number' &&
        typeof job.totalUnits === 'number' &&
        job.completedUnits >= 1 &&
        job.totalUnits > job.completedUnits
      ) {
        const msPerUnit = elapsedMs / job.completedUnits;
        job.estimatedRemainingMs = Math.max(200, Math.round(msPerUnit * (job.totalUnits - job.completedUnits)));
      } else if (elapsedMs >= 400 && clamped >= 15) {
        job.estimatedRemainingMs = Math.max(200, Math.round((elapsedMs * (100 - clamped)) / clamped));
      }
    }

    if (!changed) return true;
    this.notify();
    return true;
  }

  transferOwner(jobId: string, nextOwnerId: string): boolean {
    const job = this.jobs.get(jobId);
    if (!job || job.ownerId === nextOwnerId) return false;
    job.detachedFromOwnerId = job.detachedFromOwnerId ?? job.ownerId;
    job.ownerId = nextOwnerId;
    this.notify();
    return true;
  }

  attachOutputAssets(jobId: string, outputAssetIds: string[], expectedAttemptId?: string): boolean {
    const job = this.jobs.get(jobId);
    if (!job) return false;
    if (expectedAttemptId && job.attemptId !== expectedAttemptId) return false;
    const merged = Array.from(new Set([...job.outputAssetIds, ...outputAssetIds]));
    job.outputAssetIds = merged;
    this.notify();
    return true;
  }

  removeJob(jobId: string): ProcessingJobRecord | null {
    const existing = this.jobs.get(jobId);
    if (!existing || !TERMINAL_JOB_STATES.has(existing.state)) return null;
    this.jobs.delete(jobId);
    this.notify();
    return { ...existing };
  }

  clearTerminalHistory(): ProcessingJobRecord[] {
    const removed: ProcessingJobRecord[] = [];
    for (const [id, job] of this.jobs.entries()) {
      if (TERMINAL_JOB_STATES.has(job.state)) {
        removed.push({ ...job });
        this.jobs.delete(id);
      }
    }
    if (removed.length > 0) {
      this.notify();
    }
    return removed;
  }

  pruneCompleted(maxHistory = 100): void {
    const all = Array.from(this.jobs.values());
    const finished = all
      .filter(j => TERMINAL_JOB_STATES.has(j.state))
      .sort((a, b) => (a.completedAt ?? 0) - (b.completedAt ?? 0));
    while (finished.length > maxHistory) {
      const oldest = finished.shift();
      if (oldest) this.jobs.delete(oldest.id);
    }
  }

  getSummary() {
    let queued = 0;
    let active = 0;
    let completed = 0;
    let failed = 0;
    let cancelled = 0;

    for (const j of this.jobs.values()) {
      if (j.state === 'queued' || j.state === 'paused') queued += 1;
      else if (j.state === 'preparing' || j.state === 'running' || j.state === 'cancelling') active += 1;
      else if (j.state === 'completed') completed += 1;
      else if (j.state === 'failed' || j.state === 'interrupted') failed += 1;
      else if (j.state === 'cancelled') cancelled += 1;
    }

    return {
      queued,
      active,
      completed,
      failed,
      cancelled,
      lastJobDurationMs: this.lastJobDurationMs,
      recentErrors: [...this.recentErrors],
    };
  }

  clearAllForTest(): void {
    this.jobs.clear();
    this.recentErrors = [];
    this.lastJobDurationMs = null;
    this.notify();
  }
}
