'use client';

import React from 'react';
import { PortalSpatialAperture } from '../brand/Graphics';
import type { BrandPillar } from '../brand/BrandLogo';
import type { EffectiveGraphicsLevel } from '../../lib/graphics/types';
import { cn } from '../../lib/utils';

const PILLAR_HIGHLIGHT_BORDER: Record<BrandPillar, string> = {
  core: 'border-n1-border',
  drop: 'border-n1-drop-border',
  board: 'border-n1-board-border',
  duel: 'border-n1-duel-border',
  tools: 'border-n1-tools-border',
};

/**
 * Progressive SVG & CSS spatial fallback rendered immediately on SSR, on Low / Reduced Motion
 * presets, and automatically whenever WebGL initialization or context restoration fails.
 */
export function SceneFallback({
  selectedPillar = 'core',
  effectiveLevel = 'low',
  pointerOffset = { x: 0, y: 0 },
  statusLabel,
  className,
}: {
  selectedPillar?: BrandPillar;
  effectiveLevel?: EffectiveGraphicsLevel;
  pointerOffset?: { x: number; y: number };
  statusLabel?: string;
  className?: string;
}) {
  const allowCssTilt = effectiveLevel !== 'reduced-motion';
  const tiltTransform = allowCssTilt
    ? `perspective(920px) rotateX(${(-pointerOffset.y * 5).toFixed(2)}deg) rotateY(${(pointerOffset.x * 6).toFixed(2)}deg)`
    : undefined;

  return (
    <div
      className={cn(
        'relative w-full h-full flex items-center justify-center rounded-2xl border bg-n1-surface-recessed/50 p-3 sm:p-4 transition-[border-color,transform] duration-200 ease-out overflow-hidden',
        PILLAR_HIGHLIGHT_BORDER[selectedPillar],
        className
      )}
      style={tiltTransform ? { transform: tiltTransform } : undefined}
    >
      <PortalSpatialAperture className="max-w-[420px]" />
      {statusLabel && (
        <span className="sr-only" role="status">
          {statusLabel}
        </span>
      )}
    </div>
  );
}
