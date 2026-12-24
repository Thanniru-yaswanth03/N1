'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Button } from '../ui/Button';
import { useToast } from '../../hooks/use-toast';
import { useModalFocusTrap } from '../../hooks/useModalFocusTrap';
import {
  N1ImageStudioController,
  defaultImageStudioController,
  useImageStudio,
} from '../../lib/image-studio/studio-store';
import { buildSafeExportFilename } from '../../lib/image-studio/export';
import type { ImageAsset, StudioModeId } from '../../lib/image-studio/types';
import { hasNonDefaultEdits } from '../../lib/image-studio/edit-recipe';
import { openClipboardDrawer, clipboardStore } from '../../lib/clipboard/clipboard-store';
import { openActivityDrawer } from '../../lib/activity/activity-manager';
import { StudioPresetsPopover } from '../flow/StudioPresetsPopover';
import {
  handoffStore,
  IMAGE_STUDIO_TARGET,
  LENS_INSPECTOR_TARGET,
  useIncomingToolHandoff,
} from '../../lib/handoff/handoff-store';
import {
  dispatchFilesToDropStaging,
  dispatchToBoardRoom,
  dispatchToPairQueue,
} from '../../lib/handoff/cross-pillar';
import { StudioAssetStrip } from './StudioAssetStrip';
import { StudioInspectors } from './StudioInspectors';
import { StudioStageCanvas } from './StudioStageCanvas';

const STUDIO_MODES: Array<{ id: StudioModeId; label: string; shortLabel: string }> = [
  { id: 'convert', label: 'Convert', shortLabel: 'Format' },
  { id: 'resize', label: 'Resize', shortLabel: 'Resize' },
  { id: 'crop', label: 'Crop', shortLabel: 'Crop' },
  { id: 'adjust', label: 'Adjust', shortLabel: 'Adjust' },
  { id: 'compress', label: 'Compress', shortLabel: 'Shrink' },
  { id: 'watermark', label: 'Watermark', shortLabel: 'Mark' },
  { id: 'privacy', label: 'Privacy & Redact', shortLabel: 'Privacy' },
  { id: 'analyze', label: 'Duplicates & Color', shortLabel: 'Analyze' },
  { id: 'collage', label: 'Collage', shortLabel: 'Collage' },
  { id: 'export', label: 'Export', shortLabel: 'Export' },
];

export function ImageStudioWorkbench({
  controller: customController,
  compactMode = false,
}: {
  controller?: N1ImageStudioController;
  compactMode?: boolean;
}) {
  const controller = customController ?? defaultImageStudioController;
  const snapshot = useImageStudio(controller);
  const router = useRouter();
  const searchParams = useSearchParams();
  const { toast } = useToast();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const mobileSheetRef = useModalFocusTrap<HTMLDivElement>(mobileSheetOpen, () =>
    setMobileSheetOpen(false)
  );
  const [boardHandoffOpen, setBoardHandoffOpen] = useState(false);
  const [boardCodeDraft, setBoardCodeDraft] = useState('');
  const [sampledColor, setSampledColor] = useState<{
    hex: string;
    rgb: string;
    hsl: string;
    a: number;
  } | null>(null);

  useEffect(() => {
    void controller.initCapabilities();
  }, [controller]);

  // Honor initial ?mode=... query param on /studio/image
  useEffect(() => {
    const qMode = searchParams?.get('mode') as StudioModeId | null;
    if (qMode && STUDIO_MODES.some(m => m.id === qMode)) {
      controller.setMode(qMode);
    }
  }, [searchParams, controller]);

  // Enable webkitdirectory cleanly on folder input without TS JSX warnings
  useEffect(() => {
    if (folderInputRef.current) {
      folderInputRef.current.setAttribute('webkitdirectory', '');
      folderInputRef.current.setAttribute('directory', '');
    }
  }, []);

  // Receive typed handoffs from N1 Lens, N1 Clipboard, N1 Activity, or Image Converter
  useIncomingToolHandoff(IMAGE_STUDIO_TARGET, payload => {
    if (payload.files.length > 0 || payload.companionFiles.length > 0) {
      const combined = [...payload.files, ...payload.companionFiles];
      void controller.importFiles(combined).then(res => {
        if (res.importedCount > 0) {
          toast({
            variant: 'success',
            title: 'Imported into Image Studio',
            description: `${res.importedCount} file(s) staged cleanly from N1 service handoff.`,
          });
        }
      });
    }
  });

  const activeAsset = useMemo(() => {
    if (!snapshot.assets.length) return null;
    return (
      snapshot.assets.find(a => a.id === snapshot.activeAssetId) ??
      snapshot.assets[0] ??
      null
    );
  }, [snapshot.assets, snapshot.activeAssetId]);

  const activeRawFile = activeAsset ? controller.getRawFile(activeAsset.id) : null;
  const activeRecipe = activeAsset?.recipeOverride ?? snapshot.recipe;
  const hasUnsavedRecipeEdits = useMemo(() => hasNonDefaultEdits(activeRecipe), [activeRecipe]);

  const handleImportFiles = useCallback(
    async (files: FileList | File[]) => {
      const res = await controller.importFiles(files);
      if (res.rejectedCount > 0) {
        toast({
          variant: 'warning',
          title: 'Some files skipped',
          description: `${res.importedCount} imported · ${res.rejectedCount} unsupported or unrecognized files skipped.`,
        });
      }
    },
    [controller, toast]
  );

  const handlePasteClipboardImage = useCallback(async () => {
    if (typeof navigator === 'undefined' || !navigator.clipboard || typeof navigator.clipboard.read !== 'function') {
      toast({
        variant: 'info',
        title: 'Clipboard image API unavailable',
        description: 'This browser restricts programmatic clipboard image reading. Drag & drop or use "+ Import Files" instead.',
      });
      return;
    }
    try {
      const items = await navigator.clipboard.read();
      const files: File[] = [];
      for (const item of items) {
        const imgType = item.types.find(t => t.startsWith('image/'));
        if (imgType) {
          const blob = await item.getType(imgType);
          const ext = imgType.split('/')[1]?.replace('svg+xml', 'svg') || 'png';
          files.push(new File([blob], `clipboard_${Date.now()}.${ext}`, { type: imgType }));
        }
      }
      if (files.length === 0) {
        toast({
          variant: 'info',
          title: 'No image found on system clipboard',
          description: 'Copy an image first or use + Import Files.',
        });
        return;
      }
      await handleImportFiles(files);
    } catch {
      toast({
        variant: 'warning',
        title: 'Clipboard access blocked',
        description: 'Grant clipboard permission or drag & drop images directly into Image Studio.',
      });
    }
  }, [handleImportFiles, toast]);

  const handleSendToLens = useCallback(
    async (asset: ImageAsset) => {
      const targetBlob = asset.output?.outputBlob ?? controller.getRawFile(asset.id);
      if (!targetBlob) return;
      const file =
        targetBlob instanceof File
          ? targetBlob
          : new File([targetBlob], asset.output?.outputName ?? asset.name, {
              type: asset.output?.outputMime || targetBlob.type || 'application/octet-stream',
            });

      const res = await handoffStore.dispatchToTool({
        sourceOwner: controller.sessionId,
        targetSlug: LENS_INSPECTOR_TARGET,
        kind: 'file',
        title: file.name,
        files: [file],
        mode: 'standalone',
      });
      if (res.ok) {
        router.push('/inspect');
      } else {
        toast({ variant: 'error', title: 'Handoff failed', description: res.message });
      }
    },
    [controller, router, toast]
  );

  const handleAddAssetToClipboard = useCallback(
    async (asset: ImageAsset) => {
      const blob = asset.output?.outputBlob ?? controller.getRawFile(asset.id);
      if (!blob) return;
      const res = await clipboardStore.addAssetItem({
        blob,
        filename: asset.output?.outputName ?? asset.name,
        mimeType: asset.output?.outputMime ?? blob.type ?? 'image/png',
        width: asset.output?.outputDimensions.width ?? asset.dimensions?.width,
        height: asset.output?.outputDimensions.height ?? asset.dimensions?.height,
        hasGpsMetadata: asset.output ? !asset.output.gpsRemovedVerified : Boolean(asset.exif?.hasGps),
        title: asset.output?.outputName ?? asset.name,
        source: asset.output ? 'tool-output' : 'file-upload',
        sourceLabel: 'Image Studio',
      });
      toast({
        variant: res.ok ? 'success' : 'warning',
        title: res.ok ? 'Added to N1 Clipboard' : 'Clipboard Limit Reached',
        description: res.ok ? asset.output?.outputName ?? asset.name : res.message,
      });
    },
    [controller, toast]
  );

  const handleExportZip = useCallback(async () => {
    try {
      const parts = await controller.exportZipArchives();
      for (const part of parts) {
        const url = URL.createObjectURL(part.blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = part.filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
      }
      toast({
        variant: 'success',
        title: `Exported ${parts.length} ZIP archive(s)`,
        description: 'All archive entries validated & packaged locally.',
      });
    } catch (err) {
      toast({
        variant: 'error',
        title: 'ZIP export failed',
        description: err instanceof Error ? err.message : 'Unable to package ZIP archive.',
      });
    }
  }, [controller, toast]);

  const handleSaveToFolder = useCallback(async () => {
    const picker = (window as unknown as {
      showDirectoryPicker?: (opts?: { mode?: string }) => Promise<FileSystemDirectoryHandle>;
    }).showDirectoryPicker;
    if (!picker) {
      toast({
        variant: 'info',
        title: 'Folder saving unsupported',
        description: 'Use Export Batch ZIP on this browser.',
      });
      return;
    }

    try {
      const rootDir = await picker({ mode: 'readwrite' });
      const doneAssets = snapshot.assets.filter(a => a.status === 'done' && a.output?.outputBlob);
      const seenPaths = new Set<string>();
      let written = 0;

      for (let i = 0; i < doneAssets.length; i++) {
        const a = doneAssets[i]!;
        const { filename } = buildSafeExportFilename({
          asset: a,
          index: i,
          totalCount: doneAssets.length,
          outputFormat: a.output!.outputFormat,
          exportConfig: snapshot.exportConfig,
          seenPaths,
        });
        const fh = await rootDir.getFileHandle(filename, { create: true });
        const writable = await fh.createWritable();
        await writable.write(a.output!.outputBlob!);
        await writable.close();
        written++;
      }

      toast({
        variant: 'success',
        title: `Saved ${written} image(s) to selected folder`,
        description: 'Original files remain completely untouched.',
      });
    } catch {
      // User cancelled picker or denied permission cleanly
    }
  }, [snapshot.assets, snapshot.exportConfig, toast]);

  const selectedConvertibleCount = snapshot.assets.filter(
    a => a.selected && a.detectedFormat !== 'aae' && a.detectedFormat !== 'unknown'
  ).length;

  return (
    <div
      data-testid="n1-image-studio"
      onDragOver={e => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={e => {
        e.preventDefault();
        setDragOver(false);
        if (e.dataTransfer.files?.length) {
          void handleImportFiles(e.dataTransfer.files);
        }
      }}
      className={`flex flex-col gap-3 ${compactMode ? '' : 'max-w-[1600px] mx-auto px-3 sm:px-6 py-4 pb-24 lg:pb-6'} ${
        dragOver ? 'ring-2 ring-n1-accent rounded-2xl' : ''
      }`}
    >
      {/* Hidden File & Folder Pickers */}
      <input
        ref={fileInputRef}
        id="n1-studio-file-input"
        type="file"
        multiple
        accept="image/*,.heic,.heif,.aae,.tiff,.tif,.avif,.webp,.bmp,.ico,.svg"
        className="hidden"
        onChange={e => {
          if (e.target.files?.length) void handleImportFiles(e.target.files);
          e.target.value = '';
        }}
      />
      <input
        ref={folderInputRef}
        id="n1-studio-folder-input"
        type="file"
        multiple
        className="hidden"
        onChange={e => {
          if (e.target.files?.length) void handleImportFiles(e.target.files);
          e.target.value = '';
        }}
      />

      {/* Studio Command Top Bar */}
      <header className="flex flex-col xl:flex-row xl:items-center justify-between gap-2 px-3.5 py-2.5 rounded-2xl border border-n1-border bg-n1-surface">
        <div className="flex flex-wrap items-center gap-2.5">
          {!compactMode && (
            <Link
              href="/tools"
              className="inline-flex items-center min-h-[38px] px-3 py-1.5 rounded-lg border border-n1-border bg-n1-surface-raised text-xs font-medium text-n1-text-secondary hover:text-n1-text-primary focus-ring"
            >
              ← Tools
            </Link>
          )}
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base sm:text-lg font-bold text-n1-text-primary tracking-tight">
                N1 Image Studio
              </h1>
              <span className="px-2 py-0.5 rounded-full bg-n1-success-soft border border-n1-success-border text-[10px] font-mono text-n1-success-text uppercase">
                100% Local
              </span>
              {hasUnsavedRecipeEdits && (
                <span className="px-2 py-0.5 rounded-full bg-n1-warning-soft border border-n1-warning-border text-[10px] font-mono text-n1-warning-text">
                  Edited Recipe
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Actions */}
        <div className="flex flex-wrap items-center gap-1.5">
          <Button size="sm" variant="primary" onClick={() => fileInputRef.current?.click()}>
            + Import Files
          </Button>
          {snapshot.capabilities?.directoryUploadSupported !== false && (
            <Button size="sm" variant="secondary" onClick={() => folderInputRef.current?.click()}>
              + Folder
            </Button>
          )}
          <Button size="sm" variant="ghost" onClick={() => void handlePasteClipboardImage()}>
            Paste Image
          </Button>

          <div className="h-5 w-px bg-n1-border mx-0.5 hidden sm:block" />

          <Button
            size="sm"
            variant="ghost"
            disabled={!snapshot.canUndo}
            onClick={() => controller.undo()}
            aria-label="Undo edit step"
          >
            Undo ({snapshot.undoCount})
          </Button>
          <Button
            size="sm"
            variant="ghost"
            disabled={!snapshot.canRedo}
            onClick={() => controller.redo()}
            aria-label="Redo edit step"
          >
            Redo ({snapshot.redoCount})
          </Button>

          {snapshot.isBatchRunning ? (
            <Button size="sm" variant="danger" onClick={() => controller.cancelBatch()}>
              Cancel ({snapshot.batchCompletedCount}/{snapshot.batchTotalCount})
            </Button>
          ) : (
            <Button
              size="sm"
              variant="primary"
              disabled={selectedConvertibleCount === 0}
              onClick={() => void controller.runBatchSelected()}
            >
              Process Batch ({selectedConvertibleCount})
            </Button>
          )}

          {snapshot.batchErrorCount > 0 && !snapshot.isBatchRunning && (
            <Button size="sm" variant="secondary" onClick={() => void controller.retryFailed()}>
              Retry Failed
            </Button>
          )}

          {activeAsset && (
            <>
              <Button
                size="sm"
                variant="secondary"
                onClick={async () => {
                  const blob = activeAsset.output?.outputBlob ?? controller.getRawFile(activeAsset.id);
                  if (!blob) return;
                  const f = new File([blob], activeAsset.output?.outputName ?? activeAsset.name, {
                    type: activeAsset.output?.outputMime ?? blob.type ?? 'image/png',
                  });
                  const res = await dispatchFilesToDropStaging({
                    sourceOwner: 'image-studio',
                    files: [f],
                    title: f.name,
                    router,
                  });
                  if (!res.ok) toast({ variant: 'warning', title: res.message || 'Drop notice' });
                }}
              >
                → Drop
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={async () => {
                  const blob = activeAsset.output?.outputBlob ?? controller.getRawFile(activeAsset.id);
                  if (!blob) return;
                  const f = new File([blob], activeAsset.output?.outputName ?? activeAsset.name, {
                    type: activeAsset.output?.outputMime ?? blob.type ?? 'image/png',
                  });
                  const res = await dispatchToPairQueue({
                    sourceOwner: 'image-studio',
                    files: [f],
                    title: f.name,
                    router,
                  });
                  if (!res.ok) toast({ variant: 'warning', title: res.message || 'Pair notice' });
                }}
              >
                → Pair
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setBoardHandoffOpen(v => !v)}
              >
                → Board
              </Button>
            </>
          )}

          <StudioPresetsPopover category="image" />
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

      {/* Focused Desktop Mode Tabs */}
      {boardHandoffOpen && activeAsset && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-n1-board-border bg-n1-surface px-3.5 py-2 text-xs">
          <span className="text-n1-text-secondary">
            Insert &quot;{activeAsset.output?.outputName ?? activeAsset.name}&quot; onto an authorized Study Board room:
          </span>
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={boardCodeDraft}
              onChange={e => setBoardCodeDraft(e.target.value.toUpperCase().slice(0, 6))}
              placeholder="ROOM6"
              aria-label="Target Study Board room code"
              className="w-24 rounded-lg border border-n1-border bg-n1-bg px-2 py-1 font-mono uppercase text-xs text-n1-text-primary"
            />
            <Button
              size="sm"
              variant="primary"
              onClick={async () => {
                const blob = activeAsset.output?.outputBlob ?? controller.getRawFile(activeAsset.id);
                if (!blob) return;
                const f = new File([blob], activeAsset.output?.outputName ?? activeAsset.name, {
                  type: activeAsset.output?.outputMime ?? blob.type ?? 'image/png',
                });
                const res = await dispatchToBoardRoom({
                  sourceOwner: 'image-studio',
                  roomCode: boardCodeDraft,
                  files: [f],
                  title: f.name,
                  router,
                });
                if (!res.ok) {
                  toast({ variant: 'warning', title: res.message || 'Invalid Board room code' });
                } else {
                  setBoardHandoffOpen(false);
                }
              }}
            >
              Send to Board
            </Button>
          </div>
        </div>
      )}
      <nav
        aria-label="Image Studio editing modes"
        className="hidden lg:flex items-center gap-1.5 p-1.5 rounded-xl border border-n1-border bg-n1-surface overflow-x-auto"
      >
        {STUDIO_MODES.map(m => {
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

      {/* Batch Progress & Warnings */}
      {snapshot.isBatchRunning && (
        <div
          role="progressbar"
          aria-valuenow={snapshot.batchCompletedCount}
          aria-valuemax={Math.max(1, snapshot.batchTotalCount)}
          className="px-4 py-2.5 rounded-xl border border-n1-accent-border bg-n1-accent-soft flex items-center justify-between text-xs font-mono text-n1-accent-text"
        >
          <span>
            Processing selected batch ({snapshot.batchCompletedCount} / {snapshot.batchTotalCount})...
          </span>
          <span>{snapshot.batchConfig.lowMemoryMode ? 'Low-Memory Mode (1 Worker)' : 'Bounded Worker Pool'}</span>
        </div>
      )}

      {/* Main Responsive Workbench Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-[204px_minmax(0,1fr)_288px] xl:grid-cols-[224px_minmax(0,1fr)_312px] gap-3 items-start">
        {/* Desktop Asset Filmstrip Queue */}
        <div className="hidden lg:block min-w-0">
          <StudioAssetStrip
            controller={controller}
            assets={snapshot.assets}
            activeAssetId={activeAsset?.id ?? null}
            layout="vertical"
            onSendToLens={a => void handleSendToLens(a)}
            onAddToClipboard={a => void handleAddAssetToClipboard(a)}
          />
        </div>

        {/* Central High-Precision Stage Canvas */}
        <div className="min-w-0">
          <StudioStageCanvas
            asset={activeAsset}
            rawFile={activeRawFile}
            watermarkBlob={controller.getWatermarkFile().blob}
            recipe={activeRecipe}
            mode={snapshot.mode}
            applyExperimentalAae={snapshot.batchConfig.applyExperimentalAae}
            onUpdateRecipe={updater => controller.updateRecipe(updater)}
            onSampleColor={sample => {
              setSampledColor(sample);
              controller.setMode('analyze');
              toast({
                variant: 'success',
                title: `Sampled ${sample.hex}`,
                description: `${sample.rgb} · ${sample.hsl}`,
              });
            }}
          />

          {/* Mobile Horizontal Asset Filmstrip */}
          <div className="lg:hidden mt-3">
            <StudioAssetStrip
              controller={controller}
              assets={snapshot.assets}
              activeAssetId={activeAsset?.id ?? null}
              layout="horizontal"
              onSendToLens={a => void handleSendToLens(a)}
              onAddToClipboard={a => void handleAddAssetToClipboard(a)}
            />
          </div>
        </div>

        {/* Desktop Contextual Inspector */}
        <aside
          aria-label="Contextual editing inspector"
          className="hidden lg:block p-3 rounded-2xl border border-n1-border bg-n1-surface"
        >
          <StudioInspectors
            controller={controller}
            snapshot={snapshot}
            activeAsset={activeAsset}
            sampledColor={sampledColor}
            onAddColorToClipboard={(label, text) => {
              const r = clipboardStore.addTextItem({
                text,
                title: label,
                source: 'tool-output',
                sourceLabel: 'Image Studio Palette',
              });
              toast({
                variant: r.ok ? 'success' : 'warning',
                title: r.ok ? 'Saved Color to Shelf' : 'Clipboard Full',
                description: r.ok ? label : r.message,
              });
            }}
            onAddMetadataToClipboard={(filename, jsonText) => {
              const r = clipboardStore.addTextItem({
                text: jsonText,
                type: 'metadata',
                title: `EXIF Report (${filename})`,
                source: 'tool-output',
                sourceLabel: 'Image Studio Privacy',
              });
              toast({
                variant: r.ok ? 'success' : 'warning',
                title: r.ok ? 'Metadata JSON added to Shelf' : 'Clipboard Full',
              });
            }}
            onExportZip={() => void handleExportZip()}
            onSaveToFolder={() => void handleSaveToFolder()}
            onInspectOutputInLens={a => void handleSendToLens(a)}
          />
        </aside>
      </div>

      {/* Dedicated Mobile Bottom Mode Dock + Slide-Up Inspector Bottom Sheet (< 1024px) */}
      <div className="lg:hidden fixed bottom-0 left-0 right-0 z-30 border-t border-n1-border bg-n1-surface px-2 py-2 pb-[calc(0.5rem+env(safe-area-inset-bottom,0px))]">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar snap-x">
          {STUDIO_MODES.map(m => {
            const active = snapshot.mode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  controller.setMode(m.id);
                  setMobileSheetOpen(true);
                }}
                className={`min-h-[44px] px-3 py-2 rounded-xl text-xs font-semibold shrink-0 cursor-pointer ${
                  active && mobileSheetOpen
                    ? 'bg-n1-accent text-n1-accent-fg'
                    : 'bg-n1-surface-raised border border-n1-border-subtle text-n1-text-primary'
                }`}
              >
                {m.shortLabel}
              </button>
            );
          })}
        </div>
      </div>

      {mobileSheetOpen && (
        <div
          ref={mobileSheetRef}
          role="dialog"
          aria-modal="true"
          aria-label="Mobile Image Studio Controls"
          tabIndex={-1}
          className="lg:hidden fixed inset-x-0 bottom-0 z-40 max-h-[78dvh] flex flex-col rounded-t-2xl border-t border-n1-border bg-n1-surface pb-[env(safe-area-inset-bottom,0px)] shadow-2xl outline-none"
        >
          <div className="flex items-center justify-between px-4 py-3 border-b border-n1-border-subtle">
            <span className="text-sm font-bold text-n1-text-primary">
              {STUDIO_MODES.find(m => m.id === snapshot.mode)?.label}
            </span>
            <Button size="sm" variant="ghost" onClick={() => setMobileSheetOpen(false)}>
              Done
            </Button>
          </div>
          <div className="p-4 overflow-y-auto flex-1">
            <StudioInspectors
              controller={controller}
              snapshot={snapshot}
              activeAsset={activeAsset}
              sampledColor={sampledColor}
              onAddColorToClipboard={(label, text) => {
                const r = clipboardStore.addTextItem({
                  text,
                  title: label,
                  source: 'tool-output',
                  sourceLabel: 'Image Studio',
                });
                toast({ variant: r.ok ? 'success' : 'warning', title: r.ok ? 'Saved to Clipboard' : 'Clipboard Full' });
              }}
              onAddMetadataToClipboard={(filename, jsonText) => {
                const r = clipboardStore.addTextItem({
                  text: jsonText,
                  type: 'metadata',
                  title: `EXIF (${filename})`,
                  source: 'tool-output',
                  sourceLabel: 'Image Studio',
                });
                toast({ variant: r.ok ? 'success' : 'warning', title: r.ok ? 'Added to Clipboard' : 'Clipboard Full' });
              }}
              onExportZip={() => void handleExportZip()}
              onSaveToFolder={() => void handleSaveToFolder()}
              onInspectOutputInLens={a => void handleSendToLens(a)}
            />
          </div>
        </div>
      )}
    </div>
  );
}
