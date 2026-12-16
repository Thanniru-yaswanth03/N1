import type {
  AaeParsedData,
  ExifSummary,
  InputImageFormat,
  OutputImageFormat,
} from '../image-converter/types';

export type StudioOutputFormat = OutputImageFormat | 'ico';

export type ImageFormat = Exclude<InputImageFormat, 'aae' | 'unknown'> | 'svg' | 'ico';

export type ImageOrientation = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

export interface ImageDimensions {
  width: number;
  height: number;
}

export interface DecoderCapability {
  format: ImageFormat;
  label: string;
  supported: boolean;
  mechanism: 'native-bitmap' | 'libheif-wasm' | 'utif2-js' | 'svg-sandboxed-raster';
  supportsTransparency: boolean;
  supportsAnimation: boolean;
  animationPolicy: 'first-frame-only' | 'static-only';
  notes: string;
}

export interface EncoderCapability {
  format: StudioOutputFormat;
  mimeType: string;
  label: string;
  extension: string;
  supported: boolean;
  mechanism: 'native-canvas' | 'bmp-encoder-ts' | 'ico-png-ts';
  supportsLossyQuality: boolean;
  supportsTransparency: boolean;
  supportsMetadataEmbedding: boolean;
  metadataNote?: string;
  notes: string;
}

export interface CodecCapabilityMatrix {
  decoders: Record<ImageFormat, DecoderCapability>;
  encoders: Record<StudioOutputFormat, EncoderCapability>;
  probedAtIso: string;
  lowMemoryRecommended: boolean;
  recommendedConcurrency: number;
  opfsSupported: boolean;
  fileSystemAccessSupported: boolean;
  directoryUploadSupported: boolean;
  hardwareConcurrency: number;
  deviceMemoryGB: number | null;
}

export type StudioModeId =
  | 'convert'
  | 'resize'
  | 'crop'
  | 'adjust'
  | 'compress'
  | 'watermark'
  | 'privacy'
  | 'analyze'
  | 'collage'
  | 'export';

export type ResampleQuality = 'high' | 'medium' | 'pixelated';

export type ResizeMode =
  | 'original'
  | 'dimensions'
  | 'percentage'
  | 'long-edge'
  | 'short-edge'
  | 'fit-bounds';

export interface ResizeConfiguration {
  enabled: boolean;
  mode: ResizeMode;
  width?: number;
  height?: number;
  percentage?: number;
  maxEdge?: number;
  maintainAspectRatio: boolean;
  preventUpscaling: boolean;
  padToExactDimensions: boolean;
  padColor: string;
  resampling: ResampleQuality;
}

export type CropAspectPreset =
  | 'free'
  | 'original'
  | '1:1'
  | '4:5'
  | '16:9'
  | '9:16'
  | '3:2'
  | '4:3';

export interface CropConfiguration {
  enabled: boolean;
  /** Normalized 0..1 coordinates against orientation-normalized source dimensions */
  x: number;
  y: number;
  width: number;
  height: number;
  aspectPreset: CropAspectPreset;
  /** Orthogonal rotation degrees */
  rotateDeg: 0 | 90 | 180 | 270;
  /** Fine straighten angle -45..45 degrees */
  straightenDeg: number;
  flipHorizontal: boolean;
  flipVertical: boolean;
  rotationFillColor: string;
}

export interface AdjustmentsConfiguration {
  enabled: boolean;
  brightness: number; // -100..100
  contrast: number; // -100..100
  saturation: number; // -100..100
  exposure: number; // -100..100
  gamma: number; // 0.25..2.5 (1.0 default)
  warmth: number; // -100..100 (temperature shift)
  vibrance: number; // -100..100
  highlights: number; // -100..100
  shadows: number; // -100..100
  sharpen: number; // 0..100
  blur: number; // 0..20 px
  grayscale: boolean;
  sepia: boolean;
  invert: boolean;
}

export interface CompressionConfiguration {
  format: StudioOutputFormat;
  quality: number; // 1..100
  losslessPngOrBmp: boolean;
  targetSizeEnabled: boolean;
  targetSizeKb?: number;
  allowResizeFallbackForTarget: boolean;
  matteBackground: string;
}

export type WatermarkPositionPreset =
  | 'top-left'
  | 'top-right'
  | 'bottom-left'
  | 'bottom-right'
  | 'center'
  | 'custom'
  | 'tiled';

export interface WatermarkConfiguration {
  enabled: boolean;
  kind: 'text' | 'image';
  text: string;
  fontFamily: 'sans-serif' | 'serif' | 'monospace';
  fontSizePct: number; // 1.5..12% of shorter edge
  color: string;
  opacity: number; // 0.05..1
  rotationDeg: number; // -45..45
  position: WatermarkPositionPreset;
  customX: number; // 0..1
  customY: number; // 0..1
  marginPct: number; // 1..12%
  shadow: boolean;
  outline: boolean;
  imageAssetId?: string;
  imageScalePct: number; // 5..60% of canvas width
  tileSpacingPct: number; // 18..60%
}

export interface RedactionRegion {
  id: string;
  /** Normalized 0..1 against cropped & rotated stage */
  x: number;
  y: number;
  width: number;
  height: number;
  mode: 'solid' | 'pixelate' | 'blur';
  color: string;
  blockSize?: number;
}

export interface RedactionConfiguration {
  enabled: boolean;
  regions: RedactionRegion[];
}

export type MetadataPolicyMode = 'strip-all' | 'strip-location' | 'preserve-supported' | 'custom';

export interface MetadataPolicy {
  mode: MetadataPolicyMode;
  stripGps: boolean;
  stripCameraDetails: boolean;
  stripTimestamps: boolean;
  stripAuthorAndSoftware: boolean;
  stripEmbeddedThumbnail: boolean;
  preserveIccProfileHint: boolean;
  /** Automatically forced true when opaque redaction or privacy scrub is enabled */
  flattenedPrivacyLock: boolean;
}

export type CollisionPolicy = 'auto-rename' | 'skip' | 'overwrite';

export interface ExportConfiguration {
  prefix: string;
  suffix: string;
  preserveOriginalFilename: boolean;
  addSequentialNumbers: boolean;
  preserveFolderStructure: boolean;
  collisionPolicy: CollisionPolicy;
  includeManifest: boolean;
  includeSensitiveMetadataInReport: boolean;
}

export interface BatchConfiguration {
  concurrency: number;
  lowMemoryMode: boolean;
  skipExactDuplicates: boolean;
  applyExperimentalAae: boolean;
  continueOnError: boolean;
}

export type EditOperationKind =
  | 'crop-transform'
  | 'resize'
  | 'adjust'
  | 'redact'
  | 'watermark'
  | 'compress'
  | 'metadata';

export interface EditOperation {
  id: string;
  kind: EditOperationKind;
  enabled: boolean;
  order: number;
}

export interface EditRecipe {
  version: 1;
  crop: CropConfiguration;
  resize: ResizeConfiguration;
  adjustments: AdjustmentsConfiguration;
  compression: CompressionConfiguration;
  watermark: WatermarkConfiguration;
  redaction: RedactionConfiguration;
  metadataPolicy: MetadataPolicy;
}

export interface ImageAsset {
  id: string;
  sharedAssetId?: string;
  name: string;
  relativePath: string;
  fileSize: number;
  detectedFormat: ImageFormat | 'aae' | 'unknown';
  declaredExtension: string;
  extensionMismatch: boolean;
  isAnimated?: boolean;
  animationFrameCount?: number;
  dimensions?: ImageDimensions;
  orientation?: ImageOrientation;
  exif?: ExifSummary;
  sha256?: string;
  pHashHex?: string;
  aaeData?: AaeParsedData;
  matchedAaeName?: string;
  aaeMatchStatus?: 'none' | 'matched' | 'missing-original' | 'ambiguous';
  status: 'ready' | 'queued' | 'processing' | 'done' | 'failed' | 'skipped' | 'cancelled';
  errorMessage?: string;
  selected: boolean;
  recipeOverride?: EditRecipe;
  output?: ImageProcessingResult;
}

export interface ImageProcessingResult {
  assetId: string;
  outputAssetId?: string;
  outputName: string;
  outputFormat: StudioOutputFormat;
  outputMime: string;
  inputDimensions: ImageDimensions;
  outputDimensions: ImageDimensions;
  originalBytes: number;
  outputBytes: number;
  bytesDelta: number;
  percentSaved: number;
  processingMs: number;
  qualityUsed: number;
  targetSizeRequestedKb?: number;
  targetAchieved?: boolean;
  compressionIterations?: number;
  metadataPolicyApplied: MetadataPolicyMode;
  gpsRemovedVerified: boolean;
  metadataStrippedVerified: boolean;
  redactedRegionsApplied: number;
  watermarkApplied: boolean;
  animationNote?: string;
  experimentalAaeApplied?: boolean;
  experimentalAaeNote?: string;
  verifiedSignatureHex: string;
  warnings: string[];
  outputBlob?: Blob;
}

export interface DuplicateGroupResult {
  groupId: string;
  sha256: string;
  byteSize: number;
  assetIds: string[];
  assetNames: string[];
}

export interface SimilarityGroupResult {
  groupId: string;
  anchorAssetId: string;
  members: Array<{
    assetId: string;
    name: string;
    hammingDistance: number;
    similarityScorePct: number;
    dimensions?: ImageDimensions;
    fileSize: number;
  }>;
  disclaimer: string;
}

export interface ColorSwatchResult {
  hex: string;
  r: number;
  g: number;
  b: number;
  a: number;
  hsl: string;
  proportionPct: number;
  label: string;
}

export interface CollageLayoutConfig {
  mode: '2-up-horizontal' | '2-up-vertical' | '3-up-grid' | '4-up-grid' | 'custom-grid';
  rows: number;
  columns: number;
  width: number;
  height: number;
  paddingPx: number;
  spacingPx: number;
  backgroundColor: string;
  fitMode: 'cover' | 'contain';
  outputFormat: StudioOutputFormat;
  quality: number;
}
