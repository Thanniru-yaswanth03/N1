'use client';

import React, { useId } from 'react';
import { cn } from '../../lib/utils';

export interface SliderProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type' | 'onChange'> {
  label?: string;
  value: number;
  onValueChange: (val: number) => void;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
}

export function Slider({
  label,
  value,
  onValueChange,
  min = 0,
  max = 100,
  step = 1,
  unit = '',
  id: customId,
  disabled,
  className,
  ...props
}: SliderProps) {
  const autoId = useId();
  const id = customId || autoId;

  return (
    <div className={cn('w-full space-y-2', className)}>
      {label && (
        <div className="flex items-center justify-between gap-2 text-xs">
          <label htmlFor={id} className="font-semibold text-n1-text-secondary">
            {label}
          </label>
          <span className="type-stat font-semibold text-n1-text-primary px-2 py-0.5 rounded bg-n1-surface-recessed border border-n1-border-subtle">
            {value}
            {unit}
          </span>
        </div>
      )}
      <div className="min-h-[36px] flex items-center">
        <input
          id={id}
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          disabled={disabled}
          onChange={e => onValueChange(Number(e.target.value))}
          className="w-full h-2 rounded-full appearance-none bg-n1-surface-recessed border border-n1-border-subtle accent-n1-accent focus-ring cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          {...props}
        />
      </div>
    </div>
  );
}
