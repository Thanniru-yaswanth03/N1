import type {
  AssetReference,
  AssetRetention,
  AssetStorageBackend,
  FileAsset,
} from './types';

const OPFS_ASSETS_DIR = 'n1-processing-assets';
const IDB_NAME = 'n1_shared_assets_v1';
const IDB_STORE = 'blobs';
const DEFAULT_ORPHAN_MAX_AGE_MS = 12 * 60 * 60 * 1000;

interface StoredAssetEntry {
  asset: FileAsset;
  owners: Set<string>;
  blob?: Blob;
  opfsKey?: string;
}

function openAssetsIdb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise(resolve => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          const store = db.createObjectStore(IDB_STORE, { keyPath: 'id' });
          store.createIndex('sessionId', 'sessionId', { unique: false });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function writeIdbBlob(id: string, sessionId: string, blob: Blob): Promise<boolean> {
  const db = await openAssetsIdb();
  if (!db) return false;
  return new Promise(resolve => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put({ id, sessionId, blob, createdAt: Date.now() });
      tx.oncomplete = () => {
        db.close();
        resolve(true);
      };
      tx.onerror = () => {
        db.close();
        resolve(false);
      };
    } catch {
      db.close();
      resolve(false);
    }
  });
}

async function readIdbBlob(id: string): Promise<Blob | null> {
  const db = await openAssetsIdb();
  if (!db) return null;
  return new Promise(resolve => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(id);
      req.onsuccess = () => {
        const row = req.result as { blob?: Blob } | undefined;
        db.close();
        resolve(row?.blob ?? null);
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

async function deleteIdbBlob(id: string): Promise<void> {
  const db = await openAssetsIdb();
  if (!db) return;
  await new Promise<void>(resolve => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(id);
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

async function getOpfsSessionHandle(
  sessionId: string,
  create: boolean
): Promise<FileSystemDirectoryHandle | null> {
  if (typeof navigator === 'undefined' || !navigator.storage?.getDirectory) return null;
  try {
    const root = await navigator.storage.getDirectory();
    const base = await root.getDirectoryHandle(OPFS_ASSETS_DIR, { create });
    const safeSession = sessionId.replace(/[^a-zA-Z0-9._-]/g, '_');
    return await base.getDirectoryHandle(safeSession, { create });
  } catch {
    return null;
  }
}

/**
 * Unified refcounted local asset store supporting memory Blob/File references,
 * session-scoped OPFS files, and IndexedDB fallback without copying buffers redundantly.
 */
class SharedLocalAssetStore {
  private entries = new Map<string, StoredAssetEntry>();

  async acquireFromBlob(params: {
    id?: string;
    blob: Blob;
    filename: string;
    mimeType?: string;
    detectedFormat?: string;
    relativeDir?: string;
    ownerId: string;
    sessionId: string;
    preferredBackend?: AssetStorageBackend;
    retention?: AssetRetention;
  }): Promise<AssetReference> {
    const {
      blob,
      filename,
      mimeType = blob.type || 'application/octet-stream',
      detectedFormat,
      relativeDir,
      ownerId,
      sessionId,
      preferredBackend = 'memory',
      retention = 'temporary',
    } = params;

    const id = params.id ?? `asset_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
    let actualBackend: AssetStorageBackend = 'memory';
    let opfsKey: string | undefined;
    let storedBlob: Blob | undefined = blob;

    if (preferredBackend === 'opfs') {
      const dir = await getOpfsSessionHandle(sessionId, true);
      if (dir) {
        try {
          const safeKey = `${id}_${filename}`.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120);
          const fh = await dir.getFileHandle(safeKey, { create: true });
          if (typeof fh.createWritable === 'function') {
            const w = await fh.createWritable();
            await w.write(blob);
            await w.close();
            actualBackend = 'opfs';
            opfsKey = safeKey;
            storedBlob = undefined;
          }
        } catch {
          actualBackend = 'memory';
        }
      }
    } else if (preferredBackend === 'indexeddb') {
      const ok = await writeIdbBlob(id, sessionId, blob);
      if (ok) {
        actualBackend = 'indexeddb';
        storedBlob = undefined;
      }
    }

    const asset: FileAsset = {
      id,
      filename,
      mimeType,
      detectedFormat,
      size: blob.size,
      relativeDir,
      ownerId,
      sessionId,
      createdAt: Date.now(),
      backend: actualBackend,
      retention,
      refCount: 1,
      released: false,
    };

    this.entries.set(id, {
      asset,
      owners: new Set([ownerId, sessionId]),
      blob: storedBlob,
      opfsKey,
    });
    return {
      id: asset.id,
      filename: asset.filename,
      mimeType: asset.mimeType,
      size: asset.size,
      backend: asset.backend,
      retention: asset.retention,
    };
  }

  retain(id: string, ownerId?: string): boolean {
    const entry = this.entries.get(id);
    if (!entry || entry.asset.released) return false;
    if (ownerId) {
      if (entry.owners.has(ownerId)) {
        return true;
      }
      entry.owners.add(ownerId);
    }
    entry.asset.refCount += 1;
    return true;
  }

  getOwners(id: string): string[] {
    const entry = this.entries.get(id);
    if (!entry || entry.asset.released) return [];
    return Array.from(entry.owners);
  }

  async readBlob(id: string): Promise<Blob | null> {
    const entry = this.entries.get(id);
    if (!entry || entry.asset.released) return null;
    if (entry.blob) return entry.blob;

    if (entry.asset.backend === 'opfs' && entry.opfsKey) {
      try {
        const dir = await getOpfsSessionHandle(entry.asset.sessionId, false);
        if (!dir) return null;
        const fh = await dir.getFileHandle(entry.opfsKey, { create: false });
        return await fh.getFile();
      } catch {
        return null;
      }
    }

    if (entry.asset.backend === 'indexeddb') {
      return await readIdbBlob(id);
    }

    return null;
  }

  getMeta(id: string): FileAsset | null {
    const entry = this.entries.get(id);
    return entry && !entry.asset.released ? { ...entry.asset } : null;
  }

  async release(id: string): Promise<void> {
    const entry = this.entries.get(id);
    if (!entry) return;
    entry.asset.refCount -= 1;
    if (entry.asset.refCount > 0) return;

    entry.asset.released = true;
    entry.blob = undefined;
    this.entries.delete(id);

    if (entry.asset.backend === 'opfs' && entry.opfsKey) {
      const dir = await getOpfsSessionHandle(entry.asset.sessionId, false);
      await dir?.removeEntry(entry.opfsKey).catch(() => {});
    } else if (entry.asset.backend === 'indexeddb') {
      await deleteIdbBlob(id);
    }
  }

  async clearSession(sessionId: string): Promise<number> {
    const idsToRelease: string[] = [];
    for (const [id, entry] of this.entries.entries()) {
      if (entry.owners.has(sessionId) || entry.asset.sessionId === sessionId) {
        idsToRelease.push(id);
      }
    }
    let releasedCount = 0;
    for (const id of idsToRelease) {
      const entry = this.entries.get(id);
      if (!entry) continue;
      const wasOwner = entry.owners.delete(sessionId);
      if (wasOwner || entry.owners.size === 0) {
        await this.release(id);
        releasedCount += 1;
      }
    }

    const stillNeedsOpfsDir = Array.from(this.entries.values()).some(
      e => !e.asset.released && e.asset.backend === 'opfs' && e.asset.sessionId === sessionId
    );
    if (!stillNeedsOpfsDir && typeof navigator !== 'undefined' && navigator.storage?.getDirectory) {
      try {
        const root = await navigator.storage.getDirectory();
        const base = await root.getDirectoryHandle(OPFS_ASSETS_DIR, { create: false });
        const safeSession = sessionId.replace(/[^a-zA-Z0-9._-]/g, '_');
        await base.removeEntry(safeSession, { recursive: true }).catch(() => {});
      } catch {
        // Ignore absent OPFS directory
      }
    }
    return releasedCount;
  }

  async clearInactiveTemporaryAssets(): Promise<number> {
    const toRemove: string[] = [];
    for (const [id, entry] of this.entries.entries()) {
      if (entry.asset.retention === 'temporary' && entry.asset.refCount <= 1) {
        toRemove.push(id);
      }
    }
    for (const id of toRemove) {
      const entry = this.entries.get(id);
      if (entry) entry.asset.refCount = 1;
      await this.release(id);
    }
    return toRemove.length;
  }

  /**
   * Startup orphan cleanup: removes stale OPFS temporary directories matching dead sessions.
   */
  async sweepOrphanedOpfsSessions(
    activeSessionIds: ReadonlySet<string> = new Set(),
    maxAgeMs = DEFAULT_ORPHAN_MAX_AGE_MS
  ): Promise<number> {
    if (typeof navigator === 'undefined' || !navigator.storage?.getDirectory) return 0;
    let removed = 0;
    try {
      const root = await navigator.storage.getDirectory();
      const base = await root.getDirectoryHandle(OPFS_ASSETS_DIR, { create: false });
      const dirAny = base as unknown as { entries?: () => AsyncIterable<[string, FileSystemHandle]> };
      if (typeof dirAny.entries !== 'function') return 0;

      const now = Date.now();
      for await (const [name, handle] of dirAny.entries()) {
        if (handle.kind !== 'directory' || activeSessionIds.has(name)) continue;
        const match = /sess_(\d+)_/.exec(name);
        const ts = match ? Number(match[1]) : 0;
        if (!ts || now - ts > maxAgeMs) {
          await base.removeEntry(name, { recursive: true }).catch(() => {});
          removed += 1;
        }
      }
    } catch {
      // No base dir present yet
    }
    return removed;
  }

  listActiveIds(): string[] {
    const ids: string[] = [];
    for (const [id, entry] of this.entries.entries()) {
      if (!entry.asset.released) ids.push(id);
    }
    return ids;
  }

  async clearUnprotectedTemporaryAssets(protectedAssetIds: ReadonlySet<string>): Promise<number> {
    const toRemove: string[] = [];
    for (const [id, entry] of this.entries.entries()) {
      if (
        !entry.asset.released &&
        entry.asset.retention === 'temporary' &&
        entry.asset.refCount <= 1 &&
        !protectedAssetIds.has(id)
      ) {
        toRemove.push(id);
      }
    }
    for (const id of toRemove) {
      const entry = this.entries.get(id);
      if (entry) entry.asset.refCount = 1;
      await this.release(id);
    }
    return toRemove.length;
  }

  getStats(): { count: number; estimatedBytes: number; temporaryCount: number } {
    let estimatedBytes = 0;
    let temporaryCount = 0;
    for (const entry of this.entries.values()) {
      if (entry.asset.released) continue;
      estimatedBytes += entry.asset.size;
      if (entry.asset.retention === 'temporary') {
        temporaryCount += 1;
      }
    }
    return {
      count: this.entries.size,
      estimatedBytes,
      temporaryCount,
    };
  }

  clearAllForTest(): void {
    this.entries.clear();
  }
}

export const sharedAssetStore = new SharedLocalAssetStore();
