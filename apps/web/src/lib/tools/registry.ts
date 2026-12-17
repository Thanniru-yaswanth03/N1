import { TOOLS } from '../tools-data';
import type {
  OperationAdapter,
  OperationDefinition,
  ProcessingRequirements,
  ToolCapability,
  ToolCategory,
  ToolInput,
  ToolOutput,
  ToolRegistryEntry,
} from '../../types/tool';

/**
 * Canonical route aliases resolving cleanly to canonical registered tool slugs.
 */
export const TOOL_ALIASES: Readonly<Record<string, string>> = {
  'qr-generator': 'qr-code-generator',
};

interface ToolSpecOverride {
  aliases?: string[];
  version?: string;
  capabilities?: ToolCapability[];
  acceptedInputs?: ToolInput[];
  supportedOutputs?: ToolOutput[];
  processing?: ProcessingRequirements;
  operations?: string[];
  supportsStateDuplication?: boolean;
}

const DEFAULT_LIGHT_PROCESSING: ProcessingRequirements = {
  executionLocation: 'main-thread-sync',
  cancellable: false,
  offlineEligible: true,
  networkRequired: false,
  browser: {},
  resource: {
    resourceClass: 'lightweight',
    estimatedRamMb: 4,
    concurrencyCap: 4,
    supportsLowMemoryMode: true,
  },
};

const SPEC_OVERRIDES: Record<string, ToolSpecOverride> = {
  'regex-tester': {
    capabilities: ['worker-offload', 'cancellation', 'clipboard-friendly', 'offline-capable'],
    processing: {
      executionLocation: 'web-worker',
      cancellable: true,
      offlineEligible: true,
      networkRequired: false,
      browser: { requiresWorker: true },
      resource: {
        resourceClass: 'cpu-intensive',
        estimatedRamMb: 16,
        concurrencyCap: 1,
        supportsLowMemoryMode: true,
      },
    },
    operations: ['dev.regex.match'],
  },
  'hash-generator': {
    capabilities: ['sync-inline', 'clipboard-friendly', 'offline-capable'],
    processing: {
      executionLocation: 'main-thread-async',
      cancellable: false,
      offlineEligible: true,
      networkRequired: false,
      browser: { requiresWebCrypto: true },
      resource: {
        resourceClass: 'lightweight',
        estimatedRamMb: 8,
        concurrencyCap: 2,
        supportsLowMemoryMode: true,
      },
    },
    operations: ['dev.hash.digest'],
  },
  'cron-parser': {
    capabilities: ['sync-inline', 'clipboard-friendly', 'offline-capable'],
    operations: ['dev.cron.evaluate'],
  },
  'markdown-formatter': {
    capabilities: ['sync-inline', 'clipboard-friendly', 'offline-capable'],
    acceptedInputs: [{ kind: 'text', mimeTypes: ['text/markdown', 'text/plain'] }],
    supportedOutputs: [{ kind: 'text', mimeType: 'text/html', copyable: true }],
    operations: ['text.markdown.sanitize'],
  },
  'image-converter': {
    capabilities: [
      'worker-offload',
      'batch-processing',
      'cancellation',
      'file-input',
      'file-export',
      'archive-export',
      'canvas-processing',
      'offline-capable',
    ],
    acceptedInputs: [
      {
        kind: 'files',
        accept: [
          '.heic',
          '.heif',
          '.jpg',
          '.jpeg',
          '.png',
          '.webp',
          '.bmp',
          '.avif',
          '.tif',
          '.tiff',
          '.gif',
          '.aae',
        ],
        maxFiles: 1000,
      },
    ],
    supportedOutputs: [
      { kind: 'blob', mimeTypes: ['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'image/bmp'], downloadable: true },
      { kind: 'archive', mimeType: 'application/zip', downloadable: true },
    ],
    processing: {
      executionLocation: 'hybrid-worker',
      cancellable: true,
      offlineEligible: true,
      networkRequired: false,
      browser: {
        requiresWorker: true,
        requiresWasm: true,
        requiresCanvas: true,
        requiresOffscreenCanvas: true,
        optionalOpfs: true,
      },
      resource: {
        resourceClass: 'media-intensive',
        estimatedRamMb: 256,
        concurrencyCap: 2,
        supportsLowMemoryMode: true,
      },
    },
    supportsStateDuplication: false,
    operations: ['image.batch.convert', 'image.thumbnail.generate', 'archive.zip.build'],
  },
  'jpg-to-pdf': {
    capabilities: ['file-input', 'file-export', 'canvas-processing', 'offline-capable'],
    acceptedInputs: [{ kind: 'files', accept: ['image/jpeg', 'image/png', 'image/webp'] }],
    supportedOutputs: [{ kind: 'blob', mimeTypes: ['application/pdf'], downloadable: true }],
    processing: {
      executionLocation: 'main-thread-async',
      cancellable: false,
      offlineEligible: true,
      networkRequired: false,
      browser: { requiresCanvas: true },
      resource: {
        resourceClass: 'memory-intensive',
        estimatedRamMb: 96,
        concurrencyCap: 1,
        supportsLowMemoryMode: true,
      },
    },
    supportsStateDuplication: false,
    operations: ['pdf.images.assemble'],
  },
  'qr-code-generator': {
    aliases: ['qr-generator'],
    capabilities: ['sync-inline', 'file-export', 'canvas-processing', 'clipboard-friendly', 'offline-capable'],
    acceptedInputs: [{ kind: 'text', maxCharacters: 2048 }],
    supportedOutputs: [{ kind: 'blob', mimeTypes: ['image/png', 'image/svg+xml'], downloadable: true }],
    processing: {
      executionLocation: 'main-thread-async',
      cancellable: false,
      offlineEligible: true,
      networkRequired: false,
      browser: { requiresCanvas: true },
      resource: {
        resourceClass: 'lightweight',
        estimatedRamMb: 12,
        concurrencyCap: 2,
        supportsLowMemoryMode: true,
      },
    },
    operations: ['image.qr.encode'],
  },
  'image-compressor': {
    capabilities: ['file-input', 'file-export', 'canvas-processing', 'offline-capable'],
    acceptedInputs: [{ kind: 'file', accept: ['image/*'] }],
    supportedOutputs: [{ kind: 'blob', mimeTypes: ['image/jpeg', 'image/webp'], downloadable: true }],
    processing: {
      executionLocation: 'main-thread-async',
      cancellable: false,
      offlineEligible: true,
      networkRequired: false,
      browser: { requiresCanvas: true },
      resource: {
        resourceClass: 'memory-intensive',
        estimatedRamMb: 48,
        concurrencyCap: 1,
        supportsLowMemoryMode: true,
      },
    },
    supportsStateDuplication: false,
    operations: ['image.single.compress'],
  },
  'image-resizer': {
    capabilities: ['file-input', 'file-export', 'canvas-processing', 'offline-capable'],
    acceptedInputs: [{ kind: 'file', accept: ['image/*'] }],
    supportedOutputs: [{ kind: 'blob', mimeTypes: ['image/png', 'image/jpeg'], downloadable: true }],
    processing: {
      executionLocation: 'main-thread-async',
      cancellable: false,
      offlineEligible: true,
      networkRequired: false,
      browser: { requiresCanvas: true },
      resource: {
        resourceClass: 'memory-intensive',
        estimatedRamMb: 48,
        concurrencyCap: 1,
        supportsLowMemoryMode: true,
      },
    },
    supportsStateDuplication: false,
    operations: ['image.single.resize'],
  },
  'jpg-to-png': {
    capabilities: ['file-input', 'file-export', 'canvas-processing', 'offline-capable'],
    acceptedInputs: [{ kind: 'file', accept: ['image/jpeg', 'image/*'] }],
    supportedOutputs: [{ kind: 'blob', mimeTypes: ['image/png'], downloadable: true }],
    processing: {
      executionLocation: 'main-thread-async',
      cancellable: false,
      offlineEligible: true,
      networkRequired: false,
      browser: { requiresCanvas: true },
      resource: {
        resourceClass: 'memory-intensive',
        estimatedRamMb: 48,
        concurrencyCap: 1,
        supportsLowMemoryMode: true,
      },
    },
    supportsStateDuplication: false,
    operations: ['image.single.to-png'],
  },
  'webp-converter': {
    capabilities: ['file-input', 'file-export', 'canvas-processing', 'offline-capable'],
    acceptedInputs: [{ kind: 'file', accept: ['image/*'] }],
    supportedOutputs: [{ kind: 'blob', mimeTypes: ['image/webp', 'image/png', 'image/jpeg'], downloadable: true }],
    processing: {
      executionLocation: 'main-thread-async',
      cancellable: false,
      offlineEligible: true,
      networkRequired: false,
      browser: { requiresCanvas: true },
      resource: {
        resourceClass: 'memory-intensive',
        estimatedRamMb: 48,
        concurrencyCap: 1,
        supportsLowMemoryMode: true,
      },
    },
    supportsStateDuplication: false,
    operations: ['image.single.webp'],
  },
  'image-metadata': {
    capabilities: ['file-input', 'offline-capable'],
    acceptedInputs: [{ kind: 'file', accept: ['image/*'] }],
    supportedOutputs: [{ kind: 'json', copyable: true }],
    processing: {
      executionLocation: 'main-thread-async',
      cancellable: false,
      offlineEligible: true,
      networkRequired: false,
      browser: {},
      resource: {
        resourceClass: 'lightweight',
        estimatedRamMb: 24,
        concurrencyCap: 2,
        supportsLowMemoryMode: true,
      },
    },
    operations: ['image.exif.inspect'],
  },
};

function defaultInputsForCategory(category: ToolCategory): ToolInput[] {
  if (category === 'calculator') return [{ kind: 'number' }];
  if (category === 'image') return [{ kind: 'file', accept: ['image/*'] }];
  return [{ kind: 'text' }];
}

function defaultOutputsForCategory(category: ToolCategory): ToolOutput[] {
  if (category === 'image') return [{ kind: 'blob', mimeTypes: ['image/png', 'image/jpeg'], downloadable: true }];
  return [{ kind: 'text', copyable: true }];
}

export const TOOL_REGISTRY: readonly ToolRegistryEntry[] = TOOLS.map(tool => {
  const override = SPEC_OVERRIDES[tool.slug] ?? {};
  return {
    ...tool,
    id: `n1.tool.${tool.slug}`,
    version: override.version ?? '2.0.0',
    aliases: override.aliases ?? [],
    capabilities: override.capabilities ?? ['sync-inline', 'clipboard-friendly', 'offline-capable'],
    acceptedInputs: override.acceptedInputs ?? defaultInputsForCategory(tool.category),
    supportedOutputs: override.supportedOutputs ?? defaultOutputsForCategory(tool.category),
    privacy: '100-percent-client-side',
    processing: override.processing ?? DEFAULT_LIGHT_PROCESSING,
    supportsStateDuplication: override.supportsStateDuplication ?? true,
    operations: override.operations ?? [`${tool.category}.${tool.slug.replace(/-/g, '.')}`],
  };
});

export const REGISTERED_OPERATION_IDS: ReadonlySet<string> = new Set(
  TOOL_REGISTRY.flatMap(entry => entry.operations)
);

export function resolveToolSlug(slug: string): string {
  return TOOL_ALIASES[slug] ?? slug;
}

export function getRegisteredTool(slug: string): ToolRegistryEntry | undefined {
  const canonical = resolveToolSlug(slug);
  return TOOL_REGISTRY.find(t => t.slug === canonical);
}

export function getRegisteredToolsByCategory(category: ToolCategory): ToolRegistryEntry[] {
  return TOOL_REGISTRY.filter(t => t.category === category);
}

export function searchRegisteredTools(query: string): ToolRegistryEntry[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...TOOL_REGISTRY];
  return TOOL_REGISTRY.filter(
    t =>
      t.title.toLowerCase().includes(q) ||
      t.shortDescription.toLowerCase().includes(q) ||
      t.slug.includes(q) ||
      t.aliases.some(a => a.includes(q)) ||
      t.tags.some(tag => tag.toLowerCase().includes(q))
  );
}

/**
 * Lightweight inline operation adapter builder for synchronous / trivial tools
 * (calculators, formatters, string transforms) without Worker overhead.
 */
export function createInlineOperationAdapter<TConfig, TInput, TOutput>(
  definition: OperationDefinition<TConfig, TInput, TOutput> & {
    executeInline: (input: TInput, config: TConfig) => Promise<TOutput> | TOutput;
  }
): OperationAdapter<TConfig, TInput, TOutput> {
  return {
    operation: definition,
    async run(input, config, ctx) {
      if (ctx.signal.aborted) {
        throw new Error('Operation cancelled before execution');
      }
      if (definition.validateConfig) {
        const validation = definition.validateConfig(config);
        if (!validation.valid) {
          throw new Error(validation.error || 'Invalid operation configuration');
        }
      }
      ctx.onProgress(15, 'running');
      const result = await definition.executeInline(input, config);
      if (ctx.signal.aborted) {
        throw new Error('Operation cancelled');
      }
      ctx.onProgress(100, 'completed');
      return result;
    },
  };
}

export interface RegistryValidationReport {
  valid: boolean;
  toolCount: number;
  operationCount: number;
  errors: string[];
}

export function validateToolRegistryConsistency(): RegistryValidationReport {
  const errors: string[] = [];
  const seenIds = new Set<string>();
  const seenSlugs = new Set<string>();

  for (const entry of TOOL_REGISTRY) {
    if (!entry.id || seenIds.has(entry.id)) {
      errors.push(`Duplicate or empty tool id: ${entry.id}`);
    }
    seenIds.add(entry.id);

    if (!entry.slug || seenSlugs.has(entry.slug)) {
      errors.push(`Duplicate or empty tool slug: ${entry.slug}`);
    }
    seenSlugs.add(entry.slug);

    if (entry.operations.length === 0) {
      errors.push(`Tool ${entry.slug} declares zero operations`);
    }
    if (entry.processing.networkRequired) {
      errors.push(`Client tool ${entry.slug} unexpectedly marked networkRequired`);
    }
  }

  for (const [alias, target] of Object.entries(TOOL_ALIASES)) {
    if (!seenSlugs.has(target)) {
      errors.push(`Alias "${alias}" points to missing tool "${target}"`);
    }
  }

  return {
    valid: errors.length === 0,
    toolCount: TOOL_REGISTRY.length,
    operationCount: REGISTERED_OPERATION_IDS.size,
    errors,
  };
}
