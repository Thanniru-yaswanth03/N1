'use client';

import React from 'react';
import { cn } from '../../lib/utils';
import { Button } from './Button';
import { EmptyVaultGraphic } from '../brand/Graphics';

export interface EmptyStateProps {
  icon?: React.ReactNode;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  className?: string;
}

export function EmptyState({
  icon,
  title,
  description,
  actionLabel,
  onAction,
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center p-8 sm:p-12 text-center rounded-xl border border-dashed border-n1-border bg-n1-surface-recessed/60',
        className
      )}
    >
      <div className="mb-4 flex items-center justify-center">
        {icon || <EmptyVaultGraphic />}
      </div>

      <h3 className="text-base font-display font-bold text-n1-text-primary tracking-tight">{title}</h3>
      <p className="text-xs text-n1-text-secondary mt-1.5 max-w-sm leading-relaxed">
        {description}
      </p>

      {actionLabel && onAction && (
        <div className="mt-6">
          <Button variant="primary" size="sm" onClick={onAction}>
            {actionLabel}
          </Button>
        </div>
      )}
    </div>
  );
}
