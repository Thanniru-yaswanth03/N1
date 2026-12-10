'use client';

import React from 'react';
import { cn } from '../../lib/utils';

export type BadgeVariant =
  | 'primary'
  | 'gold'
  | 'success'
  | 'error'
  | 'warning'
  | 'info'
  | 'muted'
  | 'outline'
  | 'drop'
  | 'board'
  | 'duel'
  | 'tools';

export type BadgeSize = 'sm' | 'md';

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
  size?: BadgeSize;
  dot?: boolean;
  pulse?: boolean;
}

export function Badge({
  className,
  variant = 'primary',
  size = 'md',
  dot = false,
  pulse = false,
  children,
  ...props
}: BadgeProps) {
  const variantStyles: Record<BadgeVariant, string> = {
    primary: 'bg-n1-accent-soft text-n1-accent-text border-n1-accent-border',
    gold: 'bg-n1-gold-dim text-n1-gold-light border-n1-gold-border',
    success: 'bg-n1-success-soft text-n1-success-text border-n1-success-border',
    error: 'bg-n1-error-soft text-n1-error-text border-n1-error-border',
    warning: 'bg-n1-warning-soft text-n1-warning-text border-n1-warning-border',
    info: 'bg-n1-info-soft text-n1-info-text border-n1-info-border',
    muted: 'bg-n1-surface-recessed text-n1-text-secondary border-n1-border-subtle',
    outline: 'bg-transparent text-n1-text-secondary border-n1-border',
    drop: 'bg-n1-drop-soft text-n1-drop border-n1-drop-border',
    board: 'bg-n1-board-soft text-n1-board border-n1-board-border',
    duel: 'bg-n1-duel-soft text-n1-duel border-n1-duel-border',
    tools: 'bg-n1-tools-soft text-n1-tools border-n1-tools-border',
  };

  const dotColors: Record<BadgeVariant, string> = {
    primary: 'bg-n1-accent',
    gold: 'bg-n1-gold',
    success: 'bg-n1-success',
    error: 'bg-n1-error',
    warning: 'bg-n1-warning',
    info: 'bg-n1-info',
    muted: 'bg-n1-text-muted',
    outline: 'bg-n1-text-secondary',
    drop: 'bg-n1-drop',
    board: 'bg-n1-board',
    duel: 'bg-n1-duel',
    tools: 'bg-n1-tools',
  };

  const sizeStyles: Record<BadgeSize, string> = {
    sm: 'text-[11px] px-2 py-0.5 rounded-[5px] gap-1.5 font-medium tracking-tight',
    md: 'text-xs px-2.5 py-1 rounded-md gap-1.5 font-medium',
  };

  return (
    <span
      className={cn(
        'inline-flex items-center justify-center border font-sans select-none whitespace-nowrap',
        variantStyles[variant],
        sizeStyles[size],
        className
      )}
      {...props}
    >
      {dot && (
        <span className="relative flex h-1.5 w-1.5 shrink-0" aria-hidden="true">
          {pulse && (
            <span
              className={cn(
                'animate-ping absolute inline-flex h-full w-full rounded-full opacity-75',
                dotColors[variant]
              )}
            />
          )}
          <span className={cn('relative inline-flex rounded-full h-1.5 w-1.5', dotColors[variant])} />
        </span>
      )}
      {children}
    </span>
  );
}
