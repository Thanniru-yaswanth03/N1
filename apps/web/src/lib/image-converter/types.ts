/**
 * Core types and interfaces for N1 Universal Batch Image Converter.
 * Zero-server-upload, modular client-side processing architecture.
 */

export type InputImageFormat =
  | 'heic'
  | 'heif'
  | 'jpg'
  | 'jpeg'
  | 'png'
  | 'webp'
  | 'bmp'
  | 'avif'
  | 'tiff'
  | 'gif'
  | 'aae'
  | 'unknown';

export type OutputImageFormat = 'jpg' | 'jpeg' | 'png' | 'webp' | 'avif' | 'bmp';

export type ResizeMode = 'original' | 'custom' | 'percentage';

export type ResizeFitMode = 'contain' | 'cover' | 'stretch' | 'fit-within';

export type MetadataMode = 'strip-all' | 'preserve-no-gps' | 'preserve-all';

export type RotationDegrees = 0 | 90 | 180 | 270;

export type QueueItemStatus =
  | 'pending'
  | 'decoding'
  | 'converting'
  | 'completed'
  | 'failed'
  | 'skipped'
  | 'aae-sidecar';

export type AaeMatchStatus =
  | 'Original image matched'
  | 'Original image missing'
  | 'Ambiguous original match';

export interface ConversionSettings {
  outputFormat: OutputImageFormat;
  /** 1..100 for lossy encoders (JPG, JPEG, WebP, AVIF); ignored by lossless PNG & BMP */
  quality: number;
  resizeMode: ResizeMode;
  targetWidth: number;
  targetHeight: number;
  scalePercent: number;
  maintainAspectRatio: boolean;
  fitMode: ResizeFitMode;
  rotation: RotationDegrees;
  flipHorizontal: boolean;
  flipVertical: boolean;
  /** Keep alpha transparency when supported by target format; otherwise flatten with backgroundColor */
  preserveTransparency: boolean;
  backgroundColor: string;
  /** Filename configuration */
  preserveOriginalFilename: boolean;
  filenamePrefix: string;
  filenameSuffix: string;
  sequentialNaming: boolean;
  sequentialStart: number;
  /** Metadata handling */
  metadataMode: MetadataMode;
  /** Experimental AAE adjustment rendering when image has matched AAE sidecar */
  applyExperimentalAaeAdjustments: boolean;
}

export type PerFileSettingsOverride = Partial<
  Pick<
    ConversionSettings,
    | 'outputFormat'
    | 'quality'
    | 'resizeMode'
    | 'targetWidth'
    | 'targetHeight'
    | 'scalePercent'
    | 'maintainAspectRatio'
    | 'fitMode'
    | 'rotation'
    | 'flipHorizontal'
    | 'flipVertical'
    | 'preserveTransparency'
    | 'backgroundColor'
    | 'metadataMode'
    | 'applyExperimentalAaeAdjustments'
  >
>;

export interface FormatDetectionResult {
  detectedFormat: InputImageFormat;
  mimeType: string;
  claimedExtension: string;
  extensionMismatch: boolean;
  isAnimated: boolean;
  isValidSignature: boolean;
  signatureSummary: string;
  warning?: string;
}

export interface ImageDimensions {
  width: number;
  height: number;
}

export interface AaeAdjustmentOperation {
  identifier: string;
  formatVersion?: string;
  enabled: boolean;
  settings: Record<string, unknown>;
  isRenderable: boolean;
  renderCategory?: 'crop' | 'straighten' | 'orientation' | 'color-tone' | 'filter' | 'opaque';
}

export interface AaeParsedData {
  format: 'xml-plist' | 'binary-plist' | 'unknown';
  adjustmentFormatIdentifier?: string;
  adjustmentFormatVersion?: string;
  adjustmentBaseVersion?: number;
  adjustmentEditorBundleID?: string;
  adjustmentRenderTypes?: number;
  adjustmentTimestamp?: string;
  rawPlist: Record<string, unknown>;
  operations: AaeAdjustmentOperation[];
  hasDecodableAdjustments: boolean;
  hasUnsupportedOpaqueAdjustments: boolean;
  unsupportedReasons: string[];
  rawAdjustmentDataLength: number;
  warnings: string[];
}

export interface AaeMatchInfo {
  status: AaeMatchStatus;
  matchedImageId: string | null;
  candidateImageIds: string[];
  manualOverride: boolean;
  reason: string;
}

export interface ExifSummary {
  make?: string;
  model?: string;
  lensModel?: string;
  dateTimeOriginal?: string;
  orientation?: number;
  exposureTime?: string;
  fNumber?: number;
  iso?: number;
  focalLength?: number;
  hasGps: boolean;
  gpsLatitude?: number;
  gpsLongitude?: number;
  colorSpace?: string;
  rawTagsCount: number;
}

export interface QueueItem {
  id: string;
  file: File;
  name: string;
  relativePath: string;
  relativeDir: string;
  size: number;
  lastModified: number;
  detection: FormatDetectionResult;
  status: QueueItemStatus;
  selected: boolean;
  progress: number;
  error?: string;
  warning?: string;
  /** Optional content SHA-256 fingerprint for deduplication */
  contentHash?: string;
  /** Natural dimensions before any conversion transforms */
  dimensions?: ImageDimensions;
  /** Parsed EXIF summary if extracted */
  exif?: ExifSummary;
  /** Lightweight thumbnail Object URL created lazily for visible rows */
  thumbnailUrl?: string;
  /** Populated if file is an Apple AAE sidecar */
  aaeData?: AaeParsedData;
  aaeMatch?: AaeMatchInfo;
  /** If an image is associated with one or more AAE sidecar IDs */
  linkedAaeIds?: string[];
  /** Per-file conversion override settings */
  overrideSettings?: PerFileSettingsOverride;
  /** Conversion result metadata */
  outputName?: string;
  outputRelativePath?: string;
  outputFormat?: OutputImageFormat;
  outputMime?: string;
  outputSize?: number;
  outputDimensions?: ImageDimensions;
  processingMs?: number;
  metadataPreserved?: boolean;
  gpsStripped?: boolean;
  experimentalAaeApplied?: boolean;
  experimentalAaeNote?: string;
  /** Storage location: either OPFS file key or in-memory Blob */
  opfsKey?: string;
  outputBlob?: Blob;
}

export interface BrowserCapabilities {
  canvasSupported: boolean;
  offscreenCanvasSupported: boolean;
  createImageBitmapSupported: boolean;
  webWorkerSupported: boolean;
  opfsSupported: boolean;
  fileSystemAccessSupported: boolean;
  directoryUploadSupported: boolean;
  deviceMemoryGB: number | null;
  hardwareConcurrency: number;
  recommendedConcurrency: number;
  recommendedLowMemoryMode: boolean;
  encoders: Record<OutputImageFormat, boolean>;
  nativeDecoders: {
    heic: boolean;
    avif: boolean;
    webp: boolean;
  };
}

export interface BatchProgressStats {
  totalConvertible: number;
  completedCount: number;
  failedCount: number;
  skippedCount: number;
  activeCount: number;
  isRunning: boolean;
  isPaused: boolean;
  startedAt: number | null;
  elapsedMs: number;
  estimatedRemainingMs: number | null;
  throughputBytesPerSec: number;
  throughputItemsPerSec: number;
  processedInputBytes: number;
  totalConvertibleBytes: number;
}

export interface ConversionSummaryReport {
  generatedAt: string;
  totalImportedFiles: number;
  convertibleImages: number;
  successfullyConverted: number;
  failedConversions: number;
  skippedFiles: number;
  matchedAaeFiles: number;
  unmatchedAaeFiles: number;
  ambiguousAaeFiles: number;
  originalCombinedSize: number;
  convertedCombinedSize: number;
  actualSavingsBytes: number;
  actualSavingsPercent: number;
  totalProcessingDurationMs: number;
  lowMemoryModeUsed: boolean;
  storageBackend: 'opfs' | 'memory' | 'direct-disk';
  items: Array<{
    name: string;
    relativePath: string;
    inputFormat: InputImageFormat;
    outputFormat?: OutputImageFormat;
    status: QueueItemStatus;
    originalSize: number;
    convertedSize?: number;
    processingMs?: number;
    error?: string;
    warning?: string;
  }>;
}
