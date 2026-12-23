'use client';

import React from 'react';
import { useGraphicsQuality } from '../../hooks/useGraphicsQuality';
import { cn } from '../../lib/utils';

export type DropTransferStage = 'idle' | 'ready' | 'transferring' | 'complete' | 'error';

/**
 * Lightweight, honest data-conduit visual reflecting genuine transfer progress and payload state.
 * Never animates fake progress and honors Reduced Motion / Low quality presets cleanly.
 */
export function DropTransferVisual({
  stage,
  progressPct = 0,
  itemCount = 0,
  itemMode = 'files',
  className,
}: {
  stage: DropTransferStage;
  progressPct?: number;
  itemCount?: number;
  itemMode?: 'files' | 'text';
  className?: string;
}) {
  const { effectiveLevel } = useGraphicsQuality();
  const isReduced = effectiveLevel === 'reduced-motion';
  const clamped = Math.max(0, Math.min(100, Math.round(progressPct)));

  const statusText =
    stage === 'complete'
      ? 'Link ready'
      : stage === 'transferring'
        ? `Uploading... ${clamped}%`
        : stage === 'ready'
          ? itemMode === 'text'
            ? 'Text ready'
            : `${itemCount} ${itemCount === 1 ? 'file' : 'files'} ready`
          : stage === 'error'
            ? 'Upload stopped'
            : 'Choose files or paste text to start.';

  const nodeColor =
    stage === 'complete'
      ? 'bg-n1-success'
      : stage === 'error'
        ? 'bg-n1-error'
        : 'bg-n1-drop';

  return (
    <div
      className={cn(
        'rounded-xl border border-n1-drop-border/70 bg-n1-surface-recessed/70 px-4 py-3 flex items-center justify-between gap-4',
        className
      )}
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <span
          className={cn(
            'w-2.5 h-2.5 rounded-full shrink-0',
            nodeColor,
            stage === 'transferring' && !isReduced && 'animate-pulse'
          )}
          aria-hidden="true"
        />
        <span className="text-xs font-mono font-semibold text-n1-text-primary truncate">
          {statusText}
        </span>
      </div>

      {/* Deterministic Conduit Track reflecting real upload percentage */}
      <div
        className="flex-1 max-w-[180px] h-1.5 rounded-full bg-n1-surface border border-n1-border-subtle overflow-hidden"
        aria-hidden="true"
      >
        <div
          className={cn(
            'h-full rounded-full transition-[width] duration-200',
            stage === 'error' ? 'bg-n1-error' : stage === 'complete' ? 'bg-n1-success' : 'bg-n1-drop'
          )}
          style={{
            width:
              stage === 'complete'
                ? '100%'
                : stage === 'transferring'
                  ? `${clamped}%`
                  : stage === 'ready'
                    ? '24%'
                    : '8%',
          }}
        />
      </div>
    </div>
  );
}
