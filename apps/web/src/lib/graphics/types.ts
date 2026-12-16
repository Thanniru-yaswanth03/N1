/**
 * Strict TypeScript contracts for N1 2.0 Adaptive Graphics & Spatial Engine.
 */

export type EffectiveGraphicsLevel =
  | 'ultra'
  | 'high'
  | 'balanced'
  | 'low'
  | 'reduced-motion';

export type GraphicsPreference = 'auto' | EffectiveGraphicsLevel;

export type QualityReductionReason =
  | 'none'
  | 'reduced-motion-os'
  | 'webgl-unavailable'
  | 'webgl-context-lost'
  | 'save-data'
  | 'heavy-workload'
  | 'performance-adaptation';

export interface GraphicsCapabilitySnapshot {
  supportsWebGL: boolean;
  supportsWebGL2: boolean;
  devicePixelRatio: number;
  coarsePointer: boolean;
  viewportWidth: number;
  hardwareConcurrency?: number;
  deviceMemory?: number;
  saveData: boolean;
  prefersReducedMotion: boolean;
}

export interface GraphicsQualityPresetSpec {
  level: EffectiveGraphicsLevel;
  label: string;
  description: string;
  maxDpr: number;
  particleCount: number;
  geometryDetail: 'high' | 'medium' | 'low';
  enableShaders: boolean;
  enableShadows: boolean;
  enableWebGL: boolean;
  continuousRender: boolean;
}

export interface PerformanceSample {
  avgFrameMs: number;
  p95FrameMs: number;
  longTaskCount: number;
  timestamp: number;
}

export interface AdaptivePerformanceState {
  /** Number of tiers degraded below target baseline (0 = none, max 3). */
  degradationSteps: number;
  consecutiveSlowWindows: number;
  consecutiveFastWindows: number;
  lastTransitionAt: number;
  lastAvgFrameMs: number | null;
}

export interface EffectiveGraphicsResolution {
  targetLevel: EffectiveGraphicsLevel;
  effectiveLevel: EffectiveGraphicsLevel;
  temporarilyReduced: boolean;
  reductionReason: QualityReductionReason;
}

export const GRAPHICS_STORAGE_KEY = 'n1-graphics-quality';
export const GRAPHICS_LEVEL_ORDER: readonly EffectiveGraphicsLevel[] = [
  'ultra',
  'high',
  'balanced',
  'low',
  'reduced-motion',
] as const;
