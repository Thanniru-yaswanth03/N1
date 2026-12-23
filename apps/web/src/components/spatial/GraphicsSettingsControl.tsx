'use client';

import React, { useEffect, useState } from 'react';
import { useGraphicsQuality } from '../../hooks/useGraphicsQuality';
import { GRAPHICS_PRESET_SPECS } from '../../lib/graphics/quality-controller';
import type { GraphicsPreference, QualityReductionReason } from '../../lib/graphics/types';
import { cn } from '../../lib/utils';

const PREFERENCE_OPTIONS: Array<{
  value: GraphicsPreference;
  label: string;
  description: string;
}> = [
  {
    value: 'auto',
    label: 'Auto',
    description: 'Adapts dynamically to GPU support, frame pacing, battery & active workers.',
  },
  {
    value: 'ultra',
    label: 'Ultra',
    description: 'High-detail 3D spatial geometry, procedural shaders, lighting & particles.',
  },
  {
    value: 'high',
    label: 'High',
    description: 'Balanced 3D core, shader ring & capped DPR for crisp desktop/tablet rendering.',
  },
  {
    value: 'balanced',
    label: 'Balanced',
    description: 'Lightweight 3D core with low DPR & particle budget for laptops & mobile.',
  },
  {
    value: 'low',
    label: 'Low',
    description: 'Vector SVG & CSS depth only; disables WebGL loops to save battery & CPU.',
  },
  {
    value: 'reduced-motion',
    label: 'Reduced Motion',
    description: 'Static architectural SVG artwork with continuous spatial motion disabled.',
  },
];

const REASON_LABELS: Record<QualityReductionReason, string> = {
  none: 'Nominal',
  'reduced-motion-os': 'OS Reduced Motion active',
  'webgl-unavailable': 'WebGL unavailable (SVG fallback)',
  'webgl-context-lost': 'WebGL context lost (SVG fallback)',
  'save-data': 'Network Save-Data preference',
  'heavy-workload': 'Yielding to active local batch Worker',
  'performance-adaptation': 'Auto-reduced from sustained slow frames',
};

/**
 * Accessible Graphics Quality selector available as a compact Navbar popover
 * or full interactive settings panel inside /design-system and mobile drawers.
 */
export function GraphicsSettingsControl({
  variant = 'popover',
  className,
  triggerClassName,
  triggerContent,
}: {
  variant?: 'popover' | 'panel';
  className?: string;
  triggerClassName?: string;
  triggerContent?: React.ReactNode;
}) {
  const {
    preference,
    effectiveLevel,
    presetSpec,
    webglAvailable,
    webglFailed,
    temporarilyReduced,
    reductionReason,
    capabilities,
    fpsEstimate,
    setPreference,
    resetPreference,
  } = useGraphicsQuality();

  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  if (variant === 'panel') {
    return (
      <div
        className={cn(
          'rounded-2xl border border-n1-border bg-n1-surface p-4 sm:p-5 space-y-4',
          className
        )}
        data-testid="graphics-settings-panel"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-sm font-display font-bold text-n1-text-primary">
              Adaptive 3D &amp; Motion Quality
            </h3>
            <p className="text-xs text-n1-text-secondary mt-0.5">
              Controls N1 Spatial Core geometry, WebGL shader passes, particle budgets, and transitions.
            </p>
          </div>
          <button
            type="button"
            onClick={resetPreference}
            disabled={preference === 'auto'}
            className="min-h-[36px] px-3 py-1.5 rounded-lg border border-n1-border bg-n1-surface-raised text-xs font-semibold text-n1-text-secondary hover:text-n1-text-primary disabled:opacity-45 disabled:pointer-events-none transition-colors focus-ring cursor-pointer"
          >
            Reset to Auto
          </button>
        </div>

        {/* Status Summary Badges */}
        <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
          <span className="px-2.5 py-1 rounded-md bg-n1-accent-soft border border-n1-accent-border text-n1-accent-text font-semibold">
            Selected: {preference === 'auto' ? 'Auto' : GRAPHICS_PRESET_SPECS[preference].label}
          </span>
          <span className="px-2.5 py-1 rounded-md bg-n1-surface-raised border border-n1-border text-n1-text-primary">
            Effective: {presetSpec.label}
          </span>
          <span
            className={cn(
              'px-2.5 py-1 rounded-md border',
              webglAvailable && !webglFailed
                ? 'bg-n1-success-soft border-n1-success-border text-n1-success-text'
                : 'bg-n1-warning-soft border-n1-warning-border text-n1-warning-text'
            )}
          >
            WebGL: {webglFailed ? 'Context Fallback' : webglAvailable ? 'Available' : 'Unsupported'}
          </span>
          {capabilities.prefersReducedMotion && (
            <span className="px-2.5 py-1 rounded-md bg-n1-info-soft border border-n1-info-border text-n1-info-text">
              OS Reduced Motion
            </span>
          )}
          {temporarilyReduced && (
            <span className="px-2.5 py-1 rounded-md bg-n1-warning-soft border border-n1-warning-border text-n1-warning-text">
              Reduced: {REASON_LABELS[reductionReason]}
            </span>
          )}
          {fpsEstimate !== null && presetSpec.enableWebGL && (
            <span className="px-2.5 py-1 rounded-md bg-n1-surface-recessed border border-n1-border-subtle text-n1-text-secondary">
              Observed ~{fpsEstimate} FPS
            </span>
          )}
        </div>

        {/* Option Selector Grid (auto-fits cleanly inside narrow drawers or wide pages) */}
        <div
          className="grid grid-cols-[repeat(auto-fit,minmax(175px,1fr))] gap-2.5"
          role="radiogroup"
          aria-label="Graphics quality preset"
        >
          {PREFERENCE_OPTIONS.map(opt => {
            const active = preference === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => setPreference(opt.value)}
                className={cn(
                  'min-h-[64px] min-w-0 text-left p-3 rounded-xl border transition-colors focus-ring cursor-pointer',
                  active
                    ? 'border-n1-accent bg-n1-accent-soft/80'
                    : 'border-n1-border-subtle bg-n1-surface-recessed/70 hover:bg-n1-surface-raised hover:border-n1-border'
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-n1-text-primary">{opt.label}</span>
                  {active && <span className="w-2 h-2 rounded-full bg-n1-accent shrink-0" aria-hidden="true" />}
                </div>
                <p className="text-[11px] text-n1-text-secondary mt-1 leading-snug break-words">
                  {opt.description}
                </p>
              </button>
            );
          })}
        </div>

        <div className="text-[11px] font-mono text-n1-text-muted flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 border-t border-n1-border-subtle">
          <span>Active Profile: {effectiveLevel}</span>
          <span>DPR Cap: {presetSpec.maxDpr}x</span>
          <span>Particles: {presetSpec.particleCount}</span>
          <span>Shaders: {presetSpec.enableShaders ? 'On' : 'Off'}</span>
        </div>
      </div>
    );
  }

  // Compact Navbar Popover Trigger + Menu
  return (
    <div className={cn('relative', className)}>
      <button
        type="button"
        onClick={() => setOpen(v => !v)}
        aria-label={`Graphics quality: ${preference} (effective ${effectiveLevel}). Click to configure.`}
        aria-expanded={open}
        aria-haspopup="menu"
        title={`Graphics: ${presetSpec.label}`}
        className={
          triggerClassName ||
          'min-w-[40px] min-h-[40px] px-2.5 py-1.5 inline-flex items-center justify-center gap-1.5 text-n1-text-secondary hover:text-n1-text-primary rounded-lg hover:bg-n1-surface-raised border border-n1-border-subtle transition-colors duration-150 focus-ring cursor-pointer'
        }
      >
        {triggerContent || (
          <>
            <svg className="w-4 h-4 text-n1-board shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14 10l-2 1m0 0l-2-1m2 1v2.5M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
            </svg>
            <span className="hidden xl:inline text-[11px] font-mono font-semibold text-n1-text-secondary">
              {presetSpec.label}
            </span>
          </>
        )}
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-dropdown" onClick={() => setOpen(false)} />
          <div
            role="menu"
            aria-label="Graphics quality selector"
            className="absolute right-0 mt-2 w-[300px] max-w-[calc(100vw-24px)] max-h-[calc(100dvh-96px)] overflow-y-auto overscroll-contain rounded-xl bg-n1-surface border border-n1-border shadow-2xl p-2 z-popover n1-slide-down space-y-1.5"
          >
            <div className="px-2 py-1.5 border-b border-n1-border-subtle flex items-center justify-between gap-2">
              <div>
                <div className="text-xs font-bold text-n1-text-primary">Graphics Quality</div>
                <div className="text-[10px] font-mono text-n1-text-muted">
                  Effective: {presetSpec.label} • WebGL {webglAvailable && !webglFailed ? 'On' : 'SVG Fallback'}
                </div>
              </div>
              {preference !== 'auto' && (
                <button
                  type="button"
                  onClick={() => resetPreference()}
                  className="text-[10px] font-mono font-semibold text-n1-accent-text hover:underline cursor-pointer"
                >
                  Reset
                </button>
              )}
            </div>

            {temporarilyReduced && (
              <div className="mx-1 px-2 py-1.5 rounded-lg bg-n1-warning-soft border border-n1-warning-border text-[10px] text-n1-warning-text leading-snug">
                Adjusted automatically: {REASON_LABELS[reductionReason]}
              </div>
            )}

            <div className="space-y-0.5">
              {PREFERENCE_OPTIONS.map(opt => {
                const selected = preference === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="menuitemradio"
                    aria-checked={selected}
                    onClick={() => {
                      setPreference(opt.value);
                      setOpen(false);
                    }}
                    className={cn(
                      'w-full flex items-start justify-between gap-2 px-2.5 py-2 rounded-lg text-left transition-colors focus-ring cursor-pointer',
                      selected
                        ? 'bg-n1-accent-soft text-n1-accent-text'
                        : 'text-n1-text-secondary hover:text-n1-text-primary hover:bg-n1-surface-overlay'
                    )}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold leading-none">{opt.label}</div>
                      <div className="text-[10px] text-n1-text-muted mt-1 leading-tight">
                        {opt.description}
                      </div>
                    </div>
                    {selected && (
                      <span className="w-1.5 h-1.5 rounded-full bg-n1-accent shrink-0 mt-1" aria-hidden="true" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
