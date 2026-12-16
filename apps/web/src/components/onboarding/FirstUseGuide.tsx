'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { TOOLS } from '../../lib/tools-data';
import { BrandMark } from '../brand/BrandLogo';

const STORAGE_KEY = 'n1_onboarding_dismissed_v1';

export function FirstUseGuide() {
  const [isDismissed, setIsDismissed] = useState<boolean>(true);

  useEffect(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (!stored) {
        setIsDismissed(false);
      }
    } catch {
      // In private mode or restricted environments, keep dismissed
    }
  }, []);

  const handleDismiss = () => {
    setIsDismissed(true);
    try {
      localStorage.setItem(STORAGE_KEY, 'true');
    } catch {
      // ignore
    }
  };

  if (isDismissed) return null;

  return (
    <div className="w-full max-w-[1120px] mx-auto mb-8 animate-fade-in">
      <div className="relative overflow-hidden rounded-xl bg-n1-surface border border-n1-border p-4 sm:p-5 shadow-sm">
        {/* Dismiss Button */}
        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Dismiss first-time guide"
          className="absolute top-3 right-3 min-w-[40px] min-h-[40px] inline-flex items-center justify-center text-xs text-n1-text-muted hover:text-n1-text-primary rounded-lg hover:bg-n1-surface-raised transition-colors focus-ring cursor-pointer"
        >
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>

        <div className="flex flex-wrap items-center gap-2.5 mb-2.5 pr-12">
          <BrandMark size="sm" />
          <h2 className="text-sm font-display font-bold text-n1-text-primary tracking-tight">
            Welcome to N1 — Zero-Account Ephemeral Workspace
          </h2>
          <span className="type-meta text-[10px] px-2 py-0.5 rounded bg-n1-accent-soft text-n1-accent-text border border-n1-accent-border shrink-0">
            First Visit
          </span>
        </div>

        <p className="text-xs text-n1-text-secondary leading-relaxed mb-4 max-w-2xl">
          Built for ephemeral sharing, real-time studio collaboration, and local browser utilities with zero sign-up or tracking cookies.
        </p>

        {/* 4 Pillars Quick Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          <Link
            href="/drop"
            className="p-3 rounded-lg bg-n1-surface-recessed hover:bg-n1-surface-raised border border-n1-border-subtle hover:border-n1-drop-border transition-colors group focus-ring"
          >
            <div className="flex items-center gap-2 mb-1">
              <span className="w-2 h-2 rounded-full bg-n1-drop shrink-0" aria-hidden="true" />
              <span className="text-xs font-bold text-n1-text-primary">Ephemeral Drop</span>
            </div>
            <p className="text-[11px] text-n1-text-secondary leading-snug">
              Passphrase-locked files or text with auto-destruct timers.
            </p>
          </Link>

          <Link
            href="/board"
            className="p-3 rounded-lg bg-n1-surface-recessed hover:bg-n1-surface-raised border border-n1-border-subtle hover:border-n1-board-border transition-colors group focus-ring"
          >
            <div className="flex items-center gap-2 mb-1">
              <span className="w-2 h-2 rounded-full bg-n1-board shrink-0" aria-hidden="true" />
              <span className="text-xs font-bold text-n1-text-primary">Study Board</span>
            </div>
            <p className="text-[11px] text-n1-text-secondary leading-snug">
              Real-time collaborative canvas synced over WebSockets.
            </p>
          </Link>

          <Link
            href="/duel"
            className="p-3 rounded-lg bg-n1-surface-recessed hover:bg-n1-surface-raised border border-n1-border-subtle hover:border-n1-duel-border transition-colors group focus-ring"
          >
            <div className="flex items-center gap-2 mb-1">
              <span className="w-2 h-2 rounded-full bg-n1-duel shrink-0" aria-hidden="true" />
              <span className="text-xs font-bold text-n1-text-primary">Quably Duel</span>
            </div>
            <p className="text-[11px] text-n1-text-secondary leading-snug">
              60-second peer matchmaking for live technical battles.
            </p>
          </Link>

          <Link
            href="/tools"
            className="p-3 rounded-lg bg-n1-surface-recessed hover:bg-n1-surface-raised border border-n1-border-subtle hover:border-n1-tools-border transition-colors group focus-ring"
          >
            <div className="flex items-center gap-2 mb-1">
              <span className="w-2 h-2 rounded-full bg-n1-tools shrink-0" aria-hidden="true" />
              <span className="text-xs font-bold text-n1-text-primary">{TOOLS.length} Browser Tools</span>
            </div>
            <p className="text-[11px] text-n1-text-secondary leading-snug">
              Formatters, PDF, and HEIC image conversion 100% locally.
            </p>
          </Link>
        </div>

        <div className="mt-4 pt-3 border-t border-n1-border-subtle flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px] text-n1-text-muted">
          <span>
            Tip: Press{' '}
            <kbd className="font-mono bg-n1-surface-raised px-1.5 py-0.5 rounded border border-n1-border text-n1-text-primary">
              Ctrl
            </kbd>{' '}
            +{' '}
            <kbd className="font-mono bg-n1-surface-raised px-1.5 py-0.5 rounded border border-n1-border text-n1-text-primary">
              K
            </kbd>{' '}
            anywhere to open the Quick Launcher.
          </span>
          <button
            type="button"
            onClick={handleDismiss}
            className="self-start sm:self-auto text-xs text-n1-accent-text hover:underline font-semibold focus-ring rounded px-1 py-0.5 cursor-pointer"
          >
            Got it, dismiss
          </button>
        </div>
      </div>
    </div>
  );
}
