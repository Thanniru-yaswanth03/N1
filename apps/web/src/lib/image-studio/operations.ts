import type { OperationAdapter } from '../../types/tool';
import { processingEngine } from '../processing/engine';
import { ProcessingException } from '../processing/errors';
import { assessImageWorkload } from '../processing/resource-budget';
import { getCachedCapabilities } from '../processing/capability-detector';
import { sharedAssetStore } from '../processing/asset-store';
import { processImageWithRecipe, createWorkingCanvas, decodeStudioSourceToBitmap, getWorking2DContext, releaseWorkingCanvas } from './render-pipeline';
import { compressToTargetSize, type TargetSizeCompressionOutcome } from './compression';
import { computeAssetHashes, groupExactAndSimilarAssets } from './duplicate-detection';
import { extractDominantPaletteFromRgba } from './color-palette';
import { renderCollageImage } from './collage';
import { buildStudioZipArchives } from './export';
import type { AaeParsedData } from '../image-converter/types';
import type {
  CollageLayoutConfig,
  ColorSwatchResult,
  DuplicateGroupResult,
  EditRecipe,
  ExportConfiguration,
  ImageAsset,
  ImageFormat,
  ImageProcessingResult,
  SimilarityGroupResult,
} from './types';

export interface StudioProcessInput {
  assetId: string;
  file: Blob;
  originalName: string;
  sourceFormat: ImageFormat;
  isAnimated?: boolean;
  knownDimensions?: { width: number; height: number };
  recipe: EditRecipe;
  aaeData?: AaeParsedData | null;
  applyExperimentalAae?: boolean;
  nativeHeicSupported?: boolean;
  watermarkBlob?: Blob | null;
}

export interface StudioPaletteInput {
  blob: Blob;
  format: ImageFormat;
  colorCount: number;
  nativeHeicSupported?: boolean;
}

export interface StudioDuplicatesInput {
  items: Array<{ asset: ImageAsset; blob: Blob }>;
  similarityThresholdPct: number;
}

export interface StudioCollageInput {
  items: Array<{ id: string; blob: Blob; format: ImageFormat }>;
  config: CollageLayoutConfig;
  nativeHeicSupported?: boolean;
}

export interface StudioExportZipInput {
  assets: ImageAsset[];
  sessionId: string;
  exportConfig: ExportConfiguration;
  splitThresholdBytes?: number;
}

export const IMAGE_STUDIO_OPERATION_CATALOG = [
  { id: 'studio.image.process', title: 'Process & Edit Image (Non-Destructive Recipe)', resourceClass: 'media-intensive' },
  { id: 'studio.image.compress', title: 'Compress Image (Target Quality / KB)', resourceClass: 'media-intensive' },
  { id: 'studio.image.redact', title: 'Flatten & Burn Permanent Redaction', resourceClass: 'media-intensive' },
  { id: 'studio.image.watermark', title: 'Render Text / Image Watermarks', resourceClass: 'media-intensive' },
  { id: 'studio.image.palette', title: 'Extract Dominant Color Palette', resourceClass: 'cpu-intensive' },
  { id: 'studio.image.duplicates', title: 'Scan Exact SHA-256 & Similar dHash Duplicates', resourceClass: 'cpu-intensive' },
  { id: 'studio.image.collage', title: 'Build Raster Multi-Image Collage', resourceClass: 'media-intensive' },
  { id: 'studio.image.export-zip', title: 'Build Studio ZIP Export Archive', resourceClass: 'memory-intensive' },
] as const;

let studioAdaptersRegistered = false;

export const studioProcessAdapter: OperationAdapter<
  Record<string, never>,
  StudioProcessInput,
  ImageProcessingResult
> = {
  operation: {
    id: 'studio.image.process',
    toolSlug: 'image-converter',
    version: '2.0.0',
    title: 'Image Studio Render & Export',
    resourceClass: 'media-intensive',
    cancellable: true,
    supportsBatch: true,
    supportsRetry: true,
    supportsDetach: true,
  },
  async run(input, _cfg, ctx) {
    const budget = assessImageWorkload({
      width: input.knownDimensions?.width,
      height: input.knownDimensions?.height,
      fileSizeBytes: input.file.size,
      lowMemoryMode: ctx.lowMemoryMode,
      capabilities: getCachedCapabilities(),
    });
    if (!budget.allowed) {
      throw new ProcessingException(
        'RESOURCE_BUDGET_EXCEEDED',
        budget.reason || 'Image exceeds browser safety memory cap.',
        { recoverable: false, hint: budget.hint }
      );
    }

    ctx.onProgress(15, 'decoding');
    if (ctx.signal.aborted) throw new Error('Operation cancelled.');

    const res = input.recipe.compression.targetSizeEnabled
      ? (
          await compressToTargetSize({
            assetId: input.assetId,
            file: input.file,
            originalName: input.originalName,
            sourceFormat: input.sourceFormat,
            recipe: input.recipe,
            aaeData: input.aaeData,
            applyExperimentalAae: input.applyExperimentalAae,
            nativeHeicSupported: input.nativeHeicSupported,
            watermarkBlob: input.watermarkBlob,
            signal: ctx.signal,
          })
        ).result
      : await processImageWithRecipe({
          assetId: input.assetId,
          file: input.file,
          originalName: input.originalName,
          sourceFormat: input.sourceFormat,
          isAnimated: input.isAnimated,
          recipe: input.recipe,
          aaeData: input.aaeData,
          applyExperimentalAae: input.applyExperimentalAae,
          nativeHeicSupported: input.nativeHeicSupported,
          watermarkBlob: input.watermarkBlob,
        });

    ctx.onProgress(95, 'verifying');
    if (res.outputBlob) {
      const ref = await sharedAssetStore.acquireFromBlob({
        blob: res.outputBlob,
        filename: res.outputName,
        mimeType: res.outputMime,
        ownerId: 'image-studio',
        sessionId: `studio_out_${Date.now().toString(36)}`,
        retention: 'temporary',
      });
      res.outputAssetId = ref.id;
    }
    ctx.onProgress(100, 'done');
    return res;
  },
};

export const studioCompressAdapter: OperationAdapter<
  Record<string, never>,
  StudioProcessInput,
  TargetSizeCompressionOutcome
> = {
  operation: {
    id: 'studio.image.compress',
    toolSlug: 'image-compressor',
    version: '2.0.0',
    title: 'Bounded Compression Studio',
    resourceClass: 'media-intensive',
    cancellable: true,
    supportsBatch: true,
    supportsRetry: true,
    supportsDetach: true,
  },
  async run(input, _cfg, ctx) {
    ctx.onProgress(15, 'optimizing');
    const out = await compressToTargetSize({
      assetId: input.assetId,
      file: input.file,
      originalName: input.originalName,
      sourceFormat: input.sourceFormat,
      recipe: input.recipe,
      aaeData: input.aaeData,
      applyExperimentalAae: input.applyExperimentalAae,
      nativeHeicSupported: input.nativeHeicSupported,
      watermarkBlob: input.watermarkBlob,
      signal: ctx.signal,
    });
    if (out.result.outputBlob) {
      const ref = await sharedAssetStore.acquireFromBlob({
        blob: out.result.outputBlob,
        filename: out.result.outputName,
        mimeType: out.result.outputMime,
        ownerId: 'image-studio',
        sessionId: `studio_comp_${Date.now().toString(36)}`,
        retention: 'temporary',
      });
      out.result.outputAssetId = ref.id;
    }
    ctx.onProgress(100, 'done');
    return out;
  },
};

export const studioRedactAdapter: OperationAdapter<
  Record<string, never>,
  StudioProcessInput,
  ImageProcessingResult
> = {
  operation: {
    id: 'studio.image.redact',
    toolSlug: 'image-converter',
    version: '2.0.0',
    title: 'Flattened Permanent Redaction',
    resourceClass: 'media-intensive',
    cancellable: true,
    supportsBatch: true,
    supportsRetry: true,
  },
  async run(input, _cfg, ctx) {
    ctx.onProgress(20, 'flattening');
    const res = await processImageWithRecipe({
      assetId: input.assetId,
      file: input.file,
      originalName: input.originalName,
      sourceFormat: input.sourceFormat,
      isAnimated: input.isAnimated,
      recipe: {
        ...input.recipe,
        redaction: { ...input.recipe.redaction, enabled: true },
        metadataPolicy: {
          ...input.recipe.metadataPolicy,
          mode: 'strip-all',
          stripGps: true,
          stripEmbeddedThumbnail: true,
          flattenedPrivacyLock: true,
        },
      },
      nativeHeicSupported: input.nativeHeicSupported,
    });
    if (res.outputBlob) {
      const ref = await sharedAssetStore.acquireFromBlob({
        blob: res.outputBlob,
        filename: res.outputName,
        mimeType: res.outputMime,
        ownerId: 'image-studio',
        sessionId: `studio_red_${Date.now().toString(36)}`,
        retention: 'temporary',
      });
      res.outputAssetId = ref.id;
    }
    ctx.onProgress(100, 'verified');
    return res;
  },
};

export const studioPaletteAdapter: OperationAdapter<
  Record<string, never>,
  StudioPaletteInput,
  ColorSwatchResult[]
> = {
  operation: {
    id: 'studio.image.palette',
    toolSlug: 'image-metadata',
    version: '2.0.0',
    title: 'Local Dominant Palette Extraction',
    resourceClass: 'cpu-intensive',
    cancellable: true,
    supportsBatch: false,
  },
  async run(input, _cfg, ctx) {
    ctx.onProgress(20, 'sampling');
    const decoded = await decodeStudioSourceToBitmap({
      blob: input.blob,
      format: input.format,
      nativeHeicSupported: input.nativeHeicSupported,
    });
    const maxEdge = 160;
    const scale = Math.min(1, maxEdge / Math.max(decoded.width, decoded.height));
    const sw = Math.max(1, Math.round(decoded.width * scale));
    const sh = Math.max(1, Math.round(decoded.height * scale));
    const c = createWorkingCanvas(sw, sh);
    try {
      const c2d = getWorking2DContext(c);
      c2d.drawImage(decoded.bitmap, 0, 0, sw, sh);
      const rgba = c2d.getImageData(0, 0, sw, sh).data;
      const swatches = extractDominantPaletteFromRgba(rgba, input.colorCount);
      ctx.onProgress(100, 'done');
      return swatches;
    } finally {
      decoded.bitmap.close();
      releaseWorkingCanvas(c);
    }
  },
};

export const studioDuplicatesAdapter: OperationAdapter<
  Record<string, never>,
  StudioDuplicatesInput,
  {
    hashes: Record<string, { sha256: string; pHashHex: string | null }>;
    exactGroups: DuplicateGroupResult[];
    similarityGroups: SimilarityGroupResult[];
  }
> = {
  operation: {
    id: 'studio.image.duplicates',
    toolSlug: 'image-converter',
    version: '2.0.0',
    title: 'Exact SHA-256 & Similarity Analysis',
    resourceClass: 'cpu-intensive',
    cancellable: true,
    supportsBatch: true,
  },
  async run(input, _cfg, ctx) {
    const hashes: Record<string, { sha256: string; pHashHex: string | null }> = {};
    const enriched: ImageAsset[] = [];

    for (let i = 0; i < input.items.length; i++) {
      if (ctx.signal.aborted) throw new Error('Duplicate scan cancelled.');
      const item = input.items[i]!;
      const h = await computeAssetHashes({
        asset: item.asset,
        blob: item.blob,
        signal: ctx.signal,
      });
      hashes[item.asset.id] = h;
      enriched.push({
        ...item.asset,
        sha256: h.sha256,
        pHashHex: h.pHashHex ?? undefined,
      });
      ctx.onProgress(Math.round(((i + 1) / input.items.length) * 95), `Analyzed ${i + 1}/${input.items.length}`);
    }

    const groups = groupExactAndSimilarAssets(enriched, input.similarityThresholdPct);
    ctx.onProgress(100, 'done');
    return {
      hashes,
      ...groups,
    };
  },
};

export const studioCollageAdapter: OperationAdapter<
  Record<string, never>,
  StudioCollageInput,
  { blob: Blob; assetId: string; width: number; height: number; signatureHex: string }
> = {
  operation: {
    id: 'studio.image.collage',
    toolSlug: 'image-converter',
    version: '2.0.0',
    title: 'Local Raster Collage Builder',
    resourceClass: 'media-intensive',
    cancellable: true,
    supportsBatch: true,
    supportsRetry: true,
  },
  async run(input, _cfg, ctx) {
    ctx.onProgress(20, 'composing');
    const out = await renderCollageImage({
      items: input.items,
      config: input.config,
      nativeHeicSupported: input.nativeHeicSupported,
    });
    const ref = await sharedAssetStore.acquireFromBlob({
      blob: out.blob,
      filename: `n1_collage_${out.width}x${out.height}.${input.config.outputFormat}`,
      mimeType: out.blob.type,
      ownerId: 'image-studio',
      sessionId: `studio_col_${Date.now().toString(36)}`,
      retention: 'temporary',
    });
    ctx.onProgress(100, 'done');
    return { ...out, assetId: ref.id };
  },
};

export const studioExportZipAdapter: OperationAdapter<
  Record<string, never>,
  StudioExportZipInput,
  Array<{ filename: string; blob: Blob; fileCount: number }>
> = {
  operation: {
    id: 'studio.image.export-zip',
    toolSlug: 'image-converter',
    version: '2.0.0',
    title: 'Image Studio Batch ZIP Export',
    resourceClass: 'memory-intensive',
    cancellable: true,
    supportsBatch: true,
    supportsRetry: true,
    supportsDetach: true,
  },
  async run(input, _cfg, ctx) {
    ctx.onProgress(10, 'archiving');
    return await buildStudioZipArchives({
      assets: input.assets,
      sessionId: input.sessionId,
      exportConfig: input.exportConfig,
      splitThresholdBytes: input.splitThresholdBytes,
      signal: ctx.signal,
      onProgress: (cur, tot) => {
        ctx.onProgress(Math.min(99, Math.round((cur / Math.max(1, tot)) * 95)), 'zipping');
      },
    });
  },
};

export function registerImageStudioOperations(): void {
  if (studioAdaptersRegistered) return;
  studioAdaptersRegistered = true;
  processingEngine.registerAdapter(studioProcessAdapter);
  processingEngine.registerAdapter(studioCompressAdapter);
  processingEngine.registerAdapter(studioRedactAdapter);
  processingEngine.registerAdapter(studioPaletteAdapter);
  processingEngine.registerAdapter(studioDuplicatesAdapter);
  processingEngine.registerAdapter(studioCollageAdapter);
  processingEngine.registerAdapter(studioExportZipAdapter);
}
