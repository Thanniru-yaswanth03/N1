'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { TOOL_REGISTRY, searchRegisteredTools } from '../../lib/tools/registry';
import { useActivityPreferences } from '../../lib/preferences/activity-store';
import { useCollections } from '../../lib/preferences/collections-store';
import { ToolIcon } from '../tools/ToolIcons';
import type { WorkspaceOpenMode } from '../../lib/workspace/types';
import { cn } from '../../lib/utils';

export function WorkspaceToolLauncherModal({
  open,
  defaultTarget = 'new-tab',
  onClose,
  onSelectTool,
  onOpenCollection,
}: {
  open: boolean;
  defaultTarget?: WorkspaceOpenMode;
  onClose: () => void;
  onSelectTool: (slug: string, target: WorkspaceOpenMode) => void;
  onOpenCollection: (slugs: string[]) => void;
}) {
  const [query, setQuery] = useState('');
  const [targetMode, setTargetMode] = useState<WorkspaceOpenMode>(defaultTarget);
  const { favorites, recentTools } = useActivityPreferences();
  const { collections } = useCollections();
  const closeBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const prevFocus = document.activeElement as HTMLElement | null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
      prevFocus?.focus?.();
    };
  }, [open, onClose]);

  const matches = useMemo(() => {
    const list = query.trim() ? searchRegisteredTools(query) : [...TOOL_REGISTRY];
    return [...list].sort((a, b) => {
      const aFav = favorites.includes(a.slug) ? 1 : 0;
      const bFav = favorites.includes(b.slug) ? 1 : 0;
      if (bFav !== aFav) return bFav - aFav;
      const aRec = recentTools.includes(a.slug) ? 1 : 0;
      const bRec = recentTools.includes(b.slug) ? 1 : 0;
      return bRec - aRec;
    });
  }, [query, favorites, recentTools]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[1150] flex items-end sm:items-center justify-center bg-[var(--n1-backdrop)] backdrop-blur-xs p-0 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Open Tool in Workspace"
      data-testid="workspace-tool-launcher"
    >
      <div
        className="w-full sm:max-w-2xl rounded-t-2xl sm:rounded-2xl bg-n1-surface-raised border border-n1-border shadow-lg overflow-hidden flex flex-col max-h-[88dvh] pb-[env(safe-area-inset-bottom,0px)]"
        onClick={e => e.stopPropagation()}
      >
        <div className="shrink-0 px-4 py-3 border-b border-n1-border-subtle bg-n1-surface flex items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-n1-text-primary">Add Tool to Workspace</h2>
            <p className="text-[11px] text-n1-text-muted">
              Every tool tab runs in its own isolated session instance.
            </p>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Close tool launcher"
            className="min-w-[44px] min-h-[44px] rounded-lg border border-n1-border-subtle bg-n1-surface-recessed text-n1-text-secondary hover:text-n1-text-primary inline-flex items-center justify-center focus-ring cursor-pointer"
          >
            ✕
          </button>
        </div>

        <div className="shrink-0 p-3 border-b border-n1-border-subtle space-y-2.5 bg-n1-surface-recessed/50">
          <input
            type="text"
            value={query}
            onChange={e => setQuery(e.target.value)}
            aria-label="Search registered tools"
            placeholder="Search tools (e.g. JSON, Image Converter, Regex, Cron)..."
            className="w-full min-h-[42px] px-3.5 rounded-xl border border-n1-border bg-n1-surface text-base sm:text-sm text-n1-text-primary placeholder:text-n1-text-muted focus-ring"
            autoFocus
          />

          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="text-[11px] font-mono text-n1-text-muted mr-1">Target:</span>
            {(
              [
                { id: 'new-tab', label: 'New Tab' },
                { id: 'current-tab', label: 'Replace Current' },
                { id: 'split-pane', label: 'Split Pane (Desktop)' },
              ] as const
            ).map(opt => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setTargetMode(opt.id)}
                className={cn(
                  'min-h-[34px] px-2.5 py-1 rounded-lg border text-xs font-medium transition-colors focus-ring cursor-pointer',
                  targetMode === opt.id
                    ? 'bg-n1-accent-soft border-n1-accent-border text-n1-accent-text font-semibold'
                    : 'bg-n1-surface border-n1-border-subtle text-n1-text-secondary hover:text-n1-text-primary'
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-3 space-y-4">
          {collections.length > 0 && !query.trim() && (
            <div className="space-y-2">
              <div className="text-[11px] font-mono uppercase tracking-wider text-n1-text-muted">
                Personal Collections
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {collections.map(col => (
                  <button
                    key={col.id}
                    type="button"
                    onClick={() => {
                      onOpenCollection(col.toolSlugs);
                      onClose();
                    }}
                    className="p-3 rounded-xl border border-n1-border-subtle bg-n1-surface hover:border-n1-accent-border text-left transition-colors focus-ring cursor-pointer"
                  >
                    <div className="text-xs font-semibold text-n1-text-primary truncate">
                      {col.name}
                    </div>
                    <div className="text-[11px] text-n1-text-muted mt-0.5">
                      Open {col.toolSlugs.length} tool(s) cleanly within safe limits
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {matches.map(tool => {
              const isFav = favorites.includes(tool.slug);
              const isHeavy =
                tool.processing.resource.resourceClass === 'media-intensive' ||
                tool.processing.resource.resourceClass === 'memory-intensive';
              return (
                <button
                  key={tool.slug}
                  type="button"
                  onClick={() => {
                    onSelectTool(tool.slug, targetMode);
                    onClose();
                  }}
                  className="p-3 rounded-xl border border-n1-border-subtle bg-n1-surface hover:bg-n1-surface-elevated hover:border-n1-accent-border text-left flex items-start gap-3 transition-colors focus-ring cursor-pointer min-h-[60px]"
                >
                  <div className="w-9 h-9 rounded-lg bg-n1-tools-soft border border-n1-tools-border text-n1-tools flex items-center justify-center shrink-0">
                    <ToolIcon name={tool.icon} className="w-4 h-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-semibold text-n1-text-primary truncate">
                        {tool.title}
                      </span>
                      {isFav && (
                        <span className="text-[10px] text-n1-warning-text shrink-0">★</span>
                      )}
                      {isHeavy && (
                        <span className="text-[9px] font-mono px-1 rounded bg-n1-surface-recessed border border-n1-border-subtle text-n1-text-muted shrink-0">
                          Media
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-n1-text-muted line-clamp-1 mt-0.5">
                      {tool.shortDescription}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
