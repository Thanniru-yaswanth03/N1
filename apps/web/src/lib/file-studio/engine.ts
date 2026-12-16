import { unzip, zip, type AsyncZippable } from 'fflate';
import { sanitizeCsvCell } from '../inspection/export';
import { computeStreamingChecksums } from '../inspection/hash-stream';
import {
  FILE_STUDIO_LIMITS,
  type BatchRenameConfig,
  type DuplicateGroup,
  type DuplicateScanResult,
  type FileChecksumEntry,
  type FolderAnalysisReport,
  type OrganizationPlanRow,
  type OrganizationStrategy,
  type RenamePreviewRow,
  type SafeArchiveEntryInfo,
  type SafeArchiveInspectResult,
  type StagedStudioFile,
  type TextNewlineTarget,
  type TextTargetEncoding,
  type TextTransformResult,
} from './types';

export function normalizeArchiveEntryPath(rawPath: string): string {
  return rawPath.replace(/\\/g, '/').replace(/^\/+/, '');
}

export function isUnsafeArchiveEntryPath(rawPath: string): boolean {
  if (!rawPath || rawPath.includes('\0')) return true;
  const normalized = rawPath.replace(/\\/g, '/');
  if (normalized.startsWith('/') || /^[a-zA-Z]:/.test(normalized)) return true;
  const segments = normalized.split('/');
  return segments.some(seg => seg === '..');
}

function splitNameAndExt(filename: string): { stem: string; ext: string } {
  const lastDot = filename.lastIndexOf('.');
  if (lastDot <= 0) return { stem: filename, ext: '' };
  return {
    stem: filename.slice(0, lastDot),
    ext: filename.slice(lastDot + 1),
  };
}

function splitDirAndBase(relPath: string): { dir: string; base: string } {
  const norm = relPath.replace(/\\/g, '/');
  const idx = norm.lastIndexOf('/');
  if (idx === -1) return { dir: '', base: norm };
  return { dir: norm.slice(0, idx), base: norm.slice(idx + 1) };
}

function applyTextCase(value: string, mode: 'preserve' | 'lower' | 'upper'): string {
  if (mode === 'lower') return value.toLowerCase();
  if (mode === 'upper') return value.toUpperCase();
  return value;
}

function ensureUniquePath(candidatePath: string, usedLower: Set<string>): {
  resolvedPath: string;
  collisionResolved: boolean;
} {
  if (!usedLower.has(candidatePath.toLowerCase())) {
    usedLower.add(candidatePath.toLowerCase());
    return { resolvedPath: candidatePath, collisionResolved: false };
  }
  const { dir, base } = splitDirAndBase(candidatePath);
  const { stem, ext } = splitNameAndExt(base);
  let counter = 1;
  while (counter < 10_000) {
    const nextBase = ext ? `${stem} (${counter}).${ext}` : `${stem} (${counter})`;
    const nextPath = dir ? `${dir}/${nextBase}` : nextBase;
    if (!usedLower.has(nextPath.toLowerCase())) {
      usedLower.add(nextPath.toLowerCase());
      return { resolvedPath: nextPath, collisionResolved: true };
    }
    counter += 1;
  }
  throw new Error(`Unable to resolve unique filename collision for ${candidatePath}`);
}

export function planBatchRename(
  files: readonly StagedStudioFile[],
  config: BatchRenameConfig
): RenamePreviewRow[] {
  const usedPaths = new Set<string>();
  let compiledRegex: RegExp | null = null;
  if (config.find && config.useRegex) {
    try {
      compiledRegex = new RegExp(config.find, 'g');
    } catch (err) {
      throw new Error(`Invalid regex pattern: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  return files.map((file, idx) => {
    const { dir, base } = splitDirAndBase(file.relativePath || file.name);
    const { stem, ext } = splitNameAndExt(base);

    let updatedStem = stem;
    if (config.find) {
      updatedStem = compiledRegex
        ? updatedStem.replace(compiledRegex, config.replace)
        : updatedStem.split(config.find).join(config.replace);
    }
    updatedStem = `${config.prefix}${updatedStem}${config.suffix}`;
    if (config.appendSequence) {
      const seqStr = String(config.startNumber + idx).padStart(
        Math.max(1, Math.min(config.paddingDigits, 8)),
        '0'
      );
      updatedStem = `${updatedStem}_${seqStr}`;
    }
    updatedStem = applyTextCase(updatedStem, config.nameCase).trim() || `file_${idx + 1}`;
    const updatedExt = ext ? applyTextCase(ext, config.extCase) : '';
    const candidateName = updatedExt ? `${updatedStem}.${updatedExt}` : updatedStem;
    const candidatePath =
      config.preserveFolderPaths && dir ? `${dir}/${candidateName}` : candidateName;

    const { resolvedPath, collisionResolved } = ensureUniquePath(candidatePath, usedPaths);
    const { base: resolvedName } = splitDirAndBase(resolvedPath);

    return {
      fileId: file.id,
      originalName: file.name,
      originalPath: file.relativePath || file.name,
      newName: resolvedName,
      newPath: resolvedPath,
      collisionResolved,
    };
  });
}

export function buildRenameMappingManifest(
  rows: readonly RenamePreviewRow[],
  format: 'json' | 'csv'
): string {
  if (format === 'json') {
    return JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        generator: 'N1 File Studio (Non-destructive renamed copies)',
        count: rows.length,
        mappings: rows,
      },
      null,
      2
    );
  }
  const header = ['OriginalPath', 'OriginalName', 'RenamedPath', 'RenamedName', 'CollisionResolved']
    .map(sanitizeCsvCell)
    .join(',');
  const lines = rows.map(r =>
    [r.originalPath, r.originalName, r.newPath, r.newName, r.collisionResolved]
      .map(sanitizeCsvCell)
      .join(',')
  );
  return [header, ...lines].join('\n');
}

function buildZipAsync(entries: AsyncZippable, signal?: AbortSignal): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error('Operation cancelled'));
      return;
    }
    const task = zip(entries, { level: 6 }, (err, data) => {
      if (err) reject(err);
      else resolve(data);
    });
    signal?.addEventListener(
      'abort',
      () => {
        try {
          task();
        } catch {
          // ignore
        }
        reject(new Error('Operation cancelled'));
      },
      { once: true }
    );
  });
}

export async function exportMappedCopiesZip(params: {
  files: readonly StagedStudioFile[];
  pathByFileId: ReadonlyMap<string, string>;
  includeManifest?: { filename: string; text: string };
  signal?: AbortSignal;
  onProgress?: (fraction: number, label: string) => void;
}): Promise<Uint8Array> {
  const entries: AsyncZippable = {};
  const total = params.files.length;
  for (let i = 0; i < total; i++) {
    if (params.signal?.aborted) throw new Error('Operation cancelled');
    const item = params.files[i]!;
    const targetPath = params.pathByFileId.get(item.id);
    if (!targetPath || isUnsafeArchiveEntryPath(targetPath)) continue;
    const bytes = new Uint8Array(await item.file.arrayBuffer());
    entries[normalizeArchiveEntryPath(targetPath)] = bytes;
    params.onProgress?.((i + 1) / Math.max(total, 1) * 0.85, `Reading ${i + 1}/${total}`);
  }
  if (params.includeManifest) {
    entries[normalizeArchiveEntryPath(params.includeManifest.filename)] = new TextEncoder().encode(
      params.includeManifest.text
    );
  }
  params.onProgress?.(0.9, 'Compressing ZIP archive...');
  const out = await buildZipAsync(entries, params.signal);
  params.onProgress?.(1, 'ZIP archive ready');
  return out;
}

function readU16LE(buf: Uint8Array, off: number): number {
  return (buf[off]! | (buf[off + 1]! << 8)) >>> 0;
}

function readU32LE(buf: Uint8Array, off: number): number {
  return (
    (buf[off]! | (buf[off + 1]! << 8) | (buf[off + 2]! << 16) | (buf[off + 3]! << 24)) >>> 0
  );
}

/**
 * Inspects a ZIP archive's Central Directory cleanly without decompressing entries,
 * rejecting path traversal, ZIP64 overflows, excessive entry counts, and compression bombs.
 */
export function inspectZipBufferSafe(zipBytes: Uint8Array): SafeArchiveInspectResult {
  if (zipBytes.byteLength < 22) {
    return {
      entries: [],
      totalCompressedBytes: zipBytes.byteLength,
      totalUncompressedBytes: 0,
      unsafePathsCount: 0,
      bombRisk: false,
      rejectionReason: 'Archive is too small or truncated to be a valid ZIP file.',
    };
  }

  let eocdOff = -1;
  const scanStart = Math.max(0, zipBytes.length - (65 * 1024 + 22));
  for (let i = zipBytes.length - 22; i >= scanStart; i--) {
    if (
      zipBytes[i] === 0x50 &&
      zipBytes[i + 1] === 0x4b &&
      zipBytes[i + 2] === 0x05 &&
      zipBytes[i + 3] === 0x06
    ) {
      eocdOff = i;
      break;
    }
  }

  if (eocdOff === -1) {
    return {
      entries: [],
      totalCompressedBytes: zipBytes.byteLength,
      totalUncompressedBytes: 0,
      unsafePathsCount: 0,
      bombRisk: false,
      rejectionReason: 'ZIP End-of-Central-Directory signature missing.',
    };
  }

  const totalEntries = readU16LE(zipBytes, eocdOff + 10);
  const cdSize = readU32LE(zipBytes, eocdOff + 12);
  const cdOffset = readU32LE(zipBytes, eocdOff + 16);

  if (totalEntries > FILE_STUDIO_LIMITS.maxZipEntries) {
    return {
      entries: [],
      totalCompressedBytes: zipBytes.byteLength,
      totalUncompressedBytes: 0,
      unsafePathsCount: 0,
      bombRisk: true,
      rejectionReason: `Archive lists ${totalEntries} entries (max ${FILE_STUDIO_LIMITS.maxZipEntries}).`,
    };
  }

  const entries: SafeArchiveEntryInfo[] = [];
  let pos = cdOffset;
  const cdEnd = Math.min(zipBytes.length, cdOffset + cdSize);
  let totalCompressed = 0;
  let totalUncompressed = 0;
  let unsafePathsCount = 0;

  while (pos + 46 <= cdEnd && entries.length < FILE_STUDIO_LIMITS.maxZipEntries) {
    if (
      zipBytes[pos] !== 0x50 ||
      zipBytes[pos + 1] !== 0x4b ||
      zipBytes[pos + 2] !== 0x01 ||
      zipBytes[pos + 3] !== 0x02
    ) {
      break;
    }
    const compressedBytes = readU32LE(zipBytes, pos + 20);
    const uncompressedBytes = readU32LE(zipBytes, pos + 24);
    const nameLen = readU16LE(zipBytes, pos + 28);
    const extraLen = readU16LE(zipBytes, pos + 30);
    const commentLen = readU16LE(zipBytes, pos + 32);

    const name = new TextDecoder('utf-8', { fatal: false }).decode(
      zipBytes.subarray(pos + 46, Math.min(cdEnd, pos + 46 + nameLen))
    );
    const unsafePath = isUnsafeArchiveEntryPath(name);
    if (unsafePath) unsafePathsCount += 1;

    totalCompressed += compressedBytes;
    totalUncompressed += uncompressedBytes;
    entries.push({
      name,
      compressedBytes,
      uncompressedBytes,
      unsafePath,
      isDirectory: name.endsWith('/'),
    });
    pos += 46 + nameLen + extraLen + commentLen;
  }

  const ratio = totalCompressed > 0 ? totalUncompressed / totalCompressed : 1;
  const bombRisk =
    ratio > FILE_STUDIO_LIMITS.maxZipCompressionRatio ||
    totalUncompressed > FILE_STUDIO_LIMITS.maxZipUncompressedBytes;

  let rejectionReason: string | undefined;
  if (bombRisk) {
    rejectionReason = `Archive blocked by decompression bomb guard (ratio ${ratio.toFixed(1)}:1, uncompressed ${(totalUncompressed / (1024 * 1024)).toFixed(1)} MB).`;
  }

  return {
    entries,
    totalCompressedBytes: totalCompressed,
    totalUncompressedBytes: totalUncompressed,
    unsafePathsCount,
    bombRisk,
    rejectionReason,
  };
}

export async function extractSafeZipEntries(
  zipBytes: Uint8Array,
  selectedNames?: ReadonlySet<string>
): Promise<Array<{ name: string; bytes: Uint8Array }>> {
  const inspection = inspectZipBufferSafe(zipBytes);
  if (inspection.rejectionReason || inspection.bombRisk) {
    throw new Error(inspection.rejectionReason || 'ZIP rejected by archive safety guards.');
  }

  for (const entry of inspection.entries) {
    const wants = !selectedNames || selectedNames.has(entry.name);
    if (wants && entry.unsafePath) {
      throw new Error(`Unsafe archive entry path blocked (traversal/absolute): "${entry.name}"`);
    }
  }

  const rawUnzipped = await new Promise<Record<string, Uint8Array>>((resolve, reject) => {
    unzip(
      zipBytes,
      {
        filter(file) {
          if (file.name.endsWith('/')) return false;
          if (isUnsafeArchiveEntryPath(file.name)) return false;
          if (selectedNames && !selectedNames.has(file.name)) return false;
          if (file.originalSize > FILE_STUDIO_LIMITS.maxZipUncompressedBytes) return false;
          return true;
        },
      },
      (err, out) => {
        if (err) reject(err);
        else resolve(out);
      }
    );
  });

  const out: Array<{ name: string; bytes: Uint8Array }> = [];
  let runningBytes = 0;
  for (const [name, bytes] of Object.entries(rawUnzipped)) {
    if (isUnsafeArchiveEntryPath(name)) {
      throw new Error(`Blocked unsafe entry during extraction: "${name}"`);
    }
    runningBytes += bytes.byteLength;
    if (runningBytes > FILE_STUDIO_LIMITS.maxZipUncompressedBytes) {
      throw new Error('Aborted extraction: actual uncompressed output exceeded 250 MB safety bound.');
    }
    out.push({ name, bytes });
  }
  return out;
}

export function analyzeFolderStructure(
  files: readonly StagedStudioFile[]
): FolderAnalysisReport {
  const folderMap = new Map<string, { fileCount: number; totalBytes: number }>();
  const extMap = new Map<string, { fileCount: number; totalBytes: number }>();
  let totalBytes = 0;

  for (const item of files) {
    totalBytes += item.size;
    const { dir, base } = splitDirAndBase(item.relativePath || item.name);
    const folderKey = dir || '(root)';
    const curFolder = folderMap.get(folderKey) ?? { fileCount: 0, totalBytes: 0 };
    curFolder.fileCount += 1;
    curFolder.totalBytes += item.size;
    folderMap.set(folderKey, curFolder);

    const { ext } = splitNameAndExt(base);
    const extKey = ext ? `.${ext.toLowerCase()}` : '(no ext)';
    const curExt = extMap.get(extKey) ?? { fileCount: 0, totalBytes: 0 };
    curExt.fileCount += 1;
    curExt.totalBytes += item.size;
    extMap.set(extKey, curExt);
  }

  return {
    totalFiles: files.length,
    totalBytes,
    byFolder: Array.from(folderMap.entries())
      .map(([folder, stats]) => ({ folder, ...stats }))
      .sort((a, b) => b.totalBytes - a.totalBytes),
    byExtension: Array.from(extMap.entries())
      .map(([extension, stats]) => ({ extension, ...stats }))
      .sort((a, b) => b.totalBytes - a.totalBytes),
    largestFiles: [...files]
      .sort((a, b) => b.size - a.size)
      .slice(0, 25)
      .map(f => ({ id: f.id, relativePath: f.relativePath || f.name, size: f.size })),
  };
}

/**
 * Two-stage exact deduplication: group by exact byte size, then compute
 * chunked SHA-256 only for size-colliding candidates (never auto-deletes originals).
 */
export async function findExactDuplicates(params: {
  files: readonly StagedStudioFile[];
  signal?: AbortSignal;
  onProgress?: (fraction: number, label: string) => void;
}): Promise<DuplicateScanResult> {
  const bySize = new Map<number, StagedStudioFile[]>();
  for (const item of params.files) {
    const arr = bySize.get(item.size) ?? [];
    arr.push(item);
    bySize.set(item.size, arr);
  }

  const candidateBuckets = Array.from(bySize.values()).filter(b => b.length > 1);
  const candidates = candidateBuckets.flat();
  const byHash = new Map<string, StagedStudioFile[]>();

  for (let i = 0; i < candidates.length; i++) {
    if (params.signal?.aborted) throw new Error('Duplicate scan cancelled');
    const item = candidates[i]!;
    const digest = await computeStreamingChecksums({
      file: item.file,
      signal: params.signal,
    });
    const list = byHash.get(digest.sha256) ?? [];
    list.push(item);
    byHash.set(digest.sha256, list);
    params.onProgress?.(
      (i + 1) / Math.max(candidates.length, 1),
      `Hashed ${i + 1}/${candidates.length} candidates`
    );
  }

  const groups: DuplicateGroup[] = [];
  let idx = 1;
  let duplicateFilesCount = 0;
  let reclaimableBytes = 0;

  for (const [sha256, list] of byHash.entries()) {
    if (list.length < 2) continue;
    const sizeBytes = list[0]?.size ?? 0;
    const extraCopies = list.length - 1;
    duplicateFilesCount += list.length;
    reclaimableBytes += sizeBytes * extraCopies;
    groups.push({
      groupId: `DUP-${idx++}`,
      sha256,
      sizeBytes,
      fileIds: list.map(f => f.id),
      paths: list.map(f => f.relativePath || f.name),
      reclaimableBytes: sizeBytes * extraCopies,
    });
  }

  return {
    totalFiles: params.files.length,
    sizeBucketsChecked: candidateBuckets.length,
    filesHashed: candidates.length,
    groups,
    duplicateFilesCount,
    reclaimableBytes,
  };
}

export async function computeIntegrityChecksums(params: {
  files: readonly StagedStudioFile[];
  signal?: AbortSignal;
  onProgress?: (fraction: number, label: string) => void;
}): Promise<FileChecksumEntry[]> {
  const entries: FileChecksumEntry[] = [];
  for (let i = 0; i < params.files.length; i++) {
    if (params.signal?.aborted) throw new Error('Checksum job cancelled');
    const item = params.files[i]!;
    const res = await computeStreamingChecksums({
      file: item.file,
      signal: params.signal,
    });
    entries.push({
      fileId: item.id,
      relativePath: item.relativePath || item.name,
      size: item.size,
      sha256: res.sha256,
      sha512: res.sha512,
    });
    params.onProgress?.(
      (i + 1) / Math.max(params.files.length, 1),
      `Computed digests ${i + 1}/${params.files.length}`
    );
  }
  return entries;
}

export function verifyExpectedChecksumMatch(
  expectedHex: string,
  actualSha256: string,
  actualSha512: string
): { validFormat: boolean; matchedAlgo: 'SHA-256' | 'SHA-512' | null } {
  const clean = expectedHex.trim().toLowerCase();
  if (!/^[a-f0-9]+$/.test(clean) || (clean.length !== 64 && clean.length !== 128)) {
    return { validFormat: false, matchedAlgo: null };
  }
  if (clean.length === 64 && clean === actualSha256.toLowerCase()) {
    return { validFormat: true, matchedAlgo: 'SHA-256' };
  }
  if (clean.length === 128 && clean === actualSha512.toLowerCase()) {
    return { validFormat: true, matchedAlgo: 'SHA-512' };
  }
  return { validFormat: true, matchedAlgo: null };
}

export async function compareTwoFilesBinary(
  left: File,
  right: File
): Promise<{
  exactMatch: boolean;
  leftSize: number;
  rightSize: number;
  firstMismatchOffset: number | null;
  leftSha256: string;
  rightSha256: string;
}> {
  const [lSum, rSum] = await Promise.all([
    computeStreamingChecksums({ file: left }),
    computeStreamingChecksums({ file: right }),
  ]);
  const [lBuf, rBuf] = await Promise.all([
    left.slice(0, 8 * 1024 * 1024).arrayBuffer(),
    right.slice(0, 8 * 1024 * 1024).arrayBuffer(),
  ]);
  const a = new Uint8Array(lBuf);
  const b = new Uint8Array(rBuf);
  let firstMismatchOffset: number | null = null;
  const minLen = Math.min(a.length, b.length);
  for (let i = 0; i < minLen; i++) {
    if (a[i] !== b[i]) {
      firstMismatchOffset = i;
      break;
    }
  }
  if (firstMismatchOffset === null && left.size !== right.size) {
    firstMismatchOffset = minLen;
  }
  return {
    exactMatch: lSum.sha256 === rSum.sha256 && left.size === right.size,
    leftSize: left.size,
    rightSize: right.size,
    firstMismatchOffset,
    leftSha256: lSum.sha256,
    rightSha256: rSum.sha256,
  };
}

export function buildIntegrityManifest(
  entries: readonly FileChecksumEntry[],
  format: 'sha256sum' | 'json' | 'csv'
): string {
  if (format === 'sha256sum') {
    return entries.map(e => `${e.sha256}  ${e.relativePath}`).join('\n');
  }
  if (format === 'json') {
    return JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        generator: 'N1 File Studio',
        files: entries,
      },
      null,
      2
    );
  }
  const header = ['Path', 'SizeBytes', 'SHA256', 'SHA512'].map(sanitizeCsvCell).join(',');
  const rows = entries.map(e =>
    [e.relativePath, e.size, e.sha256, e.sha512].map(sanitizeCsvCell).join(',')
  );
  return [header, ...rows].join('\n');
}

function classifyTypeCategory(ext: string): string {
  const lower = ext.toLowerCase();
  if (['jpg', 'jpeg', 'png', 'webp', 'gif', 'avif', 'heic', 'heif', 'bmp', 'tif', 'tiff', 'svg'].includes(lower)) {
    return 'Images';
  }
  if (['pdf', 'doc', 'docx', 'txt', 'md', 'rtf', 'csv', 'tsv'].includes(lower)) {
    return 'Documents';
  }
  if (['json', 'yaml', 'yml', 'toml', 'xml', 'sql', 'sqlite', 'db', 'ts', 'tsx', 'js', 'jsx', 'css', 'html'].includes(lower)) {
    return 'Code-and-Data';
  }
  if (['zip', 'tar', 'gz', '7z', 'rar'].includes(lower)) {
    return 'Archives';
  }
  if (['mp3', 'wav', 'flac', 'ogg', 'm4a', 'mp4', 'webm', 'mov'].includes(lower)) {
    return 'Media';
  }
  return 'Other';
}

export function planFileOrganization(
  files: readonly StagedStudioFile[],
  strategy: OrganizationStrategy,
  customPattern = '{type}/{year}'
): OrganizationPlanRow[] {
  const usedPaths = new Set<string>();

  return files.map(item => {
    const { base } = splitDirAndBase(item.relativePath || item.name);
    const { ext } = splitNameAndExt(base);
    const category = classifyTypeCategory(ext);
    const date = new Date(item.lastModified || Date.now());
    const year = String(date.getUTCFullYear());
    const month = String(date.getUTCMonth() + 1).padStart(2, '0');
    const sizeBucket =
      item.size < 100 * 1024 ? 'Small-Under-100KB' : item.size < 5 * 1024 * 1024 ? 'Medium-100KB-5MB' : 'Large-Over-5MB';

    let folder = category;
    if (strategy === 'date') {
      folder = `${year}-${month}`;
    } else if (strategy === 'size') {
      folder = sizeBucket;
    } else if (strategy === 'custom-pattern') {
      const rendered = (customPattern || '{type}/{year}')
        .replace(/\{type\}/gi, category)
        .replace(/\{ext\}/gi, ext ? ext.toLowerCase() : 'no-ext')
        .replace(/\{year\}/gi, year)
        .replace(/\{month\}/gi, month)
        .replace(/\{size\}/gi, sizeBucket)
        .replace(/\\+/g, '/')
        .replace(/\.\.+/g, '')
        .replace(/^\/+|\/+$/g, '');
      folder = rendered || category;
    }

    const candidate = `${folder}/${base}`;
    const { resolvedPath, collisionResolved } = ensureUniquePath(candidate, usedPaths);
    return {
      fileId: item.id,
      originalPath: item.relativePath || item.name,
      targetFolder: folder,
      targetPath: resolvedPath,
      collisionResolved,
    };
  });
}

function encodeUtf16Bytes(text: string, littleEndian: boolean, includeBom: boolean): Uint8Array {
  const bomOffset = includeBom ? 2 : 0;
  const out = new Uint8Array(bomOffset + text.length * 2);
  if (includeBom) {
    out[0] = littleEndian ? 0xff : 0xfe;
    out[1] = littleEndian ? 0xfe : 0xff;
  }
  const view = new DataView(out.buffer);
  for (let i = 0; i < text.length; i++) {
    view.setUint16(bomOffset + i * 2, text.charCodeAt(i), littleEndian);
  }
  return out;
}

export function transformTextEncodingBytes(params: {
  bytes: Uint8Array;
  sourceHint?: 'auto' | 'utf-8' | 'utf-16le' | 'utf-16be' | 'iso-8859-1';
  targetEncoding: TextTargetEncoding;
  includeBom: boolean;
  newlineTarget: TextNewlineTarget;
}): TextTransformResult {
  if (params.bytes.byteLength > FILE_STUDIO_LIMITS.maxTextUtilityBytes) {
    throw new Error('Text file exceeds 25 MB browser text utility bound.');
  }

  let detectedBom: TextTransformResult['detectedBom'] = 'none';
  let decoderEncoding = 'utf-8';
  let payloadSlice = params.bytes;

  if (params.bytes.length >= 3 && params.bytes[0] === 0xef && params.bytes[1] === 0xbb && params.bytes[2] === 0xbf) {
    detectedBom = 'UTF-8';
    decoderEncoding = 'utf-8';
    payloadSlice = params.bytes.subarray(3);
  } else if (params.bytes.length >= 2 && params.bytes[0] === 0xff && params.bytes[1] === 0xfe) {
    detectedBom = 'UTF-16 LE';
    decoderEncoding = 'utf-16le';
    payloadSlice = params.bytes.subarray(2);
  } else if (params.bytes.length >= 2 && params.bytes[0] === 0xfe && params.bytes[1] === 0xff) {
    detectedBom = 'UTF-16 BE';
    decoderEncoding = 'utf-16be';
    payloadSlice = params.bytes.subarray(2);
  } else if (params.sourceHint && params.sourceHint !== 'auto') {
    decoderEncoding = params.sourceHint;
  }

  const decoded = new TextDecoder(decoderEncoding, { fatal: false })
    .decode(payloadSlice)
    .replace(/^\uFEFF/, '');

  const hasCrlf = decoded.includes('\r\n');
  const noCrlf = decoded.replace(/\r\n/g, '');
  const hasLf = noCrlf.includes('\n');
  const hasCr = noCrlf.includes('\r');
  const kindCount = Number(hasCrlf) + Number(hasLf) + Number(hasCr);
  const detectedNewline: TextTransformResult['detectedNewline'] =
    kindCount > 1
      ? 'Mixed'
      : hasCrlf
        ? 'CRLF'
        : hasLf
          ? 'LF'
          : hasCr
            ? 'CR'
            : 'Single-line';

  let normalizedText = decoded;
  if (params.newlineTarget === 'lf') {
    normalizedText = decoded.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  } else if (params.newlineTarget === 'crlf') {
    normalizedText = decoded.replace(/\r\n/g, '\n').replace(/\r/g, '\n').replace(/\n/g, '\r\n');
  }

  let outputBytes: Uint8Array;
  if (params.targetEncoding === 'utf-8') {
    const encoded = new TextEncoder().encode(normalizedText);
    if (params.includeBom) {
      outputBytes = new Uint8Array(3 + encoded.length);
      outputBytes.set([0xef, 0xbb, 0xbf], 0);
      outputBytes.set(encoded, 3);
    } else {
      outputBytes = encoded;
    }
  } else if (params.targetEncoding === 'utf-16le') {
    outputBytes = encodeUtf16Bytes(normalizedText, true, params.includeBom);
  } else {
    outputBytes = encodeUtf16Bytes(normalizedText, false, params.includeBom);
  }

  return {
    detectedBom,
    detectedNewline,
    previewText: normalizedText.slice(0, 8000),
    outputBytes,
    lineCount: normalizedText ? normalizedText.split(/\r\n|\n|\r/).length : 0,
  };
}

// ── Authenticated AES-256-GCM + PBKDF2-HMAC-SHA256 File Container ────────────

const ENCRYPTED_MAGIC_V1 = [0x4e, 0x31, 0x45, 0x4e, 0x43, 0x30, 0x31, 0x00]; // "N1ENC01\0" (legacy, no AAD)
const ENCRYPTED_MAGIC_V2 = [0x4e, 0x31, 0x45, 0x4e, 0x43, 0x30, 0x32, 0x00]; // "N1ENC02\0" (authenticated header AAD)

async function deriveAesGcmKey(
  passphrase: string,
  salt: Uint8Array,
  iterations: number,
  usage: 'encrypt' | 'decrypt'
): Promise<CryptoKey> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error('Web Crypto SubtleCrypto API is unavailable in this runtime.');
  }
  const baseKey = await subtle.importKey(
    'raw',
    new TextEncoder().encode(passphrase),
    { name: 'PBKDF2' },
    false,
    ['deriveKey']
  );
  const saltBuf = new ArrayBuffer(salt.byteLength);
  new Uint8Array(saltBuf).set(salt);
  return await subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: saltBuf,
      iterations,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    [usage]
  );
}

/**
 * Encrypts raw bytes into a versioned authenticated `N1ENC01` container:
 * `[8B magic "N1ENC01\0"][1B saltLen][1B ivLen][4B uint32BE iterations][2B uint16BE nameLen][nameBytes][salt][iv][AES-GCM ciphertext+tag]`
 */
export async function encryptFileAesGcm(params: {
  bytes: Uint8Array;
  originalFilename: string;
  passphrase: string;
}): Promise<{ encryptedBytes: Uint8Array; iterations: number }> {
  if (!params.passphrase) {
    throw new Error('Passphrase is required for encryption.');
  }
  if (params.bytes.byteLength > FILE_STUDIO_LIMITS.maxCryptoFileBytes) {
    throw new Error('File exceeds 100 MB Web Crypto in-memory encryption limit.');
  }
  const cryptoApi = globalThis.crypto;
  if (!cryptoApi?.subtle || typeof cryptoApi.getRandomValues !== 'function') {
    throw new Error('Web Crypto API is required.');
  }

  const iterations = FILE_STUDIO_LIMITS.pbkdf2Iterations;
  const salt = cryptoApi.getRandomValues(new Uint8Array(16));
  const iv = cryptoApi.getRandomValues(new Uint8Array(12));
  const nameBytes = new TextEncoder().encode(params.originalFilename.slice(0, 512));
  const key = await deriveAesGcmKey(params.passphrase, salt, iterations, 'encrypt');

  const headerLen = 8 + 1 + 1 + 4 + 2 + nameBytes.length + salt.length + iv.length;
  const headerBuf = new ArrayBuffer(headerLen);
  const headerBytes = new Uint8Array(headerBuf);
  const headerView = new DataView(headerBuf);
  headerBytes.set(ENCRYPTED_MAGIC_V2, 0);
  headerBytes[8] = salt.length;
  headerBytes[9] = iv.length;
  headerView.setUint32(10, iterations, false);
  headerView.setUint16(14, nameBytes.length, false);
  let hCursor = 16;
  headerBytes.set(nameBytes, hCursor);
  hCursor += nameBytes.length;
  headerBytes.set(salt, hCursor);
  hCursor += salt.length;
  headerBytes.set(iv, hCursor);

  const ivBuf = new ArrayBuffer(iv.byteLength);
  new Uint8Array(ivBuf).set(iv);
  const plainBuf = new ArrayBuffer(params.bytes.byteLength);
  new Uint8Array(plainBuf).set(params.bytes);

  const cipherBuf = await cryptoApi.subtle.encrypt(
    { name: 'AES-GCM', iv: ivBuf, additionalData: headerBuf, tagLength: 128 },
    key,
    plainBuf
  );
  const cipherBytes = new Uint8Array(cipherBuf);

  const container = new Uint8Array(headerLen + cipherBytes.length);
  container.set(headerBytes, 0);
  container.set(cipherBytes, headerLen);

  return { encryptedBytes: container, iterations };
}

function matchesMagic(buf: Uint8Array, magic: readonly number[]): boolean {
  for (let i = 0; i < magic.length; i++) {
    if (buf[i] !== magic[i]) return false;
  }
  return true;
}

export async function decryptFileAesGcm(params: {
  containerBytes: Uint8Array;
  passphrase: string;
}): Promise<{ decryptedBytes: Uint8Array; originalFilename: string; iterations: number }> {
  if (!params.passphrase) {
    throw new Error('Passphrase is required for decryption.');
  }
  const buf = params.containerBytes;
  if (buf.byteLength < 16 + 16 + 12 + 16) {
    throw new Error('Encrypted file is too short or corrupted.');
  }
  const isV2 = matchesMagic(buf, ENCRYPTED_MAGIC_V2);
  const isV1 = !isV2 && matchesMagic(buf, ENCRYPTED_MAGIC_V1);
  if (!isV1 && !isV2) {
    throw new Error('Invalid N1 encrypted container magic header (expected N1ENC02 or N1ENC01).');
  }
  const saltLen = buf[8]!;
  const ivLen = buf[9]!;
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const iterations = view.getUint32(10, false);
  const nameLen = view.getUint16(14, false);
  if (saltLen < 16 || ivLen !== 12 || iterations < 10_000 || iterations > 5_000_000) {
    throw new Error('Unsupported or malformed container KDF parameters.');
  }
  const headerLen = 16 + nameLen + saltLen + ivLen;
  const minRequired = headerLen + 16;
  if (buf.byteLength < minRequired) {
    throw new Error('Encrypted container payload is truncated.');
  }

  let cursor = 16;
  const originalFilename =
    new TextDecoder('utf-8', { fatal: false }).decode(buf.subarray(cursor, cursor + nameLen)) ||
    'decrypted-file.bin';
  cursor += nameLen;
  const salt = buf.subarray(cursor, cursor + saltLen);
  cursor += saltLen;
  const iv = buf.subarray(cursor, cursor + ivLen);
  cursor += ivLen;
  const cipherSlice = buf.subarray(cursor);

  const key = await deriveAesGcmKey(params.passphrase, salt, iterations, 'decrypt');
  const ivBuf = new ArrayBuffer(iv.byteLength);
  new Uint8Array(ivBuf).set(iv);
  const cipherBuf = new ArrayBuffer(cipherSlice.byteLength);
  new Uint8Array(cipherBuf).set(cipherSlice);

  let decryptParams: AesGcmParams = { name: 'AES-GCM', iv: ivBuf, tagLength: 128 };
  if (isV2) {
    const aadBuf = new ArrayBuffer(headerLen);
    new Uint8Array(aadBuf).set(buf.subarray(0, headerLen));
    decryptParams = { name: 'AES-GCM', iv: ivBuf, additionalData: aadBuf, tagLength: 128 };
  }

  try {
    const plainBuf = await globalThis.crypto.subtle.decrypt(
      decryptParams,
      key,
      cipherBuf
    );
    return {
      decryptedBytes: new Uint8Array(plainBuf),
      originalFilename,
      iterations,
    };
  } catch {
    throw new Error('Decryption failed: wrong passphrase or tampered/corrupted ciphertext.');
  }
}
