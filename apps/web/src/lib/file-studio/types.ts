export type FileStudioSection =
  | 'rename'
  | 'archive'
  | 'analyze'
  | 'duplicates'
  | 'integrity'
  | 'organize'
  | 'text'
  | 'crypto';

export const FILE_STUDIO_LIMITS = {
  maxStagedFiles: 2_000,
  maxZipEntries: 5_000,
  maxZipUncompressedBytes: 250 * 1024 * 1024, // 250 MB decompression bomb limit
  maxZipCompressionRatio: 100,
  maxCryptoFileBytes: 100 * 1024 * 1024, // 100 MB in-memory Web Crypto limit
  maxTextUtilityBytes: 25 * 1024 * 1024, // 25 MB text transform limit
  pbkdf2Iterations: 210_000,
} as const;

export interface StagedStudioFile {
  id: string;
  file: File;
  name: string;
  relativePath: string;
  size: number;
  lastModified: number;
  mimeType: string;
  assetId?: string;
}

export interface BatchRenameConfig {
  prefix: string;
  suffix: string;
  find: string;
  replace: string;
  useRegex: boolean;
  startNumber: number;
  paddingDigits: number;
  appendSequence: boolean;
  nameCase: 'preserve' | 'lower' | 'upper';
  extCase: 'preserve' | 'lower' | 'upper';
  preserveFolderPaths: boolean;
}

export interface RenamePreviewRow {
  fileId: string;
  originalName: string;
  originalPath: string;
  newName: string;
  newPath: string;
  collisionResolved: boolean;
}

export interface SafeArchiveEntryInfo {
  name: string;
  compressedBytes: number;
  uncompressedBytes: number;
  unsafePath: boolean;
  isDirectory: boolean;
}

export interface SafeArchiveInspectResult {
  entries: SafeArchiveEntryInfo[];
  totalCompressedBytes: number;
  totalUncompressedBytes: number;
  unsafePathsCount: number;
  bombRisk: boolean;
  rejectionReason?: string;
}

export interface FolderBreakdownRow {
  folder: string;
  fileCount: number;
  totalBytes: number;
}

export interface TypeBreakdownRow {
  extension: string;
  fileCount: number;
  totalBytes: number;
}

export interface FolderAnalysisReport {
  totalFiles: number;
  totalBytes: number;
  byFolder: FolderBreakdownRow[];
  byExtension: TypeBreakdownRow[];
  largestFiles: Array<{ id: string; relativePath: string; size: number }>;
}

export interface DuplicateGroup {
  groupId: string;
  sha256: string;
  sizeBytes: number;
  fileIds: string[];
  paths: string[];
  reclaimableBytes: number;
}

export interface DuplicateScanResult {
  totalFiles: number;
  sizeBucketsChecked: number;
  filesHashed: number;
  groups: DuplicateGroup[];
  duplicateFilesCount: number;
  reclaimableBytes: number;
}

export interface FileChecksumEntry {
  fileId: string;
  relativePath: string;
  size: number;
  sha256: string;
  sha512: string;
}

export type OrganizationStrategy = 'type' | 'date' | 'size' | 'custom-pattern';

export interface OrganizationPlanRow {
  fileId: string;
  originalPath: string;
  targetFolder: string;
  targetPath: string;
  collisionResolved: boolean;
}

export type TextTargetEncoding = 'utf-8' | 'utf-16le' | 'utf-16be';
export type TextNewlineTarget = 'preserve' | 'lf' | 'crlf';

export interface TextTransformResult {
  detectedBom: 'none' | 'UTF-8' | 'UTF-16 LE' | 'UTF-16 BE';
  detectedNewline: 'LF' | 'CRLF' | 'CR' | 'Mixed' | 'Single-line';
  previewText: string;
  outputBytes: Uint8Array;
  lineCount: number;
}
