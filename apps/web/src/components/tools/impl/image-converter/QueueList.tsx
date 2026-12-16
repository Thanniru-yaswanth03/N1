'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Badge } from '../../../ui/Badge';
import { formatBytes } from '../../../../lib/utils';
import { extractExifSummary } from '../../../../lib/image-converter/metadata';
import {
  createThumbnailUrl,
  revokeTrackedObjectUrl,
} from '../../../../lib/image-converter/memory-manager';
import { ExifSummary, QueueItem } from '../../../../lib/image-converter/types';

export type QueueViewMode = 'table' | 'gallery';

interface QueueListProps {
  items: QueueItem[];
  allItemsById: Map<string, QueueItem>;
  viewMode: QueueViewMode;
  lowMemoryMode: boolean;
  nativeHeicSupported: boolean;
  onToggleSelect: (id: string) => void;
  onSkipToggle: (id: string) => void;
  onRetryItem: (id: string) => void;
  onRemoveItem: (id: string) => void;
  onDownloadItem: (item: QueueItem) => void;
  onOpenCompare: (item: QueueItem) => void;
  onOpenOverride: (item: QueueItem) => void;
  onOpenAaeInspector: (item: QueueItem) => void;
}

const LIST_ROW_ESTIMATED_HEIGHT = 76;
const GALLERY_CARD_HEIGHT = 236;
const VIEWPORT_HEIGHT = 540;

export function QueueList({
  items,
  allItemsById,
  viewMode,
  lowMemoryMode,
  nativeHeicSupported,
  onToggleSelect,
  onSkipToggle,
  onRetryItem,
  onRemoveItem,
  onDownloadItem,
  onOpenCompare,
  onOpenOverride,
  onOpenAaeInspector,
}: QueueListProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [containerWidth, setContainerWidth] = useState(900);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());
  const [exifCache, setExifCache] = useState<Record<string, ExifSummary>>({});
  const [thumbMap, setThumbMap] = useState<Record<string, string>>({});
  const thumbMapRef = useRef<Record<string, string>>({});
  thumbMapRef.current = thumbMap;
  const thumbLruRef = useRef<string[]>([]);
  const loadingThumbsRef = useRef<Set<string>>(new Set());

  // Track container width cleanly for responsive gallery virtualization
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const updateWidth = () => {
      if (scrollRef.current) {
        setContainerWidth(scrollRef.current.clientWidth || 900);
      }
    };
    updateWidth();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(updateWidth);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', updateWidth);
    return () => window.removeEventListener('resize', updateWidth);
  }, []);

  // Clamp scroll offset when list shrinks (e.g. filters applied)
  useEffect(() => {
    if (scrollRef.current && scrollTop > scrollRef.current.scrollHeight) {
      scrollRef.current.scrollTop = 0;
      setScrollTop(0);
    }
  }, [items.length, scrollTop]);

  // Cleanup all local thumbnails on unmount using ref so latest map is always released
  useEffect(() => {
    return () => {
      Object.values(thumbMapRef.current).forEach(url => revokeTrackedObjectUrl(url));
    };
  }, []);

  const columns = useMemo(() => {
    if (viewMode === 'table') return 1;
    if (containerWidth < 480) return 1;
    if (containerWidth < 760) return 2;
    if (containerWidth < 1080) return 3;
    return 4;
  }, [viewMode, containerWidth]);

  // Note: If any visible item is expanded in table view, render clean non-overlapped flow inside virtual window
  const hasExpanded = expandedIds.size > 0;

  const { totalRows, rowHeight, startIndex, endIndex, visibleItems } = useMemo(() => {
    if (hasExpanded && viewMode === 'table' && items.length <= 250) {
      // Natural flow height when user inspects expanded details in moderate lists
      return {
        totalRows: items.length,
        rowHeight: LIST_ROW_ESTIMATED_HEIGHT,
        startIndex: 0,
        endIndex: items.length - 1,
        visibleItems: items,
      };
    }

    const rHeight = viewMode === 'gallery' ? GALLERY_CARD_HEIGHT : LIST_ROW_ESTIMATED_HEIGHT;
    const rows = Math.ceil(items.length / columns);
    const startRow = Math.max(0, Math.floor(scrollTop / rHeight) - 3);
    const visibleRowCount = Math.ceil(VIEWPORT_HEIGHT / rHeight) + 6;
    const endRow = Math.min(rows - 1, startRow + visibleRowCount);

    const startItemIdx = startRow * columns;
    const endItemIdx = Math.min(items.length - 1, (endRow + 1) * columns - 1);

    return {
      totalRows: rows,
      rowHeight: rHeight,
      startIndex: startRow,
      endIndex: endRow,
      visibleItems:
        items.length === 0 ? [] : items.slice(startItemIdx, endItemIdx + 1),
    };
  }, [items, columns, scrollTop, viewMode, hasExpanded]);

  // Lazy-decode thumbnails strictly for currently visible items with bounded concurrency (<= 2) & LRU eviction
  useEffect(() => {
    let cancelled = false;
    const maxThumbs = lowMemoryMode ? 24 : 56;
    const candidates = visibleItems.filter(item => {
      const fmt = item.detection.detectedFormat;
      if (fmt === 'aae' || fmt === 'unknown') return false;
      if ((fmt === 'heic' || fmt === 'heif') && !nativeHeicSupported) return false;
      if (fmt === 'tiff') return false;
      if (thumbMapRef.current[item.id] || loadingThumbsRef.current.has(item.id)) return false;
      return true;
    });

    if (candidates.length === 0) return;

    let cursor = 0;
    const workerCount = lowMemoryMode ? 1 : Math.min(2, candidates.length);

    async function runThumbnailWorker() {
      while (!cancelled) {
        const idx = cursor++;
        if (idx >= candidates.length) break;
        const item = candidates[idx]!;
        if (thumbMapRef.current[item.id] || loadingThumbsRef.current.has(item.id)) continue;

        loadingThumbsRef.current.add(item.id);
        const url = await createThumbnailUrl(item.file, 96);
        loadingThumbsRef.current.delete(item.id);
        if (!url || cancelled) {
          if (url) revokeTrackedObjectUrl(url);
          continue;
        }

        setThumbMap(prev => {
          const next = { ...prev, [item.id]: url };
          thumbLruRef.current = [
            item.id,
            ...thumbLruRef.current.filter(id => id !== item.id),
          ];
          while (thumbLruRef.current.length > maxThumbs) {
            const evictedId = thumbLruRef.current.pop();
            if (evictedId && next[evictedId]) {
              revokeTrackedObjectUrl(next[evictedId]);
              delete next[evictedId];
            }
          }
          return next;
        });
      }
    }

    void Promise.all(Array.from({ length: workerCount }, () => runThumbnailWorker()));
    return () => {
      cancelled = true;
    };
  }, [visibleItems, lowMemoryMode, nativeHeicSupported]);

  const toggleExpand = async (item: QueueItem) => {
    setExpandedIds(prev => {
      const next = new Set(prev);
      if (next.has(item.id)) {
        next.delete(item.id);
      } else {
        next.add(item.id);
      }
      return next;
    });

    if (item.detection.detectedFormat !== 'aae' && !exifCache[item.id]) {
      const summary = await extractExifSummary(item.file);
      setExifCache(prev => ({ ...prev, [item.id]: summary }));
    }
  };

  const getStatusBadge = (item: QueueItem) => {
    switch (item.status) {
      case 'completed':
        return <Badge variant="success" size="sm">Done</Badge>;
      case 'decoding':
        return <Badge variant="primary" size="sm" dot pulse>Decoding</Badge>;
      case 'converting':
        return <Badge variant="primary" size="sm" dot pulse>Converting</Badge>;
      case 'failed':
        return <Badge variant="error" size="sm">Failed</Badge>;
      case 'skipped':
        return <Badge variant="muted" size="sm">Skipped</Badge>;
      case 'aae-sidecar': {
        const m = item.aaeMatch?.status;
        if (m === 'Original image matched') {
          return <Badge variant="success" size="sm">AAE · Matched</Badge>;
        }
        if (m === 'Ambiguous original match') {
          return <Badge variant="warning" size="sm">AAE · Ambiguous</Badge>;
        }
        return <Badge variant="error" size="sm">AAE · Missing Original</Badge>;
      }
      default:
        return <Badge variant="outline" size="sm">Queued</Badge>;
    }
  };

  const renderFormatIcon = (item: QueueItem) => {
    const thumb = thumbMap[item.id];
    if (thumb) {
      return (
        <img
          src={thumb}
          alt={item.name}
          className="w-10 h-10 rounded-lg object-cover border border-n1-border-subtle shrink-0 bg-n1-surface-recessed"
        />
      );
    }

    const fmt = item.detection.detectedFormat;
    const isAae = fmt === 'aae';
    return (
      <div
        className={`w-10 h-10 rounded-lg border flex flex-col items-center justify-center shrink-0 font-mono text-[10px] font-bold uppercase ${
          isAae
            ? 'bg-n1-warning-soft border-n1-warning-border text-n1-warning-text'
            : fmt === 'unknown'
            ? 'bg-n1-error-soft border-n1-error-border text-n1-error-text'
            : 'bg-n1-surface-raised border-n1-border text-n1-accent-text'
        }`}
      >
        <span>{isAae ? 'AAE' : fmt === 'unknown' ? 'BAD' : fmt}</span>
      </div>
    );
  };

  const useNaturalFlow = hasExpanded && viewMode === 'table' && items.length <= 250;
  const topPad = useNaturalFlow ? 0 : startIndex * rowHeight;
  const bottomPad = useNaturalFlow
    ? 0
    : Math.max(0, (totalRows - endIndex - 1) * rowHeight);

  return (
    <div
      ref={scrollRef}
      onScroll={e => setScrollTop(e.currentTarget.scrollTop)}
      className="max-h-[540px] min-h-[220px] overflow-y-auto rounded-xl border border-n1-border bg-n1-surface/90 relative"
    >
      {items.length === 0 ? (
        <div className="p-10 text-center text-xs text-n1-text-muted">
          No items match your active search or filter criteria.
        </div>
      ) : (
        <div style={{ paddingTop: topPad, paddingBottom: bottomPad }}>
          {viewMode === 'gallery' ? (
            <div
              className="p-3 grid gap-3"
              style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
            >
              {visibleItems.map(item => {
                const isAae = item.detection.detectedFormat === 'aae';
                const thumb = thumbMap[item.id];
                const isDone = item.status === 'completed';

                return (
                  <div
                    key={item.id}
                    className={`rounded-lg border p-2.5 flex flex-col justify-between transition-colors ${
                      item.selected
                        ? 'border-n1-purple/60 bg-n1-purple/5'
                        : 'border-n1-border-subtle bg-n1-surface-raised/60'
                    }`}
                    style={{ height: GALLERY_CARD_HEIGHT - 12 }}
                  >
                    {/* Preview box */}
                    <div className="relative h-28 rounded-md bg-n1-surface-recessed border border-n1-border-subtle overflow-hidden flex items-center justify-center">
                      {thumb ? (
                        <img
                          src={thumb}
                          alt={item.name}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="text-center px-2">
                          <div className="text-xs font-mono font-bold text-n1-text-primary uppercase">
                            {item.detection.detectedFormat}
                          </div>
                          <div className="text-[10px] text-n1-text-muted mt-0.5">
                            {isAae
                              ? 'Adjustment Sidecar'
                              : item.detection.detectedFormat === 'heic' ||
                                item.detection.detectedFormat === 'heif'
                              ? 'Lazy HEIC Decode'
                              : formatBytes(item.size)}
                          </div>
                        </div>
                      )}

                      <input
                        type="checkbox"
                        aria-label={`Select ${item.name}`}
                        checked={item.selected}
                        onChange={() => onToggleSelect(item.id)}
                        className="absolute top-2 left-2 w-4 h-4 accent-n1-purple cursor-pointer"
                      />

                      <div className="absolute top-2 right-2">{getStatusBadge(item)}</div>
                    </div>

                    {/* Info */}
                    <div className="min-w-0 pt-2">
                      <div
                        className="text-xs font-semibold text-n1-text-primary truncate"
                        title={item.relativePath}
                      >
                        {item.name}
                      </div>
                      <div className="text-[11px] font-mono text-n1-text-muted flex items-center justify-between gap-1 mt-0.5">
                        <span className="truncate">
                          {formatBytes(item.size)}
                          {isDone && item.outputSize !== undefined
                            ? ` → ${formatBytes(item.outputSize)}`
                            : ''}
                        </span>
                        <span className="uppercase">{item.detection.detectedFormat}</span>
                      </div>
                    </div>

                    {/* Actions */}
                    <div className="flex items-center justify-between gap-1 pt-2 border-t border-n1-border-subtle text-[11px]">
                      {isAae ? (
                        <button
                          type="button"
                          onClick={() => onOpenAaeInspector(item)}
                          className="px-2 py-1 rounded bg-n1-warning-soft text-n1-warning-text border border-n1-warning-border hover:bg-n1-warning/20 font-medium"
                        >
                          Inspect / Link
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onOpenCompare(item)}
                          className="px-2 py-1 rounded bg-n1-surface text-n1-text-secondary hover:text-n1-text-primary border border-n1-border-subtle"
                        >
                          {isDone ? 'Compare' : 'Preview'}
                        </button>
                      )}

                      <div className="flex items-center gap-1">
                        {isDone && (
                          <button
                            type="button"
                            onClick={() => onDownloadItem(item)}
                            className="px-2 py-1 rounded bg-n1-success-soft text-n1-success-text border border-n1-success-border hover:bg-n1-success/20 font-medium"
                          >
                            Save
                          </button>
                        )}
                        {item.status === 'failed' && (
                          <button
                            type="button"
                            onClick={() => onRetryItem(item.id)}
                            className="px-2 py-1 rounded bg-n1-accent-soft text-n1-accent-text font-medium"
                          >
                            Retry
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onRemoveItem(item.id)}
                          aria-label={`Remove ${item.name}`}
                          className="min-w-[32px] min-h-[32px] inline-flex items-center justify-center rounded text-n1-text-muted hover:text-n1-error-text cursor-pointer"
                        >
                          ✕
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="divide-y divide-n1-border-subtle">
              {visibleItems.map(item => {
                const isAae = item.detection.detectedFormat === 'aae';
                const isDone = item.status === 'completed';
                const expanded = expandedIds.has(item.id);
                const exif = exifCache[item.id] || item.exif;

                return (
                  <div
                    key={item.id}
                    className={`transition-colors ${
                      item.selected ? 'bg-n1-purple/[0.04]' : 'hover:bg-n1-surface-raised/40'
                    }`}
                  >
                    <div className="px-3 py-2.5 flex items-center gap-2.5 sm:gap-3 min-h-[72px]">
                      <input
                        type="checkbox"
                        aria-label={`Select ${item.name}`}
                        checked={item.selected}
                        onChange={() => onToggleSelect(item.id)}
                        className="w-4 h-4 accent-n1-purple shrink-0 cursor-pointer"
                      />

                      {renderFormatIcon(item)}

                      {/* Primary Filename, Path & Warnings */}
                      <div className="flex-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className="text-xs sm:text-sm font-semibold text-n1-text-primary truncate max-w-[200px] sm:max-w-[340px]"
                            title={item.relativePath}
                          >
                            {item.name}
                          </span>
                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-n1-surface-raised border border-n1-border-subtle text-n1-text-secondary uppercase">
                            {item.detection.detectedFormat}
                          </span>
                          {item.detection.extensionMismatch && (
                            <Badge variant="warning" size="sm">
                              Ext Mismatch
                            </Badge>
                          )}
                          {item.detection.isAnimated && (
                            <Badge variant="warning" size="sm">
                              Animated · Frame 1
                            </Badge>
                          )}
                          {item.linkedAaeIds && item.linkedAaeIds.length > 0 && (
                            <Badge variant="primary" size="sm">
                              Has AAE
                            </Badge>
                          )}
                          {item.overrideSettings && (
                            <Badge variant="gold" size="sm">
                              Custom
                            </Badge>
                          )}
                        </div>

                        <div className="text-[11px] text-n1-text-muted font-mono flex flex-wrap items-center gap-x-2.5 gap-y-0.5 mt-0.5">
                          {item.relativeDir && (
                            <span className="truncate max-w-[180px]" title={item.relativeDir}>
                              /{item.relativeDir}
                            </span>
                          )}
                          <span>{formatBytes(item.size)}</span>
                          {isDone && item.outputSize !== undefined && (
                            <span className="text-n1-success-text">
                              → {item.outputFormat?.toUpperCase()} {formatBytes(item.outputSize)}
                            </span>
                          )}
                          {item.dimensions && (
                            <span>
                              {item.dimensions.width}×{item.dimensions.height}
                            </span>
                          )}
                          {item.error && (
                            <span className="text-n1-error-text truncate max-w-[260px]" title={item.error}>
                              {item.error}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Status & Controls */}
                      <div className="flex items-center gap-1.5 shrink-0">
                        <div className="hidden sm:block">{getStatusBadge(item)}</div>

                        {isAae ? (
                          <button
                            type="button"
                            onClick={() => onOpenAaeInspector(item)}
                            className="px-2.5 py-1.5 rounded-lg border border-n1-warning-border bg-n1-warning-soft hover:bg-n1-warning/20 text-n1-warning-text text-xs font-medium min-h-[36px]"
                          >
                            {item.aaeMatch?.status === 'Original image matched'
                              ? 'Inspect'
                              : 'Resolve'}
                          </button>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => onOpenCompare(item)}
                              title={isDone ? 'Before/After Slider' : 'Preview Image'}
                              className="px-2.5 py-1.5 rounded-lg border border-n1-border-subtle bg-n1-surface-raised hover:border-n1-border text-n1-text-secondary hover:text-n1-text-primary text-xs min-h-[36px]"
                            >
                              {isDone ? 'Compare' : 'View'}
                            </button>

                            {isDone && (
                              <button
                                type="button"
                                onClick={() => onDownloadItem(item)}
                                className="px-2.5 py-1.5 rounded-lg bg-n1-success-soft hover:bg-n1-success/20 border border-n1-success-border text-n1-success-text text-xs font-semibold min-h-[36px]"
                              >
                                Download
                              </button>
                            )}

                            {item.status === 'failed' && (
                              <button
                                type="button"
                                onClick={() => onRetryItem(item.id)}
                                className="px-2.5 py-1.5 rounded-lg bg-n1-accent-soft border border-n1-accent-border text-n1-accent-text text-xs font-semibold min-h-[36px]"
                              >
                                Retry
                              </button>
                            )}

                            {(item.status === 'pending' || item.status === 'skipped') && (
                              <button
                                type="button"
                                onClick={() => onSkipToggle(item.id)}
                                className="hidden md:inline-flex items-center px-2 py-1.5 rounded-lg border border-n1-border-subtle text-n1-text-muted hover:text-n1-text-primary text-xs min-h-[36px]"
                                title={
                                  item.status === 'skipped'
                                    ? 'Include back in queue'
                                    : 'Skip this file'
                                }
                              >
                                {item.status === 'skipped' ? 'Unskip' : 'Skip'}
                              </button>
                            )}
                          </>
                        )}

                        <button
                          type="button"
                          onClick={() => toggleExpand(item)}
                          aria-expanded={expanded}
                          aria-label={`Details for ${item.name}`}
                          className="p-2 rounded-lg text-n1-text-muted hover:text-n1-text-primary hover:bg-n1-surface-raised min-w-[36px] min-h-[36px] flex items-center justify-center"
                          title="Inspect Details & EXIF"
                        >
                          <svg
                            className={`w-4 h-4 transition-transform ${expanded ? 'rotate-180' : ''}`}
                            fill="none"
                            viewBox="0 0 24 24"
                            stroke="currentColor"
                          >
                            <path
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              strokeWidth={2}
                              d="M19 9l-7 7-7-7"
                            />
                          </svg>
                        </button>

                        <button
                          type="button"
                          onClick={() => onRemoveItem(item.id)}
                          aria-label={`Remove ${item.name}`}
                          className="p-2 rounded-lg text-n1-text-muted hover:text-red-400 hover:bg-red-500/10 min-w-[36px] min-h-[36px] flex items-center justify-center"
                          title="Remove from queue"
                        >
                          ✕
                        </button>
                      </div>
                    </div>

                    {/* Expandable Information Drawer */}
                    {expanded && (
                      <div className="px-4 pb-3 pt-2 bg-n1-surface-raised/50 border-t border-n1-border-subtle/70 text-xs space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="sm:hidden">{getStatusBadge(item)}</div>
                          <div className="font-mono text-[11px] text-n1-text-secondary">
                            Signature: {item.detection.signatureSummary}
                          </div>
                          {!isAae && (
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => onOpenOverride(item)}
                                className="px-2 py-1 rounded border border-n1-border bg-n1-surface text-n1-text-primary hover:border-n1-purple text-[11px]"
                              >
                                Per-File Settings
                              </button>
                              <button
                                type="button"
                                onClick={() => onSkipToggle(item.id)}
                                className="md:hidden px-2 py-1 rounded border border-n1-border text-n1-text-secondary text-[11px]"
                              >
                                {item.status === 'skipped' ? 'Unskip' : 'Skip'}
                              </button>
                            </div>
                          )}
                        </div>

                        {item.warning && (
                          <div className="p-2 rounded bg-n1-warning-soft border border-n1-warning-border text-[11px] text-n1-warning-text">
                            {item.warning}
                          </div>
                        )}

                        {item.experimentalAaeNote && (
                          <div className="p-2 rounded bg-n1-accent-soft border border-n1-accent-border text-[11px] text-n1-accent-text">
                            {item.experimentalAaeNote}
                          </div>
                        )}

                        {isAae && item.aaeMatch && (
                          <div className="text-[11px] text-n1-text-secondary">
                            <span className="font-semibold text-n1-text-primary">AAE Match:</span>{' '}
                            {item.aaeMatch.reason}
                            {item.aaeMatch.matchedImageId &&
                              allItemsById.get(item.aaeMatch.matchedImageId) && (
                                <span className="ml-1 font-mono text-n1-success-text">
                                  ({allItemsById.get(item.aaeMatch.matchedImageId)!.name})
                                </span>
                              )}
                          </div>
                        )}

                        {!isAae && exif && (
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 font-mono text-[11px]">
                            <div>
                              <span className="text-n1-text-muted block text-[10px]">Camera</span>
                              <span className="text-n1-text-primary">
                                {[exif.make, exif.model].filter(Boolean).join(' ') || 'None'}
                              </span>
                            </div>
                            <div>
                              <span className="text-n1-text-muted block text-[10px]">Exposure</span>
                              <span className="text-n1-text-primary">
                                {[
                                  exif.fNumber ? `f/${exif.fNumber}` : null,
                                  exif.exposureTime,
                                  exif.iso ? `ISO ${exif.iso}` : null,
                                ]
                                  .filter(Boolean)
                                  .join(' · ') || '—'}
                              </span>
                            </div>
                            <div>
                              <span className="text-n1-text-muted block text-[10px]">Orientation</span>
                              <span className="text-n1-text-primary">
                                {exif.orientation ? `EXIF #${exif.orientation}` : 'Normal'}
                              </span>
                            </div>
                            <div>
                              <span className="text-n1-text-muted block text-[10px]">GPS Location</span>
                              <span
                                className={
                                  exif.hasGps ? 'text-n1-warning-text font-semibold' : 'text-n1-text-primary'
                                }
                              >
                                {exif.hasGps ? 'Present (Strip Ready)' : 'None'}
                              </span>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
