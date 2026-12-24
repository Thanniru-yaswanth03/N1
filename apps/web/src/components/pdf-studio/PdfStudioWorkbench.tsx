'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Button } from '../ui/Button';
import { useToast } from '../../hooks/use-toast';
import { useModalFocusTrap } from '../../hooks/useModalFocusTrap';
import { sharedAssetStore } from '../../lib/processing/asset-store';
import {
  handoffStore,
  IMAGE_STUDIO_TARGET,
  LENS_INSPECTOR_TARGET,
  PDF_STUDIO_TARGET,
  useIncomingToolHandoff,
} from '../../lib/handoff/handoff-store';
import { openClipboardDrawer, clipboardStore } from '../../lib/clipboard/clipboard-store';
import { openActivityDrawer } from '../../lib/activity/activity-manager';
import { StudioPresetsPopover } from '../flow/StudioPresetsPopover';
import { dispatchFilesToDropStaging, dispatchToPairQueue } from '../../lib/handoff/cross-pillar';
import {
  N1PdfStudioController,
  usePdfStudio,
} from '../../lib/pdf-studio/studio-store';
import type { PdfStudioModeId } from '../../lib/pdf-studio/types';
import { PdfThumbnailsRail } from './PdfThumbnailsRail';
import { PdfStageViewer } from './PdfStageViewer';
import { PdfStudioInspectors } from './PdfStudioInspectors';

const PDF_MODES: Array<{ id: PdfStudioModeId; label: string; shortLabel: string }> = [
  { id: 'organize', label: 'Organize & Split', shortLabel: 'Organize' },
  { id: 'images-to-pdf', label: 'Images → PDF', shortLabel: 'Img→PDF' },
  { id: 'pdf-to-images', label: 'PDF → Images', shortLabel: 'PDF→Img' },
  { id: 'extract-text', label: 'Extract Text', shortLabel: 'Text' },
  { id: 'compress', label: 'Compress', shortLabel: 'Compress' },
  { id: 'annotate', label: 'Annotate & Sign', shortLabel: 'Annotate' },
  { id: 'metadata', label: 'Metadata & Safety', shortLabel: 'Safety' },
];

export function PdfStudioWorkbench({ instanceId }: { instanceId?: string }) {
  const router = useRouter();
  const { toast } = useToast();

  const controllerRef = useRef<N1PdfStudioController | null>(null);
  if (!controllerRef.current) {
    controllerRef.current = new N1PdfStudioController(instanceId);
  }
  const controller = controllerRef.current;
  const snapshot = usePdfStudio(controller);

  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const mobileSheetRef = useModalFocusTrap<HTMLDivElement>(mobileSheetOpen, () =>
    setMobileSheetOpen(false)
  );
  const mobileDockScrollRef = useRef<HTMLDivElement | null>(null);
  const [dockCanScrollRight, setDockCanScrollRight] = useState(false);

  useEffect(() => {
    const el = mobileDockScrollRef.current;
    if (!el) return;
    const sync = () => {
      setDockCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
    };
    sync();
    el.addEventListener('scroll', sync, { passive: true });
    window.addEventListener('resize', sync, { passive: true });
    return () => {
      el.removeEventListener('scroll', sync);
      window.removeEventListener('resize', sync);
    };
  }, [snapshot.mode]);
  const [drawModeActive, setDrawModeActive] = useState(false);
  const [drawColor, setDrawColor] = useState('#ff7138');
  const [drawStrokeWidth, setDrawStrokeWidth] = useState(2.5);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const m = new URLSearchParams(window.location.search).get('mode') as PdfStudioModeId | null;
      if (
        m &&
        ['organize', 'images-to-pdf', 'pdf-to-images', 'extract-text', 'compress', 'annotate', 'metadata'].includes(
          m
        )
      ) {
        controller.setMode(m);
      }
    }
    return () => {
      void controller.resetAll();
    };
  }, [controller]);

  // Accept PDFs or Images arriving via N1 Lens, N1 Clipboard, or N1 Activity handoffs
  useIncomingToolHandoff(PDF_STUDIO_TARGET, handoff => {
    const pdfs = handoff.files.filter(f => f.type === 'application/pdf' || /\.pdf$/i.test(f.name));
    const imgs = handoff.files.filter(f => f.type.startsWith('image/') || /\.(png|jpe?g|webp|bmp|heic|heif|svg)$/i.test(f.name));

    if (pdfs.length > 0) {
      void controller.importPdfFiles(pdfs).then(r => {
        if (r.importedDocs > 0) {
          toast({ variant: 'success', title: 'Loaded into N1 PDF Studio', description: `${r.importedDocs} PDF(s) queued.` });
        }
      });
    } else if (imgs.length > 0) {
      controller.setMode('images-to-pdf');
      void controller.importImagesForPdf(imgs).then(cnt => {
        if (cnt > 0) {
          toast({ variant: 'success', title: 'Images queued for PDF', description: `${cnt} image(s) added.` });
        }
      });
    }
  });

  const activePage = useMemo(() => {
    return snapshot.pages.find(p => p.id === snapshot.activePageId) ?? snapshot.pages[0] ?? null;
  }, [snapshot.pages, snapshot.activePageId]);

  const handleSendOutputToLens = async (blob: Blob, filename: string) => {
    const ref = await sharedAssetStore.acquireFromBlob({
      blob,
      filename,
      mimeType: blob.type || 'application/pdf',
      ownerId: controller.sessionId,
      sessionId: controller.sessionId,
      retention: 'temporary',
    });
    await handoffStore.dispatchToTool({
      sourceOwner: controller.sessionId,
      targetSlug: LENS_INSPECTOR_TARGET,
      kind: 'file',
      title: filename,
      assetRefs: [ref],
      mode: 'standalone',
    });
    router.push('/inspect');
  };

  const handleSendRenderedToImageStudio = async () => {
    if (snapshot.renderedImages.length === 0) return;
    const refs = [];
    for (const ri of snapshot.renderedImages) {
      const r = await sharedAssetStore.acquireFromBlob({
        blob: ri.blob,
        filename: ri.filename,
        mimeType: ri.blob.type || 'image/png',
        ownerId: controller.sessionId,
        sessionId: controller.sessionId,
        retention: 'temporary',
      });
      refs.push(r);
    }
    await handoffStore.dispatchToTool({
      sourceOwner: controller.sessionId,
      targetSlug: IMAGE_STUDIO_TARGET,
      kind: refs.length === 1 ? 'file' : 'files',
      title: `PDF Rendered Pages (${refs.length})`,
      assetRefs: refs,
      mode: 'standalone',
    });
    router.push('/studio/image');
  };

  return (
    <div
      data-testid="n1-pdf-studio"
      className="flex flex-col gap-3 pb-24 lg:pb-6"
    >
      {/* Top Studio Header Bar */}
      <header className="flex flex-wrap items-center justify-between gap-2.5 p-3 rounded-2xl border border-n1-border bg-n1-surface">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <Link
            href="/tools"
            className="inline-flex items-center min-h-[38px] gap-1 px-3 py-1.5 rounded-lg border border-n1-border-subtle bg-n1-surface-raised text-xs text-n1-text-secondary hover:text-n1-text-primary focus-ring"
          >
            ← Tools
          </Link>
          <h1 className="text-base sm:text-lg font-display font-bold text-n1-text-primary truncate">
            N1 PDF Studio
          </h1>
          <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-n1-success-soft text-n1-success-text border border-n1-success-border">
            100% LOCAL
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <input
            id="n1-pdf-file-input"
            ref={fileInputRef}
            type="file"
            multiple
            accept="application/pdf,.pdf"
            className="hidden"
            onChange={e => {
              if (e.target.files) void controller.importPdfFiles(e.target.files);
              e.target.value = '';
            }}
          />
          <Button size="sm" variant="primary" onClick={() => fileInputRef.current?.click()}>
            + Import PDFs
          </Button>
          <Button
            size="sm"
            variant="ghost"
            disabled={!snapshot.canUndo}
            aria-label="Undo PDF action"
            onClick={() => controller.undo()}
          >
            Undo ({snapshot.undoCount})
          </Button>
          <Button
            size="sm"
            variant="ghost"
            disabled={!snapshot.canRedo}
            aria-label="Redo PDF action"
            onClick={() => controller.redo()}
          >
            Redo ({snapshot.redoCount})
          </Button>

          {snapshot.isBusy ? (
            <Button size="sm" variant="danger" onClick={() => controller.cancelActiveTask()}>
              Cancel Task
            </Button>
          ) : (
            <Button
              size="sm"
              variant="primary"
              disabled={snapshot.pages.length === 0}
              onClick={() => void controller.runExportEditedPdf()}
            >
              Export PDF ({snapshot.pages.length}p)
            </Button>
          )}

          <StudioPresetsPopover category="pdf" />
          <Button size="sm" variant="ghost" className="lg:hidden" onClick={() => openClipboardDrawer()}>
            Clipboard
          </Button>
          <Button size="sm" variant="ghost" className="lg:hidden" onClick={() => openActivityDrawer()}>
            Activity
          </Button>
          <Link href="/studio/ocr">
            <Button size="sm" variant="ghost">
              OCR Studio
            </Button>
          </Link>
        </div>
      </header>

      {/* Export Output Summary Banner (clearly separates fresh vs stale previous export) */}
      {snapshot.lastExportResult && (
        <div
          data-testid="pdf-export-banner"
          data-export-stale={snapshot.isExportStale ? 'true' : 'false'}
          className={`flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl border text-xs ${
            snapshot.isExportStale
              ? 'border-n1-warning-border bg-n1-warning-soft/50'
              : 'border-n1-success-border bg-n1-success-soft/40'
          }`}
        >
          <div className="space-y-0.5 min-w-0">
            <span
              className={`font-mono font-semibold block ${
                snapshot.isExportStale ? 'text-n1-warning-text' : 'text-n1-success-text'
              }`}
            >
              {snapshot.isExportStale ? 'Previous export' : 'Ready'}: {snapshot.lastExportResult.filename} (
              {snapshot.lastExportResult.pageCount} {snapshot.lastExportResult.pageCount === 1 ? 'page' : 'pages'} ·{' '}
              {(snapshot.lastExportResult.byteSize / 1024).toFixed(1)} KB)
            </span>
            {snapshot.isExportStale && (
              <span className="text-[11px] text-n1-text-secondary block">
                You changed this PDF. Export again to include your edits.
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {snapshot.isExportStale ? (
              <>
                <Button
                  size="sm"
                  variant="primary"
                  disabled={snapshot.isBusy || snapshot.pages.length === 0}
                  onClick={() => void controller.runExportEditedPdf()}
                >
                  Export updated PDF ({snapshot.pages.length}p)
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    const b = controller.getLastExportBlob();
                    if (!b) return;
                    const url = URL.createObjectURL(b);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = snapshot.lastExportResult!.filename;
                    a.click();
                    setTimeout(() => URL.revokeObjectURL(url), 4000);
                  }}
                >
                  Download previous ({snapshot.lastExportResult.pageCount}p)
                </Button>
              </>
            ) : (
              <Button
                size="sm"
                variant="primary"
                onClick={() => {
                  const b = controller.getLastExportBlob();
                  if (!b) return;
                  const url = URL.createObjectURL(b);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = snapshot.lastExportResult!.filename;
                  a.click();
                  setTimeout(() => URL.revokeObjectURL(url), 4000);
                }}
              >
                Download Output
              </Button>
            )}
            <Button
              size="sm"
              variant="secondary"
              disabled={snapshot.isBusy}
              onClick={async () => {
                const fresh = await controller.ensureFreshExport();
                if (fresh) await handleSendOutputToLens(fresh.blob, fresh.filename);
              }}
            >
              {snapshot.isExportStale ? 'Export & Verify in N1 Lens →' : 'Verify in N1 Lens →'}
            </Button>
            <Button
              size="sm"
              variant="secondary"
              disabled={snapshot.isBusy}
              onClick={async () => {
                const fresh = await controller.ensureFreshExport();
                if (!fresh) return;
                const file = new File([fresh.blob], fresh.filename, { type: 'application/pdf' });
                const res = await dispatchFilesToDropStaging({
                  sourceOwner: 'pdf-studio',
                  files: [file],
                  title: file.name,
                  router,
                });
                if (!res.ok) toast({ variant: 'warning', title: res.message || 'Drop notice' });
              }}
            >
              Share via Drop
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={snapshot.isBusy}
              onClick={async () => {
                const fresh = await controller.ensureFreshExport();
                if (!fresh) return;
                const file = new File([fresh.blob], fresh.filename, { type: 'application/pdf' });
                const res = await dispatchToPairQueue({
                  sourceOwner: 'pdf-studio',
                  files: [file],
                  title: file.name,
                  router,
                });
                if (!res.ok) toast({ variant: 'warning', title: res.message || 'Pair notice' });
              }}
            >
              Pair Device
            </Button>
          </div>
        </div>
      )}

      {/* Honest Error / Status Callout */}
      {snapshot.lastError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-2 px-3.5 py-2 rounded-xl border border-n1-danger-border bg-n1-danger-soft text-xs text-n1-danger-text"
        >
          <span>{snapshot.lastError}</span>
          <button
            type="button"
            onClick={() => controller.clearError()}
            className="underline cursor-pointer shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Desktop Navigation Mode Strip */}
      <nav
        aria-label="PDF Studio editing modes"
        className="hidden lg:flex items-center gap-1.5 p-1.5 rounded-xl border border-n1-border bg-n1-surface overflow-x-auto"
      >
        {PDF_MODES.map(m => {
          const active = snapshot.mode === m.id;
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => controller.setMode(m.id)}
              aria-current={active ? 'page' : undefined}
              className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors shrink-0 cursor-pointer focus-ring ${
                active
                  ? 'bg-n1-accent text-n1-accent-fg shadow-n1-sm'
                  : 'text-n1-text-secondary hover:text-n1-text-primary hover:bg-n1-surface-raised'
              }`}
            >
              {m.label}
            </button>
          );
        })}
      </nav>

      {/* Main 3-Pane Studio Workspace (Desktop) / Responsive Mobile Stage */}
      <div className="grid grid-cols-1 lg:grid-cols-[204px_minmax(0,1fr)_292px] xl:grid-cols-[220px_minmax(0,1fr)_312px] gap-3 items-start">
        <div className="hidden lg:block h-full">
          <PdfThumbnailsRail
            controller={controller}
            pages={snapshot.pages}
            activePageId={activePage?.id ?? null}
            layout="vertical"
            thumbnailUrlsVersion={snapshot.thumbnailUrlsVersion}
          />
        </div>

        <div className="min-w-0 space-y-3">
          <PdfStageViewer
            controller={controller}
            mode={snapshot.mode}
            pages={snapshot.pages}
            activePage={activePage}
            documents={snapshot.documents}
            annotations={snapshot.annotations}
            drawModeActive={drawModeActive}
            drawColor={drawColor}
            drawStrokeWidth={drawStrokeWidth}
            onImportPdfClick={() => fileInputRef.current?.click()}
          />
          <div className="lg:hidden">
            <PdfThumbnailsRail
              controller={controller}
              pages={snapshot.pages}
              activePageId={activePage?.id ?? null}
              layout="horizontal"
              thumbnailUrlsVersion={snapshot.thumbnailUrlsVersion}
            />
          </div>
        </div>

        <aside
          aria-label="PDF Studio Inspector"
          className="hidden lg:block rounded-2xl border border-n1-border bg-n1-surface p-3 max-h-[78vh] overflow-y-auto"
        >
          <PdfStudioInspectors
            controller={controller}
            snapshot={snapshot}
            activePage={activePage}
            drawModeActive={drawModeActive}
            setDrawModeActive={setDrawModeActive}
            drawColor={drawColor}
            setDrawColor={setDrawColor}
            drawStrokeWidth={drawStrokeWidth}
            setDrawStrokeWidth={setDrawStrokeWidth}
            onAddTextToClipboard={(title, text) => {
              const r = clipboardStore.addTextItem({
                text,
                title,
                sourceLabel: 'N1 PDF Studio',
              });
              toast({
                variant: r.ok ? 'success' : 'warning',
                title: r.ok ? 'Saved to N1 Clipboard' : 'Clipboard full',
              });
            }}
            onSendOutputToLens={(b, fname) => void handleSendOutputToLens(b, fname)}
            onSendImagesToImageStudio={() => void handleSendRenderedToImageStudio()}
          />
        </aside>
      </div>

      {/* Dedicated Mobile Bottom Dock + Sheet Inspector (< 1024px) */}
      <div className="lg:hidden fixed inset-x-0 bottom-0 z-30 border-t border-n1-border bg-n1-surface px-2 py-2 pb-[calc(0.5rem+env(safe-area-inset-bottom,0px))] shadow-lg">
        <div className="relative">
          <div
            ref={mobileDockScrollRef}
            className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pr-8 snap-x"
          >
            {PDF_MODES.map(m => {
              const active = snapshot.mode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={e => {
                    controller.setMode(m.id);
                    e.currentTarget.scrollIntoView({ inline: 'nearest', block: 'nearest' });
                    setMobileSheetOpen(true);
                  }}
                  className={`min-h-[44px] px-3 py-2 rounded-xl text-xs font-semibold shrink-0 snap-start cursor-pointer focus-ring ${
                    active && mobileSheetOpen
                      ? 'bg-n1-accent text-n1-accent-fg'
                      : active
                        ? 'bg-n1-accent-soft border border-n1-accent-border text-n1-accent-text'
                        : 'bg-n1-surface-raised border border-n1-border-subtle text-n1-text-primary'
                  }`}
                >
                  {m.shortLabel}
                </button>
              );
            })}
          </div>
          {dockCanScrollRight && (
            <button
              type="button"
              aria-label="Scroll more PDF tools"
              onClick={() => {
                mobileDockScrollRef.current?.scrollBy({ left: 160, behavior: 'smooth' });
              }}
              className="absolute right-0 top-0 bottom-0 w-11 flex items-center justify-end pr-1.5 bg-gradient-to-l from-n1-surface from-50% via-n1-surface/90 to-transparent text-n1-text-primary cursor-pointer"
            >
              <svg className="w-4 h-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
              </svg>
            </button>
          )}
        </div>
      </div>

      {mobileSheetOpen && (
        <>
          <div
            className="lg:hidden fixed inset-0 z-[39] bg-n1-backdrop"
            onClick={() => setMobileSheetOpen(false)}
            aria-hidden="true"
          />
          <div
            ref={mobileSheetRef}
            role="dialog"
            aria-modal="true"
            aria-label="Mobile PDF Studio Controls"
            tabIndex={-1}
            className="lg:hidden fixed inset-x-0 bottom-0 z-40 max-h-[78dvh] flex flex-col rounded-t-2xl border-t border-n1-border bg-n1-surface pb-[env(safe-area-inset-bottom,0px)] shadow-2xl outline-none"
          >
          <div className="flex items-center justify-between px-4 py-3 border-b border-n1-border-subtle">
            <span className="text-sm font-bold text-n1-text-primary">
              {PDF_MODES.find(m => m.id === snapshot.mode)?.label}
            </span>
            <Button size="sm" variant="ghost" onClick={() => setMobileSheetOpen(false)}>
              Done
            </Button>
          </div>
          <div className="p-4 overflow-y-auto flex-1">
            <PdfStudioInspectors
              controller={controller}
              snapshot={snapshot}
              activePage={activePage}
              drawModeActive={drawModeActive}
              setDrawModeActive={setDrawModeActive}
              drawColor={drawColor}
              setDrawColor={setDrawColor}
              drawStrokeWidth={drawStrokeWidth}
              setDrawStrokeWidth={setDrawStrokeWidth}
              onAddTextToClipboard={(title, text) => {
                const r = clipboardStore.addTextItem({
                  text,
                  title,
                  sourceLabel: 'N1 PDF Studio',
                });
                toast({
                  variant: r.ok ? 'success' : 'warning',
                  title: r.ok ? 'Saved to N1 Clipboard' : 'Clipboard full',
                });
              }}
              onSendOutputToLens={(b, fname) => void handleSendOutputToLens(b, fname)}
              onSendImagesToImageStudio={() => void handleSendRenderedToImageStudio()}
            />
          </div>
        </div>
        </>
      )}
    </div>
  );
}
