'use client';

import React, { useId } from 'react';
import { cn } from '../../lib/utils';

export interface CheckboxProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type'> {
  label: string;
  description?: string;
}

export function Checkbox({ label, description, id: customId, className, disabled, ...props }: CheckboxProps) {
  const autoId = useId();
  const id = customId || autoId;

  return (
    <label
      htmlFor={id}
      className={cn(
        'flex items-start gap-3 min-h-[44px] py-1.5 select-none',
        disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer',
        className
      )}
    >
      <input
        id={id}
        type="checkbox"
        disabled={disabled}
        className="mt-0.5 h-4 w-4 rounded border-n1-border-strong bg-n1-surface-recessed text-n1-accent accent-n1-accent focus-ring cursor-pointer"
        {...props}
      />
      <span className="flex flex-col gap-0.5">
        <span className="text-sm font-medium text-n1-text-primary leading-snug">{label}</span>
        {description && <span className="text-xs text-n1-text-secondary leading-normal">{description}</span>}
      </span>
    </label>
  );
}

export interface RadioOption {
  value: string;
  label: string;
  description?: string;
  disabled?: boolean;
}

export interface RadioGroupProps {
  name?: string;
  label?: string;
  value: string;
  onValueChange: (val: string) => void;
  options: RadioOption[];
  className?: string;
}

export function RadioGroup({
  name,
  label,
  value,
  onValueChange,
  options,
  className,
}: RadioGroupProps) {
  const groupName = useId();
  const resolvedName = name || groupName;

  return (
    <fieldset className={cn('space-y-2', className)}>
      {label && (
        <legend className="text-xs font-semibold text-n1-text-secondary uppercase tracking-wider mb-1">
          {label}
        </legend>
      )}
      <div className="space-y-1.5">
        {options.map(opt => {
          const isChecked = value === opt.value;
          return (
            <label
              key={opt.value}
              className={cn(
                'flex items-start gap-3 p-3 rounded-lg border min-h-[44px] transition-colors select-none',
                opt.disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer',
                isChecked
                  ? 'border-n1-accent-border bg-n1-accent-soft'
                  : 'border-n1-border-subtle bg-n1-surface hover:border-n1-border-strong'
              )}
            >
              <input
                type="radio"
                name={resolvedName}
                value={opt.value}
                checked={isChecked}
                disabled={opt.disabled}
                onChange={() => onValueChange(opt.value)}
                className="mt-0.5 h-4 w-4 border-n1-border-strong text-n1-accent accent-n1-accent focus-ring"
              />
              <span className="flex flex-col gap-0.5">
                <span className="text-sm font-medium text-n1-text-primary leading-snug">{opt.label}</span>
                {opt.description && <span className="text-xs text-n1-text-secondary">{opt.description}</span>}
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
