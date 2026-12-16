'use client';

import React, { useId } from 'react';
import { cn } from '../../lib/utils';

export interface SwitchProps {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  label?: string;
  description?: string;
  disabled?: boolean;
  id?: string;
  className?: string;
  'aria-label'?: string;
}

export function Switch({
  checked,
  onCheckedChange,
  label,
  description,
  disabled = false,
  id: customId,
  className,
  'aria-label': ariaLabel,
}: SwitchProps) {
  const autoId = useId();
  const id = customId || autoId;
  const descId = `${id}-desc`;

  return (
    <div className={cn('flex items-center justify-between gap-4 min-h-[44px]', className)}>
      {(label || description) && (
        <label htmlFor={id} className={cn('flex flex-col gap-0.5 select-none', disabled ? 'opacity-50' : 'cursor-pointer')}>
          {label && <span className="text-sm font-medium text-n1-text-primary">{label}</span>}
          {description && (
            <span id={descId} className="text-xs text-n1-text-secondary">
              {description}
            </span>
          )}
        </label>
      )}
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={ariaLabel}
        aria-describedby={description ? descId : undefined}
        disabled={disabled}
        onClick={() => onCheckedChange(!checked)}
        className={cn(
          'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors duration-150 focus-ring cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed',
          checked
            ? 'bg-n1-accent border-n1-accent'
            : 'bg-n1-surface-recessed border-n1-border-strong'
        )}
      >
        <span
          aria-hidden="true"
          className={cn(
            'pointer-events-none inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform duration-150',
            checked ? 'translate-x-5' : 'translate-x-1'
          )}
        />
      </button>
    </div>
  );
}
