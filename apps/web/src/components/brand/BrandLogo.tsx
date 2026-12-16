import React from 'react';
import { cn } from '../../lib/utils';

export type BrandPillar = 'core' | 'drop' | 'board' | 'duel' | 'tools';
export type BrandThemeVariant = 'auto' | 'dark' | 'light' | 'monochrome' | 'high-contrast';

export interface BrandMarkProps {
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  pillar?: BrandPillar;
  themeVariant?: BrandThemeVariant;
  className?: string;
}

export interface BrandLogoProps extends BrandMarkProps {
  showText?: boolean;
  showStudioBadge?: boolean;
}

const sizeMap = {
  xs: { px: 20, box: 'w-5 h-5 rounded-md', text: 'text-xs', gap: 'gap-1.5' },
  sm: { px: 26, box: 'w-7 h-7 rounded-lg', text: 'text-sm', gap: 'gap-2' },
  md: { px: 32, box: 'w-8 h-8 rounded-[10px]', text: 'text-lg sm:text-[19px]', gap: 'gap-2.5' },
  lg: { px: 40, box: 'w-10 h-10 rounded-xl', text: 'text-xl sm:text-2xl', gap: 'gap-3' },
  xl: { px: 56, box: 'w-14 h-14 rounded-2xl', text: 'text-3xl sm:text-4xl', gap: 'gap-3.5' },
};

const pillarConfig: Record<
  BrandPillar,
  { accentColor: string; label?: string; badgeClass: string }
> = {
  core: {
    accentColor: 'var(--n1-accent)',
    badgeClass: '',
  },
  drop: {
    accentColor: 'var(--n1-pillar-drop)',
    label: 'Drop',
    badgeClass: 'bg-n1-drop-soft border-n1-drop-border text-n1-drop',
  },
  board: {
    accentColor: 'var(--n1-pillar-board)',
    label: 'Board',
    badgeClass: 'bg-n1-board-soft border-n1-board-border text-n1-board',
  },
  duel: {
    accentColor: 'var(--n1-pillar-duel)',
    label: 'Duel',
    badgeClass: 'bg-n1-duel-soft border-n1-duel-border text-n1-duel',
  },
  tools: {
    accentColor: 'var(--n1-pillar-tools)',
    label: 'Tools',
    badgeClass: 'bg-n1-tools-soft border-n1-tools-border text-n1-tools',
  },
};

export function BrandMark({
  size = 'md',
  pillar = 'core',
  themeVariant = 'auto',
  className,
}: BrandMarkProps) {
  const s = sizeMap[size];
  const cfg = pillarConfig[pillar];

  const surfaceStyles: Record<BrandThemeVariant, { container: string; nStroke: string; oneStroke: string; dotColor: string }> = {
    auto: {
      container: 'bg-n1-surface-raised border-n1-border-strong shadow-sm',
      nStroke: 'var(--n1-text-primary)',
      oneStroke: cfg.accentColor,
      dotColor: cfg.accentColor,
    },
    dark: {
      container: 'bg-[#11131B] border-[#2C3144] shadow-sm',
      nStroke: '#F2F4FA',
      oneStroke: cfg.accentColor,
      dotColor: cfg.accentColor,
    },
    light: {
      container: 'bg-white border-[#CBD5E1] shadow-sm',
      nStroke: '#0E111B',
      oneStroke: cfg.accentColor,
      dotColor: cfg.accentColor,
    },
    monochrome: {
      container: 'bg-transparent border-current',
      nStroke: 'currentColor',
      oneStroke: 'currentColor',
      dotColor: 'currentColor',
    },
    'high-contrast': {
      container: 'bg-[#000000] border-2 border-[#FFFFFF]',
      nStroke: '#FFFFFF',
      oneStroke: '#FFD400',
      dotColor: '#FFD400',
    },
  };

  const palette = surfaceStyles[themeVariant];

  return (
    <span
      className={cn(
        'relative inline-flex items-center justify-center border shrink-0 transition-transform duration-150 group-hover:scale-[1.03]',
        s.box,
        palette.container,
        className
      )}
      aria-hidden="true"
    >
      <svg
        width={Math.round(s.px * 0.68)}
        height={Math.round(s.px * 0.68)}
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        {/* Outer precision corner bracket */}
        <path
          d="M5 9V5H9M23 5H27V9M5 23V27H9"
          stroke={palette.nStroke}
          strokeOpacity={themeVariant === 'high-contrast' ? 0.9 : 0.28}
          strokeWidth="1.6"
          strokeLinecap="square"
        />
        {/* Sharp geometric N glyph */}
        <path
          d="M7.5 23.5V8.5L16.5 23.5V8.5"
          stroke={palette.nStroke}
          strokeWidth="2.8"
          strokeLinecap="square"
          strokeLinejoin="miter"
        />
        {/* Cantilevered precision 1 blade */}
        <path
          d="M21 11.5L24.5 8.5V23.5"
          stroke={palette.oneStroke}
          strokeWidth="2.8"
          strokeLinecap="square"
          strokeLinejoin="miter"
        />
        {/* Active telemetry reticle pip */}
        <rect x="23" y="23.5" width="3.5" height="3.5" rx="0.75" fill={palette.dotColor} />
      </svg>
    </span>
  );
}

export function BrandLogo({
  size = 'md',
  showText = true,
  showStudioBadge = true,
  pillar = 'core',
  themeVariant = 'auto',
  className,
}: BrandLogoProps) {
  const s = sizeMap[size];
  const cfg = pillarConfig[pillar];

  const wordmarkClass =
    themeVariant === 'dark'
      ? 'text-[#F2F4FA]'
      : themeVariant === 'light'
        ? 'text-[#0E111B]'
        : themeVariant === 'monochrome'
          ? 'text-current'
          : themeVariant === 'high-contrast'
            ? 'text-[#FFFFFF] bg-[#000000] px-1 rounded'
            : 'text-n1-text-primary';

  return (
    <div className={cn('inline-flex items-center select-none', s.gap, className)}>
      <BrandMark size={size} pillar={pillar} themeVariant={themeVariant} />

      {showText && (
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={cn(
              'font-display font-bold tracking-[-0.04em] leading-none transition-colors',
              s.text,
              wordmarkClass
            )}
          >
            N1
          </span>
          {showStudioBadge && pillar !== 'core' && cfg.label && (
            <span
              className={cn(
                'type-meta px-1.5 py-0.5 rounded-[5px] border leading-none',
                cfg.badgeClass
              )}
            >
              {cfg.label}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
