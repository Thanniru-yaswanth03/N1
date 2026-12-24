'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Button } from '../ui/Button';
import { Badge } from '../ui/Badge';
import { useToast } from '../../hooks/use-toast';
import { useModalFocusTrap } from '../../hooks/useModalFocusTrap';
import { sharedAssetStore } from '../../lib/processing/asset-store';
import { processingEngine } from '../../lib/processing/engine';
import {
  clipboardStore,
  openClipboardDrawer,
} from '../../lib/clipboard/clipboard-store';
import { openActivityDrawer } from '../../lib/activity/activity-manager';
import { StudioPresetsPopover } from '../flow/StudioPresetsPopover';
import {
  DEV_STUDIO_TARGET,
  handoffStore,
  IMAGE_STUDIO_TARGET,
  LENS_INSPECTOR_TARGET,
  OCR_STUDIO_TARGET,
  PDF_STUDIO_TARGET,
  useIncomingToolHandoff,
} from '../../lib/handoff/handoff-store';
import { openPdfJsDocument, renderPdfJsPageToBlob } from '../../lib/pdf-studio/renderer';
import {
  clearCachedLanguagePacks,
  estimateDownloadBytesForLanguages,
  exportOcrAsJson,
  exportOcrAsText,
  exportSearchablePdf,
  inspectCachedLanguagePacks,
  normalizeLanguageList,
  ocrWorkerManager,
} from '../../lib/ocr-studio/engine';
import {
  DEFAULT_OCR_PREPROCESS_CONFIG,
  clampCropRect,
  preprocessImageBlob,
} from '../../lib/ocr-studio/preprocessing';
import {
  ensureOcrOperationsRegistered,
  type OcrImageJobOutput,
  type OcrPdfJobOutput,
} from '../../lib/ocr-studio/operations';
import {
  OCR_LANGUAGE_META,
  SUPPORTED_OCR_LANGUAGES,
  type OcrLanguageCacheStatus,
  type OcrLanguageCode,
  type OcrPageResult,
  type OcrPreprocessConfig,
  type OcrSourceItem,
  type OcrWorkerProgress,
} from '../../lib/ocr-studio/types';
import { OcrPreviewCanvas } from './OcrPreviewCanvas';
import { OcrInspectorPanel } from './OcrInspectorPanel';

function isPdfFile(file: File): boolean {
  return file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
}

function isSupportedImageFile(file: File): boolean {
  return (
    file.type.startsWith('image/') ||
    /\.(png|jpe?g|webp|bmp|avif|gif|tiff?)$/i.test(file.name)
  );
}

export function parsePageRangeExpression(expr: string, totalPages: number): number[] {
  const clean = expr.trim().toLowerCase();
  if (!clean || clean === 'all' || clean === '*') {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }
  const selected = new Set<number>();
  for (const part of clean.split(',')) {
    const token = part.trim();
    if (!token) continue;
    const rangeMatch = token.match(/^(\d+)\s*-\s*(\d+)$/);
    if (rangeMatch) {
      const start = Math.max(1, Math.min(totalPages, Number(rangeMatch[1])));
      const end = Math.max(1, Math.min(totalPages, Number(rangeMatch[2])));
      const lo = Math.min(start, end);
      const hi = Math.max(start, end);
      for (let p = lo; p <= hi; p++) selected.add(p);
      continue;
    }
    const num = Number(token);
    if (Number.isInteger(num) && num >= 1 && num <= totalPages) {
      selected.add(num);
    }
  }
  return Array.from(selected).sort((a, b) => a - b);
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function OcrStudioWorkbench({ instanceId }: { instanceId?: string }) {
  const ownerId = instanceId ?? 'studio-ocr-main';
  const router = useRouter();
  const { toast } = useToast();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const rawBlobByItemRef = useRef<Map<string, Blob>>(new Map());
  const pdfRenderPreviewRef = useRef<Map<string, Map<number, Blob>>>(new Map());
  const processedBlobRef = useRef<Map<string, Map<number, Blob>>>(new Map());
  const activeAbortRef = useRef<AbortController | null>(null);
  const activeJobIdRef = useRef<string | null>(null);

  const [items, setItems] = useState<OcrSourceItem[]>([]);
  const [activeItemId, setActiveItemId] = useState<string | null>(null);
  const [activePageNumber, setActivePageNumber] = useState<number>(1);
  const [languages, setLanguages] = useState<OcrLanguageCode[]>(['eng']);
  const [cacheStatuses, setCacheStatuses] = useState<OcrLanguageCacheStatus[]>([]);
  const [config, setConfig] = useState<OcrPreprocessConfig>(DEFAULT_OCR_PREPROCESS_CONFIG);
  const [pdfPageRangeExpr, setPdfPageRangeExpr] = useState<string>('1');
  const [pdfPassword, setPdfPassword] = useState<string>('');
  const [progress, setProgress] = useState<OcrWorkerProgress | null>(null);
  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [isExportingPdf, setIsExportingPdf] = useState<boolean>(false);
  const [mobileTab, setMobileTab] = useState<'sources' | 'preview' | 'text'>('preview');
  const [mobileConfigOpen, setMobileConfigOpen] = useState<boolean>(false);
  const mobileConfigRef = useModalFocusTrap<HTMLDivElement>(mobileConfigOpen, () =>
    setMobileConfigOpen(false)
  );

  const refreshLanguageCache = async () => {
    const statuses = await inspectCachedLanguagePacks();
    setCacheStatuses(statuses);
  };

  useEffect(() => {
    ensureOcrOperationsRegistered();
    void refreshLanguageCache();
    return () => {
      activeAbortRef.current?.abort();
      void ocrWorkerManager.terminate();
      for (const item of itemsRef.current) {
        void sharedAssetStore.release(item.assetId);
      }
      rawBlobByItemRef.current.clear();
      pdfRenderPreviewRef.current.clear();
      processedBlobRef.current.clear();
    };
  }, []);

  const itemsRef = useRef(items);
  itemsRef.current = items;

  const activeItem = useMemo(
    () => items.find(it => it.id === activeItemId) ?? items[0] ?? null,
    [items, activeItemId]
  );

  const [activePreviewBlob, setActivePreviewBlob] = useState<Blob | null>(null);
  const [activeProcessedBlob, setActiveProcessedBlob] = useState<Blob | null>(null);

  // Resolve visual preview blob cleanly (original image or PDF.js rendered active page)
  useEffect(() => {
    let cancelled = false;
    async function loadPreview() {
      if (!activeItem) {
        setActivePreviewBlob(null);
        setActiveProcessedBlob(null);
        return;
      }

      const cachedProc = processedBlobRef.current.get(activeItem.id)?.get(activePageNumber) ?? null;
      setActiveProcessedBlob(cachedProc);

      if (activeItem.kind === 'image') {
        const raw = rawBlobByItemRef.current.get(activeItem.id) ?? null;
        if (!cancelled) setActivePreviewBlob(raw);
        return;
      }

      const existingPdfPage = pdfRenderPreviewRef.current.get(activeItem.id)?.get(activePageNumber);
      if (existingPdfPage) {
        if (!cancelled) setActivePreviewBlob(existingPdfPage);
        return;
      }

      const rawPdf = rawBlobByItemRef.current.get(activeItem.id);
      if (!rawPdf) {
        if (!cancelled) setActivePreviewBlob(null);
        return;
      }

      try {
        const bytes = new Uint8Array(await rawPdf.arrayBuffer());
        const doc = await openPdfJsDocument(bytes, pdfPassword || undefined);
        try {
          const safePage = Math.max(1, Math.min(doc.numPages, activePageNumber));
          const rendered = await renderPdfJsPageToBlob({
            pdfJsDoc: doc,
            pageNumber: safePage,
            scale: 1.25,
            addedRotationDeg: config.rotationDeg,
            outputMime: 'image/png',
            quality: 0.9,
            backgroundHex: '#ffffff',
          });
          if (!pdfRenderPreviewRef.current.has(activeItem.id)) {
            pdfRenderPreviewRef.current.set(activeItem.id, new Map());
          }
          pdfRenderPreviewRef.current.get(activeItem.id)!.set(safePage, rendered.blob);
          if (!cancelled) setActivePreviewBlob(rendered.blob);
        } finally {
          await doc.destroy();
        }
      } catch {
        if (!cancelled) setActivePreviewBlob(null);
      }
    }
    void loadPreview();
    return () => {
      cancelled = true;
    };
  }, [activeItem, activePageNumber, config.rotationDeg, pdfPassword]);

  // Live preprocessed preview when enhancement controls change before/after OCR
  const runPreviewPreprocess = async () => {
    if (!activeItem || !activePreviewBlob) return;
    try {
      const lowMem = processingEngine.getPreferences().lowMemoryMode;
      const out = await preprocessImageBlob(
        activePreviewBlob,
        activeItem.kind === 'pdf' ? { ...config, rotationDeg: 0 } : config,
        lowMem ? 1800 : 2800
      );
      if (!processedBlobRef.current.has(activeItem.id)) {
        processedBlobRef.current.set(activeItem.id, new Map());
      }
      processedBlobRef.current.get(activeItem.id)!.set(activePageNumber, out.blob);
      setActiveProcessedBlob(out.blob);
    } catch {
      // ignore invalid preview
    }
  };

  const importFilesRef = useRef<(files: File[]) => Promise<void>>(async () => {});
  importFilesRef.current = async (incomingFiles: File[]) => {
    if (incomingFiles.length === 0) return;

    const imported: OcrSourceItem[] = [];
    const errors: string[] = [];

    for (const file of incomingFiles) {
      if (!file || file.size === 0) {
        errors.push(`${file?.name || 'Unnamed file'}: empty 0-byte input rejected.`);
        continue;
      }

      const pdf = isPdfFile(file);
      const image = isSupportedImageFile(file);
      if (!pdf && !image) {
        errors.push(`${file.name}: unsupported format for OCR Studio (use PNG, JPG, WebP, BMP, AVIF, or PDF).`);
        continue;
      }

      const id = `ocr-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      let pageCount = 1;
      let pdfEncrypted = false;

      if (pdf) {
        try {
          const bytes = new Uint8Array(await file.arrayBuffer());
          const header = new TextDecoder().decode(bytes.subarray(0, 8));
          if (!header.includes('%PDF')) {
            throw new Error('Missing %PDF signature.');
          }
          const doc = await openPdfJsDocument(bytes, pdfPassword || undefined);
          pageCount = doc.numPages;
          await doc.destroy();
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Unable to parse PDF.';
          if (/password/i.test(msg)) {
            pdfEncrypted = true;
            errors.push(`${file.name}: PDF requires a password before pages can be loaded.`);
          } else {
            errors.push(`${file.name}: ${msg}`);
            continue;
          }
        }
      }

      const asset = await sharedAssetStore.acquireFromBlob({
        blob: file,
        filename: file.name,
        mimeType: file.type || (pdf ? 'application/pdf' : 'image/png'),
        ownerId,
        sessionId: 'ocr-studio',
        retention: 'temporary',
      });

      rawBlobByItemRef.current.set(id, file);
      imported.push({
        id,
        assetId: asset.id,
        filename: file.name,
        mimeType: asset.mimeType,
        size: file.size,
        kind: pdf ? 'pdf' : 'image',
        pageCount,
        selectedPdfPages: pageCount > 1 ? [1] : [1],
        pdfEncrypted,
        pages: [],
        status: 'ready',
      });
    }

    if (imported.length > 0) {
      setItems(prev => [...prev, ...imported]);
      setActiveItemId(imported[0]!.id);
      setActivePageNumber(1);
      setPdfPageRangeExpr(imported[0]!.pageCount > 1 ? `1-${Math.min(3, imported[0]!.pageCount)}` : '1');
      toast({
        variant: 'success',
        title: 'Loaded for local OCR',
        description: `${imported.length} file(s) ready.`,
      });
    }
    if (errors.length > 0) {
      toast({
        variant: 'error',
        title: 'Input check',
        description: errors.slice(0, 2).join(' '),
      });
    }
  };

  useIncomingToolHandoff(OCR_STUDIO_TARGET, async handoff => {
    const incoming: File[] = [];
    for (const ref of handoff.assetRefs) {
      const blob = await sharedAssetStore.readBlob(ref.id);
      if (blob) {
        incoming.push(new File([blob], ref.filename, { type: ref.mimeType }));
      }
    }
    if (incoming.length > 0) {
      await importFilesRef.current(incoming);
    }
  });

  const toggleLanguage = (code: OcrLanguageCode) => {
    setLanguages(prev => {
      if (prev.includes(code)) {
        if (prev.length === 1) return prev;
        return prev.filter(c => c !== code);
      }
      return normalizeLanguageList([...prev, code]);
    });
  };

  const downloadEstimate = useMemo(
    () => estimateDownloadBytesForLanguages(languages, cacheStatuses),
    [languages, cacheStatuses]
  );

  const runOcrForItem = async (targetItem: OcrSourceItem, overridePages?: number[]) => {
    const rawBlob = rawBlobByItemRef.current.get(targetItem.id);
    if (!rawBlob) {
      toast({ variant: 'error', title: 'Missing source buffer', description: 'Please re-import this file.' });
      return;
    }

    const abortController = new AbortController();
    activeAbortRef.current = abortController;
    setIsRunning(true);
    setProgress({
      stage: 'loading-core',
      progress: 0.05,
      message: `Starting local OCR for ${targetItem.filename}...`,
    });

    setItems(prev =>
      prev.map(it =>
        it.id === targetItem.id ? { ...it, status: 'processing', error: undefined } : it
      )
    );

    const lowMem = processingEngine.getPreferences().lowMemoryMode;
    let unsubscribeJob: (() => void) | null = null;

    try {
      if (targetItem.kind === 'image') {
        const { job, promise } = processingEngine.submitJob<
          Record<string, never>,
          {
            blob: Blob;
            sourceName: string;
            languages: OcrLanguageCode[];
            config: OcrPreprocessConfig;
            lowMemoryMode: boolean;
          },
          OcrImageJobOutput
        >({
          ownerId,
          operationId: 'studio.ocr.recognize-image',
          labelSafe: `OCR ${targetItem.filename}`,
          input: {
            blob: rawBlob,
            sourceName: targetItem.filename,
            languages,
            config,
            lowMemoryMode: lowMem,
          },
          config: {},
        });

        activeJobIdRef.current = job.id;
        unsubscribeJob = processingEngine.jobStore.subscribe(allJobs => {
          const match = allJobs.find(j => j.id === job.id);
          if (match) {
            setProgress({
              stage: 'recognizing',
              progress: match.progress,
              message: match.stageLabel ?? 'Recognizing image text...',
            });
          }
        });

        const output = await promise;
        if (!output) {
          throw new Error('OCR recognition did not produce output.');
        }

        if (!processedBlobRef.current.has(targetItem.id)) {
          processedBlobRef.current.set(targetItem.id, new Map());
        }
        processedBlobRef.current.get(targetItem.id)!.set(1, output.processedBlob);
        if (activeItem?.id === targetItem.id) {
          setActiveProcessedBlob(output.processedBlob);
          setActivePageNumber(1);
        }

        setItems(prev =>
          prev.map(it =>
            it.id === targetItem.id
              ? { ...it, status: 'done', pages: [output.page], error: undefined }
              : it
          )
        );
        setMobileTab('text');
      } else {
        const pdfBytes = new Uint8Array(await rawBlob.arrayBuffer());
        const targetPages =
          overridePages && overridePages.length > 0
            ? overridePages
            : parsePageRangeExpression(pdfPageRangeExpr, targetItem.pageCount);

        const { job, promise } = processingEngine.submitJob<
          Record<string, never>,
          {
            pdfBytes: Uint8Array;
            sourceName: string;
            pageNumbers: number[];
            password?: string;
            languages: OcrLanguageCode[];
            config: OcrPreprocessConfig;
            lowMemoryMode: boolean;
            onPageDone?: (page: OcrPageResult, previewBlob: Blob) => void;
          },
          OcrPdfJobOutput
        >({
          ownerId,
          operationId: 'studio.ocr.recognize-pdf',
          labelSafe: `PDF OCR ${targetItem.filename}`,
          input: {
            pdfBytes,
            sourceName: targetItem.filename,
            pageNumbers: targetPages,
            password: pdfPassword || undefined,
            languages,
            config,
            lowMemoryMode: lowMem,
            onPageDone: (page, previewBlob) => {
              if (!processedBlobRef.current.has(targetItem.id)) {
                processedBlobRef.current.set(targetItem.id, new Map());
              }
              processedBlobRef.current.get(targetItem.id)!.set(page.pageNumber, previewBlob);
              setItems(prev =>
                prev.map(it => {
                  if (it.id !== targetItem.id) return it;
                  const merged = [...it.pages.filter(p => p.pageNumber !== page.pageNumber), page].sort(
                    (a, b) => a.pageNumber - b.pageNumber
                  );
                  return { ...it, pages: merged };
                })
              );
            },
          },
          config: {},
        });

        activeJobIdRef.current = job.id;
        unsubscribeJob = processingEngine.jobStore.subscribe(allJobs => {
          const match = allJobs.find(j => j.id === job.id);
          if (match) {
            setProgress({
              stage: 'recognizing',
              progress: match.progress,
              message: match.stageLabel ?? 'Recognizing scanned PDF page...',
            });
          }
        });

        const output = await promise;
        if (!output) {
          throw new Error('PDF OCR job failed or was cancelled.');
        }

        if (output.pages[0]) {
          setActivePageNumber(output.pages[0].pageNumber);
        }
        setItems(prev =>
          prev.map(it =>
            it.id === targetItem.id
              ? { ...it, status: 'done', pages: output.pages, error: undefined }
              : it
          )
        );
        setMobileTab('text');
      }

      void refreshLanguageCache();
    } catch (err) {
      const isAbort =
        (err instanceof DOMException && err.name === 'AbortError') ||
        /cancel|abort/i.test(err instanceof Error ? err.message : '');
      const msg = isAbort
        ? 'OCR cancelled cleanly and temporary buffers cleared.'
        : err instanceof Error
          ? err.message
          : 'OCR failed.';
      setItems(prev =>
        prev.map(it =>
          it.id === targetItem.id
            ? { ...it, status: isAbort ? 'cancelled' : 'error', error: msg }
            : it
        )
      );
      toast({
        variant: isAbort ? 'warning' : 'error',
        title: isAbort ? 'OCR Cancelled' : 'OCR Error',
        description: msg,
      });
    } finally {
      unsubscribeJob?.();
      activeJobIdRef.current = null;
      activeAbortRef.current = null;
      setIsRunning(false);
      setProgress(null);
    }
  };

  const handleRunSelectedPage = async () => {
    if (!activeItem) return;
    if (activeItem.kind === 'pdf') {
      await runOcrForItem(activeItem, [activePageNumber]);
    } else {
      await runOcrForItem(activeItem);
    }
  };

  const handleRunBatchAll = async () => {
    for (const item of items) {
      if (activeAbortRef.current?.signal.aborted) break;
      await runOcrForItem(item);
    }
  };

  const handleCancelActive = () => {
    if (activeJobIdRef.current) {
      processingEngine.cancelJob(activeJobIdRef.current, 'OCR cancelled by user');
    }
    activeAbortRef.current?.abort();
    void ocrWorkerManager.terminate();
  };

  const activePageResult = useMemo(
    () =>
      activeItem?.pages.find(p => p.pageNumber === activePageNumber) ??
      activeItem?.pages[0] ??
      null,
    [activeItem, activePageNumber]
  );

  const pageNumberList = useMemo(() => {
    if (!activeItem) return [1];
    if (activeItem.kind === 'image') return [1];
    return Array.from({ length: activeItem.pageCount }, (_, i) => i + 1);
  }, [activeItem]);

  const handleEditPageText = (pageNumber: number, nextText: string) => {
    if (!activeItem) return;
    setItems(prev =>
      prev.map(it =>
        it.id === activeItem.id
          ? {
              ...it,
              pages: it.pages.map(p =>
                p.pageNumber === pageNumber ? { ...p, editedText: nextText } : p
              ),
            }
          : it
      )
    );
  };

  const handleResetPageText = (pageNumber: number) => {
    if (!activeItem) return;
    setItems(prev =>
      prev.map(it =>
        it.id === activeItem.id
          ? {
              ...it,
              pages: it.pages.map(p =>
                p.pageNumber === pageNumber ? { ...p, editedText: p.text } : p
              ),
            }
          : it
      )
    );
  };

  const handleRemoveItem = (id: string) => {
    const target = items.find(i => i.id === id);
    if (target) {
      void sharedAssetStore.release(target.assetId);
    }
    rawBlobByItemRef.current.delete(id);
    pdfRenderPreviewRef.current.delete(id);
    processedBlobRef.current.delete(id);
    setItems(prev => prev.filter(i => i.id !== id));
    if (activeItemId === id) {
      setActiveItemId(null);
      setActivePageNumber(1);
    }
  };

  const handleExportTxt = () => {
    if (!activeItem || activeItem.pages.length === 0) return;
    const text = exportOcrAsText(activeItem.pages, activeItem.filename);
    const stem = activeItem.filename.replace(/\.[^.]+$/, '');
    triggerBlobDownload(new Blob([text], { type: 'text/plain;charset=utf-8' }), `${stem}-ocr.txt`);
  };

  const handleExportJson = () => {
    if (!activeItem || activeItem.pages.length === 0) return;
    const json = exportOcrAsJson(activeItem.pages, activeItem.filename);
    const stem = activeItem.filename.replace(/\.[^.]+$/, '');
    triggerBlobDownload(
      new Blob([json], { type: 'application/json;charset=utf-8' }),
      `${stem}-ocr.json`
    );
  };

  const handleExportSearchablePdf = async () => {
    if (!activeItem || activeItem.pages.length === 0) return;
    setIsExportingPdf(true);
    try {
      const pageImageBlobByPage = new Map<number, Blob>();
      const procMap = processedBlobRef.current.get(activeItem.id);
      const pdfPreviewMap = pdfRenderPreviewRef.current.get(activeItem.id);

      for (const page of activeItem.pages) {
        const candidate =
          procMap?.get(page.pageNumber) ??
          pdfPreviewMap?.get(page.pageNumber) ??
          (activeItem.kind === 'image' ? rawBlobByItemRef.current.get(activeItem.id) : undefined);
        if (candidate) {
          pageImageBlobByPage.set(page.pageNumber, candidate);
        }
      }

      const res = await exportSearchablePdf({
        sourceName: activeItem.filename,
        pages: activeItem.pages,
        pageImageBlobByPage,
      });

      const stem = activeItem.filename.replace(/\.[^.]+$/, '');
      const pdfBlob = new Blob([Uint8Array.from(res.bytes)], { type: 'application/pdf' });
      triggerBlobDownload(pdfBlob, `${stem}-searchable-ocr.pdf`);

      if (res.warnings.length > 0) {
        toast({
          variant: 'warning',
          title: `Searchable PDF exported (${res.alignedLatinWords} words placed)`,
          description: res.warnings[0],
        });
      } else {
        toast({
          variant: 'success',
          title: 'Searchable PDF exported',
          description: `${res.alignedLatinWords} invisible word box(es) aligned cleanly across ${res.pageCount} page(s).`,
        });
      }
    } catch (err) {
      toast({
        variant: 'error',
        title: 'Searchable PDF failed',
        description: err instanceof Error ? err.message : 'Could not assemble searchable PDF.',
      });
    } finally {
      setIsExportingPdf(false);
    }
  };

  const renderLanguageAndPreprocessControls = () => (
    <div className="space-y-4 text-xs">
      {/* Language Selection + Privacy Distinction */}
      <div className="space-y-2 rounded-xl border border-n1-border bg-n1-bg/50 p-3">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-n1-text">OCR Languages</span>
          <span className="font-mono text-[11px] text-n1-text-muted">
            {downloadEstimate.uncachedGzippedBytes === 0
              ? 'All cached'
              : `~${(downloadEstimate.uncachedGzippedBytes / 1_000_000).toFixed(2)} MB download`}
          </span>
        </div>

        <div className="space-y-1.5">
          {SUPPORTED_OCR_LANGUAGES.map(code => {
            const meta = OCR_LANGUAGE_META[code];
            const selected = languages.includes(code);
            const cached = cacheStatuses.find(c => c.code === code)?.cachedLocally ?? false;
            return (
              <label
                key={code}
                className="flex items-start gap-2 rounded-lg border border-n1-border bg-n1-surface px-2.5 py-2 cursor-pointer hover:border-n1-accent/60"
              >
                <input
                  type="checkbox"
                  checked={selected}
                  disabled={isRunning}
                  onChange={() => toggleLanguage(code)}
                  className="mt-0.5 rounded border-n1-border accent-n1-accent"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-medium text-n1-text">
                      {meta.label} <span className="text-n1-text-muted">({meta.nativeLabel})</span>
                    </span>
                    <Badge variant={cached ? 'success' : 'muted'}>
                      {cached ? 'Cached' : meta.gzippedLabel}
                    </Badge>
                  </div>
                  <p className="text-[11px] text-n1-text-muted mt-0.5">{meta.notes}</p>
                </div>
              </label>
            );
          })}
        </div>

        <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-2 text-[11px] text-emerald-800 dark:text-emerald-200 space-y-1">
          <p className="font-medium">Zero Document Uploads · Local Processing</p>
          <p>
            Images & PDFs never leave your device. Only selected language packs fetch once from{' '}
            <code className="font-mono">@tesseract.js-data</code> CDN and persist locally in IndexedDB.
          </p>
          <button
            type="button"
            onClick={() => {
              void clearCachedLanguagePacks().then(() => {
                void refreshLanguageCache();
                toast({
                  variant: 'success',
                  title: 'Language cache cleared',
                  description: 'Selected packs will re-download on next OCR run.',
                });
              });
            }}
            className="text-[11px] font-medium underline hover:opacity-80"
          >
            Clear cached language packs
          </button>
        </div>
      </div>

      {/* Preprocessing & PDF controls */}
      <div className="space-y-2.5 rounded-xl border border-n1-border bg-n1-bg/50 p-3">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-n1-text">Image Preprocessing</span>
          <button
            type="button"
            className="text-[11px] text-n1-accent hover:underline"
            onClick={() => setConfig(DEFAULT_OCR_PREPROCESS_CONFIG)}
          >
            Reset Filters
          </button>
        </div>

        <div className="grid grid-cols-4 gap-1">
          {([0, 90, 180, 270] as const).map(deg => (
            <button
              key={deg}
              type="button"
              onClick={() => setConfig(c => ({ ...c, rotationDeg: deg }))}
              className={`rounded-lg border px-2 py-1.5 text-[11px] font-mono ${
                config.rotationDeg === deg
                  ? 'border-n1-accent bg-n1-accent/15 text-n1-text font-semibold'
                  : 'border-n1-border bg-n1-surface text-n1-text-muted'
              }`}
            >
              {deg}°
            </button>
          ))}
        </div>

        <label className="flex items-center justify-between gap-2">
          <span className="text-n1-text">Grayscale</span>
          <input
            type="checkbox"
            checked={config.grayscale}
            onChange={e => setConfig(c => ({ ...c, grayscale: e.target.checked }))}
            className="accent-n1-accent"
          />
        </label>

        <label className="block space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-n1-text">Contrast</span>
            <span className="font-mono text-n1-text-muted">{config.contrast}</span>
          </div>
          <input
            type="range"
            min={-60}
            max={80}
            step={5}
            value={config.contrast}
            onChange={e => setConfig(c => ({ ...c, contrast: Number(e.target.value) }))}
            className="w-full accent-n1-accent"
          />
        </label>

        <label className="flex items-center justify-between gap-2">
          <span className="text-n1-text">Binary Threshold (B&amp;W)</span>
          <input
            type="checkbox"
            checked={config.thresholdEnabled}
            onChange={e => setConfig(c => ({ ...c, thresholdEnabled: e.target.checked }))}
            className="accent-n1-accent"
          />
        </label>

        {config.thresholdEnabled && (
          <label className="block space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-n1-text-muted">Threshold Cutoff</span>
              <span className="font-mono text-n1-text-muted">{config.threshold}</span>
            </div>
            <input
              type="range"
              min={40}
              max={220}
              step={5}
              value={config.threshold}
              onChange={e => setConfig(c => ({ ...c, threshold: Number(e.target.value) }))}
              className="w-full accent-n1-accent"
            />
          </label>
        )}

        <Button
          type="button"
          size="sm"
          variant="secondary"
          disabled={!activePreviewBlob}
          onClick={() => void runPreviewPreprocess()}
          className="w-full"
        >
          Preview Enhanced Image
        </Button>
      </div>

      {/* PDF Options */}
      {activeItem?.kind === 'pdf' && (
        <div className="space-y-2 rounded-xl border border-n1-border bg-n1-bg/50 p-3">
          <span className="font-semibold text-n1-text block">PDF Page Options</span>
          <label className="block space-y-1">
            <span className="text-n1-text-muted">Pages (e.g. 1-3, 5 or all)</span>
            <input
              type="text"
              value={pdfPageRangeExpr}
              onChange={e => setPdfPageRangeExpr(e.target.value)}
              aria-label="PDF page range"
              className="w-full rounded-lg border border-n1-border bg-n1-surface px-2.5 py-1.5 font-mono text-xs text-n1-text"
            />
          </label>
          <label className="flex items-center justify-between gap-2">
            <span className="text-n1-text">Embedded PDF text first</span>
            <input
              type="checkbox"
              checked={config.preferEmbeddedPdfText}
              onChange={e =>
                setConfig(c => ({ ...c, preferEmbeddedPdfText: e.target.checked }))
              }
              className="accent-n1-accent"
            />
          </label>
          <label className="block space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-n1-text-muted">Render Scale (Memory Guarded)</span>
              <span className="font-mono text-n1-text-muted">{config.pdfRenderScale}×</span>
            </div>
            <input
              type="range"
              min={1.25}
              max={2.5}
              step={0.25}
              value={config.pdfRenderScale}
              onChange={e =>
                setConfig(c => ({ ...c, pdfRenderScale: Number(e.target.value) }))
              }
              className="w-full accent-n1-accent"
            />
          </label>
          {activeItem.pdfEncrypted && (
            <label className="block space-y-1">
              <span className="text-amber-600 dark:text-amber-400">PDF Password</span>
              <input
                type="password"
                value={pdfPassword}
                onChange={e => setPdfPassword(e.target.value)}
                placeholder="Enter password to unlock"
                className="w-full rounded-lg border border-n1-border bg-n1-surface px-2.5 py-1.5 text-xs text-n1-text"
              />
            </label>
          )}
        </div>
      )}
    </div>
  );

  return (
    <div className="space-y-4">
      {/* Studio Header Bar */}
      <header className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-n1-border bg-n1-surface px-3.5 py-2.5">
        <div className="min-w-0 space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-display text-lg sm:text-xl font-bold tracking-tight text-n1-text">
              Extract text from images and PDFs (OCR)
            </h1>
            <Badge variant="success">Processing happens on your device · EN / HI / TE</Badge>
          </div>
          <p className="text-xs text-n1-text-muted">
            Downloads language files once, then reads images and scanned PDFs directly on your device with optional crop and searchable PDF export.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept="image/*,application/pdf,.pdf"
            className="hidden"
            onChange={e => {
              const list = Array.from(e.target.files ?? []);
              e.target.value = '';
              void importFilesRef.current(list);
            }}
          />
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={() => fileInputRef.current?.click()}
          >
            + Import Image / PDF
          </Button>
          {!isRunning ? (
            <>
              <Button
                type="button"
                size="sm"
                variant="primary"
                disabled={!activeItem}
                onClick={() => void handleRunSelectedPage()}
              >
                {activeItem?.kind === 'pdf' ? `OCR Page ${activePageNumber}` : 'Run Local OCR'}
              </Button>
              {activeItem && (activeItem.kind === 'pdf' || items.length > 1) && (
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => void handleRunBatchAll()}
                >
                  Batch All
                </Button>
              )}
            </>
          ) : (
            <Button type="button" size="sm" variant="danger" onClick={handleCancelActive}>
              Cancel OCR
            </Button>
          )}
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="lg:hidden"
            onClick={() => setMobileConfigOpen(true)}
          >
            Languages &amp; Filters
          </Button>
          <StudioPresetsPopover category="ocr" />
          <Button type="button" size="sm" variant="ghost" className="lg:hidden" onClick={() => openClipboardDrawer()}>
            Clipboard
          </Button>
          <Button type="button" size="sm" variant="ghost" className="lg:hidden" onClick={() => openActivityDrawer()}>
            Activity
          </Button>
        </div>
      </header>

      {/* Progress Strip */}
      {isRunning && progress && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-xl border border-n1-accent/40 bg-n1-surface px-4 py-2.5 space-y-1.5"
        >
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-medium text-n1-text">{progress.message}</span>
            <span className="font-mono text-n1-text-muted">
              {Math.round(progress.progress * 100)}%
            </span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-n1-bg">
            <div
              className="h-full bg-n1-accent transition-all duration-150"
              style={{ width: `${Math.max(4, Math.min(100, Math.round(progress.progress * 100)))}%` }}
            />
          </div>
        </div>
      )}

      {/* Mobile View Switcher (< lg) */}
      <div className="flex lg:hidden rounded-xl border border-n1-border bg-n1-surface p-1 gap-1">
        {(
          [
            { id: 'sources', label: `Files (${items.length})` },
            { id: 'preview', label: 'Preview & Crop' },
            { id: 'text', label: 'Text & Export' },
          ] as const
        ).map(tab => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setMobileTab(tab.id)}
            className={`flex-1 rounded-lg px-2 py-2 text-xs font-medium min-h-[40px] ${
              mobileTab === tab.id
                ? 'bg-n1-accent text-n1-accent-fg'
                : 'text-n1-text-muted hover:text-n1-text'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Main Responsive 3-Pane Studio Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-[220px_minmax(0,1fr)_284px] xl:grid-cols-[240px_minmax(0,1fr)_320px] gap-3 items-start">
        {/* Left Rail: Sources + Desktop Controls */}
        <aside
          className={`${
            mobileTab === 'sources' ? 'block' : 'hidden'
          } lg:block space-y-4 rounded-2xl border border-n1-border bg-n1-surface p-3`}
        >
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-1">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-n1-text">
                Documents ({items.length})
              </h2>
              <div className="flex items-center gap-1.5 text-[11px] whitespace-nowrap">
                <Link href="/studio/image" className="text-n1-text-muted hover:text-n1-text">
                  Img
                </Link>
                <span className="text-n1-border">·</span>
                <Link href="/studio/pdf" className="text-n1-text-muted hover:text-n1-text">
                  PDF
                </Link>
              </div>
            </div>

            {items.length === 0 ? (
              <div className="rounded-xl border border-dashed border-n1-border p-4 text-center text-xs text-n1-text-muted space-y-2">
                <p>Drop or import PNG, JPG, WebP, BMP, AVIF, or PDF files.</p>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => fileInputRef.current?.click()}
                >
                  Choose Files
                </Button>
              </div>
            ) : (
              <ul className="space-y-1.5 max-h-[220px] overflow-auto pr-0.5">
                {items.map(item => {
                  const selected = activeItem?.id === item.id;
                  return (
                    <li
                      key={item.id}
                      className={`rounded-xl border p-2 text-xs transition ${
                        selected
                          ? 'border-n1-accent bg-n1-accent/10'
                          : 'border-n1-border bg-n1-bg/40 hover:border-n1-accent/50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setActiveItemId(item.id);
                            setActivePageNumber(1);
                          }}
                          className="min-w-0 flex-1 text-left"
                        >
                          <div className="truncate font-medium text-n1-text">{item.filename}</div>
                          <div className="text-[11px] text-n1-text-muted flex items-center gap-1.5">
                            <span>{item.kind === 'pdf' ? `${item.pageCount} pg PDF` : 'Image'}</span>
                            <span>·</span>
                            <span>{item.status}</span>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemoveItem(item.id)}
                          aria-label={`Remove ${item.filename}`}
                          className="rounded px-1.5 py-0.5 text-[11px] text-n1-text-muted hover:bg-rose-500/15 hover:text-rose-500"
                        >
                          ×
                        </button>
                      </div>
                      {item.error && (
                        <p className="mt-1 text-[11px] text-rose-500">{item.error}</p>
                      )}
                      {selected && (
                        <div className="mt-1.5 flex flex-wrap gap-1 pt-1 border-t border-n1-border/50">
                          <button
                            type="button"
                            className="text-[11px] text-n1-accent hover:underline"
                            onClick={() => {
                              const meta = sharedAssetStore.getMeta(item.assetId);
                              if (!meta) return;
                              void handoffStore
                                .dispatchToTool({
                                  sourceOwner: ownerId,
                                  targetSlug: LENS_INSPECTOR_TARGET,
                                  kind: 'file',
                                  title: item.filename,
                                  assetRefs: [
                                    {
                                      id: meta.id,
                                      filename: meta.filename,
                                      mimeType: meta.mimeType,
                                      size: meta.size,
                                      backend: meta.backend,
                                      retention: meta.retention,
                                    },
                                  ],
                                  mode: 'standalone',
                                })
                                .then(res => {
                                  if (res.ok) {
                                    router.push('/inspect');
                                  } else {
                                    toast({
                                      variant: 'warning',
                                      title: 'Could not open in Inspector',
                                      description: res.message || 'Please try re-adding this file.',
                                    });
                                  }
                                });
                            }}
                          >
                            Lens Inspect
                          </button>
                          <span className="text-n1-border">·</span>
                          <button
                            type="button"
                            className="text-[11px] text-n1-accent hover:underline"
                            onClick={() => {
                              const meta = sharedAssetStore.getMeta(item.assetId);
                              if (!meta) return;
                              const target =
                                item.kind === 'pdf' ? PDF_STUDIO_TARGET : IMAGE_STUDIO_TARGET;
                              void handoffStore
                                .dispatchToTool({
                                  sourceOwner: ownerId,
                                  targetSlug: target,
                                  kind: 'file',
                                  title: item.filename,
                                  assetRefs: [
                                    {
                                      id: meta.id,
                                      filename: meta.filename,
                                      mimeType: meta.mimeType,
                                      size: meta.size,
                                      backend: meta.backend,
                                      retention: meta.retention,
                                    },
                                  ],
                                  mode: 'standalone',
                                })
                                .then(res => {
                                  if (res.ok) {
                                    router.push(
                                      item.kind === 'pdf' ? '/studio/pdf' : '/studio/image'
                                    );
                                  }
                                });
                            }}
                          >
                            Open in {item.kind === 'pdf' ? 'PDF Studio' : 'Image Studio'}
                          </button>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className="hidden lg:block">{renderLanguageAndPreprocessControls()}</div>
        </aside>

        {/* Center Preview + Region Cropper */}
        <div className={`${mobileTab === 'preview' ? 'block' : 'hidden'} lg:block min-w-0 space-y-2`}>
          <OcrPreviewCanvas
            filename={activeItem?.filename ?? 'No document selected'}
            previewBlob={activePreviewBlob}
            processedBlob={activeProcessedBlob}
            cropNorm={config.cropNorm}
            onChangeCrop={nextCrop => setConfig(c => ({ ...c, cropNorm: clampCropRect(nextCrop) }))}
            pageResult={activePageResult}
            pageNumbers={pageNumberList}
            activePageNumber={activePageNumber}
            onSelectPageNumber={p => setActivePageNumber(p)}
          />
          <p className="text-[11px] text-n1-text-muted px-1">
            Accuracy note: Printed text recognizes cleanly; handwritten scripts, slanted scans, decorative fonts, and dense multi-column layouts may contain errors. Always review edited output before relying on it.
          </p>
        </div>

        {/* Right Inspector: Editable Text, Search & Exports */}
        <div className={`${mobileTab === 'text' ? 'block' : 'hidden'} lg:block min-w-0`}>
          <OcrInspectorPanel
            sourceName={activeItem?.filename ?? ''}
            pages={activeItem?.pages ?? []}
            activePage={activePageResult}
            onSelectPageNumber={p => setActivePageNumber(p)}
            onEditPageText={handleEditPageText}
            onResetPageText={handleResetPageText}
            onCopyText={() => {
              if (!activeItem || activeItem.pages.length === 0) return;
              const txt = exportOcrAsText(activeItem.pages, activeItem.filename).trim();
              if (!txt) {
                toast({
                  variant: 'warning',
                  title: 'No text to copy',
                  description: 'No words were recognized yet. Try adjusting contrast or type text manually.',
                });
                return;
              }
              void navigator.clipboard?.writeText(txt);
              toast({ variant: 'success', title: 'Copied recognized text' });
            }}
            onSendToClipboard={() => {
              if (!activeItem || activeItem.pages.length === 0) return;
              const txt = exportOcrAsText(activeItem.pages, activeItem.filename).trim();
              if (!txt) {
                toast({
                  variant: 'warning',
                  title: 'No text to save',
                  description: 'No words were recognized yet.',
                });
                return;
              }
              const res = clipboardStore.addTextItem({
                title: `OCR: ${activeItem.filename}`,
                text: txt,
                type: 'text',
                source: 'tool-output',
                sourceLabel: 'OCR Studio',
              });
              if (res.ok) {
                openClipboardDrawer();
              } else {
                toast({
                  variant: 'warning',
                  title: 'Clipboard notice',
                  description: res.message,
                });
              }
            }}
            onSendToDevStudio={() => {
              if (!activeItem || activeItem.pages.length === 0) return;
              const txt = exportOcrAsText(activeItem.pages, activeItem.filename);
              void handoffStore
                .dispatchToTool({
                  sourceOwner: ownerId,
                  targetSlug: DEV_STUDIO_TARGET,
                  kind: 'text',
                  textPayload: txt,
                  title: `OCR ${activeItem.filename}`,
                  mode: 'standalone',
                })
                .then(res => {
                  if (res.ok) router.push('/studio/developer');
                });
            }}
            onExportTxt={handleExportTxt}
            onExportJson={handleExportJson}
            onExportSearchablePdf={() => void handleExportSearchablePdf()}
            isExportingPdf={isExportingPdf}
          />
        </div>
      </div>

      {/* Mobile Language & Filter Sheet */}
      {mobileConfigOpen && (
        <div
          ref={mobileConfigRef}
          role="dialog"
          aria-modal="true"
          aria-label="OCR Languages and Preprocessing"
          tabIndex={-1}
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-2 pb-[calc(0.5rem+env(safe-area-inset-bottom,0px))] lg:hidden outline-none"
        >
          <div className="max-h-[85dvh] w-full overflow-y-auto rounded-2xl border border-n1-border bg-n1-surface p-4 space-y-3 shadow-xl">
            <div className="flex items-center justify-between border-b border-n1-border pb-2">
              <span className="text-sm font-semibold text-n1-text-primary">Languages &amp; Filters</span>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => setMobileConfigOpen(false)}
              >
                Done
              </Button>
            </div>
            {renderLanguageAndPreprocessControls()}
          </div>
        </div>
      )}
    </div>
  );
}
