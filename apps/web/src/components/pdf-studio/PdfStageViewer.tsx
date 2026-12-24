'use client';

import React, { useEffect, useRef, useState } from 'react';
import { getEffectivePageGeometry } from '../../lib/pdf-studio/processor';
import { renderPdfJsPageToBlob } from '../../lib/pdf-studio/renderer';
import type { N1PdfStudioController } from '../../lib/pdf-studio/studio-store';
import type {
  PdfAnnotationItem,
  PdfPagePlanItem,
  PdfSourceDocumentRecord,
  PdfStudioModeId,
} from '../../lib/pdf-studio/types';
import { Button } from '../ui/Button';

interface PdfStageViewerProps {
  controller: N1PdfStudioController;
  mode: PdfStudioModeId;
  pages: PdfPagePlanItem[];
  activePage: PdfPagePlanItem | null;
  documents: PdfSourceDocumentRecord[];
  annotations: PdfAnnotationItem[];
  drawModeActive: boolean;
  drawColor: string;
  drawStrokeWidth: number;
  onImportPdfClick: () => void;
}

export function PdfStageViewer({
  controller,
  mode,
  pages,
  activePage,
  documents,
  annotations,
  drawModeActive,
  drawColor,
  drawStrokeWidth,
  onImportPdfClick,
}: PdfStageViewerProps) {
  const [zoomMode, setZoomMode] = useState<'fit-page' | 'fit-width' | 'manual'>('fit-page');
  const [zoomScale, setZoomScale] = useState(1.15);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [pagePreviewUrl, setPagePreviewUrl] = useState<string | null>(null);
  const [rendering, setRendering] = useState(false);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [passwordInputs, setPasswordInputs] = useState<Record<string, string>>({});

  // Interactive freehand drawing stroke state on active stage overlay
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const [livePoints, setLivePoints] = useState<Array<[number, number]>>([]);
  const isDrawingRef = useRef(false);
  const isPanningRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);

  const lockedDoc = documents.find(d => d.requiresPassword);
  const activeIdx = activePage ? pages.findIndex(p => p.id === activePage.id) : -1;

  // Render active page cleanly with AbortController cancellation & URL revocation
  useEffect(() => {
    if (!activePage || activePage.kind === 'blank' || !activePage.sourceDocId) {
      setPagePreviewUrl(prev => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
      setRenderError(null);
      return;
    }

    const proxy = controller.getPdfJsProxy(activePage.sourceDocId);
    if (!proxy) {
      setRenderError('PDF preview proxy unavailable. Re-import document or unlock with password.');
      return;
    }

    const ac = new AbortController();
    let mounted = true;
    setRendering(true);
    setRenderError(null);

    const effectiveScale = zoomMode === 'fit-page' ? 1.4 : zoomMode === 'fit-width' ? 1.75 : Math.max(0.5, Math.min(2.6, zoomScale));

    renderPdfJsPageToBlob({
      pdfJsDoc: proxy,
      pageNumber: activePage.sourcePageNumber,
      scale: effectiveScale,
      addedRotationDeg: activePage.addedRotationDeg,
      outputMime: 'image/png',
      signal: ac.signal,
    })
      .then(res => {
        if (!mounted || ac.signal.aborted) return;
        const url = URL.createObjectURL(res.blob);
        setPagePreviewUrl(prev => {
          if (prev) URL.revokeObjectURL(prev);
          return url;
        });
        setRendering(false);
      })
      .catch(err => {
        if (!mounted || ac.signal.aborted) return;
        setRendering(false);
        setRenderError(err instanceof Error ? err.message : 'Unable to render PDF page.');
      });

    return () => {
      mounted = false;
      ac.abort();
    };
  }, [
    controller,
    activePage,
    zoomMode,
    zoomScale,
  ]);

  // Cleanup preview object URL on unmount
  useEffect(() => {
    return () => {
      setPagePreviewUrl(prev => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
    };
  }, []);

  if (lockedDoc && pages.length === 0) {
    const pw = passwordInputs[lockedDoc.id] || '';
    return (
      <div className="rounded-2xl border border-n1-warning-border bg-n1-surface p-6 sm:p-8 flex flex-col items-center justify-center text-center min-h-[380px] gap-4">
        <div className="space-y-1.5 max-w-md">
          <h2 className="text-base font-bold text-n1-text-primary">
            Encrypted PDF Detected: {lockedDoc.name}
          </h2>
          <p className="text-xs text-n1-text-muted leading-relaxed">
            N1 never bypasses encryption with unsafe flags. Enter the document password to unlock viewing, page rasterization, and text extraction locally via Mozilla PDF.js.
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2 w-full max-w-sm">
          <input
            type="password"
            value={pw}
            placeholder="Enter PDF user password"
            aria-label="PDF document password"
            onChange={e => setPasswordInputs(p => ({ ...p, [lockedDoc.id]: e.target.value }))}
            className="flex-1 min-w-[180px] min-h-[42px] px-3 rounded-xl border border-n1-border bg-n1-surface-raised text-sm text-n1-text-primary"
          />
          <Button
            variant="primary"
            onClick={() => void controller.unlockEncryptedPdfForViewer(lockedDoc.id, pw)}
          >
            Unlock Locally
          </Button>
        </div>
      </div>
    );
  }

  if (!activePage) {
    return (
      <div className="rounded-2xl border border-dashed border-n1-border bg-n1-surface/70 p-6 sm:p-10 flex flex-col items-center justify-center text-center min-h-[380px] lg:min-h-[520px] gap-4">
        <div className="space-y-2 max-w-md">
          <span className="inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-mono bg-n1-accent-soft text-n1-accent-text border border-n1-accent-border">
            100% BROWSER-LOCAL PDF STUDIO
          </span>
          <h2 className="text-lg font-display font-bold text-n1-text-primary">
            Drop or Import PDFs to Edit, Organize, Convert & Inspect
          </h2>
          <p className="text-xs text-n1-text-secondary leading-relaxed">
            Merge files, reorder or rotate pages, extract embedded text or high-DPI images, apply lossless/raster optimization, add visual annotations & signatures, and strip metadata locally.
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2.5">
          <Button variant="primary" onClick={onImportPdfClick}>
            Import PDF Files
          </Button>
          <Button variant="secondary" onClick={() => controller.setMode('images-to-pdf')}>
            Images → PDF Mode
          </Button>
        </div>
      </div>
    );
  }

  const pageGeom = getEffectivePageGeometry(activePage);
  const effWidth = pageGeom.widthPt;
  const effHeight = pageGeom.heightPt;

  const pageAnnotations = annotations.filter(
    a => a.targetPageId === 'all' || a.targetPageId === activePage.id
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (drawModeActive && mode === 'annotate' && overlayRef.current) {
      const rect = overlayRef.current.getBoundingClientRect();
      const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
      isDrawingRef.current = true;
      setLivePoints([[nx, ny]]);
      overlayRef.current.setPointerCapture(e.pointerId);
      return;
    }
    if (zoomMode === 'manual' && zoomScale > 1.05) {
      isPanningRef.current = {
        startX: e.clientX,
        startY: e.clientY,
        origX: pan.x,
        origY: pan.y,
      };
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isDrawingRef.current && overlayRef.current) {
      const rect = overlayRef.current.getBoundingClientRect();
      const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
      setLivePoints(prev => [...prev, [nx, ny]]);
      return;
    }
    if (isPanningRef.current) {
      const dx = e.clientX - isPanningRef.current.startX;
      const dy = e.clientY - isPanningRef.current.startY;
      setPan({ x: isPanningRef.current.origX + dx, y: isPanningRef.current.origY + dy });
    }
  };

  const handlePointerUp = () => {
    if (isDrawingRef.current && livePoints.length >= 2) {
      let minX = 1,
        minY = 1,
        maxX = 0,
        maxY = 0;
      for (const [px, py] of livePoints) {
        if (px < minX) minX = px;
        if (py < minY) minY = py;
        if (px > maxX) maxX = px;
        if (py > maxY) maxY = py;
      }
      const w = Math.max(0.02, maxX - minX);
      const h = Math.max(0.02, maxY - minY);
      const localPts = livePoints.map(([px, py]) => [
        (px - minX) / w,
        (py - minY) / h,
      ] as [number, number]);

      controller.addAnnotation({
        targetPageId: activePage.id,
        kind: 'drawing',
        x: minX,
        y: minY,
        width: w,
        height: h,
        colorHex: drawColor,
        opacity: 0.92,
        strokeWidthPt: drawStrokeWidth,
        points: localPts,
      });
    }
    isDrawingRef.current = false;
    isPanningRef.current = null;
    setLivePoints([]);
  };

  return (
    <div className="flex flex-col gap-2.5">
      {/* Compact Document Viewer Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2 p-2 rounded-xl border border-n1-border bg-n1-surface">
        <div className="flex items-center gap-1">
          <Button
            size="sm"
            variant="ghost"
            disabled={activeIdx <= 0}
            aria-label="Previous page"
            onClick={() => activeIdx > 0 && controller.setActivePage(pages[activeIdx - 1]!.id)}
          >
            ← Prev
          </Button>
          <span className="px-2 text-xs font-mono text-n1-text-primary">
            Page {activeIdx + 1} / {pages.length}
          </span>
          <Button
            size="sm"
            variant="ghost"
            disabled={activeIdx < 0 || activeIdx >= pages.length - 1}
            aria-label="Next page"
            onClick={() =>
              activeIdx >= 0 &&
              activeIdx < pages.length - 1 &&
              controller.setActivePage(pages[activeIdx + 1]!.id)
            }
          >
            Next →
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-1">
          <Button
            size="sm"
            variant={zoomMode === 'fit-page' ? 'primary' : 'ghost'}
            onClick={() => {
              setZoomMode('fit-page');
              setPan({ x: 0, y: 0 });
            }}
          >
            Fit Page
          </Button>
          <Button
            size="sm"
            variant={zoomMode === 'fit-width' ? 'primary' : 'ghost'}
            onClick={() => {
              setZoomMode('fit-width');
              setPan({ x: 0, y: 0 });
            }}
          >
            Fit Width
          </Button>
          <Button
            size="sm"
            variant="ghost"
            aria-label="Zoom out document"
            onClick={() => {
              setZoomMode('manual');
              setZoomScale(z => Math.max(0.5, Number((z - 0.25).toFixed(2))));
            }}
          >
            −
          </Button>
          <span className="text-[11px] font-mono text-n1-text-secondary px-1">
            {zoomMode === 'fit-page' ? 'Fit' : zoomMode === 'fit-width' ? 'Wide' : `${Math.round(zoomScale * 100)}%`}
          </span>
          <Button
            size="sm"
            variant="ghost"
            aria-label="Zoom in document"
            onClick={() => {
              setZoomMode('manual');
              setZoomScale(z => Math.min(2.5, Number((z + 0.25).toFixed(2))));
            }}
          >
            +
          </Button>
        </div>
      </div>

      {/* Document Viewport Stage (Neutral surface — zero decorative WebGL behind documents) */}
      <div className="relative rounded-2xl border border-n1-border bg-n1-surface-recessed overflow-auto min-h-[360px] lg:min-h-[520px] max-h-[68vh] flex items-center justify-center p-4">
        {rendering && (
          <span className="absolute top-3 left-3 z-20 px-2.5 py-1 rounded-md text-[11px] font-mono bg-n1-surface/90 border border-n1-border text-n1-text-secondary">
            Rendering page...
          </span>
        )}
        {renderError && (
          <div className="p-3 rounded-xl bg-n1-danger-soft border border-n1-danger-border text-xs text-n1-danger-text max-w-md text-center">
            {renderError}
          </div>
        )}

        {!renderError && (
          <div
            ref={overlayRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            style={{
              aspectRatio: `${effWidth} / ${effHeight}`,
              width: zoomMode === 'fit-width' ? '100%' : zoomMode === 'manual' ? `${Math.round(zoomScale * 65)}%` : 'auto',
              maxWidth: zoomMode === 'fit-page' ? '100%' : undefined,
              maxHeight: zoomMode === 'fit-page' ? '60vh' : undefined,
              transform: `translate(${pan.x}px, ${pan.y}px)`,
              touchAction: drawModeActive ? 'none' : 'pan-x pan-y',
            }}
            className={`relative bg-white shadow-n1-md border border-slate-300 overflow-hidden select-none ${
              drawModeActive ? 'cursor-crosshair' : ''
            }`}
          >
            {activePage.kind === 'blank' ? (
              <div className="w-full h-full flex items-center justify-center text-xs font-mono text-slate-400">
                Blank Page ({Math.round(effWidth)}×{Math.round(effHeight)} pt)
              </div>
            ) : pagePreviewUrl ? (
              <img
                src={pagePreviewUrl}
                alt={`Rendered page ${activeIdx + 1} preview`}
                className="w-full h-full object-contain pointer-events-none"
                draggable={false}
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center text-xs font-mono text-slate-500">
                Loading page preview...
              </div>
            )}

            {/* Non-destructive live preview of staged annotations on this page */}
            {pageAnnotations.map(ann => (
              <div
                key={ann.id}
                style={{
                  left: `${ann.x * 100}%`,
                  top: `${ann.y * 100}%`,
                  width: `${ann.width * 100}%`,
                  height: `${ann.height * 100}%`,
                  opacity: ann.opacity,
                  borderColor: ann.kind === 'rect' ? ann.colorHex : undefined,
                  borderWidth: ann.kind === 'rect' ? Math.max(1, ann.strokeWidthPt ?? 2) : undefined,
                  borderStyle: ann.kind === 'rect' ? 'solid' : undefined,
                  backgroundColor: ann.kind === 'highlight' ? ann.colorHex : 'transparent',
                  color: ann.colorHex,
                }}
                className="absolute pointer-events-none overflow-hidden"
              >
                {ann.kind === 'text' && (
                  <span
                    style={{ fontSize: `${Math.max(10, ann.fontSizePt ?? 14)}px` }}
                    className="font-sans leading-tight whitespace-pre-wrap block"
                  >
                    {ann.text}
                  </span>
                )}
                {ann.kind === 'signature' && ann.signatureImageDataUrl && (
                  <img
                    src={ann.signatureImageDataUrl}
                    alt="Visual signature preview"
                    className="w-full h-full object-contain"
                  />
                )}
                {ann.kind === 'signature' && !ann.signatureImageDataUrl && ann.text && (
                  <span className="italic font-serif text-lg block">{ann.text}</span>
                )}
                {ann.kind === 'drawing' && ann.points && ann.points.length >= 2 && (
                  <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="w-full h-full">
                    <polyline
                      fill="none"
                      stroke={ann.colorHex}
                      strokeWidth={Math.max(2, (ann.strokeWidthPt ?? 2) * 2)}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      points={ann.points.map(([px, py]) => `${px * 100},${py * 100}`).join(' ')}
                    />
                  </svg>
                )}
              </div>
            ))}

            {livePoints.length >= 2 && (
              <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 w-full h-full pointer-events-none">
                <polyline
                  fill="none"
                  stroke={drawColor}
                  strokeWidth={1.5}
                  strokeLinecap="round"
                  points={livePoints.map(([px, py]) => `${px * 100},${py * 100}`).join(' ')}
                />
              </svg>
            )}
          </div>
        )}
      </div>

      {/* Actual Page Dimensions & Orientation Status */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl border border-n1-border bg-n1-surface text-[11px] font-mono text-n1-text-secondary">
        <span>
          Source: <strong className="text-n1-text-primary">{activePage.sourceName}</strong>
          {activePage.kind === 'source-page' ? ` (orig p.${activePage.sourcePageNumber})` : ''}
        </span>
        <span>
          Size: <strong className="text-n1-accent-text">{Math.round(effWidth)}×{Math.round(effHeight)} pt</strong> ·{' '}
          {pageGeom.orientation === 'landscape' ? 'Landscape' : 'Portrait'} · Rot {pageGeom.totalRotationDeg}°
          {activePage.addedRotationDeg !== 0 ? ` (+${activePage.addedRotationDeg}° pending)` : ''}
        </span>
      </div>
    </div>
  );
}
