import { zipSync, strToU8 } from 'fflate';
import { sanitizeArchiveSegment } from '../image-studio/export';
import {
  createWorkingCanvas,
  decodeStudioSourceToBitmap,
  getWorking2DContext,
  releaseWorkingCanvas,
} from '../image-studio/render-pipeline';
import { MAX_PDF_PAGES } from './safety';
import { openPdfJsDocument, renderPdfJsPageToBlob } from './renderer';
import type { ImageFormat } from '../image-studio/types';
import type {
  PdfAnnotationItem,
  PdfCompressionConfig,
  PdfCompressionOutcome,
  PdfDocumentRecipeSnapshot,
  PdfFromImagesConfig,
  PdfHeaderFooterConfig,
  PdfImageQueueEntry,
  PdfMetadataConfig,
  PdfPageNumbersConfig,
  PdfPagePlanItem,
  PdfRotationDeg,
  PdfSplitOutputResult,
  PdfWatermarkConfig,
} from './types';

function hexToRgbTuple(hex: string): [number, number, number] {
  const clean = /^#?([0-9a-fA-F]{6})$/.exec(hex.trim());
  if (!clean) return [0.06, 0.09, 0.16];
  const v = clean[1]!;
  return [
    parseInt(v.slice(0, 2), 16) / 255,
    parseInt(v.slice(2, 4), 16) / 255,
    parseInt(v.slice(4, 6), 16) / 255,
  ];
}

export function normalizePdfRotation(deg: number): PdfRotationDeg {
  const m = ((Math.round(deg / 90) * 90) % 360 + 360) % 360;
  if (m === 90 || m === 180 || m === 270) return m;
  return 0;
}

export function getEffectivePageGeometry(
  page: Pick<PdfPagePlanItem, 'widthPt' | 'heightPt' | 'intrinsicRotationDeg' | 'addedRotationDeg'>
): {
  totalRotationDeg: PdfRotationDeg;
  widthPt: number;
  heightPt: number;
  orientation: 'portrait' | 'landscape';
} {
  const totalRotationDeg = normalizePdfRotation(
    (page.intrinsicRotationDeg ?? 0) + page.addedRotationDeg
  );
  const swapped = totalRotationDeg === 90 || totalRotationDeg === 270;
  const widthPt = swapped ? page.heightPt : page.widthPt;
  const heightPt = swapped ? page.widthPt : page.heightPt;
  return {
    totalRotationDeg,
    widthPt,
    heightPt,
    orientation: widthPt > heightPt ? 'landscape' : 'portrait',
  };
}

/**
 * Converts a visual top-left point (vx, vy in pt) to raw unrotated PDF bottom-left coordinates.
 */
export function mapVisualPointToRaw(
  vx: number,
  vy: number,
  rawWidthPt: number,
  rawHeightPt: number,
  totalRotationDeg: PdfRotationDeg
): { x: number; y: number } {
  if (totalRotationDeg === 90) return { x: vy, y: vx };
  if (totalRotationDeg === 180) return { x: rawWidthPt - vx, y: vy };
  if (totalRotationDeg === 270) return { x: rawWidthPt - vy, y: rawHeightPt - vx };
  return { x: vx, y: rawHeightPt - vy };
}

/**
 * Computes visual page bounds (after applying page rotation) and converts normalized
 * top-left visual coordinates (0..1) cleanly into pdf-lib's unrotated bottom-left user space.
 */
export function mapVisualBoxToPdfUserSpace(params: {
  normX: number;
  normY: number;
  normW: number;
  normH: number;
  rawWidthPt: number;
  rawHeightPt: number;
  totalRotationDeg: PdfRotationDeg;
}): { x: number; y: number; width: number; height: number } {
  const { normX, normY, normW, normH, rawWidthPt, rawHeightPt, totalRotationDeg } = params;
  const cx = Math.max(0, Math.min(1, normX));
  const cy = Math.max(0, Math.min(1, normY));
  const cw = Math.max(0.01, Math.min(1 - cx, normW));
  const ch = Math.max(0.01, Math.min(1 - cy, normH));

  if (totalRotationDeg === 90) {
    // Visual space is H x W rotated CW 90: visual (vx, vy) maps -> raw (vy, rawH - vx - vw)
    const rawW = ch * rawWidthPt;
    const rawH = cw * rawHeightPt;
    const x = cy * rawWidthPt;
    const y = cx * rawHeightPt;
    return { x, y, width: rawW, height: rawH };
  }
  if (totalRotationDeg === 180) {
    const w = cw * rawWidthPt;
    const h = ch * rawHeightPt;
    return {
      x: (1 - cx - cw) * rawWidthPt,
      y: cy * rawHeightPt,
      width: w,
      height: h,
    };
  }
  if (totalRotationDeg === 270) {
    const rawW = ch * rawWidthPt;
    const rawH = cw * rawHeightPt;
    return {
      x: (1 - cy - ch) * rawWidthPt,
      y: (1 - cx - cw) * rawHeightPt,
      width: rawW,
      height: rawH,
    };
  }

  // Standard 0 deg (PDF origin is bottom-left, HTML canvas is top-left)
  const w = cw * rawWidthPt;
  const h = ch * rawHeightPt;
  return {
    x: cx * rawWidthPt,
    y: Math.max(0, rawHeightPt - (cy + ch) * rawHeightPt),
    width: w,
    height: h,
  };
}

/**
 * Pure non-destructive Undo/Redo snapshot history stack (bounded to 30 steps).
 */
export const MAX_PDF_HISTORY = 30;

export class PdfHistoryStack {
  private past: PdfDocumentRecipeSnapshot[] = [];
  private present: PdfDocumentRecipeSnapshot;
  private future: PdfDocumentRecipeSnapshot[] = [];

  constructor(initial: PdfDocumentRecipeSnapshot) {
    this.present = clonePdfSnapshot(initial);
  }

  current(): PdfDocumentRecipeSnapshot {
    return this.present;
  }

  canUndo(): boolean {
    return this.past.length > 0;
  }

  canRedo(): boolean {
    return this.future.length > 0;
  }

  depths(): { undo: number; redo: number } {
    return { undo: this.past.length, redo: this.future.length };
  }

  push(next: PdfDocumentRecipeSnapshot): PdfDocumentRecipeSnapshot {
    this.past.push(clonePdfSnapshot(this.present));
    if (this.past.length > MAX_PDF_HISTORY) {
      this.past.shift();
    }
    this.present = clonePdfSnapshot(next);
    this.future = [];
    return this.present;
  }

  undo(): PdfDocumentRecipeSnapshot | null {
    const prev = this.past.pop();
    if (!prev) return null;
    this.future.push(clonePdfSnapshot(this.present));
    this.present = prev;
    return this.present;
  }

  redo(): PdfDocumentRecipeSnapshot | null {
    const next = this.future.pop();
    if (!next) return null;
    this.past.push(clonePdfSnapshot(this.present));
    this.present = next;
    return this.present;
  }

  reset(snapshot: PdfDocumentRecipeSnapshot): void {
    this.past = [];
    this.future = [];
    this.present = clonePdfSnapshot(snapshot);
  }
}

export function clonePdfSnapshot(s: PdfDocumentRecipeSnapshot): PdfDocumentRecipeSnapshot {
  return {
    pages: s.pages.map(p => ({ ...p })),
    annotations: s.annotations.map(a => ({
      ...a,
      points: a.points ? a.points.map(pt => [pt[0], pt[1]] as [number, number]) : undefined,
    })),
    pageNumbers: { ...s.pageNumbers },
    headerFooter: { ...s.headerFooter },
    watermark: { ...s.watermark },
    metadata: {
      fields: { ...s.metadata.fields },
      stripAll: s.metadata.stripAll,
      updateOnExport: s.metadata.updateOnExport,
    },
  };
}

function doesPlanPageMatchRange(
  planPositionOneBased: number,
  totalPlanPages: number,
  rangeExpr: string,
  isSelected: boolean
): boolean {
  const expr = rangeExpr.trim().toLowerCase();
  if (!expr || expr === 'all') return true;
  if (expr === 'selected') return isSelected;
  const parts = expr.split(',').map(p => p.trim()).filter(Boolean);
  for (const part of parts) {
    const m = /^(\d+)\s*-\s*(\d+)$/.exec(part);
    if (m) {
      const a = Number(m[1]);
      const b = Number(m[2]);
      if (planPositionOneBased >= a && planPositionOneBased <= b) return true;
    } else if (/^\d+$/.test(part) && Number(part) === planPositionOneBased && planPositionOneBased <= totalPlanPages) {
      return true;
    }
  }
  return false;
}

/**
 * Decodes/converts typed/drawn PNG data URLs safely to Uint8Array without network fetch.
 */
function dataUrlToBytes(dataUrl: string): Uint8Array | null {
  const idx = dataUrl.indexOf(',');
  if (idx < 0) return null;
  const b64 = dataUrl.slice(idx + 1);
  if (typeof atob === 'function') {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  return new Uint8Array(Buffer.from(b64, 'base64'));
}

/**
 * Builds and exports an edited/merged/annotated/stamped PDF document non-destructively
 * from original source buffers + planned page operations.
 */
export async function exportEditedPdfDocument(params: {
  sourceBytesById: Map<string, Uint8Array>;
  plan: PdfPagePlanItem[];
  annotations: PdfAnnotationItem[];
  pageNumbers: PdfPageNumbersConfig;
  headerFooter: PdfHeaderFooterConfig;
  watermark: PdfWatermarkConfig;
  metadata: PdfMetadataConfig;
  targetPageIdsSubset?: string[];
  signal?: AbortSignal;
}): Promise<{ bytes: Uint8Array; pageCount: number }> {
  const {
    sourceBytesById,
    plan,
    annotations,
    pageNumbers,
    headerFooter,
    watermark,
    metadata,
    targetPageIdsSubset,
    signal,
  } = params;

  const targetPages = targetPageIdsSubset
    ? plan.filter(p => targetPageIdsSubset.includes(p.id))
    : plan;

  if (targetPages.length === 0) {
    throw new Error('Select or keep at least one page to export a PDF.');
  }
  if (targetPages.length > MAX_PDF_PAGES) {
    throw new Error(`Export exceeds N1 browser safety cap (${MAX_PDF_PAGES} pages).`);
  }

  const { PDFDocument, PageSizes, StandardFonts, degrees, rgb } = await import('pdf-lib');

  const outDoc = await PDFDocument.create();
  const fontRegular = await outDoc.embedFont(StandardFonts.Helvetica);
  const fontItalic = await outDoc.embedFont(StandardFonts.HelveticaOblique);

  // Cache parsed source PDFs so copyPages runs once per source document
  const loadedSources = new Map<string, Awaited<ReturnType<typeof PDFDocument.load>>>();
  for (const p of targetPages) {
    if (p.kind !== 'source-page' || !p.sourceDocId || loadedSources.has(p.sourceDocId)) continue;
    const raw = sourceBytesById.get(p.sourceDocId);
    if (!raw) {
      throw new Error(`Missing source PDF bytes for "${p.sourceName}".`);
    }
    const srcDoc = await PDFDocument.load(raw, { ignoreEncryption: false, updateMetadata: false });
    loadedSources.set(p.sourceDocId, srcDoc);
  }

  // Optional watermark image embed
  let watermarkEmbeddedImg: Awaited<ReturnType<typeof outDoc.embedPng>> | null = null;
  if (watermark.enabled && watermark.kind === 'image' && watermark.imageBytes) {
    watermarkEmbeddedImg =
      watermark.imageMime === 'image/jpeg'
        ? await outDoc.embedJpg(watermark.imageBytes)
        : await outDoc.embedPng(watermark.imageBytes);
  }

  for (let idx = 0; idx < targetPages.length; idx++) {
    if (signal?.aborted) {
      throw new DOMException('PDF export cancelled', 'AbortError');
    }

    const planItem = targetPages[idx]!;
    let page: ReturnType<typeof outDoc.addPage>;

    if (planItem.kind === 'blank') {
      const w = Math.max(72, planItem.widthPt || PageSizes.A4[0]);
      const h = Math.max(72, planItem.heightPt || PageSizes.A4[1]);
      page = outDoc.addPage([w, h]);
      if (planItem.blankBackgroundHex && planItem.blankBackgroundHex.toUpperCase() !== '#FFFFFF') {
        const [r, g, b] = hexToRgbTuple(planItem.blankBackgroundHex);
        page.drawRectangle({ x: 0, y: 0, width: w, height: h, color: rgb(r, g, b) });
      }
      const blankRot = normalizePdfRotation(
        (planItem.intrinsicRotationDeg ?? 0) + planItem.addedRotationDeg
      );
      if (blankRot !== 0) {
        page.setRotation(degrees(blankRot));
      }
    } else {
      const srcDoc = loadedSources.get(planItem.sourceDocId!);
      if (!srcDoc) throw new Error(`Missing loaded source document for "${planItem.sourceName}".`);
      const [copied] = await outDoc.copyPages(srcDoc, [planItem.sourcePageIndex]);
      if (!copied) throw new Error(`Failed copying page ${planItem.sourcePageNumber} of "${planItem.sourceName}".`);
      page = outDoc.addPage(copied);
      const baseAngle = page.getRotation().angle;
      const finalAngle = normalizePdfRotation(baseAngle + planItem.addedRotationDeg);
      page.setRotation(degrees(finalAngle));
    }

    const sz = page.getSize();
    const rotAngle = normalizePdfRotation(page.getRotation().angle);
    const visWidth = rotAngle === 90 || rotAngle === 270 ? sz.height : sz.width;
    const visHeight = rotAngle === 90 || rotAngle === 270 ? sz.width : sz.height;
    const oneBasedPage = idx + 1;

    // 1. Page-specific or global annotations
    const matchingAnnots = annotations.filter(
      a => a.targetPageId === 'all' || a.targetPageId === planItem.id
    );
    for (const ann of matchingAnnots) {
      const [cr, cg, cb] = hexToRgbTuple(ann.colorHex);
      const mapped = mapVisualBoxToPdfUserSpace({
        normX: ann.x,
        normY: ann.y,
        normW: ann.width,
        normH: ann.height,
        rawWidthPt: sz.width,
        rawHeightPt: sz.height,
        totalRotationDeg: rotAngle,
      });

      if (ann.kind === 'highlight') {
        page.drawRectangle({
          x: mapped.x,
          y: mapped.y,
          width: mapped.width,
          height: mapped.height,
          color: rgb(cr, cg, cb),
          opacity: Math.max(0.08, Math.min(0.8, ann.opacity)),
        });
      } else if (ann.kind === 'rect') {
        page.drawRectangle({
          x: mapped.x,
          y: mapped.y,
          width: mapped.width,
          height: mapped.height,
          borderColor: rgb(cr, cg, cb),
          borderWidth: Math.max(0.5, ann.strokeWidthPt ?? 2),
          opacity: Math.max(0.1, Math.min(1, ann.opacity)),
        });
      } else if (ann.kind === 'drawing' && ann.points && ann.points.length >= 2) {
        const thickness = Math.max(0.75, ann.strokeWidthPt ?? 2.2);
        const op = Math.max(0.1, Math.min(1, ann.opacity));
        for (let pi = 0; pi < ann.points.length - 1; pi++) {
          const p0 = ann.points[pi]!;
          const p1 = ann.points[pi + 1]!;
          const s0 = mapVisualBoxToPdfUserSpace({
            normX: ann.x + p0[0] * ann.width,
            normY: ann.y + p0[1] * ann.height,
            normW: 0.001,
            normH: 0.001,
            rawWidthPt: sz.width,
            rawHeightPt: sz.height,
            totalRotationDeg: rotAngle,
          });
          const s1 = mapVisualBoxToPdfUserSpace({
            normX: ann.x + p1[0] * ann.width,
            normY: ann.y + p1[1] * ann.height,
            normW: 0.001,
            normH: 0.001,
            rawWidthPt: sz.width,
            rawHeightPt: sz.height,
            totalRotationDeg: rotAngle,
          });
          page.drawLine({
            start: { x: s0.x, y: s0.y },
            end: { x: s1.x, y: s1.y },
            thickness,
            color: rgb(cr, cg, cb),
            opacity: op,
          });
        }
      } else if (ann.kind === 'text' && ann.text) {
        const sizePt = Math.max(7, Math.min(72, ann.fontSizePt ?? 14));
        const visX = ann.x * visWidth + 2;
        const visY = ann.y * visHeight + sizePt;
        const anchor = mapVisualPointToRaw(visX, visY, sz.width, sz.height, rotAngle);
        page.drawText(ann.text, {
          x: anchor.x,
          y: anchor.y,
          size: sizePt,
          font: fontRegular,
          color: rgb(cr, cg, cb),
          opacity: Math.max(0.1, Math.min(1, ann.opacity)),
          maxWidth: Math.max(24, ann.width * visWidth),
          rotate: degrees(rotAngle),
        });
      } else if (ann.kind === 'signature') {
        const sigImgBytes =
          ann.signatureImageBytes ??
          (ann.signatureImageDataUrl ? dataUrlToBytes(ann.signatureImageDataUrl) : null);
        if (sigImgBytes && sigImgBytes.byteLength > 8) {
          const isPng = sigImgBytes[0] === 0x89 && sigImgBytes[1] === 0x50;
          const embeddedSig = isPng ? await outDoc.embedPng(sigImgBytes) : await outDoc.embedJpg(sigImgBytes);
          const fitScale = Math.min(
            (ann.width * visWidth) / embeddedSig.width,
            (ann.height * visHeight) / embeddedSig.height
          );
          const drawW = embeddedSig.width * fitScale;
          const drawH = embeddedSig.height * fitScale;
          const visCx = (ann.x + ann.width / 2) * visWidth;
          const visCy = (ann.y + ann.height / 2) * visHeight;
          const anchor = mapVisualPointToRaw(
            visCx - drawW / 2,
            visCy + drawH / 2,
            sz.width,
            sz.height,
            rotAngle
          );
          page.drawImage(embeddedSig, {
            x: anchor.x,
            y: anchor.y,
            width: drawW,
            height: drawH,
            opacity: Math.max(0.1, Math.min(1, ann.opacity)),
            rotate: degrees(rotAngle),
          });
        } else if (ann.text) {
          const sizePt = Math.max(12, Math.min(48, ann.fontSizePt ?? 22));
          const anchor = mapVisualPointToRaw(
            ann.x * visWidth + 4,
            (ann.y + ann.height * 0.65) * visHeight,
            sz.width,
            sz.height,
            rotAngle
          );
          page.drawText(ann.text, {
            x: anchor.x,
            y: anchor.y,
            size: sizePt,
            font: fontItalic,
            color: rgb(cr, cg, cb),
            opacity: Math.max(0.15, Math.min(1, ann.opacity)),
            rotate: degrees(rotAngle),
          });
        }
      }
    }

    // 2. Watermarks (text or image, centered or tiled)
    if (
      watermark.enabled &&
      doesPlanPageMatchRange(oneBasedPage, targetPages.length, watermark.pageRangeExpr, planItem.selected)
    ) {
      const [wr, wg, wb] = hexToRgbTuple(watermark.colorHex);
      const op = Math.max(0.05, Math.min(0.95, watermark.opacity));
      if (watermark.kind === 'text' && watermark.text.trim()) {
        const fs = Math.max(10, Math.min(96, watermark.fontSizePt));
        if (watermark.tiled) {
          const stepX = Math.max(140, visWidth / 3);
          const stepY = Math.max(140, visHeight / 4);
          for (let gx = 40; gx < visWidth; gx += stepX) {
            for (let gy = 60; gy < visHeight; gy += stepY) {
              const anchor = mapVisualPointToRaw(gx, gy, sz.width, sz.height, rotAngle);
              page.drawText(watermark.text, {
                x: anchor.x,
                y: anchor.y,
                size: fs,
                font: fontRegular,
                color: rgb(wr, wg, wb),
                opacity: op,
                rotate: degrees(rotAngle + watermark.rotationDeg),
              });
            }
          }
        } else {
          const anchor = mapVisualPointToRaw(
            Math.max(24, visWidth * 0.24),
            Math.max(24, visHeight * 0.52),
            sz.width,
            sz.height,
            rotAngle
          );
          page.drawText(watermark.text, {
            x: anchor.x,
            y: anchor.y,
            size: fs,
            font: fontRegular,
            color: rgb(wr, wg, wb),
            opacity: op,
            rotate: degrees(rotAngle + watermark.rotationDeg),
          });
        }
      } else if (watermark.kind === 'image' && watermarkEmbeddedImg) {
        const maxW = visWidth * (Math.max(8, Math.min(80, watermark.scalePct)) / 100);
        const s = maxW / watermarkEmbeddedImg.width;
        const dw = watermarkEmbeddedImg.width * s;
        const dh = watermarkEmbeddedImg.height * s;
        const anchor = mapVisualPointToRaw(
          (visWidth - dw) / 2,
          (visHeight + dh) / 2,
          sz.width,
          sz.height,
          rotAngle
        );
        page.drawImage(watermarkEmbeddedImg, {
          x: anchor.x,
          y: anchor.y,
          width: dw,
          height: dh,
          opacity: op,
          rotate: degrees(rotAngle),
        });
      }
    }

    // 3. Page numbers
    if (
      pageNumbers.enabled &&
      doesPlanPageMatchRange(oneBasedPage, targetPages.length, pageNumbers.pageRangeExpr, planItem.selected)
    ) {
      const numVal = Math.max(1, Math.round(pageNumbers.startAt)) + idx;
      const label =
        pageNumbers.format === 'number-only'
          ? String(numVal)
          : pageNumbers.format === 'page-n'
          ? `Page ${numVal}`
          : `${numVal} / ${Math.max(1, Math.round(pageNumbers.startAt)) + targetPages.length - 1}`;
      const [pr, pg, pb] = hexToRgbTuple(pageNumbers.colorHex);
      const fs = Math.max(7, Math.min(24, pageNumbers.fontSizePt));
      const tw = fontRegular.widthOfTextAtSize(label, fs);
      const margin = 26;
      const vx =
        pageNumbers.position === 'bottom-left'
          ? margin
          : pageNumbers.position === 'bottom-right' || pageNumbers.position === 'top-right'
          ? Math.max(margin, visWidth - tw - margin)
          : (visWidth - tw) / 2;
      const vy = pageNumbers.position === 'top-right' ? 28 : Math.max(margin, visHeight - 20);
      const anchor = mapVisualPointToRaw(vx, vy, sz.width, sz.height, rotAngle);

      page.drawText(label, {
        x: anchor.x,
        y: anchor.y,
        size: fs,
        font: fontRegular,
        color: rgb(pr, pg, pb),
        opacity: Math.max(0.15, Math.min(1, pageNumbers.opacity)),
        rotate: degrees(rotAngle),
      });
    }

    // 4. Headers & Footers
    if (
      headerFooter.enabled &&
      doesPlanPageMatchRange(oneBasedPage, targetPages.length, headerFooter.pageRangeExpr, planItem.selected)
    ) {
      const [hr, hg, hb] = hexToRgbTuple(headerFooter.colorHex);
      const fs = Math.max(7, Math.min(20, headerFooter.fontSizePt));
      const op = Math.max(0.15, Math.min(1, headerFooter.opacity));
      if (headerFooter.headerText.trim()) {
        const anchor = mapVisualPointToRaw(28, 28, sz.width, sz.height, rotAngle);
        page.drawText(headerFooter.headerText.trim(), {
          x: anchor.x,
          y: anchor.y,
          size: fs,
          font: fontRegular,
          color: rgb(hr, hg, hb),
          opacity: op,
          rotate: degrees(rotAngle),
        });
      }
      if (headerFooter.footerText.trim()) {
        const anchor = mapVisualPointToRaw(28, Math.max(24, visHeight - 20), sz.width, sz.height, rotAngle);
        page.drawText(headerFooter.footerText.trim(), {
          x: anchor.x,
          y: anchor.y,
          size: fs,
          font: fontRegular,
          color: rgb(hr, hg, hb),
          opacity: op,
          rotate: degrees(rotAngle),
        });
      }
    }
  }

  // Apply Metadata policy explicitly
  if (metadata.stripAll) {
    outDoc.setTitle('');
    outDoc.setAuthor('');
    outDoc.setSubject('');
    outDoc.setKeywords([]);
    outDoc.setCreator('');
    outDoc.setProducer('');
  } else if (metadata.updateOnExport) {
    outDoc.setTitle(metadata.fields.title);
    outDoc.setAuthor(metadata.fields.author);
    outDoc.setSubject(metadata.fields.subject);
    outDoc.setKeywords(
      metadata.fields.keywords
        .split(',')
        .map(k => k.trim())
        .filter(Boolean)
    );
    outDoc.setCreator(metadata.fields.creator || 'N1 PDF Studio');
    outDoc.setProducer(metadata.fields.producer || 'N1 Local Client PDF Engine (pdf-lib)');
  }

  const bytes = await outDoc.save({ useObjectStreams: true, addDefaultPage: false });
  return { bytes, pageCount: outDoc.getPageCount() };
}

/**
 * Splits a planned document either by individual single-page files OR custom semicolon-separated groups
 * into a sanitized local ZIP archive.
 */
export async function buildSplitPdfZip(params: {
  sourceBytesById: Map<string, Uint8Array>;
  plan: PdfPagePlanItem[];
  groups: number[][]; // 0-based indices into `plan`
  baseStem: string;
  metadata: PdfMetadataConfig;
  signal?: AbortSignal;
}): Promise<PdfSplitOutputResult> {
  const { sourceBytesById, plan, groups, baseStem, metadata, signal } = params;
  const cleanStem = sanitizeArchiveSegment(baseStem.replace(/\.pdf$/i, ''), 'document');
  const filesMap: Record<string, Uint8Array> = {};
  const filenames: string[] = [];
  let totalPageCount = 0;

  for (let gi = 0; gi < groups.length; gi++) {
    if (signal?.aborted) throw new DOMException('Split export cancelled', 'AbortError');
    const idxs = groups[gi]!;
    const subsetIds = idxs.map(i => plan[i]?.id).filter((id): id is string => Boolean(id));
    if (subsetIds.length === 0) continue;

    const exported = await exportEditedPdfDocument({
      sourceBytesById,
      plan,
      annotations: [],
      pageNumbers: {
        enabled: false,
        position: 'bottom-center',
        format: 'number-only',
        startAt: 1,
        fontSizePt: 10,
        colorHex: '#334155',
        opacity: 0.85,
        pageRangeExpr: 'all',
      },
      headerFooter: {
        enabled: false,
        headerText: '',
        footerText: '',
        fontSizePt: 10,
        colorHex: '#475569',
        opacity: 0.85,
        pageRangeExpr: 'all',
      },
      watermark: {
        enabled: false,
        kind: 'text',
        text: '',
        fontSizePt: 32,
        colorHex: '#64748B',
        opacity: 0.25,
        rotationDeg: -35,
        tiled: false,
        scalePct: 24,
        pageRangeExpr: 'all',
      },
      metadata,
      targetPageIdsSubset: subsetIds,
      signal,
    });

    const pad = String(gi + 1).padStart(Math.max(2, String(groups.length).length), '0');
    const outName = `${cleanStem}_part_${pad}.pdf`;
    filesMap[outName] = exported.bytes;
    filenames.push(outName);
    totalPageCount += exported.pageCount;
  }

  filesMap['split-manifest.json'] = strToU8(
    JSON.stringify(
      {
        createdAtIso: new Date().toISOString(),
        generator: 'N1 PDF Studio (browser-local)',
        partCount: filenames.length,
        totalPageCount,
        filenames,
      },
      null,
      2
    )
  );

  const zipBytes = zipSync(filesMap, { level: 1 });
  return {
    archiveBlob: new Blob([Uint8Array.from(zipBytes)], { type: 'application/zip' }),
    archiveFilename: `${cleanStem}_split_parts.zip`,
    partCount: filenames.length,
    totalPageCount,
    filenames,
  };
}

/**
 * Performs genuine browser-local PDF compression via either lossless structural stream compaction
 * (preserving selectable text/vector streams) or opt-in page rasterization & JPEG recompression.
 */
export async function compressPdfDocument(params: {
  sourceBytesById: Map<string, Uint8Array>;
  plan: PdfPagePlanItem[];
  recipe: PdfDocumentRecipeSnapshot;
  config: PdfCompressionConfig;
  baseStem: string;
  originalBytesTotal: number;
  signal?: AbortSignal;
  onProgress?: (current: number, total: number) => void;
}): Promise<PdfCompressionOutcome> {
  const {
    sourceBytesById,
    plan,
    recipe,
    config,
    baseStem,
    originalBytesTotal,
    signal,
    onProgress,
  } = params;
  const cleanStem = sanitizeArchiveSegment(baseStem.replace(/\.pdf$/i, ''), 'document');

  if (config.mode === 'lossless-structural') {
    onProgress?.(1, 1);
    const out = await exportEditedPdfDocument({
      sourceBytesById,
      plan,
      annotations: recipe.annotations,
      pageNumbers: recipe.pageNumbers,
      headerFooter: recipe.headerFooter,
      watermark: recipe.watermark,
      metadata: recipe.metadata,
      signal,
    });

    const outputBytes = out.bytes.byteLength;
    const bytesDelta = originalBytesTotal - outputBytes;
    const percentSaved =
      originalBytesTotal > 0 ? Math.round((bytesDelta / originalBytesTotal) * 100) : 0;
    const increasedSize = outputBytes > originalBytesTotal;

    return {
      outputBlob: new Blob([Uint8Array.from(out.bytes)], { type: 'application/pdf' }),
      filename: `${cleanStem}_optimized.pdf`,
      originalBytes: originalBytesTotal,
      outputBytes,
      bytesDelta,
      percentSaved,
      increasedSize,
      preservedSelectableText: true,
      pageCount: out.pageCount,
      modeUsed: 'lossless-structural',
      note: increasedSize
        ? 'Structural re-packing enlarged this already compact PDF while preserving selectable text and vectors.'
        : 'Lossless object-stream optimization preserved selectable text and vector content.',
    };
  }

  // Opt-in rasterized recompression (explicitly discloses text rasterization)
  const intermediate = await exportEditedPdfDocument({
    sourceBytesById,
    plan,
    annotations: recipe.annotations,
    pageNumbers: recipe.pageNumbers,
    headerFooter: recipe.headerFooter,
    watermark: recipe.watermark,
    metadata: recipe.metadata,
    signal,
  });

  const pdfJsDoc = await openPdfJsDocument(intermediate.bytes);
  const { PDFDocument } = await import('pdf-lib');
  const rasterDoc = await PDFDocument.create();
  const scale = config.rasterDpi / 72;

  try {
    for (let i = 1; i <= pdfJsDoc.numPages; i++) {
      if (signal?.aborted) throw new DOMException('Compression aborted', 'AbortError');
      onProgress?.(i, pdfJsDoc.numPages);

      const page = await pdfJsDoc.getPage(i);
      const vp1x = page.getViewport({ scale: 1 });
      page.cleanup();

      const rendered = await renderPdfJsPageToBlob({
        pdfJsDoc,
        pageNumber: i,
        scale,
        outputMime: 'image/jpeg',
        quality: Math.max(0.35, Math.min(0.95, config.jpegQuality / 100)),
        backgroundHex: '#FFFFFF',
        signal,
      });

      const jpgBytes = new Uint8Array(await rendered.blob.arrayBuffer());
      const embeddedJpg = await rasterDoc.embedJpg(jpgBytes);
      const newPage = rasterDoc.addPage([vp1x.width, vp1x.height]);
      newPage.drawImage(embeddedJpg, { x: 0, y: 0, width: vp1x.width, height: vp1x.height });
    }
  } finally {
    await pdfJsDoc.destroy();
  }

  if (recipe.metadata.stripAll) {
    rasterDoc.setTitle('');
    rasterDoc.setAuthor('');
    rasterDoc.setSubject('');
    rasterDoc.setKeywords([]);
    rasterDoc.setCreator('');
    rasterDoc.setProducer('');
  } else {
    rasterDoc.setCreator('N1 PDF Studio');
    rasterDoc.setProducer('N1 PDF Studio Raster Optimizer');
  }

  const finalBytes = await rasterDoc.save({ useObjectStreams: true });
  const outputBytes = finalBytes.byteLength;
  const bytesDelta = originalBytesTotal - outputBytes;
  const percentSaved =
    originalBytesTotal > 0 ? Math.round((bytesDelta / originalBytesTotal) * 100) : 0;

  return {
    outputBlob: new Blob([Uint8Array.from(finalBytes)], { type: 'application/pdf' }),
    filename: `${cleanStem}_raster_${config.rasterDpi}dpi.pdf`,
    originalBytes: originalBytesTotal,
    outputBytes,
    bytesDelta,
    percentSaved,
    increasedSize: outputBytes > originalBytesTotal,
    preservedSelectableText: false,
    pageCount: rasterDoc.getPageCount(),
    modeUsed: 'rasterized-recompress',
    note: `Pages rasterized to JPEG (${config.rasterDpi} DPI, Q=${config.jpegQuality}%). Selectable text was converted to compressed page images as requested.`,
  };
}

/**
 * Converts JPG, PNG, WebP, BMP, HEIC/HEIF, or sanitized SVG images locally into a multi-page PDF.
 */
export async function buildStudioPdfFromImages(params: {
  entries: PdfImageQueueEntry[];
  config: PdfFromImagesConfig;
  signal?: AbortSignal;
}): Promise<{ bytes: Uint8Array; pageCount: number }> {
  const { entries, config, signal } = params;
  if (entries.length === 0) {
    throw new Error('Add at least one image to build a PDF.');
  }

  const { PDFDocument, PageSizes, rgb } = await import('pdf-lib');
  const doc = await PDFDocument.create();
  doc.setCreator('N1 PDF Studio');
  doc.setProducer('N1 Local Images-to-PDF Engine (pdf-lib)');

  const [bgR, bgG, bgB] = hexToRgbTuple(config.backgroundHex);
  const bgNeedsPaint = config.backgroundHex.toUpperCase() !== '#FFFFFF';

  for (let i = 0; i < entries.length; i++) {
    if (signal?.aborted) throw new DOMException('Image-to-PDF aborted', 'AbortError');
    const entry = entries[i]!;
    const rawBytes = new Uint8Array(await entry.file.arrayBuffer());

    const isDirectJpg =
      rawBytes.length >= 3 && rawBytes[0] === 0xff && rawBytes[1] === 0xd8 && rawBytes[2] === 0xff;
    const isDirectPng =
      rawBytes.length >= 8 &&
      rawBytes[0] === 0x89 &&
      rawBytes[1] === 0x50 &&
      rawBytes[2] === 0x4e &&
      rawBytes[3] === 0x47;

    let embeddedImg: Awaited<ReturnType<typeof doc.embedJpg>>;
    if (isDirectJpg) {
      embeddedImg = await doc.embedJpg(rawBytes);
    } else if (isDirectPng) {
      embeddedImg = await doc.embedPng(rawBytes);
    } else {
      // Transcode WebP / BMP / HEIC / SVG cleanly locally to PNG bytes via Canvas
      const fmt = (entry.detectedFormat || 'png') as ImageFormat;
      const decoded = await decodeStudioSourceToBitmap({ blob: entry.file, format: fmt });
      const c = createWorkingCanvas(decoded.width, decoded.height);
      try {
        const ctx = getWorking2DContext(c);
        ctx.drawImage(decoded.bitmap, 0, 0, decoded.width, decoded.height);
        const pngBlob =
          'convertToBlob' in c
            ? await c.convertToBlob({ type: 'image/png' })
            : await new Promise<Blob>((res, rej) =>
                (c as HTMLCanvasElement).toBlob(b => (b ? res(b) : rej(new Error('PNG encode failed'))), 'image/png')
              );
        const pngBytes = new Uint8Array(await pngBlob.arrayBuffer());
        embeddedImg = await doc.embedPng(pngBytes);
      } finally {
        decoded.bitmap.close();
        releaseWorkingCanvas(c);
      }
    }

    const imgW = embeddedImg.width;
    const imgH = embeddedImg.height;
    let pageW = imgW;
    let pageH = imgH;

    if (config.pageSize === 'fit') {
      if (config.orientation === 'portrait' && pageW > pageH) [pageW, pageH] = [pageH, pageW];
      if (config.orientation === 'landscape' && pageH > pageW) [pageW, pageH] = [pageH, pageW];
    } else if (config.pageSize === 'custom') {
      pageW = Math.max(72, Math.min(3000, config.customWidthPt));
      pageH = Math.max(72, Math.min(3000, config.customHeightPt));
      if (config.orientation === 'landscape' && pageH > pageW) [pageW, pageH] = [pageH, pageW];
      if (config.orientation === 'portrait' && pageW > pageH) [pageW, pageH] = [pageH, pageW];
    } else {
      const base = config.pageSize === 'letter' ? PageSizes.Letter : PageSizes.A4;
      const short = Math.min(base[0], base[1]);
      const long = Math.max(base[0], base[1]);
      if (config.orientation === 'landscape') [pageW, pageH] = [long, short];
      else if (config.orientation === 'portrait') [pageW, pageH] = [short, long];
      else [pageW, pageH] = imgW > imgH ? [long, short] : [short, long];
    }

    const page = doc.addPage([pageW, pageH]);
    if (bgNeedsPaint) {
      page.drawRectangle({ x: 0, y: 0, width: pageW, height: pageH, color: rgb(bgR, bgG, bgB) });
    }

    const margin = config.pageSize === 'fit' ? 0 : Math.max(0, Math.min(120, config.marginPt));
    const innerW = Math.max(16, pageW - margin * 2);
    const innerH = Math.max(16, pageH - margin * 2);
    const scale =
      config.fitMode === 'cover'
        ? Math.max(innerW / imgW, innerH / imgH)
        : Math.min(innerW / imgW, innerH / imgH);
    const drawW = imgW * scale;
    const drawH = imgH * scale;

    page.drawImage(embeddedImg, {
      x: margin + (innerW - drawW) / 2,
      y: margin + (innerH - drawH) / 2,
      width: drawW,
      height: drawH,
    });
  }

  const bytes = await doc.save({ useObjectStreams: true });
  return { bytes, pageCount: doc.getPageCount() };
}
