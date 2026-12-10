'use client';

import { useEffect, useState, type RefObject } from 'react';
import { useGraphicsQuality } from './useGraphicsQuality';

/**
 * Coordinates IntersectionObserver viewport visibility with document tab visibility
 * so WebGL/rAF rendering suspends automatically when offscreen or hidden.
 */
export function useRenderActivity(
  containerRef: RefObject<Element | null>,
  enabled = true
): {
  isActive: boolean;
  isInViewport: boolean;
  isDocumentHidden: boolean;
} {
  const { isDocumentHidden } = useGraphicsQuality();
  const [isInViewport, setIsInViewport] = useState(true);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      return;
    }

    const observer = new IntersectionObserver(
      entries => {
        const entry = entries[0];
        if (entry) {
          setIsInViewport(entry.isIntersecting && entry.intersectionRatio > 0);
        }
      },
      { threshold: [0, 0.05] }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [containerRef]);

  return {
    isActive: enabled && isInViewport && !isDocumentHidden,
    isInViewport,
    isDocumentHidden,
  };
}
