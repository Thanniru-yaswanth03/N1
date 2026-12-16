export type OcrLanguageCode = 'eng' | 'hin' | 'tel';

export interface OcrLanguageMetadata {
  code: OcrLanguageCode;
  label: string;
  nativeLabel: string;
  /** Exact gzipped traineddata.gz byte size on jsDelivr (@tesseract.js-data/4.0.0_best_int). */
  gzippedBytes: number;
  unpackedBytes: number;
  gzippedLabel: string;
  unpackedLabel: string;
  searchablePdfSupport: 'full' | 'embedded-text-limited';
  notes: string;
}

export const OCR_LANGUAGE_META: Record<OcrLanguageCode, OcrLanguageMetadata> = {
  eng: {
    code: 'eng',
    label: 'English',
    nativeLabel: 'English',
    gzippedBytes: 2_952_873,
    unpackedBytes: 13_876_967,
    gzippedLabel: '2.82 MB gz',
    unpackedLabel: '13.2 MB cached',
    searchablePdfSupport: 'full',
    notes: 'Full invisible text-layer embedding supported in Searchable PDF export.',
  },
  hin: {
    code: 'hin',
    label: 'Hindi (Devanagari)',
    nativeLabel: 'हिन्दी',
    gzippedBytes: 1_389_692,
    unpackedBytes: 2_792_417,
    gzippedLabel: '1.33 MB gz',
    unpackedLabel: '2.66 MB cached',
    searchablePdfSupport: 'embedded-text-limited',
    notes: 'Full Unicode output in TXT/JSON; searchable PDF layer skips non-WinAnsi Devanagari glyphs.',
  },
  tel: {
    code: 'tel',
    label: 'Telugu',
    nativeLabel: 'తెలుగు',
    gzippedBytes: 1_735_518,
    unpackedBytes: 3_480_818,
    gzippedLabel: '1.66 MB gz',
    unpackedLabel: '3.32 MB cached',
    searchablePdfSupport: 'embedded-text-limited',
    notes: 'Full Unicode output in TXT/JSON; searchable PDF layer skips non-WinAnsi Telugu glyphs.',
  },
};

export const SUPPORTED_OCR_LANGUAGES: readonly OcrLanguageCode[] = ['eng', 'hin', 'tel'];

export interface OcrCropRect {
  /** Normalized 0..1 coordinates relative to rotated source image */
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface OcrPreprocessConfig {
  rotationDeg: 0 | 90 | 180 | 270;
  grayscale: boolean;
  /** -100 to 100 (0 = unchanged) */
  contrast: number;
  thresholdEnabled: boolean;
  /** 0..255 binary threshold cutoff */
  threshold: number;
  cropNorm: OcrCropRect | null;
  /** Scale multiplier when rendering PDF pages (1.25 - 2.5) */
  pdfRenderScale: number;
  /** Extract existing embedded PDF text before raster OCR */
  preferEmbeddedPdfText: boolean;
  preserveInterwordSpaces: boolean;
}

export interface OcrBoundingBox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface OcrWordBox {
  text: string;
  /** 0..100 genuine Tesseract confidence or null when unavailable */
  confidence: number | null;
  bbox: OcrBoundingBox;
}

export interface OcrLineBox {
  text: string;
  confidence: number | null;
  bbox: OcrBoundingBox;
  words: OcrWordBox[];
}

export interface OcrPageResult {
  pageIndex: number;
  pageNumber: number;
  sourceName: string;
  kind: 'image' | 'pdf-page';
  extractionMethod: 'ocr' | 'embedded-pdf-text';
  languages: OcrLanguageCode[];
  /** Pixel width/height of the processed image (or PDF render) that bboxes correspond to */
  width: number;
  height: number;
  /** Raw recognized text */
  text: string;
  /** User-editable text initialized from text */
  editedText: string;
  /** 0..100 genuine page confidence or null for embedded PDF text / unsupported */
  confidence: number | null;
  lines: OcrLineBox[];
  words: OcrWordBox[];
  durationMs: number;
  /** Preview PNG blob URL/asset id for original vs recognized compare */
  processedAssetId?: string;
  warnings: string[];
}

export interface OcrSourceItem {
  id: string;
  assetId: string;
  filename: string;
  mimeType: string;
  size: number;
  kind: 'image' | 'pdf';
  pageCount: number;
  selectedPdfPages: number[];
  pdfEncrypted?: boolean;
  pages: OcrPageResult[];
  status: 'ready' | 'processing' | 'done' | 'error' | 'cancelled';
  error?: string;
}

export interface OcrWorkerProgress {
  stage: 'idle' | 'loading-core' | 'downloading-lang' | 'preprocessing' | 'recognizing' | 'exporting';
  progress: number;
  message: string;
  activePage?: number;
  totalPages?: number;
}

export interface OcrLanguageCacheStatus {
  code: OcrLanguageCode;
  cachedLocally: boolean;
}
