/**
 * N1 2.0 Shared Motion Foundations
 * Consumed by CSS utilities now and extended cleanly by the Adaptive 3D & Motion Engine in Phase 03.
 */

export const MOTION_DURATIONS = {
  instant: 90,
  fast: 150,
  base: 220,
  panel: 280,
  expressive: 420,
} as const;

export const MOTION_EASINGS = {
  standard: 'cubic-bezier(0.22, 1, 0.36, 1)',
  exit: 'cubic-bezier(0.4, 0, 1, 1)',
  sharp: 'cubic-bezier(0.16, 1, 0.3, 1)',
} as const;

export const MOTION_SPRINGS = {
  tactile: { stiffness: 420, damping: 32, mass: 0.9 },
  panel: { stiffness: 320, damping: 30, mass: 1 },
  expressive: { stiffness: 240, damping: 24, mass: 1.1 },
} as const;

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function getMotionDuration(ms: number): number {
  return prefersReducedMotion() ? 0 : ms;
}
