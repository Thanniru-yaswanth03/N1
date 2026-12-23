'use client';

import React, { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import { useShell } from '../shell/ShellProvider';

const LazyCommandCenterDialog = dynamic(
  () => import('../command-center/CommandCenterDialog').then(m => m.CommandCenterDialog),
  { ssr: false }
);

/**
 * Lightweight global Ctrl+K / Cmd+K shortcut & trigger shell.
 * Heavy registry/UI modules stream lazily ONLY when the user opens the palette.
 */
export function CommandPalette() {
  const [isOpen, setIsOpen] = useState(false);
  const { setCommandPaletteOpen } = useShell();

  useEffect(() => {
    setCommandPaletteOpen(isOpen);
    return () => setCommandPaletteOpen(false);
  }, [isOpen, setCommandPaletteOpen]);

  useEffect(() => {
    // Pre-warm lazy Command Center chunk in browser/SW cache when online without affecting First Load JS
    const idleTimer = window.setTimeout(() => {
      if (typeof navigator === 'undefined' || navigator.onLine) {
        void import('../command-center/CommandCenterDialog').catch(() => {});
      }
    }, 1200);

    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsOpen(prev => !prev);
      }
    };

    const handleCustomOpen = () => setIsOpen(true);

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('n1:open-command-palette', handleCustomOpen);

    return () => {
      window.clearTimeout(idleTimer);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('n1:open-command-palette', handleCustomOpen);
    };
  }, []);

  if (!isOpen) return null;

  return <LazyCommandCenterDialog onClose={() => setIsOpen(false)} />;
}
