'use client';

import { useEffect, useState } from 'react';
import { sharedAssetStore } from '../processing/asset-store';
import { handoffStore } from '../handoff/handoff-store';
import type { HandoffDispatchResult } from '../handoff/types';
import { assessClipboardSensitivity, inferClipboardTextType } from './sensitivity';
import type {
  ClipboardAssetReference,
  ClipboardImportResult,
  ClipboardItem,
  ClipboardItemType,
  ClipboardSource,
} from './types';

export const MAX_CLIPBOARD_ITEMS = 25;
export const MAX_CLIPBOARD_ASSET_BYTES = 120 * 1024 * 1024;
export const UNPINNED_TTL_MS = 30 * 60 * 1000;
export const OPEN_CLIPBOARD_EVENT = 'n1:open-clipboard-drawer';

export function openClipboardDrawer(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(OPEN_CLIPBOARD_EVENT));
}

function makeClipId(): string {
  return `clip_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * Bounded, strictly local session-RAM Smart Content Shelf.
 * Never polls system clipboard automatically and never writes clipboard
 * contents to localStorage, URLs, analytics, console logs, or remote APIs.
 */
export class N1ClipboardStore {
  private items: ClipboardItem[] = [];
  private listeners = new Set<() => void>();
  private readonly sessionId = `clipboard_sess_${Date.now()}`;

  private notify(): void {
    const snap = this.getItems();
    for (const listener of this.listeners) {
      try {
        listener();
      } catch {
        // Isolate subscriber exceptions
      }
    }
    void snap;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  pruneExpired(): number {
    const now = Date.now();
    const expired = this.items.filter(
      item => item.retention === 'session-ephemeral' && item.expiresAt !== null && item.expiresAt <= now
    );
    if (expired.length === 0) return 0;
    for (const item of expired) {
      if (item.assetRef) {
        void sharedAssetStore.release(item.assetRef.id);
      }
    }
    const expiredIds = new Set(expired.map(i => i.id));
    this.items = this.items.filter(i => !expiredIds.has(i.id));
    this.notify();
    return expired.length;
  }

  getItems(): ClipboardItem[] {
    this.pruneExpired();
    return [...this.items];
  }

  getStats(): {
    count: number;
    maxItems: number;
    pinnedCount: number;
    totalAssetBytes: number;
    maxAssetBytes: number;
  } {
    const current = this.getItems();
    let totalAssetBytes = 0;
    let pinnedCount = 0;
    for (const item of current) {
      if (item.retention === 'session-pinned') pinnedCount += 1;
      if (item.assetRef) totalAssetBytes += item.assetRef.size;
    }
    return {
      count: current.length,
      maxItems: MAX_CLIPBOARD_ITEMS,
      pinnedCount,
      totalAssetBytes,
      maxAssetBytes: MAX_CLIPBOARD_ASSET_BYTES,
    };
  }

  private enforceCapacityForNewItem(incomingAssetBytes = 0): { ok: boolean; reason?: string } {
    this.pruneExpired();
    const currentAssetBytes = this.items.reduce((acc, i) => acc + (i.assetRef?.size ?? 0), 0);

    if (currentAssetBytes + incomingAssetBytes > MAX_CLIPBOARD_ASSET_BYTES) {
      // Evict oldest unpinned asset items first before rejecting
      const unpinnedAssets = [...this.items]
        .reverse()
        .filter(i => i.retention === 'session-ephemeral' && i.assetRef);
      let freed = 0;
      for (const candidate of unpinnedAssets) {
        if (currentAssetBytes - freed + incomingAssetBytes <= MAX_CLIPBOARD_ASSET_BYTES) break;
        freed += candidate.assetRef?.size ?? 0;
        this.deleteItem(candidate.id);
      }
      const afterBytes = this.items.reduce((acc, i) => acc + (i.assetRef?.size ?? 0), 0);
      if (afterBytes + incomingAssetBytes > MAX_CLIPBOARD_ASSET_BYTES) {
        return {
          ok: false,
          reason: `Session shelf asset memory limit (${Math.round(MAX_CLIPBOARD_ASSET_BYTES / (1024 * 1024))} MB) reached. Clear pinned items first.`,
        };
      }
    }

    while (this.items.length >= MAX_CLIPBOARD_ITEMS) {
      const oldestUnpinnedIdx = [...this.items]
        .reverse()
        .findIndex(i => i.retention === 'session-ephemeral');
      if (oldestUnpinnedIdx !== -1) {
        const realIdx = this.items.length - 1 - oldestUnpinnedIdx;
        const target = this.items[realIdx];
        if (target) {
          this.deleteItem(target.id);
          continue;
        }
      }
      return {
        ok: false,
        reason: `Clipboard shelf limit (${MAX_CLIPBOARD_ITEMS} pinned items) reached. Unpin or delete an item first.`,
      };
    }

    return { ok: true };
  }

  addTextItem(params: {
    text: string;
    type?: ClipboardItemType;
    title?: string;
    source?: ClipboardSource;
    sourceLabel?: string;
    forceSensitive?: boolean;
  }): { ok: boolean; item?: ClipboardItem; message?: string } {
    const trimmed = params.text;
    if (!trimmed || !trimmed.trim()) {
      return { ok: false, message: 'Cannot add empty text to N1 Clipboard.' };
    }
    const cap = this.enforceCapacityForNewItem(0);
    if (!cap.ok) {
      return { ok: false, message: cap.reason };
    }

    const type = params.type ?? inferClipboardTextType(trimmed);
    const id = makeClipId();
    const now = Date.now();
    const byteSize = new TextEncoder().encode(trimmed).byteLength;
    const defaultTitle =
      params.title?.trim() ||
      (type === 'json'
        ? 'JSON Snippet'
        : type === 'url'
          ? 'URL Reference'
          : type === 'checksum'
            ? 'SHA Digest'
            : type === 'code'
              ? 'Code Snippet'
              : type === 'metadata'
                ? 'Metadata Report'
                : 'Text Snippet');

    const item: ClipboardItem = {
      id,
      type,
      title: defaultTitle,
      source: params.source ?? 'manual-paste',
      sourceLabel: params.sourceLabel,
      ownerId: `clipboard:${id}`,
      createdAt: now,
      expiresAt: now + UNPINNED_TTL_MS,
      retention: 'session-ephemeral',
      sizeBytes: byteSize,
      textContent: trimmed,
      sensitivity: assessClipboardSensitivity({
        text: trimmed,
        forceSensitive: params.forceSensitive,
      }),
    };

    this.items = [item, ...this.items];
    this.notify();
    return { ok: true, item };
  }

  async addAssetItem(params: {
    assetRef?: ClipboardAssetReference;
    blob?: Blob;
    filename?: string;
    mimeType?: string;
    width?: number;
    height?: number;
    hasGpsMetadata?: boolean;
    title?: string;
    source: ClipboardSource;
    sourceLabel?: string;
    forceSensitive?: boolean;
  }): Promise<{ ok: boolean; item?: ClipboardItem; message?: string }> {
    const incomingSize = params.assetRef?.size ?? params.blob?.size ?? 0;
    const cap = this.enforceCapacityForNewItem(incomingSize);
    if (!cap.ok) {
      return { ok: false, message: cap.reason };
    }

    const id = makeClipId();
    const ownerId = `clipboard:${id}`;
    let ref: ClipboardAssetReference;

    if (params.assetRef) {
      if (!sharedAssetStore.retain(params.assetRef.id)) {
        return { ok: false, message: 'Referenced asset is no longer available in session storage.' };
      }
      ref = { ...params.assetRef };
    } else if (params.blob) {
      const filename = params.filename || `clipboard_item_${Date.now()}`;
      const acquired = await sharedAssetStore.acquireFromBlob({
        blob: params.blob,
        filename,
        mimeType: params.mimeType || params.blob.type || 'application/octet-stream',
        ownerId,
        sessionId: this.sessionId,
        retention: 'retained',
      });
      ref = {
        ...acquired,
        width: params.width,
        height: params.height,
        hasGpsMetadata: params.hasGpsMetadata,
      };
    } else {
      return { ok: false, message: 'No asset reference or binary provided.' };
    }

    const isImg =
      ref.mimeType.startsWith('image/') ||
      /\.(png|jpe?g|webp|gif|bmp|avif|heic|heif|tiff?|svg)$/i.test(ref.filename);

    const now = Date.now();
    const item: ClipboardItem = {
      id,
      type: isImg ? 'image' : 'file',
      title: params.title?.trim() || ref.filename,
      source: params.source,
      sourceLabel: params.sourceLabel,
      ownerId,
      createdAt: now,
      expiresAt: now + UNPINNED_TTL_MS,
      retention: 'session-ephemeral',
      sizeBytes: ref.size,
      assetRef: ref,
      sensitivity: assessClipboardSensitivity({
        hasGpsMetadata: params.hasGpsMetadata ?? ref.hasGpsMetadata,
        forceSensitive: params.forceSensitive,
      }),
    };

    this.items = [item, ...this.items];
    this.notify();
    return { ok: true, item };
  }

  /**
   * User-activated explicit read from browser Clipboard API with honest
   * Safari/Firefox fallback and permission-denial guidance.
   */
  async importFromSystemClipboard(): Promise<ClipboardImportResult> {
    if (typeof window === 'undefined' || !window.isSecureContext) {
      return {
        ok: false,
        errorCode: 'UNSUPPORTED',
        message: 'System clipboard reading requires a secure HTTPS / localhost context. Use manual paste below.',
        requiresManualPaste: true,
      };
    }

    if (!navigator.clipboard) {
      return {
        ok: false,
        errorCode: 'UNSUPPORTED',
        message: 'Browser Clipboard API unavailable. Use Ctrl+V / Cmd+V in the manual paste box below.',
        requiresManualPaste: true,
      };
    }

    try {
      const added: ClipboardItem[] = [];

      // Try rich navigator.clipboard.read() where supported (Chromium / modern WebKit)
      if (typeof navigator.clipboard.read === 'function') {
        const clipEntries = await navigator.clipboard.read();
        for (const entry of clipEntries) {
          const imageType = entry.types.find(t => t.startsWith('image/'));
          if (imageType) {
            const blob = await entry.getType(imageType);
            const ext = imageType.split('/')[1]?.replace(/[^a-z0-9]/gi, '') || 'png';
            const res = await this.addAssetItem({
              blob,
              filename: `pasted_image_${Date.now()}.${ext}`,
              mimeType: imageType,
              source: 'system-clipboard',
              sourceLabel: 'System Clipboard Image',
            });
            if (res.ok && res.item) added.push(res.item);
            continue;
          }
          if (entry.types.includes('text/plain')) {
            const blob = await entry.getType('text/plain');
            const text = await blob.text();
            const res = this.addTextItem({
              text,
              source: 'system-clipboard',
              sourceLabel: 'System Clipboard',
            });
            if (res.ok && res.item) added.push(res.item);
          }
        }
        if (added.length > 0) {
          return { ok: true, addedCount: added.length, items: added };
        }
      }

      if (typeof navigator.clipboard.readText === 'function') {
        const text = await navigator.clipboard.readText();
        if (!text.trim()) {
          return {
            ok: false,
            errorCode: 'EMPTY',
            message: 'System clipboard is empty or holds an unsupported format.',
            requiresManualPaste: true,
          };
        }
        const res = this.addTextItem({
          text,
          source: 'system-clipboard',
          sourceLabel: 'System Clipboard',
        });
        if (!res.ok || !res.item) {
          return {
            ok: false,
            errorCode: 'CAPACITY_LIMIT',
            message: res.message || 'Clipboard shelf capacity reached.',
          };
        }
        return { ok: true, addedCount: 1, items: [res.item] };
      }

      return {
        ok: false,
        errorCode: 'UNSUPPORTED',
        message: 'Direct clipboard reading is restricted in this browser. Paste manually below.',
        requiresManualPaste: true,
      };
    } catch (err) {
      const name = err instanceof DOMException ? err.name : '';
      const denied = name === 'NotAllowedError' || name === 'SecurityError';
      return {
        ok: false,
        errorCode: denied ? 'PERMISSION_DENIED' : 'UNSUPPORTED',
        message: denied
          ? 'Clipboard permission was denied or dismissed. Paste directly into the manual box below.'
          : 'Could not read system clipboard in this browser context. Use manual paste below.',
        requiresManualPaste: true,
      };
    }
  }

  async copyToSystemClipboard(itemId: string): Promise<{ ok: boolean; message: string }> {
    const item = this.items.find(i => i.id === itemId);
    if (!item) return { ok: false, message: 'Clipboard item not found.' };

    if (typeof navigator === 'undefined' || !navigator.clipboard) {
      return { ok: false, message: 'System clipboard write API is unavailable here.' };
    }

    try {
      if (item.textContent !== undefined) {
        await navigator.clipboard.writeText(item.textContent);
        return { ok: true, message: 'Copied text to system clipboard.' };
      }
      if (item.assetRef && item.type === 'image' && typeof ClipboardItem !== 'undefined' && typeof navigator.clipboard.write === 'function') {
        const blob = await sharedAssetStore.readBlob(item.assetRef.id);
        if (!blob) return { ok: false, message: 'Image blob missing from session store.' };
        const mime = blob.type === 'image/png' ? 'image/png' : blob.type;
        if (mime === 'image/png') {
          await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
          return { ok: true, message: 'Copied PNG image to system clipboard.' };
        }
        await navigator.clipboard.writeText(item.title);
        return {
          ok: true,
          message: `Copied filename "${item.title}" (browsers restrict direct non-PNG binary clipboard writes).`,
        };
      }
      await navigator.clipboard.writeText(item.title);
      return { ok: true, message: `Copied reference "${item.title}".` };
    } catch {
      return { ok: false, message: 'System clipboard write blocked by browser permissions.' };
    }
  }

  renameItem(itemId: string, nextTitle: string): void {
    const clean = nextTitle.trim().slice(0, 120);
    if (!clean) return;
    this.items = this.items.map(i => (i.id === itemId ? { ...i, title: clean } : i));
    this.notify();
  }

  togglePin(itemId: string): void {
    const now = Date.now();
    this.items = this.items.map(i => {
      if (i.id !== itemId) return i;
      const nextRetention = i.retention === 'session-pinned' ? 'session-ephemeral' : 'session-pinned';
      return {
        ...i,
        retention: nextRetention,
        expiresAt: nextRetention === 'session-pinned' ? null : now + UNPINNED_TTL_MS,
      };
    });
    this.notify();
  }

  toggleSensitive(itemId: string): void {
    this.items = this.items.map(i => {
      if (i.id !== itemId) return i;
      const nextVal = !i.sensitivity.isSensitive;
      return {
        ...i,
        sensitivity: {
          ...i.sensitivity,
          isSensitive: nextVal,
          userControlled: true,
        },
      };
    });
    this.notify();
  }

  deleteItem(itemId: string): void {
    const target = this.items.find(i => i.id === itemId);
    if (!target) return;
    if (target.assetRef) {
      void sharedAssetStore.release(target.assetRef.id);
    }
    this.items = this.items.filter(i => i.id !== itemId);
    this.notify();
  }

  clearUnpinned(): number {
    const removed = this.items.filter(i => i.retention === 'session-ephemeral');
    for (const item of removed) {
      if (item.assetRef) void sharedAssetStore.release(item.assetRef.id);
    }
    this.items = this.items.filter(i => i.retention === 'session-pinned');
    this.notify();
    return removed.length;
  }

  clearAll(): number {
    const count = this.items.length;
    for (const item of this.items) {
      if (item.assetRef) void sharedAssetStore.release(item.assetRef.id);
    }
    this.items = [];
    this.notify();
    return count;
  }

  async sendItemToTool(
    itemId: string,
    targetSlug: string,
    mode: 'workspace-new-tab' | 'workspace-current-tab' | 'standalone' = 'workspace-new-tab'
  ): Promise<HandoffDispatchResult> {
    const item = this.items.find(i => i.id === itemId);
    if (!item) {
      return { ok: false, errorCode: 'INVALID_ASSET', message: 'Clipboard item not found.' };
    }

    if (item.textContent !== undefined) {
      return await handoffStore.dispatchToTool({
        sourceOwner: item.ownerId,
        targetSlug,
        kind: 'text',
        title: item.title,
        textPayload: item.textContent,
        mode,
      });
    }

    if (item.assetRef) {
      return await handoffStore.dispatchToTool({
        sourceOwner: item.ownerId,
        targetSlug,
        kind: 'file',
        title: item.title,
        assetRefs: [item.assetRef],
        mode,
      });
    }

    return { ok: false, errorCode: 'INVALID_ASSET', message: 'Clipboard item carries no payload.' };
  }

  async sendBatchToTool(
    itemIds: string[],
    targetSlug: string,
    mode: 'workspace-new-tab' | 'standalone' = 'workspace-new-tab'
  ): Promise<HandoffDispatchResult> {
    const selected = this.items.filter(i => itemIds.includes(i.id));
    const assetRefs = selected
      .map(s => s.assetRef)
      .filter((r): r is ClipboardAssetReference => Boolean(r));

    if (assetRefs.length === 0) {
      return { ok: false, errorCode: 'INVALID_ASSET', message: 'Select one or more file/image items first.' };
    }

    return await handoffStore.dispatchToTool({
      sourceOwner: 'clipboard:batch',
      targetSlug,
      kind: assetRefs.length === 1 ? 'file' : 'files',
      title: `${assetRefs.length} clipboard items`,
      assetRefs,
      mode,
    });
  }

  clearAllForTest(): void {
    this.clearAll();
  }
}

export const clipboardStore = new N1ClipboardStore();

export function useClipboardItems(): {
  items: ClipboardItem[];
  stats: ReturnType<N1ClipboardStore['getStats']>;
} {
  const [items, setItems] = useState<ClipboardItem[]>(() => clipboardStore.getItems());

  useEffect(() => {
    const sync = () => setItems(clipboardStore.getItems());
    sync();
    return clipboardStore.subscribe(sync);
  }, []);

  return {
    items,
    stats: clipboardStore.getStats(),
  };
}
