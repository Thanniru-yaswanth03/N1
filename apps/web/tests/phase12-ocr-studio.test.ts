import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { TOOL_REGISTRY } from '../src/lib/tools/registry';
import { processingEngine } from '../src/lib/processing/engine';
import {
  applyPixelPreprocessing,
  clampCropRect,
  computePreprocessedDimensions,
} from '../src/lib/ocr-studio/preprocessing';
import {
  estimateDownloadBytesForLanguages,
  exportOcrAsJson,
  exportOcrAsText,
  exportSearchablePdf,
  extractTesseractWordsAndLines,
  isWinAnsiPdfSafe,
  resolveLanguageString,
  searchOcrPages,
} from '../src/lib/ocr-studio/engine';
import { ensureOcrOperationsRegistered } from '../src/lib/ocr-studio/operations';
import { OCR_LANGUAGE_META, type OcrPageResult } from '../src/lib/ocr-studio/types';
import { parsePageRangeExpression } from '../src/components/ocr-studio/OcrStudioWorkbench';

// Valid minimal 1x1 transparent PNG bytes
const ONE_BY_ONE_PNG_BYTES = Uint8Array.from([
  137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0,
  0, 31, 21, 196, 137, 0, 0, 0, 13, 73, 68, 65, 84, 120, 156, 99, 248, 255, 255, 255, 127, 0, 9,
  251, 3, 253, 5, 67, 69, 202, 0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130,
]);

describe('Phase 12 — Local OCR Studio Engines, Exports & Integrations', () => {
  it('normalizes EN/HI/TE language selection deterministically and estimates download size', () => {
    expect(resolveLanguageString([])).toBe('eng');
    expect(resolveLanguageString(['tel', 'eng', 'hin', 'eng'])).toBe('eng+hin+tel');

    const est = estimateDownloadBytesForLanguages(['eng', 'hin'], [
      { code: 'eng', cachedLocally: true },
      { code: 'hin', cachedLocally: false },
    ]);
    expect(est.totalGzippedBytes).toBe(
      OCR_LANGUAGE_META.eng.gzippedBytes + OCR_LANGUAGE_META.hin.gzippedBytes
    );
    expect(est.uncachedGzippedBytes).toBe(OCR_LANGUAGE_META.hin.gzippedBytes);
    expect(est.uncachedCodes).toEqual(['hin']);
  });

  it('computes crop bounds, rotated dimensions, memory downscale limits & pixel transforms accurately', () => {
    expect(clampCropRect({ x: 0, y: 0, width: 1, height: 1 })).toBeNull();
    expect(clampCropRect({ x: -0.2, y: 0.25, width: 0.5, height: 2 })).toEqual({
      x: 0,
      y: 0.25,
      width: 0.5,
      height: 0.75,
    });

    const rotated = computePreprocessedDimensions(
      4000,
      2000,
      { rotationDeg: 90, cropNorm: { x: 0.1, y: 0.2, width: 0.5, height: 0.5 } },
      1800
    );
    expect(rotated.rotatedWidth).toBe(2000);
    expect(rotated.rotatedHeight).toBe(4000);
    expect(rotated.cropPixelWidth).toBe(1000);
    expect(rotated.cropPixelHeight).toBe(2000);
    expect(rotated.outputHeight).toBe(1800);
    expect(rotated.outputWidth).toBe(900);

    const rgba = new Uint8ClampedArray([200, 100, 50, 255, 20, 20, 20, 255]);
    applyPixelPreprocessing(rgba, {
      grayscale: true,
      contrast: 20,
      thresholdEnabled: true,
      threshold: 100,
    });
    expect(rgba[0]).toBe(255);
    expect(rgba[1]).toBe(255);
    expect(rgba[4]).toBe(0);
    expect(rgba[5]).toBe(0);
  });

  it('parses PDF page ranges safely and extracts genuine bounding boxes without fabrication', () => {
    expect(parsePageRangeExpression('1-3, 5, 99', 6)).toEqual([1, 2, 3, 5]);
    expect(parsePageRangeExpression('all', 4)).toEqual([1, 2, 3, 4]);

    const parsed = extractTesseractWordsAndLines({
      text: 'Hello World\n',
      confidence: 92.34,
      blocks: [
        {
          paragraphs: [
            {
              lines: [
                {
                  text: 'Hello World',
                  confidence: 92.3,
                  bbox: { x0: 10, y0: 20, x1: 210, y1: 50 },
                  words: [
                    { text: 'Hello', confidence: 94.1, bbox: { x0: 10, y0: 20, x1: 100, y1: 50 } },
                    { text: 'World', confidence: 90.5, bbox: { x0: 110, y0: 20, x1: 210, y1: 50 } },
                  ],
                },
              ],
            },
          ],
        },
      ],
    });

    expect(parsed.text).toBe('Hello World');
    expect(parsed.confidence).toBe(92.3);
    expect(parsed.words).toHaveLength(2);
    expect(parsed.words[1]?.bbox).toEqual({ x0: 110, y0: 20, x1: 210, y1: 50 });

    const missingConf = extractTesseractWordsAndLines({ text: '', confidence: undefined, blocks: [] });
    expect(missingConf.confidence).toBeNull();
  });

  it('searches across edited pages and exports TXT, structured JSON & searchable PDF cleanly', async () => {
    const pages: OcrPageResult[] = [
      {
        pageIndex: 0,
        pageNumber: 1,
        sourceName: 'scan.png',
        kind: 'image',
        extractionMethod: 'ocr',
        languages: ['eng', 'hin', 'tel'],
        width: 800,
        height: 600,
        text: 'Invoice Total नमस्ते తెలుగు',
        editedText: 'Invoice Total 420 नमस्ते తెలుగు',
        confidence: 88.5,
        lines: [],
        words: [
          { text: 'Invoice', confidence: 91, bbox: { x0: 40, y0: 40, x1: 140, y1: 72 } },
          { text: 'नमस्ते', confidence: 84, bbox: { x0: 150, y0: 40, x1: 240, y1: 72 } },
          { text: 'తెలుగు', confidence: 82, bbox: { x0: 250, y0: 40, x1: 350, y1: 72 } },
        ],
        durationMs: 120,
        warnings: [],
      },
    ];

    expect(searchOcrPages(pages, '420')).toEqual([
      { pageNumber: 1, matches: 1, snippets: ['Invoice Total 420 नमस्ते తెలుగు'] },
    ]);
    expect(exportOcrAsText(pages, 'scan.png')).toContain('Invoice Total 420 नमस्ते తెలుగు');

    const json = JSON.parse(exportOcrAsJson(pages, 'scan.png'));
    expect(json.schemaVersion).toBe('n1.ocr.v1');
    expect(json.pages[0].wordsCount).toBe(3);

    expect(isWinAnsiPdfSafe('Invoice')).toBe(true);
    expect(isWinAnsiPdfSafe('नमस्ते')).toBe(false);
    expect(isWinAnsiPdfSafe('తెలుగు')).toBe(false);

    const blobMap = new Map<number, Blob>([
      [1, new Blob([ONE_BY_ONE_PNG_BYTES], { type: 'image/png' })],
    ]);
    const pdfRes = await exportSearchablePdf({
      sourceName: 'scan.png',
      pages,
      pageImageBlobByPage: blobMap,
    });
    expect(pdfRes.pageCount).toBe(1);
    expect(pdfRes.alignedLatinWords).toBe(1);
    expect(pdfRes.skippedNonLatinWords).toBe(2);
    expect(pdfRes.warnings.some(w => w.includes('non-WinAnsi'))).toBe(true);

    const loaded = await PDFDocument.load(pdfRes.bytes);
    expect(loaded.getPageCount()).toBe(1);
  });

  it('registers OCR operations in processingEngine while preserving 32 core registered tools', () => {
    expect(TOOL_REGISTRY).toHaveLength(32);
    ensureOcrOperationsRegistered();
    expect(processingEngine.hasAdapter('studio.ocr.recognize-image')).toBe(true);
    expect(processingEngine.hasAdapter('studio.ocr.recognize-pdf')).toBe(true);
  });
});
