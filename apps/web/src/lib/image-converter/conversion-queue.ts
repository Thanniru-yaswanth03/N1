import { isConvertibleImageFormat, sanitizeFilenameSegment } from './validation';
import {
  BatchProgressStats,
  ConversionSettings,
  ConversionSummaryReport,
  OutputImageFormat,
  QueueItem,
} from './types';

export const DEFAULT_CONVERSION_SETTINGS: ConversionSettings = {
  outputFormat: 'jpg',
  quality: 90,
  resizeMode: 'original',
  targetWidth: 1920,
  targetHeight: 1080,
  scalePercent: 100,
  maintainAspectRatio: true,
  fitMode: 'fit-within',
  rotation: 0,
  flipHorizontal: false,
  flipVertical: false,
  preserveTransparency: true,
  backgroundColor: '#FFFFFF',
  preserveOriginalFilename: true,
  filenamePrefix: '',
  filenameSuffix: '',
  sequentialNaming: false,
  sequentialStart: 1,
  metadataMode: 'preserve-no-gps',
  applyExperimentalAaeAdjustments: false,
};

export function mergeItemSettings(
  globalSettings: ConversionSettings,
  item: QueueItem
): ConversionSettings {
  if (!item.overrideSettings) return globalSettings;
  return {
    ...globalSettings,
    ...item.overrideSettings,
  };
}

export function sanitizeOutputBaseName(name: string): string {
  const withoutExt = name.replace(/\.[^.]+$/, '');
  return sanitizeFilenameSegment(withoutExt, 'image');
}

export function buildOutputFilename(params: {
  item: QueueItem;
  settings: ConversionSettings;
  sequentialIndex: number;
  totalDigits: number;
}): { filename: string; relativeOutputPath: string } {
  const { item, settings, sequentialIndex, totalDigits } = params;
  const ext: OutputImageFormat = settings.outputFormat;
  const seqStr = String(sequentialIndex).padStart(Math.max(3, totalDigits), '0');

  let base: string;
  if (settings.sequentialNaming && !settings.preserveOriginalFilename) {
    base = `image_${seqStr}`;
  } else if (settings.sequentialNaming && settings.preserveOriginalFilename) {
    base = `${sanitizeOutputBaseName(item.name)}_${seqStr}`;
  } else {
    base = sanitizeOutputBaseName(item.name);
  }

  const prefix = sanitizeFilenameSegment(settings.filenamePrefix || '');
  const suffix = sanitizeFilenameSegment(settings.filenameSuffix || '');

  const filename = `${prefix}${base}${suffix}.${ext}`;
  const relativeOutputPath = item.relativeDir ? `${item.relativeDir}/${filename}` : filename;
  return { filename, relativeOutputPath };
}

/**
 * Resolves filename collisions cleanly without overwriting existing names.
 */
export function resolveUniquePath(
  candidatePath: string,
  usedPathsLower: Set<string>
): string {
  const normalized = candidatePath.replace(/\\/g, '/');
  if (!usedPathsLower.has(normalized.toLowerCase())) {
    usedPathsLower.add(normalized.toLowerCase());
    return normalized;
  }

  const slashIdx = normalized.lastIndexOf('/');
  const dir = slashIdx >= 0 ? normalized.slice(0, slashIdx + 1) : '';
  const name = slashIdx >= 0 ? normalized.slice(slashIdx + 1) : normalized;
  const dotIdx = name.lastIndexOf('.');
  const stem = dotIdx > 0 ? name.slice(0, dotIdx) : name;
  const ext = dotIdx > 0 ? name.slice(dotIdx) : '';

  let counter = 1;
  while (counter < 1000000) {
    const attempt = `${dir}${stem} (${counter})${ext}`;
    if (!usedPathsLower.has(attempt.toLowerCase())) {
      usedPathsLower.add(attempt.toLowerCase());
      return attempt;
    }
    counter++;
  }
  return `${dir}${stem}_${Date.now()}${ext}`;
}

/**
 * Calculates real-time batch progress, throughput, and ETA from actual completed items.
 */
export function calculateBatchStats(
  items: QueueItem[],
  startedAt: number | null,
  nowMs: number,
  isRunning: boolean,
  isPaused: boolean
): BatchProgressStats {
  const convertible = items.filter(it => isConvertibleImageFormat(it.detection.detectedFormat));
  let completedCount = 0;
  let failedCount = 0;
  let skippedCount = 0;
  let activeCount = 0;
  let processedInputBytes = 0;
  let totalConvertibleBytes = 0;

  for (const it of convertible) {
    totalConvertibleBytes += it.size;
    if (it.status === 'completed') {
      completedCount++;
      processedInputBytes += it.size;
    } else if (it.status === 'failed') {
      failedCount++;
      processedInputBytes += it.size;
    } else if (it.status === 'skipped') {
      skippedCount++;
      processedInputBytes += it.size;
    } else if (it.status === 'decoding' || it.status === 'converting') {
      activeCount++;
    }
  }

  const elapsedMs = startedAt ? Math.max(1, nowMs - startedAt) : 0;
  const processedDone = completedCount + failedCount + skippedCount;
  const remainingBytes = Math.max(0, totalConvertibleBytes - processedInputBytes);

  const throughputBytesPerSec =
    elapsedMs > 250 && processedInputBytes > 0 ? (processedInputBytes / elapsedMs) * 1000 : 0;
  const throughputItemsPerSec =
    elapsedMs > 250 && processedDone > 0 ? (processedDone / elapsedMs) * 1000 : 0;

  let estimatedRemainingMs: number | null = null;
  if (isRunning && !isPaused && completedCount > 0 && remainingBytes > 0 && throughputBytesPerSec > 0) {
    estimatedRemainingMs = Math.round((remainingBytes / throughputBytesPerSec) * 1000);
  } else if (
    isRunning &&
    !isPaused &&
    processedDone > 0 &&
    convertible.length - processedDone > 0 &&
    throughputItemsPerSec > 0
  ) {
    estimatedRemainingMs = Math.round(
      ((convertible.length - processedDone) / throughputItemsPerSec) * 1000
    );
  }

  return {
    totalConvertible: convertible.length,
    completedCount,
    failedCount,
    skippedCount,
    activeCount,
    isRunning,
    isPaused,
    startedAt,
    elapsedMs,
    estimatedRemainingMs,
    throughputBytesPerSec,
    throughputItemsPerSec,
    processedInputBytes,
    totalConvertibleBytes,
  };
}

/**
 * Computes exact final summary statistics purely from actual converted file results.
 */
export function buildConversionSummaryReport(params: {
  items: QueueItem[];
  totalProcessingDurationMs: number;
  lowMemoryModeUsed: boolean;
  storageBackend: 'opfs' | 'memory' | 'direct-disk';
}): ConversionSummaryReport {
  const { items, totalProcessingDurationMs, lowMemoryModeUsed, storageBackend } = params;

  let convertibleImages = 0;
  let successfullyConverted = 0;
  let failedConversions = 0;
  let skippedFiles = 0;
  let matchedAaeFiles = 0;
  let unmatchedAaeFiles = 0;
  let ambiguousAaeFiles = 0;
  let originalCombinedSize = 0;
  let convertedCombinedSize = 0;

  for (const item of items) {
    if (item.detection.detectedFormat === 'aae') {
      const status = item.aaeMatch?.status;
      if (status === 'Original image matched') matchedAaeFiles++;
      else if (status === 'Ambiguous original match') ambiguousAaeFiles++;
      else unmatchedAaeFiles++;
      continue;
    }

    if (isConvertibleImageFormat(item.detection.detectedFormat)) {
      convertibleImages++;
    }

    if (item.status === 'completed') {
      successfullyConverted++;
      originalCombinedSize += item.size;
      convertedCombinedSize += item.outputSize ?? 0;
    } else if (item.status === 'failed') {
      failedConversions++;
    } else if (item.status === 'skipped') {
      skippedFiles++;
    }
  }

  const actualSavingsBytes = originalCombinedSize - convertedCombinedSize;
  const actualSavingsPercent =
    originalCombinedSize > 0
      ? Number(((actualSavingsBytes / originalCombinedSize) * 100).toFixed(1))
      : 0;

  return {
    generatedAt: new Date().toISOString(),
    totalImportedFiles: items.length,
    convertibleImages,
    successfullyConverted,
    failedConversions,
    skippedFiles,
    matchedAaeFiles,
    unmatchedAaeFiles,
    ambiguousAaeFiles,
    originalCombinedSize,
    convertedCombinedSize,
    actualSavingsBytes,
    actualSavingsPercent,
    totalProcessingDurationMs,
    lowMemoryModeUsed,
    storageBackend,
    items: items.map(it => ({
      name: it.name,
      relativePath: it.relativePath,
      inputFormat: it.detection.detectedFormat,
      outputFormat: it.outputFormat,
      status: it.status,
      originalSize: it.size,
      convertedSize: it.outputSize,
      processingMs: it.processingMs,
      error: it.error,
      warning: it.warning,
    })),
  };
}
