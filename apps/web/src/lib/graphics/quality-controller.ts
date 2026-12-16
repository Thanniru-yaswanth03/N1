import {
  GRAPHICS_LEVEL_ORDER,
  type AdaptivePerformanceState,
  type EffectiveGraphicsLevel,
  type EffectiveGraphicsResolution,
  type GraphicsCapabilitySnapshot,
  type GraphicsPreference,
  type GraphicsQualityPresetSpec,
  type PerformanceSample,
  type QualityReductionReason,
} from './types';

export const GRAPHICS_PRESET_SPECS: Record<EffectiveGraphicsLevel, GraphicsQualityPresetSpec> = {
  ultra: {
    level: 'ultra',
    label: 'Ultra',
    description: 'Full interactive 3D core, procedural shader field, subtle lighting, and particles.',
    maxDpr: 2,
    particleCount: 84,
    geometryDetail: 'high',
    enableShaders: true,
    enableShadows: true,
    enableWebGL: true,
    continuousRender: true,
  },
  high: {
    level: 'high',
    label: 'High',
    description: 'Smooth 3D spatial core with balanced particle density and capped DPR.',
    maxDpr: 1.6,
    particleCount: 44,
    geometryDetail: 'medium',
    enableShaders: true,
    enableShadows: false,
    enableWebGL: true,
    continuousRender: true,
  },
  balanced: {
    level: 'balanced',
    label: 'Balanced',
    description: 'Conservative 3D spatial core tuned for laptops and modern mobile devices.',
    maxDpr: 1.35,
    particleCount: 18,
    geometryDetail: 'low',
    enableShaders: false,
    enableShadows: false,
    enableWebGL: true,
    continuousRender: true,
  },
  low: {
    level: 'low',
    label: 'Low',
    description: 'Crisp layered SVG and CSS 3D fallback with WebGL disabled to conserve battery.',
    maxDpr: 1,
    particleCount: 0,
    geometryDetail: 'low',
    enableShaders: false,
    enableShadows: false,
    enableWebGL: false,
    continuousRender: false,
  },
  'reduced-motion': {
    level: 'reduced-motion',
    label: 'Reduced Motion',
    description: 'Static architectural SVG artwork with continuous animations disabled.',
    maxDpr: 1,
    particleCount: 0,
    geometryDetail: 'low',
    enableShaders: false,
    enableShadows: false,
    enableWebGL: false,
    continuousRender: false,
  },
};

export const INITIAL_ADAPTIVE_PERFORMANCE_STATE: AdaptivePerformanceState = {
  degradationSteps: 0,
  consecutiveSlowWindows: 0,
  consecutiveFastWindows: 0,
  lastTransitionAt: 0,
  lastAvgFrameMs: null,
};

const DOWNGRADE_COOLDOWN_MS = 4500;
const RECOVERY_COOLDOWN_MS = 14000;
const SLOW_FRAME_THRESHOLD_MS = 27.5; // ~36 FPS sustained threshold
const CRITICAL_P95_THRESHOLD_MS = 44;
const FAST_FRAME_THRESHOLD_MS = 18.5; // ~54+ FPS sustained recovery threshold

export function getLevelIndex(level: EffectiveGraphicsLevel): number {
  return GRAPHICS_LEVEL_ORDER.indexOf(level);
}

export function stepDownGraphicsLevel(
  level: EffectiveGraphicsLevel,
  steps: number,
  floor: EffectiveGraphicsLevel = 'low'
): EffectiveGraphicsLevel {
  const startIdx = getLevelIndex(level);
  const floorIdx = getLevelIndex(floor);
  const targetIdx = Math.min(floorIdx, Math.max(startIdx, startIdx + Math.max(0, steps)));
  return GRAPHICS_LEVEL_ORDER[targetIdx] ?? floor;
}

/**
 * Computes conservative default effective tier for 'auto' mode from incomplete browser signals.
 */
export function computeInitialAutoLevel(cap: GraphicsCapabilitySnapshot): EffectiveGraphicsLevel {
  if (cap.prefersReducedMotion) return 'reduced-motion';
  if (!cap.supportsWebGL || cap.saveData) return 'low';

  const cores = cap.hardwareConcurrency;
  const mem = cap.deviceMemory;

  // Treat narrow mobile or coarse touch conservatively to protect battery and frame pacing.
  if (cap.coarsePointer || cap.viewportWidth < 640) {
    if ((cores !== undefined && cores <= 2) || (mem !== undefined && mem <= 2)) {
      return 'low';
    }
    return 'balanced';
  }

  // Known constrained desktop/laptop hints -> low or balanced
  if ((cores !== undefined && cores <= 2) || (mem !== undefined && mem <= 2)) {
    return 'low';
  }
  if ((cores !== undefined && cores <= 4) || (mem !== undefined && mem <= 4)) {
    return 'balanced';
  }

  // Safari and privacy-preserving browsers omit deviceMemory; stay conservative at balanced/high.
  if (cores === undefined || mem === undefined) {
    return cap.supportsWebGL2 && cap.viewportWidth >= 1024 ? 'high' : 'balanced';
  }

  if (cap.supportsWebGL2 && cores >= 8 && mem >= 8 && cap.viewportWidth >= 1024) {
    return 'ultra';
  }

  return 'high';
}

/**
 * Hysteresis controller evaluating a window of frame timings to prevent rapid quality oscillation.
 */
export function evaluatePerformanceSample(
  prev: AdaptivePerformanceState,
  sample: PerformanceSample,
  currentEffectiveLevel: EffectiveGraphicsLevel
): AdaptivePerformanceState {
  if (currentEffectiveLevel === 'low' || currentEffectiveLevel === 'reduced-motion') {
    return { ...prev, lastAvgFrameMs: sample.avgFrameMs, consecutiveSlowWindows: 0 };
  }

  const isSlow =
    sample.avgFrameMs > SLOW_FRAME_THRESHOLD_MS ||
    sample.p95FrameMs > CRITICAL_P95_THRESHOLD_MS ||
    sample.longTaskCount >= 2;

  const isFast = sample.avgFrameMs < FAST_FRAME_THRESHOLD_MS && sample.longTaskCount === 0;

  if (isSlow) {
    const nextSlow = prev.consecutiveSlowWindows + 1;
    const elapsedSinceTransition = sample.timestamp - prev.lastTransitionAt;
    const shouldStepDown = nextSlow >= 2 && elapsedSinceTransition >= DOWNGRADE_COOLDOWN_MS;

    return {
      degradationSteps: shouldStepDown ? Math.min(3, prev.degradationSteps + 1) : prev.degradationSteps,
      consecutiveSlowWindows: shouldStepDown ? 0 : nextSlow,
      consecutiveFastWindows: 0,
      lastTransitionAt: shouldStepDown ? sample.timestamp : prev.lastTransitionAt,
      lastAvgFrameMs: sample.avgFrameMs,
    };
  }

  if (isFast && prev.degradationSteps > 0) {
    const nextFast = prev.consecutiveFastWindows + 1;
    const elapsedSinceTransition = sample.timestamp - prev.lastTransitionAt;
    const shouldRecover = nextFast >= 3 && elapsedSinceTransition >= RECOVERY_COOLDOWN_MS;

    return {
      degradationSteps: shouldRecover ? Math.max(0, prev.degradationSteps - 1) : prev.degradationSteps,
      consecutiveSlowWindows: 0,
      consecutiveFastWindows: shouldRecover ? 0 : nextFast,
      lastTransitionAt: shouldRecover ? sample.timestamp : prev.lastTransitionAt,
      lastAvgFrameMs: sample.avgFrameMs,
    };
  }

  return {
    ...prev,
    consecutiveSlowWindows: 0,
    consecutiveFastWindows: isFast ? prev.consecutiveFastWindows + 1 : 0,
    lastAvgFrameMs: sample.avgFrameMs,
  };
}

/**
 * Resolves the authoritative effective graphics tier after OS reduced-motion, WebGL status,
 * active heavy computation, and frame-rate hysteresis adaptation.
 */
export function resolveEffectiveGraphics(params: {
  preference: GraphicsPreference;
  capabilities: GraphicsCapabilitySnapshot;
  adaptiveState: AdaptivePerformanceState;
  webglFailed: boolean;
  heavyWorkloadActive: boolean;
}): EffectiveGraphicsResolution {
  const { preference, capabilities, adaptiveState, webglFailed, heavyWorkloadActive } = params;

  const autoTarget = computeInitialAutoLevel(capabilities);
  const targetLevel: EffectiveGraphicsLevel = preference === 'auto' ? autoTarget : preference;

  // 1. OS Reduced-Motion always takes strict priority.
  if (capabilities.prefersReducedMotion || preference === 'reduced-motion') {
    const overriddenByOs = capabilities.prefersReducedMotion && preference !== 'reduced-motion';
    return {
      targetLevel,
      effectiveLevel: 'reduced-motion',
      temporarilyReduced: overriddenByOs,
      reductionReason: overriddenByOs ? 'reduced-motion-os' : 'none',
    };
  }

  // 2. WebGL absence or runtime context failure falls back cleanly to CSS/SVG Low tier.
  if (!capabilities.supportsWebGL || webglFailed) {
    const reduced = getLevelIndex(targetLevel) < getLevelIndex('low');
    return {
      targetLevel,
      effectiveLevel: 'low',
      temporarilyReduced: reduced,
      reductionReason: webglFailed ? 'webgl-context-lost' : reduced ? 'webgl-unavailable' : 'none',
    };
  }

  // 3. Respect explicit 'low' preference directly.
  if (targetLevel === 'low') {
    return {
      targetLevel,
      effectiveLevel: 'low',
      temporarilyReduced: false,
      reductionReason: 'none',
    };
  }

  let effectiveLevel: EffectiveGraphicsLevel = targetLevel;
  let reason: QualityReductionReason = 'none';

  // 4. Auto save-data reduction when not already low.
  if (capabilities.saveData && preference === 'auto') {
    effectiveLevel = 'low';
    reason = 'save-data';
  }

  // 5. Coordinate with active heavy batch Workers (Image Converter / OCR / PDF).
  if (heavyWorkloadActive && getLevelIndex(effectiveLevel) < getLevelIndex('low')) {
    effectiveLevel = stepDownGraphicsLevel(effectiveLevel, 2, 'low');
    reason = 'heavy-workload';
  }

  // 6. Adaptive performance degradation from observed slow frames (applies in Auto or High/Ultra protection).
  if (adaptiveState.degradationSteps > 0 && preference === 'auto') {
    const adapted = stepDownGraphicsLevel(effectiveLevel, adaptiveState.degradationSteps, 'low');
    if (getLevelIndex(adapted) > getLevelIndex(effectiveLevel)) {
      effectiveLevel = adapted;
      reason = heavyWorkloadActive ? 'heavy-workload' : 'performance-adaptation';
    }
  }

  return {
    targetLevel,
    effectiveLevel,
    temporarilyReduced: effectiveLevel !== targetLevel,
    reductionReason: reason,
  };
}
