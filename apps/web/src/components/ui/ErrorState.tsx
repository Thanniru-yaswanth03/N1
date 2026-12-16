'use client';

import React, { useState } from 'react';
import { cn } from '../../lib/utils';
import { Button } from './Button';
import { SignalFaultGraphic } from '../brand/Graphics';

export interface ErrorStateProps {
  title?: string;
  message?: string;
  details?: string;
  onRetry?: () => void;
  actionLabel?: string;
  onAction?: () => void;
  className?: string;
}

export function ErrorState({
  title = 'Something went wrong',
  message = 'An unexpected error occurred while processing your request.',
  details,
  onRetry,
  actionLabel,
  onAction,
  className,
}: ErrorStateProps) {
  const [showDetails, setShowDetails] = useState(false);

  return (
    <div
      role="alert"
      className={cn(
        'flex flex-col items-center justify-center p-8 sm:p-12 text-center rounded-xl border border-n1-error-border bg-n1-error-soft',
        className
      )}
    >
      <div className="mb-4 flex items-center justify-center">
        <SignalFaultGraphic />
      </div>

      <h3 className="text-base font-display font-bold text-n1-text-primary tracking-tight">{title}</h3>
      <p className="text-xs text-n1-text-secondary mt-1.5 max-w-sm leading-relaxed">{message}</p>

      {details && (
        <div className="mt-4 w-full max-w-md">
          <button
            type="button"
            onClick={() => setShowDetails(!showDetails)}
            aria-expanded={showDetails}
            className="text-xs font-mono text-n1-text-secondary hover:text-n1-text-primary underline focus-ring rounded px-1.5 py-0.5"
          >
            {showDetails ? 'Hide technical details' : 'Show technical details'}
          </button>
          {showDetails && (
            <div className="mt-2 p-3 rounded-lg bg-n1-editor-bg border border-n1-border text-left font-mono text-[11px] text-n1-error-text overflow-x-auto whitespace-pre-wrap">
              {details}
            </div>
          )}
        </div>
      )}

      <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
        {onRetry && (
          <Button variant="secondary" size="sm" onClick={onRetry}>
            Try Again
          </Button>
        )}
        {actionLabel && onAction && (
          <Button variant="primary" size="sm" onClick={onAction}>
            {actionLabel}
          </Button>
        )}
      </div>
    </div>
  );
}
