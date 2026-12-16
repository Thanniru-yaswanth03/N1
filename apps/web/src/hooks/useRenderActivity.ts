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
    if (!el) {
      return;
    }

    const syncBounds = () => {
      const rect = el.getBoundingClientRect();
      const visible =
        rect.width > 0 &&
        rect.height > 0 &&
        rect.bottom > 0 &&
        rect.top < window.innerHeight &&
        rect.right > 0 &&
        rect.left < window.innerWidth;
      setIsInViewport(visible);
    };

    syncBounds();

    const observer =
      typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver(
            entries => {
              const entry = entries[0];
              if (entry) {
                setIsInViewport(entry.isIntersecting && entry.intersectionRatio > 0);
              }
            },
            { threshold: [0, 0.05] }
          )
        : null;

    observer?.observe(el);
    window.addEventListener('scroll', syncBounds, { passive: true });
    window.addEventListener('resize', syncBounds, { passive: true });

    return () => {
      observer?.disconnect();
      window.removeEventListener('scroll', syncBounds);
      window.removeEventListener('resize', syncBounds);
    };
  }, [containerRef]);

  return {
    isActive: enabled && isInViewport && !isDocumentHidden,
    isInViewport,
    isDocumentHidden,
  };
}
