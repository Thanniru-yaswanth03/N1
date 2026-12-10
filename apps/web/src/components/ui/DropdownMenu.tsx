'use client';

import React, { useEffect, useId, useRef, useState } from 'react';
import { cn } from '../../lib/utils';

export interface DropdownMenuItem {
  id: string;
  label: string;
  icon?: React.ReactNode;
  danger?: boolean;
  disabled?: boolean;
  onSelect: () => void;
}

export interface DropdownMenuProps {
  triggerLabel: React.ReactNode;
  items: DropdownMenuItem[];
  align?: 'left' | 'right';
  triggerClassName?: string;
  ariaLabel?: string;
}

export function DropdownMenu({
  triggerLabel,
  items,
  align = 'right',
  triggerClassName,
  ariaLabel,
}: DropdownMenuProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('mousedown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('mousedown', onPointerDown);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative inline-block text-left">
      <button
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen(o => !o)}
        className={cn(
          'inline-flex items-center justify-center gap-2 min-h-[40px] px-3 py-1.5 rounded-lg border border-n1-border bg-n1-surface-raised text-xs font-semibold text-n1-text-primary hover:bg-n1-surface-overlay transition-colors focus-ring cursor-pointer',
          triggerClassName
        )}
      >
        {triggerLabel}
      </button>

      {open && (
        <div
          id={menuId}
          role="menu"
          className={cn(
            'absolute z-popover mt-2 min-w-[180px] rounded-xl border border-n1-border bg-n1-surface-raised p-1 shadow-lg n1-slide-down',
            align === 'right' ? 'right-0' : 'left-0'
          )}
        >
          {items.map(item => (
            <button
              key={item.id}
              type="button"
              role="menuitem"
              disabled={item.disabled}
              onClick={() => {
                if (item.disabled) return;
                setOpen(false);
                item.onSelect();
              }}
              className={cn(
                'w-full flex items-center gap-2 min-h-[38px] px-3 py-1.5 rounded-lg text-left text-xs font-medium transition-colors focus-ring cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed',
                item.danger
                  ? 'text-n1-error-text hover:bg-n1-error-soft'
                  : 'text-n1-text-primary hover:bg-n1-surface-overlay'
              )}
            >
              {item.icon && <span className="shrink-0">{item.icon}</span>}
              <span>{item.label}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
