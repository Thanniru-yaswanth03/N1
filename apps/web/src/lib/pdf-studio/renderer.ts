import { MAX_PDF_RENDER_EDGE_PX } from './safety';
import type {
  PdfExtractedPageText,
  PdfRenderedPageImage,
  PdfTextExtractionResult,
  PdfToImagesConfig,
} from './types';

type PdfJsModule = typeof import('pdfjs-dist/legacy/build/pdf.mjs');
export type PdfJsDocProxy = import('pdfjs-dist/legacy/build/pdf.mjs').PDFDocumentProxy;

let cachedPdfJs: PdfJsModule | null = null;

/**
 * Lazily imports Mozilla PDF.js with embedded scripting, auto-fetch, and eval disabled
 * and binds the self-hosted local worker (`/workers/pdf.worker.min.mjs`) when running in browsers.
 */
export async function loadPdfJs(): Promise<PdfJsModule> {
  if (cachedPdfJs) return cachedPdfJs;
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  if (typeof window !== 'undefined' && pdfjs.GlobalWorkerOptions) {
    pdfjs.GlobalWorkerOptions.workerSrc = '/workers/pdf.worker.min.mjs';
  }
  cachedPdfJs = pdfjs;
  return pdfjs;
}

export async function openPdfJsDocument(
  bytes: Uint8Array,
  password?: string
): Promise<PdfJsDocProxy> {
  const pdfjs = await loadPdfJs();
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);

  const task = pdfjs.getDocument({
    data: copy,
    password: password || undefined,
    isEvalSupported: false,
    disableAutoFetch: true,
    disableStream: true,
    verbosity: 0,
  });

  try {
    return await task.promise;
  } catch (err) {
    await task.destroy().catch(() => {});
    const msg = err instanceof Error ? err.message : String(err);
    if (/password/i.test(msg)) {
      throw new Error('PASSWORD_REQUIRED: Incorrect or missing PDF password.');
    }
    throw new Error(`PDF viewer engine could not open document: ${msg}`);
  }
}

export interface RenderedPageResult {
  blob: Blob;
  width: number;
  height: number;
}

export async function renderPdfJsPageToBlob(params: {
  pdfJsDoc: PdfJsDocProxy;
  pageNumber: number; // 1-based
  scale: number;
  addedRotationDeg?: number;
  outputMime?: 'image/png' | 'image/jpeg' | 'image/webp';
  quality?: number;
  backgroundHex?: string;
  signal?: AbortSignal;
}): Promise<RenderedPageResult> {
  const {
    pdfJsDoc,
    pageNumber,
    scale,
    addedRotationDeg = 0,
    outputMime = 'image/png',
    quality = 0.92,
    backgroundHex = '#FFFFFF',
    signal,
  } = params;

  if (signal?.aborted) {
    throw new DOMException('Render aborted', 'AbortError');
  }

  const page = await pdfJsDoc.getPage(pageNumber);
  try {
    const baseRot = page.rotate || 0;
    const totalRot = ((baseRot + addedRotationDeg) % 360 + 360) % 360;
    const rawViewport = page.getViewport({ scale, rotation: totalRot });

    // Clamp excessive dimensions safely against huge zoom / oversized page bombs
    let effectiveScale = scale;
    const maxEdge = Math.max(rawViewport.width, rawViewport.height);
    if (maxEdge > MAX_PDF_RENDER_EDGE_PX) {
      effectiveScale = scale * (MAX_PDF_RENDER_EDGE_PX / maxEdge);
    }

    const viewport =
      effectiveScale === scale
        ? rawViewport
        : page.getViewport({ scale: effectiveScale, rotation: totalRot });

    const outW = Math.max(1, Math.round(viewport.width));
    const outH = Math.max(1, Math.round(viewport.height));

    const canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;

    const ctx = canvas.getContext('2d', { alpha: outputMime !== 'image/jpeg' });
    if (!ctx) {
      canvas.width = 0;
      canvas.height = 0;
      throw new Error('Could not acquire 2D canvas context to render PDF page.');
    }

    try {
      ctx.fillStyle = backgroundHex;
      ctx.fillRect(0, 0, outW, outH);

      const renderTask = page.render({
        canvasContext: ctx,
        viewport,
      });

      const onAbort = () => {
        try {
          renderTask.cancel();
        } catch {
          // ignore
        }
      };
      signal?.addEventListener('abort', onAbort, { once: true });

      try {
        await renderTask.promise;
      } finally {
        signal?.removeEventListener('abort', onAbort);
      }

      if (signal?.aborted) {
        throw new DOMException('Render aborted', 'AbortError');
      }

      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          b => {
            if (b) resolve(b);
            else reject(new Error(`Browser Canvas failed to encode ${outputMime}.`));
          },
          outputMime,
          outputMime === 'image/png' ? undefined : Math.max(0.1, Math.min(1, quality))
        );
      });

      return { blob, width: outW, height: outH };
    } finally {
      canvas.width = 0;
      canvas.height = 0;
    }
  } finally {
    page.cleanup();
  }
}

export async function extractEmbeddedPdfText(params: {
  bytes: Uint8Array;
  documentName: string;
  password?: string;
  zeroBasedIndices?: number[];
  signal?: AbortSignal;
  onProgress?: (current: number, total: number) => void;
}): Promise<PdfTextExtractionResult> {
  const { bytes, documentName, password, zeroBasedIndices, signal, onProgress } = params;
  const pdfDoc = await openPdfJsDocument(bytes, password);

  try {
    const targets =
      zeroBasedIndices && zeroBasedIndices.length > 0
        ? zeroBasedIndices.filter(idx => idx >= 0 && idx < pdfDoc.numPages)
        : Array.from({ length: pdfDoc.numPages }, (_, i) => i);

    const pages: PdfExtractedPageText[] = [];
    const scannedPageNumbers: number[] = [];
    let totalChars = 0;

    for (let i = 0; i < targets.length; i++) {
      if (signal?.aborted) {
        throw new DOMException('Text extraction aborted', 'AbortError');
      }
      const pNum = targets[i]! + 1;
      onProgress?.(i + 1, targets.length);

      const page = await pdfDoc.getPage(pNum);
      try {
        const textContent = await page.getTextContent();
        let lineBuffer = '';
        let lastY: number | null = null;

        for (const item of textContent.items) {
          if (!('str' in item)) continue;
          const y = Array.isArray(item.transform) ? Number(item.transform[5] ?? 0) : 0;
          if (lastY !== null && Math.abs(y - lastY) > 4) {
            lineBuffer += '\n';
          } else if (lineBuffer.length > 0 && !lineBuffer.endsWith(' ') && !lineBuffer.endsWith('\n')) {
            lineBuffer += ' ';
          }
          lineBuffer += item.str;
          lastY = y;
        }

        const cleanText = lineBuffer
          .replace(/[ \t]+\n/g, '\n')
          .replace(/\n{3,}/g, '\n\n')
          .trim();

        const hasEmbeddedText = cleanText.length > 0;
        if (!hasEmbeddedText) {
          scannedPageNumbers.push(pNum);
        }

        totalChars += cleanText.length;
        pages.push({
          pageNumber: pNum,
          charCount: cleanText.length,
          hasEmbeddedText,
          text: cleanText,
        });
      } finally {
        page.cleanup();
      }
    }

    const ocrNote =
      scannedPageNumbers.length > 0
        ? `No embedded text layer found on page(s) ${scannedPageNumbers.join(', ')}. These pages appear scanned or raster-only; Phase 12 Local OCR is required to extract text from images without fabricating output.`
        : undefined;

    const plainText = pages
      .map(p =>
        `=== Page ${p.pageNumber} ${p.hasEmbeddedText ? `(${p.charCount} chars)` : '[NO EMBEDDED TEXT LAYER — SCANNED/RASTER]'} ===\n${p.text}`
      )
      .join('\n\n');

    const jsonReport = JSON.stringify(
      {
        documentName,
        extractedAtIso: new Date().toISOString(),
        totalPagesEvaluated: pages.length,
        totalChars,
        scannedPagesCount: scannedPageNumbers.length,
        scannedPageNumbers,
        ocrNote,
        pages,
      },
      null,
      2
    );

    return {
      documentName,
      totalPagesEvaluated: pages.length,
      totalChars,
      scannedPagesCount: scannedPageNumbers.length,
      scannedPageNumbers,
      ocrNote,
      pages,
      plainText,
      jsonReport,
    };
  } finally {
    await pdfDoc.destroy();
  }
}

export async function renderPdfPagesToExportImages(params: {
  bytes: Uint8Array;
  baseStem: string;
  password?: string;
  zeroBasedIndices: number[];
  rotationsDegByIndex?: Map<number, number>;
  config: PdfToImagesConfig;
  signal?: AbortSignal;
  onProgress?: (current: number, total: number) => void;
}): Promise<PdfRenderedPageImage[]> {
  const {
    bytes,
    baseStem,
    password,
    zeroBasedIndices,
    rotationsDegByIndex,
    config,
    signal,
    onProgress,
  } = params;

  const pdfDoc = await openPdfJsDocument(bytes, password);
  const scale = config.dpi / 72;
  const mime: 'image/png' | 'image/jpeg' | 'image/webp' =
    config.format === 'jpeg'
      ? 'image/jpeg'
      : config.format === 'webp'
      ? 'image/webp'
      : 'image/png';
  const ext = config.format === 'jpeg' ? 'jpg' : config.format;
  const cleanStem = baseStem.replace(/[^a-zA-Z0-9._-]+/g, '_').replace(/\.pdf$/i, '') || 'document';
  const results: PdfRenderedPageImage[] = [];

  try {
    for (let i = 0; i < zeroBasedIndices.length; i++) {
      if (signal?.aborted) {
        throw new DOMException('PDF-to-image export aborted', 'AbortError');
      }
      const idx = zeroBasedIndices[i]!;
      if (idx < 0 || idx >= pdfDoc.numPages) continue;
      const pageNumber = idx + 1;
      onProgress?.(i + 1, zeroBasedIndices.length);

      const rendered = await renderPdfJsPageToBlob({
        pdfJsDoc: pdfDoc,
        pageNumber,
        scale,
        addedRotationDeg: rotationsDegByIndex?.get(idx) ?? 0,
        outputMime: mime,
        quality: config.quality / 100,
        backgroundHex: '#FFFFFF',
        signal,
      });

      const head = new Uint8Array(await rendered.blob.slice(0, 12).arrayBuffer());
      const sigHex = Array.from(head)
        .map(b => b.toString(16).padStart(2, '0'))
        .join(' ');

      const pad = String(pageNumber).padStart(Math.max(2, String(pdfDoc.numPages).length), '0');
      results.push({
        pageNumber,
        filename: `${cleanStem}_page_${pad}.${ext}`,
        width: rendered.width,
        height: rendered.height,
        byteSize: rendered.blob.size,
        signatureHex: sigHex,
        blob: rendered.blob,
      });
    }
    return results;
  } finally {
    await pdfDoc.destroy();
  }
}
