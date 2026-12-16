'use client';

import { useSyncExternalStore } from 'react';
import { acquireHeavyWorkload } from '../graphics/workload-coordinator';
import { resolveAaeMatches } from '../image-converter/aae-matcher';
import { parseAaeBuffer } from '../image-converter/aae-parser';
import { detectFileFormat } from '../image-converter/format-detector';
import type { QueueItem } from '../image-converter/types';
import { inspectDeepImageMetadata } from './metadata';
import { sharedAssetStore } from '../processing/asset-store';
import { processingEngine } from '../processing/engine';
import { resourceLifecycle } from '../processing/lifecycle';
import { assessImageWorkload } from '../processing/resource-budget';
import { probeCodecCapabilityMatrix } from './codec-registry';
import { cloneEditRecipe, EditHistoryStack } from './edit-recipe';
import { registerImageStudioOperations } from './operations';
import { computeAssetHashes, groupExactAndSimilarAssets } from './duplicate-detection';
import type {
  BatchConfiguration,
  CodecCapabilityMatrix,
  CollageLayoutConfig,
  ColorSwatchResult,
  DuplicateGroupResult,
  EditRecipe,
  ExportConfiguration,
  ImageAsset,
  ImageDimensions,
  ImageFormat,
  SimilarityGroupResult,
  StudioModeId,
} from './types';

export interface StudioSessionSnapshot {
  sessionId: string;
  mode: StudioModeId;
  assets: ImageAsset[];
  activeAssetId: string | null;
  recipe: EditRecipe;
  canUndo: boolean;
  canRedo: boolean;
  undoCount: number;
  redoCount: number;
  batchConfig: BatchConfiguration;
  exportConfig: ExportConfiguration;
  collageConfig: CollageLayoutConfig;
  capabilities: CodecCapabilityMatrix | null;
  isBatchRunning: boolean;
  batchCompletedCount: number;
  batchTotalCount: number;
  batchErrorCount: number;
  exactDuplicateGroups: DuplicateGroupResult[];
  similarityGroups: SimilarityGroupResult[];
  similarityThresholdPct: number;
  paletteSwatches: ColorSwatchResult[];
  collageResultUrl: string | null;
  collageResultDims: ImageDimensions | null;
  lastZipCount: number;
  lastError: string | null;
}

const DEFAULT_BATCH_CONFIG: BatchConfiguration = {
  concurrency: 1,
  lowMemoryMode: true,
  skipExactDuplicates: false,
  applyExperimentalAae: false,
  continueOnError: true,
};

const DEFAULT_EXPORT_CONFIG: ExportConfiguration = {
  prefix: '',
  suffix: '_n1',
  preserveOriginalFilename: true,
  addSequentialNumbers: false,
  preserveFolderStructure: true,
  collisionPolicy: 'auto-rename',
  includeManifest: true,
  includeSensitiveMetadataInReport: false,
};

const DEFAULT_COLLAGE_CONFIG: CollageLayoutConfig = {
  mode: '2-up-horizontal',
  rows: 2,
  columns: 2,
  width: 1600,
  height: 1000,
  paddingPx: 24,
  spacingPx: 16,
  backgroundColor: '#0F172A',
  fitMode: 'cover',
  outputFormat: 'png',
  quality: 92,
};

const MAX_STUDIO_QUEUE = 600;
const MAX_CACHED_THUMBNAILS = 96; // > VIRTUAL_WINDOW (60) so active filmstrip rows never revoke mid-render

async function probeImageDimensionsSafe(
  file: Blob,
  format: ImageFormat | 'aae' | 'unknown'
): Promise<ImageDimensions | undefined> {
  if (format === 'aae' || format === 'unknown' || typeof createImageBitmap === 'undefined') {
    return undefined;
  }
  if (format === 'png') {
    const head = new Uint8Array(await file.slice(0, 24).arrayBuffer());
    if (head.length >= 24 && head[0] === 0x89 && head[1] === 0x50) {
      const view = new DataView(head.buffer);
      return { width: view.getUint32(16, false), height: view.getUint32(20, false) };
    }
  }
  if (format === 'svg') return undefined;
  try {
    const bmp = await createImageBitmap(file);
    const dims = { width: bmp.width, height: bmp.height };
    bmp.close();
    return dims;
  } catch {
    return undefined;
  }
}

function assetToQueueItemProxy(asset: ImageAsset, file: File): QueueItem {
  const relDir = asset.relativePath.includes('/')
    ? asset.relativePath.slice(0, asset.relativePath.lastIndexOf('/'))
    : '';
  return {
    id: asset.id,
    file,
    name: asset.name,
    relativePath: asset.relativePath,
    relativeDir: relDir,
    size: asset.fileSize,
    lastModified: file.lastModified,
    detection: {
      detectedFormat:
        asset.detectedFormat === 'svg' || asset.detectedFormat === 'ico'
          ? 'png'
          : asset.detectedFormat,
      claimedExtension: asset.declaredExtension,
      signatureSummary: `${asset.detectedFormat.toUpperCase()} verified`,
      isValidSignature: true,
      extensionMismatch: asset.extensionMismatch,
      mimeType: file.type || 'application/octet-stream',
      isAnimated: Boolean(asset.isAnimated),
    },
    status: asset.detectedFormat === 'aae' ? 'aae-sidecar' : 'pending',
    selected: asset.selected,
    progress: 0,
    aaeData: asset.aaeData,
  };
}

/**
 * Isolated instance-scoped Image Studio session controller backed by SharedAssetStore
 * and N1ProcessingEngine. Never stores user files or private edits in localStorage.
 */
export class N1ImageStudioController {
  readonly sessionId: string;
  private mode: StudioModeId = 'convert';
  private assets: ImageAsset[] = [];
  private activeAssetId: string | null = null;
  private history = new EditHistoryStack();
  private batchConfig: BatchConfiguration = { ...DEFAULT_BATCH_CONFIG };
  private exportConfig: ExportConfiguration = { ...DEFAULT_EXPORT_CONFIG };
  private collageConfig: CollageLayoutConfig = { ...DEFAULT_COLLAGE_CONFIG };
  private capabilities: CodecCapabilityMatrix | null = null;
  private isBatchRunning = false;
  private batchCompletedCount = 0;
  private batchTotalCount = 0;
  private batchErrorCount = 0;
  private exactDuplicateGroups: DuplicateGroupResult[] = [];
  private similarityGroups: SimilarityGroupResult[] = [];
  private similarityThresholdPct = 84;
  private paletteSwatches: ColorSwatchResult[] = [];
  private collageResultBlob: Blob | null = null;
  private collageResultUrl: string | null = null;
  private collageResultDims: ImageDimensions | null = null;
  private lastZipCount = 0;
  private lastError: string | null = null;
  private batchAbortController: AbortController | null = null;

  private rawFiles = new Map<string, File>();
  private watermarkBlob: Blob | null = null;
  private watermarkName: string | null = null;
  private thumbnailUrls = new Map<string, string>();
  private thumbnailOrder: string[] = [];
  private outputUrls = new Map<string, string>();
  private listeners = new Set<() => void>();
  private cachedSnapshot: StudioSessionSnapshot | null = null;

  constructor(sessionId = `img_studio_${Date.now().toString(36)}`) {
    this.sessionId = sessionId;
    registerImageStudioOperations();
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private emit(): void {
    this.cachedSnapshot = null;
    for (const fn of this.listeners) {
      try {
        fn();
      } catch {
        // Isolate subscriber exceptions
      }
    }
  }

  getSnapshot = (): StudioSessionSnapshot => {
    if (this.cachedSnapshot) return this.cachedSnapshot;
    const depth = this.history.historyDepth();
    this.cachedSnapshot = {
      sessionId: this.sessionId,
      mode: this.mode,
      assets: this.assets,
      activeAssetId: this.activeAssetId,
      recipe: this.history.current(),
      canUndo: this.history.canUndo(),
      canRedo: this.history.canRedo(),
      undoCount: depth.undo,
      redoCount: depth.redo,
      batchConfig: this.batchConfig,
      exportConfig: this.exportConfig,
      collageConfig: this.collageConfig,
      capabilities: this.capabilities,
      isBatchRunning: this.isBatchRunning,
      batchCompletedCount: this.batchCompletedCount,
      batchTotalCount: this.batchTotalCount,
      batchErrorCount: this.batchErrorCount,
      exactDuplicateGroups: this.exactDuplicateGroups,
      similarityGroups: this.similarityGroups,
      similarityThresholdPct: this.similarityThresholdPct,
      paletteSwatches: this.paletteSwatches,
      collageResultUrl: this.collageResultUrl,
      collageResultDims: this.collageResultDims,
      lastZipCount: this.lastZipCount,
      lastError: this.lastError,
    };
    return this.cachedSnapshot;
  };

  async initCapabilities(): Promise<CodecCapabilityMatrix> {
    const matrix = await probeCodecCapabilityMatrix();
    this.capabilities = matrix;
    this.batchConfig = {
      ...this.batchConfig,
      lowMemoryMode: matrix.lowMemoryRecommended,
      concurrency: matrix.recommendedConcurrency,
    };
    this.emit();
    return matrix;
  }

  setMode(mode: StudioModeId): void {
    this.mode = mode;
    this.emit();
  }

  setActiveAsset(assetId: string | null): void {
    this.activeAssetId = assetId;
    this.emit();
  }

  updateRecipe(updater: (prev: EditRecipe) => EditRecipe): void {
    const next = updater(cloneEditRecipe(this.history.current()));
    this.history.push(next);
    this.emit();
  }

  undo(): void {
    if (this.history.undo()) {
      this.emit();
    }
  }

  redo(): void {
    if (this.history.redo()) {
      this.emit();
    }
  }

  resetRecipe(): void {
    this.history.resetAll();
    this.emit();
  }

  applyCurrentRecipeToSelectedAssets(): number {
    const recipeCopy = cloneEditRecipe(this.history.current());
    let updated = 0;
    this.assets = this.assets.map(a => {
      if (!a.selected) return a;
      updated++;
      return { ...a, recipeOverride: cloneEditRecipe(recipeCopy) };
    });
    this.emit();
    return updated;
  }

  clearRecipeOverride(assetId: string): void {
    this.assets = this.assets.map(a =>
      a.id === assetId ? { ...a, recipeOverride: undefined } : a
    );
    this.emit();
  }

  setBatchConfig(patch: Partial<BatchConfiguration>): void {
    this.batchConfig = { ...this.batchConfig, ...patch };
    this.emit();
  }

  setExportConfig(patch: Partial<ExportConfiguration>): void {
    this.exportConfig = { ...this.exportConfig, ...patch };
    this.emit();
  }

  setCollageConfig(patch: Partial<CollageLayoutConfig>): void {
    this.collageConfig = { ...this.collageConfig, ...patch };
    this.emit();
  }

  setSimilarityThreshold(pct: number): void {
    this.similarityThresholdPct = Math.max(50, Math.min(100, Math.round(pct)));
    const grouped = groupExactAndSimilarAssets(this.assets, this.similarityThresholdPct);
    this.exactDuplicateGroups = grouped.exactGroups;
    this.similarityGroups = grouped.similarityGroups;
    this.emit();
  }

  toggleSelectAsset(assetId: string): void {
    this.assets = this.assets.map(a =>
      a.id === assetId ? { ...a, selected: !a.selected } : a
    );
    this.emit();
  }

  selectAll(selected: boolean): void {
    this.assets = this.assets.map(a => ({ ...a, selected }));
    this.emit();
  }

  moveAssetOrder(assetId: string, direction: 'up' | 'down'): void {
    const idx = this.assets.findIndex(a => a.id === assetId);
    if (idx < 0) return;
    const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (swapIdx < 0 || swapIdx >= this.assets.length) return;
    const next = [...this.assets];
    [next[idx], next[swapIdx]] = [next[swapIdx]!, next[idx]!];
    this.assets = next;
    this.emit();
  }

  getRawFile(assetId: string): File | null {
    return this.rawFiles.get(assetId) ?? null;
  }

  getWatermarkFile(): { blob: Blob | null; name: string | null } {
    return { blob: this.watermarkBlob, name: this.watermarkName };
  }

  setWatermarkImage(file: File | null): void {
    this.watermarkBlob = file;
    this.watermarkName = file?.name ?? null;
    this.emit();
  }

  getOrCreateThumbnailUrl(assetId: string): string | null {
    const outUrl = this.outputUrls.get(assetId);
    if (outUrl) return outUrl;
    const existing = this.thumbnailUrls.get(assetId);
    if (existing) {
      // Refresh LRU position without revoking active visible slice URLs
      const idx = this.thumbnailOrder.indexOf(assetId);
      if (idx >= 0 && idx < this.thumbnailOrder.length - 1) {
        this.thumbnailOrder.splice(idx, 1);
        this.thumbnailOrder.push(assetId);
      }
      return existing;
    }
    const file = this.rawFiles.get(assetId);
    if (!file) return null;
    const asset = this.assets.find(a => a.id === assetId);
    if (
      !asset ||
      asset.detectedFormat === 'aae' ||
      asset.detectedFormat === 'unknown' ||
      asset.detectedFormat === 'tiff' ||
      ((asset.detectedFormat === 'heic' || asset.detectedFormat === 'heif') &&
        this.capabilities?.decoders.heic.mechanism !== 'native-bitmap')
    ) {
      return null;
    }
    const url = resourceLifecycle.createObjectUrl(file);
    this.thumbnailUrls.set(assetId, url);
    this.thumbnailOrder.push(assetId);
    while (this.thumbnailOrder.length > MAX_CACHED_THUMBNAILS) {
      const oldest = this.thumbnailOrder.shift();
      if (oldest) {
        const oldUrl = this.thumbnailUrls.get(oldest);
        if (oldUrl) resourceLifecycle.revokeObjectUrl(oldUrl);
        this.thumbnailUrls.delete(oldest);
      }
    }
    return url;
  }

  getOutputPreviewUrl(assetId: string): string | null {
    const existing = this.outputUrls.get(assetId);
    if (existing) return existing;
    const asset = this.assets.find(a => a.id === assetId);
    if (!asset?.output?.outputBlob) return null;
    const url = resourceLifecycle.createObjectUrl(asset.output.outputBlob);
    this.outputUrls.set(assetId, url);
    return url;
  }

  async importFiles(files: FileList | File[]): Promise<{ importedCount: number; rejectedCount: number }> {
    const list = Array.from(files);
    if (list.length === 0) return { importedCount: 0, rejectedCount: 0 };

    const remainingCapacity = Math.max(0, MAX_STUDIO_QUEUE - this.assets.length);
    const slice = list.slice(0, remainingCapacity);
    let importedCount = 0;
    let rejectedCount = list.length - slice.length;
    let hasNewAae = false;

    const addedAssets: ImageAsset[] = [];

    for (const file of slice) {
      const sig = await detectFileFormat(file);
      const isAae = sig.detectedFormat === 'aae' || file.name.toLowerCase().endsWith('.aae');

      let detectedFormat: ImageFormat | 'aae' | 'unknown' = sig.detectedFormat as ImageFormat | 'aae' | 'unknown';
      const ext = file.name.includes('.') ? file.name.slice(file.name.lastIndexOf('.') + 1).toLowerCase() : '';
      if (detectedFormat === 'unknown' && ext === 'svg') {
        const head = await file.slice(0, 2048).text().catch(() => '');
        if (/<svg[\s>]/i.test(head)) {
          detectedFormat = 'svg';
        }
      }

      if (detectedFormat === 'unknown' && !isAae) {
        rejectedCount++;
        this.lastError = `Unsupported or unrecognized file "${file.name}".`;
        continue;
      }

      const relPath =
        (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
      const id = `stu_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;

      if (isAae) {
        hasNewAae = true;
        const aaeData = await parseAaeBuffer(new Uint8Array(await file.arrayBuffer()));
        this.rawFiles.set(id, file);
        addedAssets.push({
          id,
          name: file.name,
          relativePath: relPath,
          fileSize: file.size,
          detectedFormat: 'aae',
          declaredExtension: 'aae',
          extensionMismatch: false,
          aaeData,
          aaeMatchStatus: 'missing-original',
          status: 'skipped',
          errorMessage:
            'Apple .AAE edit sidecar contains adjustments only, not pixels. Import matching HEIC/JPG original to process.',
          selected: false,
        });
        importedCount++;
        continue;
      }

      const dims = await probeImageDimensionsSafe(file, detectedFormat);
      const budget = assessImageWorkload({
        width: dims?.width,
        height: dims?.height,
        fileSizeBytes: file.size,
        lowMemoryMode: this.batchConfig.lowMemoryMode,
      });

      const sharedRef = await sharedAssetStore.acquireFromBlob({
        blob: file,
        filename: file.name,
        mimeType: file.type || 'application/octet-stream',
        relativeDir: relPath.includes('/') ? relPath.slice(0, relPath.lastIndexOf('/')) : '',
        ownerId: this.sessionId,
        sessionId: this.sessionId,
        retention: 'temporary',
      });

      const deepMeta = await inspectDeepImageMetadata(file).catch(() => null);
      this.rawFiles.set(id, file);

      addedAssets.push({
        id,
        sharedAssetId: sharedRef.id,
        name: file.name,
        relativePath: relPath,
        fileSize: file.size,
        detectedFormat,
        declaredExtension: ext,
        extensionMismatch: sig.extensionMismatch,
        isAnimated: sig.isAnimated,
        dimensions: dims,
        exif: deepMeta?.exif,
        status: budget.allowed ? 'ready' : 'failed',
        errorMessage: budget.allowed ? undefined : budget.reason,
        selected: true,
      });
      importedCount++;
    }

    if (addedAssets.length > 0) {
      this.assets = [...this.assets, ...addedAssets];
    }

    // Resolve Apple AAE companion matching across entire queue cleanly
    if (hasNewAae || this.assets.some(a => a.detectedFormat === 'aae')) {
      const proxies = this.assets
        .map(a => {
          const f = this.rawFiles.get(a.id);
          return f ? assetToQueueItemProxy(a, f) : null;
        })
        .filter((x): x is QueueItem => x !== null);

      const resolved = resolveAaeMatches(proxies);
      const matchedImgToAae = new Map<string, { name: string; data: ImageAsset['aaeData'] }>();
      const matchedAaeIds = new Set<string>();

      for (const r of resolved) {
        if (r.detection.detectedFormat === 'aae' && r.aaeMatch) {
          if (
            r.aaeMatch.status === 'Original image matched' &&
            r.aaeMatch.matchedImageId &&
            r.aaeData
          ) {
            matchedAaeIds.add(r.id);
            matchedImgToAae.set(r.aaeMatch.matchedImageId, {
              name: r.name,
              data: r.aaeData,
            });
          } else {
            this.assets = this.assets.map(a =>
              a.id === r.id
                ? {
                    ...a,
                    aaeMatchStatus:
                      r.aaeMatch?.status === 'Ambiguous original match'
                        ? 'ambiguous'
                        : 'missing-original',
                    errorMessage:
                      r.aaeMatch?.status === 'Ambiguous original match'
                        ? 'Multiple candidate originals found. Associate manually below.'
                        : 'Apple .AAE edit sidecar contains adjustments only, not pixels. Import matching HEIC/JPG original to process.',
                  }
                : a
            );
          }
        }
      }

      if (matchedAaeIds.size > 0) {
        this.assets = this.assets
          .filter(a => !matchedAaeIds.has(a.id))
          .map(a => {
            const m = matchedImgToAae.get(a.id);
            return m
              ? {
                  ...a,
                  aaeData: m.data,
                  matchedAaeName: m.name,
                  aaeMatchStatus: 'matched',
                }
              : a;
          });
      }
    }

    if (!this.activeAssetId && this.assets.length > 0) {
      const firstImg = this.assets.find(a => a.detectedFormat !== 'aae');
      this.activeAssetId = firstImg?.id ?? this.assets[0]?.id ?? null;
    }

    this.emit();
    return { importedCount, rejectedCount };
  }

  associateAaeManually(aaeAssetId: string, targetImageAssetId: string): void {
    const aaeItem = this.assets.find(a => a.id === aaeAssetId && a.detectedFormat === 'aae');
    if (!aaeItem?.aaeData) return;
    this.assets = this.assets
      .map(a =>
        a.id === targetImageAssetId
          ? {
              ...a,
              aaeData: aaeItem.aaeData,
              matchedAaeName: aaeItem.name,
              aaeMatchStatus: 'matched' as const,
            }
          : a
      )
      .filter(a => a.id !== aaeAssetId);
    this.emit();
  }

  async runSingleAsset(assetId: string): Promise<void> {
    const asset = this.assets.find(a => a.id === assetId);
    const file = this.rawFiles.get(assetId);
    if (!asset || !file || asset.detectedFormat === 'aae' || asset.detectedFormat === 'unknown') {
      return;
    }

    const releaseWorkload = acquireHeavyWorkload(`image-studio:${assetId}`);
    this.assets = this.assets.map(a =>
      a.id === assetId ? { ...a, status: 'processing', errorMessage: undefined } : a
    );
    this.emit();

    try {
      const recipe = asset.recipeOverride ?? this.history.current();
      const { promise } = processingEngine.submitJob({
        operationId: 'studio.image.process',
        ownerId: this.sessionId,
        labelSafe: `Image Studio: ${asset.name}`,
        input: {
          assetId: asset.id,
          file,
          originalName: asset.name,
          sourceFormat: asset.detectedFormat,
          isAnimated: asset.isAnimated,
          knownDimensions: asset.dimensions,
          recipe,
          aaeData: asset.aaeData,
          applyExperimentalAae: this.batchConfig.applyExperimentalAae,
          nativeHeicSupported: Boolean(this.capabilities?.decoders.heic.mechanism === 'native-bitmap'),
          watermarkBlob: this.watermarkBlob,
        },
        config: {},
        inputAssetIds: asset.sharedAssetId ? [asset.sharedAssetId] : [],
      });

      const res = (await promise) as NonNullable<ImageAsset['output']>;
      this.revokeOutputUrl(assetId);
      this.assets = this.assets.map(a =>
        a.id === assetId ? { ...a, status: 'done', output: res, errorMessage: undefined } : a
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Processing failed';
      this.assets = this.assets.map(a =>
        a.id === assetId ? { ...a, status: 'failed', errorMessage: msg } : a
      );
      this.lastError = msg;
    } finally {
      releaseWorkload();
      this.emit();
    }
  }

  async runBatchSelected(): Promise<void> {
    const targets = this.assets.filter(
      a => a.selected && a.detectedFormat !== 'aae' && a.detectedFormat !== 'unknown'
    );
    if (targets.length === 0 || this.isBatchRunning) return;

    this.batchAbortController = new AbortController();
    const signal = this.batchAbortController.signal;
    const releaseWorkload = acquireHeavyWorkload(`image-studio-batch:${this.sessionId}`);

    this.isBatchRunning = true;
    this.batchCompletedCount = 0;
    this.batchTotalCount = targets.length;
    this.batchErrorCount = 0;
    this.lastError = null;

    const targetIds = new Set(targets.map(t => t.id));
    this.assets = this.assets.map(a =>
      targetIds.has(a.id) ? { ...a, status: 'queued', errorMessage: undefined } : a
    );
    this.emit();

    const seenHashes = new Set<string>();
    const concurrency = this.batchConfig.lowMemoryMode
      ? 1
      : Math.max(1, Math.min(2, this.batchConfig.concurrency));

    let cursor = 0;
    const workerFn = async () => {
      while (cursor < targets.length && !signal.aborted) {
        const asset = targets[cursor++]!;
        const file = this.rawFiles.get(asset.id);
        if (!file || asset.detectedFormat === 'aae' || asset.detectedFormat === 'unknown') {
          this.batchCompletedCount++;
          this.emit();
          continue;
        }

        if (this.batchConfig.skipExactDuplicates) {
          const sha = asset.sha256 || (await computeAssetHashes({ asset, blob: file, signal })).sha256;
          if (seenHashes.has(sha)) {
            this.assets = this.assets.map(a =>
              a.id === asset.id ? { ...a, sha256: sha, status: 'skipped' } : a
            );
            this.batchCompletedCount++;
            this.emit();
            continue;
          }
          seenHashes.add(sha);
        }

        this.assets = this.assets.map(a =>
          a.id === asset.id ? { ...a, status: 'processing', errorMessage: undefined } : a
        );
        this.emit();

        try {
          const recipe = asset.recipeOverride ?? this.history.current();
          const { job, promise } = processingEngine.submitJob({
            operationId: 'studio.image.process',
            ownerId: this.sessionId,
            labelSafe: `Studio Batch (${asset.name})`,
            input: {
              assetId: asset.id,
              file,
              originalName: asset.name,
              sourceFormat: asset.detectedFormat,
              isAnimated: asset.isAnimated,
              knownDimensions: asset.dimensions,
              recipe,
              aaeData: asset.aaeData,
              applyExperimentalAae: this.batchConfig.applyExperimentalAae,
              nativeHeicSupported: Boolean(this.capabilities?.decoders.heic.mechanism === 'native-bitmap'),
              watermarkBlob: this.watermarkBlob,
            },
            config: {},
            inputAssetIds: asset.sharedAssetId ? [asset.sharedAssetId] : [],
          });

          const onAbort = () => processingEngine.cancelJob(job.id);
          signal.addEventListener('abort', onAbort, { once: true });
          const res = (await promise) as NonNullable<ImageAsset['output']>;
          signal.removeEventListener('abort', onAbort);

          this.revokeOutputUrl(asset.id);
          this.assets = this.assets.map(a =>
            a.id === asset.id ? { ...a, status: 'done', output: res } : a
          );
          this.batchCompletedCount++;
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Batch item failed';
          const isCancel = signal.aborted || /cancel/i.test(msg);
          this.assets = this.assets.map(a =>
            a.id === asset.id
              ? { ...a, status: isCancel ? 'cancelled' : 'failed', errorMessage: msg }
              : a
          );
          if (!isCancel) this.batchErrorCount++;
          this.batchCompletedCount++;
          if (!this.batchConfig.continueOnError && !isCancel) {
            this.batchAbortController?.abort();
          }
        }
        this.emit();
      }
    };

    try {
      await Promise.all(Array.from({ length: concurrency }, () => workerFn()));
    } finally {
      this.isBatchRunning = false;
      this.batchAbortController = null;
      releaseWorkload();
      this.emit();
    }
  }

  cancelBatch(): void {
    this.batchAbortController?.abort();
    processingEngine.cancelOwnerJobs(this.sessionId);
    this.isBatchRunning = false;
    this.emit();
  }

  async retryFailed(): Promise<void> {
    const failed = this.assets.filter(a => a.status === 'failed' || a.status === 'cancelled');
    if (failed.length === 0) return;
    const ids = new Set(failed.map(f => f.id));
    this.assets = this.assets.map(a => ({ ...a, selected: ids.has(a.id) }));
    this.emit();
    await this.runBatchSelected();
  }

  async runDuplicateScan(): Promise<void> {
    const targets = this.assets.filter(a => a.detectedFormat !== 'aae' && a.detectedFormat !== 'unknown');
    if (targets.length === 0) return;

    const { promise } = processingEngine.submitJob({
      operationId: 'studio.image.duplicates',
      ownerId: this.sessionId,
      labelSafe: `Duplicate & Similarity Scan (${targets.length} images)`,
      input: {
        items: targets
          .map(asset => {
            const blob = this.rawFiles.get(asset.id);
            return blob ? { asset, blob } : null;
          })
          .filter(Boolean),
        similarityThresholdPct: this.similarityThresholdPct,
      },
      config: {},
    });

    const out = (await promise) as {
      hashes: Record<string, { sha256: string; pHashHex: string | null }>;
      exactGroups: DuplicateGroupResult[];
      similarityGroups: SimilarityGroupResult[];
    };

    this.assets = this.assets.map(a => {
      const h = out.hashes[a.id];
      return h ? { ...a, sha256: h.sha256, pHashHex: h.pHashHex ?? undefined } : a;
    });
    this.exactDuplicateGroups = out.exactGroups;
    this.similarityGroups = out.similarityGroups;
    this.emit();
  }

  async extractActivePalette(colorCount = 6): Promise<ColorSwatchResult[]> {
    const asset = this.assets.find(a => a.id === this.activeAssetId) ?? this.assets[0];
    const file = asset ? this.rawFiles.get(asset.id) : null;
    if (!asset || !file || asset.detectedFormat === 'aae' || asset.detectedFormat === 'unknown') {
      return [];
    }
    const { promise } = processingEngine.submitJob({
      operationId: 'studio.image.palette',
      ownerId: this.sessionId,
      labelSafe: `Palette Extract (${asset.name})`,
      input: {
        blob: file,
        format: asset.detectedFormat,
        colorCount,
        nativeHeicSupported: Boolean(this.capabilities?.decoders.heic.mechanism === 'native-bitmap'),
      },
      config: {},
    });
    const swatches = (await promise) as ColorSwatchResult[];
    this.paletteSwatches = swatches;
    this.emit();
    return swatches;
  }

  async buildCollage(selectedAssetIds?: string[]): Promise<{ blob: Blob; width: number; height: number } | null> {
    const pool = selectedAssetIds?.length
      ? this.assets.filter(a => selectedAssetIds.includes(a.id))
      : this.assets.filter(a => a.selected && a.detectedFormat !== 'aae' && a.detectedFormat !== 'unknown');

    if (pool.length === 0) return null;
    const { promise } = processingEngine.submitJob({
      operationId: 'studio.image.collage',
      ownerId: this.sessionId,
      labelSafe: `Collage (${pool.length} images)`,
      input: {
        items: pool
          .map(a => {
            const blob = this.rawFiles.get(a.id);
            return blob && a.detectedFormat !== 'aae' && a.detectedFormat !== 'unknown'
              ? { id: a.id, blob, format: a.detectedFormat }
              : null;
          })
          .filter(Boolean),
        config: this.collageConfig,
        nativeHeicSupported: Boolean(this.capabilities?.decoders.heic.mechanism === 'native-bitmap'),
      },
      config: {},
    });
    const res = (await promise) as {
      blob: Blob;
      assetId: string;
      width: number;
      height: number;
    };
    if (this.collageResultUrl) {
      resourceLifecycle.revokeObjectUrl(this.collageResultUrl);
    }
    this.collageResultBlob = res.blob;
    this.collageResultUrl = resourceLifecycle.createObjectUrl(res.blob);
    this.collageResultDims = { width: res.width, height: res.height };
    this.emit();
    return { blob: res.blob, width: res.width, height: res.height };
  }

  getCollageBlob(): Blob | null {
    return this.collageResultBlob;
  }

  async exportZipArchives(): Promise<Array<{ filename: string; blob: Blob; fileCount: number }>> {
    const { promise } = processingEngine.submitJob({
      operationId: 'studio.image.export-zip',
      ownerId: this.sessionId,
      labelSafe: 'Image Studio ZIP Export',
      input: {
        assets: this.assets,
        sessionId: this.sessionId,
        exportConfig: this.exportConfig,
      },
      config: {},
    });
    const parts = (await promise) as Array<{ filename: string; blob: Blob; fileCount: number }>;
    this.lastZipCount = parts.length;
    this.emit();
    return parts;
  }

  private revokeOutputUrl(assetId: string): void {
    const prev = this.outputUrls.get(assetId);
    if (prev) {
      resourceLifecycle.revokeObjectUrl(prev);
      this.outputUrls.delete(assetId);
    }
  }

  removeAsset(assetId: string): void {
    const target = this.assets.find(a => a.id === assetId);
    if (!target) return;
    if (target.sharedAssetId) {
      void sharedAssetStore.release(target.sharedAssetId);
    }
    if (target.output?.outputAssetId) {
      void sharedAssetStore.release(target.output.outputAssetId);
    }
    const tUrl = this.thumbnailUrls.get(assetId);
    if (tUrl) {
      resourceLifecycle.revokeObjectUrl(tUrl);
      this.thumbnailUrls.delete(assetId);
    }
    this.revokeOutputUrl(assetId);
    this.rawFiles.delete(assetId);
    this.assets = this.assets.filter(a => a.id !== assetId);
    if (this.activeAssetId === assetId) {
      this.activeAssetId = this.assets[0]?.id ?? null;
    }
    const grouped = groupExactAndSimilarAssets(this.assets, this.similarityThresholdPct);
    this.exactDuplicateGroups = grouped.exactGroups;
    this.similarityGroups = grouped.similarityGroups;
    this.emit();
  }

  clearQueue(): void {
    this.cancelBatch();
    for (const a of this.assets) {
      if (a.sharedAssetId) void sharedAssetStore.release(a.sharedAssetId);
      if (a.output?.outputAssetId) void sharedAssetStore.release(a.output.outputAssetId);
    }
    for (const u of this.thumbnailUrls.values()) resourceLifecycle.revokeObjectUrl(u);
    for (const u of this.outputUrls.values()) resourceLifecycle.revokeObjectUrl(u);
    if (this.collageResultUrl) resourceLifecycle.revokeObjectUrl(this.collageResultUrl);
    this.thumbnailUrls.clear();
    this.thumbnailOrder = [];
    this.outputUrls.clear();
    this.rawFiles.clear();
    this.assets = [];
    this.activeAssetId = null;
    this.exactDuplicateGroups = [];
    this.similarityGroups = [];
    this.paletteSwatches = [];
    this.collageResultBlob = null;
    this.collageResultUrl = null;
    this.collageResultDims = null;
    void sharedAssetStore.clearSession(this.sessionId);
    this.emit();
  }

  dispose(): void {
    this.clearQueue();
    this.listeners.clear();
  }
}

export const defaultImageStudioController = new N1ImageStudioController('n1_image_studio_primary');

export function useImageStudio(controller: N1ImageStudioController = defaultImageStudioController): StudioSessionSnapshot {
  return useSyncExternalStore(
    controller.subscribe,
    controller.getSnapshot,
    controller.getSnapshot
  );
}
