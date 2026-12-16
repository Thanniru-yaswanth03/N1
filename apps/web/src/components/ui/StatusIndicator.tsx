'use client';

import React from 'react';
import { cn } from '../../lib/utils';

export type StatusKind = 'online' | 'syncing' | 'warning' | 'offline' | 'secure';

export interface StatusIndicatorProps {
  status: StatusKind;
  label: string;
  compact?: boolean;
  className?: string;
}

const STATUS_MAP: Record<StatusKind, { container: string; dot: string; symbol: string }> = {
  online: {
    container: 'bg-n1-success-soft border-n1-success-border text-n1-success-text',
    dot: 'bg-n1-success',
    symbol: '✓',
  },
  syncing: {
    container: 'bg-n1-info-soft border-n1-info-border text-n1-info-text',
    dot: 'bg-n1-info',
    symbol: '↻',
  },
  warning: {
    container: 'bg-n1-warning-soft border-n1-warning-border text-n1-warning-text',
    dot: 'bg-n1-warning',
    symbol: '!',
  },
  offline: {
    container: 'bg-n1-error-soft border-n1-error-border text-n1-error-text',
    dot: 'bg-n1-error',
    symbol: '×',
  },
  secure: {
    container: 'bg-n1-accent-soft border-n1-accent-border text-n1-accent-text',
    dot: 'bg-n1-accent',
    symbol: '◆',
  },
};

export function StatusIndicator({ status, label, compact = false, className }: StatusIndicatorProps) {
  const cfg = STATUS_MAP[status];
  return (
    <span
      role="status"
      className={cn(
        'inline-flex items-center gap-1.5 rounded-md border font-mono font-medium select-none',
        compact ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs',
        cfg.container,
        className
      )}
    >
      <span className="font-bold leading-none" aria-hidden="true">
        {cfg.symbol}
      </span>
      <span className={cn('w-1.5 h-1.5 rounded-full shrink-0', cfg.dot)} aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}
