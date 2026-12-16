import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import type Tesseract from 'tesseract.js';
import {
  extractEmbeddedPdfText,
  openPdfJsDocument,
  renderPdfJsPageToBlob,
} from '../pdf-studio/renderer';
import {
  OCR_LOW_MEM_DIMENSION_PX,
  OCR_MAX_SAFE_DIMENSION_PX,
  preprocessImageBlob,
} from './preprocessing';
import {
  OCR_LANGUAGE_META,
  SUPPORTED_OCR_LANGUAGES,
  type OcrBoundingBox,
  type OcrLanguageCacheStatus,
  type OcrLanguageCode,
  type OcrLineBox,
  type OcrPageResult,
  type OcrPreprocessConfig,
  type OcrWordBox,
  type OcrWorkerProgress,
} from './types';

export const OCR_IDLE_WORKER_TIMEOUT_MS = 45_000;
export const OCR_PDF_LOW_MEM_MAX_SCALE = 1.5;

export function resolveLanguageString(languages: readonly OcrLanguageCode[]): string {
  const valid = new Set<OcrLanguageCode>();
  for (const lang of languages) {
    if (SUPPORTED_OCR_LANGUAGES.includes(lang)) {
      valid.add(lang);
    }
  }
  if (valid.size === 0) {
    return 'eng';
  }
  return SUPPORTED_OCR_LANGUAGES.filter(code => valid.has(code)).join('+');
}

export function normalizeLanguageList(languages: readonly OcrLanguageCode[]): OcrLanguageCode[] {
  return resolveLanguageString(languages).split('+') as OcrLanguageCode[];
}

export function estimateDownloadBytesForLanguages(
  languages: readonly OcrLanguageCode[],
  cacheStatuses?: OcrLanguageCacheStatus[]
): {
  totalGzippedBytes: number;
  uncachedGzippedBytes: number;
  uncachedCodes: OcrLanguageCode[];
} {
  const normalized = normalizeLanguageList(languages);
  const cacheMap = new Map((cacheStatuses ?? []).map(s => [s.code, s.cachedLocally]));
  let total = 0;
  let uncached = 0;
  const uncachedCodes: OcrLanguageCode[] = [];
  for (const code of normalized) {
    const gz = OCR_LANGUAGE_META[code].gzippedBytes;
    total += gz;
    if (!cacheMap.get(code)) {
      uncached += gz;
      uncachedCodes.push(code);
    }
  }
  return {
    totalGzippedBytes: total,
    uncachedGzippedBytes: uncached,
    uncachedCodes,
  };
}

/**
 * Queries Tesseract.js's IndexedDB cache (`keyval-store` -> `keyval`) to report
 * which traineddata packs are already persisted locally on this browser.
 */
export async function inspectCachedLanguagePacks(): Promise<OcrLanguageCacheStatus[]> {
  if (typeof indexedDB === 'undefined') {
    return SUPPORTED_OCR_LANGUAGES.map(code => ({ code, cachedLocally: false }));
  }
  try {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open('keyval-store');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error ?? new Error('Unable to open IndexedDB cache'));
      req.onupgradeneeded = () => {
        // Store doesn't exist yet -> nothing cached; close cleanly
        if (!req.result.objectStoreNames.contains('keyval')) {
          req.result.createObjectStore('keyval');
        }
      };
    });
    try {
      if (!db.objectStoreNames.contains('keyval')) {
        return SUPPORTED_OCR_LANGUAGES.map(code => ({ code, cachedLocally: false }));
      }
      const tx = db.transaction('keyval', 'readonly');
      const store = tx.objectStore('keyval');
      const results = await Promise.all(
        SUPPORTED_OCR_LANGUAGES.map(
          code =>
            new Promise<OcrLanguageCacheStatus>(resolve => {
              try {
                const req = store.get(`./${code}.traineddata`);
                req.onsuccess = () => resolve({ code, cachedLocally: req.result !== undefined });
                req.onerror = () => resolve({ code, cachedLocally: false });
              } catch {
                resolve({ code, cachedLocally: false });
              }
            })
        )
      );
      return results;
    } finally {
      db.close();
    }
  } catch {
    return SUPPORTED_OCR_LANGUAGES.map(code => ({ code, cachedLocally: false }));
  }
}

export async function clearCachedLanguagePacks(): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  try {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open('keyval-store');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error ?? new Error('Unable to open IndexedDB cache'));
    });
    try {
      if (!db.objectStoreNames.contains('keyval')) return;
      const tx = db.transaction('keyval', 'readwrite');
      const store = tx.objectStore('keyval');
      for (const code of SUPPORTED_OCR_LANGUAGES) {
        store.delete(`./${code}.traineddata`);
      }
      await new Promise<void>((resolve, reject) => {
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error('Failed to clear language pack cache'));
      });
    } finally {
      db.close();
    }
  } catch {
    // Ignore when cache db does not exist yet
  }
}

function clampBbox(raw?: Partial<OcrBoundingBox> | null): OcrBoundingBox {
  const x0 = typeof raw?.x0 === 'number' && Number.isFinite(raw.x0) ? raw.x0 : 0;
  const y0 = typeof raw?.y0 === 'number' && Number.isFinite(raw.y0) ? raw.y0 : 0;
  const x1 = typeof raw?.x1 === 'number' && Number.isFinite(raw.x1) ? Math.max(x0, raw.x1) : x0;
  const y1 = typeof raw?.y1 === 'number' && Number.isFinite(raw.y1) ? Math.max(y0, raw.y1) : y0;
  return { x0, y0, x1, y1 };
}

export interface TesseractBlockShape {
  paragraphs?: Array<{
    lines?: Array<{
      text?: string;
      confidence?: number;
      bbox?: Partial<OcrBoundingBox>;
      words?: Array<{
        text?: string;
        confidence?: number;
        bbox?: Partial<OcrBoundingBox>;
      }>;
    }>;
  }>;
}

export function extractTesseractWordsAndLines(data: {
  text?: string | null;
  confidence?: number | null;
  blocks?: TesseractBlockShape[] | null;
}): {
  text: string;
  confidence: number | null;
  lines: OcrLineBox[];
  words: OcrWordBox[];
} {
  const lines: OcrLineBox[] = [];
  const words: OcrWordBox[] = [];

  for (const block of data.blocks ?? []) {
    for (const para of block.paragraphs ?? []) {
      for (const line of para.lines ?? []) {
        const lineWords: OcrWordBox[] = [];
        for (const w of line.words ?? []) {
          const cleanWord = (w.text ?? '').trim();
          if (!cleanWord) continue;
          const wordConf =
            typeof w.confidence === 'number' && Number.isFinite(w.confidence)
              ? Number(w.confidence.toFixed(1))
              : null;
          const entry: OcrWordBox = {
            text: cleanWord,
            confidence: wordConf,
            bbox: clampBbox(w.bbox),
          };
          lineWords.push(entry);
          words.push(entry);
        }
        const cleanLine = (line.text ?? '').replace(/\s+$/g, '');
        if (cleanLine.trim().length > 0 || lineWords.length > 0) {
          lines.push({
            text: cleanLine.trim() || lineWords.map(lw => lw.text).join(' '),
            confidence:
              typeof line.confidence === 'number' && Number.isFinite(line.confidence)
                ? Number(line.confidence.toFixed(1))
                : null,
            bbox: clampBbox(line.bbox),
            words: lineWords,
          });
        }
      }
    }
  }

  const rawText = (data.text ?? '').replace(/\r\n/g, '\n').trimEnd();
  const pageConfidence =
    rawText.trim().length > 0 && typeof data.confidence === 'number' && Number.isFinite(data.confidence)
      ? Number(data.confidence.toFixed(1))
      : null;

  return {
    text: rawText,
    confidence: pageConfidence,
    lines,
    words,
  };
}

/**
 * Standard PDF Type-1 Helvetica uses WinAnsiEncoding (Latin-1 / subset 0x20-0xFF).
 * Checks whether a string can be safely drawn by pdf-lib Helvetica without throwing.
 */
export function isWinAnsiPdfSafe(text: string): boolean {
  if (!text) return true;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code < 0x20 && code !== 0x09 && code !== 0x0a && code !== 0x0d) return false;
    if (code > 0xff) return false;
  }
  return true;
}

export function searchOcrPages(
  pages: OcrPageResult[],
  query: string
): Array<{
  pageNumber: number;
  matches: number;
  snippets: string[];
}> {
  const trimmed = query.trim().toLowerCase();
  if (!trimmed) return [];

  const results: Array<{ pageNumber: number; matches: number; snippets: string[] }> = [];
  for (const page of pages) {
    const content = page.editedText || page.text;
    const lines = content.split(/\r?\n/);
    let matches = 0;
    const snippets: string[] = [];
    for (const line of lines) {
      const lower = line.toLowerCase();
      let idx = lower.indexOf(trimmed);
      let lineHit = false;
      while (idx !== -1) {
        matches += 1;
        lineHit = true;
        idx = lower.indexOf(trimmed, idx + Math.max(1, trimmed.length));
      }
      if (lineHit && snippets.length < 4) {
        snippets.push(line.trim());
      }
    }
    if (matches > 0) {
      results.push({ pageNumber: page.pageNumber, matches, snippets });
    }
  }
  return results;
}

export function exportOcrAsText(pages: OcrPageResult[], sourceName: string): string {
  if (pages.length === 0) return '';
  if (pages.length === 1 && pages[0]?.kind === 'image') {
    return (pages[0].editedText || pages[0].text).trimEnd() + '\n';
  }
  return (
    `# N1 Local OCR Output — ${sourceName}\n` +
    pages
      .map(p => {
        const body = (p.editedText || p.text).trimEnd();
        const confText = p.confidence !== null ? `, confidence ${p.confidence}%` : '';
        return `=== Page ${p.pageNumber} (${p.extractionMethod}${confText}) ===\n${body}`;
      })
      .join('\n\n') +
    '\n'
  );
}

export function exportOcrAsJson(pages: OcrPageResult[], sourceName: string): string {
  return JSON.stringify(
    {
      schemaVersion: 'n1.ocr.v1',
      privacyGuarantee: 'Processed locally in-browser via Tesseract.js WASM; 0 document bytes uploaded.',
      sourceName,
      exportedAtIso: new Date().toISOString(),
      pageCount: pages.length,
      pages: pages.map(p => ({
        pageNumber: p.pageNumber,
        kind: p.kind,
        extractionMethod: p.extractionMethod,
        languages: p.languages,
        dimensions: { width: p.width, height: p.height },
        confidence: p.confidence,
        durationMs: p.durationMs,
        warnings: p.warnings,
        text: p.editedText || p.text,
        rawRecognizedText: p.text,
        wordsCount: p.words.length,
        linesCount: p.lines.length,
        words: p.words,
      })),
    },
    null,
    2
  );
}

export interface SearchablePdfExportResult {
  bytes: Uint8Array;
  pageCount: number;
  alignedLatinWords: number;
  skippedNonLatinWords: number;
  warnings: string[];
}

/**
 * Generates a PDF pairing rendered page images with an invisible (`opacity: 0`) Helvetica
 * text layer positioned from verified Tesseract word bounding boxes.
 * Explicitly reports skipped non-WinAnsi glyphs (Hindi/Telugu) rather than crashing or fabricating.
 */
export async function exportSearchablePdf(params: {
  sourceName: string;
  pages: OcrPageResult[];
  pageImageBlobByPage: Map<number, Blob>;
}): Promise<SearchablePdfExportResult> {
  const { sourceName, pages, pageImageBlobByPage } = params;
  if (pages.length === 0) {
    throw new Error('No OCR pages available to export as searchable PDF.');
  }

  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(`${sourceName} — Searchable OCR`);
  pdfDoc.setCreator('N1 Local OCR Studio');
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);

  let alignedLatinWords = 0;
  let skippedNonLatinWords = 0;
  const warningSet = new Set<string>();

  for (const page of pages) {
    const imgBlob = pageImageBlobByPage.get(page.pageNumber);
    const baseW = Math.max(100, page.width || 612);
    const baseH = Math.max(100, page.height || 792);
    // Normalize PDF points cleanly so large renders stay within sensible PDF physical dimensions (max edge ~1000pt)
    const maxDim = Math.max(baseW, baseH);
    const ptScale = maxDim > 1000 ? 1000 / maxDim : 1;
    const pageW = Number((baseW * ptScale).toFixed(2));
    const pageH = Number((baseH * ptScale).toFixed(2));

    const pdfPage = pdfDoc.addPage([pageW, pageH]);

    if (imgBlob) {
      const bytes = new Uint8Array(await imgBlob.arrayBuffer());
      const mime = (imgBlob.type || '').toLowerCase();
      const embeddedImg =
        mime.includes('jpeg') || mime.includes('jpg')
          ? await pdfDoc.embedJpg(bytes)
          : await pdfDoc.embedPng(bytes);
      pdfPage.drawImage(embeddedImg, {
        x: 0,
        y: 0,
        width: pageW,
        height: pageH,
      });
    } else {
      warningSet.add(
        `Page ${page.pageNumber} had no raster preview buffer cached; exported text layer onto blank page.`
      );
    }

    if (page.words.length > 0 && page.width > 0 && page.height > 0) {
      for (const word of page.words) {
        if (!word.text.trim()) continue;
        if (!isWinAnsiPdfSafe(word.text)) {
          skippedNonLatinWords += 1;
          continue;
        }
        const x = Math.max(0, (word.bbox.x0 / page.width) * pageW);
        const rawFontSize = ((word.bbox.y1 - word.bbox.y0) / page.height) * pageH * 0.85;
        const size = Math.max(4, Math.min(72, Number.isFinite(rawFontSize) ? rawFontSize : 10));
        const y = Math.max(0, pageH - (word.bbox.y1 / page.height) * pageH);

        try {
          pdfPage.drawText(word.text, {
            x,
            y,
            size,
            font,
            color: rgb(0, 0, 0),
            opacity: 0,
          });
          alignedLatinWords += 1;
        } catch {
          skippedNonLatinWords += 1;
        }
      }
    } else {
      // Fallback when page came from embedded PDF text (no pixel bboxes) or user edited heavily
      const rawLines = (page.editedText || page.text).split(/\r?\n/).filter(l => l.trim().length > 0);
      if (rawLines.length > 0) {
        warningSet.add(
          `Page ${page.pageNumber} used line-level fallback positioning because word bounding boxes were unavailable.`
        );
        const step = Math.max(12, Math.min(24, (pageH - 48) / Math.max(1, rawLines.length)));
        rawLines.forEach((line, idx) => {
          if (!isWinAnsiPdfSafe(line)) {
            skippedNonLatinWords += 1;
            return;
          }
          try {
            pdfPage.drawText(line, {
              x: 24,
              y: Math.max(16, pageH - 36 - idx * step),
              size: 10,
              font,
              color: rgb(0, 0, 0),
              opacity: 0,
            });
            alignedLatinWords += 1;
          } catch {
            skippedNonLatinWords += 1;
          }
        });
      }
    }
  }

  if (skippedNonLatinWords > 0) {
    warningSet.add(
      `Skipped ${skippedNonLatinWords} non-WinAnsi (Hindi/Telugu/Unicode) word(s) from the PDF invisible Helvetica layer. Custom TrueType font embedding is not loaded locally; full Unicode text is preserved in TXT and JSON exports.`
    );
  }

  const outBytes = await pdfDoc.save({ useObjectStreams: true });
  return {
    bytes: outBytes,
    pageCount: pages.length,
    alignedLatinWords,
    skippedNonLatinWords,
    warnings: Array.from(warningSet),
  };
}

function getLangPathOverride(): string | undefined {
  if (typeof globalThis === 'undefined') return undefined;
  const g = globalThis as unknown as { __N1_OCR_LANG_PATH__?: unknown };
  return typeof g.__N1_OCR_LANG_PATH__ === 'string' && g.__N1_OCR_LANG_PATH__.trim().length > 0
    ? g.__N1_OCR_LANG_PATH__.trim()
    : undefined;
}

class OcrWorkerManager {
  private worker: Tesseract.Worker | null = null;
  private activeLangString: string | null = null;
  private idleTimer: ReturnType<typeof setTimeout> | null = null;
  private initPromise: Promise<Tesseract.Worker> | null = null;
  private progressHandler: ((msg: Tesseract.LoggerMessage) => void) | null = null;

  private clearIdleTimer() {
    if (this.idleTimer !== null) {
      clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
  }

  private armIdleTimer() {
    this.clearIdleTimer();
    this.idleTimer = setTimeout(() => {
      void this.terminate();
    }, OCR_IDLE_WORKER_TIMEOUT_MS);
  }

  async ensureWorker(
    languages: readonly OcrLanguageCode[],
    preserveInterwordSpaces: boolean,
    onProgress?: (progress: OcrWorkerProgress) => void
  ): Promise<Tesseract.Worker> {
    this.clearIdleTimer();
    const targetLangs = resolveLanguageString(languages);

    this.progressHandler = msg => {
      if (!onProgress) return;
      const pct = typeof msg.progress === 'number' && Number.isFinite(msg.progress) ? msg.progress : 0;
      const rawStatus = (msg.status || '').toLowerCase();
      let stage: OcrWorkerProgress['stage'] = 'recognizing';
      if (rawStatus.includes('core') || rawStatus.includes('initial')) {
        stage = 'loading-core';
      } else if (rawStatus.includes('lang') || rawStatus.includes('traineddata')) {
        stage = 'downloading-lang';
      }
      onProgress({
        stage,
        progress: Math.max(0, Math.min(1, pct)),
        message: msg.status || 'Running OCR worker...',
      });
    };

    if (this.worker && this.activeLangString === targetLangs) {
      await this.worker.setParameters({
        preserve_interword_spaces: preserveInterwordSpaces ? '1' : '0',
      });
      return this.worker;
    }

    if (this.worker && this.activeLangString !== targetLangs) {
      onProgress?.({
        stage: 'downloading-lang',
        progress: 0.25,
        message: `Switching OCR language pack (${targetLangs})...`,
      });
      await this.worker.reinitialize(targetLangs, 1);
      this.activeLangString = targetLangs;
      await this.worker.setParameters({
        preserve_interword_spaces: preserveInterwordSpaces ? '1' : '0',
      });
      return this.worker;
    }

    if (this.initPromise) {
      return this.initPromise;
    }

    this.initPromise = (async () => {
      onProgress?.({
        stage: 'loading-core',
        progress: 0.08,
        message: `Lazy-loading Tesseract WASM worker & ${targetLangs} language pack...`,
      });
      const { createWorker } = await import('tesseract.js');
      const origin = typeof window !== 'undefined' ? window.location.origin : '';
      const workerOptions: Partial<Tesseract.WorkerOptions> = {
        workerPath: `${origin}/workers/tesseract/worker.min.js`,
        corePath: `${origin}/workers/tesseract`,
        workerBlobURL: false,
        cacheMethod: 'write',
        logger: msg => {
          this.progressHandler?.(msg);
        },
      };
      const overrideLangPath = getLangPathOverride();
      if (overrideLangPath) {
        workerOptions.langPath = overrideLangPath;
      }

      const worker = await createWorker(targetLangs, 1, workerOptions);
      await worker.setParameters({
        preserve_interword_spaces: preserveInterwordSpaces ? '1' : '0',
      });
      this.worker = worker;
      this.activeLangString = targetLangs;
      return worker;
    })();

    try {
      return await this.initPromise;
    } finally {
      this.initPromise = null;
    }
  }

  async terminate(): Promise<void> {
    this.clearIdleTimer();
    this.progressHandler = null;
    const current = this.worker;
    this.worker = null;
    this.activeLangString = null;
    if (current) {
      try {
        await current.terminate();
      } catch {
        // Worker may already be closed
      }
    }
  }

  markDone(): void {
    this.progressHandler = null;
    this.armIdleTimer();
  }

  hasActiveWorker(): boolean {
    return this.worker !== null;
  }

  getActiveLangString(): string | null {
    return this.activeLangString;
  }
}

export const ocrWorkerManager = new OcrWorkerManager();

export async function recognizeImageBlobWithOcr(params: {
  blob: Blob;
  sourceName: string;
  pageNumber?: number;
  kind?: 'image' | 'pdf-page';
  languages: readonly OcrLanguageCode[];
  config: OcrPreprocessConfig;
  lowMemoryMode?: boolean;
  signal?: AbortSignal;
  onProgress?: (progress: OcrWorkerProgress) => void;
}): Promise<{ page: OcrPageResult; processedBlob: Blob }> {
  const {
    blob,
    sourceName,
    pageNumber = 1,
    kind = 'image',
    languages,
    config,
    lowMemoryMode = false,
    signal,
    onProgress,
  } = params;

  if (signal?.aborted) {
    throw new DOMException('OCR cancelled', 'AbortError');
  }

  const startedAt = performance.now();
  const normalizedLangs = normalizeLanguageList(languages);

  onProgress?.({
    stage: 'preprocessing',
    progress: 0.1,
    message: `Preparing ${sourceName} for local OCR...`,
  });

  const maxSide = lowMemoryMode ? OCR_LOW_MEM_DIMENSION_PX : OCR_MAX_SAFE_DIMENSION_PX;
  const preprocessed = await preprocessImageBlob(blob, config, maxSide);

  if (signal?.aborted) {
    throw new DOMException('OCR cancelled', 'AbortError');
  }

  const onAbort = () => {
    void ocrWorkerManager.terminate();
  };
  signal?.addEventListener('abort', onAbort, { once: true });

  try {
    const worker = await ocrWorkerManager.ensureWorker(
      normalizedLangs,
      config.preserveInterwordSpaces,
      onProgress
    );

    if (signal?.aborted) {
      throw new DOMException('OCR cancelled', 'AbortError');
    }

    const result = await worker.recognize(preprocessed.blob, undefined, {
      text: true,
      blocks: true,
    });

    if (signal?.aborted) {
      throw new DOMException('OCR cancelled', 'AbortError');
    }

    const extracted = extractTesseractWordsAndLines(result.data);
    const warnings: string[] = [];
    if (preprocessed.downscaled) {
      warnings.push(
        `Input image was safely downscaled to ${preprocessed.width}×${preprocessed.height}px to respect browser memory limits.`
      );
    }
    if (!extracted.text.trim()) {
      warnings.push(
        'No readable characters detected. Try adjusting rotation, crop region, contrast, or binary thresholding.'
      );
    }
    if (normalizedLangs.length > 1) {
      warnings.push(
        'Mixed-script OCR accuracy depends on visual spacing and clean printed typography; handwriting and dense columns may contain errors.'
      );
    }

    const durationMs = Math.max(1, Math.round(performance.now() - startedAt));
    return {
      processedBlob: preprocessed.blob,
      page: {
        pageIndex: pageNumber - 1,
        pageNumber,
        sourceName,
        kind,
        extractionMethod: 'ocr',
        languages: normalizedLangs,
        width: preprocessed.width,
        height: preprocessed.height,
        text: extracted.text,
        editedText: extracted.text,
        confidence: extracted.confidence,
        lines: extracted.lines,
        words: extracted.words,
        durationMs,
        warnings,
      },
    };
  } finally {
    signal?.removeEventListener('abort', onAbort);
    ocrWorkerManager.markDone();
  }
}

export async function recognizePdfPagesSequentially(params: {
  pdfBytes: Uint8Array;
  sourceName: string;
  pageNumbers?: number[];
  password?: string;
  languages: readonly OcrLanguageCode[];
  config: OcrPreprocessConfig;
  lowMemoryMode?: boolean;
  signal?: AbortSignal;
  onProgress?: (progress: OcrWorkerProgress) => void;
  onPageDone?: (page: OcrPageResult, previewBlob: Blob) => void;
}): Promise<{ pages: OcrPageResult[]; previewBlobsByPage: Map<number, Blob> }> {
  const {
    pdfBytes,
    sourceName,
    pageNumbers,
    password,
    languages,
    config,
    lowMemoryMode = false,
    signal,
    onProgress,
    onPageDone,
  } = params;

  const pdfDoc = await openPdfJsDocument(pdfBytes, password);
  const previewBlobsByPage = new Map<number, Blob>();
  const pages: OcrPageResult[] = [];
  const normalizedLangs = normalizeLanguageList(languages);

  try {
    const totalPdfPages = pdfDoc.numPages;
    const requestedPages =
      pageNumbers && pageNumbers.length > 0
        ? Array.from(new Set(pageNumbers)).filter(p => p >= 1 && p <= totalPdfPages).sort((a, b) => a - b)
        : Array.from({ length: totalPdfPages }, (_, idx) => idx + 1);

    if (requestedPages.length === 0) {
      throw new Error('No valid PDF page numbers selected for OCR.');
    }

    const effectiveScale = lowMemoryMode
      ? Math.min(OCR_PDF_LOW_MEM_MAX_SCALE, config.pdfRenderScale)
      : Math.max(1.25, Math.min(2.5, config.pdfRenderScale));

    let embeddedMap = new Map<number, string>();
    if (config.preferEmbeddedPdfText) {
      const embedded = await extractEmbeddedPdfText({
        bytes: pdfBytes,
        documentName: sourceName,
        password,
        zeroBasedIndices: requestedPages.map(p => p - 1),
        signal,
      });
      embeddedMap = new Map(embedded.pages.map(p => [p.pageNumber, p.text]));
    }

    for (let i = 0; i < requestedPages.length; i++) {
      if (signal?.aborted) {
        throw new DOMException('PDF OCR cancelled', 'AbortError');
      }
      const pNum = requestedPages[i]!;
      onProgress?.({
        stage: 'preprocessing',
        progress: i / requestedPages.length,
        message: `Rendering PDF page ${pNum} (${i + 1}/${requestedPages.length})...`,
        activePage: pNum,
        totalPages: requestedPages.length,
      });

      const startedPage = performance.now();
      const rendered = await renderPdfJsPageToBlob({
        pdfJsDoc: pdfDoc,
        pageNumber: pNum,
        scale: effectiveScale,
        addedRotationDeg: config.rotationDeg,
        outputMime: 'image/png',
        quality: 0.92,
        backgroundHex: '#ffffff',
        signal,
      });

      const embeddedText = (embeddedMap.get(pNum) ?? '').trim();
      if (config.preferEmbeddedPdfText && embeddedText.length >= 20 && !config.cropNorm) {
        previewBlobsByPage.set(pNum, rendered.blob);
        const pageRes: OcrPageResult = {
          pageIndex: pNum - 1,
          pageNumber: pNum,
          sourceName,
          kind: 'pdf-page',
          extractionMethod: 'embedded-pdf-text',
          languages: normalizedLangs,
          width: rendered.width,
          height: rendered.height,
          text: embeddedText,
          editedText: embeddedText,
          confidence: null,
          lines: [],
          words: [],
          durationMs: Math.max(1, Math.round(performance.now() - startedPage)),
          warnings: [
            'Extracted embedded digital PDF text directly without raster OCR (confidence & word boxes unavailable; uncheck "Embedded text first" to force pixel OCR).',
          ],
        };
        pages.push(pageRes);
        onPageDone?.(pageRes, rendered.blob);
        continue;
      }

      // Run pixel OCR sequentially on this rendered PDF page (apply crop/filter, skip redundant rotation since PDF.js already rotated!)
      const pagePreprocess: OcrPreprocessConfig = {
        ...config,
        rotationDeg: 0,
      };
      const ocrOut = await recognizeImageBlobWithOcr({
        blob: rendered.blob,
        sourceName: `${sourceName} (Page ${pNum})`,
        pageNumber: pNum,
        kind: 'pdf-page',
        languages: normalizedLangs,
        config: pagePreprocess,
        lowMemoryMode,
        signal,
        onProgress: sub => {
          const base = i / requestedPages.length;
          const span = 1 / requestedPages.length;
          onProgress?.({
            ...sub,
            progress: Math.min(0.99, base + sub.progress * span),
            activePage: pNum,
            totalPages: requestedPages.length,
          });
        },
      });
      previewBlobsByPage.set(pNum, ocrOut.processedBlob);
      pages.push(ocrOut.page);
      onPageDone?.(ocrOut.page, ocrOut.processedBlob);
    }

    return { pages, previewBlobsByPage };
  } finally {
    try {
      await pdfDoc.destroy();
    } catch {
      // Ignore cleanup errors
    }
  }
}
