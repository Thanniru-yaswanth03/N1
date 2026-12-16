/**
 * Centralized browser resource lifecycle registry preventing orphaned object URLs,
 * decoded ImageBitmaps, canvas memory, intervals/timeouts, observers, and AbortControllers.
 */

export interface LifecycleObserverHandle {
  disconnect: () => void;
}

class ProcessingLifecycleManager {
  private urls = new Set<string>();
  private bitmaps = new Set<ImageBitmap>();
  private timers = new Set<ReturnType<typeof setTimeout>>();
  private observers = new Set<LifecycleObserverHandle>();
  private controllers = new Set<AbortController>();
  private totalUrlsCreated = 0;
  private totalUrlsRevoked = 0;

  createObjectUrl(blob: Blob): string {
    const url = URL.createObjectURL(blob);
    this.urls.add(url);
    this.totalUrlsCreated += 1;
    return url;
  }

  revokeObjectUrl(url?: string | null): void {
    if (!url) return;
    try {
      URL.revokeObjectURL(url);
    } catch {
      // Ignore already revoked URLs
    }
    if (this.urls.delete(url)) {
      this.totalUrlsRevoked += 1;
    } else {
      this.totalUrlsRevoked += 1;
    }
  }

  trackBitmap(bitmap: ImageBitmap): ImageBitmap {
    this.bitmaps.add(bitmap);
    return bitmap;
  }

  closeBitmap(bitmap?: ImageBitmap | null): void {
    if (!bitmap) return;
    this.bitmaps.delete(bitmap);
    try {
      bitmap.close();
    } catch {
      // Already closed
    }
  }

  releaseCanvas(canvas?: HTMLCanvasElement | OffscreenCanvas | null): void {
    if (!canvas) return;
    try {
      canvas.width = 0;
      canvas.height = 0;
    } catch {
      // Ignore detached canvas cleanup errors
    }
  }

  registerAbortController(controller = new AbortController()): AbortController {
    this.controllers.add(controller);
    return controller;
  }

  abortAndReleaseController(controller?: AbortController | null, reason?: string): void {
    if (!controller) return;
    this.controllers.delete(controller);
    if (!controller.signal.aborted) {
      try {
        controller.abort(reason);
      } catch {
        // Ignore abort errors
      }
    }
  }

  setTimeoutTracked(fn: () => void, ms: number): ReturnType<typeof setTimeout> {
    const handle = setTimeout(() => {
      this.timers.delete(handle);
      fn();
    }, ms);
    this.timers.add(handle);
    return handle;
  }

  clearTimeoutTracked(handle?: ReturnType<typeof setTimeout> | null): void {
    if (!handle) return;
    clearTimeout(handle);
    this.timers.delete(handle);
  }

  trackObserver<T extends LifecycleObserverHandle>(observer: T): T {
    this.observers.add(observer);
    return observer;
  }

  disconnectObserver(observer?: LifecycleObserverHandle | null): void {
    if (!observer) return;
    this.observers.delete(observer);
    try {
      observer.disconnect();
    } catch {
      // Ignore disconnect errors
    }
  }

  releaseAllForTestOrShutdown(): void {
    for (const url of this.urls) {
      try {
        URL.revokeObjectURL(url);
      } catch {
        // Ignore
      }
    }
    this.urls.clear();

    for (const bm of this.bitmaps) {
      try {
        bm.close();
      } catch {
        // Ignore
      }
    }
    this.bitmaps.clear();

    for (const t of this.timers) {
      clearTimeout(t);
    }
    this.timers.clear();

    for (const obs of this.observers) {
      try {
        obs.disconnect();
      } catch {
        // Ignore
      }
    }
    this.observers.clear();

    for (const c of this.controllers) {
      if (!c.signal.aborted) {
        try {
          c.abort('shutdown');
        } catch {
          // Ignore
        }
      }
    }
    this.controllers.clear();
  }

  getStats() {
    return {
      activeUrls: this.urls.size,
      createdUrls: this.totalUrlsCreated,
      revokedUrls: this.totalUrlsRevoked,
      activeBitmaps: this.bitmaps.size,
      activeTimers: this.timers.size,
      activeObservers: this.observers.size,
      activeControllers: this.controllers.size,
    };
  }
}

export const resourceLifecycle = new ProcessingLifecycleManager();

/**
 * Creates a scoped disposal bucket tied to a tool instance or batch lifecycle.
 */
export function createScopedResourceBucket() {
  const urls = new Set<string>();
  const bitmaps = new Set<ImageBitmap>();
  const cleanups = new Set<() => void>();

  return {
    createUrl(blob: Blob): string {
      const url = resourceLifecycle.createObjectUrl(blob);
      urls.add(url);
      return url;
    },
    revokeUrl(url?: string | null): void {
      if (!url) return;
      urls.delete(url);
      resourceLifecycle.revokeObjectUrl(url);
    },
    trackBitmap(bm: ImageBitmap): ImageBitmap {
      bitmaps.add(bm);
      return resourceLifecycle.trackBitmap(bm);
    },
    closeBitmap(bm?: ImageBitmap | null): void {
      if (!bm) return;
      bitmaps.delete(bm);
      resourceLifecycle.closeBitmap(bm);
    },
    addCleanup(fn: () => void): void {
      cleanups.add(fn);
    },
    dispose(): void {
      for (const url of urls) {
        resourceLifecycle.revokeObjectUrl(url);
      }
      urls.clear();
      for (const bm of bitmaps) {
        resourceLifecycle.closeBitmap(bm);
      }
      bitmaps.clear();
      for (const fn of cleanups) {
        try {
          fn();
        } catch {
          // Isolate cleanup failure
        }
      }
      cleanups.clear();
    },
  };
}
