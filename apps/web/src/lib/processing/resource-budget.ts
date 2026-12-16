import type {
  BrowserCapabilitiesSnapshot,
  ProcessingResourceClass,
  ResourceAssessment,
  ResourcePreferences,
} from './types';

export const RESOURCE_BUDGET_DEFAULTS = {
  /** Conservative pixel ceiling per image (~100 MP = ~400 MB RGBA buffer) to avoid instant tab OOM */
  MAX_DECODED_PIXELS_PER_IMAGE: 100_000_000,
  /** Maximum recommended dimension edge for Canvas transforms in browsers */
  MAX_CANVAS_EDGE: 16_384,
  /** Default conservative concurrent workers (leaves headroom for UI + WebGL + WS) */
  MAX_CONCURRENCY_CEILING: 3,
  /** Estimated RGBA decode budget per concurrent worker before throttled */
  DEFAULT_LOW_MEM_BATCH_PIXEL_CAP: 120_000_000,
} as const;

export function estimateDecodedRgbaBytes(width: number, height: number): number {
  const safeW = Math.max(1, Math.min(100_000, Math.round(width)));
  const safeH = Math.max(1, Math.min(100_000, Math.round(height)));
  return safeW * safeH * 4;
}

export function computeRecommendedConcurrency(
  caps: Pick<BrowserCapabilitiesSnapshot, 'hardwareConcurrency' | 'deviceMemoryGb'> | null,
  prefs: Pick<ResourcePreferences, 'autoResourceManagement' | 'lowMemoryMode' | 'concurrencyLimit'>
): number {
  if (prefs.lowMemoryMode) {
    return 1;
  }

  const cores = caps?.hardwareConcurrency ?? 4;
  const memGb = caps?.deviceMemoryGb;

  // Treat incomplete Safari hints conservatively (never saturate every thread)
  let adaptiveCap = cores >= 8 ? 3 : cores >= 4 ? 2 : 1;
  if (typeof memGb === 'number' && memGb <= 4) {
    adaptiveCap = 1;
  } else if (typeof memGb === 'number' && memGb <= 8) {
    adaptiveCap = Math.min(adaptiveCap, 2);
  }

  if (!prefs.autoResourceManagement && prefs.concurrencyLimit > 0) {
    return Math.max(1, Math.min(RESOURCE_BUDGET_DEFAULTS.MAX_CONCURRENCY_CEILING + 1, prefs.concurrencyLimit));
  }

  return Math.max(1, Math.min(RESOURCE_BUDGET_DEFAULTS.MAX_CONCURRENCY_CEILING, adaptiveCap));
}

export function assessImageWorkload(params: {
  width?: number;
  height?: number;
  fileSizeBytes: number;
  lowMemoryMode: boolean;
  capabilities?: Pick<BrowserCapabilitiesSnapshot, 'hardwareConcurrency' | 'deviceMemoryGb'> | null;
}): ResourceAssessment {
  const { width, height, fileSizeBytes, lowMemoryMode, capabilities = null } = params;
  const concurrency = computeRecommendedConcurrency(capabilities, {
    autoResourceManagement: true,
    lowMemoryMode,
    concurrencyLimit: 2,
  });

  if (width && height) {
    if (
      width > RESOURCE_BUDGET_DEFAULTS.MAX_CANVAS_EDGE ||
      height > RESOURCE_BUDGET_DEFAULTS.MAX_CANVAS_EDGE
    ) {
      return {
        allowed: false,
        estimatedDecodeBytes: estimateDecodedRgbaBytes(width, height),
        recommendedConcurrency: concurrency,
        reason: `Image edge (${width}×${height}) exceeds browser canvas safety limit (${RESOURCE_BUDGET_DEFAULTS.MAX_CANVAS_EDGE}px).`,
        hint: 'Enable resizing or downscale the source image before processing.',
      };
    }

    const totalPixels = width * height;
    const decodeBytes = estimateDecodedRgbaBytes(width, height);
    if (totalPixels > RESOURCE_BUDGET_DEFAULTS.MAX_DECODED_PIXELS_PER_IMAGE) {
      return {
        allowed: false,
        estimatedDecodeBytes: decodeBytes,
        recommendedConcurrency: concurrency,
        reason: `Decoded pixel footprint (${(totalPixels / 1_000_000).toFixed(1)} MP ≈ ${Math.round(decodeBytes / 1024 / 1024)} MB RGBA) exceeds safe memory ceiling.`,
        hint: 'Reduce batch dimensions or process a smaller subset cleanly.',
      };
    }

    return {
      allowed: true,
      estimatedDecodeBytes: decodeBytes,
      recommendedConcurrency: decodeBytes > 64 * 1024 * 1024 ? 1 : concurrency,
    };
  }

  // Fallback estimate when compressed dimensions aren't decoded yet
  const heuristicBytes = Math.min(256 * 1024 * 1024, Math.max(4 * 1024 * 1024, fileSizeBytes * 8));
  return {
    allowed: fileSizeBytes <= 150 * 1024 * 1024,
    estimatedDecodeBytes: heuristicBytes,
    recommendedConcurrency: heuristicBytes > 64 * 1024 * 1024 ? 1 : concurrency,
    reason:
      fileSizeBytes > 150 * 1024 * 1024
        ? 'Input image exceeds 150 MB single-file browser processing safety cap.'
        : undefined,
    hint:
      fileSizeBytes > 150 * 1024 * 1024
        ? 'Use smaller files or desktop native utilities for >150 MB raw assets.'
        : undefined,
  };
}

export function getResourceClassLimit(
  resourceClass: ProcessingResourceClass,
  globalConcurrency: number,
  lowMemoryMode: boolean
): number {
  if (resourceClass === 'lightweight') {
    return 4;
  }
  if (lowMemoryMode || resourceClass === 'memory-intensive' || resourceClass === 'media-intensive') {
    return 1;
  }
  return Math.max(1, Math.min(2, globalConcurrency));
}
