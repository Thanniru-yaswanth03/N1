'use client';

import React, { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';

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

  useEffect(() => {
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
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('n1:open-command-palette', handleCustomOpen);
    };
  }, []);

  if (!isOpen) return null;

  return <LazyCommandCenterDialog onClose={() => setIsOpen(false)} />;
}
