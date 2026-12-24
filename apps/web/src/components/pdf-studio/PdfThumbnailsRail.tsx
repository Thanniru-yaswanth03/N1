'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { getEffectivePageGeometry } from '../../lib/pdf-studio/processor';
import type { N1PdfStudioController } from '../../lib/pdf-studio/studio-store';
import type { PdfPagePlanItem } from '../../lib/pdf-studio/types';
import { Button } from '../ui/Button';

interface PdfThumbnailsRailProps {
  controller: N1PdfStudioController;
  pages: PdfPagePlanItem[];
  activePageId: string | null;
  layout: 'vertical' | 'horizontal';
  thumbnailUrlsVersion: number;
}

const VIRTUAL_PAGE_WINDOW = 40;

export function PdfThumbnailsRail({
  controller,
  pages,
  activePageId,
  layout,
  thumbnailUrlsVersion: _thumbVer,
}: PdfThumbnailsRailProps) {
  const [confirmClear, setConfirmClear] = useState(false);

  const visibleSlice = useMemo(() => {
    if (pages.length <= VIRTUAL_PAGE_WINDOW) return pages;
    const activeIdx = pages.findIndex(p => p.id === activePageId);
    const start = activeIdx > 15 ? Math.min(pages.length - VIRTUAL_PAGE_WINDOW, activeIdx - 12) : 0;
    return pages.slice(start, start + VIRTUAL_PAGE_WINDOW);
  }, [pages, activePageId]);

  useEffect(() => {
    if (visibleSlice.length > 0) {
      void controller.ensureThumbnailsForPages(visibleSlice);
    }
  }, [controller, visibleSlice]);

  if (layout === 'horizontal') {
    return (
      <div className="rounded-xl border border-n1-border bg-n1-surface p-2 space-y-2">
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-n1-text-primary">Pages ({pages.length})</span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => controller.selectAllPages(true)}
              className="min-h-[36px] min-w-[44px] px-2.5 py-1 rounded-lg border border-n1-border-subtle text-xs text-n1-text-secondary hover:text-n1-text-primary hover:bg-n1-surface-raised cursor-pointer focus-ring"
            >
              All
            </button>
            <button
              type="button"
              onClick={() => controller.selectAllPages(false)}
              className="min-h-[36px] min-w-[44px] px-2.5 py-1 rounded-lg border border-n1-border-subtle text-xs text-n1-text-secondary hover:text-n1-text-primary hover:bg-n1-surface-raised cursor-pointer focus-ring"
            >
              None
            </button>
          </div>
        </div>
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {visibleSlice.map((p, idx) => {
            const thumb = controller.getThumbnailUrl(p);
            const active = p.id === activePageId;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => controller.setActivePage(p.id)}
                className={`shrink-0 w-20 p-1.5 rounded-lg border text-left transition-colors cursor-pointer ${
                  active
                    ? 'border-n1-accent-border bg-n1-accent-soft'
                    : 'border-n1-border-subtle bg-n1-surface-raised'
                }`}
              >
                <div className="w-full h-14 rounded bg-n1-surface-recessed overflow-hidden flex items-center justify-center mb-1">
                  {p.kind === 'blank' ? (
                    <span className="text-[9px] font-mono text-n1-text-muted">BLANK</span>
                  ) : thumb ? (
                    <img src={thumb} alt={`Page ${idx + 1}`} className="w-full h-full object-contain bg-white" />
                  ) : (
                    <span className="text-[10px] font-mono text-n1-text-muted">P{p.sourcePageNumber}</span>
                  )}
                </div>
                <div className="text-[10px] font-mono font-semibold text-n1-text-primary truncate">
                  Page {pages.indexOf(p) + 1}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <aside
      aria-label="PDF Studio Page Thumbnails"
      className="flex flex-col h-full rounded-2xl border border-n1-border bg-n1-surface p-3 gap-2.5"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-bold text-n1-text-primary">Pages ({pages.length})</span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => controller.selectAllPages(true)}
            className="px-2 py-1 rounded text-[11px] bg-n1-surface-raised border border-n1-border-subtle text-n1-text-secondary hover:text-n1-text-primary cursor-pointer"
          >
            All
          </button>
          <button
            type="button"
            onClick={() => controller.selectAllPages(false)}
            className="px-2 py-1 rounded text-[11px] bg-n1-surface-raised border border-n1-border-subtle text-n1-text-secondary hover:text-n1-text-primary cursor-pointer"
          >
            None
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto space-y-2 pr-1 max-h-[58vh]">
        {pages.length === 0 ? (
          <div className="p-4 text-center text-[11px] text-n1-text-muted border border-dashed border-n1-border rounded-xl">
            No PDF pages loaded. Import PDFs or convert images to PDF.
          </div>
        ) : (
          visibleSlice.map(p => {
            const globalIndex = pages.findIndex(x => x.id === p.id);
            const isActive = p.id === activePageId;
            const thumb = controller.getThumbnailUrl(p);
            const geom = getEffectivePageGeometry(p);
            const effW = geom.widthPt;
            const effH = geom.heightPt;

            return (
              <div
                key={p.id}
                className={`p-2 rounded-xl border transition-colors space-y-1.5 ${
                  isActive
                    ? 'border-n1-accent-border bg-n1-accent-soft/40'
                    : 'border-n1-border-subtle bg-n1-surface-raised'
                }`}
              >
                <div className="flex items-start gap-2">
                  <input
                    type="checkbox"
                    checked={p.selected}
                    aria-label={`Select page ${globalIndex + 1}`}
                    onChange={() => controller.toggleSelectPage(p.id)}
                    className="mt-1 shrink-0 cursor-pointer"
                  />
                  <button
                    type="button"
                    onClick={() => controller.setActivePage(p.id)}
                    className="flex-1 min-w-0 flex items-center gap-2 text-left cursor-pointer focus-ring rounded"
                  >
                    <div className="w-11 h-14 rounded-md bg-white border border-n1-border-subtle overflow-hidden shrink-0 flex items-center justify-center">
                      {p.kind === 'blank' ? (
                        <span className="text-[9px] font-mono text-slate-500">BLANK</span>
                      ) : thumb ? (
                        <img
                          src={thumb}
                          alt={`Thumbnail page ${globalIndex + 1}`}
                          className="w-full h-full object-contain"
                        />
                      ) : (
                        <span className="text-[10px] font-mono text-slate-600">{globalIndex + 1}</span>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold text-n1-text-primary truncate">
                        Page {globalIndex + 1}
                        {geom.totalRotationDeg !== 0 && (
                          <span className="ml-1 text-[10px] font-mono text-n1-accent-text">
                            ({geom.totalRotationDeg}°)
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] text-n1-text-muted truncate">{p.sourceName}</div>
                      <div className="text-[10px] font-mono text-n1-text-muted">
                        {Math.round(effW)}×{Math.round(effH)} pt
                      </div>
                    </div>
                  </button>
                </div>

                {/* Keyboard-accessible ordering & page actions */}
                <div className="flex items-center justify-between gap-1 text-[10px] pt-1 border-t border-n1-border-subtle">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={globalIndex === 0}
                      aria-label={`Move page ${globalIndex + 1} up`}
                      onClick={() => controller.movePage(p.id, 'up')}
                      className="px-1.5 py-0.5 rounded border border-n1-border-subtle bg-n1-surface disabled:opacity-40 cursor-pointer"
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      disabled={globalIndex === pages.length - 1}
                      aria-label={`Move page ${globalIndex + 1} down`}
                      onClick={() => controller.movePage(p.id, 'down')}
                      className="px-1.5 py-0.5 rounded border border-n1-border-subtle bg-n1-surface disabled:opacity-40 cursor-pointer"
                    >
                      ↓
                    </button>
                    <button
                      type="button"
                      aria-label={`Rotate page ${globalIndex + 1} right 90 degrees`}
                      onClick={() => controller.rotatePage(p.id, 90)}
                      className="px-1.5 py-0.5 rounded border border-n1-border-subtle bg-n1-surface cursor-pointer"
                    >
                      ↻
                    </button>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => controller.duplicatePage(p.id)}
                      className="text-n1-text-secondary hover:text-n1-text-primary cursor-pointer"
                    >
                      Dup
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete page ${globalIndex + 1}`}
                      onClick={() => controller.deletePage(p.id)}
                      className="text-n1-danger-text hover:underline cursor-pointer"
                    >
                      Del
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}

        {pages.length > VIRTUAL_PAGE_WINDOW && (
          <div className="text-center text-[10px] font-mono text-n1-text-muted py-1">
            Virtualized slice ({visibleSlice.length} of {pages.length} pages shown)
          </div>
        )}
      </div>

      {pages.length > 0 && (
        <div className="pt-2 border-t border-n1-border-subtle flex items-center justify-between gap-2">
          {!confirmClear ? (
            <Button size="sm" variant="ghost" onClick={() => setConfirmClear(true)}>
              Clear Document
            </Button>
          ) : (
            <div className="flex items-center gap-1.5 w-full">
              <Button
                size="sm"
                variant="danger"
                onClick={() => {
                  void controller.resetAll();
                  setConfirmClear(false);
                }}
              >
                Confirm Clear
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setConfirmClear(false)}>
                Keep
              </Button>
            </div>
          )}
        </div>
      )}
    </aside>
  );
}
