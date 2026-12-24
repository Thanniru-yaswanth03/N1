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

    // Remove the animation class on completion so no residual `transform` creates
    // a containing block that traps `position: fixed` mobile docks or drawers.
    let cleared = false;
    const clearClass = () => {
      if (cleared) return;
      cleared = true;
      el.classList.remove('n1-route-enter');
      el.style.transform = '';
      el.removeEventListener('animationend', clearClass);
    };

    el.classList.remove('n1-route-enter');
    void el.offsetWidth;
    el.addEventListener('animationend', clearClass, { once: true });
    el.classList.add('n1-route-enter');

    const fallbackTimer = window.setTimeout(clearClass, 240);
    return () => {
      window.clearTimeout(fallbackTimer);
      el.removeEventListener('animationend', clearClass);
      el.classList.remove('n1-route-enter');
    };
  }, [pathname, reduced]);

  return (
    <div ref={containerRef} data-route-path={pathname} className="w-full">
      {children}
    </div>
  );
}
