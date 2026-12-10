'use client';

import React, { useState } from 'react';
import { cn } from '../../lib/utils';

/**
 * Ultrawide-safe readable workspace container clamping maximum line and panel stretch.
 */
export function WorkspaceContainer({
  children,
  size = 'wide',
  className,
}: {
  children: React.ReactNode;
  size?: 'standard' | 'wide' | 'full';
  className?: string;
}) {
  const widthClass =
    size === 'standard'
      ? 'max-w-[1120px]'
      : size === 'wide'
        ? 'max-w-[1360px]'
        : 'max-w-full';

  return (
    <div className={cn('w-full mx-auto px-4 sm:px-6 lg:px-8', widthClass, className)}>
      {children}
    </div>
  );
}

/**
 * Responsive dual-pane layout: side-by-side grid on desktop (`lg+`), stacked on phones/tablets
 * with quick mobile jump/focus navigation and zero DOM hidden-state traps.
 */
export function AdaptiveSplitPane({
  leftTitle,
  rightTitle,
  left,
  right,
  className,
}: {
  leftTitle: string;
  rightTitle: string;
  left: React.ReactNode;
  right: React.ReactNode;
  className?: string;
}) {
  const [mobileFocus, setMobileFocus] = useState<'both' | 'left' | 'right'>('both');

  return (
    <div className={cn('space-y-3', className)}>
      {/* Compact mobile focus filter (< lg) */}
      <div className="lg:hidden inline-flex items-center gap-1 p-1 rounded-xl border border-n1-border bg-n1-surface-recessed text-xs">
        {(
          [
            { id: 'both', label: 'Split Stack' },
            { id: 'left', label: leftTitle },
            { id: 'right', label: rightTitle },
          ] as const
        ).map(opt => (
          <button
            key={opt.id}
            type="button"
            onClick={() => setMobileFocus(opt.id)}
            className={cn(
              'min-h-[34px] px-2.5 py-1 rounded-lg font-medium transition-colors focus-ring cursor-pointer',
              mobileFocus === opt.id
                ? 'bg-n1-surface-elevated text-n1-text-primary shadow-n1-sm'
                : 'text-n1-text-secondary hover:text-n1-text-primary'
            )}
          >
            {opt.label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
        <div className={cn('min-w-0', mobileFocus === 'right' && 'hidden lg:block')}>
          {left}
        </div>
        <div className={cn('min-w-0', mobileFocus === 'left' && 'hidden lg:block')}>
          {right}
        </div>
      </div>
    </div>
  );
}

/**
 * Adaptive collapsible panel for secondary inspector/settings controls on mobile and tablets.
 */
export function CollapsiblePanel({
  title,
  subtitle,
  defaultOpen = true,
  children,
  className,
}: {
  title: string;
  subtitle?: string;
  defaultOpen?: boolean;
  children: React.ReactNode;
  className?: string;
}) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <section
      className={cn(
        'rounded-2xl border border-n1-border bg-n1-surface overflow-hidden',
        className
      )}
    >
      <button
        type="button"
        onClick={() => setOpen(v => !v)}
        aria-expanded={open}
        className="w-full min-h-[48px] px-4 py-3 bg-n1-surface-raised/60 border-b border-n1-border-subtle flex items-center justify-between gap-3 text-left focus-ring cursor-pointer"
      >
        <div className="min-w-0">
          <div className="text-xs font-display font-bold text-n1-text-primary">{title}</div>
          {subtitle && <div className="text-[11px] text-n1-text-secondary truncate">{subtitle}</div>}
        </div>
        <span className="text-xs font-mono text-n1-text-muted shrink-0">
          {open ? 'Hide ▴' : 'Show ▾'}
        </span>
      </button>
      {open && <div className="p-4">{children}</div>}
    </section>
  );
}
