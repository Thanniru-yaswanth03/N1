import { Zip, ZipDeflate, ZipPassThrough } from 'fflate';
import { resolveUniquePath } from './conversion-queue';
import {
  createTrackedObjectUrl,
  readBlobFromOpfs,
  revokeTrackedObjectUrl,
} from './memory-manager';
import { ConversionSummaryReport, QueueItem } from './types';
import { SECURITY_LIMITS, sanitizeFilenameSegment } from './validation';

const ALREADY_COMPRESSED_EXTS = new Set(['jpg', 'jpeg', 'png', 'webp', 'avif']);

export async function getConvertedBlobForItem(
  item: QueueItem,
  sessionId: string
): Promise<Blob | null> {
  if (item.outputBlob) return item.outputBlob;
  if (item.opfsKey) {
    return await readBlobFromOpfs(sessionId, item.opfsKey);
  }
  return null;
}

export function triggerBrowserBlobDownload(blob: Blob, filename: string): void {
  const url = createTrackedObjectUrl(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => revokeTrackedObjectUrl(url), 10000);
}

export async function downloadSingleConvertedItem(
  item: QueueItem,
  sessionId: string
): Promise<boolean> {
  const blob = await getConvertedBlobForItem(item, sessionId);
  if (!blob) return false;
  triggerBrowserBlobDownload(blob, item.outputName || `${item.name}.${item.outputFormat || 'jpg'}`);
  return true;
}

/**
 * Generates one or more streaming ZIP archives via fflate.Zip so memory never spikes by double-buffering all outputs.
 * Automatically partitions into multiple numbered ZIP files when estimated size exceeds splitThresholdBytes.
 */
export async function buildStreamingZipArchives(params: {
  items: QueueItem[];
  sessionId: string;
  preserveFolderStructure: boolean;
  splitThresholdBytes?: number;
  summaryReport?: ConversionSummaryReport;
  signal?: AbortSignal;
  onProgress?: (current: number, total: number, partIndex: number) => void;
}): Promise<Array<{ filename: string; blob: Blob; fileCount: number }>> {
  const {
    items,
    sessionId,
    preserveFolderStructure,
    splitThresholdBytes = SECURITY_LIMITS.ZIP_PART_MAX_BYTES,
    summaryReport,
    signal,
    onProgress,
  } = params;

  const completed = items.filter(it => it.status === 'completed');
  if (completed.length === 0) return [];

  // Partition items into size-bounded ZIP volumes
  const partitions: QueueItem[][] = [];
  let currentGroup: QueueItem[] = [];
  let currentBytes = 0;

  for (const item of completed) {
    const estSize = item.outputSize || item.size || 0;
    if (currentGroup.length > 0 && currentBytes + estSize > splitThresholdBytes) {
      partitions.push(currentGroup);
      currentGroup = [];
      currentBytes = 0;
    }
    currentGroup.push(item);
    currentBytes += estSize;
  }
  if (currentGroup.length > 0) {
    partitions.push(currentGroup);
  }

  const archives: Array<{ filename: string; blob: Blob; fileCount: number }> = [];
  let globalIdx = 0;

  for (let p = 0; p < partitions.length; p++) {
    const group = partitions[p]!;
    const usedPaths = new Set<string>();
    const chunks: Uint8Array[] = [];

    let resolveZip!: () => void;
    let rejectZip!: (err: unknown) => void;
    const zipDone = new Promise<void>((res, rej) => {
      resolveZip = res;
      rejectZip = rej;
    });

    const zip = new Zip((err, data, final) => {
      if (err) {
        rejectZip(err);
        return;
      }
      if (data && data.length > 0) {
        chunks.push(data);
      }
      if (final) {
        resolveZip();
      }
    });

    for (let i = 0; i < group.length; i++) {
      if (signal?.aborted) {
        zip.terminate();
        throw new Error('ZIP export cancelled cleanly.');
      }
      const item = group[i]!;
      const blob = await getConvertedBlobForItem(item, sessionId);
      if (!blob) continue;

      const rawPath = preserveFolderStructure
        ? item.outputRelativePath || item.outputName || `${item.id}.${item.outputFormat || 'jpg'}`
        : item.outputName || `${item.id}.${item.outputFormat || 'jpg'}`;

      const uniqueEntryPath = resolveUniquePath(rawPath, usedPaths);
      const ext = item.outputFormat || 'jpg';
      const bytes = new Uint8Array(await blob.arrayBuffer());

      const entryStream = ALREADY_COMPRESSED_EXTS.has(ext)
        ? new ZipPassThrough(uniqueEntryPath)
        : new ZipDeflate(uniqueEntryPath, { level: 6 });

      zip.add(entryStream);
      // Push in 512 KB slices to keep ZIP encoder scratch minimal
      const SLICE = 512 * 1024;
      for (let off = 0; off < bytes.length; off += SLICE) {
        const end = Math.min(bytes.length, off + SLICE);
        const isLast = end >= bytes.length;
        entryStream.push(bytes.subarray(off, end), isLast);
      }

      globalIdx++;
      onProgress?.(globalIdx, completed.length, p + 1);
      // Yield back to UI event loop between files
      if ((i + 1) % 5 === 0) {
        await new Promise(resolve => setTimeout(resolve, 0));
      }
    }

    // Include conversion summary report in part 1
    if (p === 0 && summaryReport) {
      const reportPath = resolveUniquePath('conversion-report.json', usedPaths);
      const reportBytes = new TextEncoder().encode(JSON.stringify(summaryReport, null, 2));
      const reportStream = new ZipDeflate(reportPath, { level: 6 });
      zip.add(reportStream);
      reportStream.push(reportBytes, true);
    }

    zip.end();
    await zipDone;

    const blobParts = chunks.map(c => {
      const copy = new Uint8Array(c.byteLength);
      copy.set(c);
      return copy.buffer;
    });
    const zipBlob = new Blob(blobParts, { type: 'application/zip' });
    const suffix = partitions.length > 1 ? `-part${p + 1}of${partitions.length}` : '';
    archives.push({
      filename: `n1-converted-images${suffix}.zip`,
      blob: zipBlob,
      fileCount: group.length,
    });
  }

  return archives;
}

export type DiskCollisionPolicy = 'rename' | 'skip' | 'overwrite';

async function fileExistsInDir(
  dir: FileSystemDirectoryHandle,
  filename: string
): Promise<boolean> {
  try {
    await dir.getFileHandle(filename, { create: false });
    return true;
  } catch {
    return false;
  }
}

/**
 * Writes converted Blob directly to a user-selected FileSystemDirectoryHandle with explicit collision policy.
 */
export async function writeBlobToDirectoryHandle(params: {
  rootDir: FileSystemDirectoryHandle;
  relativeOutputPath: string;
  preserveFolderStructure: boolean;
  blob: Blob;
  collisionPolicy: DiskCollisionPolicy;
}): Promise<{ writtenPath: string | null; skipped: boolean }> {
  const { rootDir, relativeOutputPath, preserveFolderStructure, blob, collisionPolicy } = params;
  const parts = relativeOutputPath.replace(/\\/g, '/').split('/').filter(Boolean);
  const baseFilename = parts.pop() || 'converted.jpg';

  let targetDir = rootDir;
  if (preserveFolderStructure && parts.length > 0) {
    for (const seg of parts) {
      const safeSeg = sanitizeFilenameSegment(seg, 'folder');
      targetDir = await targetDir.getDirectoryHandle(safeSeg, { create: true });
    }
  }

  let finalName = baseFilename;
  const exists = await fileExistsInDir(targetDir, finalName);

  if (exists) {
    if (collisionPolicy === 'skip') {
      return { writtenPath: null, skipped: true };
    }
    if (collisionPolicy === 'rename') {
      const dotIdx = baseFilename.lastIndexOf('.');
      const stem = dotIdx > 0 ? baseFilename.slice(0, dotIdx) : baseFilename;
      const ext = dotIdx > 0 ? baseFilename.slice(dotIdx) : '';
      let counter = 1;
      while (await fileExistsInDir(targetDir, `${stem} (${counter})${ext}`)) {
        counter++;
      }
      finalName = `${stem} (${counter})${ext}`;
    }
  }

  const fileHandle = await targetDir.getFileHandle(finalName, { create: true });
  const writable = await fileHandle.createWritable();
  await writable.write(blob);
  await writable.close();

  const fullPath =
    preserveFolderStructure && parts.length > 0 ? `${parts.join('/')}/${finalName}` : finalName;
  return { writtenPath: fullPath, skipped: false };
}

export function exportConversionReportFile(
  report: ConversionSummaryReport,
  format: 'json' | 'csv'
): void {
  if (format === 'json') {
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
    triggerBrowserBlobDownload(blob, `n1-conversion-report-${Date.now()}.json`);
    return;
  }

  const escapeCsv = (val: unknown) => `"${String(val ?? '').replace(/"/g, '""')}"`;
  const headers = [
    'Name',
    'RelativePath',
    'InputFormat',
    'OutputFormat',
    'Status',
    'OriginalBytes',
    'ConvertedBytes',
    'ProcessingMs',
    'Warning',
    'Error',
  ];
  const rows = report.items.map(it =>
    [
      escapeCsv(it.name),
      escapeCsv(it.relativePath),
      escapeCsv(it.inputFormat),
      escapeCsv(it.outputFormat || ''),
      escapeCsv(it.status),
      it.originalSize,
      it.convertedSize ?? '',
      it.processingMs ?? '',
      escapeCsv(it.warning || ''),
      escapeCsv(it.error || ''),
    ].join(',')
  );

  const csvContent = [headers.join(','), ...rows].join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8' });
  triggerBrowserBlobDownload(blob, `n1-conversion-report-${Date.now()}.csv`);
}
