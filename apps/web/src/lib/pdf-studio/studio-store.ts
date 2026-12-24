'use client';

import { useSyncExternalStore } from 'react';
import { acquireHeavyWorkload } from '../graphics/workload-coordinator';
import { sharedAssetStore } from '../processing/asset-store';
import { processingEngine } from '../processing/engine';
import { resourceLifecycle } from '../processing/lifecycle';
import { detectFileFormat } from '../image-converter/format-detector';
import { sanitizeArchiveSegment } from '../image-studio/export';
import { registerPdfStudioOperations } from './operations';
import {
  clonePdfSnapshot,
  exportEditedPdfDocument,
  getEffectivePageGeometry,
  normalizePdfRotation,
  PdfHistoryStack,
} from './processor';
import {
  openPdfJsDocument,
  renderPdfJsPageToBlob,
  type PdfJsDocProxy,
} from './renderer';
import {
  inspectPdfSafetyAndStructure,
  parsePageRangeExpression,
  parseSplitGroupsExpression,
} from './safety';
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
  PdfRenderedPageImage,
  PdfRotationDeg,
  PdfSourceDocumentRecord,
  PdfSplitOutputResult,
  PdfStudioModeId,
  PdfTextExtractionResult,
  PdfToImagesConfig,
  PdfWatermarkConfig,
} from './types';

export interface PdfStudioSnapshot {
  sessionId: string;
  mode: PdfStudioModeId;
  documents: PdfSourceDocumentRecord[];
  pages: PdfPagePlanItem[];
  activePageId: string | null;
  annotations: PdfAnnotationItem[];
  pageNumbers: PdfPageNumbersConfig;
  headerFooter: PdfHeaderFooterConfig;
  watermark: PdfWatermarkConfig;
  metadata: PdfMetadataConfig;
  compressionConfig: PdfCompressionConfig;
  compressionResult: PdfCompressionOutcome | null;
  imagesQueue: PdfImageQueueEntry[];
  imagesToPdfConfig: PdfFromImagesConfig;
  toImagesConfig: PdfToImagesConfig;
  renderedImages: PdfRenderedPageImage[];
  textResult: PdfTextExtractionResult | null;
  splitExpr: string;
  splitResult: PdfSplitOutputResult | null;
  lastExportResult: {
    filename: string;
    byteSize: number;
    pageCount: number;
    sharedAssetId?: string;
    revision: number;
  } | null;
  docRevision: number;
  isExportStale: boolean;
  isBusy: boolean;
  busyLabel: string | null;
  lastError: string | null;
  canUndo: boolean;
  canRedo: boolean;
  undoCount: number;
  redoCount: number;
  thumbnailUrlsVersion: number;
}

const MAX_PDF_THUMBNAIL_URLS = 72; // Exceeds 40-item visible window so active URLs never revoke mid-render

export function createDefaultPdfRecipe(): PdfDocumentRecipeSnapshot {
  return {
    pages: [],
    annotations: [],
    pageNumbers: {
      enabled: false,
      position: 'bottom-center',
      format: 'n-of-total',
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
      fontSizePt: 9,
      colorHex: '#475569',
      opacity: 0.85,
      pageRangeExpr: 'all',
    },
    watermark: {
      enabled: false,
      kind: 'text',
      text: 'CONFIDENTIAL',
      fontSizePt: 40,
      colorHex: '#64748B',
      opacity: 0.24,
      rotationDeg: -35,
      tiled: false,
      scalePct: 24,
      pageRangeExpr: 'all',
    },
    metadata: {
      fields: {
        title: '',
        author: '',
        subject: '',
        keywords: '',
        creator: 'N1 PDF Studio',
        producer: 'N1 Local Client PDF Engine (pdf-lib)',
      },
      stripAll: false,
      updateOnExport: false,
    },
  };
}

export class N1PdfStudioController {
  readonly sessionId: string;
  private mode: PdfStudioModeId = 'organize';
  private documents: PdfSourceDocumentRecord[] = [];
  private sourceBytes = new Map<string, Uint8Array>();
  private pdfJsDocs = new Map<string, PdfJsDocProxy>();
  private history = new PdfHistoryStack(createDefaultPdfRecipe());
  private activePageId: string | null = null;
  private activeJobId: string | null = null;
  private abortController: AbortController | null = null;

  private compressionConfig: PdfCompressionConfig = {
    mode: 'lossless-structural',
    rasterDpi: 150,
    jpegQuality: 78,
  };
  private compressionResult: PdfCompressionOutcome | null = null;

  private imagesQueue: PdfImageQueueEntry[] = [];
  private imagesToPdfConfig: PdfFromImagesConfig = {
    pageSize: 'a4',
    customWidthPt: 595,
    customHeightPt: 842,
    orientation: 'auto',
    marginPt: 24,
    backgroundHex: '#FFFFFF',
    fitMode: 'contain',
  };

  private toImagesConfig: PdfToImagesConfig = {
    format: 'png',
    dpi: 150,
    quality: 90,
    scope: 'all',
    pageRangeExpr: '1',
  };
  private renderedImages: PdfRenderedPageImage[] = [];
  private textResult: PdfTextExtractionResult | null = null;
  private splitExpr = '1-1';
  private splitResult: PdfSplitOutputResult | null = null;
  private lastExportBlob: Blob | null = null;
  private lastExportResult: PdfStudioSnapshot['lastExportResult'] = null;
  private docRevision = 0;

  private isBusy = false;
  private busyLabel: string | null = null;
  private lastError: string | null = null;

  // Bounded LRU rendered thumbnail cache (never retains all 100+ page thumbnails simultaneously)
  private thumbnailUrls = new Map<string, string>();
  private thumbnailOrder: string[] = [];
  private pendingThumbKeys = new Set<string>();
  private thumbnailUrlsVersion = 0;

  private listeners = new Set<() => void>();
  private cachedSnapshot: PdfStudioSnapshot | null = null;

  constructor(sessionId?: string) {
    registerPdfStudioOperations();
    this.sessionId =
      sessionId || `pdf_studio_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  }

  private emit(): void {
    this.cachedSnapshot = null;
    for (const listener of this.listeners) {
      try {
        listener();
      } catch {
        // isolate subscriber errors
      }
    }
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = (): PdfStudioSnapshot => {
    if (this.cachedSnapshot) return this.cachedSnapshot;
    const cur = this.history.current();
    const depths = this.history.depths();
    this.cachedSnapshot = {
      sessionId: this.sessionId,
      mode: this.mode,
      documents: this.documents,
      pages: cur.pages,
      activePageId: this.activePageId,
      annotations: cur.annotations,
      pageNumbers: cur.pageNumbers,
      headerFooter: cur.headerFooter,
      watermark: cur.watermark,
      metadata: cur.metadata,
      compressionConfig: this.compressionConfig,
      compressionResult: this.compressionResult,
      imagesQueue: this.imagesQueue,
      imagesToPdfConfig: this.imagesToPdfConfig,
      toImagesConfig: this.toImagesConfig,
      renderedImages: this.renderedImages,
      textResult: this.textResult,
      splitExpr: this.splitExpr,
      splitResult: this.splitResult,
      lastExportResult: this.lastExportResult,
      docRevision: this.docRevision,
      isExportStale: Boolean(
        this.lastExportResult && this.lastExportResult.revision !== this.docRevision
      ),
      isBusy: this.isBusy,
      busyLabel: this.busyLabel,
      lastError: this.lastError,
      canUndo: this.history.canUndo(),
      canRedo: this.history.canRedo(),
      undoCount: depths.undo,
      redoCount: depths.redo,
      thumbnailUrlsVersion: this.thumbnailUrlsVersion,
    };
    return this.cachedSnapshot;
  };

  setMode(mode: PdfStudioModeId): void {
    this.mode = mode;
    this.emit();
  }

  setActivePage(pageId: string | null): void {
    this.activePageId = pageId;
    this.emit();
  }

  getSourceBytes(docId: string): Uint8Array | null {
    return this.sourceBytes.get(docId) ?? null;
  }

  getPdfJsProxy(docId: string): PdfJsDocProxy | null {
    return this.pdfJsDocs.get(docId) ?? null;
  }

  getLastExportBlob(): Blob | null {
    return this.lastExportBlob;
  }

  clearError(): void {
    this.lastError = null;
    this.emit();
  }

  private mutateRecipe(updater: (prev: PdfDocumentRecipeSnapshot) => PdfDocumentRecipeSnapshot): void {
    const next = updater(clonePdfSnapshot(this.history.current()));
    this.history.push(next);
    this.docRevision += 1;
    this.emit();
  }

  undo(): void {
    if (this.history.undo()) {
      this.docRevision += 1;
      const pages = this.history.current().pages;
      if (this.activePageId && !pages.some(p => p.id === this.activePageId)) {
        this.activePageId = pages[0]?.id ?? null;
      }
      this.emit();
    }
  }

  redo(): void {
    if (this.history.redo()) {
      this.docRevision += 1;
      const pages = this.history.current().pages;
      if (!this.activePageId || !pages.some(p => p.id === this.activePageId)) {
        this.activePageId = pages[0]?.id ?? null;
      }
      this.emit();
    }
  }

  getThumbnailUrl(page: PdfPagePlanItem): string | null {
    if (page.kind === 'blank' || !page.sourceDocId) return null;
    const key = `${page.sourceDocId}:${page.sourcePageIndex}:${page.addedRotationDeg}`;
    const existing = this.thumbnailUrls.get(key);
    if (existing) {
      const idx = this.thumbnailOrder.indexOf(key);
      if (idx >= 0 && idx < this.thumbnailOrder.length - 1) {
        this.thumbnailOrder.splice(idx, 1);
        this.thumbnailOrder.push(key);
      }
      return existing;
    }
    return null;
  }

  /**
   * Lazily renders visible thumbnail previews at bounded low resolution (~0.28x)
   * using a capped LRU pool without retaining decoded bitmaps for offscreen pages.
   */
  async ensureThumbnailsForPages(targetPages: PdfPagePlanItem[]): Promise<void> {
    for (const page of targetPages) {
      if (page.kind === 'blank' || !page.sourceDocId) continue;
      const key = `${page.sourceDocId}:${page.sourcePageIndex}:${page.addedRotationDeg}`;
      if (this.thumbnailUrls.has(key) || this.pendingThumbKeys.has(key)) continue;

      const pdfJsDoc = this.pdfJsDocs.get(page.sourceDocId);
      if (!pdfJsDoc) continue;

      this.pendingThumbKeys.add(key);
      try {
        const res = await renderPdfJsPageToBlob({
          pdfJsDoc,
          pageNumber: page.sourcePageNumber,
          scale: 0.28,
          addedRotationDeg: page.addedRotationDeg,
          outputMime: 'image/webp',
          quality: 0.72,
        });
        const url = resourceLifecycle.createObjectUrl(res.blob);
        this.thumbnailUrls.set(key, url);
        this.thumbnailOrder.push(key);
        while (this.thumbnailOrder.length > MAX_PDF_THUMBNAIL_URLS) {
          const oldest = this.thumbnailOrder.shift();
          if (oldest) {
            const oldUrl = this.thumbnailUrls.get(oldest);
            if (oldUrl) resourceLifecycle.revokeObjectUrl(oldUrl);
            this.thumbnailUrls.delete(oldest);
          }
        }
        this.thumbnailUrlsVersion++;
        this.emit();
      } catch {
        // Ignore individual aborted/unreadable thumbnail silently
      } finally {
        this.pendingThumbKeys.delete(key);
      }
    }
  }

  async importPdfFiles(files: FileList | File[]): Promise<{ importedDocs: number; errorCount: number }> {
    const list = Array.from(files);
    if (list.length === 0) return { importedDocs: 0, errorCount: 0 };

    this.lastError = null;
    this.isBusy = true;
    this.busyLabel = 'Inspecting & loading PDF(s)...';
    this.emit();

    let importedDocs = 0;
    let errorCount = 0;
    const newDocs: PdfSourceDocumentRecord[] = [];
    const appendedPages: PdfPagePlanItem[] = [];
    let firstMeta: PdfMetadataConfig['fields'] | null = null;

    try {
      for (const file of list) {
        try {
          const raw = new Uint8Array(await file.arrayBuffer());
          const info = await inspectPdfSafetyAndStructure(raw, file.name);
          const docId = `pdfdoc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;

          const sharedRef = await sharedAssetStore.acquireFromBlob({
            blob: file,
            filename: file.name,
            mimeType: 'application/pdf',
            ownerId: this.sessionId,
            sessionId: this.sessionId,
            retention: 'temporary',
          });

          this.sourceBytes.set(docId, raw);

          let pdfJsDoc: PdfJsDocProxy | null = null;
          if (!info.requiresPassword) {
            pdfJsDoc = await openPdfJsDocument(raw).catch(() => null);
            if (pdfJsDoc) {
              this.pdfJsDocs.set(docId, pdfJsDoc);
            }
          }

          newDocs.push({
            id: docId,
            sharedAssetId: sharedRef.id,
            name: file.name,
            fileSize: file.size,
            pageCount: info.safety.pageCount || pdfJsDoc?.numPages || 0,
            isEncrypted: info.safety.isEncrypted,
            requiresPassword: info.requiresPassword,
            safety: info.safety,
          });

          if (!firstMeta && !info.requiresPassword) {
            firstMeta = info.safety.metadata;
          }

          for (let i = 0; i < info.pageDimensionsPt.length; i++) {
            const dim = info.pageDimensionsPt[i]!;
            appendedPages.push({
              id: `pg_${docId}_${i}_${Math.random().toString(36).slice(2, 6)}`,
              kind: 'source-page',
              sourceDocId: docId,
              sourceName: file.name,
              sourcePageIndex: i,
              sourcePageNumber: i + 1,
              widthPt: dim.widthPt,
              heightPt: dim.heightPt,
              intrinsicRotationDeg: normalizePdfRotation(dim.rotationDeg),
              addedRotationDeg: 0,
              selected: true,
            });
          }

          importedDocs++;
        } catch (err) {
          errorCount++;
          this.lastError = err instanceof Error ? err.message : `Failed loading "${file.name}".`;
        }
      }

      if (newDocs.length > 0) {
        this.documents = [...this.documents, ...newDocs];
        const cur = this.history.current();
        const shouldInitMeta = cur.pages.length === 0 && firstMeta;
        this.mutateRecipe(prev => ({
          ...prev,
          pages: [...prev.pages, ...appendedPages],
          metadata: shouldInitMeta && firstMeta ? { ...prev.metadata, fields: { ...firstMeta } } : prev.metadata,
        }));
        if (!this.activePageId && appendedPages.length > 0) {
          this.activePageId = appendedPages[0]!.id;
        }
        this.emit();
      }
    } finally {
      this.isBusy = false;
      this.busyLabel = null;
      this.emit();
    }

    return { importedDocs, errorCount };
  }

  /**
   * Unlocks a password-protected PDF cleanly inside PDF.js for viewing/rasterizing/text extraction
   * without faking unsupported pdf-lib mutation bypasses.
   */
  async unlockEncryptedPdfForViewer(docId: string, password: string): Promise<boolean> {
    const raw = this.sourceBytes.get(docId);
    const docRecord = this.documents.find(d => d.id === docId);
    if (!raw || !docRecord) return false;

    this.lastError = null;
    try {
      const pdfDoc = await openPdfJsDocument(raw, password);
      const oldProxy = this.pdfJsDocs.get(docId);
      if (oldProxy) await oldProxy.destroy().catch(() => {});
      this.pdfJsDocs.set(docId, pdfDoc);

      const newPages: PdfPagePlanItem[] = [];
      for (let i = 1; i <= pdfDoc.numPages; i++) {
        const p = await pdfDoc.getPage(i);
        const vp = p.getViewport({ scale: 1, rotation: 0 });
        const intrinsicRotationDeg = normalizePdfRotation(p.rotate || 0);
        p.cleanup();
        newPages.push({
          id: `pg_${docId}_${i - 1}_${Math.random().toString(36).slice(2, 6)}`,
          kind: 'source-page',
          sourceDocId: docId,
          sourceName: docRecord.name,
          sourcePageIndex: i - 1,
          sourcePageNumber: i,
          widthPt: Math.round(vp.width * 100) / 100,
          heightPt: Math.round(vp.height * 100) / 100,
          intrinsicRotationDeg,
          addedRotationDeg: 0,
          selected: true,
        });
      }

      this.documents = this.documents.map(d =>
        d.id === docId
          ? {
              ...d,
              requiresPassword: false,
              password,
              pageCount: pdfDoc.numPages,
              safety: { ...d.safety, pageCount: pdfDoc.numPages },
            }
          : d
      );

      this.mutateRecipe(prev => ({
        ...prev,
        pages: [...prev.pages, ...newPages],
      }));
      if (!this.activePageId && newPages.length > 0) {
        this.activePageId = newPages[0]!.id;
      }
      this.emit();
      return true;
    } catch (err) {
      this.lastError = err instanceof Error ? err.message : 'Incorrect PDF password.';
      this.emit();
      return false;
    }
  }

  // --- Page Organization Operations (Non-Destructive) ---

  toggleSelectPage(pageId: string): void {
    this.mutateRecipe(prev => ({
      ...prev,
      pages: prev.pages.map(p => (p.id === pageId ? { ...p, selected: !p.selected } : p)),
    }));
  }

  selectAllPages(selected: boolean): void {
    this.mutateRecipe(prev => ({
      ...prev,
      pages: prev.pages.map(p => ({ ...p, selected })),
    }));
  }

  rotatePage(pageId: string, deltaDeg: 90 | -90 | 180): void {
    this.mutateRecipe(prev => ({
      ...prev,
      pages: prev.pages.map(p => {
        if (p.id !== pageId) return p;
        const nextRot = (((p.addedRotationDeg + deltaDeg) % 360 + 360) % 360) as PdfRotationDeg;
        return { ...p, addedRotationDeg: nextRot };
      }),
    }));
  }

  rotateSelectedPages(deltaDeg: 90 | -90 | 180): void {
    this.mutateRecipe(prev => ({
      ...prev,
      pages: prev.pages.map(p => {
        if (!p.selected) return p;
        const nextRot = (((p.addedRotationDeg + deltaDeg) % 360 + 360) % 360) as PdfRotationDeg;
        return { ...p, addedRotationDeg: nextRot };
      }),
    }));
  }

  duplicatePage(pageId: string): void {
    this.mutateRecipe(prev => {
      const idx = prev.pages.findIndex(p => p.id === pageId);
      if (idx < 0) return prev;
      const orig = prev.pages[idx]!;
      const copy: PdfPagePlanItem = {
        ...orig,
        id: `pg_dup_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      };
      const next = [...prev.pages];
      next.splice(idx + 1, 0, copy);
      this.activePageId = copy.id;
      return { ...prev, pages: next };
    });
  }

  deletePage(pageId: string): void {
    this.mutateRecipe(prev => {
      const next = prev.pages.filter(p => p.id !== pageId);
      if (this.activePageId === pageId) {
        this.activePageId = next[0]?.id ?? null;
      }
      return { ...prev, pages: next };
    });
  }

  deleteSelectedPages(): void {
    this.mutateRecipe(prev => {
      const next = prev.pages.filter(p => !p.selected);
      if (this.activePageId && !next.some(p => p.id === this.activePageId)) {
        this.activePageId = next[0]?.id ?? null;
      }
      return { ...prev, pages: next };
    });
  }

  extractSelectedPagesOnly(): void {
    this.mutateRecipe(prev => {
      const next = prev.pages.filter(p => p.selected);
      if (next.length === 0) return prev;
      if (this.activePageId && !next.some(p => p.id === this.activePageId)) {
        this.activePageId = next[0]?.id ?? null;
      }
      return { ...prev, pages: next };
    });
  }

  movePage(pageId: string, direction: 'up' | 'down'): void {
    this.mutateRecipe(prev => {
      const idx = prev.pages.findIndex(p => p.id === pageId);
      if (idx < 0) return prev;
      const target = direction === 'up' ? idx - 1 : idx + 1;
      if (target < 0 || target >= prev.pages.length) return prev;
      const next = [...prev.pages];
      [next[idx], next[target]] = [next[target]!, next[idx]!];
      return { ...prev, pages: next };
    });
  }

  reorderPageToIndex(sourcePageId: string, destIndex: number): void {
    this.mutateRecipe(prev => {
      const fromIdx = prev.pages.findIndex(p => p.id === sourcePageId);
      if (fromIdx < 0 || destIndex < 0 || destIndex >= prev.pages.length || fromIdx === destIndex) {
        return prev;
      }
      const next = [...prev.pages];
      const [moved] = next.splice(fromIdx, 1);
      if (!moved) return prev;
      next.splice(destIndex, 0, moved);
      return { ...prev, pages: next };
    });
  }

  insertBlankPageAfter(afterPageId: string | null, preset: 'match' | 'a4' | 'letter' = 'match'): void {
    this.mutateRecipe(prev => {
      const refPage = afterPageId ? prev.pages.find(p => p.id === afterPageId) : prev.pages[prev.pages.length - 1];
      let w = 595.28;
      let h = 841.89;
      if (preset === 'letter') {
        w = 612;
        h = 792;
      } else if (preset === 'match' && refPage) {
        const geom = getEffectivePageGeometry(refPage);
        w = geom.widthPt;
        h = geom.heightPt;
      }
      const blank: PdfPagePlanItem = {
        id: `pg_blank_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        kind: 'blank',
        sourceName: 'Blank Page',
        sourcePageIndex: 0,
        sourcePageNumber: 1,
        widthPt: w,
        heightPt: h,
        intrinsicRotationDeg: 0,
        addedRotationDeg: 0,
        selected: true,
        blankBackgroundHex: '#FFFFFF',
      };
      const next = [...prev.pages];
      const insertAt = afterPageId ? next.findIndex(p => p.id === afterPageId) + 1 : next.length;
      next.splice(Math.max(0, insertAt), 0, blank);
      this.activePageId = blank.id;
      return { ...prev, pages: next };
    });
  }

  // --- Annotations, Stamps, Watermarks, Metadata ---

  addAnnotation(item: Omit<PdfAnnotationItem, 'id'>): PdfAnnotationItem {
    const full: PdfAnnotationItem = {
      ...item,
      id: `ann_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    };
    this.mutateRecipe(prev => ({
      ...prev,
      annotations: [...prev.annotations, full],
    }));
    return full;
  }

  removeAnnotation(annotationId: string): void {
    this.mutateRecipe(prev => ({
      ...prev,
      annotations: prev.annotations.filter(a => a.id !== annotationId),
    }));
  }

  clearAnnotationsForPage(pageId: string): void {
    this.mutateRecipe(prev => ({
      ...prev,
      annotations: prev.annotations.filter(a => a.targetPageId !== pageId),
    }));
  }

  setPageNumbers(patch: Partial<PdfPageNumbersConfig>): void {
    this.mutateRecipe(prev => ({ ...prev, pageNumbers: { ...prev.pageNumbers, ...patch } }));
  }

  setHeaderFooter(patch: Partial<PdfHeaderFooterConfig>): void {
    this.mutateRecipe(prev => ({ ...prev, headerFooter: { ...prev.headerFooter, ...patch } }));
  }

  setWatermark(patch: Partial<PdfWatermarkConfig>): void {
    this.mutateRecipe(prev => ({ ...prev, watermark: { ...prev.watermark, ...patch } }));
  }

  setMetadata(patch: Partial<PdfMetadataConfig>): void {
    this.mutateRecipe(prev => ({
      ...prev,
      metadata: {
        ...prev.metadata,
        ...patch,
        fields: patch.fields ? { ...prev.metadata.fields, ...patch.fields } : prev.metadata.fields,
      },
    }));
  }

  setCompressionConfig(patch: Partial<PdfCompressionConfig>): void {
    this.compressionConfig = { ...this.compressionConfig, ...patch };
    this.emit();
  }

  setImagesToPdfConfig(patch: Partial<PdfFromImagesConfig>): void {
    this.imagesToPdfConfig = { ...this.imagesToPdfConfig, ...patch };
    this.emit();
  }

  setToImagesConfig(patch: Partial<PdfToImagesConfig>): void {
    this.toImagesConfig = { ...this.toImagesConfig, ...patch };
    this.emit();
  }

  setSplitExpr(expr: string): void {
    this.splitExpr = expr;
    this.emit();
  }

  // --- Images Queue for Images -> PDF ---

  async importImagesForPdf(files: FileList | File[]): Promise<number> {
    const list = Array.from(files);
    const added: PdfImageQueueEntry[] = [];
    for (const file of list) {
      const det = await detectFileFormat(file).catch(() => null);
      const ext = file.name.includes('.') ? file.name.slice(file.name.lastIndexOf('.') + 1).toLowerCase() : '';
      let fmt: string = det?.detectedFormat ?? 'unknown';
      if (fmt === 'unknown' && ext === 'svg') {
        const head = await file.slice(0, 1024).text().catch(() => '');
        if (/<svg[\s>]/i.test(head)) fmt = 'svg';
      }
      if (fmt === 'unknown' || fmt === 'aae') continue;

      let width = 800;
      let height = 600;
      if (typeof createImageBitmap !== 'undefined' && fmt !== 'heic' && fmt !== 'heif' && fmt !== 'svg') {
        try {
          const bmp = await createImageBitmap(file);
          width = bmp.width;
          height = bmp.height;
          bmp.close();
        } catch {
          // keep fallback dims
        }
      }
      added.push({
        id: `pdfimg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        name: file.name,
        file,
        width,
        height,
        detectedFormat: fmt,
      });
    }
    if (added.length > 0) {
      this.imagesQueue = [...this.imagesQueue, ...added];
      this.emit();
    }
    return added.length;
  }

  moveImageInPdfQueue(id: string, dir: 'up' | 'down'): void {
    const idx = this.imagesQueue.findIndex(x => x.id === id);
    if (idx < 0) return;
    const swap = dir === 'up' ? idx - 1 : idx + 1;
    if (swap < 0 || swap >= this.imagesQueue.length) return;
    const next = [...this.imagesQueue];
    [next[idx], next[swap]] = [next[swap]!, next[idx]!];
    this.imagesQueue = next;
    this.emit();
  }

  removeImageFromPdfQueue(id: string): void {
    this.imagesQueue = this.imagesQueue.filter(x => x.id !== id);
    this.emit();
  }

  // --- Execution Helpers (Wired to N1ProcessingEngine, SharedAssetStore & Activity) ---

  private assertNoEncryptedSourceMutation(): void {
    const cur = this.history.current();
    const usedDocIds = new Set(cur.pages.map(p => p.sourceDocId).filter((x): x is string => Boolean(x)));
    for (const d of this.documents) {
      if (usedDocIds.has(d.id) && d.isEncrypted) {
        throw new Error(
          `"${d.name}" is encrypted. Reading/rasterizing/text extraction is supported via PDF.js once unlocked, while lossless pdf-lib structural re-assembly requires an unencrypted PDF stream.`
        );
      }
    }
  }

  cancelActiveTask(): void {
    if (this.activeJobId) {
      processingEngine.cancelJob(this.activeJobId);
    }
    this.abortController?.abort();
  }

  /**
   * Returns a blob guaranteed to match the current docRevision.
   * Regenerates a fresh export automatically if edits occurred since the last export.
   */
  async ensureFreshExport(): Promise<{ blob: Blob; filename: string; pageCount: number } | null> {
    if (
      this.lastExportBlob &&
      this.lastExportResult &&
      this.lastExportResult.revision === this.docRevision
    ) {
      return {
        blob: this.lastExportBlob,
        filename: this.lastExportResult.filename,
        pageCount: this.lastExportResult.pageCount,
      };
    }
    return this.runExportEditedPdf();
  }

  async runExportEditedPdf(): Promise<{ blob: Blob; filename: string; pageCount: number } | null> {
    const cur = this.history.current();
    if (cur.pages.length === 0) {
      this.lastError = 'Import or create at least one page before exporting.';
      this.emit();
      return null;
    }

    const exportRevision = this.docRevision;
    this.lastError = null;
    this.assertNoEncryptedSourceMutation();
    const releaseWorkload = acquireHeavyWorkload('n1-pdf-studio');
    const ac = new AbortController();
    this.abortController = ac;
    this.isBusy = true;
    this.busyLabel = 'Exporting edited PDF...';
    this.emit();

    const baseName = sanitizeArchiveSegment(
      (this.documents[0]?.name || 'n1_document').replace(/\.pdf$/i, ''),
      'n1_document'
    );
    const outFilename = `${baseName}_edited.pdf`;

    try {
      const { job, promise } = processingEngine.submitJob<
        Record<string, never>,
        {
          sourceBytesById: Map<string, Uint8Array>;
          plan: PdfPagePlanItem[];
          annotations: PdfAnnotationItem[];
          pageNumbers: PdfPageNumbersConfig;
          headerFooter: PdfHeaderFooterConfig;
          watermark: PdfWatermarkConfig;
          metadata: PdfMetadataConfig;
          filename: string;
        },
        { blob: Blob; filename: string; pageCount: number }
      >({
        operationId: 'studio.pdf.export',
        ownerId: this.sessionId,
        labelSafe: outFilename,
        config: {},
        input: {
          sourceBytesById: this.sourceBytes,
          plan: cur.pages,
          annotations: cur.annotations,
          pageNumbers: cur.pageNumbers,
          headerFooter: cur.headerFooter,
          watermark: cur.watermark,
          metadata: cur.metadata,
          filename: outFilename,
        },
        totalUnits: 1,
        priority: 'foreground',
      });
      this.activeJobId = job.id;

      const res = await promise;
      const outRef = await sharedAssetStore.acquireFromBlob({
        blob: res.blob,
        filename: res.filename,
        mimeType: 'application/pdf',
        ownerId: this.sessionId,
        sessionId: this.sessionId,
        retention: 'temporary',
      });
      processingEngine.attachOutputAssets(job.id, [outRef.id]);

      this.lastExportBlob = res.blob;
      this.lastExportResult = {
        filename: res.filename,
        byteSize: res.blob.size,
        pageCount: res.pageCount,
        sharedAssetId: outRef.id,
        revision: exportRevision,
      };
      this.emit();
      return res;
    } catch (err) {
      this.lastError = err instanceof Error ? err.message : 'PDF export failed.';
      this.emit();
      return null;
    } finally {
      this.activeJobId = null;
      this.abortController = null;
      this.isBusy = false;
      this.busyLabel = null;
      releaseWorkload();
      this.emit();
    }
  }

  async runSplitToZip(mode: 'every-page' | 'custom-ranges' | 'selected-only'): Promise<PdfSplitOutputResult | null> {
    const cur = this.history.current();
    if (cur.pages.length === 0) return null;

    this.lastError = null;
    this.assertNoEncryptedSourceMutation();

    let groups: number[][] = [];
    if (mode === 'every-page') {
      groups = cur.pages.map((_, idx) => [idx]);
    } else if (mode === 'selected-only') {
      const sel = cur.pages.map((p, idx) => (p.selected ? idx : -1)).filter(i => i >= 0);
      if (sel.length === 0) {
        this.lastError = 'Select at least one page to extract/split.';
        this.emit();
        return null;
      }
      groups = [sel];
    } else {
      const parsed = parseSplitGroupsExpression(this.splitExpr, cur.pages.length);
      if (!parsed.valid) {
        this.lastError = parsed.error || 'Invalid split range expression.';
        this.emit();
        return null;
      }
      groups = parsed.groups;
    }

    const releaseWorkload = acquireHeavyWorkload('n1-pdf-studio');
    this.isBusy = true;
    this.busyLabel = `Splitting PDF into ${groups.length} part(s)...`;
    this.emit();

    const baseStem = (this.documents[0]?.name || 'document').replace(/\.pdf$/i, '');
    try {
      const { job, promise } = processingEngine.submitJob<
        Record<string, never>,
        {
          sourceBytesById: Map<string, Uint8Array>;
          plan: PdfPagePlanItem[];
          groups: number[][];
          baseStem: string;
          metadata: PdfMetadataConfig;
        },
        PdfSplitOutputResult
      >({
        operationId: 'studio.pdf.split-zip',
        ownerId: this.sessionId,
        labelSafe: `${baseStem}_split.zip`,
        config: {},
        input: {
          sourceBytesById: this.sourceBytes,
          plan: cur.pages,
          groups,
          baseStem,
          metadata: cur.metadata,
        },
        totalUnits: groups.length,
        priority: 'foreground',
      });
      this.activeJobId = job.id;
      const res = await promise;
      const outRef = await sharedAssetStore.acquireFromBlob({
        blob: res.archiveBlob,
        filename: res.archiveFilename,
        mimeType: 'application/zip',
        ownerId: this.sessionId,
        sessionId: this.sessionId,
        retention: 'temporary',
      });
      processingEngine.attachOutputAssets(job.id, [outRef.id]);
      this.splitResult = res;
      this.emit();
      return res;
    } catch (err) {
      this.lastError = err instanceof Error ? err.message : 'PDF split failed.';
      this.emit();
      return null;
    } finally {
      this.activeJobId = null;
      this.isBusy = false;
      this.busyLabel = null;
      releaseWorkload();
      this.emit();
    }
  }

  async runBuildPdfFromImages(openResultInStudio = true): Promise<Blob | null> {
    if (this.imagesQueue.length === 0) {
      this.lastError = 'Import images first to convert to PDF.';
      this.emit();
      return null;
    }

    this.lastError = null;
    const releaseWorkload = acquireHeavyWorkload('n1-pdf-studio');
    this.isBusy = true;
    this.busyLabel = `Building PDF from ${this.imagesQueue.length} image(s)...`;
    this.emit();

    const filename = `n1_images_${this.imagesQueue.length}p.pdf`;
    try {
      const { job, promise } = processingEngine.submitJob<
        Record<string, never>,
        {
          entries: PdfImageQueueEntry[];
          config: PdfFromImagesConfig;
          filename: string;
        },
        { blob: Blob; filename: string; pageCount: number }
      >({
        operationId: 'studio.pdf.images-to-pdf',
        ownerId: this.sessionId,
        labelSafe: filename,
        config: {},
        input: {
          entries: this.imagesQueue,
          config: this.imagesToPdfConfig,
          filename,
        },
        totalUnits: this.imagesQueue.length,
        priority: 'foreground',
      });
      this.activeJobId = job.id;
      const res = await promise;

      const outRef = await sharedAssetStore.acquireFromBlob({
        blob: res.blob,
        filename: res.filename,
        mimeType: 'application/pdf',
        ownerId: this.sessionId,
        sessionId: this.sessionId,
        retention: 'temporary',
      });
      processingEngine.attachOutputAssets(job.id, [outRef.id]);

      if (openResultInStudio) {
        const f = new File([res.blob], res.filename, { type: 'application/pdf' });
        await this.importPdfFiles([f]);
      }

      this.lastExportBlob = res.blob;
      this.lastExportResult = {
        filename: res.filename,
        byteSize: res.blob.size,
        pageCount: res.pageCount,
        sharedAssetId: outRef.id,
        revision: this.docRevision,
      };

      this.emit();
      return res.blob;
    } catch (err) {
      this.lastError = err instanceof Error ? err.message : 'Images-to-PDF conversion failed.';
      this.emit();
      return null;
    } finally {
      this.activeJobId = null;
      this.isBusy = false;
      this.busyLabel = null;
      releaseWorkload();
      this.emit();
    }
  }

  /**
   * Resolves active planned pages or source document directly for PDF -> Images or Text Extraction.
   */
  private async resolveRenderablePdfPayload(): Promise<{
    bytes: Uint8Array;
    name: string;
    password?: string;
    zeroBasedIndices: number[];
    rotationsDegByIndex?: Map<number, number>;
  } | null> {
    const cur = this.history.current();
    if (cur.pages.length === 0) return null;

    // Single encrypted doc in plan -> render directly through PDF.js with unlocked password
    const singleDoc = this.documents.length === 1 ? this.documents[0]! : null;
    if (singleDoc?.isEncrypted) {
      if (singleDoc.requiresPassword) {
        throw new Error('Unlock encrypted PDF with its password first.');
      }
      const raw = this.sourceBytes.get(singleDoc.id)!;
      return {
        bytes: raw,
        name: singleDoc.name,
        password: singleDoc.password,
        zeroBasedIndices: cur.pages.map(p => p.sourcePageIndex),
      };
    }

    // Standard unencrypted merged/reordered plan -> materialize planned geometry cleanly first
    const exported = await exportEditedPdfDocument({
      sourceBytesById: this.sourceBytes,
      plan: cur.pages,
      annotations: cur.annotations,
      pageNumbers: cur.pageNumbers,
      headerFooter: cur.headerFooter,
      watermark: cur.watermark,
      metadata: cur.metadata,
    });
    return {
      bytes: exported.bytes,
      name: this.documents[0]?.name || 'document.pdf',
      zeroBasedIndices: Array.from({ length: exported.pageCount }, (_, i) => i),
    };
  }

  async runRenderPagesToImages(): Promise<PdfRenderedPageImage[] | null> {
    const cur = this.history.current();
    if (cur.pages.length === 0) return null;

    this.lastError = null;
    const releaseWorkload = acquireHeavyWorkload('n1-pdf-studio');
    this.isBusy = true;
    this.busyLabel = 'Rendering PDF pages to images...';
    this.emit();

    try {
      const payload = await this.resolveRenderablePdfPayload();
      if (!payload) return null;

      let targetIdxs = payload.zeroBasedIndices;
      if (this.toImagesConfig.scope === 'selected') {
        targetIdxs = cur.pages.map((p, idx) => (p.selected ? idx : -1)).filter(i => i >= 0);
      } else if (this.toImagesConfig.scope === 'range') {
        const parsed = parsePageRangeExpression(this.toImagesConfig.pageRangeExpr, payload.zeroBasedIndices.length);
        if (!parsed.valid) {
          throw new Error(parsed.error || 'Invalid PDF-to-Images page range.');
        }
        targetIdxs = parsed.zeroBasedIndices;
      }

      if (targetIdxs.length === 0) {
        throw new Error('Select at least one page to convert to images.');
      }

      const { job, promise } = processingEngine.submitJob<
        Record<string, never>,
        {
          bytes: Uint8Array;
          baseStem: string;
          password?: string;
          zeroBasedIndices: number[];
          config: PdfToImagesConfig;
        },
        PdfRenderedPageImage[]
      >({
        operationId: 'studio.pdf.to-images',
        ownerId: this.sessionId,
        labelSafe: `${payload.name} -> ${this.toImagesConfig.format.toUpperCase()}`,
        config: {},
        input: {
          bytes: payload.bytes,
          baseStem: payload.name,
          password: payload.password,
          zeroBasedIndices: targetIdxs,
          config: this.toImagesConfig,
        },
        totalUnits: targetIdxs.length,
        priority: 'foreground',
      });
      this.activeJobId = job.id;
      const rendered = await promise;
      this.renderedImages = rendered;
      this.emit();
      return rendered;
    } catch (err) {
      this.lastError = err instanceof Error ? err.message : 'PDF page rasterization failed.';
      this.emit();
      return null;
    } finally {
      this.activeJobId = null;
      this.isBusy = false;
      this.busyLabel = null;
      releaseWorkload();
      this.emit();
    }
  }

  async runExtractEmbeddedText(selectedOnly = false): Promise<PdfTextExtractionResult | null> {
    const cur = this.history.current();
    if (cur.pages.length === 0) return null;

    this.lastError = null;
    this.isBusy = true;
    this.busyLabel = 'Extracting embedded PDF text...';
    this.emit();

    try {
      const payload = await this.resolveRenderablePdfPayload();
      if (!payload) return null;

      const indices = selectedOnly
        ? cur.pages.map((p, idx) => (p.selected ? idx : -1)).filter(i => i >= 0)
        : payload.zeroBasedIndices;

      const { job, promise } = processingEngine.submitJob<
        Record<string, never>,
        {
          bytes: Uint8Array;
          documentName: string;
          password?: string;
          zeroBasedIndices?: number[];
        },
        PdfTextExtractionResult
      >({
        operationId: 'studio.pdf.extract-text',
        ownerId: this.sessionId,
        labelSafe: `Text Extract (${payload.name})`,
        config: {},
        input: {
          bytes: payload.bytes,
          documentName: payload.name,
          password: payload.password,
          zeroBasedIndices: indices,
        },
        totalUnits: indices.length,
        priority: 'foreground',
      });
      this.activeJobId = job.id;
      const res = await promise;
      this.textResult = res;
      this.emit();
      return res;
    } catch (err) {
      this.lastError = err instanceof Error ? err.message : 'Text extraction failed.';
      this.emit();
      return null;
    } finally {
      this.activeJobId = null;
      this.isBusy = false;
      this.busyLabel = null;
      this.emit();
    }
  }

  async runCompressPdf(): Promise<PdfCompressionOutcome | null> {
    const cur = this.history.current();
    if (cur.pages.length === 0) return null;

    this.lastError = null;
    this.assertNoEncryptedSourceMutation();
    const releaseWorkload = acquireHeavyWorkload('n1-pdf-studio');
    this.isBusy = true;
    this.busyLabel =
      this.compressionConfig.mode === 'lossless-structural'
        ? 'Optimizing PDF object streams...'
        : `Recompressing pages (${this.compressionConfig.rasterDpi} DPI)...`;
    this.emit();

    const docIdsUsed = new Set(cur.pages.map(p => p.sourceDocId).filter((x): x is string => Boolean(x)));
    const originalTotal = Array.from(docIdsUsed).reduce(
      (sum, id) => sum + (this.sourceBytes.get(id)?.byteLength ?? 0),
      0
    ) || 1024;
    const compressRevision = this.docRevision;
    const baseStem = (this.documents[0]?.name || 'document').replace(/\.pdf$/i, '');

    try {
      const { job, promise } = processingEngine.submitJob<
        Record<string, never>,
        {
          sourceBytesById: Map<string, Uint8Array>;
          plan: PdfPagePlanItem[];
          recipe: PdfDocumentRecipeSnapshot;
          config: PdfCompressionConfig;
          baseStem: string;
          originalBytesTotal: number;
        },
        PdfCompressionOutcome
      >({
        operationId: 'studio.pdf.compress',
        ownerId: this.sessionId,
        labelSafe: `Optimize (${baseStem}.pdf)`,
        config: {},
        input: {
          sourceBytesById: this.sourceBytes,
          plan: cur.pages,
          recipe: cur,
          config: this.compressionConfig,
          baseStem,
          originalBytesTotal: originalTotal,
        },
        totalUnits: cur.pages.length,
        priority: 'foreground',
      });
      this.activeJobId = job.id;
      const outcome = await promise;
      const outRef = await sharedAssetStore.acquireFromBlob({
        blob: outcome.outputBlob,
        filename: outcome.filename,
        mimeType: 'application/pdf',
        ownerId: this.sessionId,
        sessionId: this.sessionId,
        retention: 'temporary',
      });
      processingEngine.attachOutputAssets(job.id, [outRef.id]);

      this.compressionResult = outcome;
      this.lastExportBlob = outcome.outputBlob;
      this.lastExportResult = {
        filename: outcome.filename,
        byteSize: outcome.outputBytes,
        pageCount: outcome.pageCount,
        sharedAssetId: outRef.id,
        revision: compressRevision,
      };
      this.emit();
      return outcome;
    } catch (err) {
      this.lastError = err instanceof Error ? err.message : 'PDF compression failed.';
      this.emit();
      return null;
    } finally {
      this.activeJobId = null;
      this.isBusy = false;
      this.busyLabel = null;
      releaseWorkload();
      this.emit();
    }
  }

  async resetAll(): Promise<void> {
    this.cancelActiveTask();
    for (const url of this.thumbnailUrls.values()) {
      resourceLifecycle.revokeObjectUrl(url);
    }
    this.thumbnailUrls.clear();
    this.thumbnailOrder = [];
    this.pendingThumbKeys.clear();

    for (const proxy of this.pdfJsDocs.values()) {
      await proxy.destroy().catch(() => {});
    }
    this.pdfJsDocs.clear();
    this.sourceBytes.clear();

    for (const doc of this.documents) {
      if (doc.sharedAssetId) {
        void sharedAssetStore.release(doc.sharedAssetId);
      }
    }
    if (this.lastExportResult?.sharedAssetId) {
      void sharedAssetStore.release(this.lastExportResult.sharedAssetId);
    }

    this.documents = [];
    this.activePageId = null;
    this.compressionResult = null;
    this.renderedImages = [];
    this.textResult = null;
    this.splitResult = null;
    this.lastExportBlob = null;
    this.lastExportResult = null;
    this.lastError = null;
    this.history.reset(createDefaultPdfRecipe());
    this.emit();
  }
}

export function usePdfStudio(controller: N1PdfStudioController): PdfStudioSnapshot {
  return useSyncExternalStore(
    controller.subscribe,
    controller.getSnapshot,
    controller.getSnapshot
  );
}
