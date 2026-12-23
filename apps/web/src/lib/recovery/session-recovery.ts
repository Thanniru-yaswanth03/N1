'use client';

import { useEffect, useState } from 'react';
import { sharedAssetStore } from '../processing/asset-store';
import type { ProcessingJobRecord } from '../processing/types';
import {
  DEFAULT_RECOVERY_PREFERENCES,
  MAX_RECOVERABLE_JOBS,
  MAX_SNAPSHOT_BYTES,
  RECOVERY_DB_NAME,
  RECOVERY_PREFS_STORAGE_KEY,
  RECOVERY_RECORD_KEY,
  RECOVERY_SCHEMA_VERSION,
  RECOVERY_STORE_NAME,
  type RecoverableAssetRef,
  type RecoverableFlowDraftSnapshot,
  type RecoverableImageRecipeSnapshot,
  type RecoverableJobEntry,
  type RecoverablePdfStateSnapshot,
  type RecoverableTabSnapshot,
  type RecoveryLoadResult,
  type RecoveryPreferences,
  type SessionRecoverySnapshot,
} from './types';

export const RECOVERY_UPDATED_EVENT = 'n1:session-recovery-updated';

const SENSITIVE_KEY_PATTERN =
  /password|passphrase|secret|token|auth|bearer|cookie|credential|apikey|privatekey|clipboard/i;

const SENSITIVE_VALUE_PATTERNS: readonly RegExp[] = [
  /^Bearer\s+[A-Za-z0-9._-]+/i,
  /^eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/,
  /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/,
];

const NETWORK_OPERATION_PATTERNS: readonly RegExp[] = [
  /^drop\./i,
  /^pair\./i,
  /^board\./i,
  /^duel\./i,
  /upload/i,
  /remote/i,
];

const MAX_STRING_CHARS = 32_000;
const MAX_NESTED_DEPTH = 6;

export function isSensitiveKeyName(key: string): boolean {
  return SENSITIVE_KEY_PATTERN.test(key);
}

export function isSensitiveStringValue(val: string): boolean {
  return SENSITIVE_VALUE_PATTERNS.some(re => re.test(val.trim()));
}

export function isNetworkOperationId(operationId: string): boolean {
  return NETWORK_OPERATION_PATTERNS.some(re => re.test(operationId));
}

export function sanitizeRecoveryValue(
  value: unknown,
  options: { includeDraftText: boolean },
  depth = 0
): unknown {
  if (depth > MAX_NESTED_DEPTH) return undefined;
  if (value === null || typeof value === 'boolean' || typeof value === 'number') {
    return typeof value === 'number' && !Number.isFinite(value) ? undefined : value;
  }
  if (typeof value === 'string') {
    if (!options.includeDraftText && value.length > 240) {
      return undefined;
    }
    if (isSensitiveStringValue(value)) {
      return undefined;
    }
    return value.length > MAX_STRING_CHARS ? value.slice(0, MAX_STRING_CHARS) : value;
  }
  if (Array.isArray(value)) {
    const out: unknown[] = [];
    for (const item of value.slice(0, 60)) {
      const cleaned = sanitizeRecoveryValue(item, options, depth + 1);
      if (cleaned !== undefined) out.push(cleaned);
    }
    return out;
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
      if (isSensitiveKeyName(k)) continue;
      const cleaned = sanitizeRecoveryValue(v, options, depth + 1);
      if (cleaned !== undefined) {
        out[k] = cleaned;
      }
    }
    return out;
  }
  return undefined;
}

export function sanitizeJobForRecovery(job: ProcessingJobRecord): RecoverableJobEntry {
  const wasNetworkAction = isNetworkOperationId(job.operationId);
  const stillActive =
    job.state === 'queued' ||
    job.state === 'preparing' ||
    job.state === 'running' ||
    job.state === 'paused' ||
    job.state === 'cancelling';

  const nextState: RecoverableJobEntry['state'] = stillActive
    ? 'interrupted'
    : job.state === 'completed' || job.state === 'failed' || job.state === 'cancelled'
      ? job.state
      : 'interrupted';

  const resumable =
    nextState === 'interrupted' && !wasNetworkAction && Boolean(job.supportsRetry);

  return {
    jobId: job.id,
    operationId: job.operationId,
    operationTitle: job.operationTitle || job.operationId,
    toolSlug: job.toolSlug,
    state: nextState,
    wasNetworkAction,
    resumable,
    progress: Number.isFinite(job.progress) ? Math.min(100, Math.max(0, job.progress)) : 0,
    labelSafe:
      job.labelSafe && !isSensitiveStringValue(job.labelSafe)
        ? job.labelSafe.slice(0, 120)
        : undefined,
  };
}

export function sanitizeRecoverySnapshot(
  raw: SessionRecoverySnapshot,
  prefs: RecoveryPreferences
): SessionRecoverySnapshot {
  const tabs: RecoverableTabSnapshot[] = (raw.workspace?.tabs ?? []).slice(0, 12).map(t => ({
    tab: { ...t.tab },
    toolConfigState:
      (sanitizeRecoveryValue(t.toolConfigState ?? {}, {
        includeDraftText: prefs.persistPrivateDrafts,
      }) as Record<string, unknown>) || {},
  }));

  const retainedAssets: RecoverableAssetRef[] = prefs.retainLocalAssets
    ? (raw.retainedAssets ?? []).slice(0, 24).map(a => ({
        assetId: String(a.assetId),
        name: String(a.name).slice(0, 160),
        mimeType: String(a.mimeType).slice(0, 100),
        sizeBytes: Number.isFinite(a.sizeBytes) ? Math.max(0, a.sizeBytes) : 0,
      }))
    : [];

  const studios: SessionRecoverySnapshot['studios'] = {};
  if (raw.studios?.imageRecipe) {
    studios.imageRecipe = sanitizeRecoveryValue(raw.studios.imageRecipe, {
      includeDraftText: prefs.persistPrivateDrafts,
    }) as RecoverableImageRecipeSnapshot;
  }
  if (raw.studios?.pdfState) {
    studios.pdfState = sanitizeRecoveryValue(raw.studios.pdfState, {
      includeDraftText: prefs.persistPrivateDrafts,
    }) as RecoverablePdfStateSnapshot;
  }
  if (raw.studios?.flowDraft) {
    const cleanedFlow = { ...raw.studios.flowDraft };
    if (!prefs.persistPrivateDrafts || (cleanedFlow.serializedGraph && isSensitiveStringValue(cleanedFlow.serializedGraph))) {
      delete cleanedFlow.serializedGraph;
    }
    studios.flowDraft = cleanedFlow as RecoverableFlowDraftSnapshot;
  }

  return {
    version: RECOVERY_SCHEMA_VERSION,
    savedAt: raw.savedAt,
    expiresAt: raw.expiresAt,
    includesPrivateDrafts: prefs.persistPrivateDrafts,
    includesRetainedAssets: prefs.retainLocalAssets,
    lastRoute: typeof raw.lastRoute === 'string' && raw.lastRoute.startsWith('/') ? raw.lastRoute : '/workspace',
    workspace: {
      layout: raw.workspace.layout,
      splitRatio: raw.workspace.splitRatio,
      leftTabId: raw.workspace.leftTabId,
      rightTabId: raw.workspace.rightTabId,
      activePane: raw.workspace.activePane,
      maximizedPane: raw.workspace.maximizedPane,
      tabs,
    },
    studios,
    retainedAssets,
    jobs: (raw.jobs ?? []).slice(0, MAX_RECOVERABLE_JOBS),
  };
}

export function parseRecoveryPayload(
  payload: unknown,
  now = Date.now(),
  existingAssetIds?: ReadonlySet<string>
): RecoveryLoadResult {
  if (!payload) return { status: 'empty' };
  let parsed: unknown = payload;
  if (typeof payload === 'string') {
    try {
      parsed = JSON.parse(payload);
    } catch {
      return { status: 'corrupt', reason: 'Malformed JSON in stored recovery snapshot' };
    }
  }
  if (!parsed || typeof parsed !== 'object') {
    return { status: 'corrupt', reason: 'Snapshot is not a valid object' };
  }

  const snap = parsed as Partial<SessionRecoverySnapshot>;
  if (snap.version !== RECOVERY_SCHEMA_VERSION || !snap.workspace || !Array.isArray(snap.workspace.tabs)) {
    return { status: 'corrupt', reason: 'Unsupported or incomplete snapshot version' };
  }
  if (typeof snap.expiresAt === 'number' && snap.expiresAt <= now) {
    return { status: 'expired', expiredAt: snap.expiresAt };
  }

  const retained = Array.isArray(snap.retainedAssets) ? snap.retainedAssets : [];
  const missingAssets = existingAssetIds
    ? retained.filter(a => !existingAssetIds.has(a.assetId))
    : [];

  return {
    status: 'ok',
    snapshot: snap as SessionRecoverySnapshot,
    missingAssets,
  };
}

function readRecoveryPrefsFromStorage(): RecoveryPreferences {
  if (typeof window === 'undefined') return DEFAULT_RECOVERY_PREFERENCES;
  try {
    const raw = window.localStorage.getItem(RECOVERY_PREFS_STORAGE_KEY);
    if (!raw) return DEFAULT_RECOVERY_PREFERENCES;
    const parsed = JSON.parse(raw) as Partial<RecoveryPreferences>;
    if (parsed.version !== 1) return DEFAULT_RECOVERY_PREFERENCES;
    return {
      version: 1,
      enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : true,
      persistPrivateDrafts: Boolean(parsed.persistPrivateDrafts),
      retainLocalAssets: Boolean(parsed.retainLocalAssets),
      retentionHours:
        typeof parsed.retentionHours === 'number' && parsed.retentionHours >= 1 && parsed.retentionHours <= 168
          ? Math.round(parsed.retentionHours)
          : DEFAULT_RECOVERY_PREFERENCES.retentionHours,
    };
  } catch {
    return DEFAULT_RECOVERY_PREFERENCES;
  }
}

function openRecoveryIdb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  return new Promise(resolve => {
    try {
      const req = window.indexedDB.open(RECOVERY_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(RECOVERY_STORE_NAME)) {
          db.createObjectStore(RECOVERY_STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

class N1SessionRecoveryManager {
  private memoryFallback: string | null = null;
  private listeners = new Set<() => void>();

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify(): void {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(RECOVERY_UPDATED_EVENT));
    }
    for (const listener of this.listeners) {
      try {
        listener();
      } catch {
        // Isolate subscriber exceptions
      }
    }
  }

  getPreferences(): RecoveryPreferences {
    return readRecoveryPrefsFromStorage();
  }

  setPreferences(patch: Partial<RecoveryPreferences>): RecoveryPreferences {
    const current = this.getPreferences();
    const next: RecoveryPreferences = {
      ...current,
      ...patch,
      version: 1,
      retentionHours:
        typeof patch.retentionHours === 'number'
          ? Math.min(168, Math.max(1, Math.round(patch.retentionHours)))
          : current.retentionHours,
    };
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(RECOVERY_PREFS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage quota / private mode failures
      }
    }
    if (!next.enabled) {
      void this.clearSnapshot();
    } else {
      this.notify();
    }
    return next;
  }

  async saveSnapshot(input: {
    lastRoute: string;
    workspace: SessionRecoverySnapshot['workspace'];
    studios?: SessionRecoverySnapshot['studios'];
    jobs?: readonly ProcessingJobRecord[];
    retainedAssets?: readonly RecoverableAssetRef[];
  }): Promise<{ saved: boolean; bytes: number; reason?: string }> {
    const prefs = this.getPreferences();
    if (!prefs.enabled) {
      return { saved: false, bytes: 0, reason: 'Session recovery is disabled in Privacy Center' };
    }

    let discardedBefore = 0;
    if (typeof window !== 'undefined') {
      try {
        discardedBefore = Number(window.localStorage.getItem('n1_recovery_discarded_before_ms') || '0') || 0;
      } catch {
        // Ignore storage read failures
      }
    }
    const now = Math.max(Date.now(), discardedBefore + 1);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.removeItem('n1_recovery_discarded_before_ms');
      } catch {
        // Ignore storage cleanup failures
      }
    }
    const raw: SessionRecoverySnapshot = {
      version: RECOVERY_SCHEMA_VERSION,
      savedAt: now,
      expiresAt: now + prefs.retentionHours * 3600_000,
      includesPrivateDrafts: prefs.persistPrivateDrafts,
      includesRetainedAssets: prefs.retainLocalAssets,
      lastRoute: input.lastRoute,
      workspace: input.workspace,
      studios: input.studios ?? {},
      retainedAssets: [...(input.retainedAssets ?? [])],
      jobs: (input.jobs ?? []).map(sanitizeJobForRecovery),
    };

    const sanitized = sanitizeRecoverySnapshot(raw, prefs);
    const json = JSON.stringify(sanitized);
    if (json.length > MAX_SNAPSHOT_BYTES) {
      // Strip optional flow serialized graph & extra configs if oversized
      if (sanitized.studios.flowDraft) {
        delete sanitized.studios.flowDraft.serializedGraph;
      }
      for (const tabSnap of sanitized.workspace.tabs) {
        tabSnap.toolConfigState = {};
      }
    }
    const finalJson = JSON.stringify(sanitized);
    if (finalJson.length > MAX_SNAPSHOT_BYTES) {
      return { saved: false, bytes: finalJson.length, reason: 'Recovery snapshot exceeded safe storage budget' };
    }

    this.memoryFallback = finalJson;
    const db = await openRecoveryIdb();
    if (db) {
      await new Promise<void>(resolve => {
        try {
          const tx = db.transaction(RECOVERY_STORE_NAME, 'readwrite');
          tx.objectStore(RECOVERY_STORE_NAME).put(finalJson, RECOVERY_RECORD_KEY);
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => {
            db.close();
            resolve();
          };
        } catch {
          db.close();
          resolve();
        }
      });
    } else if (typeof window !== 'undefined') {
      try {
        window.sessionStorage.setItem(RECOVERY_DB_NAME, finalJson);
      } catch {
        // Ignore session storage errors
      }
    }

    this.notify();
    return { saved: true, bytes: finalJson.length };
  }

  async loadSnapshot(): Promise<RecoveryLoadResult> {
    let rawPayload: unknown = null;
    const db = await openRecoveryIdb();
    if (db) {
      rawPayload = await new Promise<unknown>(resolve => {
        try {
          const tx = db.transaction(RECOVERY_STORE_NAME, 'readonly');
          const req = tx.objectStore(RECOVERY_STORE_NAME).get(RECOVERY_RECORD_KEY);
          req.onsuccess = () => {
            db.close();
            resolve(req.result ?? null);
          };
          req.onerror = () => {
            db.close();
            resolve(null);
          };
        } catch {
          db.close();
          resolve(null);
        }
      });
    }
    if (!rawPayload && typeof window !== 'undefined') {
      try {
        rawPayload = window.sessionStorage.getItem(RECOVERY_DB_NAME) ?? this.memoryFallback;
      } catch {
        rawPayload = this.memoryFallback;
      }
    }

    const assetIds = sharedAssetStore.listActiveIds();
    const result = parseRecoveryPayload(rawPayload, Date.now(), new Set(assetIds));
    if (result.status === 'ok' && typeof window !== 'undefined') {
      try {
        const discardedBefore = Number(
          window.localStorage.getItem('n1_recovery_discarded_before_ms') || '0'
        );
        if (Number.isFinite(discardedBefore) && result.snapshot.savedAt <= discardedBefore) {
          await this.clearSnapshot();
          return { status: 'empty' };
        }
      } catch {
        // Ignore storage read failures
      }
    }
    if (result.status === 'expired' || result.status === 'corrupt') {
      await this.clearSnapshot();
    }
    return result;
  }

  async measureBytes(): Promise<{ bytes: number; tabCount: number; savedAt: number | null }> {
    const res = await this.loadSnapshot();
    if (res.status !== 'ok') {
      return { bytes: 0, tabCount: 0, savedAt: null };
    }
    const size = JSON.stringify(res.snapshot).length;
    return {
      bytes: size,
      tabCount: res.snapshot.workspace.tabs.length,
      savedAt: res.snapshot.savedAt,
    };
  }

  async clearSnapshot(): Promise<void> {
    this.memoryFallback = null;
    if (typeof window !== 'undefined') {
      try {
        window.sessionStorage.removeItem(RECOVERY_DB_NAME);
        window.localStorage.setItem('n1_recovery_discarded_before_ms', String(Date.now()));
      } catch {
        // Ignore
      }
    }
    const db = await openRecoveryIdb();
    if (db) {
      await new Promise<void>(resolve => {
        try {
          const tx = db.transaction(RECOVERY_STORE_NAME, 'readwrite');
          tx.objectStore(RECOVERY_STORE_NAME).delete(RECOVERY_RECORD_KEY);
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => {
            db.close();
            resolve();
          };
        } catch {
          db.close();
          resolve();
        }
      });
    }
    this.notify();
  }
}

export const sessionRecoveryManager = new N1SessionRecoveryManager();

export function useRecoveryPreferences(): [RecoveryPreferences, (patch: Partial<RecoveryPreferences>) => void] {
  const [prefs, setPrefs] = useState<RecoveryPreferences>(() => sessionRecoveryManager.getPreferences());

  useEffect(() => {
    setPrefs(sessionRecoveryManager.getPreferences());
    return sessionRecoveryManager.subscribe(() => {
      setPrefs(sessionRecoveryManager.getPreferences());
    });
  }, []);

  const update = (patch: Partial<RecoveryPreferences>) => {
    const next = sessionRecoveryManager.setPreferences(patch);
    setPrefs(next);
  };

  return [prefs, update];
}
