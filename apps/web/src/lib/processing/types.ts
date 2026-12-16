import type { ResourceClass } from '../../types/tool';

export type ProcessingJobState =
  | 'queued'
  | 'preparing'
  | 'running'
  | 'paused'
  | 'cancelling'
  | 'completed'
  | 'failed'
  | 'cancelled'
  | 'interrupted';

export const TERMINAL_JOB_STATES: ReadonlySet<ProcessingJobState> = new Set([
  'completed',
  'failed',
  'cancelled',
  'interrupted',
]);

export type ProcessingPriority = 'foreground' | 'normal' | 'batch';
export type ProcessingResourceClass = ResourceClass;
export type AssetStorageBackend = 'memory' | 'opfs' | 'indexeddb';
export type AssetRetention = 'temporary' | 'retained';

export interface FileAsset {
  id: string;
  filename: string;
  mimeType: string;
  detectedFormat?: string;
  size: number;
  relativeDir?: string;
  ownerId: string;
  sessionId: string;
  createdAt: number;
  backend: AssetStorageBackend;
  retention: AssetRetention;
  refCount: number;
  released: boolean;
}

export interface AssetReference {
  id: string;
  filename: string;
  mimeType: string;
  size: number;
  backend: AssetStorageBackend;
  retention: AssetRetention;
}

export interface SanitizedProcessingError {
  code: string;
  message: string;
  recoverable: boolean;
  hint?: string;
  timestamp: number;
}

export interface ResourceEstimate {
  resourceClass: ProcessingResourceClass;
  estimatedMemoryBytes: number;
  requiresWorker: boolean;
}

export interface ProcessingJobRecord<TConfig = Record<string, unknown>, TOutput = unknown> {
  id: string;
  operationId: string;
  operationTitle?: string;
  toolSlug?: string;
  operationVersion: string;
  ownerId: string;
  detachedFromOwnerId?: string;
  labelSafe?: string;
  config: TConfig;
  inputAssetIds: string[];
  outputAssetIds: string[];
  state: ProcessingJobState;
  priority: ProcessingPriority;
  attemptId: string;
  retryCount: number;
  createdAt: number;
  startedAt?: number;
  completedAt?: number;
  progress: number;
  completedUnits?: number;
  totalUnits?: number;
  estimatedRemainingMs?: number | null;
  stageLabel?: string;
  supportsPause?: boolean;
  supportsRetry?: boolean;
  supportsDetach?: boolean;
  resourceEstimate: ResourceEstimate;
  error?: SanitizedProcessingError;
  output?: TOutput;
  cancelReason?: string;
  cancelledAt?: number;
}

export interface BrowserCapabilitiesSnapshot {
  webWorker: boolean;
  wasm: boolean;
  offscreenCanvas: boolean;
  createImageBitmap: boolean;
  indexedDb: boolean;
  opfs: boolean;
  opfsWritable: boolean;
  fileSystemAccess: boolean;
  writableStream: boolean;
  transferableStream: boolean;
  webCrypto: boolean;
  webGl: boolean;
  webGl2: boolean;
  sharedArrayBuffer: boolean;
  crossOriginIsolated: boolean;
  storageEstimate: {
    supported: boolean;
    usageBytes?: number;
    quotaBytes?: number;
  };
  canvasEncoders: {
    jpg: boolean;
    png: boolean;
    webp: boolean;
    avif: boolean;
  };
  hardwareConcurrency?: number;
  deviceMemoryGb?: number;
  probedAt: number;
}

export interface ResourcePreferences {
  autoResourceManagement: boolean;
  lowMemoryMode: boolean;
  concurrencyLimit: number;
}

export interface ResourceAssessment {
  allowed: boolean;
  estimatedDecodeBytes: number;
  recommendedConcurrency: number;
  reason?: string;
  hint?: string;
}

export interface ProcessingDiagnosticsSnapshot {
  activeWorkers: number;
  queuedJobs: number;
  activeJobs: number;
  completedJobs: number;
  failedJobs: number;
  cancelledJobs: number;
  workerInitDurationMs: number | null;
  lastJobDurationMs: number | null;
  temporaryAssetCount: number;
  estimatedAssetBytes: number;
  activeWorkloads: ProcessingResourceClass[];
  recentErrors: SanitizedProcessingError[];
  lifecycle: {
    activeUrls: number;
    createdUrls: number;
    revokedUrls: number;
    activeBitmaps: number;
    activeTimers: number;
    activeObservers: number;
  };
  preferences: ResourcePreferences;
}
