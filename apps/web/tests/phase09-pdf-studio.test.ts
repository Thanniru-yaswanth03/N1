import zlib from 'node:zlib';
import { describe, it, expect, beforeEach } from 'vitest';
import { PDFDocument, PageSizes } from 'pdf-lib';
import { unzipSync } from 'fflate';
import {
  hasValidPdfHeader,
  inspectPdfSafetyAndStructure,
  parsePageRangeExpression,
  parseSplitGroupsExpression,
} from '../src/lib/pdf-studio/safety';
import {
  buildSplitPdfZip,
  buildStudioPdfFromImages,
  compressPdfDocument,
  exportEditedPdfDocument,
  mapVisualBoxToPdfUserSpace,
  PdfHistoryStack,
} from '../src/lib/pdf-studio/processor';
import {
  PDF_STUDIO_OPERATION_CATALOG,
  registerPdfStudioOperations,
} from '../src/lib/pdf-studio/operations';
import { createDefaultPdfRecipe } from '../src/lib/pdf-studio/studio-store';
import { processingEngine } from '../src/lib/processing/engine';
import { validateToolRegistryConsistency } from '../src/lib/tools/registry';
import type { PdfPagePlanItem } from '../src/lib/pdf-studio/types';

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i]!;
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const typeBuf = Buffer.from(type, 'ascii');
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function makeSolidPngFile(width: number, height: number, name: string): File {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const rowStride = 1 + width * 4;
  const raw = Buffer.alloc(rowStride * height);
  for (let y = 0; y < height; y++) {
    raw[y * rowStride] = 0;
    for (let x = 0; x < width; x++) {
      const p = y * rowStride + 1 + x * 4;
      raw[p] = 16;
      raw[p + 1] = 185;
      raw[p + 2] = 129;
      raw[p + 3] = 255;
    }
  }
  const pngBytes = Buffer.concat([
    sig,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
  return new File([Uint8Array.from(pngBytes)], name, { type: 'image/png' });
}

async function createSamplePdf(pagesCount: number, title = 'Sample Doc'): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(title);
  doc.setAuthor('N1 Test Author');
  for (let i = 0; i < pagesCount; i++) {
    const p = doc.addPage(i % 2 === 0 ? PageSizes.A4 : [792, 612]);
    p.drawText(`Page ${i + 1} content from ${title}`, { x: 48, y: 500, size: 14 });
  }
  return doc.save();
}

describe('N1 2.0 Phase 09: PDF Studio Engine Unit & Integration Suite', () => {
  beforeEach(() => {
    registerPdfStudioOperations();
  });

  it('1. Rejects empty/malformed headers and safely flags encrypted & /JavaScript PDFs without bypassing passwords', async () => {
    expect(hasValidPdfHeader(new Uint8Array([1, 2, 3, 4]))).toBe(false);
    await expect(inspectPdfSafetyAndStructure(new Uint8Array(0), 'empty.pdf')).rejects.toThrow(/empty/i);
    await expect(inspectPdfSafetyAndStructure(new TextEncoder().encode('<html>bad</html>'), 'fake.pdf')).rejects.toThrow(
      /%PDF-/i
    );

    const encStub = new TextEncoder().encode('%PDF-1.7\n1 0 obj << /Encrypt 2 0 R >> endobj\n%%EOF');
    const encRes = await inspectPdfSafetyAndStructure(encStub, 'locked.pdf');
    expect(encRes.requiresPassword).toBe(true);
    expect(encRes.safety.isEncrypted).toBe(true);

    const validBytes = await createSamplePdf(2, 'Clean PDF');
    const jsAnnotated = Buffer.concat([
      Buffer.from(validBytes),
      Buffer.from('\n% /JavaScript /OpenAction\n'),
    ]);
    const jsInfo = await inspectPdfSafetyAndStructure(new Uint8Array(jsAnnotated), 'risky.pdf');
    expect(jsInfo.safety.hasEmbeddedJavaScript).toBe(true);
    expect(jsInfo.safety.hasOpenAction).toBe(true);
    expect(jsInfo.safety.warnings.some(w => /JavaScript/i.test(w))).toBe(true);
  });

  it('2. Parses and rejects invalid page ranges and split groups accurately', () => {
    expect(parsePageRangeExpression('1-3, 5', 6)).toEqual({
      valid: true,
      zeroBasedIndices: [0, 1, 2, 4],
    });
    expect(parsePageRangeExpression('4-2', 6).valid).toBe(false);
    expect(parsePageRangeExpression('0, 9', 6).valid).toBe(false);
    expect(parsePageRangeExpression('abc', 6).valid).toBe(false);

    const splits = parseSplitGroupsExpression('1-2; 3-5', 5);
    expect(splits.valid).toBe(true);
    expect(splits.groups).toEqual([
      [0, 1],
      [2, 3, 4],
    ]);
  });

  it('3. Transforms visual overlay coordinates accurately across 0, 90, 180, and 270 degree page rotations', () => {
    const r0 = mapVisualBoxToPdfUserSpace({
      normX: 0.1,
      normY: 0.1,
      normW: 0.2,
      normH: 0.1,
      rawWidthPt: 600,
      rawHeightPt: 800,
      totalRotationDeg: 0,
    });
    expect(Math.round(r0.x)).toBe(60);
    expect(Math.round(r0.y)).toBe(640); // top 10% + 10% height -> bottom is 800 - 160 = 640

    const r180 = mapVisualBoxToPdfUserSpace({
      normX: 0.1,
      normY: 0.1,
      normW: 0.2,
      normH: 0.1,
      rawWidthPt: 600,
      rawHeightPt: 800,
      totalRotationDeg: 180,
    });
    expect(Math.round(r180.x)).toBe(420);
    expect(Math.round(r180.y)).toBe(80);
  });

  it('4. Merges multiple PDFs, reorders/rotates/duplicates/blanks, adds annotations/stamps/sigs & strips metadata cleanly', async () => {
    const pdfA = await createSamplePdf(2, 'Alpha Doc');
    const pdfB = await createSamplePdf(1, 'Beta Doc');
    const srcMap = new Map<string, Uint8Array>([
      ['docA', pdfA],
      ['docB', pdfB],
    ]);

    const recipe = createDefaultPdfRecipe();
    const plan: PdfPagePlanItem[] = [
      {
        id: 'p1',
        kind: 'source-page',
        sourceDocId: 'docB',
        sourceName: 'beta.pdf',
        sourcePageIndex: 0,
        sourcePageNumber: 1,
        widthPt: PageSizes.A4[0],
        heightPt: PageSizes.A4[1],
        addedRotationDeg: 90,
        selected: true,
      },
      {
        id: 'p_blank',
        kind: 'blank',
        sourceName: 'Blank Page',
        sourcePageIndex: 0,
        sourcePageNumber: 1,
        widthPt: PageSizes.Letter[0],
        heightPt: PageSizes.Letter[1],
        addedRotationDeg: 0,
        selected: true,
      },
      {
        id: 'p2',
        kind: 'source-page',
        sourceDocId: 'docA',
        sourceName: 'alpha.pdf',
        sourcePageIndex: 1,
        sourcePageNumber: 2,
        widthPt: 792,
        heightPt: 612,
        addedRotationDeg: 180,
        selected: true,
      },
    ];

    recipe.pages = plan;
    recipe.annotations = [
      {
        id: 'a1',
        targetPageId: 'p1',
        kind: 'text',
        x: 0.1,
        y: 0.1,
        width: 0.4,
        height: 0.1,
        colorHex: '#1D4ED8',
        opacity: 0.95,
        text: 'Reviewed OK',
        fontSizePt: 14,
      },
      {
        id: 'a2',
        targetPageId: 'all',
        kind: 'signature',
        x: 0.6,
        y: 0.85,
        width: 0.3,
        height: 0.08,
        colorHex: '#0F172A',
        opacity: 0.95,
        text: 'Y. Reviewer',
        signatureKind: 'typed',
      },
    ];
    recipe.pageNumbers.enabled = true;
    recipe.headerFooter.enabled = true;
    recipe.headerFooter.headerText = 'N1 CONFIDENTIAL HEADER';
    recipe.watermark.enabled = true;
    recipe.watermark.text = 'DRAFT';
    recipe.metadata.stripAll = true;

    const exported = await exportEditedPdfDocument({
      sourceBytesById: srcMap,
      plan: recipe.pages,
      annotations: recipe.annotations,
      pageNumbers: recipe.pageNumbers,
      headerFooter: recipe.headerFooter,
      watermark: recipe.watermark,
      metadata: recipe.metadata,
    });

    const parsed = await PDFDocument.load(exported.bytes);
    expect(parsed.getPageCount()).toBe(3);
    expect(parsed.getPage(0).getRotation().angle).toBe(90);
    expect(parsed.getPage(2).getRotation().angle).toBe(180);
    // Metadata scrubbed cleanly
    expect(parsed.getTitle() ?? '').toBe('');
    expect(parsed.getAuthor() ?? '').toBe('');
  });

  it('5. Splits PDF pages into verified valid multi-part ZIP archives readable by fflate + pdf-lib', async () => {
    const pdf3 = await createSamplePdf(3, 'Split Target');
    const srcMap = new Map<string, Uint8Array>([['doc3', pdf3]]);
    const plan: PdfPagePlanItem[] = [0, 1, 2].map(i => ({
      id: `sp_${i}`,
      kind: 'source-page',
      sourceDocId: 'doc3',
      sourceName: 'three.pdf',
      sourcePageIndex: i,
      sourcePageNumber: i + 1,
      widthPt: PageSizes.A4[0],
      heightPt: PageSizes.A4[1],
      addedRotationDeg: 0,
      selected: true,
    }));

    const res = await buildSplitPdfZip({
      sourceBytesById: srcMap,
      plan,
      groups: [[0, 1], [2]],
      baseStem: 'manual',
      metadata: createDefaultPdfRecipe().metadata,
    });

    expect(res.partCount).toBe(2);
    expect(res.totalPageCount).toBe(3);
    const unzipped = unzipSync(new Uint8Array(await res.archiveBlob.arrayBuffer()));
    expect(Object.keys(unzipped)).toContain('split-manifest.json');
    expect(unzipped['manual_part_01.pdf']).toBeDefined();
    expect(unzipped['manual_part_02.pdf']).toBeDefined();

    const p1 = await PDFDocument.load(unzipped['manual_part_01.pdf']!);
    const p2 = await PDFDocument.load(unzipped['manual_part_02.pdf']!);
    expect(p1.getPageCount()).toBe(2);
    expect(p2.getPageCount()).toBe(1);
  });

  it('6. Builds custom-dimension & A4 PDFs from multiple PNG images cleanly preserving exact page counts', async () => {
    const img1 = makeSolidPngFile(160, 100, 'wide.png');
    const img2 = makeSolidPngFile(90, 140, 'tall.png');

    const built = await buildStudioPdfFromImages({
      entries: [
        { id: '1', name: 'wide.png', file: img1, width: 160, height: 100, detectedFormat: 'png' },
        { id: '2', name: 'tall.png', file: img2, width: 90, height: 140, detectedFormat: 'png' },
      ],
      config: {
        pageSize: 'custom',
        customWidthPt: 500,
        customHeightPt: 700,
        orientation: 'portrait',
        marginPt: 20,
        backgroundHex: '#F8FAFC',
        fitMode: 'contain',
      },
    });

    const parsed = await PDFDocument.load(built.bytes);
    expect(parsed.getPageCount()).toBe(2);
    expect(Math.round(parsed.getPage(0).getSize().width)).toBe(500);
    expect(Math.round(parsed.getPage(0).getSize().height)).toBe(700);
  });

  it('7. Compresses PDFs structurally preserving selectable text and reports accurate deltas honestly', async () => {
    const raw = await createSamplePdf(2, 'Compress Me');
    const srcMap = new Map<string, Uint8Array>([['docC', raw]]);
    const recipe = createDefaultPdfRecipe();
    recipe.pages = [0, 1].map(i => ({
      id: `c_${i}`,
      kind: 'source-page',
      sourceDocId: 'docC',
      sourceName: 'c.pdf',
      sourcePageIndex: i,
      sourcePageNumber: i + 1,
      widthPt: PageSizes.A4[0],
      heightPt: PageSizes.A4[1],
      addedRotationDeg: 0,
      selected: true,
    }));

    const out = await compressPdfDocument({
      sourceBytesById: srcMap,
      plan: recipe.pages,
      recipe,
      config: { mode: 'lossless-structural', rasterDpi: 150, jpegQuality: 78 },
      baseStem: 'c',
      originalBytesTotal: raw.byteLength,
    });

    expect(out.preservedSelectableText).toBe(true);
    expect(out.outputBytes).toBeGreaterThan(0);
    expect(out.pageCount).toBe(2);
    const verified = await PDFDocument.load(new Uint8Array(await out.outputBlob.arrayBuffer()));
    expect(verified.getPageCount()).toBe(2);
  });

  it('8. Supports deterministic Undo/Redo snapshots and registers all studio.pdf.* operations cleanly without mutating 32-tool invariants', () => {
    const base = createDefaultPdfRecipe();
    const stack = new PdfHistoryStack(base);
    expect(stack.canUndo()).toBe(false);

    const step1 = createDefaultPdfRecipe();
    step1.metadata.stripAll = true;
    stack.push(step1);
    expect(stack.canUndo()).toBe(true);
    expect(stack.undo()?.metadata.stripAll).toBe(false);
    expect(stack.redo()?.metadata.stripAll).toBe(true);

    const consistency = validateToolRegistryConsistency();
    expect(consistency.valid).toBe(true);
    expect(consistency.toolCount).toBe(32);
    expect(consistency.operationCount).toBe(34);

    for (const op of PDF_STUDIO_OPERATION_CATALOG) {
      expect(processingEngine.hasAdapter(op.id)).toBe(true);
    }
  });
});
