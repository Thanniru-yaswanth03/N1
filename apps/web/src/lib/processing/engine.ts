import type { OperationAdapter } from '../../types/tool';
import { setHeavyWorkload } from '../graphics/workload-coordinator';
import { sharedAssetStore } from './asset-store';
import { detectSharedCapabilities, getCachedCapabilities } from './capability-detector';
import { ProcessingException } from './errors';
import { ProcessingJobStore } from './job-store';
import { resourceLifecycle } from './lifecycle';
import { computeRecommendedConcurrency } from './resource-budget';
import { AdaptiveJobScheduler } from './scheduler';
import type {
  ProcessingDiagnosticsSnapshot,
  ProcessingJobRecord,
  ProcessingPriority,
  ProcessingResourceClass,
  ResourcePreferences,
} from './types';

const PREFS_STORAGE_KEY = 'n1-processing-preferences-v1';
const HEAVY_CLASSES = new Set<ProcessingResourceClass>([
  'cpu-intensive',
  'memory-intensive',
  'media-intensive',
]);

export interface SubmitJobRequest<TConfig = Record<string, unknown>, TInput = unknown> {
  operationId: string;
  ownerId: string;
  labelSafe?: string;
  config: TConfig;
  input: TInput;
  inputAssetIds?: string[];
  totalUnits?: number;
  priority?: ProcessingPriority;
  estimatedMemoryBytes?: number;
}

export class N1ProcessingEngine {
  readonly jobStore = new ProcessingJobStore();
  private adapters = new Map<string, OperationAdapter>();
  private preferences: ResourcePreferences = {
    autoResourceManagement: true,
    lowMemoryMode: false,
    concurrencyLimit: 2,
  };
  private workerCountProvider: () => { active: number; initMs: number | null } = () => ({
    active: 0,
    initMs: null,
  });
  private retryInputs = new Map<string, SubmitJobRequest<unknown, unknown>>();
  private workloadCooldownTimer: ReturnType<typeof setTimeout> | null = null;
  private diagnosticsListeners = new Set<(snap: ProcessingDiagnosticsSnapshot) => void>();
  private readonly scheduler: AdaptiveJobScheduler;

  constructor() {
    this.loadPreferences();
    this.scheduler = new AdaptiveJobScheduler(this.jobStore, activeClasses => {
      this.syncGraphicsWorkload(activeClasses);
      this.emitDiagnostics();
    });
    this.jobStore.subscribe(() => this.emitDiagnostics());
    this.recomputeSchedulerLimits();
  }

  private loadPreferences(): void {
    if (typeof window === 'undefined') return;
    try {
      const raw = window.localStorage.getItem(PREFS_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<ResourcePreferences>;
      this.preferences = {
        autoResourceManagement:
          typeof parsed.autoResourceManagement === 'boolean' ? parsed.autoResourceManagement : true,
        lowMemoryMode: typeof parsed.lowMemoryMode === 'boolean' ? parsed.lowMemoryMode : false,
        concurrencyLimit:
          typeof parsed.concurrencyLimit === 'number' && parsed.concurrencyLimit >= 1
            ? Math.min(4, Math.round(parsed.concurrencyLimit))
            : 2,
      };
    } catch {
      // Ignore storage read failures
    }
  }

  private savePreferences(): void {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(this.preferences));
    } catch {
      // Ignore storage write failures
    }
  }

  private recomputeSchedulerLimits(): void {
    const caps = getCachedCapabilities();
    const limit = computeRecommendedConcurrency(caps, this.preferences);
    this.scheduler.setLimits(limit, this.preferences.lowMemoryMode);
  }

  /**
   * Keeps GraphicsProvider aware of heavy processing with hysteresis cooldown
   * so rapid consecutive jobs inside a batch never oscillate WebGL scenes.
   */
  private syncGraphicsWorkload(activeClasses: ProcessingResourceClass[]): void {
    const hasHeavy = activeClasses.some(c => HEAVY_CLASSES.has(c));
    if (hasHeavy) {
      if (this.workloadCooldownTimer) {
        clearTimeout(this.workloadCooldownTimer);
        this.workloadCooldownTimer = null;
      }
      setHeavyWorkload('n1-processing-engine', true);
      return;
    }

    if (this.workloadCooldownTimer) clearTimeout(this.workloadCooldownTimer);
    this.workloadCooldownTimer = setTimeout(() => {
      this.workloadCooldownTimer = null;
      const nowActive = this.scheduler.getActiveResourceClasses();
      if (!nowActive.some(c => HEAVY_CLASSES.has(c))) {
        setHeavyWorkload('n1-processing-engine', false);
      }
    }, 300);
  }

  setWorkerMetricsProvider(provider: () => { active: number; initMs: number | null }): void {
    this.workerCountProvider = provider;
  }

  getPreferences(): ResourcePreferences {
    return { ...this.preferences };
  }

  setPreferences(patch: Partial<ResourcePreferences>): ResourcePreferences {
    this.preferences = {
      ...this.preferences,
      ...patch,
      concurrencyLimit: Math.max(
        1,
        Math.min(4, Math.round(patch.concurrencyLimit ?? this.preferences.concurrencyLimit))
      ),
    };
    this.savePreferences();
    this.recomputeSchedulerLimits();
    this.emitDiagnostics();
    return this.getPreferences();
  }

  async warmupCapabilities(): Promise<void> {
    await detectSharedCapabilities();
    this.recomputeSchedulerLimits();
    this.emitDiagnostics();
  }

  registerAdapter<TConfig, TInput, TOutput>(adapter: OperationAdapter<TConfig, TInput, TOutput>): void {
    this.adapters.set(adapter.operation.id, adapter as OperationAdapter);
  }

  hasAdapter(operationId: string): boolean {
    return this.adapters.has(operationId);
  }

  /**
   * Executes trivial synchronous/lightweight operations inline without scheduling delay
   * when no Worker offload or queue budgeting is required.
   */
  executeInlineFast<TConfig, TInput, TOutput>(
    operationId: string,
    input: TInput,
    config: TConfig
  ): TOutput {
    const adapter = this.adapters.get(operationId);
    if (!adapter?.operation.executeInline) {
      throw new ProcessingException(
        'OPERATION_NOT_FOUND',
        `Inline operation "${operationId}" is not registered.`
      );
    }
    if (adapter.operation.validateConfig) {
      const check = adapter.operation.validateConfig(config as Record<string, unknown>);
      if (!check.valid) {
        throw new ProcessingException('INVALID_CONFIG', check.error || 'Invalid configuration.');
      }
    }
    return adapter.operation.executeInline(input, config as Record<string, unknown>) as TOutput;
  }

  submitJob<TConfig = Record<string, unknown>, TInput = unknown, TOutput = unknown>(
    req: SubmitJobRequest<TConfig, TInput>
  ): { job: ProcessingJobRecord<TConfig, TOutput>; promise: Promise<TOutput> } {
    const adapter = this.adapters.get(req.operationId);
    if (!adapter) {
      throw new ProcessingException(
        'OPERATION_NOT_FOUND',
        `Operation "${req.operationId}" is not registered.`
      );
    }

    if (adapter.operation.validateConfig) {
      const check = adapter.operation.validateConfig(req.config as Record<string, unknown>);
      if (!check.valid) {
        throw new ProcessingException('INVALID_CONFIG', check.error || 'Invalid configuration.');
      }
    }

    const job = this.jobStore.createJob<TConfig, TOutput>({
      operationId: adapter.operation.id,
      operationTitle: adapter.operation.title,
      toolSlug: adapter.operation.toolSlug,
      operationVersion: adapter.operation.version,
      ownerId: req.ownerId,
      labelSafe: req.labelSafe,
      config: req.config,
      inputAssetIds: req.inputAssetIds ?? [],
      totalUnits: req.totalUnits,
      supportsPause: Boolean(adapter.operation.supportsPause),
      supportsRetry: adapter.operation.supportsRetry ?? true,
      supportsDetach: Boolean(adapter.operation.supportsDetach),
      priority: req.priority ?? 'normal',
      resourceEstimate: {
        resourceClass: adapter.operation.resourceClass,
        estimatedMemoryBytes: req.estimatedMemoryBytes ?? 8 * 1024 * 1024,
        requiresWorker: adapter.operation.resourceClass !== 'lightweight',
      },
    });

    if (adapter.operation.supportsRetry !== false) {
      this.retryInputs.set(job.id, req as SubmitJobRequest<unknown, unknown>);
    }

    const controller = resourceLifecycle.registerAbortController();

    const promise = new Promise<TOutput>((resolve, reject) => {
      this.scheduler.enqueue<TOutput>({
        job: job as ProcessingJobRecord,
        controller,
        execute: async ({ signal, waitIfPaused, onProgress }) => {
          return (await adapter.run(req.input, req.config as Record<string, unknown>, {
            signal,
            lowMemoryMode: this.preferences.lowMemoryMode,
            waitIfPaused,
            onProgress,
          })) as TOutput;
        },
        resolve: val => {
          resourceLifecycle.abortAndReleaseController(controller);
          resolve(val);
        },
        reject: err => {
          resourceLifecycle.abortAndReleaseController(controller);
          reject(err);
        },
      });
    });

    return { job, promise };
  }

  cancelJob(jobId: string, reason = 'Cancelled by user'): boolean {
    return this.scheduler.cancelJob(jobId, reason);
  }

  pauseJob(jobId: string): boolean {
    return this.scheduler.pauseJob(jobId);
  }

  resumeJob(jobId: string): boolean {
    return this.scheduler.resumeJob(jobId);
  }

  retryJob<TOutput = unknown>(jobId: string): { job: ProcessingJobRecord; promise: Promise<TOutput> } | null {
    const existing = this.jobStore.getJob(jobId);
    const savedReq = this.retryInputs.get(jobId);
    if (!existing || existing.supportsRetry === false || !savedReq) {
      return null;
    }
    const adapter = this.adapters.get(existing.operationId);
    if (!adapter) return null;

    const transitioned = this.jobStore.transition(jobId, 'queued');
    if (!transitioned) return null;
    const updatedJob = this.jobStore.getJob(jobId);
    if (!updatedJob) return null;

    const controller = resourceLifecycle.registerAbortController();
    const promise = new Promise<TOutput>((resolve, reject) => {
      this.scheduler.enqueue<TOutput>({
        job: updatedJob,
        controller,
        execute: async ({ signal, waitIfPaused, onProgress }) => {
          return (await adapter.run(savedReq.input, savedReq.config as Record<string, unknown>, {
            signal,
            lowMemoryMode: this.preferences.lowMemoryMode,
            waitIfPaused,
            onProgress,
          })) as TOutput;
        },
        resolve: val => {
          resourceLifecycle.abortAndReleaseController(controller);
          resolve(val);
        },
        reject: err => {
          resourceLifecycle.abortAndReleaseController(controller);
          reject(err);
        },
      });
    });

    return { job: updatedJob, promise };
  }

  detachOwnerJobs(ownerId: string, targetOwnerId = 'detached:activity'): number {
    let detached = 0;
    const jobs = this.jobStore.getAllJobs().filter(j => j.ownerId === ownerId);
    for (const j of jobs) {
      const active =
        j.state === 'queued' || j.state === 'preparing' || j.state === 'running' || j.state === 'paused';
      if (!active || !j.supportsDetach) continue;
      for (const assetId of [...j.inputAssetIds, ...j.outputAssetIds]) {
        sharedAssetStore.retain(assetId);
      }
      if (this.jobStore.transferOwner(j.id, targetOwnerId)) {
        detached += 1;
      }
    }
    return detached;
  }

  attachOutputAssets(jobId: string, assetIds: string[], attemptId?: string): void {
    for (const id of assetIds) {
      sharedAssetStore.retain(id);
    }
    this.jobStore.attachOutputAssets(jobId, assetIds, attemptId);
  }

  dismissJob(jobId: string): boolean {
    const removed = this.jobStore.removeJob(jobId);
    if (!removed) return false;
    this.retryInputs.delete(jobId);
    if (removed.detachedFromOwnerId || removed.ownerId === 'detached:activity') {
      for (const id of [...removed.inputAssetIds, ...removed.outputAssetIds]) {
        void sharedAssetStore.release(id);
      }
    }
    this.emitDiagnostics();
    return true;
  }

  clearCompletedJobs(): number {
    const removed = this.jobStore.clearTerminalHistory();
    for (const job of removed) {
      this.retryInputs.delete(job.id);
      if (job.detachedFromOwnerId || job.ownerId === 'detached:activity') {
        for (const id of [...job.inputAssetIds, ...job.outputAssetIds]) {
          void sharedAssetStore.release(id);
        }
      }
    }
    this.emitDiagnostics();
    return removed.length;
  }

  canDetachOwnerJobs(ownerId: string): { hasActive: boolean; allDetachable: boolean } {
    const active = this.jobStore
      .getAllJobs()
      .filter(
        j =>
          j.ownerId === ownerId &&
          (j.state === 'queued' || j.state === 'preparing' || j.state === 'running' || j.state === 'paused')
      );
    return {
      hasActive: active.length > 0,
      allDetachable: active.length > 0 && active.every(j => Boolean(j.supportsDetach)),
    };
  }

  cancelOwnerJobs(ownerId: string, reason = 'Cancelled'): number {
    return this.scheduler.cancelOwnerJobs(ownerId, reason);
  }

  pauseOwner(ownerId: string): void {
    this.scheduler.pauseOwner(ownerId);
  }

  resumeOwner(ownerId: string): void {
    this.scheduler.resumeOwner(ownerId);
  }

  getOwnerJobState(ownerId: string): {
    activeCount: number;
    queuedCount: number;
    progressPct: number | null;
    stageLabel: string | null;
  } {
    const jobs = this.jobStore.getAllJobs().filter(j => j.ownerId === ownerId);
    let activeCount = 0;
    let queuedCount = 0;
    let progressSum = 0;
    let stageLabel: string | null = null;
    for (const j of jobs) {
      if (j.state === 'running' || j.state === 'preparing' || j.state === 'cancelling') {
        activeCount += 1;
        progressSum += j.progress;
        if (!stageLabel && j.stageLabel) stageLabel = j.stageLabel;
      } else if (j.state === 'queued' || j.state === 'paused') {
        queuedCount += 1;
      }
    }
    return {
      activeCount,
      queuedCount,
      progressPct: activeCount > 0 ? Math.round(progressSum / activeCount) : null,
      stageLabel,
    };
  }

  async clearInactiveTemporaryAssets(): Promise<number> {
    const count = await sharedAssetStore.clearInactiveTemporaryAssets();
    this.emitDiagnostics();
    return count;
  }

  getDiagnosticsSnapshot(): ProcessingDiagnosticsSnapshot {
    const jobSummary = this.jobStore.getSummary();
    const assetStats = sharedAssetStore.getStats();
    const lifecycleStats = resourceLifecycle.getStats();
    const workerMetrics = this.workerCountProvider();

    return {
      activeWorkers: workerMetrics.active,
      queuedJobs: jobSummary.queued,
      activeJobs: jobSummary.active,
      completedJobs: jobSummary.completed,
      failedJobs: jobSummary.failed,
      cancelledJobs: jobSummary.cancelled,
      workerInitDurationMs: workerMetrics.initMs,
      lastJobDurationMs: jobSummary.lastJobDurationMs,
      temporaryAssetCount: assetStats.temporaryCount,
      estimatedAssetBytes: assetStats.estimatedBytes,
      activeWorkloads: this.scheduler.getActiveResourceClasses(),
      recentErrors: jobSummary.recentErrors,
      lifecycle: {
        activeUrls: lifecycleStats.activeUrls,
        createdUrls: lifecycleStats.createdUrls,
        revokedUrls: lifecycleStats.revokedUrls,
        activeBitmaps: lifecycleStats.activeBitmaps,
        activeTimers: lifecycleStats.activeTimers,
        activeObservers: lifecycleStats.activeObservers,
      },
      preferences: this.getPreferences(),
    };
  }

  subscribeDiagnostics(listener: (snap: ProcessingDiagnosticsSnapshot) => void): () => void {
    this.diagnosticsListeners.add(listener);
    listener(this.getDiagnosticsSnapshot());
    return () => {
      this.diagnosticsListeners.delete(listener);
    };
  }

  private emitDiagnostics(): void {
    if (this.diagnosticsListeners.size === 0) return;
    const snap = this.getDiagnosticsSnapshot();
    for (const listener of this.diagnosticsListeners) {
      try {
        listener(snap);
      } catch {
        // Isolate subscriber exceptions
      }
    }
  }
}

export const processingEngine = new N1ProcessingEngine();
