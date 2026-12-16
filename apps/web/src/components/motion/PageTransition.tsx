'use client';

import React, { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { useGraphicsQuality } from '../../hooks/useGraphicsQuality';

/**
 * Lightweight, non-blocking route reveal wrapper integrated into MainShell.
 * Uses GPU-composited opacity + tiny translate transitions cleanly without blocking
 * SSR, back/forward history, scroll restoration, or user clicks.
 */
export function PageTransition({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { effectiveLevel } = useGraphicsQuality();
  const firstMountRef = useRef(true);
  const containerRef = useRef<HTMLDivElement>(null);

  const reduced = effectiveLevel === 'reduced-motion';

  useEffect(() => {
    if (firstMountRef.current) {
      firstMountRef.current = false;
      return;
    }
    const el = containerRef.current;
    if (!el || reduced) return;

    // Restart crisp CSS reveal keyframe without creating permanent stacking contexts on overlays
    el.classList.remove('n1-route-enter');
    // Force reflow cleanly inside transition trigger only on pathname navigation
    void el.offsetWidth;
    el.classList.add('n1-route-enter');
  }, [pathname, reduced]);

  return (
    <div ref={containerRef} data-route-path={pathname} className="w-full">
      {children}
    </div>
  );
}
