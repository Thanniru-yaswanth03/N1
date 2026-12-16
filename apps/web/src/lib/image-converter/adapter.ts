import type { OperationAdapter } from '../../types/tool';
import { processingEngine } from '../processing/engine';
import { ProcessingException } from '../processing/errors';
import { assessImageWorkload } from '../processing/resource-budget';
import { getCachedCapabilities } from '../processing/capability-detector';
import { buildStreamingZipArchives } from './download-manager';
import {
  getSharedImageWorkerPool,
  type ConversionJobOutput,
} from './worker-pool';
import type {
  AaeParsedData,
  ConversionSettings,
  ConversionSummaryReport,
  ImageDimensions,
  InputImageFormat,
  QueueItem,
} from './types';

export interface ImageConvertAdapterInput {
  jobId: string;
  file: File;
  sourceFormat: InputImageFormat;
  settings: ConversionSettings;
  nativeHeicSupported: boolean;
  aaeData?: AaeParsedData | null;
  knownDimensions?: ImageDimensions;
  onStageProgress?: (
    stage: 'decoding' | 'converting',
    progress: number,
    sourceDims?: ImageDimensions
  ) => void;
}

export interface ZipBuildAdapterInput {
  items: QueueItem[];
  sessionId: string;
  preserveFolderStructure: boolean;
  splitThresholdBytes?: number;
  summaryReport?: ConversionSummaryReport;
  onArchiveProgress?: (current: number, total: number, partIndex: number) => void;
}

let adaptersRegistered = false;

export const imageBatchConvertAdapter: OperationAdapter<
  { maxWorkers?: number },
  ImageConvertAdapterInput,
  ConversionJobOutput
> = {
  operation: {
    id: 'image.batch.convert',
    toolSlug: 'image-converter',
    version: '2.0.0',
    title: 'Local Image Format Conversion',
    resourceClass: 'media-intensive',
    cancellable: true,
    supportsBatch: true,
    supportsRetry: true,
    supportsDetach: true,
  },
  async run(input, config, ctx) {
    const budgetCheck = assessImageWorkload({
      width: input.knownDimensions?.width,
      height: input.knownDimensions?.height,
      fileSizeBytes: input.file.size,
      lowMemoryMode: ctx.lowMemoryMode,
      capabilities: getCachedCapabilities(),
    });

    if (!budgetCheck.allowed) {
      throw new ProcessingException(
        'RESOURCE_BUDGET_EXCEEDED',
        budgetCheck.reason || 'Image exceeds browser memory safety limit.',
        { recoverable: false, hint: budgetCheck.hint }
      );
    }

    const pool = getSharedImageWorkerPool(
      ctx.lowMemoryMode ? 1 : Math.max(1, config.maxWorkers ?? budgetCheck.recommendedConcurrency)
    );

    ctx.onProgress(10, 'preparing');

    return await pool.runJob({
      jobId: input.jobId,
      file: input.file,
      sourceFormat: input.sourceFormat,
      settings: input.settings,
      lowMemoryMode: ctx.lowMemoryMode,
      nativeHeicSupported: input.nativeHeicSupported,
      aaeData: input.aaeData,
      signal: ctx.signal,
      onProgress: (stage, progress, sourceDims) => {
        ctx.onProgress(progress, stage);
        input.onStageProgress?.(stage, progress, sourceDims);
      },
    });
  },
};

export const archiveZipBuildAdapter: OperationAdapter<
  Record<string, never>,
  ZipBuildAdapterInput,
  Array<{ filename: string; blob: Blob; fileCount: number }>
> = {
  operation: {
    id: 'archive.zip.build',
    toolSlug: 'image-converter',
    version: '2.0.0',
    title: 'Streaming Multi-Part ZIP Export',
    resourceClass: 'memory-intensive',
    cancellable: true,
    supportsBatch: true,
    supportsRetry: true,
    supportsDetach: true,
  },
  async run(input, _config, ctx) {
    ctx.onProgress(5, 'archiving');
    return await buildStreamingZipArchives({
      items: input.items,
      sessionId: input.sessionId,
      preserveFolderStructure: input.preserveFolderStructure,
      splitThresholdBytes: input.splitThresholdBytes,
      summaryReport: input.summaryReport,
      signal: ctx.signal,
      onProgress: (current, total, partIndex) => {
        const pct = total > 0 ? Math.min(99, Math.round((current / total) * 100)) : 50;
        ctx.onProgress(pct, `part-${partIndex}`);
        input.onArchiveProgress?.(current, total, partIndex);
      },
    });
  },
};

export function registerImageConverterAdapters(): void {
  if (adaptersRegistered) return;
  processingEngine.registerAdapter(imageBatchConvertAdapter);
  processingEngine.registerAdapter(archiveZipBuildAdapter);
  adaptersRegistered = true;
}
