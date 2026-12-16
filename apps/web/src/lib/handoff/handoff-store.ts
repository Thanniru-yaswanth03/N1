'use client';

import { useEffect, useRef } from 'react';
import { sharedAssetStore } from '../processing/asset-store';
import type { AssetReference } from '../processing/types';
import { getRegisteredTool, resolveToolSlug } from '../tools/registry';
import { workspaceStore } from '../workspace/workspace-store';
import { useWorkspaceInstanceMeta } from '../workspace/instance-state';
import type {
  HandoffDispatchResult,
  HandoffKind,
  HandoffPayload,
  ResolvedToolHandoff,
} from './types';

export const LENS_INSPECTOR_TARGET = '__n1_lens__';
export const IMAGE_STUDIO_TARGET = '__n1_image_studio__';
export const PDF_STUDIO_TARGET = '__n1_pdf_studio__';
export const DEV_STUDIO_TARGET = '__n1_dev_studio__';
export const FILE_STUDIO_TARGET = '__n1_file_studio__';
export const OCR_STUDIO_TARGET = '__n1_ocr_studio__';
export const MEDIA_STUDIO_TARGET = '__n1_media_studio__';
export const FLOW_TARGET = '__n1_flow__';
export const DROP_CREATE_TARGET = '__n1_drop_create__';
export const BOARD_TARGET = '__n1_board__';
export const PAIR_TARGET = '__n1_pair__';
export const HANDOFF_READY_EVENT = 'n1:handoff-ready';
const HANDOFF_TTL_MS = 10 * 60 * 1000;

function isSpecialTarget(slug: string): boolean {
  return (
    slug === LENS_INSPECTOR_TARGET ||
    slug === IMAGE_STUDIO_TARGET ||
    slug === PDF_STUDIO_TARGET ||
    slug === DEV_STUDIO_TARGET ||
    slug === FILE_STUDIO_TARGET ||
    slug === OCR_STUDIO_TARGET ||
    slug === MEDIA_STUDIO_TARGET ||
    slug === FLOW_TARGET ||
    slug === DROP_CREATE_TARGET ||
    slug === BOARD_TARGET ||
    slug === PAIR_TARGET
  );
}

function isToolCompatibleWithHandoff(slug: string, kind: HandoffKind): boolean {
  if (
    slug === DEV_STUDIO_TARGET ||
    slug === DROP_CREATE_TARGET ||
    slug === BOARD_TARGET ||
    slug === PAIR_TARGET
  ) {
    return kind === 'text' || kind === 'file' || kind === 'files';
  }
  if (isSpecialTarget(slug)) {
    return kind === 'file' || kind === 'files';
  }
  const entry = getRegisteredTool(slug);
  if (!entry) return false;
  if (kind === 'text') {
    return entry.acceptedInputs.some(
      i => i.kind === 'text' || i.kind === 'json' || i.kind === 'number'
    );
  }
  return entry.acceptedInputs.some(i => i.kind === 'file' || i.kind === 'files');
}

function retainAllRefs(payload: HandoffPayload): boolean {
  const allRefs = [...payload.assetRefs, ...(payload.companionAssetRefs ?? [])];
  for (const ref of allRefs) {
    if (!sharedAssetStore.retain(ref.id)) {
      return false;
    }
  }
  return true;
}

function releaseAllRefs(payload: HandoffPayload): void {
  const allRefs = [...payload.assetRefs, ...(payload.companionAssetRefs ?? [])];
  for (const ref of allRefs) {
    void sharedAssetStore.release(ref.id);
  }
}

/**
 * Typed global asset & text handoff coordinator connecting N1 Lens, N1 Clipboard,
 * N1 Activity, Multi-Tool Workspace, and Standalone Tools without storing payloads
 * in URLs or localStorage.
 */
class N1HandoffStore {
  private pending = new Map<string, HandoffPayload>();
  private listeners = new Set<() => void>();

  private notify(targetSlug: string, destinationOwner: string): void {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent(HANDOFF_READY_EVENT, { detail: { targetSlug, destinationOwner } })
      );
    }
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

  pruneExpired(): number {
    const now = Date.now();
    let count = 0;
    for (const [id, item] of this.pending.entries()) {
      if (item.expiresAt <= now) {
        releaseAllRefs(item);
        this.pending.delete(id);
        count += 1;
      }
    }
    return count;
  }

  async dispatchToTool(params: {
    sourceOwner: string;
    targetSlug: string;
    kind: HandoffKind;
    title?: string;
    textPayload?: string;
    assetRefs?: AssetReference[];
    companionAssetRefs?: AssetReference[];
    files?: File[];
    meta?: Record<string, string>;
    mode?: 'workspace-new-tab' | 'workspace-current-tab' | 'standalone';
  }): Promise<HandoffDispatchResult> {
    this.pruneExpired();

    const canonicalSlug = isSpecialTarget(params.targetSlug)
      ? params.targetSlug
      : resolveToolSlug(params.targetSlug);

    if (!isSpecialTarget(canonicalSlug) && !getRegisteredTool(canonicalSlug)) {
      return {
        ok: false,
        errorCode: 'UNKNOWN_TOOL',
        message: `Target "${params.targetSlug}" is not a registered N1 utility.`,
      };
    }

    if (!isToolCompatibleWithHandoff(canonicalSlug, params.kind)) {
      return {
        ok: false,
        errorCode: 'INCOMPATIBLE_INPUT',
        message: `${canonicalSlug} does not accept ${params.kind} input.`,
      };
    }

    const handoffSessionId = `handoff_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const assetRefs: AssetReference[] = [...(params.assetRefs ?? [])];

    // If caller passes transient File objects instead of pre-registered AssetReferences, register once
    if (params.files && params.files.length > 0 && assetRefs.length === 0) {
      for (const file of params.files) {
        const ref = await sharedAssetStore.acquireFromBlob({
          blob: file,
          filename: file.name,
          mimeType: file.type || 'application/octet-stream',
          ownerId: params.sourceOwner,
          sessionId: handoffSessionId,
          retention: 'temporary',
        });
        assetRefs.push(ref);
      }
    }

    let destinationOwner = `standalone:${canonicalSlug}`;
    let openedInstanceId: string | undefined;

    const useWorkspace = !isSpecialTarget(canonicalSlug) && params.mode !== 'standalone';

    if (useWorkspace) {
      const wsMode = params.mode === 'workspace-current-tab' ? 'current-tab' : 'new-tab';
      const wsRes = workspaceStore.openTool(canonicalSlug, wsMode);
      if (!wsRes.ok || !wsRes.tab) {
        return {
          ok: false,
          errorCode: 'WORKSPACE_LIMIT',
          message: wsRes.message || 'Unable to open target workspace tab.',
        };
      }
      destinationOwner = wsRes.tab.instanceId;
      openedInstanceId = wsRes.tab.instanceId;
    }

    const now = Date.now();
    const payload: HandoffPayload = {
      id: `hoff_${now.toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
      sourceOwner: params.sourceOwner,
      destinationOwner,
      targetSlug: canonicalSlug,
      kind: params.kind,
      title: params.title,
      textPayload: params.textPayload,
      assetRefs,
      companionAssetRefs: params.companionAssetRefs ? [...params.companionAssetRefs] : undefined,
      meta: params.meta ? { ...params.meta } : undefined,
      createdAt: now,
      expiresAt: now + HANDOFF_TTL_MS,
    };

    if (!retainAllRefs(payload)) {
      return {
        ok: false,
        errorCode: 'INVALID_ASSET',
        message: 'One or more referenced files have already been released.',
      };
    }

    // Release temporary ref acquired solely for direct File param above so payload owns refCount=1 cleanly
    if (params.files && params.files.length > 0 && !params.assetRefs?.length) {
      for (const ref of assetRefs) {
        void sharedAssetStore.release(ref.id);
      }
    }

    this.pending.set(payload.id, payload);
    this.notify(canonicalSlug, destinationOwner);

    return {
      ok: true,
      handoffId: payload.id,
      targetSlug: canonicalSlug,
      instanceId: openedInstanceId,
    };
  }

  hasPendingFor(targetSlug: string, instanceId?: string): boolean {
    this.pruneExpired();
    const canonical = isSpecialTarget(targetSlug)
      ? targetSlug
      : resolveToolSlug(targetSlug);
    for (const item of this.pending.values()) {
      if (item.targetSlug !== canonical) continue;
      if (instanceId) {
        if (item.destinationOwner === instanceId || item.destinationOwner === `standalone:${canonical}`) {
          return true;
        }
      } else if (item.destinationOwner === `standalone:${canonical}`) {
        return true;
      }
    }
    return false;
  }

  async consumeForTarget(
    targetSlug: string,
    instanceId?: string
  ): Promise<ResolvedToolHandoff | null> {
    this.pruneExpired();
    const canonical = isSpecialTarget(targetSlug)
      ? targetSlug
      : resolveToolSlug(targetSlug);

    let match: HandoffPayload | undefined;
    for (const item of this.pending.values()) {
      if (item.targetSlug !== canonical) continue;
      if (instanceId && item.destinationOwner === instanceId) {
        match = item;
        break;
      }
      if (!instanceId && item.destinationOwner === `standalone:${canonical}`) {
        match = item;
        break;
      }
    }
    // Fallback: if opened directly inside a newly created tab immediately after dispatch
    if (!match && instanceId) {
      for (const item of this.pending.values()) {
        if (item.targetSlug === canonical && item.destinationOwner === `standalone:${canonical}`) {
          match = item;
          break;
        }
      }
    }

    if (!match) return null;
    this.pending.delete(match.id);

    const files: File[] = [];
    for (const ref of match.assetRefs) {
      const blob = await sharedAssetStore.readBlob(ref.id);
      if (blob) {
        files.push(
          blob instanceof File
            ? blob
            : new File([blob], ref.filename, { type: ref.mimeType || 'application/octet-stream' })
        );
      }
    }

    const companionFiles: File[] = [];
    for (const ref of match.companionAssetRefs ?? []) {
      const blob = await sharedAssetStore.readBlob(ref.id);
      if (blob) {
        companionFiles.push(
          blob instanceof File
            ? blob
            : new File([blob], ref.filename, { type: ref.mimeType || 'application/octet-stream' })
        );
      }
    }

    // Release temporary handoff retention after consumer materialized Files / text
    releaseAllRefs(match);

    return {
      id: match.id,
      kind: match.kind,
      title: match.title,
      textPayload: match.textPayload,
      files,
      companionFiles,
      assetRefs: match.assetRefs,
      meta: match.meta,
    };
  }

  cancelOwnerHandoffs(ownerId: string): number {
    let removed = 0;
    for (const [id, item] of this.pending.entries()) {
      if (item.sourceOwner === ownerId || item.destinationOwner === ownerId) {
        releaseAllRefs(item);
        this.pending.delete(id);
        removed += 1;
      }
    }
    return removed;
  }

  getStats(): { pendingCount: number } {
    this.pruneExpired();
    return { pendingCount: this.pending.size };
  }

  clearAllForTest(): void {
    for (const item of this.pending.values()) {
      releaseAllRefs(item);
    }
    this.pending.clear();
  }
}

export const handoffStore = new N1HandoffStore();

/**
 * Consumes pending tool handoffs routed cleanly via HandoffStore without URL serialization.
 */
export function useIncomingToolHandoff(
  toolSlug: string,
  onReceive: (handoff: ResolvedToolHandoff) => void
): void {
  const instanceMeta = useWorkspaceInstanceMeta();
  const callbackRef = useRef(onReceive);
  callbackRef.current = onReceive;

  useEffect(() => {
    let active = true;
    const checkAndConsume = async () => {
      if (!active) return;
      const resolved = await handoffStore.consumeForTarget(toolSlug, instanceMeta?.instanceId);
      if (resolved && active) {
        callbackRef.current(resolved);
      }
    };

    void checkAndConsume();
    const handleEvent = () => {
      void checkAndConsume();
    };
    window.addEventListener(HANDOFF_READY_EVENT, handleEvent);
    return () => {
      active = false;
      window.removeEventListener(HANDOFF_READY_EVENT, handleEvent);
    };
  }, [toolSlug, instanceMeta?.instanceId]);
}
