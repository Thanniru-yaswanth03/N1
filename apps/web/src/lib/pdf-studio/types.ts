export type PdfStudioModeId =
  | 'organize'
  | 'images-to-pdf'
  | 'pdf-to-images'
  | 'extract-text'
  | 'compress'
  | 'annotate'
  | 'metadata';

export interface PdfSourceDocumentRecord {
  id: string;
  sharedAssetId?: string;
  name: string;
  fileSize: number;
  pageCount: number;
  isEncrypted: boolean;
  requiresPassword: boolean;
  password?: string;
  safety: PdfSafetyReport;
}

export interface PdfSafetyReport {
  isValidHeader: boolean;
  fileSize: number;
  pageCount: number;
  isEncrypted: boolean;
  hasEmbeddedJavaScript: boolean;
  hasOpenAction: boolean;
  hasLaunchAction: boolean;
  hasExternalUriActions: boolean;
  hasEmbeddedFiles: boolean;
  hasAcroForm: boolean;
  hasOutlines: boolean;
  hasDigitalSignatures: boolean;
  metadata: PdfMetadataFields;
  warnings: string[];
}

export interface PdfMetadataFields {
  title: string;
  author: string;
  subject: string;
  keywords: string;
  creator: string;
  producer: string;
}

export interface PdfMetadataConfig {
  fields: PdfMetadataFields;
  stripAll: boolean;
  updateOnExport: boolean;
}

export type PdfRotationDeg = 0 | 90 | 180 | 270;

export interface PdfPagePlanItem {
  id: string;
  kind: 'source-page' | 'blank';
  sourceDocId?: string;
  sourceName: string;
  /** 0-based page index inside sourceDocId when kind === 'source-page' */
  sourcePageIndex: number;
  /** Displayed 1-based source reference label */
  sourcePageNumber: number;
  widthPt: number;
  heightPt: number;
  /** Intrinsic PDF /Rotate angle (0 | 90 | 180 | 270) stored in the source file */
  intrinsicRotationDeg?: PdfRotationDeg;
  /** Relative added rotation on top of any innate source rotation */
  addedRotationDeg: PdfRotationDeg;
  selected: boolean;
  blankBackgroundHex?: string;
}

export type PdfAnnotationKind = 'text' | 'highlight' | 'rect' | 'drawing' | 'signature';

export interface PdfAnnotationItem {
  id: string;
  /** Target planned page IDs, or 'all' when applied across active page plan */
  targetPageId: string | 'all';
  kind: PdfAnnotationKind;
  /** Top-left normalized coordinates (0..1) relative to rendered visual page orientation */
  x: number;
  y: number;
  width: number;
  height: number;
  colorHex: string;
  opacity: number;
  strokeWidthPt?: number;
  text?: string;
  fontSizePt?: number;
  /** Relative stroke polyline for freehand drawings / drawn signatures (0..1 inside annotation box) */
  points?: Array<[number, number]>;
  signatureKind?: 'typed' | 'drawn' | 'image';
  signatureImageDataUrl?: string;
  signatureImageBytes?: Uint8Array;
  signatureImageMime?: 'image/png' | 'image/jpeg';
}

export interface PdfPageNumbersConfig {
  enabled: boolean;
  position: 'bottom-center' | 'bottom-right' | 'bottom-left' | 'top-right';
  format: 'number-only' | 'page-n' | 'n-of-total';
  startAt: number;
  fontSizePt: number;
  colorHex: string;
  opacity: number;
  pageRangeExpr: string;
}

export interface PdfHeaderFooterConfig {
  enabled: boolean;
  headerText: string;
  footerText: string;
  fontSizePt: number;
  colorHex: string;
  opacity: number;
  pageRangeExpr: string;
}

export interface PdfWatermarkConfig {
  enabled: boolean;
  kind: 'text' | 'image';
  text: string;
  fontSizePt: number;
  colorHex: string;
  opacity: number;
  rotationDeg: number;
  tiled: boolean;
  scalePct: number;
  pageRangeExpr: string;
  imageBytes?: Uint8Array;
  imageMime?: 'image/png' | 'image/jpeg';
  imageName?: string;
}

export interface PdfCompressionConfig {
  mode: 'lossless-structural' | 'rasterized-recompress';
  rasterDpi: 72 | 110 | 150 | 200;
  jpegQuality: number;
}

export interface PdfCompressionOutcome {
  outputBlob: Blob;
  filename: string;
  originalBytes: number;
  outputBytes: number;
  bytesDelta: number;
  percentSaved: number;
  increasedSize: boolean;
  preservedSelectableText: boolean;
  pageCount: number;
  modeUsed: PdfCompressionConfig['mode'];
  note: string;
}

export type PdfImagesPageSize = 'fit' | 'a4' | 'letter' | 'custom';

export interface PdfFromImagesConfig {
  pageSize: PdfImagesPageSize;
  customWidthPt: number;
  customHeightPt: number;
  orientation: 'auto' | 'portrait' | 'landscape';
  marginPt: number;
  backgroundHex: string;
  fitMode: 'contain' | 'cover';
}

export interface PdfImageQueueEntry {
  id: string;
  name: string;
  file: File;
  width: number;
  height: number;
  detectedFormat: string;
}

export interface PdfToImagesConfig {
  format: 'png' | 'jpeg' | 'webp';
  dpi: 72 | 150 | 200 | 300;
  quality: number;
  scope: 'all' | 'selected' | 'range';
  pageRangeExpr: string;
}

export interface PdfRenderedPageImage {
  pageNumber: number;
  filename: string;
  width: number;
  height: number;
  byteSize: number;
  signatureHex: string;
  blob: Blob;
}

export interface PdfExtractedPageText {
  pageNumber: number;
  charCount: number;
  hasEmbeddedText: boolean;
  text: string;
}

export interface PdfTextExtractionResult {
  documentName: string;
  totalPagesEvaluated: number;
  totalChars: number;
  scannedPagesCount: number;
  scannedPageNumbers: number[];
  ocrNote?: string;
  pages: PdfExtractedPageText[];
  plainText: string;
  jsonReport: string;
}

export interface PdfDocumentRecipeSnapshot {
  pages: PdfPagePlanItem[];
  annotations: PdfAnnotationItem[];
  pageNumbers: PdfPageNumbersConfig;
  headerFooter: PdfHeaderFooterConfig;
  watermark: PdfWatermarkConfig;
  metadata: PdfMetadataConfig;
}

export interface PdfSplitOutputResult {
  archiveBlob: Blob;
  archiveFilename: string;
  partCount: number;
  totalPageCount: number;
  filenames: string[];
}
