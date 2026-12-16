'use client';

import { clipboardStore } from '../clipboard/clipboard-store';
import { WORKFLOW_LIBRARY_STORAGE_KEY, PRESET_LIBRARY_STORAGE_KEY } from '../flow/library-store';
import { ACTIVITY_PREFS_STORAGE_KEY, FAVORITES_STORAGE_KEY, LEGACY_FAVORITES_STORAGE_KEY, RECENT_COMMANDS_STORAGE_KEY, RECENT_TOOLS_STORAGE_KEY } from '../preferences/activity-store';
import { COLLECTIONS_STORAGE_KEY } from '../preferences/collections-store';
import { DASHBOARD_CONFIG_STORAGE_KEY } from '../preferences/dashboard-store';
import { sharedAssetStore } from '../processing/asset-store';
import { processingEngine } from '../processing/engine';
import { TERMINAL_JOB_STATES } from '../processing/types';
import { N1_PACKS_CACHE, N1_SHELL_CACHE } from '../pwa/sw-policy';
import { offlinePwaManager } from '../pwa/offline-manager';
import { sessionRecoveryManager } from '../recovery/session-recovery';
import { RECOVERY_PREFS_STORAGE_KEY } from '../recovery/types';

export interface BrowserQuotaEstimate {
  supported: boolean;
  usageBytes: number | null;
  quotaBytes: number | null;
}

export interface StorageBucketReport {
  id:
    | 'app-shell-cache'
    | 'offline-packs'
    | 'temp-assets'
    | 'recovery-sessions'
    | 'clipboard'
    | 'workflows-presets'
    | 'preferences';
  label: string;
  description: string;
  bytes: number | null;
  itemCount: number;
  protectedCount: number;
  persistentAcrossReloads: boolean;
}

export interface FullStorageAudit {
  capturedAt: number;
  quota: BrowserQuotaEstimate;
  buckets: StorageBucketReport[];
}

const PREFERENCE_LOCAL_STORAGE_KEYS: readonly string[] = [
  'n1-theme',
  'n1-graphics-quality',
  'n1-sidebar-collapsed',
  'n1-processing-preferences-v1',
  DASHBOARD_CONFIG_STORAGE_KEY,
  COLLECTIONS_STORAGE_KEY,
  ACTIVITY_PREFS_STORAGE_KEY,
  FAVORITES_STORAGE_KEY,
  LEGACY_FAVORITES_STORAGE_KEY,
  RECENT_TOOLS_STORAGE_KEY,
  RECENT_COMMANDS_STORAGE_KEY,
  RECOVERY_PREFS_STORAGE_KEY,
  'n1_client_recent_drops_v1',
  'n1_recent_boards',
];

const WORKFLOW_LOCAL_STORAGE_KEYS: readonly string[] = [
  WORKFLOW_LIBRARY_STORAGE_KEY,
  PRESET_LIBRARY_STORAGE_KEY,
];

function measureLocalStorageKeys(keys: readonly string[]): { bytes: number; count: number } {
  if (typeof window === 'undefined') return { bytes: 0, count: 0 };
  let bytes = 0;
  let count = 0;
  for (const key of keys) {
    try {
      const val = window.localStorage.getItem(key);
      if (val !== null) {
        count += 1;
        bytes += (key.length + val.length) * 2;
      }
    } catch {
      // Ignore storage access restriction
    }
  }
  return { bytes, count };
}

async function measureCacheBucket(prefix: string): Promise<{ bytes: number; entries: number }> {
  if (typeof caches === 'undefined') return { bytes: 0, entries: 0 };
  try {
    const names = await caches.keys();
    let bytes = 0;
    let entries = 0;
    for (const name of names) {
      if (!name.startsWith(prefix)) continue;
      const cache = await caches.open(name);
      const reqs = await cache.keys();
      for (const req of reqs) {
        entries += 1;
        const res = await cache.match(req);
        if (!res) continue;
        const len = res.headers.get('content-length');
        if (len && /^\d+$/.test(len)) {
          bytes += Number(len);
        } else {
          try {
            const buf = await res.clone().arrayBuffer();
            bytes += buf.byteLength;
          } catch {
            // Skip opaque/unreadable responses
          }
        }
      }
    }
    return { bytes, entries };
  } catch {
    return { bytes: 0, entries: 0 };
  }
}

export function collectProtectedAssetIds(): Set<string> {
  const protectedIds = new Set<string>();
  const jobs = processingEngine.jobStore.getAllJobs();
  for (const job of jobs) {
    if (TERMINAL_JOB_STATES.has(job.state)) continue;
    for (const id of job.inputAssetIds) protectedIds.add(id);
    for (const id of job.outputAssetIds) protectedIds.add(id);
  }
  for (const clipItem of clipboardStore.getItems()) {
    if (clipItem.assetRef?.id) {
      protectedIds.add(clipItem.assetRef.id);
    }
  }
  return protectedIds;
}

export async function runStorageAudit(): Promise<FullStorageAudit> {
  let quota: BrowserQuotaEstimate = { supported: false, usageBytes: null, quotaBytes: null };
  if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
    try {
      const est = await navigator.storage.estimate();
      quota = {
        supported: true,
        usageBytes: typeof est.usage === 'number' ? est.usage : null,
        quotaBytes: typeof est.quota === 'number' ? est.quota : null,
      };
    } catch {
      quota = { supported: false, usageBytes: null, quotaBytes: null };
    }
  }

  const [shellCacheStats, packsCacheStats, recoveryStats] = await Promise.all([
    measureCacheBucket('n1-shell-'),
    measureCacheBucket('n1-offline-packs-'),
    sessionRecoveryManager.measureBytes(),
  ]);

  const assetStats = sharedAssetStore.getStats();
  const protectedIds = collectProtectedAssetIds();
  const activeAssetIds = sharedAssetStore.listActiveIds();
  const protectedAssetCount = activeAssetIds.filter(id => protectedIds.has(id)).length;

  const clipStats = clipboardStore.getStats();
  const wfStats = measureLocalStorageKeys(WORKFLOW_LOCAL_STORAGE_KEYS);
  const prefStats = measureLocalStorageKeys(PREFERENCE_LOCAL_STORAGE_KEYS);

  return {
    capturedAt: Date.now(),
    quota,
    buckets: [
      {
        id: 'app-shell-cache',
        label: 'Application Shell Cache',
        description: 'Cached HTML routes, bundled fonts, static JS chunks, and PWA icons (never API/Drop/Pair data).',
        bytes: shellCacheStats.bytes,
        itemCount: shellCacheStats.entries,
        protectedCount: 0,
        persistentAcrossReloads: true,
      },
      {
        id: 'offline-packs',
        label: 'Downloaded Codecs & Worker Packs',
        description: 'Explicitly installed offline runtimes (PDF.js worker, SQLite WASM, Tesseract OCR cores).',
        bytes: packsCacheStats.bytes,
        itemCount: packsCacheStats.entries,
        protectedCount: 0,
        persistentAcrossReloads: true,
      },
      {
        id: 'temp-assets',
        label: 'Temporary Processing Assets',
        description: 'Local working blobs in OPFS/IndexedDB/RAM created during conversions or handoffs.',
        bytes: assetStats.estimatedBytes,
        itemCount: assetStats.count,
        protectedCount: protectedAssetCount,
        persistentAcrossReloads: false,
      },
      {
        id: 'recovery-sessions',
        label: 'Recoverable Session Snapshots',
        description: 'Versioned workspace layout and opt-in drafts stored locally in IndexedDB.',
        bytes: recoveryStats.bytes,
        itemCount: recoveryStats.tabCount,
        protectedCount: 0,
        persistentAcrossReloads: true,
      },
      {
        id: 'clipboard',
        label: 'Smart Clipboard Shelf (RAM Only)',
        description: 'In-memory copied items and asset handles. Cleared automatically on tab close.',
        bytes: clipStats.totalAssetBytes,
        itemCount: clipStats.count,
        protectedCount: 0,
        persistentAcrossReloads: false,
      },
      {
        id: 'workflows-presets',
        label: 'Saved Workflows & Operation Presets',
        description: 'Reusable N1 Flow definitions and tool parameter presets in localStorage.',
        bytes: wfStats.bytes,
        itemCount: wfStats.count,
        protectedCount: 0,
        persistentAcrossReloads: true,
      },
      {
        id: 'preferences',
        label: 'Preferences & Local History',
        description: 'Theme, graphics tier, dashboard layout, favorites, and recent Drop/Board shortcut history.',
        bytes: prefStats.bytes,
        itemCount: prefStats.count,
        protectedCount: 0,
        persistentAcrossReloads: true,
      },
    ],
  };
}

export async function clearStorageBucket(
  bucketId: StorageBucketReport['id']
): Promise<{ cleared: number; protectedSkipped: number; note?: string }> {
  switch (bucketId) {
    case 'app-shell-cache': {
      if (typeof caches === 'undefined') return { cleared: 0, protectedSkipped: 0 };
      const keys = await caches.keys();
      let deleted = 0;
      for (const key of keys) {
        if (key.startsWith('n1-shell-') || key === N1_SHELL_CACHE) {
          if (await caches.delete(key)) deleted += 1;
        }
      }
      await offlinePwaManager.refreshPackStatuses();
      return { cleared: deleted, protectedSkipped: 0 };
    }
    case 'offline-packs': {
      if (typeof caches === 'undefined') return { cleared: 0, protectedSkipped: 0 };
      const keys = await caches.keys();
      let deleted = 0;
      for (const key of keys) {
        if (key.startsWith('n1-offline-packs-') || key === N1_PACKS_CACHE) {
          if (await caches.delete(key)) deleted += 1;
        }
      }
      await offlinePwaManager.refreshPackStatuses();
      return { cleared: deleted, protectedSkipped: 0 };
    }
    case 'temp-assets': {
      const protectedIds = collectProtectedAssetIds();
      const totalTemp = sharedAssetStore.listActiveIds();
      const cleared = await sharedAssetStore.clearUnprotectedTemporaryAssets(protectedIds);
      const protectedSkipped = totalTemp.filter(id => protectedIds.has(id)).length;
      return {
        cleared,
        protectedSkipped,
        note:
          protectedSkipped > 0
            ? `${protectedSkipped} asset(s) currently used by active jobs or pinned clipboard items were preserved.`
            : undefined,
      };
    }
    case 'recovery-sessions': {
      await sessionRecoveryManager.clearSnapshot();
      return { cleared: 1, protectedSkipped: 0 };
    }
    case 'clipboard': {
      const count = clipboardStore.getItems().length;
      clipboardStore.clearAll();
      return { cleared: count, protectedSkipped: 0 };
    }
    case 'workflows-presets': {
      let cleared = 0;
      if (typeof window !== 'undefined') {
        for (const key of WORKFLOW_LOCAL_STORAGE_KEYS) {
          if (window.localStorage.getItem(key) !== null) {
            window.localStorage.removeItem(key);
            cleared += 1;
          }
        }
      }
      return { cleared, protectedSkipped: 0 };
    }
    case 'preferences': {
      let cleared = 0;
      if (typeof window !== 'undefined') {
        for (const key of PREFERENCE_LOCAL_STORAGE_KEYS) {
          if (window.localStorage.getItem(key) !== null) {
            window.localStorage.removeItem(key);
            cleared += 1;
          }
        }
      }
      return { cleared, protectedSkipped: 0 };
    }
  }
}

export async function clearAllEligibleLocalData(): Promise<{ protectedSkipped: number }> {
  let totalProtected = 0;
  const order: StorageBucketReport['id'][] = [
    'temp-assets',
    'recovery-sessions',
    'clipboard',
    'offline-packs',
    'app-shell-cache',
    'workflows-presets',
    'preferences',
  ];
  for (const id of order) {
    const res = await clearStorageBucket(id);
    totalProtected += res.protectedSkipped;
  }
  return { protectedSkipped: totalProtected };
}
