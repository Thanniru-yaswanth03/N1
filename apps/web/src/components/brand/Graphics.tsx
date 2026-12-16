import React from 'react';
import { cn } from '../../lib/utils';
import { BrandPillar } from './BrandLogo';

/**
 * Spatial architectural aperture artwork for the Portal workspace hero.
 * Pure SVG with semantic CSS variables so both Light and Dark themes render crisply
 * and serve as a lightweight structural anchor for Phase 03 progressive 3D enhancement.
 */
export function PortalSpatialAperture({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        'relative w-full aspect-[4/3] max-w-[460px] mx-auto select-none pointer-events-none',
        className
      )}
      aria-hidden="true"
    >
      <svg viewBox="0 0 440 330" fill="none" xmlns="http://www.w3.org/2000/svg" className="w-full h-full">
        {/* Calibrated Drafting Frame */}
        <rect
          x="12"
          y="12"
          width="416"
          height="306"
          rx="18"
          fill="var(--n1-surface)"
          stroke="var(--n1-border)"
          strokeWidth="1.25"
        />

        {/* Hairline Coordinate Grid */}
        <g stroke="var(--n1-border-subtle)" strokeWidth="1">
          <line x1="12" y1="88" x2="428" y2="88" />
          <line x1="12" y1="165" x2="428" y2="165" />
          <line x1="12" y1="242" x2="428" y2="242" />
          <line x1="116" y1="12" x2="116" y2="318" />
          <line x1="220" y1="12" x2="220" y2="318" />
          <line x1="324" y1="12" x2="324" y2="318" />
        </g>

        {/* Perspective Layered Security Plane 1 */}
        <path
          d="M72 204L220 128L368 204L220 280L72 204Z"
          fill="var(--n1-surface-recessed)"
          stroke="var(--n1-border-strong)"
          strokeWidth="1.25"
        />

        {/* Perspective Layered Canvas Plane 2 */}
        <path
          d="M96 164L220 98L344 164L220 230L96 164Z"
          fill="var(--n1-surface-raised)"
          stroke="var(--n1-accent-border)"
          strokeWidth="1.5"
        />

        {/* Central Spatial Instrument Cube / Aperture */}
        <path
          d="M152 126L220 90L288 126L220 162L152 126Z"
          fill="var(--n1-accent-soft)"
          stroke="var(--n1-accent)"
          strokeWidth="1.5"
        />
        <path
          d="M152 126V172L220 208V162L152 126Z"
          fill="var(--n1-surface)"
          stroke="var(--n1-border-strong)"
          strokeWidth="1.25"
        />
        <path
          d="M288 126V172L220 208V162L288 126Z"
          fill="var(--n1-surface-overlay)"
          stroke="var(--n1-border-strong)"
          strokeWidth="1.25"
        />

        {/* Four Pillar Telemetry Nodes & Vector Bridges */}
        <line x1="86" y1="64" x2="178" y2="112" stroke="var(--n1-pillar-drop)" strokeWidth="1.5" strokeDasharray="3 3" />
        <line x1="354" y1="64" x2="262" y2="112" stroke="var(--n1-pillar-board)" strokeWidth="1.5" strokeDasharray="3 3" />
        <line x1="86" y1="264" x2="165" y2="188" stroke="var(--n1-pillar-duel)" strokeWidth="1.5" strokeDasharray="3 3" />
        <line x1="354" y1="264" x2="275" y2="188" stroke="var(--n1-pillar-tools)" strokeWidth="1.5" strokeDasharray="3 3" />

        {/* Node Cards */}
        <g>
          <rect x="44" y="42" width="84" height="34" rx="8" fill="var(--n1-surface)" stroke="var(--n1-pillar-drop-border)" />
          <circle cx="58" cy="59" r="4" fill="var(--n1-pillar-drop)" />
          <rect x="69" y="55" width="42" height="8" rx="2" fill="var(--n1-text-primary)" fillOpacity="0.82" />
        </g>

        <g>
          <rect x="312" y="42" width="84" height="34" rx="8" fill="var(--n1-surface)" stroke="var(--n1-pillar-board-border)" />
          <circle cx="326" cy="59" r="4" fill="var(--n1-pillar-board)" />
          <rect x="337" y="55" width="42" height="8" rx="2" fill="var(--n1-text-primary)" fillOpacity="0.82" />
        </g>

        <g>
          <rect x="44" y="250" width="84" height="34" rx="8" fill="var(--n1-surface)" stroke="var(--n1-pillar-duel-border)" />
          <circle cx="58" cy="267" r="4" fill="var(--n1-pillar-duel)" />
          <rect x="69" y="263" width="42" height="8" rx="2" fill="var(--n1-text-primary)" fillOpacity="0.82" />
        </g>

        <g>
          <rect x="312" y="250" width="84" height="34" rx="8" fill="var(--n1-surface)" stroke="var(--n1-pillar-tools-border)" />
          <circle cx="326" cy="267" r="4" fill="var(--n1-pillar-tools)" />
          <rect x="337" y="263" width="42" height="8" rx="2" fill="var(--n1-text-primary)" fillOpacity="0.82" />
        </g>

        {/* Optical Corner Reticles */}
        <path d="M24 34V24H34M406 24H416V34M24 296V306H34M406 306H416V296" stroke="var(--n1-text-muted)" strokeWidth="1.5" strokeLinecap="square" />
        <circle cx="220" cy="126" r="4.5" fill="var(--n1-accent)" />
      </svg>
    </div>
  );
}

/**
 * Distinct Studio Motif SVG per pillar.
 */
const PILLAR_SIZE_CLASS = {
  sm: 'w-12 h-7',
  md: 'w-16 h-10',
  lg: 'w-20 h-12',
} as const;

export function PillarMotif({
  pillar,
  size = 'md',
  className,
}: {
  pillar: Exclude<BrandPillar, 'core'>;
  size?: keyof typeof PILLAR_SIZE_CLASS;
  className?: string;
}) {
  const sizeClass = PILLAR_SIZE_CLASS[size];
  if (pillar === 'drop') {
    return (
      <svg viewBox="0 0 64 40" fill="none" className={cn(sizeClass, 'shrink-0', className)} aria-hidden="true">
        <rect x="2" y="6" width="22" height="28" rx="5" fill="var(--n1-pillar-drop-soft)" stroke="var(--n1-pillar-drop-border)" />
        <path d="M28 20H40M36 16L40 20L36 24" stroke="var(--n1-pillar-drop)" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
        <rect x="44" y="9" width="18" height="22" rx="4" fill="var(--n1-surface-recessed)" stroke="var(--n1-border-strong)" />
        <circle cx="13" cy="20" r="3" fill="var(--n1-pillar-drop)" />
      </svg>
    );
  }
  if (pillar === 'board') {
    return (
      <svg viewBox="0 0 64 40" fill="none" className={cn(sizeClass, 'shrink-0', className)} aria-hidden="true">
        <rect x="4" y="5" width="56" height="30" rx="5" fill="var(--n1-pillar-board-soft)" stroke="var(--n1-pillar-board-border)" />
        <path d="M13 27C19 14 27 28 36 15C41 10 47 22 52 17" stroke="var(--n1-pillar-board)" strokeWidth="2" strokeLinecap="round" />
        <rect x="12" y="10" width="12" height="7" rx="1.5" stroke="var(--n1-text-secondary)" strokeWidth="1.2" />
      </svg>
    );
  }
  if (pillar === 'duel') {
    return (
      <svg viewBox="0 0 64 40" fill="none" className={cn(sizeClass, 'shrink-0', className)} aria-hidden="true">
        <circle cx="22" cy="20" r="12" fill="var(--n1-pillar-duel-soft)" stroke="var(--n1-pillar-duel-border)" />
        <circle cx="42" cy="20" r="12" fill="var(--n1-surface-recessed)" stroke="var(--n1-border-strong)" />
        <path d="M32 10L29 20H35L32 30" stroke="var(--n1-pillar-duel)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 64 40" fill="none" className={cn(sizeClass, 'shrink-0', className)} aria-hidden="true">
      <rect x="4" y="6" width="24" height="28" rx="4" fill="var(--n1-surface-recessed)" stroke="var(--n1-border-strong)" />
      <rect x="36" y="6" width="24" height="28" rx="4" fill="var(--n1-pillar-tools-soft)" stroke="var(--n1-pillar-tools-border)" />
      <path d="M10 14H22M10 20H18M42 15H54M42 22H50" stroke="var(--n1-pillar-tools)" strokeWidth="1.75" strokeLinecap="round" />
    </svg>
  );
}

export function EmptyVaultGraphic({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 72 56" fill="none" className={cn('w-16 h-12', className)} aria-hidden="true">
      <rect x="8" y="10" width="56" height="36" rx="8" fill="var(--n1-surface-recessed)" stroke="var(--n1-border-strong)" strokeWidth="1.5" />
      <path d="M8 22H24L28 28H44L48 22H64" stroke="var(--n1-accent)" strokeWidth="1.5" strokeLinejoin="round" />
      <circle cx="36" cy="16" r="2.5" fill="var(--n1-text-muted)" />
    </svg>
  );
}

export function SignalFaultGraphic({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 72 56" fill="none" className={cn('w-16 h-12', className)} aria-hidden="true">
      <polygon
        points="36,6 64,48 8,48"
        fill="var(--n1-error-soft)"
        stroke="var(--n1-error-border)"
        strokeWidth="1.75"
        strokeLinejoin="round"
      />
      <line x1="36" y1="21" x2="36" y2="33" stroke="var(--n1-error-text)" strokeWidth="2.25" strokeLinecap="round" />
      <circle cx="36" cy="40" r="1.75" fill="var(--n1-error-text)" />
    </svg>
  );
}
