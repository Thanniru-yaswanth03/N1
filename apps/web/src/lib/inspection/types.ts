import type { AssetReference } from '../processing/types';

export type DetectedFormatCategory =
  | 'image'
  | 'document'
  | 'data'
  | 'text'
  | 'archive'
  | 'audio'
  | 'video'
  | 'unknown';

export type DetectionConfidence =
  | 'verified-signature'
  | 'probable-format'
  | 'extension-only'
  | 'unknown'
  | 'extension-mismatch'
  | 'malformed';

export interface FormatDetectionResult {
  formatId: string;
  formatLabel: string;
  category: DetectedFormatCategory;
  declaredExtension: string;
  declaredMime: string;
  detectedMime: string;
  confidence: DetectionConfidence;
  signatureHex: string;
  containerNote?: string;
  isMismatch: boolean;
  isMalformed: boolean;
  warnings: string[];
}

export interface ImageInspectionDetails {
  width: number;
  height: number;
  megapixels: number;
  aspectRatio: string;
  bitDepth?: number;
  colorModel?: string;
  hasTransparency?: boolean;
  isAnimated?: boolean;
  orientation?: number;
  hasColorProfile?: boolean;
  hasGpsMetadata: boolean;
  estimatedDecodedRamBytes: number;
  cameraMake?: string;
  cameraModel?: string;
  dateTaken?: string;
  exposureTime?: string;
  fNumber?: number;
  iso?: number;
}

export interface PdfInspectionDetails {
  pdfVersion: string;
  pageCount: number | null;
  pageDimensions?: string;
  title?: string;
  author?: string;
  creator?: string;
  producer?: string;
  creationDate?: string;
  modificationDate?: string;
  isEncrypted: boolean;
  hasFormFields?: boolean;
  hasJavaScriptMarkers?: boolean;
  hasAttachmentMarkers?: boolean;
}

export interface MediaInspectionDetails {
  kind: 'audio' | 'video';
  durationSeconds?: number;
  width?: number;
  height?: number;
  container: string;
  codecHint?: string;
  audioChannels?: number;
  sampleRateHz?: number;
  bitsPerSample?: number;
  estimatedBitrateKbps?: number;
  browserPlayable: boolean;
  limitationNote?: string;
}

export interface TextInspectionDetails {
  encoding: string;
  bom: 'none' | 'UTF-8' | 'UTF-16 LE' | 'UTF-16 BE';
  newlineFormat: 'LF' | 'CRLF' | 'CR' | 'Mixed' | 'Single-line';
  lineCount: number;
  charCount: number;
  wordCount: number;
  isSampled: boolean;
  sampledBytes: number;
  jsonValid?: boolean;
  jsonSummary?: string;
  xmlValid?: boolean;
  xmlSummary?: string;
  csvDelimiter?: string;
  csvColumns?: number;
}

export interface ArchiveEntrySummary {
  name: string;
  compressedBytes: number;
  uncompressedBytes: number;
  unsafePath: boolean;
}

export interface ArchiveInspectionDetails {
  format: 'zip' | 'tar' | 'gzip' | 'rar' | '7z';
  entryCount: number | null;
  entriesTruncated: boolean;
  totalCompressedBytes: number;
  totalUncompressedBytes: number;
  bombRisk: boolean;
  unsafePathsCount: number;
  entries: ArchiveEntrySummary[];
  note?: string;
}

export interface AaeInspectionDetails {
  plistFormat: 'xml' | 'binary' | 'unknown';
  formatIdentifier?: string;
  formatVersion?: string;
  adjustmentCount: number;
  summaryText: string;
  matchStatus: 'matched' | 'missing' | 'ambiguous';
  candidateIds: string[];
  matchedOriginalId?: string;
}

export interface ChecksumRecord {
  sha256: string;
  sha512: string;
  sha1Legacy?: string;
  md5Legacy?: string;
  bytesHashed: number;
  computedAt: number;
  durationMs: number;
  matchesExpected?: boolean | null;
}

export interface ToolRecommendation {
  slug: string;
  title: string;
  reason: string;
  compatible: boolean;
  unavailableReason?: string;
  requiresMultiSelect?: boolean;
}

export interface InspectedFileRecord {
  id: string;
  file: File;
  name: string;
  extension: string;
  size: number;
  declaredMimeType: string;
  lastModified: number;
  relativePath?: string;
  assetRef?: AssetReference;
  detection: FormatDetectionResult;
  image?: ImageInspectionDetails;
  pdf?: PdfInspectionDetails;
  media?: MediaInspectionDetails;
  text?: TextInspectionDetails;
  archive?: ArchiveInspectionDetails;
  aae?: AaeInspectionDetails;
  checksums?: ChecksumRecord;
  checksumStatus: 'idle' | 'queued' | 'hashing' | 'done' | 'cancelled' | 'error';
  checksumProgress: number;
  checksumError?: string;
  duplicateGroupId?: string;
  status: 'pending' | 'inspecting' | 'ready' | 'error';
  error?: string;
  inspectedAt?: number;
  sensitiveMetadataFlags: string[];
  recommendations: ToolRecommendation[];
}
