'use client';

import { useEffect, useState } from 'react';
import { N1_PACKS_CACHE, N1_SHELL_CACHE } from './sw-policy';

export type OfflinePackId = 'core-shell' | 'pdf-worker' | 'sqlite-wasm' | 'ocr-runtime';

export interface OfflinePackDefinition {
  id: OfflinePackId;
  title: string;
  description: string;
  urls: readonly string[];
  targetCache: 'shell' | 'packs';
  expectedBytes: number;
  enablesFeatures: readonly string[];
}

export interface OfflinePackRuntimeStatus {
  definition: OfflinePackDefinition;
  installed: boolean;
  cachedUrlCount: number;
  totalUrlCount: number;
  measuredBytes: number;
  downloading: boolean;
  progressPct: number;
  error: string | null;
}

export interface OfflineFeatureStatus {
  feature: string;
  availableOffline: boolean;
  requiresNetwork: boolean;
  statusBadge?: 'Network Only' | 'Offline Ready' | 'Needs Pack' | 'Conditional Offline';
  missingPackIds: OfflinePackId[];
  reason: string;
}

export interface PwaRuntimeSnapshot {
  isOnline: boolean;
  isStandalone: boolean;
  isIosSafari: boolean;
  canPromptInstall: boolean;
  swSupported: boolean;
  swState: 'unsupported' | 'registering' | 'active' | 'error';
  swVersion: string | null;
  swError: string | null;
  updateAvailable: boolean;
  packs: OfflinePackRuntimeStatus[];
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

/**
 * Exact sizes measured from `apps/web/public/workers/` on disk.
 * Core shell estimates reflect baseline pre-warmed HTML routes (actual cached bytes are measured dynamically).
 */
export const OFFLINE_RESOURCE_PACKS: readonly OfflinePackDefinition[] = [
  {
    id: 'core-shell',
    title: 'Core Shell & Client Utilities',
    description:
      'Caches main app shell pages (/tools, /workspace, /studio/image, /studio/developer, /studio/file, /flow, /inspect, /privacy) for offline navigation.',
    urls: [
      '/',
      '/tools',
      '/tools/json-formatter',
      '/tools/word-counter',
      '/tools/regex-tester',
      '/tools/base64-encoder',
      '/tools/hash-generator',
      '/tools/image-converter',
      '/workspace',
      '/studio/image',
      '/studio/developer',
      '/studio/file',
      '/flow',
      '/inspect',
      '/privacy',
    ],
    targetCache: 'shell',
    expectedBytes: 512 * 1024,
    enablesFeatures: ['32 Client Utilities HTML', 'Image Studio', 'Developer Studio', 'File Studio', 'N1 Flow'],
  },
  {
    id: 'pdf-worker',
    title: 'PDF Studio Visual Renderer',
    description: 'Caches the self-hosted PDF.js worker script for offline page previews and scanned PDF OCR.',
    urls: ['/workers/pdf.worker.min.mjs'],
    targetCache: 'packs',
    expectedBytes: 1417586,
    enablesFeatures: ['PDF Studio Preview', 'PDF Page Thumbnails', 'Scanned PDF OCR Rendering'],
  },
  {
    id: 'sqlite-wasm',
    title: 'SQLite Playground Runtime',
    description: 'Caches the self-hosted WebAssembly SQL engine and Web Worker for offline SQL queries.',
    urls: ['/workers/worker.sql-wasm.js', '/workers/sql-wasm.wasm'],
    targetCache: 'packs',
    expectedBytes: 755629,
    enablesFeatures: ['SQLite Playground'],
  },
  {
    id: 'ocr-runtime',
    title: 'Local OCR Engine Core',
    description:
      'Caches Tesseract worker and SIMD/standard WASM cores locally. Language traineddata files download per selected language on first OCR run.',
    urls: [
      '/workers/tesseract/worker.min.js',
      '/workers/tesseract/tesseract-core-simd-lstm.wasm.js',
      '/workers/tesseract/tesseract-core-simd-lstm.wasm',
      '/workers/tesseract/tesseract-core-lstm.wasm.js',
      '/workers/tesseract/tesseract-core-lstm.wasm',
    ],
    targetCache: 'packs',
    expectedBytes: 13619925,
    enablesFeatures: ['Local OCR WASM Core'],
  },
];

async function measureCachedResponseBytes(res: Response | undefined): Promise<number> {
  if (!res) return 0;
  const headerLen = res.headers.get('content-length');
  if (headerLen && /^\d+$/.test(headerLen)) {
    return Number(headerLen);
  }
  try {
    const buf = await res.clone().arrayBuffer();
    return buf.byteLength;
  } catch {
    return 0;
  }
}

class N1OfflinePwaManager {
  private listeners = new Set<() => void>();
  private initialized = false;
  private deferredInstallPrompt: BeforeInstallPromptEvent | null = null;
  private registration: ServiceWorkerRegistration | null = null;
  private preUpdateHook: (() => Promise<void> | void) | null = null;

  private state: PwaRuntimeSnapshot = {
    isOnline: true,
    isStandalone: false,
    isIosSafari: false,
    canPromptInstall: false,
    swSupported: false,
    swState: 'unsupported',
    swVersion: null,
    swError: null,
    updateAvailable: false,
    packs: OFFLINE_RESOURCE_PACKS.map(def => ({
      definition: def,
      installed: false,
      cachedUrlCount: 0,
      totalUrlCount: def.urls.length,
      measuredBytes: 0,
      downloading: false,
      progressPct: 0,
      error: null,
    })),
  };

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify(): void {
    for (const listener of this.listeners) {
      try {
        listener();
      } catch {
        // Isolate subscriber exceptions
      }
    }
  }

  getSnapshot(): PwaRuntimeSnapshot {
    return this.state;
  }

  registerPreUpdateHook(hook: () => Promise<void> | void): () => void {
    this.preUpdateHook = hook;
    return () => {
      if (this.preUpdateHook === hook) {
        this.preUpdateHook = null;
      }
    };
  }

  init(): void {
    if (this.initialized || typeof window === 'undefined') return;
    this.initialized = true;

    const ua = window.navigator.userAgent || '';
    const isIos = /iPad|iPhone|iPod/.test(ua);
    const isSafari = /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS|Chrome/.test(ua);
    const navStandalone = (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
    const displayStandalone = window.matchMedia?.('(display-mode: standalone)').matches ?? false;
    const swSupported = 'serviceWorker' in navigator && typeof caches !== 'undefined';

    this.state = {
      ...this.state,
      isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
      isStandalone: navStandalone || displayStandalone,
      isIosSafari: isIos && isSafari && !(navStandalone || displayStandalone),
      swSupported,
      swState: swSupported ? 'registering' : 'unsupported',
    };

    const syncOnline = () => {
      this.state = { ...this.state, isOnline: navigator.onLine };
      this.notify();
    };
    window.addEventListener('online', syncOnline);
    window.addEventListener('offline', syncOnline);

    window.addEventListener('beforeinstallprompt', event => {
      event.preventDefault();
      this.deferredInstallPrompt = event as BeforeInstallPromptEvent;
      this.state = { ...this.state, canPromptInstall: true };
      this.notify();
    });

    window.addEventListener('appinstalled', () => {
      this.deferredInstallPrompt = null;
      this.state = { ...this.state, canPromptInstall: false, isStandalone: true };
      this.notify();
    });

    if (swSupported) {
      void this.registerServiceWorker();
    } else {
      this.notify();
    }

    void this.refreshPackStatuses();
  }

  private async registerServiceWorker(): Promise<void> {
    try {
      const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
      this.registration = reg;

      const watchInstalling = (sw: ServiceWorker | null) => {
        if (!sw) return;
        sw.addEventListener('statechange', () => {
          if (sw.state === 'installed' && navigator.serviceWorker.controller) {
            this.state = { ...this.state, updateAvailable: true };
            this.notify();
          } else if (sw.state === 'activated') {
            this.state = { ...this.state, swState: 'active' };
            void this.querySwVersion();
            this.notify();
          }
        });
      };

      if (reg.waiting && navigator.serviceWorker.controller) {
        this.state = { ...this.state, updateAvailable: true };
      }
      if (reg.installing) {
        watchInstalling(reg.installing);
      }
      reg.addEventListener('updatefound', () => watchInstalling(reg.installing));

      this.state = {
        ...this.state,
        swState: reg.active ? 'active' : 'registering',
        swError: null,
      };
      this.notify();

      if (reg.active) {
        await this.querySwVersion();
      }
    } catch (err) {
      this.state = {
        ...this.state,
        swState: 'error',
        swError: err instanceof Error ? err.message : 'Service worker registration failed',
      };
      this.notify();
    }
  }

  private async querySwVersion(): Promise<void> {
    const controller = navigator.serviceWorker.controller || this.registration?.active;
    if (!controller || typeof MessageChannel === 'undefined') return;
    try {
      const version = await new Promise<string | null>(resolve => {
        const ch = new MessageChannel();
        const timer = window.setTimeout(() => resolve(null), 1500);
        ch.port1.onmessage = ev => {
          window.clearTimeout(timer);
          resolve(typeof ev.data?.version === 'string' ? ev.data.version : null);
        };
        controller.postMessage({ type: 'GET_STATUS' }, [ch.port2]);
      });
      if (version) {
        this.state = { ...this.state, swVersion: version, swState: 'active' };
        this.notify();
      }
    } catch {
      // Non-fatal
    }
  }

  async promptInstall(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
    if (!this.deferredInstallPrompt) return 'unavailable';
    await this.deferredInstallPrompt.prompt();
    const res = await this.deferredInstallPrompt.userChoice;
    if (res.outcome === 'accepted') {
      this.deferredInstallPrompt = null;
      this.state = { ...this.state, canPromptInstall: false };
      this.notify();
    }
    return res.outcome;
  }

  async applyUpdateSafely(): Promise<boolean> {
    if (!this.registration?.waiting) return false;
    if (this.preUpdateHook) {
      await this.preUpdateHook();
    }
    const waiting = this.registration.waiting;
    const reloaded = new Promise<void>(resolve => {
      const onChange = () => {
        navigator.serviceWorker.removeEventListener('controllerchange', onChange);
        resolve();
      };
      navigator.serviceWorker.addEventListener('controllerchange', onChange);
      window.setTimeout(resolve, 2500);
    });
    waiting.postMessage({ type: 'SKIP_WAITING' });
    await reloaded;
    this.state = { ...this.state, updateAvailable: false };
    this.notify();
    return true;
  }

  async checkForUpdates(): Promise<void> {
    if (!this.registration) return;
    await this.registration.update();
  }

  async refreshPackStatuses(): Promise<void> {
    if (typeof caches === 'undefined') return;
    try {
      const shellCache = await caches.open(N1_SHELL_CACHE);
      const packsCache = await caches.open(N1_PACKS_CACHE);

      const nextPacks = await Promise.all(
        this.state.packs.map(async item => {
          const cache = item.definition.targetCache === 'shell' ? shellCache : packsCache;
          let cachedUrlCount = 0;
          let measuredBytes = 0;
          for (const url of item.definition.urls) {
            const match = await cache.match(url);
            if (match) {
              cachedUrlCount += 1;
              measuredBytes += await measureCachedResponseBytes(match);
            }
          }
          const totalUrlCount = item.definition.urls.length;
          return {
            ...item,
            installed: cachedUrlCount === totalUrlCount && totalUrlCount > 0,
            cachedUrlCount,
            totalUrlCount,
            measuredBytes,
            progressPct: cachedUrlCount === totalUrlCount ? 100 : item.progressPct,
          };
        })
      );

      this.state = { ...this.state, packs: nextPacks };
      this.notify();
    } catch {
      // Cache API unavailable in strict private contexts
    }
  }

  async downloadPack(packId: OfflinePackId): Promise<boolean> {
    if (typeof caches === 'undefined') return false;
    const def = OFFLINE_RESOURCE_PACKS.find(p => p.id === packId);
    if (!def) return false;
    if (!navigator.onLine) {
      this.updatePackState(packId, { error: 'Cannot download offline pack while disconnected.' });
      return false;
    }

    this.updatePackState(packId, { downloading: true, progressPct: 5, error: null });
    try {
      const cacheName = def.targetCache === 'shell' ? N1_SHELL_CACHE : N1_PACKS_CACHE;
      const cache = await caches.open(cacheName);
      let completed = 0;
      let measuredBytes = 0;

      for (const url of def.urls) {
        const res = await fetch(url, { cache: 'reload' });
        if (!res.ok) {
          throw new Error(`HTTP ${res.status} downloading ${url}`);
        }
        measuredBytes += await measureCachedResponseBytes(res);
        await cache.put(url, res);
        completed += 1;
        this.updatePackState(packId, {
          cachedUrlCount: completed,
          measuredBytes,
          progressPct: Math.round((completed / def.urls.length) * 100),
        });
      }

      this.updatePackState(packId, {
        installed: true,
        downloading: false,
        cachedUrlCount: def.urls.length,
        measuredBytes,
        progressPct: 100,
        error: null,
      });
      return true;
    } catch (err) {
      this.updatePackState(packId, {
        downloading: false,
        error: err instanceof Error ? err.message : 'Download failed',
      });
      await this.refreshPackStatuses();
      return false;
    }
  }

  async removePack(packId: OfflinePackId): Promise<number> {
    if (typeof caches === 'undefined') return 0;
    const def = OFFLINE_RESOURCE_PACKS.find(p => p.id === packId);
    if (!def) return 0;
    const cacheName = def.targetCache === 'shell' ? N1_SHELL_CACHE : N1_PACKS_CACHE;
    const cache = await caches.open(cacheName);
    let removed = 0;
    for (const url of def.urls) {
      const ok = await cache.delete(url);
      if (ok) removed += 1;
    }
    await this.refreshPackStatuses();
    return removed;
  }

  private updatePackState(
    packId: OfflinePackId,
    patch: Partial<OfflinePackRuntimeStatus>
  ): void {
    this.state = {
      ...this.state,
      packs: this.state.packs.map(p =>
        p.definition.id === packId ? { ...p, ...patch } : p
      ),
    };
    this.notify();
  }

  getOfflineReadinessMatrix(): OfflineFeatureStatus[] {
    const installedIds = new Set(
      this.state.packs.filter(p => p.installed).map(p => p.definition.id)
    );
    const hasShell = installedIds.has('core-shell');
    const hasPdf = installedIds.has('pdf-worker');
    const hasSqlite = installedIds.has('sqlite-wasm');
    const hasOcr = installedIds.has('ocr-runtime');

    return [
      {
        feature: 'Drop (Temporary Server File/Text Transfer)',
        availableOffline: false,
        requiresNetwork: true,
        statusBadge: 'Network Only',
        missingPackIds: [],
        reason: 'Uploads temporarily to N1 servers over HTTPS and exchanges 6-character recipient codes.',
      },
      {
        feature: 'Study Board & Quably Duel',
        availableOffline: false,
        requiresNetwork: true,
        statusBadge: 'Network Only',
        missingPackIds: [],
        reason: 'Requires WebSocket room synchronization.',
      },
      {
        feature: 'QR Device Pairing (/pair)',
        availableOffline: false,
        requiresNetwork: true,
        statusBadge: 'Network Only',
        missingPackIds: [],
        reason: 'Requires short-lived server token & WebRTC/LAN signaling.',
      },
      {
        feature: 'Core Client Tools, Workspace, Image/File/Dev Studio, N1 Flow',
        availableOffline: hasShell,
        requiresNetwork: false,
        statusBadge: hasShell ? 'Offline Ready' : 'Needs Pack',
        missingPackIds: hasShell ? [] : ['core-shell'],
        reason: hasShell
          ? 'Cached for local offline execution.'
          : 'Install "Core Shell & Client Utilities" pack for guaranteed offline reloads.',
      },
      {
        feature: 'PDF Studio Visual Viewer',
        availableOffline: hasShell && hasPdf,
        requiresNetwork: false,
        statusBadge: hasShell && hasPdf ? 'Offline Ready' : 'Needs Pack',
        missingPackIds: [
          ...(hasShell ? [] : (['core-shell'] as OfflinePackId[])),
          ...(hasPdf ? [] : (['pdf-worker'] as OfflinePackId[])),
        ],
        reason:
          hasShell && hasPdf
            ? 'PDF.js worker & shell cached locally.'
            : 'Requires PDF Studio Visual Renderer pack.',
      },
      {
        feature: 'SQLite Playground',
        availableOffline: hasShell && hasSqlite,
        requiresNetwork: false,
        statusBadge: hasShell && hasSqlite ? 'Offline Ready' : 'Needs Pack',
        missingPackIds: [
          ...(hasShell ? [] : (['core-shell'] as OfflinePackId[])),
          ...(hasSqlite ? [] : (['sqlite-wasm'] as OfflinePackId[])),
        ],
        reason:
          hasShell && hasSqlite
            ? 'SQLite WASM runtime cached locally.'
            : 'Requires SQLite Playground Runtime pack.',
      },
      {
        feature: 'Local OCR Studio',
        availableOffline: hasShell && hasOcr,
        requiresNetwork: false,
        statusBadge: hasShell && hasOcr ? 'Conditional Offline' : 'Needs Pack',
        missingPackIds: [
          ...(hasShell ? [] : (['core-shell'] as OfflinePackId[])),
          ...(hasOcr ? [] : (['ocr-runtime'] as OfflinePackId[])),
        ],
        reason: hasShell && hasOcr
          ? 'Recognition runs 100% locally via WASM. Initial runtime & language traineddata (~10–15 MB each for English/Hindi/Telugu) download once online; cached languages work offline.'
          : 'Recognition runs locally in browser WASM, not on servers. Install Local OCR Engine Core + load each language once online for conditional offline use.',
      },
    ];
  }
}

export const offlinePwaManager = new N1OfflinePwaManager();

export function useOfflinePwaState(): PwaRuntimeSnapshot {
  const [snap, setSnap] = useState<PwaRuntimeSnapshot>(() => offlinePwaManager.getSnapshot());
  useEffect(() => {
    offlinePwaManager.init();
    setSnap(offlinePwaManager.getSnapshot());
    return offlinePwaManager.subscribe(() => setSnap(offlinePwaManager.getSnapshot()));
  }, []);
  return snap;
}
