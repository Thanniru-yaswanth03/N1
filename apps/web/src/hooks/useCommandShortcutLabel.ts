'use client';

import { useEffect, useState } from 'react';

export function isApplePlatform(platform?: string, userAgent?: string): boolean {
  const source = `${platform ?? ''} ${userAgent ?? ''}`;
  return /Mac|iPhone|iPad|iPod/i.test(source);
}

export function getCommandShortcutLabels(isMac: boolean): {
  keycap: '⌘K' | 'Ctrl+K';
  readable: 'Cmd+K (⌘K)' | 'Ctrl+K';
} {
  return isMac
    ? { keycap: '⌘K', readable: 'Cmd+K (⌘K)' }
    : { keycap: 'Ctrl+K', readable: 'Ctrl+K' };
}

/**
 * Hydration-safe platform shortcut hook: defaults to Ctrl+K on SSR/initial render
 * and switches cleanly to Cmd+K / ⌘K after mount on macOS/iOS devices.
 */
export function useCommandShortcutLabel() {
  const [isMac, setIsMac] = useState(false);

  useEffect(() => {
    if (typeof navigator !== 'undefined') {
      setIsMac(isApplePlatform(navigator.platform, navigator.userAgent));
    }
  }, []);

  return {
    isMac,
    ...getCommandShortcutLabels(isMac),
  };
}
