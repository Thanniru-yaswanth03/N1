'use client';

import { useEffect, useState } from 'react';
import { getRegisteredTool, resolveToolSlug } from '../tools/registry';
import { processingEngine } from '../processing/engine';
import { sharedAssetStore } from '../processing/asset-store';
import { recordRecentTool } from '../preferences/activity-store';
import { handoffStore } from '../handoff/handoff-store';
import type {
  CollectionLaunchSummary,
  ClosedWorkspaceTab,
  WorkspaceActionResult,
  WorkspaceLayoutMode,
  WorkspaceOpenMode,
  WorkspacePaneSide,
  WorkspaceState,
  WorkspaceTab,
} from './types';

export const DEFAULT_WORKSPACE_PREFERENCES = {
  maxTabs: 12,
  maxHeavyTabs: 3,
  maxWarmLightweightMounts: 6,
} as const;

const MAX_CLOSED_HISTORY = 10;

function isHeavyResourceClass(
  resourceClass: WorkspaceTab['resourceClass']
): boolean {
  return resourceClass === 'media-intensive' || resourceClass === 'memory-intensive';
}

function makeIds(): { tabId: string; instanceId: string } {
  const rand = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  return {
    tabId: `tab_${rand}`,
    instanceId: `inst_${rand}`,
  };
}

function isAssetReferenceRecord(value: unknown): value is {
  id: string;
  filename: string;
  mimeType: string;
  size: number;
  backend: 'memory' | 'opfs' | 'indexeddb';
  retention: 'temporary' | 'session';
} {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const rec = value as Record<string, unknown>;
  return (
    typeof rec['id'] === 'string' &&
    typeof rec['filename'] === 'string' &&
    typeof rec['mimeType'] === 'string' &&
    typeof rec['size'] === 'number' &&
    (rec['backend'] === 'memory' || rec['backend'] === 'opfs' || rec['backend'] === 'indexeddb')
  );
}

function cloneScopedValue(value: unknown, referencedAssetIds: Set<string>, depth = 0): unknown {
  if (depth > 8 || value === null || value === undefined) return value;
  const t = typeof value;
  if (t === 'string' || t === 'number' || t === 'boolean') return value;
  if (t === 'function' || t === 'symbol') return undefined;
  if (value instanceof Date) return new Date(value.getTime());
  if (typeof Blob !== 'undefined' && value instanceof Blob) {
    // Never duplicate binary Blobs; unsupported raw binaries belong in SharedAssetStore references
    return undefined;
  }
  if (Array.isArray(value)) {
    return value.map(item => cloneScopedValue(item, referencedAssetIds, depth + 1));
  }
  if (t === 'object') {
    if (isAssetReferenceRecord(value)) {
      referencedAssetIds.add(value.id);
      return { ...value };
    }
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = cloneScopedValue(v, referencedAssetIds, depth + 1);
    }
    return out;
  }
  return undefined;
}

/**
 * In-memory multi-tool workspace coordinator holding session tabs, split-pane
 * topology, and per-instance scoped state cleanly isolated per tab instance.
 */
export class N1WorkspaceStore {
  private state: WorkspaceState = {
    tabs: [],
    closedTabs: [],
    layout: 'single',
    splitRatio: 0.5,
    leftTabId: null,
    rightTabId: null,
    activePane: 'left',
    maximizedPane: null,
    preferences: { ...DEFAULT_WORKSPACE_PREFERENCES },
  };

  private instanceStates = new Map<string, Record<string, unknown>>();
  private listeners = new Set<() => void>();

  private notify(): void {
    for (const listener of this.listeners) {
      try {
        listener();
      } catch {
        // Isolate listener failures
      }
    }
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    listener();
    return () => {
      this.listeners.delete(listener);
    };
  }

  getSnapshot(): WorkspaceState {
    return this.state;
  }

  getActiveTabId(): string | null {
    if (this.state.layout !== 'single' && this.state.activePane === 'right' && this.state.rightTabId) {
      return this.state.rightTabId;
    }
    return this.state.leftTabId ?? this.state.tabs[0]?.tabId ?? null;
  }

  getActiveTab(): WorkspaceTab | null {
    const activeId = this.getActiveTabId();
    return this.state.tabs.find(t => t.tabId === activeId) ?? null;
  }

  hasActiveJobs(instanceId: string): boolean {
    const status = processingEngine.getOwnerJobState(instanceId);
    return status.activeCount > 0 || status.queuedCount > 0;
  }

  getTabJobDetachability(instanceId: string): { hasActive: boolean; allDetachable: boolean } {
    return processingEngine.canDetachOwnerJobs(instanceId);
  }

  getHeavyTabCount(): number {
    return this.state.tabs.filter(t => isHeavyResourceClass(t.resourceClass)).length;
  }

  openTool(slugInput: string, mode: WorkspaceOpenMode = 'new-tab'): WorkspaceActionResult {
    const canonical = resolveToolSlug(slugInput);
    const entry = getRegisteredTool(canonical);
    if (!entry) {
      return {
        ok: false,
        errorCode: 'UNKNOWN_TOOL',
        message: `Tool "${slugInput}" is not registered.`,
      };
    }

    const heavyIncoming = isHeavyResourceClass(entry.processing.resource.resourceClass);
    const targetPane: WorkspacePaneSide =
      mode === 'split-pane'
        ? this.state.activePane === 'left'
          ? 'right'
          : 'left'
        : this.state.layout !== 'single' && this.state.activePane === 'right'
          ? 'right'
          : 'left';

    // Replace active tab in current pane when explicitly requested & safe
    if (mode === 'current-tab') {
      const targetTabId =
        targetPane === 'right' ? this.state.rightTabId : this.state.leftTabId;
      const existing = this.state.tabs.find(t => t.tabId === targetTabId);
      if (existing) {
        if (this.hasActiveJobs(existing.instanceId)) {
          return {
            ok: false,
            errorCode: 'ACTIVE_JOB_RUNNING',
            message: `${existing.title} still has active processing jobs. Open in a new tab or cancel the active job first.`,
          };
        }
        const replacingHeavy = isHeavyResourceClass(existing.resourceClass);
        const projectedHeavy = this.getHeavyTabCount() - (replacingHeavy ? 1 : 0) + (heavyIncoming ? 1 : 0);
        if (heavyIncoming && projectedHeavy > this.state.preferences.maxHeavyTabs) {
          return {
            ok: false,
            errorCode: 'HEAVY_BUDGET_REACHED',
            message: `Safe memory limit reached (${this.state.preferences.maxHeavyTabs} heavy media tabs open). Close an idle media tab first.`,
          };
        }

        const { tabId, instanceId } = makeIds();
        const now = Date.now();
        const nextTab: WorkspaceTab = {
          tabId,
          instanceId,
          slug: entry.slug,
          title: entry.title,
          icon: entry.icon,
          resourceClass: entry.processing.resource.resourceClass,
          pinned: existing.pinned,
          dirty: false,
          pane: existing.pane,
          createdAt: now,
          lastActivatedAt: now,
        };

        this.cleanupInstanceResources(existing.instanceId);
        this.instanceStates.set(instanceId, {});
        const nextTabs = this.state.tabs.map(t => (t.tabId === existing.tabId ? nextTab : t));
        this.state = {
          ...this.state,
          tabs: nextTabs,
          leftTabId: existing.tabId === this.state.leftTabId ? nextTab.tabId : this.state.leftTabId,
          rightTabId: existing.tabId === this.state.rightTabId ? nextTab.tabId : this.state.rightTabId,
        };
        recordRecentTool(entry.slug);
        this.notify();
        return { ok: true, tab: nextTab };
      }
    }

    if (this.state.tabs.length >= this.state.preferences.maxTabs) {
      return {
        ok: false,
        errorCode: 'TAB_LIMIT_REACHED',
        message: `Workspace tab cap reached (${this.state.preferences.maxTabs} open tabs). Close an unused tab first.`,
      };
    }

    if (heavyIncoming && this.getHeavyTabCount() >= this.state.preferences.maxHeavyTabs) {
      return {
        ok: false,
        errorCode: 'HEAVY_BUDGET_REACHED',
        message: `Safe memory limit reached (${this.state.preferences.maxHeavyTabs} heavy media tabs). Close an existing heavy tab before opening another.`,
      };
    }

    const { tabId, instanceId } = makeIds();
    const now = Date.now();
    const newTab: WorkspaceTab = {
      tabId,
      instanceId,
      slug: entry.slug,
      title: entry.title,
      icon: entry.icon,
      resourceClass: entry.processing.resource.resourceClass,
      pinned: false,
      dirty: false,
      pane: targetPane,
      createdAt: now,
      lastActivatedAt: now,
    };

    this.instanceStates.set(instanceId, {});
    const nextTabs = [...this.state.tabs, newTab];

    let nextLayout = this.state.layout;
    let nextLeft = this.state.leftTabId;
    let nextRight = this.state.rightTabId;
    let nextActivePane = this.state.activePane;

    if (mode === 'split-pane') {
      if (nextLayout === 'single') {
        nextLayout = 'split-horizontal';
      }
      if (!nextLeft && targetPane === 'right') {
        nextLeft = this.state.tabs[0]?.tabId ?? null;
      }
      if (targetPane === 'right') {
        nextRight = newTab.tabId;
      } else {
        nextLeft = newTab.tabId;
      }
      nextActivePane = targetPane;
    } else if (nextLayout !== 'single' && targetPane === 'right') {
      nextRight = newTab.tabId;
      nextActivePane = 'right';
    } else {
      nextLeft = newTab.tabId;
      nextActivePane = 'left';
    }

    this.state = {
      ...this.state,
      tabs: nextTabs,
      layout: nextLayout,
      leftTabId: nextLeft,
      rightTabId: nextRight,
      activePane: nextActivePane,
      maximizedPane: null,
    };
    recordRecentTool(entry.slug);
    this.notify();
    return { ok: true, tab: newTab };
  }

  openCollection(slugs: string[]): CollectionLaunchSummary {
    let opened = 0;
    let skippedLimit = 0;
    let skippedHeavy = 0;
    for (const slug of slugs) {
      const res = this.openTool(slug, 'new-tab');
      if (res.ok) {
        opened += 1;
      } else if (res.errorCode === 'HEAVY_BUDGET_REACHED') {
        skippedHeavy += 1;
      } else if (res.errorCode === 'TAB_LIMIT_REACHED') {
        skippedLimit += 1;
      }
    }
    return { opened, skippedLimit, skippedHeavy };
  }

  duplicateTab(tabId: string): WorkspaceActionResult {
    const source = this.state.tabs.find(t => t.tabId === tabId);
    if (!source) {
      return { ok: false, errorCode: 'UNKNOWN_TOOL', message: 'Tab not found.' };
    }
    const entry = getRegisteredTool(source.slug);
    const created = this.openTool(source.slug, 'new-tab');
    if (!created.ok || !created.tab) {
      return created;
    }

    if (entry?.supportsStateDuplication !== false) {
      const sourceSlots = this.instanceStates.get(source.instanceId);
      if (sourceSlots && Object.keys(sourceSlots).length > 0) {
        const referencedAssetIds = new Set<string>();
        const clonedSlots: Record<string, unknown> = {};
        for (const [slotKey, slotVal] of Object.entries(sourceSlots)) {
          const cloned = cloneScopedValue(slotVal, referencedAssetIds);
          if (cloned !== undefined) {
            clonedSlots[slotKey] = cloned;
          }
        }
        for (const assetId of referencedAssetIds) {
          sharedAssetStore.retain(assetId, created.tab.instanceId);
        }
        this.instanceStates.set(created.tab.instanceId, clonedSlots);
        if (source.dirty) {
          this.markInstanceDirty(created.tab.instanceId, true);
        }
      }
    }

    const finalTab = this.state.tabs.find(t => t.tabId === created.tab!.tabId) ?? created.tab;
    return { ok: true, tab: finalTab };
  }

  activateTab(tabId: string, preferredPane?: WorkspacePaneSide): void {
    const tab = this.state.tabs.find(t => t.tabId === tabId);
    if (!tab) return;
    const now = Date.now();
    const targetPane: WorkspacePaneSide =
      preferredPane ??
      (this.state.layout === 'single'
        ? 'left'
        : this.state.rightTabId === tabId
          ? 'right'
          : this.state.leftTabId === tabId
            ? 'left'
            : this.state.activePane);

    this.state = {
      ...this.state,
      tabs: this.state.tabs.map(t =>
        t.tabId === tabId ? { ...t, pane: targetPane, lastActivatedAt: now } : t
      ),
      leftTabId: targetPane === 'left' ? tabId : this.state.leftTabId,
      rightTabId: targetPane === 'right' ? tabId : this.state.rightTabId,
      activePane: targetPane,
    };
    recordRecentTool(tab.slug);
    this.notify();
  }

  setActivePane(pane: WorkspacePaneSide): void {
    if (this.state.activePane === pane) return;
    this.state = { ...this.state, activePane: pane };
    this.notify();
  }

  closeTab(
    tabId: string,
    options?: { forceCancelActiveJobs?: boolean; detachActiveJobs?: boolean }
  ): WorkspaceActionResult {
    const target = this.state.tabs.find(t => t.tabId === tabId);
    if (!target) return { ok: true };

    if (
      !options?.forceCancelActiveJobs &&
      !options?.detachActiveJobs &&
      this.hasActiveJobs(target.instanceId)
    ) {
      return {
        ok: false,
        errorCode: 'ACTIVE_JOB_RUNNING',
        message: `${target.title} has running or queued processing jobs.`,
      };
    }

    if (options?.detachActiveJobs) {
      const detachStatus = processingEngine.canDetachOwnerJobs(target.instanceId);
      if (detachStatus.hasActive && !detachStatus.allDetachable) {
        return {
          ok: false,
          errorCode: 'ACTIVE_JOB_RUNNING',
          message: `${target.title} has an operation that cannot detach safely while closed.`,
        };
      }
      processingEngine.detachOwnerJobs(target.instanceId);
    }

    this.cleanupInstanceResources(target.instanceId, { preserveDetached: Boolean(options?.detachActiveJobs) });

    const remaining = this.state.tabs.filter(t => t.tabId !== tabId);
    const closedEntry: ClosedWorkspaceTab = {
      slug: target.slug,
      title: target.title,
      icon: target.icon,
      pinned: target.pinned,
      closedAt: Date.now(),
    };

    let nextLeft = this.state.leftTabId === tabId ? remaining[0]?.tabId ?? null : this.state.leftTabId;
    let nextRight =
      this.state.rightTabId === tabId
        ? remaining.find(t => t.tabId !== nextLeft)?.tabId ?? null
        : this.state.rightTabId;
    let nextLayout = this.state.layout;
    let nextActivePane = this.state.activePane;

    if (nextLayout !== 'single' && !nextRight && remaining.length < 2) {
      nextLayout = 'single';
      nextActivePane = 'left';
    }
    if (!nextLeft && nextRight) {
      nextLeft = nextRight;
      nextRight = null;
      nextLayout = 'single';
      nextActivePane = 'left';
    }

    this.state = {
      ...this.state,
      tabs: remaining,
      closedTabs: [closedEntry, ...this.state.closedTabs].slice(0, MAX_CLOSED_HISTORY),
      layout: nextLayout,
      leftTabId: nextLeft,
      rightTabId: nextRight,
      activePane: nextActivePane,
      maximizedPane:
        this.state.maximizedPane === 'right' && nextLayout === 'single'
          ? null
          : this.state.maximizedPane,
    };
    this.notify();
    return { ok: true };
  }

  closeOtherTabs(keepTabId: string, forceCancel = false): void {
    const toClose = this.state.tabs.filter(t => t.tabId !== keepTabId && !t.pinned);
    for (const tab of toClose) {
      if (forceCancel || !this.hasActiveJobs(tab.instanceId)) {
        this.closeTab(tab.tabId, { forceCancelActiveJobs: forceCancel });
      }
    }
  }

  reopenLastClosedTab(): WorkspaceActionResult {
    const [latest, ...rest] = this.state.closedTabs;
    if (!latest) {
      return { ok: false, errorCode: 'UNKNOWN_TOOL', message: 'No recently closed tab to restore.' };
    }
    const res = this.openTool(latest.slug, 'new-tab');
    if (res.ok) {
      this.state = { ...this.state, closedTabs: rest };
      this.notify();
    }
    return res;
  }

  togglePinTab(tabId: string): void {
    const nextTabs = this.state.tabs.map(t =>
      t.tabId === tabId ? { ...t, pinned: !t.pinned } : t
    );
    // Keep pinned tabs grouped cleanly at the start of the tab strip while preserving relative order
    const pinned = nextTabs.filter(t => t.pinned);
    const unpinned = nextTabs.filter(t => !t.pinned);
    this.state = {
      ...this.state,
      tabs: [...pinned, ...unpinned],
    };
    this.notify();
  }

  reorderTab(tabId: string, direction: 'left' | 'right'): void {
    const list = [...this.state.tabs];
    const idx = list.findIndex(t => t.tabId === tabId);
    if (idx === -1) return;
    const targetIdx = direction === 'left' ? idx - 1 : idx + 1;
    if (targetIdx < 0 || targetIdx >= list.length) return;
    const [moved] = list.splice(idx, 1);
    if (!moved) return;
    list.splice(targetIdx, 0, moved);
    this.state = { ...this.state, tabs: list };
    this.notify();
  }

  setLayout(layout: WorkspaceLayoutMode): void {
    let nextRight = this.state.rightTabId;
    const nextLeft = this.state.leftTabId ?? this.state.tabs[0]?.tabId ?? null;
    if (layout !== 'single' && !nextRight) {
      nextRight = this.state.tabs.find(t => t.tabId !== nextLeft)?.tabId ?? null;
    }
    this.state = {
      ...this.state,
      layout,
      leftTabId: nextLeft,
      rightTabId: layout === 'single' ? null : nextRight,
      activePane: layout === 'single' ? 'left' : this.state.activePane,
      maximizedPane: null,
    };
    this.notify();
  }

  setSplitRatio(ratio: number): void {
    const clamped = Math.max(0.28, Math.min(0.72, Number(ratio.toFixed(3))));
    if (clamped === this.state.splitRatio) return;
    this.state = { ...this.state, splitRatio: clamped };
    this.notify();
  }

  swapPanes(): void {
    if (this.state.layout === 'single') return;
    const nextLeft = this.state.rightTabId;
    const nextRight = this.state.leftTabId;
    this.state = {
      ...this.state,
      leftTabId: nextLeft,
      rightTabId: nextRight,
      tabs: this.state.tabs.map(t => {
        if (t.tabId === nextLeft) return { ...t, pane: 'left' };
        if (t.tabId === nextRight) return { ...t, pane: 'right' };
        return t;
      }),
    };
    this.notify();
  }

  moveTabToPane(tabId: string, pane: WorkspacePaneSide): void {
    const tab = this.state.tabs.find(t => t.tabId === tabId);
    if (!tab) return;
    const nextLayout = this.state.layout === 'single' ? 'split-horizontal' : this.state.layout;
    let nextLeft = this.state.leftTabId;
    let nextRight = this.state.rightTabId;
    if (pane === 'right') {
      if (nextLeft === tabId) {
        nextLeft = this.state.tabs.find(t => t.tabId !== tabId)?.tabId ?? null;
      }
      nextRight = tabId;
    } else {
      if (nextRight === tabId) {
        nextRight = this.state.tabs.find(t => t.tabId !== tabId)?.tabId ?? null;
      }
      nextLeft = tabId;
    }
    this.state = {
      ...this.state,
      layout: nextLayout,
      leftTabId: nextLeft,
      rightTabId: nextRight,
      activePane: pane,
      maximizedPane: null,
      tabs: this.state.tabs.map(t => (t.tabId === tabId ? { ...t, pane } : t)),
    };
    this.notify();
  }

  toggleMaximizePane(pane: WorkspacePaneSide): void {
    this.state = {
      ...this.state,
      maximizedPane: this.state.maximizedPane === pane ? null : pane,
    };
    this.notify();
  }

  closePane(pane: WorkspacePaneSide): void {
    if (this.state.layout === 'single') return;
    const keepId = pane === 'left' ? this.state.rightTabId : this.state.leftTabId;
    this.state = {
      ...this.state,
      layout: 'single',
      leftTabId: keepId ?? this.state.tabs[0]?.tabId ?? null,
      rightTabId: null,
      activePane: 'left',
      maximizedPane: null,
    };
    this.notify();
  }

  clearWorkspace(forceCancelActiveJobs = true): void {
    for (const tab of this.state.tabs) {
      if (forceCancelActiveJobs || !this.hasActiveJobs(tab.instanceId)) {
        this.cleanupInstanceResources(tab.instanceId);
      }
    }
    this.instanceStates.clear();
    this.state = {
      ...this.state,
      tabs: [],
      layout: 'single',
      splitRatio: 0.5,
      leftTabId: null,
      rightTabId: null,
      activePane: 'left',
      maximizedPane: null,
    };
    this.notify();
  }

  getInstanceSlot<T>(instanceId: string, key: string): T | undefined {
    const map = this.instanceStates.get(instanceId);
    if (!map || !(key in map)) return undefined;
    return map[key] as T;
  }

  private slotListeners = new Set<() => void>();

  subscribeSlots(listener: () => void): () => void {
    this.slotListeners.add(listener);
    return () => {
      this.slotListeners.delete(listener);
    };
  }

  setInstanceSlot(instanceId: string, key: string, value: unknown): void {
    let map = this.instanceStates.get(instanceId);
    if (!map) {
      map = {};
      this.instanceStates.set(instanceId, map);
    }
    map[key] = value;
    for (const listener of this.slotListeners) {
      try {
        listener();
      } catch {
        // Isolate subscriber exceptions
      }
    }
  }

  exportRecoverableSnapshot(includeInstanceStates = false): {
    layout: WorkspaceLayoutMode;
    splitRatio: number;
    leftTabId: string | null;
    rightTabId: string | null;
    activePane: WorkspacePaneSide;
    maximizedPane: WorkspacePaneSide | null;
    tabs: Array<{ tab: WorkspaceTab; toolConfigState: Record<string, unknown> }>;
  } {
    return {
      layout: this.state.layout,
      splitRatio: this.state.splitRatio,
      leftTabId: this.state.leftTabId,
      rightTabId: this.state.rightTabId,
      activePane: this.state.activePane,
      maximizedPane: this.state.maximizedPane,
      tabs: this.state.tabs.map(tab => ({
        tab: { ...tab },
        toolConfigState: includeInstanceStates
          ? { ...(this.instanceStates.get(tab.instanceId) ?? {}) }
          : {},
      })),
    };
  }

  restoreRecoverableSnapshot(snapshot: {
    layout: WorkspaceLayoutMode;
    splitRatio: number;
    leftTabId: string | null;
    rightTabId: string | null;
    activePane: WorkspacePaneSide;
    maximizedPane: WorkspacePaneSide | null;
    tabs: Array<{ tab: WorkspaceTab; toolConfigState: Record<string, unknown> }>;
  }): number {
    for (const tab of this.state.tabs) {
      if (!this.hasActiveJobs(tab.instanceId)) {
        this.cleanupInstanceResources(tab.instanceId);
      }
    }
    this.instanceStates.clear();
    const restoredTabs: WorkspaceTab[] = [];
    for (const item of snapshot.tabs) {
      const valid = getRegisteredTool(item.tab.slug);
      if (!valid) continue;
      const tabCopy: WorkspaceTab = {
        ...item.tab,
        title: valid.title,
        icon: valid.icon,
      };
      restoredTabs.push(tabCopy);
      this.instanceStates.set(tabCopy.instanceId, { ...(item.toolConfigState ?? {}) });
    }
    if (restoredTabs.length === 0) return 0;

    const idSet = new Set(restoredTabs.map(t => t.tabId));
    const fallbackId = restoredTabs[0]!.tabId;
    this.state = {
      ...this.state,
      tabs: restoredTabs,
      layout: restoredTabs.length > 1 ? snapshot.layout : 'single',
      splitRatio: Math.min(0.75, Math.max(0.25, snapshot.splitRatio || 0.5)),
      leftTabId: snapshot.leftTabId && idSet.has(snapshot.leftTabId) ? snapshot.leftTabId : fallbackId,
      rightTabId:
        restoredTabs.length > 1 && snapshot.rightTabId && idSet.has(snapshot.rightTabId)
          ? snapshot.rightTabId
          : restoredTabs[1]?.tabId ?? null,
      activePane: snapshot.activePane === 'right' && restoredTabs.length > 1 ? 'right' : 'left',
      maximizedPane: snapshot.maximizedPane ?? null,
    };
    this.notify();
    return restoredTabs.length;
  }

  markInstanceDirty(instanceId: string, dirty = true): void {
    const target = this.state.tabs.find(t => t.instanceId === instanceId);
    if (!target || target.dirty === dirty) return;
    this.state = {
      ...this.state,
      tabs: this.state.tabs.map(t =>
        t.instanceId === instanceId ? { ...t, dirty } : t
      ),
    };
    this.notify();
  }

  resetForTest(): void {
    for (const tab of this.state.tabs) {
      this.cleanupInstanceResources(tab.instanceId);
    }
    this.instanceStates.clear();
    this.state = {
      tabs: [],
      closedTabs: [],
      layout: 'single',
      splitRatio: 0.5,
      leftTabId: null,
      rightTabId: null,
      activePane: 'left',
      maximizedPane: null,
      preferences: { ...DEFAULT_WORKSPACE_PREFERENCES },
    };
    this.notify();
  }

  private cleanupInstanceResources(
    instanceId: string,
    options?: { preserveDetached?: boolean }
  ): void {
    if (!options?.preserveDetached) {
      processingEngine.cancelOwnerJobs(instanceId, 'Workspace instance closed');
    }
    handoffStore.cancelOwnerHandoffs(instanceId);
    void sharedAssetStore.clearSession(instanceId);
    this.instanceStates.delete(instanceId);
  }
}

export const workspaceStore = new N1WorkspaceStore();

export function useWorkspaceState(): WorkspaceState {
  const [snap, setSnap] = useState<WorkspaceState>(() => workspaceStore.getSnapshot());
  useEffect(() => workspaceStore.subscribe(() => setSnap(workspaceStore.getSnapshot())), []);
  return snap;
}
