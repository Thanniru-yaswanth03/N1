'use client';

import React, { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '../../lib/utils';

export interface SheetProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  description?: string;
  side?: 'bottom' | 'right';
  children: React.ReactNode;
  className?: string;
}

export function Sheet({
  isOpen,
  onClose,
  title,
  description,
  side = 'bottom',
  children,
  className,
}: SheetProps) {
  const [mounted, setMounted] = useState(false);
  const sheetRef = useRef<HTMLDivElement>(null);
  const prevFocusRef = useRef<HTMLElement | null>(null);
  const titleId = useId();

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    prevFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const t = window.setTimeout(() => sheetRef.current?.focus(), 20);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(t);
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
      prevFocusRef.current?.focus();
    };
  }, [isOpen, onClose]);

  if (!mounted || !isOpen) return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={title ? titleId : undefined}
      className={cn(
        'fixed inset-0 z-modal flex animate-fade-in',
        side === 'bottom' ? 'items-end justify-center' : 'items-stretch justify-end'
      )}
    >
      <div
        className="fixed inset-0 bg-[var(--n1-backdrop)] backdrop-blur-xs"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        ref={sheetRef}
        tabIndex={-1}
        className={cn(
          'relative z-10 flex flex-col bg-n1-surface-raised border-n1-border shadow-lg focus:outline-none overflow-hidden',
          side === 'bottom'
            ? 'w-full max-w-2xl rounded-t-2xl border-t border-x max-h-[85dvh] pb-[env(safe-area-inset-bottom,0px)] n1-sheet-up'
            : 'w-full sm:w-[400px] h-[100dvh] border-l animate-in',
          className
        )}
      >
        {side === 'bottom' && (
          <div className="flex justify-center pt-2.5 pb-1" aria-hidden="true">
            <span className="h-1 w-10 rounded-full bg-n1-border-strong" />
          </div>
        )}
        <div className="px-5 py-3.5 border-b border-n1-border-subtle flex items-center justify-between gap-3">
          <div className="min-w-0">
            {title && (
              <h2 id={titleId} className="text-base font-display font-bold text-n1-text-primary truncate">
                {title}
              </h2>
            )}
            {description && <p className="text-xs text-n1-text-secondary truncate">{description}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close panel"
            className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-lg text-n1-text-muted hover:text-n1-text-primary hover:bg-n1-surface-overlay focus-ring cursor-pointer"
          >
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-5">{children}</div>
      </div>
    </div>,
    document.body
  );
}
