export type ToolCategory = 'developer' | 'text' | 'calculator' | 'image';

export type ToolCapability =
  | 'sync-inline'
  | 'worker-offload'
  | 'batch-processing'
  | 'cancellation'
  | 'file-input'
  | 'file-export'
  | 'archive-export'
  | 'canvas-processing'
  | 'clipboard-friendly'
  | 'offline-capable';

export type ExecutionLocation = 'main-thread-sync' | 'main-thread-async' | 'web-worker' | 'hybrid-worker';

export type ResourceClass =
  | 'lightweight'
  | 'cpu-intensive'
  | 'memory-intensive'
  | 'media-intensive'
  | 'network-dependent';

export type PrivacyClassification =
  | '100-percent-client-side'
  | 'client-side-with-optional-download';

export type ToolInput =
  | { kind: 'text'; mimeTypes?: string[]; maxCharacters?: number; label?: string }
  | { kind: 'json'; maxCharacters?: number; label?: string }
  | { kind: 'number'; unit?: string; label?: string }
  | { kind: 'file'; accept: string[]; maxBytes?: number; label?: string }
  | { kind: 'files'; accept: string[]; maxFiles?: number; maxTotalBytes?: number; label?: string };

export type ToolOutput =
  | { kind: 'text'; mimeType?: string; copyable?: boolean; label?: string }
  | { kind: 'json'; copyable?: boolean; label?: string }
  | { kind: 'blob'; mimeTypes: string[]; downloadable?: boolean; label?: string }
  | { kind: 'archive'; mimeType: 'application/zip'; downloadable?: boolean; label?: string };

export interface BrowserRequirements {
  requiresWorker?: boolean;
  requiresWasm?: boolean;
  requiresCanvas?: boolean;
  requiresOffscreenCanvas?: boolean;
  requiresWebCrypto?: boolean;
  optionalOpfs?: boolean;
}

export interface ResourceEstimate {
  resourceClass: ResourceClass;
  estimatedRamMb: number;
  concurrencyCap: number;
  supportsLowMemoryMode: boolean;
}

export interface ProcessingRequirements {
  executionLocation: ExecutionLocation;
  cancellable: boolean;
  offlineEligible: boolean;
  networkRequired: boolean;
  browser: BrowserRequirements;
  resource: ResourceEstimate;
}

export interface ToolError {
  code:
    | 'INVALID_INPUT'
    | 'CAPABILITY_MISSING'
    | 'MEMORY_BUDGET_EXCEEDED'
    | 'CANCELLED'
    | 'TIMEOUT'
    | 'DECODE_FAILED'
    | 'ENCODE_FAILED'
    | 'CHUNK_LOAD_FAILED'
    | 'INTERNAL_ERROR';
  message: string;
  recoverable: boolean;
  hint?: string;
}

export interface OperationDefinition<TConfig = Record<string, unknown>, TInput = unknown, TOutput = unknown> {
  id: string;
  toolSlug: string;
  version: string;
  title: string;
  resourceClass: ResourceClass;
  cancellable: boolean;
  supportsBatch: boolean;
  supportsPause?: boolean;
  supportsRetry?: boolean;
  supportsDetach?: boolean;
  validateConfig?: (config: TConfig) => { valid: boolean; error?: string };
  executeInline?: (input: TInput, config: TConfig) => Promise<TOutput> | TOutput;
}

export interface OperationExecutionContext {
  signal: AbortSignal;
  lowMemoryMode: boolean;
  waitIfPaused?: () => Promise<void>;
  onProgress: (
    progress: number,
    stage?: string,
    units?: { completedUnits?: number; totalUnits?: number }
  ) => void;
}

export interface OperationAdapter<TConfig = Record<string, unknown>, TInput = unknown, TOutput = unknown> {
  operation: OperationDefinition<TConfig, TInput, TOutput>;
  run: (
    input: TInput,
    config: TConfig,
    ctx: OperationExecutionContext
  ) => Promise<TOutput>;
}

export interface ToolDefinition {
  slug: string;
  title: string;
  shortDescription: string;
  description: string;
  category: ToolCategory;
  tags: string[];
  badge?: 'Popular' | 'New' | 'Client-Side';
  icon: string;
}

export interface ToolRegistryEntry extends ToolDefinition {
  id: string;
  version: string;
  aliases: string[];
  capabilities: ToolCapability[];
  acceptedInputs: ToolInput[];
  supportedOutputs: ToolOutput[];
  privacy: PrivacyClassification;
  processing: ProcessingRequirements;
  supportsStateDuplication?: boolean;
  operations: string[];
}

export interface CategoryInfo {
  id: ToolCategory;
  name: string;
  description: string;
  icon: string;
  color: string;
}
