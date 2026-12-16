'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '../ui/Button';
import {
  decodeStudioSourceToBitmap,
  releaseWorkingCanvas,
  renderRecipeToWorkingCanvas,
} from '../../lib/image-studio/render-pipeline';
import { rgbToHex, rgbToHslString } from '../../lib/image-studio/color-palette';
import type {
  EditRecipe,
  ImageAsset,
  RedactionRegion,
  StudioModeId,
} from '../../lib/image-studio/types';

export type ComparisonViewMode = 'edited' | 'split' | 'side-by-side' | 'original';

interface StudioStageCanvasProps {
  asset: ImageAsset | null;
  rawFile: File | null;
  watermarkBlob: Blob | null;
  recipe: EditRecipe;
  mode: StudioModeId;
  applyExperimentalAae: boolean;
  onUpdateRecipe: (updater: (prev: EditRecipe) => EditRecipe) => void;
  onSampleColor: (sample: { hex: string; rgb: string; hsl: string; a: number }) => void;
}

export function StudioStageCanvas({
  asset,
  rawFile,
  watermarkBlob,
  recipe,
  mode,
  applyExperimentalAae,
  onUpdateRecipe,
  onSampleColor,
}: StudioStageCanvasProps) {
  const [compareMode, setCompareMode] = useState<ComparisonViewMode>('edited');
  const [splitPct, setSplitPct] = useState(50);
  const [zoom, setZoom] = useState<number | 'fit'>('fit');
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [showGrid, setShowGrid] = useState(true);
  const [eyedropperActive, setEyedropperActive] = useState(false);
  const [previewInfo, setPreviewInfo] = useState<{
    origUrl: string | null;
    editUrl: string | null;
    dims: { width: number; height: number } | null;
    rendering: boolean;
    error: string | null;
  }>({
    origUrl: null,
    editUrl: null,
    dims: null,
    rendering: false,
    error: null,
  });

  const stageRef = useRef<HTMLDivElement>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const generationRef = useRef(0);
  const draggingSplitRef = useRef(false);
  const draggingPanRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);
  const activePinchRef = useRef<{ dist: number; startZoom: number } | null>(null);

  // Decode bounded source proxy & apply live non-destructive recipe with stale generation guard
  useEffect(() => {
    let cancelled = false;
    const gen = ++generationRef.current;

    if (!asset || !rawFile || asset.detectedFormat === 'aae' || asset.detectedFormat === 'unknown') {
      setPreviewInfo(prev => {
        if (prev.origUrl) URL.revokeObjectURL(prev.origUrl);
        if (prev.editUrl) URL.revokeObjectURL(prev.editUrl);
        return { origUrl: null, editUrl: null, dims: null, rendering: false, error: null };
      });
      return;
    }

    setPreviewInfo(prev => ({ ...prev, rendering: true, error: null }));

    const timer = setTimeout(async () => {
      try {
        const decoded = await decodeStudioSourceToBitmap({
          blob: rawFile,
          format: asset.detectedFormat as Exclude<ImageAsset['detectedFormat'], 'aae' | 'unknown'>,
        });

        let wmBitmap: ImageBitmap | null = null;
        if (recipe.watermark.enabled && recipe.watermark.kind === 'image' && watermarkBlob) {
          wmBitmap = await createImageBitmap(watermarkBlob).catch(() => null);
        }

        if (cancelled || gen !== generationRef.current) {
          decoded.bitmap.close();
          wmBitmap?.close();
          return;
        }

        // Bounded original preview URL (max 1400px so huge 12-50 MP inputs render smoothly)
        const origScale = Math.min(1, 1200 / Math.max(decoded.width, decoded.height));
        const origW = Math.max(1, Math.round(decoded.width * origScale));
        const origH = Math.max(1, Math.round(decoded.height * origScale));
        const origCanvas = document.createElement('canvas');
        origCanvas.width = origW;
        origCanvas.height = origH;
        const origCtx = origCanvas.getContext('2d');
        origCtx?.drawImage(decoded.bitmap, 0, 0, origW, origH);
        const origBlob = await new Promise<Blob | null>(r => origCanvas.toBlob(b => r(b), 'image/png'));
        origCanvas.width = 0;
        origCanvas.height = 0;

        const rendered = await renderRecipeToWorkingCanvas({
          bitmap: decoded.bitmap,
          sourceWidth: decoded.width,
          sourceHeight: decoded.height,
          recipe,
          aaeData: asset.aaeData,
          applyExperimentalAae,
          previewMaxEdge: 1200,
          watermarkBitmap: wmBitmap,
        });

        decoded.bitmap.close();
        wmBitmap?.close();

        if (cancelled || gen !== generationRef.current) {
          releaseWorkingCanvas(rendered.canvas);
          return;
        }

        // Cache preview canvas for eyedropper sampling
        const hitCanvas = document.createElement('canvas');
        hitCanvas.width = rendered.outputDimensions.width;
        hitCanvas.height = rendered.outputDimensions.height;
        const hCtx = hitCanvas.getContext('2d', { willReadFrequently: true });
        if (hCtx) {
          hCtx.drawImage(rendered.canvas as CanvasImageSource, 0, 0);
        }
        previewCanvasRef.current = hitCanvas;

        const editBlob =
          'convertToBlob' in rendered.canvas && typeof rendered.canvas.convertToBlob === 'function'
            ? await rendered.canvas.convertToBlob({ type: 'image/png' })
            : await new Promise<Blob | null>(r => (rendered.canvas as HTMLCanvasElement).toBlob(b => r(b), 'image/png'));

        releaseWorkingCanvas(rendered.canvas);

        if (cancelled || gen !== generationRef.current || !editBlob) return;

        const nextOrigUrl = origBlob ? URL.createObjectURL(origBlob) : null;
        const nextEditUrl = URL.createObjectURL(editBlob);

        setPreviewInfo(prev => {
          if (prev.origUrl) URL.revokeObjectURL(prev.origUrl);
          if (prev.editUrl) URL.revokeObjectURL(prev.editUrl);
          return {
            origUrl: nextOrigUrl,
            editUrl: nextEditUrl,
            dims: rendered.outputDimensions,
            rendering: false,
            error: null,
          };
        });
      } catch (err) {
        if (cancelled || gen !== generationRef.current) return;
        setPreviewInfo(prev => ({
          ...prev,
          rendering: false,
          error: err instanceof Error ? err.message : 'Unable to render preview.',
        }));
      }
    }, 65);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [asset, rawFile, watermarkBlob, recipe, applyExperimentalAae]);

  useEffect(() => {
    return () => {
      setPreviewInfo(prev => {
        if (prev.origUrl) URL.revokeObjectURL(prev.origUrl);
        if (prev.editUrl) URL.revokeObjectURL(prev.editUrl);
        return { origUrl: null, editUrl: null, dims: null, rendering: false, error: null };
      });
    };
  }, []);

  const handleStagePointerClick = useCallback(
    (e: React.MouseEvent<HTMLImageElement>) => {
      if (!eyedropperActive || !previewCanvasRef.current) return;
      const rect = e.currentTarget.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const rx = (e.clientX - rect.left) / rect.width;
      const ry = (e.clientY - rect.top) / rect.height;
      const canvas = previewCanvasRef.current;
      const px = Math.max(0, Math.min(canvas.width - 1, Math.floor(rx * canvas.width)));
      const py = Math.max(0, Math.min(canvas.height - 1, Math.floor(ry * canvas.height)));
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;
      const d = ctx.getImageData(px, py, 1, 1).data;
      const r = d[0] ?? 0;
      const g = d[1] ?? 0;
      const b = d[2] ?? 0;
      const a = d[3] ?? 255;
      onSampleColor({
        hex: rgbToHex(r, g, b),
        rgb: `rgb(${r}, ${g}, ${b})`,
        hsl: rgbToHslString(r, g, b),
        a,
      });
    },
    [eyedropperActive, onSampleColor]
  );

  const handlePointerMoveStage = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (draggingSplitRef.current && stageRef.current) {
      const rect = stageRef.current.getBoundingClientRect();
      if (rect.width > 0) {
        const next = Math.max(5, Math.min(95, ((e.clientX - rect.left) / rect.width) * 100));
        setSplitPct(Math.round(next));
      }
      return;
    }
    if (draggingPanRef.current) {
      setPan({
        x: draggingPanRef.current.origX + (e.clientX - draggingPanRef.current.startX),
        y: draggingPanRef.current.origY + (e.clientY - draggingPanRef.current.startY),
      });
    }
  }, []);

  const handlePointerUpStage = useCallback(() => {
    draggingSplitRef.current = false;
    draggingPanRef.current = null;
  }, []);

  const handleTouchMoveStage = useCallback((e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2) {
      const t1 = e.touches[0]!;
      const t2 = e.touches[1]!;
      const dist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
      if (!activePinchRef.current) {
        activePinchRef.current = { dist, startZoom: zoom === 'fit' ? 1 : zoom };
      } else if (activePinchRef.current.dist > 10) {
        const ratio = dist / activePinchRef.current.dist;
        setZoom(Math.max(0.25, Math.min(4, Number((activePinchRef.current.startZoom * ratio).toFixed(2)))));
      }
    }
  }, [zoom]);

  const handleTouchEndStage = useCallback(() => {
    activePinchRef.current = null;
  }, []);

  const nudgeCropRect = (dx: number, dy: number) => {
    onUpdateRecipe(prev => ({
      ...prev,
      crop: {
        ...prev.crop,
        enabled: true,
        x: Math.max(0, Math.min(1 - prev.crop.width, Number((prev.crop.x + dx).toFixed(3)))),
        y: Math.max(0, Math.min(1 - prev.crop.height, Number((prev.crop.y + dy).toFixed(3)))),
      },
    }));
  };

  const addQuickRedaction = () => {
    const newReg: RedactionRegion = {
      id: `red_${Date.now().toString(36)}`,
      x: 0.25,
      y: 0.35,
      width: 0.4,
      height: 0.16,
      mode: 'solid',
      color: '#000000',
    };
    onUpdateRecipe(prev => ({
      ...prev,
      redaction: {
        enabled: true,
        regions: [...prev.redaction.regions, newReg],
      },
      metadataPolicy: {
        ...prev.metadataPolicy,
        mode: 'strip-all',
        stripGps: true,
        stripEmbeddedThumbnail: true,
        flattenedPrivacyLock: true,
      },
    }));
  };

  const numericScale = zoom === 'fit' ? 1 : zoom;

  if (!asset) {
    return (
      <div className="h-full min-h-[340px] flex flex-col items-center justify-center p-8 rounded-2xl border border-dashed border-n1-border bg-n1-surface-recessed text-center space-y-3">
        <div className="w-12 h-12 rounded-2xl bg-n1-accent-soft border border-n1-accent-border flex items-center justify-center text-n1-accent-text font-mono text-lg">
          IMG
        </div>
        <h2 className="text-base font-bold text-n1-text-primary">
          Import images or folders to start editing
        </h2>
        <p className="text-xs text-n1-text-secondary max-w-md leading-relaxed">
          Supports JPG, PNG, WebP, Apple HEIC/HEIF + companion .AAE sidecars, AVIF, TIFF, BMP, GIF, ICO, and sandboxed SVG. All pixels process strictly inside your browser.
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full gap-2.5">
      {/* Compact Canvas Viewport Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl border border-n1-border bg-n1-surface">
        <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Comparison view mode">
          {(
            [
              { id: 'edited', label: 'Edited' },
              { id: 'split', label: 'Split' },
              { id: 'side-by-side', label: '2-Up' },
              { id: 'original', label: 'Original' },
            ] as const
          ).map(btn => (
            <button
              key={btn.id}
              type="button"
              onClick={() => setCompareMode(btn.id)}
              aria-pressed={compareMode === btn.id}
              className={`min-h-[36px] px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors focus-ring cursor-pointer ${
                compareMode === btn.id
                  ? 'bg-n1-accent text-n1-accent-fg'
                  : 'bg-n1-surface-raised text-n1-text-secondary hover:text-n1-text-primary border border-n1-border-subtle'
              }`}
            >
              {btn.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setEyedropperActive(v => !v)}
            aria-pressed={eyedropperActive}
            className={`min-h-[36px] px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors focus-ring cursor-pointer ${
              eyedropperActive
                ? 'bg-n1-tools-soft border-n1-tools-border text-n1-tools'
                : 'bg-n1-surface-raised border-n1-border-subtle text-n1-text-secondary hover:text-n1-text-primary'
            }`}
            title="Pick pixel color from canvas"
          >
            {eyedropperActive ? 'Eyedropper ON' : 'Pick Color'}
          </button>

          <button
            type="button"
            onClick={() => setShowGrid(v => !v)}
            aria-pressed={showGrid}
            className="min-h-[36px] px-2.5 py-1 rounded-lg text-xs font-medium bg-n1-surface-raised border border-n1-border-subtle text-n1-text-secondary hover:text-n1-text-primary focus-ring cursor-pointer"
          >
            Grid {showGrid ? 'On' : 'Off'}
          </button>

          <div className="inline-flex items-center rounded-lg border border-n1-border-subtle bg-n1-surface-raised overflow-hidden">
            <button
              type="button"
              onClick={() => setZoom(z => Math.max(0.25, Number(((z === 'fit' ? 1 : z) - 0.25).toFixed(2))))}
              aria-label="Zoom out"
              className="min-w-[34px] min-h-[36px] text-xs font-mono text-n1-text-primary hover:bg-n1-surface-hover focus-ring cursor-pointer"
            >
              −
            </button>
            <button
              type="button"
              onClick={() => {
                setZoom(z => (z === 'fit' ? 1 : 'fit'));
                setPan({ x: 0, y: 0 });
              }}
              className="px-2 min-h-[36px] text-[11px] font-mono text-n1-text-secondary hover:text-n1-text-primary focus-ring cursor-pointer"
              title="Toggle Fit / 100% Actual Pixels"
            >
              {zoom === 'fit' ? 'Fit' : `${Math.round(zoom * 100)}%`}
            </button>
            <button
              type="button"
              onClick={() => setZoom(z => Math.min(4, Number(((z === 'fit' ? 1 : z) + 0.25).toFixed(2))))}
              aria-label="Zoom in"
              className="min-w-[34px] min-h-[36px] text-xs font-mono text-n1-text-primary hover:bg-n1-surface-hover focus-ring cursor-pointer"
            >
              +
            </button>
          </div>

          {(zoom !== 'fit' || pan.x !== 0 || pan.y !== 0) && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setZoom('fit');
                setPan({ x: 0, y: 0 });
              }}
            >
              Reset View
            </Button>
          )}
        </div>
      </div>

      {/* Main Interactive Viewport */}
      <div
        ref={stageRef}
        onPointerMove={handlePointerMoveStage}
        onPointerUp={handlePointerUpStage}
        onPointerLeave={handlePointerUpStage}
        onTouchMove={handleTouchMoveStage}
        onTouchEnd={handleTouchEndStage}
        className="relative flex-1 min-h-[290px] sm:min-h-[390px] max-h-[62vh] rounded-2xl border border-n1-border overflow-hidden flex items-center justify-center select-none"
        style={
          showGrid
            ? {
                backgroundColor: 'var(--color-surface-recessed)',
                backgroundImage:
                  'linear-gradient(45deg, rgba(128,128,128,0.12) 25%, transparent 25%), linear-gradient(-45deg, rgba(128,128,128,0.12) 25%, transparent 25%), linear-gradient(45deg, transparent 75%, rgba(128,128,128,0.12) 75%), linear-gradient(-45deg, transparent 75%, rgba(128,128,128,0.12) 75%)',
                backgroundSize: '20px 20px',
                backgroundPosition: '0 0, 0 10px, 10px -10px, -10px 0px',
              }
            : { backgroundColor: 'var(--color-surface-recessed)' }
        }
      >
        {previewInfo.rendering && (
          <span className="absolute top-3 left-3 z-20 px-2.5 py-1 rounded-full bg-n1-surface/90 border border-n1-border text-[11px] font-mono text-n1-accent-text">
            Rendering preview...
          </span>
        )}

        {previewInfo.error && (
          <div role="alert" className="p-4 rounded-xl bg-n1-danger-soft border border-n1-danger-border text-xs text-n1-danger-text max-w-md mx-auto">
            {previewInfo.error}
          </div>
        )}

        {!previewInfo.error && asset.detectedFormat === 'aae' && (
          <div className="p-6 text-center max-w-md space-y-2">
            <p className="text-sm font-semibold text-n1-warning-text">
              Apple .AAE Sidecar Selected ({asset.name})
            </p>
            <p className="text-xs text-n1-text-secondary leading-relaxed">
              AAE files contain Apple Photos adjustment metadata only and zero pixel data. Import or pair its matching .HEIC or .JPG original image in the queue to convert or edit.
            </p>
          </div>
        )}

        {!previewInfo.error && compareMode === 'side-by-side' && previewInfo.origUrl && previewInfo.editUrl && (
          <div className="grid grid-cols-2 gap-3 w-full h-full p-3 items-center">
            <div className="flex flex-col items-center justify-center h-full gap-1.5 overflow-hidden">
              <span className="text-[10px] font-mono uppercase tracking-wider text-n1-text-muted">Original</span>
              <img
                src={previewInfo.origUrl}
                alt={`Original preview of ${asset.name}`}
                className="max-w-full max-h-[48vh] object-contain rounded-lg border border-n1-border-subtle"
                style={{
                  transform: `translate(${pan.x}px, ${pan.y}px) scale(${numericScale})`,
                }}
              />
            </div>
            <div className="flex flex-col items-center justify-center h-full gap-1.5 overflow-hidden">
              <span className="text-[10px] font-mono uppercase tracking-wider text-n1-accent-text">Edited Preview</span>
              <img
                src={previewInfo.editUrl}
                alt={`Edited preview of ${asset.name}`}
                onClick={handleStagePointerClick}
                className={`max-w-full max-h-[48vh] object-contain rounded-lg border border-n1-accent-border ${
                  eyedropperActive ? 'cursor-crosshair' : ''
                }`}
                style={{
                  transform: `translate(${pan.x}px, ${pan.y}px) scale(${numericScale})`,
                }}
              />
            </div>
          </div>
        )}

        {!previewInfo.error && compareMode !== 'side-by-side' && (previewInfo.editUrl || previewInfo.origUrl) && (
          <div
            onPointerDown={e => {
              if (eyedropperActive || zoom === 'fit') return;
              draggingPanRef.current = {
                startX: e.clientX,
                startY: e.clientY,
                origX: pan.x,
                origY: pan.y,
              };
            }}
            className="relative flex items-center justify-center max-w-full max-h-full p-4"
            style={{
              transform: `translate(${pan.x}px, ${pan.y}px) scale(${numericScale})`,
              touchAction: zoom !== 'fit' ? 'none' : 'pan-y',
            }}
          >
            {/* Main active image */}
            <img
              src={compareMode === 'original' ? (previewInfo.origUrl ?? previewInfo.editUrl!) : (previewInfo.editUrl ?? previewInfo.origUrl!)}
              alt={`${compareMode === 'original' ? 'Original' : 'Edited'} stage preview of ${asset.name}`}
              onClick={handleStagePointerClick}
              className={`max-w-full max-h-[54vh] object-contain rounded-md shadow-n1-sm ${
                eyedropperActive ? 'cursor-crosshair' : zoom !== 'fit' ? 'cursor-grab' : ''
              }`}
            />

            {/* Split overlay original layer */}
            {compareMode === 'split' && previewInfo.origUrl && (
              <div
                className="absolute inset-4 overflow-hidden pointer-events-none flex items-center justify-center"
                style={{ clipPath: `inset(0 ${100 - splitPct}% 0 0)` }}
              >
                <img
                  src={previewInfo.origUrl}
                  alt={`Original comparison slice of ${asset.name}`}
                  className="max-w-full max-h-[54vh] object-contain"
                />
              </div>
            )}

            {/* Crop interactive guide overlay when in crop mode */}
            {mode === 'crop' && recipe.crop.enabled && compareMode === 'edited' && (
              <div
                aria-label="Active crop boundary preview"
                className="absolute border-2 border-dashed border-n1-accent pointer-events-none rounded-sm shadow-[0_0_0_9999px_rgba(0,0,0,0.28)]"
                style={{
                  left: `calc(16px + ${recipe.crop.x * 100}% * 0.9)`,
                  top: `calc(16px + ${recipe.crop.y * 100}% * 0.9)`,
                  width: `${Math.max(5, recipe.crop.width * 90)}%`,
                  height: `${Math.max(5, recipe.crop.height * 90)}%`,
                }}
              />
            )}
          </div>
        )}

        {/* Draggable Split Divider Handle */}
        {compareMode === 'split' && previewInfo.origUrl && previewInfo.editUrl && (
          <>
            <div
              className="absolute top-0 bottom-0 w-0.5 bg-white shadow-[0_0_6px_rgba(0,0,0,0.8)] z-20 pointer-events-none"
              style={{ left: `${splitPct}%` }}
            />
            <button
              type="button"
              aria-label="Drag or use left and right arrows to adjust before/after divider"
              role="slider"
              aria-valuemin={5}
              aria-valuemax={95}
              aria-valuenow={splitPct}
              onPointerDown={e => {
                e.stopPropagation();
                draggingSplitRef.current = true;
              }}
              onKeyDown={e => {
                if (e.key === 'ArrowLeft') setSplitPct(p => Math.max(5, p - 4));
                if (e.key === 'ArrowRight') setSplitPct(p => Math.min(95, p + 4));
              }}
              style={{ left: `${splitPct}%` }}
              className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 z-30 min-w-[40px] min-h-[40px] rounded-full bg-n1-accent text-n1-accent-fg shadow-n1-md border-2 border-white flex items-center justify-center text-xs font-mono focus-ring cursor-ew-resize"
            >
              ↔
            </button>
            <div className="sr-only">Split position {splitPct}%</div>
          </>
        )}
      </div>

      {/* Contextual Keyboard Accessibility Bar for Crop / Redact + Actual Verified Telemetry Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl border border-n1-border bg-n1-surface text-xs">
        <div className="flex flex-wrap items-center gap-3 text-n1-text-secondary font-mono">
          <span>
            Source:{' '}
            <strong className="text-n1-text-primary">
              {asset.detectedFormat.toUpperCase()}
              {asset.dimensions ? ` ${asset.dimensions.width}×${asset.dimensions.height}` : ''}
            </strong>{' '}
            ({(asset.fileSize / 1024).toFixed(1)} KB)
          </span>
          {previewInfo.dims && (
            <span>
              Stage Preview: <strong className="text-n1-accent-text">{previewInfo.dims.width}×{previewInfo.dims.height}</strong>
            </span>
          )}
          {asset.output && (
            <span className="text-n1-success-text">
              Final Exported: {asset.output.outputFormat.toUpperCase()} {asset.output.outputDimensions.width}×{asset.output.outputDimensions.height} · {(asset.output.outputBytes / 1024).toFixed(1)} KB ({asset.output.percentSaved >= 0 ? `-${asset.output.percentSaved}%` : `+${Math.abs(asset.output.percentSaved)}%`} · {asset.output.processingMs} ms)
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {mode === 'crop' && (
            <>
              <Button size="sm" variant="ghost" onClick={() => nudgeCropRect(-0.02, 0)} aria-label="Nudge crop left">←</Button>
              <Button size="sm" variant="ghost" onClick={() => nudgeCropRect(0.02, 0)} aria-label="Nudge crop right">→</Button>
              <Button size="sm" variant="ghost" onClick={() => nudgeCropRect(0, -0.02)} aria-label="Nudge crop up">↑</Button>
              <Button size="sm" variant="ghost" onClick={() => nudgeCropRect(0, 0.02)} aria-label="Nudge crop down">↓</Button>
            </>
          )}
          {mode === 'privacy' && (
            <Button size="sm" variant="secondary" onClick={addQuickRedaction}>
              + Add Solid Mask
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
