import { buildStreamingZipArchives } from '../image-converter/download-manager';
import type { QueueItem } from '../image-converter/types';
import type {
  ExportConfiguration,
  ImageAsset,
  StudioOutputFormat,
} from './types';

const RESERVED_WIN_NAMES = new Set([
  'CON',
  'PRN',
  'AUX',
  'NUL',
  'COM1',
  'COM2',
  'COM3',
  'COM4',
  'COM5',
  'COM6',
  'COM7',
  'COM8',
  'COM9',
  'LPT1',
  'LPT2',
  'LPT3',
  'LPT4',
  'LPT5',
  'LPT6',
  'LPT7',
  'LPT8',
  'LPT9',
]);

/**
 * Sanitizes individual filename & relative archive paths against traversal (..),
 * control bytes, Windows device names, and invalid filename punctuation.
 */
export function sanitizeArchiveSegment(segment: string, fallback = 'image'): string {
  let noControl = '';
  for (let i = 0; i < segment.length; i++) {
    const code = segment.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) {
      noControl += '_';
    } else {
      noControl += segment[i];
    }
  }
  const trimmedRaw = noControl.trim();
  if (!trimmedRaw || trimmedRaw === '.' || trimmedRaw === '..') {
    return fallback;
  }

  const cleaned = trimmedRaw
    .replace(/[<>:"|?*\\/]+/g, '_')
    .replace(/\.\.+/g, '_')
    .replace(/^\.+/, '')
    .trim();

  if (!cleaned || cleaned === '.' || cleaned === '..') {
    return fallback;
  }

  const base = cleaned.split('.')[0]?.toUpperCase() || '';
  if (RESERVED_WIN_NAMES.has(base)) {
    return `_${cleaned}`;
  }

  return cleaned.slice(0, 120);
}

export function buildSafeExportFilename(params: {
  asset: ImageAsset;
  index: number;
  totalCount: number;
  outputFormat: StudioOutputFormat;
  exportConfig: ExportConfiguration;
  seenPaths?: Set<string>;
}): { filename: string; archivePath: string } {
  const { asset, index, totalCount, outputFormat, exportConfig, seenPaths } = params;

  const dotIdx = asset.name.lastIndexOf('.');
  const rawStem = dotIdx > 0 ? asset.name.slice(0, dotIdx) : asset.name;
  const safeStem = exportConfig.preserveOriginalFilename
    ? sanitizeArchiveSegment(rawStem, `image_${index + 1}`)
    : 'image';

  const padLen = Math.max(2, String(totalCount).length);
  const seq = exportConfig.addSequentialNumbers
    ? `_${String(index + 1).padStart(padLen, '0')}`
    : '';

  const prefix = exportConfig.prefix ? sanitizeArchiveSegment(exportConfig.prefix, '') : '';
  const suffix = exportConfig.suffix ? sanitizeArchiveSegment(exportConfig.suffix, '') : '';

  let fileBase = `${prefix}${safeStem}${suffix}${seq}`;
  if (!fileBase) fileBase = `n1_image_${index + 1}`;
  let filename = `${fileBase}.${outputFormat}`;

  // Relative folder normalization (strips ../ and leading slashes)
  let folderPrefix = '';
  if (exportConfig.preserveFolderStructure && asset.relativePath.includes('/')) {
    const parts = asset.relativePath.split('/').slice(0, -1);
    const safeParts = parts
      .map(p => sanitizeArchiveSegment(p, ''))
      .filter(p => Boolean(p) && p !== '..' && p !== '.');
    if (safeParts.length > 0) {
      folderPrefix = `${safeParts.join('/')}/`;
    }
  }

  let archivePath = `${folderPrefix}${filename}`;
  if (seenPaths) {
    let counter = 1;
    while (seenPaths.has(archivePath.toLowerCase())) {
      filename = `${fileBase}_${counter}.${outputFormat}`;
      archivePath = `${folderPrefix}${filename}`;
      counter++;
    }
    seenPaths.add(archivePath.toLowerCase());
  }

  return { filename, archivePath };
}

export async function buildStudioZipArchives(params: {
  assets: ImageAsset[];
  sessionId: string;
  exportConfig: ExportConfiguration;
  splitThresholdBytes?: number;
  signal?: AbortSignal;
  onProgress?: (current: number, total: number, partIndex: number) => void;
}): Promise<Array<{ filename: string; blob: Blob; fileCount: number }>> {
  const {
    assets,
    sessionId,
    exportConfig,
    splitThresholdBytes = 250 * 1024 * 1024,
    signal,
    onProgress,
  } = params;

  const readyAssets = assets.filter(a => a.status === 'done' && a.output?.outputBlob);
  if (readyAssets.length === 0) {
    throw new Error('No processed image outputs available to export.');
  }

  const seenPaths = new Set<string>();
  const pseudoQueueItems: QueueItem[] = readyAssets.map((a, idx) => {
    const out = a.output!;
    const named = buildSafeExportFilename({
      asset: a,
      index: idx,
      totalCount: readyAssets.length,
      outputFormat: out.outputFormat,
      exportConfig,
      seenPaths,
    });
    const outFmtClean = out.outputFormat === 'ico' ? 'png' : out.outputFormat;
    const relDir = named.archivePath.includes('/')
      ? named.archivePath.slice(0, named.archivePath.lastIndexOf('/'))
      : '';
    return {
      id: a.id,
      file: out.outputBlob as File,
      name: a.name,
      relativePath: named.archivePath,
      relativeDir: relDir,
      size: out.outputBytes,
      lastModified: Date.now(),
      detection: {
        detectedFormat: outFmtClean,
        claimedExtension: out.outputFormat,
        signatureSummary: `${out.outputFormat.toUpperCase()} verified`,
        isValidSignature: true,
        extensionMismatch: false,
        mimeType: out.outputMime,
        isAnimated: false,
      },
      status: 'completed',
      selected: true,
      progress: 100,
      outputBlob: out.outputBlob,
      outputName: named.filename,
      outputSize: out.outputBytes,
      outputFormat: outFmtClean,
      sourceDimensions: out.inputDimensions,
      outputDimensions: out.outputDimensions,
    };
  });

  const manifestSummary = exportConfig.includeManifest
    ? ({
        generatedBy: 'N1 2.0 Image Studio (100% Browser-Local)',
        generatedAtIso: new Date().toISOString(),
        totalImported: assets.length,
        convertibleImages: readyAssets.length,
        convertedSuccess: readyAssets.length,
        failedCount: assets.filter(a => a.status === 'failed').length,
        skippedCount: assets.filter(a => a.status === 'skipped').length,
        matchedAaeCount: assets.filter(a => a.aaeMatchStatus === 'matched').length,
        unmatchedAaeCount: assets.filter(a => a.aaeMatchStatus === 'missing-original').length,
        ambiguousAaeCount: assets.filter(a => a.aaeMatchStatus === 'ambiguous').length,
        totalOriginalBytes: readyAssets.reduce((s, i) => s + i.fileSize, 0),
        totalConvertedBytes: readyAssets.reduce((s, i) => s + (i.output?.outputBytes ?? 0), 0),
        storageMode: 'memory',
        durationMs: readyAssets.reduce((s, i) => s + (i.output?.processingMs ?? 0), 0),
        items: readyAssets.map(a => ({
          name: a.name,
          status: a.status,
          outputName: a.output?.outputName,
          inputDimensions: a.output?.inputDimensions,
          outputDimensions: a.output?.outputDimensions,
          originalBytes: a.fileSize,
          outputBytes: a.output?.outputBytes,
          metadataPolicy: a.output?.metadataPolicyApplied,
          gpsRemovedVerified: a.output?.gpsRemovedVerified,
          redactedRegionsApplied: a.output?.redactedRegionsApplied ?? 0,
          verifiedSignatureHex: a.output?.verifiedSignatureHex,
          ...(exportConfig.includeSensitiveMetadataInReport && a.exif
            ? { exifSummary: a.exif }
            : {}),
        })),
      } as unknown as Parameters<typeof buildStreamingZipArchives>[0]['summaryReport'])
    : undefined;

  return await buildStreamingZipArchives({
    items: pseudoQueueItems,
    sessionId,
    preserveFolderStructure: exportConfig.preserveFolderStructure,
    splitThresholdBytes,
    summaryReport: manifestSummary,
    signal,
    onProgress,
  });
}
