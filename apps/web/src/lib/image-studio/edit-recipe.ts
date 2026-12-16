import type {
  AdjustmentsConfiguration,
  CompressionConfiguration,
  CropConfiguration,
  EditOperation,
  EditRecipe,
  MetadataPolicy,
  RedactionConfiguration,
  ResizeConfiguration,
  WatermarkConfiguration,
} from './types';

export const MAX_RECIPE_HISTORY = 30;

export function createDefaultCropConfig(): CropConfiguration {
  return {
    enabled: false,
    x: 0,
    y: 0,
    width: 1,
    height: 1,
    aspectPreset: 'free',
    rotateDeg: 0,
    straightenDeg: 0,
    flipHorizontal: false,
    flipVertical: false,
    rotationFillColor: '#000000',
  };
}

export function createDefaultResizeConfig(): ResizeConfiguration {
  return {
    enabled: false,
    mode: 'original',
    width: 1920,
    height: 1080,
    percentage: 100,
    maxEdge: 1920,
    maintainAspectRatio: true,
    preventUpscaling: true,
    padToExactDimensions: false,
    padColor: '#000000',
    resampling: 'high',
  };
}

export function createDefaultAdjustmentsConfig(): AdjustmentsConfiguration {
  return {
    enabled: false,
    brightness: 0,
    contrast: 0,
    saturation: 0,
    exposure: 0,
    gamma: 1,
    warmth: 0,
    vibrance: 0,
    highlights: 0,
    shadows: 0,
    sharpen: 0,
    blur: 0,
    grayscale: false,
    sepia: false,
    invert: false,
  };
}

export function createDefaultCompressionConfig(): CompressionConfiguration {
  return {
    format: 'webp',
    quality: 88,
    losslessPngOrBmp: false,
    targetSizeEnabled: false,
    targetSizeKb: 250,
    allowResizeFallbackForTarget: false,
    matteBackground: '#FFFFFF',
  };
}

export function createDefaultWatermarkConfig(): WatermarkConfiguration {
  return {
    enabled: false,
    kind: 'text',
    text: 'N1 Local Studio',
    fontFamily: 'sans-serif',
    fontSizePct: 3.5,
    color: '#FFFFFF',
    opacity: 0.7,
    rotationDeg: 0,
    position: 'bottom-right',
    customX: 0.5,
    customY: 0.5,
    marginPct: 4,
    shadow: true,
    outline: false,
    imageScalePct: 18,
    tileSpacingPct: 32,
  };
}

export function createDefaultRedactionConfig(): RedactionConfiguration {
  return {
    enabled: false,
    regions: [],
  };
}

export function createDefaultMetadataPolicy(): MetadataPolicy {
  return {
    mode: 'strip-location',
    stripGps: true,
    stripCameraDetails: false,
    stripTimestamps: false,
    stripAuthorAndSoftware: false,
    stripEmbeddedThumbnail: true,
    preserveIccProfileHint: true,
    flattenedPrivacyLock: false,
  };
}

export function createDefaultEditRecipe(): EditRecipe {
  return {
    version: 1,
    crop: createDefaultCropConfig(),
    resize: createDefaultResizeConfig(),
    adjustments: createDefaultAdjustmentsConfig(),
    compression: createDefaultCompressionConfig(),
    watermark: createDefaultWatermarkConfig(),
    redaction: createDefaultRedactionConfig(),
    metadataPolicy: createDefaultMetadataPolicy(),
  };
}

export function cloneEditRecipe(recipe: EditRecipe): EditRecipe {
  return {
    version: 1,
    crop: { ...recipe.crop },
    resize: { ...recipe.resize },
    adjustments: { ...recipe.adjustments },
    compression: { ...recipe.compression },
    watermark: { ...recipe.watermark },
    redaction: {
      enabled: recipe.redaction.enabled,
      regions: recipe.redaction.regions.map(r => ({ ...r })),
    },
    metadataPolicy: { ...recipe.metadataPolicy },
  };
}

/**
 * Canonical deterministic operation pipeline order executed identically
 * during Stage Preview and Full-Resolution Export:
 * 1. EXIF Orientation Normalize (implicit decoder guarantee)
 * 2. Crop, Rotate, Straighten & Flip (crop-transform)
 * 3. Resize & Resampling (resize)
 * 4. Pixel Adjustments & Filters (adjust)
 * 5. Permanent Redaction Masks burned into pixels (redact)
 * 6. Watermarks (watermark)
 * 7. Compression / Encoding (compress)
 * 8. Metadata Policy Application & Verification (metadata)
 */
export function buildCanonicalOperationPipeline(recipe: EditRecipe): EditOperation[] {
  const hasCropOrTransform =
    recipe.crop.enabled ||
    recipe.crop.rotateDeg !== 0 ||
    recipe.crop.straightenDeg !== 0 ||
    recipe.crop.flipHorizontal ||
    recipe.crop.flipVertical;

  return [
    { id: 'op-crop-transform', kind: 'crop-transform', enabled: hasCropOrTransform, order: 1 },
    {
      id: 'op-resize',
      kind: 'resize',
      enabled: recipe.resize.enabled && recipe.resize.mode !== 'original',
      order: 2,
    },
    { id: 'op-adjust', kind: 'adjust', enabled: isAdjustmentActive(recipe.adjustments), order: 3 },
    {
      id: 'op-redact',
      kind: 'redact',
      enabled: recipe.redaction.enabled && recipe.redaction.regions.length > 0,
      order: 4,
    },
    { id: 'op-watermark', kind: 'watermark', enabled: recipe.watermark.enabled, order: 5 },
    { id: 'op-compress', kind: 'compress', enabled: true, order: 6 },
    { id: 'op-metadata', kind: 'metadata', enabled: true, order: 7 },
  ];
}

export function isAdjustmentActive(adj: AdjustmentsConfiguration): boolean {
  if (!adj.enabled) return false;
  return (
    adj.brightness !== 0 ||
    adj.contrast !== 0 ||
    adj.saturation !== 0 ||
    adj.exposure !== 0 ||
    Math.abs(adj.gamma - 1) > 0.01 ||
    adj.warmth !== 0 ||
    adj.vibrance !== 0 ||
    adj.highlights !== 0 ||
    adj.shadows !== 0 ||
    adj.sharpen > 0 ||
    adj.blur > 0 ||
    adj.grayscale ||
    adj.sepia ||
    adj.invert
  );
}

export function hasNonDefaultEdits(recipe: EditRecipe): boolean {
  const ops = buildCanonicalOperationPipeline(recipe);
  return ops.some(op => op.order <= 5 && op.enabled);
}

export class EditHistoryStack {
  private past: EditRecipe[] = [];
  private present: EditRecipe;
  private future: EditRecipe[] = [];

  constructor(initial?: EditRecipe) {
    this.present = initial ? cloneEditRecipe(initial) : createDefaultEditRecipe();
  }

  current(): EditRecipe {
    return this.present;
  }

  canUndo(): boolean {
    return this.past.length > 0;
  }

  canRedo(): boolean {
    return this.future.length > 0;
  }

  historyDepth(): { undo: number; redo: number } {
    return { undo: this.past.length, redo: this.future.length };
  }

  push(next: EditRecipe): EditRecipe {
    this.past.push(cloneEditRecipe(this.present));
    if (this.past.length > MAX_RECIPE_HISTORY) {
      this.past.shift();
    }
    this.present = cloneEditRecipe(next);
    this.future = [];
    return this.present;
  }

  undo(): EditRecipe | null {
    const prev = this.past.pop();
    if (!prev) return null;
    this.future.push(cloneEditRecipe(this.present));
    this.present = prev;
    return this.present;
  }

  redo(): EditRecipe | null {
    const next = this.future.pop();
    if (!next) return null;
    this.past.push(cloneEditRecipe(this.present));
    this.present = next;
    return this.present;
  }

  resetAll(): EditRecipe {
    return this.push(createDefaultEditRecipe());
  }
}
