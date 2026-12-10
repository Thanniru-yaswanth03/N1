import type { GraphicsCapabilitySnapshot } from './types';

let cachedWebGLSupport: { webgl: boolean; webgl2: boolean } | null = null;

/**
 * Safely probes browser WebGL 1/2 context availability once and releases the probe context immediately.
 * Never throws when canvas APIs are blocked, sandboxed, or running under SSR.
 */
export function probeWebGLSupport(): { webgl: boolean; webgl2: boolean } {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return { webgl: false, webgl2: false };
  }
  if (cachedWebGLSupport) {
    return cachedWebGLSupport;
  }

  let webgl2 = false;
  let webgl = false;

  try {
    const canvas = document.createElement('canvas');
    canvas.width = 2;
    canvas.height = 2;

    const gl2 = canvas.getContext('webgl2', {
      failIfMajorPerformanceCaveat: false,
      powerPreference: 'default',
    });
    if (gl2) {
      webgl2 = true;
      webgl = true;
      const loseExt = (gl2 as WebGL2RenderingContext).getExtension('WEBGL_lose_context');
      loseExt?.loseContext();
    } else {
      const gl1 =
        canvas.getContext('webgl', { failIfMajorPerformanceCaveat: false }) ||
        canvas.getContext('experimental-webgl', { failIfMajorPerformanceCaveat: false });
      if (gl1) {
        webgl = true;
        const loseExt = (gl1 as WebGLRenderingContext).getExtension('WEBGL_lose_context');
        loseExt?.loseContext();
      }
    }
  } catch {
    webgl = false;
    webgl2 = false;
  }

  cachedWebGLSupport = { webgl, webgl2 };
  return cachedWebGLSupport;
}

/**
 * Resets cached WebGL probe result (used strictly in isolated tests).
 */
export function resetWebGLProbeCache() {
  cachedWebGLSupport = null;
}

/**
 * Collects non-invasive runtime capability hints without user-agent sniffing or GPU fingerprinting.
 */
export function probeBrowserCapabilities(prefersReducedMotionOverride?: boolean): GraphicsCapabilitySnapshot {
  if (typeof window === 'undefined') {
    return {
      supportsWebGL: false,
      supportsWebGL2: false,
      devicePixelRatio: 1,
      coarsePointer: false,
      viewportWidth: 1280,
      saveData: false,
      prefersReducedMotion: Boolean(prefersReducedMotionOverride),
    };
  }

  const { webgl, webgl2 } = probeWebGLSupport();
  const nav = navigator as Navigator & {
    deviceMemory?: number;
    connection?: { saveData?: boolean };
  };

  const coarsePointer =
    typeof window.matchMedia === 'function'
      ? window.matchMedia('(pointer: coarse)').matches
      : false;

  const prefersReducedMotion =
    prefersReducedMotionOverride !== undefined
      ? prefersReducedMotionOverride
      : typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
        : false;

  return {
    supportsWebGL: webgl,
    supportsWebGL2: webgl2,
    devicePixelRatio: Math.min(window.devicePixelRatio || 1, 3),
    coarsePointer,
    viewportWidth: window.innerWidth || 1280,
    hardwareConcurrency: typeof nav.hardwareConcurrency === 'number' ? nav.hardwareConcurrency : undefined,
    deviceMemory: typeof nav.deviceMemory === 'number' ? nav.deviceMemory : undefined,
    saveData: Boolean(nav.connection?.saveData),
    prefersReducedMotion,
  };
}
