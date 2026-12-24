'use client';

import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { Button } from '../ui/Button';
import { Badge } from '../ui/Badge';
import { useWorkflowLibrary } from '../../lib/flow/library-store';
import { useModalFocusTrap } from '../../hooks/useModalFocusTrap';
import type { OperationPresetCategory, OperationPresetRecord } from '../../lib/flow/presets-types';

export interface StudioPresetsPopoverProps {
  category: OperationPresetCategory;
  onApplyPreset?: (preset: OperationPresetRecord) => void;
}

const VIEWPORT_GUTTER = 12;
const DESKTOP_WIDTH = 304;

export function StudioPresetsPopover({ category, onApplyPreset }: StudioPresetsPopoverProps) {
  const { presets } = useWorkflowLibrary();
  const [open, setOpen] = useState(false);
  const [isMobileSheet, setIsMobileSheet] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number; maxHeight: number }>({
    top: 72,
    left: VIEWPORT_GUTTER,
    maxHeight: 360,
  });
  const triggerWrapRef = useRef<HTMLDivElement | null>(null);
  const dialogRef = useModalFocusTrap<HTMLDivElement>(open, () => setOpen(false));

  const matching = presets.filter(p => p.category === category);

  const recomputePosition = useCallback(() => {
    if (typeof window === 'undefined') return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const narrow = vw < 640;
    setIsMobileSheet(narrow);
    if (narrow) return;

    const trigger = triggerWrapRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();

    const width = Math.min(DESKTOP_WIDTH, vw - VIEWPORT_GUTTER * 2);
    // Align right edge to trigger right edge, then strictly clamp inside viewport gutters
    const idealLeft = rect.right - width;
    const left = Math.max(VIEWPORT_GUTTER, Math.min(idealLeft, vw - width - VIEWPORT_GUTTER));

    const spaceBelow = vh - rect.bottom - VIEWPORT_GUTTER - 6;
    const spaceAbove = rect.top - VIEWPORT_GUTTER - 6;
    const preferredMax = 380;

    if (spaceBelow >= 180 || spaceBelow >= spaceAbove) {
      setCoords({
        top: Math.max(VIEWPORT_GUTTER, rect.bottom + 6),
        left,
        maxHeight: Math.max(140, Math.min(preferredMax, spaceBelow)),
      });
    } else {
      const maxH = Math.max(140, Math.min(preferredMax, spaceAbove));
      setCoords({
        top: Math.max(VIEWPORT_GUTTER, rect.top - maxH - 6),
        left,
        maxHeight: maxH,
      });
    }
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    recomputePosition();
  }, [open, recomputePosition]);

  useEffect(() => {
    if (!open) return;
    const onResizeOrScroll = () => recomputePosition();
    window.addEventListener('resize', onResizeOrScroll, { passive: true });
    window.addEventListener('scroll', onResizeOrScroll, { passive: true, capture: true });
    return () => {
      window.removeEventListener('resize', onResizeOrScroll);
      window.removeEventListener('scroll', onResizeOrScroll, { capture: true });
    };
  }, [open, recomputePosition]);

  const panelBody = (
    <>
      <div className="flex items-center justify-between gap-2 border-b border-n1-border pb-2 shrink-0">
        <span className="font-semibold text-n1-text-primary uppercase tracking-wider text-[10px] truncate">
          {category} Presets
        </span>
        <Link
          href="/flow?tab=presets"
          onClick={() => setOpen(false)}
          className="text-[11px] font-medium text-n1-accent-text hover:underline shrink-0"
        >
          Manage in Flow
        </Link>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain space-y-1.5 pr-0.5">
        {matching.length === 0 ? (
          <p className="text-[11px] text-n1-text-muted py-2">
            No saved presets for this category yet.
          </p>
        ) : (
          <ul className="space-y-1.5">
            {matching.map(preset => (
              <li
                key={preset.id}
                className="rounded-lg border border-n1-border/80 bg-n1-bg/50 p-2.5 space-y-1.5 min-w-0"
              >
                <div className="flex flex-wrap items-start justify-between gap-1.5 min-w-0">
                  <span className="font-medium text-n1-text-primary break-words [overflow-wrap:anywhere] min-w-0 flex-1">
                    {preset.favorite ? '★ ' : ''}
                    {preset.name}
                  </span>
                  <Badge variant="muted" className="shrink-0">
                    {preset.targetNodeTypeId.replace('flow.', '')}
                  </Badge>
                </div>
                <p className="text-[11px] text-n1-text-muted break-words line-clamp-3">
                  {preset.description}
                </p>
                {onApplyPreset ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    className="w-full"
                    onClick={() => {
                      onApplyPreset(preset);
                      setOpen(false);
                    }}
                  >
                    Apply Preset
                  </Button>
                ) : (
                  <Link
                    href="/flow?tab=presets"
                    onClick={() => setOpen(false)}
                    className="inline-flex items-center min-h-[32px] text-[11px] font-medium text-n1-accent-text hover:underline"
                  >
                    Configure &amp; Run in Flow
                  </Link>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="flex justify-end pt-2 border-t border-n1-border shrink-0">
        <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)}>
          Close
        </Button>
      </div>
    </>
  );

  return (
    <div ref={triggerWrapRef} className="relative inline-block">
      <Button
        type="button"
        size="sm"
        variant="ghost"
        onClick={() => setOpen(v => !v)}
        aria-expanded={open}
        aria-haspopup="dialog"
      >
        Presets ({matching.length})
      </Button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <>
            <div
              className={
                isMobileSheet
                  ? 'fixed inset-0 z-[70] bg-n1-backdrop backdrop-blur-xs'
                  : 'fixed inset-0 z-[70]'
              }
              onClick={() => setOpen(false)}
              aria-hidden="true"
            />
            {isMobileSheet ? (
              <div
                ref={dialogRef}
                role="dialog"
                aria-modal="true"
                aria-label={`${category} presets`}
                tabIndex={-1}
                className="fixed inset-x-0 bottom-0 z-[75] max-h-[76dvh] flex flex-col gap-2.5 rounded-t-2xl border-t border-n1-border bg-n1-surface p-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] shadow-2xl text-xs outline-none"
              >
                {panelBody}
              </div>
            ) : (
              <div
                ref={dialogRef}
                role="dialog"
                aria-modal="true"
                aria-label={`${category} presets`}
                tabIndex={-1}
                style={{
                  top: `${coords.top}px`,
                  left: `${coords.left}px`,
                  width: `min(${DESKTOP_WIDTH}px, calc(100vw - ${VIEWPORT_GUTTER * 2}px))`,
                  maxHeight: `${coords.maxHeight}px`,
                }}
                className="fixed z-[75] flex flex-col gap-2 rounded-xl border border-n1-border bg-n1-surface p-3 shadow-2xl text-xs outline-none"
              >
                {panelBody}
              </div>
            )}
          </>,
          document.body
        )}
    </div>
  );
}
