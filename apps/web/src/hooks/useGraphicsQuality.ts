'use client';

import { useGraphicsContext, type GraphicsContextValue } from '../components/spatial/GraphicsProvider';

/**
 * Exposes current adaptive graphics preference, effective resolved tier,
 * capability flags, workload state, and controls.
 */
export function useGraphicsQuality(): GraphicsContextValue {
  return useGraphicsContext();
}
