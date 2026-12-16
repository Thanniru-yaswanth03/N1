'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useTheme } from '../theme-provider';
import {
  GRAPHICS_PRESET_SPECS,
  INITIAL_ADAPTIVE_PERFORMANCE_STATE,
  evaluatePerformanceSample,
  resolveEffectiveGraphics,
} from '../../lib/graphics/quality-controller';
import { probeBrowserCapabilities } from '../../lib/graphics/webgl-probe';
import { subscribeHeavyWorkloads } from '../../lib/graphics/workload-coordinator';
import {
  GRAPHICS_STORAGE_KEY,
  type AdaptivePerformanceState,
  type EffectiveGraphicsLevel,
  type GraphicsCapabilitySnapshot,
  type GraphicsPreference,
  type GraphicsQualityPresetSpec,
  type QualityReductionReason,
} from '../../lib/graphics/types';

export interface GraphicsContextValue {
  preference: GraphicsPreference;
  targetLevel: EffectiveGraphicsLevel;
  effectiveLevel: EffectiveGraphicsLevel;
  presetSpec: GraphicsQualityPresetSpec;
  capabilities: GraphicsCapabilitySnapshot;
  webglAvailable: boolean;
  webglFailed: boolean;
  temporarilyReduced: boolean;
  reductionReason: QualityReductionReason;
  heavyWorkloadActive: boolean;
  activeWorkloadIds: readonly string[];
  isDocumentHidden: boolean;
  fpsEstimate: number | null;
  setPreference: (pref: GraphicsPreference) => void;
  resetPreference: () => void;
  reportWebGLFailure: () => void;
  reportWebGLRestored: () => void;
  reportFrameWindow: (avgFrameMs: number, p95FrameMs: number, longTaskCount?: number) => void;
}

const DEFAULT_CAPABILITIES: GraphicsCapabilitySnapshot = {
  supportsWebGL: true,
  supportsWebGL2: true,
  devicePixelRatio: 1,
  coarsePointer: false,
  viewportWidth: 1280,
  saveData: false,
  prefersReducedMotion: false,
};

const GraphicsContext = createContext<GraphicsContextValue | undefined>(undefined);

function isValidPreference(val: string | null): val is GraphicsPreference {
  return (
    val === 'auto' ||
    val === 'ultra' ||
    val === 'high' ||
    val === 'balanced' ||
    val === 'low' ||
    val === 'reduced-motion'
  );
}

export function GraphicsProvider({ children }: { children: React.ReactNode }) {
  const { prefersReducedMotion } = useTheme();
  const [preference, setPreferenceState] = useState<GraphicsPreference>('auto');
  const [capabilities, setCapabilities] = useState<GraphicsCapabilitySnapshot>(DEFAULT_CAPABILITIES);
  const [adaptiveState, setAdaptiveState] = useState<AdaptivePerformanceState>(
    INITIAL_ADAPTIVE_PERFORMANCE_STATE
  );
  const [webglFailed, setWebglFailed] = useState(false);
  const [activeWorkloadIds, setActiveWorkloadIds] = useState<readonly string[]>([]);
  const [isDocumentHidden, setIsDocumentHidden] = useState(false);
  const effectiveLevelRef = useRef<EffectiveGraphicsLevel>('balanced');

  // Hydrate persisted user graphics preference & probe browser capabilities on mount
  useEffect(() => {
    try {
      const saved = localStorage.getItem(GRAPHICS_STORAGE_KEY);
      if (isValidPreference(saved)) {
        setPreferenceState(saved);
      }
    } catch {
      // Ignore private-browsing storage read errors
    }

    const updateCaps = () => {
      setCapabilities(probeBrowserCapabilities(prefersReducedMotion));
    };
    updateCaps();

    let resizeTimer: number | null = null;
    const onResize = () => {
      if (resizeTimer) window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(updateCaps, 180);
    };
    window.addEventListener('resize', onResize, { passive: true });
    return () => {
      window.removeEventListener('resize', onResize);
      if (resizeTimer) window.clearTimeout(resizeTimer);
    };
  }, [prefersReducedMotion]);

  // Subscribe to document visibility (pause GPU/rAF cleanly in background tabs)
  useEffect(() => {
    if (typeof document === 'undefined') return;
    setIsDocumentHidden(document.visibilityState === 'hidden');
    const handleVisibility = () => {
      setIsDocumentHidden(document.visibilityState === 'hidden');
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, []);

  // Subscribe to computational workload coordinator (Image Converter, PDF, OCR)
  useEffect(() => {
    return subscribeHeavyWorkloads(ids => {
      setActiveWorkloadIds(ids);
    });
  }, []);

  // Optional PerformanceObserver for long main-thread tasks (> 65ms) during Auto mode
  useEffect(() => {
    if (
      typeof PerformanceObserver === 'undefined' ||
      !PerformanceObserver.supportedEntryTypes?.includes('longtask')
    ) {
      return;
    }

    let recentLongTasks = 0;
    const observer = new PerformanceObserver(list => {
      for (const entry of list.getEntries()) {
        if (entry.duration > 70) recentLongTasks++;
      }
      if (recentLongTasks >= 2) {
        setAdaptiveState(prev =>
          evaluatePerformanceSample(
            prev,
            {
              avgFrameMs: prev.lastAvgFrameMs ?? 30,
              p95FrameMs: 55,
              longTaskCount: recentLongTasks,
              timestamp: Date.now(),
            },
            effectiveLevelRef.current
          )
        );
        recentLongTasks = 0;
      }
    });

    try {
      observer.observe({ type: 'longtask', buffered: false });
    } catch {
      // Some engines ignore longtask type silently
    }
    const resetId = window.setInterval(() => {
      recentLongTasks = 0;
    }, 5000);

    return () => {
      observer.disconnect();
      window.clearInterval(resetId);
    };
  }, []);

  const heavyWorkloadActive = activeWorkloadIds.length > 0;

  const resolution = useMemo(
    () =>
      resolveEffectiveGraphics({
        preference,
        capabilities,
        adaptiveState,
        webglFailed,
        heavyWorkloadActive,
      }),
    [preference, capabilities, adaptiveState, webglFailed, heavyWorkloadActive]
  );

  effectiveLevelRef.current = resolution.effectiveLevel;

  const setPreference = useCallback((nextPref: GraphicsPreference) => {
    setPreferenceState(nextPref);
    setAdaptiveState(INITIAL_ADAPTIVE_PERFORMANCE_STATE);
    try {
      localStorage.setItem(GRAPHICS_STORAGE_KEY, nextPref);
    } catch {
      // Ignore private browsing localStorage failure
    }
  }, []);

  const resetPreference = useCallback(() => {
    setPreference('auto');
  }, [setPreference]);

  const reportWebGLFailure = useCallback(() => {
    setWebglFailed(true);
  }, []);

  const reportWebGLRestored = useCallback(() => {
    setWebglFailed(false);
  }, []);

  const reportFrameWindow = useCallback(
    (avgFrameMs: number, p95FrameMs: number, longTaskCount = 0) => {
      setAdaptiveState(prev =>
        evaluatePerformanceSample(
          prev,
          { avgFrameMs, p95FrameMs, longTaskCount, timestamp: Date.now() },
          effectiveLevelRef.current
        )
      );
    },
    []
  );

  const fpsEstimate = useMemo(() => {
    if (!adaptiveState.lastAvgFrameMs || adaptiveState.lastAvgFrameMs <= 0) return null;
    return Math.min(120, Math.max(1, Math.round(1000 / adaptiveState.lastAvgFrameMs)));
  }, [adaptiveState.lastAvgFrameMs]);

  const value: GraphicsContextValue = useMemo(
    () => ({
      preference,
      targetLevel: resolution.targetLevel,
      effectiveLevel: resolution.effectiveLevel,
      presetSpec: GRAPHICS_PRESET_SPECS[resolution.effectiveLevel],
      capabilities,
      webglAvailable: capabilities.supportsWebGL,
      webglFailed,
      temporarilyReduced: resolution.temporarilyReduced,
      reductionReason: resolution.reductionReason,
      heavyWorkloadActive,
      activeWorkloadIds,
      isDocumentHidden,
      fpsEstimate,
      setPreference,
      resetPreference,
      reportWebGLFailure,
      reportWebGLRestored,
      reportFrameWindow,
    }),
    [
      preference,
      resolution,
      capabilities,
      webglFailed,
      heavyWorkloadActive,
      activeWorkloadIds,
      isDocumentHidden,
      fpsEstimate,
      setPreference,
      resetPreference,
      reportWebGLFailure,
      reportWebGLRestored,
      reportFrameWindow,
    ]
  );

  return <GraphicsContext.Provider value={value}>{children}</GraphicsContext.Provider>;
}

export function useGraphicsContext(): GraphicsContextValue {
  const ctx = useContext(GraphicsContext);
  if (!ctx) {
    throw new Error('useGraphicsQuality must be used within a GraphicsProvider');
  }
  return ctx;
}
