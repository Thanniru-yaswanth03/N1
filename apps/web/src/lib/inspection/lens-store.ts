'use client';

import { useEffect, useState } from 'react';
import { processingEngine } from '../processing/engine';
import { sharedAssetStore } from '../processing/asset-store';
import { handoffStore, useIncomingToolHandoff, LENS_INSPECTOR_TARGET } from '../handoff/handoff-store';
import { clipboardStore } from '../clipboard/clipboard-store';
import {
  registerLensAdapters,
  type ChecksumAdapterInput,
  type InspectAdapterInput,
  type InspectAdapterOutput,
} from './adapters';
import { matchInspectionAaeCompanions } from './metadata-extractor';
import { buildRegistryToolRecommendations } from './recommendations';
import type { ChecksumRecord, InspectedFileRecord } from './types';

const MAX_LENS_ITEMS = 120;

function makeLensId(): string {
  return `lens_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function getExt(name: string): string {
  const parts = name.toLowerCase().split('.');
  return parts.length > 1 ? parts.pop() || '' : '';
}

function assignDuplicateGroups(items: InspectedFileRecord[]): InspectedFileRecord[] {
  const byHash = new Map<string, string[]>();
  for (const it of items) {
    const hash = it.checksums?.sha256;
    if (!hash) continue;
    const list = byHash.get(hash) ?? [];
    list.push(it.id);
    byHash.set(hash, list);
  }
  const groupNumByHash = new Map<string, string>();
  let idx = 1;
  for (const [hash, ids] of byHash.entries()) {
    if (ids.length > 1) {
      groupNumByHash.set(hash, `DUP-${idx++}`);
    }
  }
  return items.map(it => ({
    ...it,
    duplicateGroupId: it.checksums?.sha256 ? groupNumByHash.get(it.checksums.sha256) : undefined,
  }));
}

class N1LensStore {
  private items: InspectedFileRecord[] = [];
  private selectedId: string | null = null;
  private jobByItemId = new Map<string, string>();
  private readonly sessionId = `lens_sess_${Date.now()}`;
  private listeners = new Set<() => void>();

  private notify(): void {
    for (const listener of this.listeners) {
      try {
        listener();
      } catch {
        // Isolate subscriber exceptions
      }
    }
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  getItems(): InspectedFileRecord[] {
    return this.items;
  }

  getSelectedId(): string | null {
    if (this.selectedId && this.items.some(i => i.id === this.selectedId)) {
      return this.selectedId;
    }
    return this.items[0]?.id ?? null;
  }

  selectItem(id: string | null): void {
    this.selectedId = id;
    this.notify();
  }

  async importFiles(
    input: File[],
    relativePaths?: Record<number, string>
  ): Promise<{ added: InspectedFileRecord[]; rejectedCount: number }> {
    registerLensAdapters();

    const availableSlots = Math.max(0, MAX_LENS_ITEMS - this.items.length);
    const slice = input.slice(0, availableSlots);
    const rejectedCount = input.length - slice.length;
    const added: InspectedFileRecord[] = [];

    for (let idx = 0; idx < slice.length; idx++) {
      const file = slice[idx]!;
      const rel = relativePaths?.[idx] || (file as File & { webkitRelativePath?: string }).webkitRelativePath || undefined;
      const id = makeLensId();

      const assetRef = await sharedAssetStore.acquireFromBlob({
        blob: file,
        filename: file.name,
        mimeType: file.type || 'application/octet-stream',
        relativeDir: rel,
        ownerId: 'n1-lens',
        sessionId: this.sessionId,
        retention: 'temporary',
      });

      const pending: InspectedFileRecord = {
        id,
        file,
        name: file.name,
        extension: getExt(file.name),
        size: file.size,
        declaredMimeType: file.type || 'application/octet-stream',
        lastModified: file.lastModified,
        relativePath: rel,
        assetRef,
        detection: {
          formatId: 'unknown',
          formatLabel: 'Inspecting header...',
          category: 'unknown',
          declaredExtension: getExt(file.name),
          declaredMime: file.type || 'application/octet-stream',
          detectedMime: 'application/octet-stream',
          confidence: 'unknown',
          signatureHex: '',
          isMismatch: false,
          isMalformed: false,
          warnings: [],
        },
        checksumStatus: 'idle',
        checksumProgress: 0,
        status: 'inspecting',
        sensitiveMetadataFlags: [],
        recommendations: [],
      };
      added.push(pending);
    }

    if (added.length === 0) return { added: [], rejectedCount };

    this.items = [...added, ...this.items];
    if (!this.selectedId && added[0]) {
      this.selectedId = added[0].id;
    }
    this.notify();

    // Submit bounded inspections through N1ProcessingEngine
    await Promise.all(
      added.map(async record => {
        try {
          const { promise } = processingEngine.submitJob<
            Record<string, never>,
            InspectAdapterInput,
            InspectAdapterOutput
          >({
            operationId: 'lens.file.inspect',
            ownerId: 'n1-lens',
            labelSafe: `Inspect file (.${record.extension || 'bin'})`,
            priority: slice.length <= 2 ? 'foreground' : 'normal',
            inputAssetIds: record.assetRef ? [record.assetRef.id] : [],
            config: {},
            input: { file: record.file },
          });

          const out = await promise;
          const recs = buildRegistryToolRecommendations({
            detection: out.detection,
            size: record.size,
            selectedImageCount: this.items.filter(i => i.detection.category === 'image').length + 1,
          });

          this.items = matchInspectionAaeCompanions(
            this.items.map(it =>
              it.id === record.id
                ? {
                    ...it,
                    detection: out.detection,
                    image: out.details.image,
                    pdf: out.details.pdf,
                    media: out.details.media,
                    text: out.details.text,
                    archive: out.details.archive,
                    aae: out.details.aae,
                    sensitiveMetadataFlags: out.sensitiveFlags,
                    recommendations: recs,
                    status: 'ready',
                    inspectedAt: Date.now(),
                  }
                : it
            )
          );
          this.notify();
        } catch (err) {
          this.items = this.items.map(it =>
            it.id === record.id
              ? {
                  ...it,
                  status: 'error',
                  error: err instanceof Error ? err.message : 'File inspection interrupted.',
                }
              : it
          );
          this.notify();
        }
      })
    );

    return { added, rejectedCount };
  }

  async computeChecksum(itemId: string): Promise<ChecksumRecord | null> {
    registerLensAdapters();
    const target = this.items.find(i => i.id === itemId);
    if (!target) return null;

    this.items = this.items.map(i =>
      i.id === itemId
        ? { ...i, checksumStatus: 'queued', checksumProgress: 0, checksumError: undefined }
        : i
    );
    this.notify();

    const { job, promise } = processingEngine.submitJob<
      Record<string, never>,
      ChecksumAdapterInput,
      ChecksumRecord
    >({
      operationId: 'lens.file.checksum',
      ownerId: 'n1-lens',
      labelSafe: `SHA-256 / SHA-512 (${(target.size / 1024).toFixed(0)} KB)`,
      priority: 'normal',
      inputAssetIds: target.assetRef ? [target.assetRef.id] : [],
      estimatedMemoryBytes: 4 * 1024 * 1024,
      config: {},
      input: {
        file: target.file,
        jobKey: itemId,
        onByteProgress: pct => {
          this.items = this.items.map(i =>
            i.id === itemId
              ? { ...i, checksumStatus: 'hashing', checksumProgress: pct }
              : i
          );
          this.notify();
        },
      },
    });

    this.jobByItemId.set(itemId, job.id);

    try {
      const record = await promise;
      this.items = assignDuplicateGroups(
        this.items.map(i =>
          i.id === itemId
            ? {
                ...i,
                checksums: record,
                checksumStatus: 'done',
                checksumProgress: 100,
              }
            : i
        )
      );
      this.notify();
      return record;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Checksum calculation stopped.';
      const wasCancelled = msg.toLowerCase().includes('cancel');
      this.items = this.items.map(i =>
        i.id === itemId
          ? {
              ...i,
              checksumStatus: wasCancelled ? 'cancelled' : 'error',
              checksumProgress: 0,
              checksumError: wasCancelled ? undefined : msg,
            }
          : i
      );
      this.notify();
      return null;
    } finally {
      this.jobByItemId.delete(itemId);
    }
  }

  async computeBatchChecksums(itemIds?: string[]): Promise<void> {
    const ids = itemIds ?? this.items.map(i => i.id);
    await Promise.all(ids.map(id => this.computeChecksum(id)));
  }

  cancelChecksum(itemId: string): boolean {
    const jobId = this.jobByItemId.get(itemId);
    if (!jobId) return false;
    return processingEngine.cancelJob(jobId, 'Checksum cancelled by user');
  }

  setManualAaeMatch(aaeItemId: string, originalItemId: string): void {
    this.items = matchInspectionAaeCompanions(
      this.items.map(i =>
        i.id === aaeItemId && i.aae
          ? {
              ...i,
              aae: {
                ...i.aae,
                matchedOriginalId: originalItemId,
                matchStatus: 'matched',
              },
            }
          : i
      )
    );
    this.notify();
  }

  removeItem(id: string): void {
    const target = this.items.find(i => i.id === id);
    if (!target) return;
    this.cancelChecksum(id);
    if (target.assetRef) {
      void sharedAssetStore.release(target.assetRef.id);
    }
    this.items = matchInspectionAaeCompanions(assignDuplicateGroups(this.items.filter(i => i.id !== id)));
    if (this.selectedId === id) {
      this.selectedId = this.items[0]?.id ?? null;
    }
    this.notify();
  }

  clearAll(): void {
    for (const item of this.items) {
      this.cancelChecksum(item.id);
      if (item.assetRef) {
        void sharedAssetStore.release(item.assetRef.id);
      }
    }
    this.items = [];
    this.selectedId = null;
    this.notify();
  }

  async sendToClipboard(itemId: string) {
    const item = this.items.find(i => i.id === itemId);
    if (!item || !item.assetRef) {
      return { ok: false, message: 'No asset reference available.' };
    }
    return await clipboardStore.addAssetItem({
      assetRef: {
        ...item.assetRef,
        width: item.image?.width,
        height: item.image?.height,
        hasGpsMetadata: item.image?.hasGpsMetadata,
      },
      filename: item.name,
      mimeType: item.detection.detectedMime || item.declaredMimeType,
      width: item.image?.width,
      height: item.image?.height,
      hasGpsMetadata: item.image?.hasGpsMetadata,
      title: item.name,
      source: 'n1-lens',
      sourceLabel: `N1 Lens (${item.detection.formatLabel})`,
    });
  }

  async sendToTool(
    itemIds: string[],
    targetSlug: string,
    mode: 'workspace-new-tab' | 'standalone' = 'workspace-new-tab'
  ) {
    const selected = this.items.filter(i => itemIds.includes(i.id));
    if (selected.length === 0) {
      return { ok: false, message: 'Select a file first.' };
    }

    const first = selected[0]!;
    if (
      selected.length === 1 &&
      (first.detection.category === 'text' || first.detection.category === 'data') &&
      first.size <= 10 * 1024 * 1024 &&
      ['json-formatter', 'markdown-formatter', 'word-counter', 'text-cleaner', 'base64'].includes(targetSlug)
    ) {
      const text = await first.file.text();
      return await handoffStore.dispatchToTool({
        sourceOwner: 'lens',
        targetSlug,
        kind: 'text',
        title: first.name,
        textPayload: text,
        mode,
      });
    }

    const refs = selected.map(s => s.assetRef).filter((r): r is NonNullable<typeof r> => Boolean(r));
    const companionRefs: NonNullable<InspectedFileRecord['assetRef']>[] = [];

    if (targetSlug === 'image-converter') {
      for (const s of selected) {
        if (s.aae?.matchedOriginalId) {
          const orig = this.items.find(x => x.id === s.aae!.matchedOriginalId);
          if (orig?.assetRef && !refs.some(r => r.id === orig.assetRef!.id)) {
            refs.push(orig.assetRef);
          }
        }
        // Also bring any matching .aae companion along automatically when sending original image!
        for (const candidate of this.items) {
          if (candidate.aae?.matchedOriginalId === s.id && candidate.assetRef) {
            companionRefs.push(candidate.assetRef);
          }
        }
      }
    }

    return await handoffStore.dispatchToTool({
      sourceOwner: 'lens',
      targetSlug,
      kind: refs.length === 1 ? 'file' : 'files',
      title: selected.length === 1 ? first.name : `${selected.length} inspected files`,
      assetRefs: refs,
      companionAssetRefs: companionRefs,
      mode,
    });
  }
}

export const lensStore = new N1LensStore();

export function useLensItems(): {
  items: InspectedFileRecord[];
  selectedId: string | null;
} {
  const [items, setItems] = useState<InspectedFileRecord[]>(() => lensStore.getItems());
  const [selectedId, setSelectedId] = useState<string | null>(() => lensStore.getSelectedId());

  useIncomingToolHandoff(LENS_INSPECTOR_TARGET, async handoff => {
    if (handoff.files.length > 0) {
      await lensStore.importFiles(handoff.files);
    }
  });

  useEffect(() => {
    const sync = () => {
      setItems([...lensStore.getItems()]);
      setSelectedId(lensStore.getSelectedId());
    };
    sync();
    return lensStore.subscribe(sync);
  }, []);

  return { items, selectedId };
}
