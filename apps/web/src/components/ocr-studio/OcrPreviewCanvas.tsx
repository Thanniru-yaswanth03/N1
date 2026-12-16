'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Button } from '../ui/Button';
import { clampCropRect } from '../../lib/ocr-studio/preprocessing';
import type { OcrCropRect, OcrPageResult } from '../../lib/ocr-studio/types';

export interface OcrPreviewCanvasProps {
  filename: string;
  previewBlob: Blob | null;
  processedBlob: Blob | null;
  cropNorm: OcrCropRect | null;
  onChangeCrop: (crop: OcrCropRect | null) => void;
  pageResult: OcrPageResult | null;
  pageNumbers: number[];
  activePageNumber: number;
  onSelectPageNumber: (pageNumber: number) => void;
}

export function OcrPreviewCanvas({
  filename,
  previewBlob,
  processedBlob,
  cropNorm,
  onChangeCrop,
  pageResult,
  pageNumbers,
  activePageNumber,
  onSelectPageNumber,
}: OcrPreviewCanvasProps) {
  const [compareProcessed, setCompareProcessed] = useState(false);
  const [showWordBoxes, setShowWordBoxes] = useState(true);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [processedUrl, setProcessedUrl] = useState<string | null>(null);
  const [dragStart, setDragStart] = useState<{ x: number; y: number } | null>(null);
  const [draftCrop, setDraftCrop] = useState<OcrCropRect | null>(null);

  const stageRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!previewBlob) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(previewBlob);
    setPreviewUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [previewBlob]);

  useEffect(() => {
    if (!processedBlob) {
      setProcessedUrl(null);
      return;
    }
    const url = URL.createObjectURL(processedBlob);
    setProcessedUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [processedBlob]);

  const activeUrl = compareProcessed && processedUrl ? processedUrl : previewUrl;
  const visibleCrop = draftCrop ?? cropNorm;

  const toNormalizedCoords = (clientX: number, clientY: number) => {
    const el = stageRef.current;
    if (!el) return { x: 0, y: 0 };
    const rect = el.getBoundingClientRect();
    const x = rect.width > 0 ? (clientX - rect.left) / rect.width : 0;
    const y = rect.height > 0 ? (clientY - rect.top) / rect.height : 0;
    return {
      x: Math.max(0, Math.min(1, x)),
      y: Math.max(0, Math.min(1, y)),
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (compareProcessed) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const pt = toNormalizedCoords(e.clientX, e.clientY);
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragStart(pt);
    setDraftCrop({ x: pt.x, y: pt.y, width: 0.02, height: 0.02 });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStart) return;
    const pt = toNormalizedCoords(e.clientX, e.clientY);
    const x = Math.min(dragStart.x, pt.x);
    const y = Math.min(dragStart.y, pt.y);
    const width = Math.abs(pt.x - dragStart.x);
    const height = Math.abs(pt.y - dragStart.y);
    setDraftCrop({ x, y, width, height });
  };

  const handlePointerUp = () => {
    if (!dragStart) return;
    const current = draftCrop;
    setDragStart(null);
    setDraftCrop(null);
    if (current && current.width >= 0.03 && current.height >= 0.03) {
      onChangeCrop(clampCropRect(current));
    }
  };

  return (
    <section
      aria-label="OCR Document Preview"
      className="flex flex-col rounded-2xl border border-n1-border bg-n1-surface overflow-hidden min-h-[340px]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-n1-border px-3 py-2 bg-n1-surface-elevated/60">
        <div className="flex items-center gap-2 min-w-0">
          <span className="truncate text-xs font-medium text-n1-text max-w-[200px] sm:max-w-[260px]">
            {filename}
          </span>
          {pageNumbers.length > 1 && (
            <div className="flex items-center gap-1 rounded-lg border border-n1-border bg-n1-surface px-1.5 py-0.5 text-xs">
              <button
                type="button"
                className="px-1.5 py-0.5 text-n1-text-muted hover:text-n1-text disabled:opacity-40"
                disabled={activePageNumber <= (pageNumbers[0] ?? 1)}
                onClick={() => {
                  const idx = pageNumbers.indexOf(activePageNumber);
                  if (idx > 0) onSelectPageNumber(pageNumbers[idx - 1]!);
                }}
                aria-label="Previous page"
              >
                Prev
              </button>
              <span className="font-mono text-[11px] text-n1-text">
                Pg {activePageNumber}/{pageNumbers[pageNumbers.length - 1] ?? pageNumbers.length}
              </span>
              <button
                type="button"
                className="px-1.5 py-0.5 text-n1-text-muted hover:text-n1-text disabled:opacity-40"
                disabled={activePageNumber >= (pageNumbers[pageNumbers.length - 1] ?? 1)}
                onClick={() => {
                  const idx = pageNumbers.indexOf(activePageNumber);
                  if (idx >= 0 && idx < pageNumbers.length - 1) {
                    onSelectPageNumber(pageNumbers[idx + 1]!);
                  }
                }}
                aria-label="Next page"
              >
                Next
              </button>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {processedUrl && (
            <Button
              type="button"
              size="sm"
              variant={compareProcessed ? 'primary' : 'secondary'}
              onClick={() => setCompareProcessed(v => !v)}
            >
              {compareProcessed ? 'Showing Preprocessed' : 'Compare Preprocessed'}
            </Button>
          )}
          {pageResult && pageResult.words.length > 0 && (
            <Button
              type="button"
              size="sm"
              variant={showWordBoxes ? 'primary' : 'secondary'}
              onClick={() => setShowWordBoxes(v => !v)}
            >
              {showWordBoxes ? `Boxes (${pageResult.words.length})` : 'Boxes Off'}
            </Button>
          )}
          {cropNorm && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => onChangeCrop(null)}
            >
              Clear Crop
            </Button>
          )}
        </div>
      </div>

      <div className="relative flex-1 flex items-center justify-center p-3 bg-n1-bg/60 overflow-auto min-h-[280px] max-h-[540px]">
        {activeUrl ? (
          <div
            ref={stageRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            className="relative inline-block max-w-full select-none touch-none cursor-crosshair rounded-lg overflow-hidden border border-n1-border bg-white shadow-sm"
            title={
              compareProcessed
                ? 'Switch back to Original view to draw a crop region'
                : 'Drag across image to select a specific OCR region'
            }
          >
            <img
              src={activeUrl}
              alt={`${filename} page ${activePageNumber}`}
              draggable={false}
              className="block max-h-[470px] w-auto max-w-full object-contain pointer-events-none"
            />

            {/* OCR Word Bounding-Box Overlay aligned cleanly using percentage ratios */}
            {showWordBoxes &&
              pageResult &&
              pageResult.width > 0 &&
              pageResult.height > 0 &&
              pageResult.words.length > 0 && (
                <div className="pointer-events-none absolute inset-0">
                  {pageResult.words.map((word, idx) => {
                    const leftPct = (word.bbox.x0 / pageResult.width) * 100;
                    const topPct = (word.bbox.y0 / pageResult.height) * 100;
                    const widthPct = ((word.bbox.x1 - word.bbox.x0) / pageResult.width) * 100;
                    const heightPct = ((word.bbox.y1 - word.bbox.y0) / pageResult.height) * 100;
                    const lowConf = word.confidence !== null && word.confidence < 65;
                    return (
                      <div
                        key={`${idx}-${word.text}`}
                        title={`${word.text}${word.confidence !== null ? ` (${word.confidence}%)` : ''}`}
                        style={{
                          left: `${leftPct}%`,
                          top: `${topPct}%`,
                          width: `${Math.max(0.5, widthPct)}%`,
                          height: `${Math.max(0.5, heightPct)}%`,
                        }}
                        className={
                          lowConf
                            ? 'absolute border border-amber-500/80 bg-amber-400/15'
                            : 'absolute border border-emerald-500/75 bg-emerald-400/10'
                        }
                      />
                    );
                  })}
                </div>
              )}

            {/* Selected Crop Region Highlight */}
            {!compareProcessed && visibleCrop && (
              <div
                style={{
                  left: `${visibleCrop.x * 100}%`,
                  top: `${visibleCrop.y * 100}%`,
                  width: `${visibleCrop.width * 100}%`,
                  height: `${visibleCrop.height * 100}%`,
                }}
                className="pointer-events-none absolute border-2 border-dashed border-n1-accent bg-n1-accent/15 shadow-[0_0_0_9999px_rgba(15,23,42,0.28)]"
              />
            )}
          </div>
        ) : (
          <div className="text-center text-xs text-n1-text-muted max-w-xs space-y-1">
            <p className="font-medium text-n1-text">Import an image or scanned PDF</p>
            <p>
              Drag directly on the document preview to focus OCR on a cropped region, or recognize the entire page.
            </p>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-n1-border px-3 py-1.5 text-[11px] text-n1-text-muted bg-n1-surface-elevated/40">
        <span>
          {cropNorm
            ? `Crop Region: ${Math.round(cropNorm.x * 100)}%,${Math.round(cropNorm.y * 100)}% (${Math.round(
                cropNorm.width * 100
              )}% × ${Math.round(cropNorm.height * 100)}%)`
            : 'Tip: Drag over the image to crop a specific OCR region'}
        </span>
        {pageResult && (
          <span className="font-mono">
            {pageResult.width}×{pageResult.height}px ·{' '}
            {pageResult.extractionMethod === 'embedded-pdf-text'
              ? 'Embedded PDF Text'
              : pageResult.confidence !== null
                ? `Conf ${pageResult.confidence}%`
                : 'Confidence N/A'}
          </span>
        )}
      </div>
    </section>
  );
}
