'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Button } from '../ui/Button';
import { Badge } from '../ui/Badge';
import { useWorkflowLibrary } from '../../lib/flow/library-store';
import type { OperationPresetCategory, OperationPresetRecord } from '../../lib/flow/presets-types';

export interface StudioPresetsPopoverProps {
  category: OperationPresetCategory;
  onApplyPreset?: (preset: OperationPresetRecord) => void;
}

export function StudioPresetsPopover({ category, onApplyPreset }: StudioPresetsPopoverProps) {
  const { presets } = useWorkflowLibrary();
  const [open, setOpen] = useState(false);

  const matching = presets.filter(p => p.category === category);

  return (
    <div className="relative inline-block">
      <Button
        type="button"
        size="sm"
        variant="ghost"
        onClick={() => setOpen(v => !v)}
        aria-expanded={open}
      >
        Presets ({matching.length})
      </Button>

      {open && (
        <div
          role="dialog"
          aria-label={`${category} presets`}
          className="absolute right-0 mt-1.5 z-40 w-72 rounded-xl border border-n1-border bg-n1-surface p-3 shadow-xl text-xs space-y-2"
        >
          <div className="flex items-center justify-between border-b border-n1-border pb-1.5">
            <span className="font-semibold text-n1-text uppercase tracking-wider text-[10px]">
              {category} Presets
            </span>
            <Link
              href="/flow?tab=presets"
              onClick={() => setOpen(false)}
              className="text-[11px] font-medium text-n1-accent hover:underline"
            >
              Manage in Flow
            </Link>
          </div>

          {matching.length === 0 ? (
            <p className="text-[11px] text-n1-text-muted">No saved presets for this category yet.</p>
          ) : (
            <ul className="space-y-1.5 max-h-56 overflow-y-auto">
              {matching.map(preset => (
                <li
                  key={preset.id}
                  className="rounded-lg border border-n1-border/80 bg-n1-bg/50 p-2 space-y-1"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-medium text-n1-text truncate">
                      {preset.favorite ? '★ ' : ''}
                      {preset.name}
                    </span>
                    <Badge variant="muted">{preset.targetNodeTypeId.replace('flow.', '')}</Badge>
                  </div>
                  <p className="text-[10px] text-n1-text-muted line-clamp-2">{preset.description}</p>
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
                      className="inline-block text-[10px] font-medium text-n1-accent hover:underline"
                    >
                      Configure &amp; Run in Flow
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          )}

          <div className="flex justify-end pt-1 border-t border-n1-border">
            <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)}>
              Close
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
