'use client';

import React, { useMemo, useState } from 'react';
import type { ImageAsset } from '../../lib/image-studio/types';
import type { N1ImageStudioController } from '../../lib/image-studio/studio-store';
import { Button } from '../ui/Button';

interface StudioAssetStripProps {
  controller: N1ImageStudioController;
  assets: ImageAsset[];
  activeAssetId: string | null;
  layout: 'vertical' | 'horizontal';
  onSendToLens: (asset: ImageAsset) => void;
  onAddToClipboard: (asset: ImageAsset) => void;
}

const VIRTUAL_WINDOW = 60;

export function StudioAssetStrip({
  controller,
  assets,
  activeAssetId,
  layout,
  onSendToLens,
  onAddToClipboard,
}: StudioAssetStripProps) {
  const [filter, setFilter] = useState<'all' | 'done' | 'failed' | 'aae'>('all');
  const [search, setSearch] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return assets.filter(a => {
      if (filter === 'done' && a.status !== 'done') return false;
      if (filter === 'failed' && a.status !== 'failed') return false;
      if (filter === 'aae' && a.detectedFormat !== 'aae' && a.aaeMatchStatus !== 'matched') return false;
      if (q && !a.name.toLowerCase().includes(q) && !a.relativePath.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [assets, filter, search]);

  const visibleSlice = useMemo(() => {
    if (filtered.length <= VIRTUAL_WINDOW) return filtered;
    const activeIdx = filtered.findIndex(a => a.id === activeAssetId);
    const start = activeIdx > 20 ? Math.min(filtered.length - VIRTUAL_WINDOW, activeIdx - 15) : 0;
    return filtered.slice(start, start + VIRTUAL_WINDOW);
  }, [filtered, activeAssetId]);

  const candidateOriginals = useMemo(
    () => assets.filter(a => a.detectedFormat !== 'aae' && a.detectedFormat !== 'unknown'),
    [assets]
  );

  if (layout === 'horizontal') {
    return (
      <div className="rounded-xl border border-n1-border bg-n1-surface p-2 space-y-2">
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-n1-text-primary">Queue ({assets.length})</span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => controller.selectAll(true)}
              className="min-h-[36px] min-w-[44px] px-2.5 py-1 rounded-lg border border-n1-border-subtle text-xs text-n1-text-secondary hover:text-n1-text-primary hover:bg-n1-surface-raised cursor-pointer focus-ring"
            >
              All
            </button>
            <button
              type="button"
              onClick={() => controller.selectAll(false)}
              className="min-h-[36px] min-w-[44px] px-2.5 py-1 rounded-lg border border-n1-border-subtle text-xs text-n1-text-secondary hover:text-n1-text-primary hover:bg-n1-surface-raised cursor-pointer focus-ring"
            >
              None
            </button>
          </div>
        </div>
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {visibleSlice.map(a => {
            const thumb = controller.getOrCreateThumbnailUrl(a.id);
            const active = a.id === activeAssetId;
            return (
              <button
                key={a.id}
                type="button"
                onClick={() => controller.setActiveAsset(a.id)}
                className={`shrink-0 w-24 p-1.5 rounded-lg border text-left transition-colors cursor-pointer ${
                  active
                    ? 'border-n1-accent-border bg-n1-accent-soft'
                    : 'border-n1-border-subtle bg-n1-surface-raised'
                }`}
              >
                <div className="w-full h-12 rounded bg-n1-surface-recessed overflow-hidden flex items-center justify-center mb-1">
                  {thumb ? (
                    <img src={thumb} alt={a.name} className="w-full h-full object-cover" />
                  ) : (
                    <span className="text-[10px] font-mono text-n1-text-muted">{a.detectedFormat.toUpperCase()}</span>
                  )}
                </div>
                <div className="text-[10px] font-medium text-n1-text-primary truncate">{a.name}</div>
                <div className="text-[9px] font-mono text-n1-text-muted uppercase">{a.status}</div>
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <aside
      aria-label="Image Studio Asset Queue"
      className="flex flex-col h-full rounded-2xl border border-n1-border bg-n1-surface p-3 gap-2.5"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-bold text-n1-text-primary">
          Assets ({assets.length})
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => controller.selectAll(true)}
            className="px-2 py-1 rounded text-[11px] bg-n1-surface-raised border border-n1-border-subtle text-n1-text-secondary hover:text-n1-text-primary cursor-pointer"
          >
            All
          </button>
          <button
            type="button"
            onClick={() => controller.selectAll(false)}
            className="px-2 py-1 rounded text-[11px] bg-n1-surface-raised border border-n1-border-subtle text-n1-text-secondary hover:text-n1-text-primary cursor-pointer"
          >
            None
          </button>
        </div>
      </div>

      <input
        type="search"
        value={search}
        onChange={e => setSearch(e.target.value)}
        placeholder="Filter filenames..."
        aria-label="Filter queue filenames"
        className="w-full min-h-[34px] px-2.5 rounded-lg border border-n1-border bg-n1-surface-raised text-xs"
      />

      <div className="flex flex-wrap gap-1 text-[11px]">
        {(
          [
            { id: 'all', label: `All (${assets.length})` },
            { id: 'done', label: `Done (${assets.filter(a => a.status === 'done').length})` },
            { id: 'failed', label: `Err (${assets.filter(a => a.status === 'failed').length})` },
            { id: 'aae', label: 'AAE' },
          ] as const
        ).map(tab => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id)}
            className={`px-2 py-1 rounded-md border cursor-pointer ${
              filter === tab.id
                ? 'bg-n1-accent-soft border-n1-accent-border text-n1-accent-text font-semibold'
                : 'bg-n1-surface-raised border-n1-border-subtle text-n1-text-muted'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto space-y-2 pr-1 max-h-[54vh]">
        {filtered.length === 0 ? (
          <div className="p-4 text-center text-[11px] text-n1-text-muted border border-dashed border-n1-border rounded-xl">
            No matching files in queue.
          </div>
        ) : (
          visibleSlice.map(asset => {
            const isActive = asset.id === activeAssetId;
            const thumb = controller.getOrCreateThumbnailUrl(asset.id);
            return (
              <div
                key={asset.id}
                className={`p-2 rounded-xl border transition-colors space-y-1.5 ${
                  isActive
                    ? 'border-n1-accent-border bg-n1-accent-soft/40'
                    : 'border-n1-border-subtle bg-n1-surface-raised'
                }`}
              >
                <div className="flex items-start gap-2">
                  <input
                    type="checkbox"
                    checked={asset.selected}
                    aria-label={`Select ${asset.name}`}
                    onChange={() => controller.toggleSelectAsset(asset.id)}
                    className="mt-1 shrink-0 cursor-pointer"
                  />
                  <button
                    type="button"
                    onClick={() => controller.setActiveAsset(asset.id)}
                    className="flex-1 min-w-0 flex items-center gap-2 text-left cursor-pointer focus-ring rounded"
                  >
                    <div className="w-10 h-10 rounded-lg bg-n1-surface-recessed border border-n1-border-subtle overflow-hidden shrink-0 flex items-center justify-center">
                      {thumb ? (
                        <img src={thumb} alt={asset.name} className="w-full h-full object-cover" />
                      ) : (
                        <span className="text-[10px] font-mono text-n1-text-muted uppercase">
                          {asset.detectedFormat}
                        </span>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold text-n1-text-primary truncate">
                        {asset.name}
                      </div>
                      <div className="text-[10px] font-mono text-n1-text-muted truncate">
                        {asset.detectedFormat.toUpperCase()}
                        {asset.dimensions ? ` · ${asset.dimensions.width}×${asset.dimensions.height}` : ''}
                        {' · '}
                        {(asset.fileSize / 1024).toFixed(1)} KB
                      </div>
                    </div>
                  </button>
                  <button
                    type="button"
                    aria-label={`Remove ${asset.name}`}
                    onClick={() => controller.removeAsset(asset.id)}
                    className="text-xs text-n1-text-muted hover:text-n1-danger-text px-1 cursor-pointer"
                  >
                    ✕
                  </button>
                </div>

                {/* Status, Warnings, AAE Manual Pairing & Quick Handoff */}
                <div className="flex flex-wrap items-center justify-between gap-1 text-[10px]">
                  <span
                    className={`px-1.5 py-0.5 rounded font-mono uppercase ${
                      asset.status === 'done'
                        ? 'bg-n1-success-soft text-n1-success-text'
                        : asset.status === 'failed'
                        ? 'bg-n1-danger-soft text-n1-danger-text'
                        : asset.status === 'processing'
                        ? 'bg-n1-accent-soft text-n1-accent-text'
                        : 'bg-n1-surface text-n1-text-muted'
                    }`}
                  >
                    {asset.status}
                  </span>
                  {asset.matchedAaeName && (
                    <span className="px-1.5 py-0.5 rounded bg-n1-tools-soft text-n1-tools font-mono">
                      + {asset.matchedAaeName}
                    </span>
                  )}
                  {asset.extensionMismatch && (
                    <span className="px-1.5 py-0.5 rounded bg-n1-warning-soft text-n1-warning-text font-mono">
                      Ext Mismatch
                    </span>
                  )}
                  <div className="flex items-center gap-1.5">
                    {asset.detectedFormat !== 'aae' && (
                      <>
                        <button
                          type="button"
                          onClick={() => onAddToClipboard(asset)}
                          className="text-n1-text-secondary hover:text-n1-text-primary cursor-pointer"
                        >
                          + Shelf
                        </button>
                        <button
                          type="button"
                          onClick={() => onSendToLens(asset)}
                          className="text-n1-accent-text hover:underline cursor-pointer"
                        >
                          Lens
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {asset.errorMessage && (
                  <p className="text-[10px] text-n1-danger-text leading-snug">{asset.errorMessage}</p>
                )}

                {asset.detectedFormat === 'aae' && candidateOriginals.length > 0 && (
                  <select
                    aria-label={`Associate ${asset.name} with original image`}
                    defaultValue=""
                    onChange={e => {
                      if (e.target.value) controller.associateAaeManually(asset.id, e.target.value);
                    }}
                    className="w-full px-2 py-1 rounded border border-n1-warning-border bg-n1-surface text-[10px]"
                  >
                    <option value="">Pair manually with original...</option>
                    {candidateOriginals.map(c => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            );
          })
        )}
        {filtered.length > VIRTUAL_WINDOW && (
          <div className="text-center text-[10px] font-mono text-n1-text-muted py-1">
            Virtualized slice ({visibleSlice.length} of {filtered.length} visible)
          </div>
        )}
      </div>

      {assets.length > 0 && (
        <div className="pt-2 border-t border-n1-border-subtle flex items-center justify-between gap-2">
          {confirmClear ? (
            <div className="flex items-center gap-1.5 w-full justify-between">
              <span className="text-[11px] text-n1-danger-text font-medium">Clear all {assets.length}?</span>
              <div className="flex items-center gap-1">
                <Button
                  size="sm"
                  variant="danger"
                  onClick={() => {
                    controller.clearQueue();
                    setConfirmClear(false);
                  }}
                >
                  Confirm
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setConfirmClear(false)}>
                  Keep
                </Button>
              </div>
            </div>
          ) : (
            <Button size="sm" variant="ghost" onClick={() => setConfirmClear(true)}>
              Clear Queue
            </Button>
          )}
        </div>
      )}
    </aside>
  );
}
