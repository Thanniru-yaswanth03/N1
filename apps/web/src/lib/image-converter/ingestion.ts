import { getDirectoryPath } from './aae-matcher';
import { parseAaeBuffer } from './aae-parser';
import { detectFileFormat } from './format-detector';
import { computeFastFileFingerprint } from './memory-manager';
import { AaeParsedData, QueueItem } from './types';
import { SECURITY_LIMITS } from './validation';

export interface DiscoveredRawFile {
  file: File;
  relativePath: string;
}

export interface IngestionProgress {
  processed: number;
  total: number;
  currentName: string;
}

export interface IngestionBatchResult {
  addedItems: QueueItem[];
  duplicateSkippedCount: number;
  duplicatePaths: string[];
}

function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `img_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Recursively collects all files from a dropped DataTransferItem list (files + nested directories).
 * Loops FileSystemDirectoryReader.readEntries() until empty because Chromium returns max 100 entries per call.
 */
export async function extractFilesFromDataTransfer(
  dataTransfer: DataTransfer
): Promise<DiscoveredRawFile[]> {
  const results: DiscoveredRawFile[] = [];
  const items = Array.from(dataTransfer.items || []);

  const entries: FileSystemEntry[] = [];
  for (const item of items) {
    if (item.kind !== 'file') continue;
    const getter = item as DataTransferItem & { webkitGetAsEntry?: () => FileSystemEntry | null };
    if (typeof getter.webkitGetAsEntry === 'function') {
      const entry = getter.webkitGetAsEntry();
      if (entry) {
        entries.push(entry);
        continue;
      }
    }
    const directFile = item.getAsFile();
    if (directFile) {
      results.push({ file: directFile, relativePath: directFile.name });
    }
  }

  if (entries.length === 0 && results.length === 0 && dataTransfer.files?.length) {
    return Array.from(dataTransfer.files).map(f => ({
      file: f,
      relativePath: f.webkitRelativePath || f.name,
    }));
  }

  async function traverseEntry(entry: FileSystemEntry, parentPath: string): Promise<void> {
    if (entry.isFile) {
      const fileEntry = entry as FileSystemFileEntry;
      const file = await new Promise<File>((resolve, reject) =>
        fileEntry.file(resolve, reject)
      );
      const rel = parentPath ? `${parentPath}/${file.name}` : file.name;
      results.push({ file, relativePath: rel });
      return;
    }

    if (entry.isDirectory) {
      const dirEntry = entry as FileSystemDirectoryEntry;
      const reader = dirEntry.createReader();
      const nextParent = parentPath ? `${parentPath}/${dirEntry.name}` : dirEntry.name;

      // IMPORTANT: readEntries must be called repeatedly until an empty batch is returned
      let reading = true;
      while (reading) {
        const batch = await new Promise<FileSystemEntry[]>((resolve, reject) =>
          reader.readEntries(resolve, reject)
        );
        if (!batch || batch.length === 0) {
          reading = false;
          break;
        }
        for (const child of batch) {
          await traverseEntry(child, nextParent);
        }
      }
    }
  }

  for (const entry of entries) {
    await traverseEntry(entry, '');
  }

  return results;
}

/**
 * Recursively traverses a user-selected directory from File System Access API (showDirectoryPicker),
 * ideal for USB pendrives and multi-hundred photo folders without reading payloads into RAM upfront.
 */
export async function extractFilesFromDirectoryHandle(
  rootHandle: FileSystemDirectoryHandle,
  prefix = ''
): Promise<DiscoveredRawFile[]> {
  const results: DiscoveredRawFile[] = [];
  const dirPrefix = prefix ? `${prefix}/${rootHandle.name}` : rootHandle.name;

  const iterable = rootHandle as FileSystemDirectoryHandle & {
    values(): AsyncIterableIterator<FileSystemHandle>;
  };

  for await (const handle of iterable.values()) {
    if (handle.kind === 'file') {
      const file = await (handle as FileSystemFileHandle).getFile();
      results.push({ file, relativePath: `${dirPrefix}/${file.name}` });
    } else if (handle.kind === 'directory') {
      // Skip hidden macOS Spotlight/Trash dot-folders cleanly unless inside DCIM
      if (handle.name.startsWith('.') && handle.name !== '.thumbnails') continue;
      const nested = await extractFilesFromDirectoryHandle(
        handle as FileSystemDirectoryHandle,
        dirPrefix
      );
      results.push(...nested);
    }
  }

  return results;
}

export function normalizeFileList(fileList: FileList | File[]): DiscoveredRawFile[] {
  return Array.from(fileList).map(file => {
    const rel =
      file.webkitRelativePath && file.webkitRelativePath.trim().length > 0
        ? file.webkitRelativePath.replace(/\\/g, '/')
        : file.name;
    return { file, relativePath: rel };
  });
}

/**
 * Ingests discovered files into lightweight QueueItems in responsive chunks (yields to main thread between chunks).
 * Deduplicates exact duplicates cleanly using size + content hashing when needed while preserving distinct folders.
 */
export async function ingestDiscoveredFiles(params: {
  rawFiles: DiscoveredRawFile[];
  existingItems: QueueItem[];
  deduplicateByContent: boolean;
  onProgress?: (progress: IngestionProgress) => void;
}): Promise<IngestionBatchResult> {
  const { rawFiles, existingItems, deduplicateByContent, onProgress } = params;

  const existingPathSizeSet = new Set(
    existingItems.map(item => `${item.relativePath.toLowerCase()}::${item.size}`)
  );

  // Build size index for lazy content-hash comparison ONLY when duplicate sizes appear
  const existingHashesBySize = new Map<number, Set<string>>();
  for (const item of existingItems) {
    if (item.contentHash) {
      const set = existingHashesBySize.get(item.size) || new Set<string>();
      set.add(item.contentHash);
      existingHashesBySize.set(item.size, set);
    }
  }

  const sizeCounts = new Map<number, number>();
  for (const item of existingItems) {
    sizeCounts.set(item.size, (sizeCounts.get(item.size) || 0) + 1);
  }
  for (const raw of rawFiles) {
    sizeCounts.set(raw.file.size, (sizeCounts.get(raw.file.size) || 0) + 1);
  }

  const addedItems: QueueItem[] = [];
  const duplicatePaths: string[] = [];
  let duplicateSkippedCount = 0;

  const CHUNK_SIZE = 20;
  for (let i = 0; i < rawFiles.length; i++) {
    const raw = rawFiles[i]!;
    const file = raw.file;
    const relativePath = raw.relativePath.replace(/\\/g, '/');
    const relativeDir = getDirectoryPath(relativePath);
    const pathSizeKey = `${relativePath.toLowerCase()}::${file.size}`;

    if (existingPathSizeSet.has(pathSizeKey)) {
      duplicateSkippedCount++;
      duplicatePaths.push(relativePath);
      continue;
    }

    let contentHash: string | undefined;
    if (deduplicateByContent && (sizeCounts.get(file.size) || 0) > 1) {
      // Populate missing hashes lazily for any existing items sharing that exact file size
      if (!existingHashesBySize.has(file.size)) {
        const colliding = existingItems.filter(it => it.size === file.size);
        const set = new Set<string>();
        for (const col of colliding) {
          const h = col.contentHash || (await computeFastFileFingerprint(col.file));
          col.contentHash = h;
          set.add(h);
        }
        existingHashesBySize.set(file.size, set);
      }

      contentHash = await computeFastFileFingerprint(file);
      const seenSet = existingHashesBySize.get(file.size)!;
      if (seenSet.has(contentHash)) {
        duplicateSkippedCount++;
        duplicatePaths.push(relativePath);
        continue;
      }
      seenSet.add(contentHash);
    }

    existingPathSizeSet.add(pathSizeKey);

    // Detect real file signature from initial header bytes
    const detection = await detectFileFormat(file);

    let aaeData: AaeParsedData | undefined;
    let status: QueueItem['status'] = 'pending';
    let error: string | undefined;

    if (detection.detectedFormat === 'aae') {
      status = 'aae-sidecar';
      if (file.size <= SECURITY_LIMITS.MAX_AAE_FILE_BYTES) {
        const aaeBytes = new Uint8Array(await file.arrayBuffer());
        aaeData = await parseAaeBuffer(aaeBytes);
      } else {
        aaeData = {
          format: 'unknown',
          rawPlist: {},
          operations: [],
          hasDecodableAdjustments: false,
          hasUnsupportedOpaqueAdjustments: true,
          unsupportedReasons: ['AAE file exceeds 10 MB safety limit and was skipped.'],
          rawAdjustmentDataLength: 0,
          warnings: ['Oversized AAE sidecar rejected by safety guard.'],
        };
      }
    } else if (!detection.isValidSignature || detection.detectedFormat === 'unknown') {
      status = 'failed';
      error = detection.warning || 'Unsupported or corrupted file signature.';
    }

    addedItems.push({
      id: generateId(),
      file,
      name: file.name,
      relativePath,
      relativeDir,
      size: file.size,
      lastModified: file.lastModified,
      detection,
      status,
      selected: status === 'pending',
      progress: 0,
      contentHash,
      warning: detection.warning,
      error,
      aaeData,
    });

    if ((i + 1) % CHUNK_SIZE === 0 || i === rawFiles.length - 1) {
      onProgress?.({
        processed: i + 1,
        total: rawFiles.length,
        currentName: file.name,
      });
      // Yield frame to UI so 500-1000 file imports remain responsive
      await new Promise(resolve => setTimeout(resolve, 0));
    }
  }

  return {
    addedItems,
    duplicateSkippedCount,
    duplicatePaths,
  };
}
