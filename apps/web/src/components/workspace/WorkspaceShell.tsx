'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { ToolRunner } from '../tools/ToolRunner';
import { ToolIcon } from '../tools/ToolIcons';
import { Button } from '../ui/Button';
import { WorkspaceContainer } from '../shell/WorkspacePrimitives';
import { WorkspaceInstanceProvider } from '../../lib/workspace/instance-state';
import {
  DEFAULT_WORKSPACE_PREFERENCES,
  useWorkspaceState,
  workspaceStore,
} from '../../lib/workspace/workspace-store';
import type {
  WorkspaceLayoutMode,
  WorkspaceOpenMode,
  WorkspacePaneSide,
  WorkspaceTab,
} from '../../lib/workspace/types';
import { processingEngine } from '../../lib/processing/engine';
import { useActivityPreferences } from '../../lib/preferences/activity-store';
import { useCollections } from '../../lib/preferences/collections-store';
import { getRegisteredTool } from '../../lib/tools/registry';
import { useToast } from '../../hooks/use-toast';
import { sessionRecoveryManager } from '../../lib/recovery/session-recovery';
import {
  flushSessionRecoverySnapshot,
  isRecoveryPromptSnoozed,
  markRecoverySessionTouched,
  scheduleRecoveryPersist,
  setRecoveryPromptSnoozed,
  subscribeCrossWindowWorkspacePresence,
} from '../../lib/recovery/studio-draft-bridge';
import type { RecoverableAssetRef, SessionRecoverySnapshot } from '../../lib/recovery/types';
import { WorkspaceToolLauncherModal } from './WorkspaceToolLauncherModal';
import { useCommandShortcutLabel } from '../../hooks/useCommandShortcutLabel';
import { cn } from '../../lib/utils';

interface OwnerJobProgress {
  activeCount: number;
  queuedCount: number;
  progressPct: number | null;
}

function isHeavyTab(tab: WorkspaceTab): boolean {
  return tab.resourceClass === 'media-intensive' || tab.resourceClass === 'memory-intensive';
}

export function WorkspaceShell({ initialToolSlug }: { initialToolSlug?: string | null }) {
  const ws = useWorkspaceState();
  const { toast } = useToast();
  const { favorites, recentTools } = useActivityPreferences();
  const { collections } = useCollections();
  const { keycap: shortcutKeycap } = useCommandShortcutLabel();

  const [launcherOpen, setLauncherOpen] = useState(false);
  const [launcherTarget, setLauncherTarget] = useState<WorkspaceOpenMode>('new-tab');
  const [mobileSwitcherOpen, setMobileSwitcherOpen] = useState(false);
  const [openTabActionsId, setOpenTabActionsId] = useState<string | null>(null);
  const [confirmCloseTab, setConfirmCloseTab] = useState<WorkspaceTab | null>(null);
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [isDesktopSplitCapable, setIsDesktopSplitCapable] = useState(true);
  const [ownerProgressMap, setOwnerProgressMap] = useState<Record<string, OwnerJobProgress>>({});
  const [recoverableSession, setRecoverableSession] = useState<{
    snapshot: SessionRecoverySnapshot;
    missingAssets: RecoverableAssetRef[];
  } | null>(null);

  const splitContainerRef = useRef<HTMLDivElement>(null);
  const resizingRef = useRef(false);
  const initialHandledRef = useRef<string | null>(null);
  const prevTabCountRef = useRef<number>(ws.tabs.length);
  const [recoverySnoozed, setRecoverySnoozed] = useState<boolean>(() => isRecoveryPromptSnoozed());

  // Sync live desktop split breakpoint cleanly (>= 1024px)
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    const sync = () => setIsDesktopSplitCapable(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  // Honor initial ?tool=<slug> once cleanly without overriding existing session tabs unnecessarily
  useEffect(() => {
    if (!initialToolSlug || initialHandledRef.current === initialToolSlug) return;
    const valid = getRegisteredTool(initialToolSlug);
    if (!valid) return;
    initialHandledRef.current = initialToolSlug;

    const existing = workspaceStore.getSnapshot().tabs.find(t => t.slug === valid.slug);
    if (existing) {
      workspaceStore.activateTab(existing.tabId);
    } else {
      const res = workspaceStore.openTool(valid.slug, 'new-tab');
      if (!res.ok && res.message) {
        toast({ variant: 'warning', title: 'Workspace notice', description: res.message });
      }
    }
  }, [initialToolSlug, toast]);

  // Subscribe to real shared processing engine jobs owned by open workspace tabs
  useEffect(() => {
    const refreshProgress = () => {
      const snap = workspaceStore.getSnapshot();
      const map: Record<string, OwnerJobProgress> = {};
      for (const tab of snap.tabs) {
        const status = processingEngine.getOwnerJobState(tab.instanceId);
        if (status.activeCount > 0 || status.queuedCount > 0) {
          map[tab.instanceId] = {
            activeCount: status.activeCount,
            queuedCount: status.queuedCount,
            progressPct: status.progressPct,
          };
        }
      }
      setOwnerProgressMap(map);
    };

    const unsubPresence = subscribeCrossWindowWorkspacePresence();
    const unsubEngine = processingEngine.subscribeDiagnostics(refreshProgress);
    const unsubWs = workspaceStore.subscribe(() => {
      refreshProgress();
      const count = workspaceStore.getSnapshot().tabs.length;
      const hadTabs = prevTabCountRef.current > 0;
      prevTabCountRef.current = count;
      // Ignore the synchronous initial subscribe callback when workspace starts empty
      // so loading /workspace with a pending IDB recovery snapshot never clears it.
      if (!hadTabs && count === 0) {
        return;
      }
      markRecoverySessionTouched();
      if (hadTabs && count === 0) {
        void flushSessionRecoverySnapshot({ clearWhenEmpty: true });
      } else {
        scheduleRecoveryPersist();
      }
    });
    const unsubSlots = workspaceStore.subscribeSlots(() => {
      markRecoverySessionTouched();
      scheduleRecoveryPersist();
    });
    return () => {
      unsubPresence();
      unsubEngine();
      unsubWs();
      unsubSlots();
    };
  }, []);

  // Load any stored recoverable snapshot on clean workspace open
  useEffect(() => {
    if (ws.tabs.length > 0 || initialToolSlug || recoverySnoozed) return;
    let active = true;
    void (async () => {
      const res = await sessionRecoveryManager.loadSnapshot();
      if (!active) return;
      if (res.status === 'ok' && res.snapshot.workspace.tabs.length > 0) {
        setRecoverableSession({
          snapshot: res.snapshot,
          missingAssets: res.missingAssets,
        });
      } else {
        setRecoverableSession(null);
      }
    })();
    return () => {
      active = false;
    };
  }, [ws.tabs.length, initialToolSlug, recoverySnoozed]);

  const handleRestoreRecoveredSession = () => {
    if (!recoverableSession) return;
    setRecoveryPromptSnoozed(false);
    const restoredCount = workspaceStore.restoreRecoverableSnapshot(
      recoverableSession.snapshot.workspace
    );
    const interruptedCount = recoverableSession.snapshot.jobs.filter(
      j => j.state === 'interrupted'
    ).length;
    setRecoverableSession(null);
    if (restoredCount > 0) {
      toast({
        variant: interruptedCount > 0 ? 'warning' : 'success',
        title: `Restored ${restoredCount} workspace tab(s)`,
        description:
          interruptedCount > 0
            ? `${interruptedCount} interrupted job(s) require manual restart (remote uploads are never auto-repeated).`
            : 'Workspace layout and eligible configurations restored.',
      });
    }
  };

  const handleLaterRecoveredSession = () => {
    setRecoveryPromptSnoozed(true);
    setRecoverySnoozed(true);
    setRecoverableSession(null);
  };

  const handleDiscardRecoveredSession = async () => {
    setRecoveryPromptSnoozed(false);
    setRecoverableSession(null);
    await sessionRecoveryManager.clearSnapshot();
    toast({ variant: 'info', title: 'Started fresh; previous snapshot cleared' });
  };

  const handleOpenTool = (slug: string, mode: WorkspaceOpenMode) => {
    const effectiveMode: WorkspaceOpenMode =
      mode === 'split-pane' && !isDesktopSplitCapable ? 'new-tab' : mode;
    const res = workspaceStore.openTool(slug, effectiveMode);
    if (!res.ok) {
      toast({ variant: 'warning', title: 'Cannot open tool', description: res.message });
    }
  };

  const handleOpenCollection = (slugs: string[]) => {
    const summary = workspaceStore.openCollection(slugs);
    if (summary.opened === 0) {
      toast({
        variant: 'warning',
        title: 'Collection not opened',
        description: 'Tab or heavy media resource limit reached.',
      });
      return;
    }
    if (summary.skippedHeavy > 0 || summary.skippedLimit > 0) {
      toast({
        variant: 'info',
        title: `Opened ${summary.opened} tool(s)`,
        description: `Skipped ${summary.skippedHeavy + summary.skippedLimit} due to workspace memory/tab limits.`,
      });
    } else {
      toast({ variant: 'success', title: `Opened ${summary.opened} collection tool(s)` });
    }
  };

  const handleRequestCloseTab = (tab: WorkspaceTab) => {
    const res = workspaceStore.closeTab(tab.tabId, { forceCancelActiveJobs: false });
    if (!res.ok && res.errorCode === 'ACTIVE_JOB_RUNNING') {
      setConfirmCloseTab(tab);
    }
  };

  // Determine which tabs are visible + which background tabs stay mounted cleanly
  const leftTab = useMemo(
    () => ws.tabs.find(t => t.tabId === ws.leftTabId) ?? ws.tabs[0] ?? null,
    [ws.tabs, ws.leftTabId]
  );
  const rightTab = useMemo(
    () => (ws.layout !== 'single' ? ws.tabs.find(t => t.tabId === ws.rightTabId) ?? null : null),
    [ws.layout, ws.tabs, ws.rightTabId]
  );

  const effectiveDesktopSplit =
    isDesktopSplitCapable && ws.layout !== 'single' && ws.maximizedPane === null;

  const activeMobileTab = useMemo(() => {
    if (ws.activePane === 'right' && rightTab) return rightTab;
    return leftTab;
  }, [ws.activePane, leftTab, rightTab]);

  // Mount policy:
  // 1) Active visible left/right tab(s) always mounted
  // 2) Inactive heavy tab unmounts immediately UNLESS it has active processing jobs running
  // 3) Up to MAX_WARM_LIGHTWEIGHT (6) recently used idle lightweight tabs stay mounted hidden for instant switching
  const mountedTabIds = useMemo(() => {
    const mounted = new Set<string>();
    if (effectiveDesktopSplit) {
      if (leftTab) mounted.add(leftTab.tabId);
      if (rightTab) mounted.add(rightTab.tabId);
    } else if (ws.maximizedPane === 'right' && rightTab) {
      mounted.add(rightTab.tabId);
    } else if (activeMobileTab) {
      mounted.add(activeMobileTab.tabId);
    }

    // Keep any actively running job tab mounted cleanly so worker progress continues uninterrupted
    for (const tab of ws.tabs) {
      const prog = ownerProgressMap[tab.instanceId];
      if (prog && (prog.activeCount > 0 || prog.queuedCount > 0)) {
        mounted.add(tab.tabId);
      }
    }

    // Keep up to maxWarmLightweightMounts most-recently-activated lightweight tabs mounted
    const recentLight = ws.tabs
      .filter(t => !isHeavyTab(t) && !mounted.has(t.tabId))
      .sort((a, b) => b.lastActivatedAt - a.lastActivatedAt)
      .slice(0, DEFAULT_WORKSPACE_PREFERENCES.maxWarmLightweightMounts);
    for (const lt of recentLight) {
      mounted.add(lt.tabId);
    }

    return mounted;
  }, [
    effectiveDesktopSplit,
    leftTab,
    rightTab,
    ws.maximizedPane,
    activeMobileTab,
    ws.tabs,
    ownerProgressMap,
  ]);

  // Pointer drag divider for desktop split mode
  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      if (!resizingRef.current || !splitContainerRef.current) return;
      const rect = splitContainerRef.current.getBoundingClientRect();
      if (ws.layout === 'split-horizontal' && rect.width > 0) {
        workspaceStore.setSplitRatio((e.clientX - rect.left) / rect.width);
      } else if (ws.layout === 'split-vertical' && rect.height > 0) {
        workspaceStore.setSplitRatio((e.clientY - rect.top) / rect.height);
      }
    };
    const onPointerUp = () => {
      resizingRef.current = false;
    };
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };
  }, [ws.layout]);

  const handleDividerKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      e.preventDefault();
      workspaceStore.setSplitRatio(ws.splitRatio - 0.05);
    } else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      e.preventDefault();
      workspaceStore.setSplitRatio(ws.splitRatio + 0.05);
    }
  };

  const renderPaneChrome = (tab: WorkspaceTab, paneSide: WorkspacePaneSide) => {
    const prog = ownerProgressMap[tab.instanceId];
    const isFocusedPane = ws.activePane === paneSide;
    return (
      <div
        className={cn(
          'px-3 py-2 border-b border-n1-border-subtle flex items-center justify-between gap-2 bg-n1-surface-raised/80',
          effectiveDesktopSplit && isFocusedPane && 'border-b-n1-accent'
        )}
      >
        <div className="flex items-center gap-2 min-w-0">
          <ToolIcon name={tab.icon} className="w-4 h-4 text-n1-tools shrink-0" />
          <span className="text-xs font-bold text-n1-text-primary truncate">{tab.title}</span>
          <span className="text-[10px] font-mono text-n1-text-muted shrink-0 hidden sm:inline">
            #{tab.instanceId.slice(-4)}
          </span>
          {prog && (prog.activeCount > 0 || prog.queuedCount > 0) && (
            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-n1-accent-soft text-n1-accent-text border border-n1-accent-border shrink-0">
              {prog.progressPct !== null ? `${prog.progressPct}%` : 'Queued'}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {effectiveDesktopSplit && (
            <>
              <button
                type="button"
                onClick={() => workspaceStore.swapPanes()}
                title="Swap left and right panes"
                className="min-h-[30px] px-2 rounded-md border border-n1-border-subtle bg-n1-surface text-[11px] text-n1-text-secondary hover:text-n1-text-primary focus-ring cursor-pointer"
              >
                Swap
              </button>
              <button
                type="button"
                onClick={() => workspaceStore.toggleMaximizePane(paneSide)}
                title="Expand this pane"
                className="min-h-[30px] px-2 rounded-md border border-n1-border-subtle bg-n1-surface text-[11px] text-n1-text-secondary hover:text-n1-text-primary focus-ring cursor-pointer"
              >
                {ws.maximizedPane === paneSide ? 'Restore Split' : 'Expand'}
              </button>
            </>
          )}
          <Link
            href={`/tools/${tab.slug}`}
            title="Open standalone URL"
            className="min-h-[30px] px-2 rounded-md border border-n1-border-subtle bg-n1-surface text-[11px] text-n1-text-secondary hover:text-n1-text-primary inline-flex items-center focus-ring"
          >
            Standalone ↗
          </Link>
        </div>
      </div>
    );
  };

  const quickStartSlugs = useMemo(() => {
    const merged = [...favorites, ...recentTools, 'json-formatter', 'regex-tester', 'image-converter', 'word-counter'];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const s of merged) {
      if (!seen.has(s) && getRegisteredTool(s)) {
        seen.add(s);
        out.push(s);
      }
      if (out.length >= 6) break;
    }
    return out;
  }, [favorites, recentTools]);

  return (
    <WorkspaceContainer size="full" className="py-4 sm:py-6 space-y-4">
      {/* Top Desktop Workspace Header & Tab Strip */}
      <div className="rounded-2xl border border-n1-border bg-n1-surface shadow-n1-sm overflow-hidden">
        {/* Mobile Active Tool Header + Switcher Trigger (< lg) */}
        <div className="lg:hidden px-3 py-2.5 flex items-center justify-between gap-2 border-b border-n1-border-subtle bg-n1-surface-raised">
          <button
            type="button"
            onClick={() => setMobileSwitcherOpen(true)}
            aria-label="Open workspace tab switcher"
            className="flex-1 min-w-0 min-h-[44px] px-2.5 rounded-xl border border-n1-border bg-n1-surface flex items-center justify-between gap-2 text-left focus-ring cursor-pointer"
          >
            <div className="flex items-center gap-2 min-w-0">
              {activeMobileTab ? (
                <ToolIcon name={activeMobileTab.icon} className="w-4 h-4 text-n1-tools shrink-0" />
              ) : (
                <span className="w-2 h-2 rounded-full bg-n1-accent shrink-0" aria-hidden="true" />
              )}
              <span className="text-xs font-bold text-n1-text-primary truncate">
                {activeMobileTab ? activeMobileTab.title : 'Multi-Tool Workspace'}
              </span>
            </div>
            <span className="text-[11px] font-mono px-2 py-0.5 rounded-md bg-n1-accent-soft text-n1-accent-text border border-n1-accent-border shrink-0">
              Tabs ({ws.tabs.length}) ▾
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setLauncherTarget('new-tab');
              setLauncherOpen(true);
            }}
            aria-label="Open new tool tab"
            className="min-w-[44px] min-h-[44px] rounded-xl bg-n1-accent text-n1-accent-fg text-lg font-bold inline-flex items-center justify-center focus-ring cursor-pointer shrink-0"
          >
            +
          </button>

          {activeMobileTab && (
            <button
              type="button"
              onClick={() => handleRequestCloseTab(activeMobileTab)}
              aria-label={`Close ${activeMobileTab.title}`}
              className="min-w-[44px] min-h-[44px] rounded-xl border border-n1-border bg-n1-surface text-n1-text-secondary hover:text-n1-danger-text inline-flex items-center justify-center focus-ring cursor-pointer shrink-0"
            >
              ✕
            </button>
          )}
        </div>

        {/* Desktop Command & Layout Toolbar */}
        <div className="hidden lg:flex items-center justify-between gap-3 px-4 py-2.5 border-b border-n1-border-subtle bg-n1-surface-recessed/50">
          <div className="flex items-center gap-2">
            <h1 className="text-sm font-bold text-n1-text-primary">Multi-Tool Workspace</h1>
            <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-n1-surface border border-n1-border-subtle text-n1-text-muted">
              {ws.tabs.length} / {ws.preferences.maxTabs} tabs · Heavy {workspaceStore.getHeavyTabCount()} / {ws.preferences.maxHeavyTabs}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            {(
              [
                { id: 'single', label: 'Single' },
                { id: 'split-horizontal', label: 'Split ↔' },
                { id: 'split-vertical', label: 'Split ↕' },
              ] as Array<{ id: WorkspaceLayoutMode; label: string }>
            ).map(mode => (
              <button
                key={mode.id}
                type="button"
                disabled={ws.tabs.length === 0}
                onClick={() => workspaceStore.setLayout(mode.id)}
                className={cn(
                  'min-h-[34px] px-2.5 rounded-lg border text-xs font-medium transition-colors focus-ring cursor-pointer disabled:opacity-40',
                  ws.layout === mode.id
                    ? 'bg-n1-accent-soft border-n1-accent-border text-n1-accent-text font-semibold'
                    : 'bg-n1-surface border-n1-border-subtle text-n1-text-secondary hover:text-n1-text-primary'
                )}
              >
                {mode.label}
              </button>
            ))}

            {ws.closedTabs.length > 0 && (
              <button
                type="button"
                onClick={() => workspaceStore.reopenLastClosedTab()}
                className="min-h-[34px] px-2.5 rounded-lg border border-n1-border-subtle bg-n1-surface text-xs text-n1-text-secondary hover:text-n1-text-primary focus-ring cursor-pointer"
              >
                Reopen Closed
              </button>
            )}

            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                setLauncherTarget('new-tab');
                setLauncherOpen(true);
              }}
            >
              + Open Tool
            </Button>

            {ws.tabs.length > 0 && (
              <button
                type="button"
                onClick={() => setConfirmClearAll(true)}
                className="min-h-[34px] px-2.5 rounded-lg border border-n1-border-subtle bg-n1-surface text-xs text-n1-danger-text hover:bg-n1-danger-soft focus-ring cursor-pointer"
              >
                Clear All
              </button>
            )}

            <Link
              href="/dashboard"
              className="min-h-[34px] px-2.5 rounded-lg border border-n1-border-subtle bg-n1-surface text-xs text-n1-text-secondary hover:text-n1-text-primary inline-flex items-center focus-ring"
            >
              Dashboard
            </Link>
          </div>
        </div>

        {/* Desktop Browser-Like Tab Strip */}
        {ws.tabs.length > 0 && (
          <div
            role="tablist"
            aria-label="Open workspace tool tabs"
            className="hidden lg:flex items-center gap-1.5 px-3 py-2 overflow-x-auto bg-n1-surface border-b border-n1-border-subtle"
          >
            {ws.tabs.map((tab, index) => {
              const isLeft = leftTab?.tabId === tab.tabId;
              const isRight = effectiveDesktopSplit && rightTab?.tabId === tab.tabId;
              const isActive = isLeft || isRight;
              const prog = ownerProgressMap[tab.instanceId];

              return (
                <div
                  key={tab.tabId}
                  className={cn(
                    'group inline-flex items-center rounded-xl border transition-colors shrink-0',
                    isActive
                      ? 'bg-n1-accent-soft border-n1-accent-border shadow-n1-sm'
                      : 'bg-n1-surface-raised border-n1-border-subtle hover:border-n1-border-strong'
                  )}
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => workspaceStore.activateTab(tab.tabId)}
                    className="min-h-[38px] pl-3 pr-2 flex items-center gap-2 text-xs font-medium text-n1-text-primary focus-ring rounded-l-xl cursor-pointer"
                  >
                    {tab.pinned && (
                      <span title="Pinned tab" className="text-[11px] text-n1-warning-text">
                        📌
                      </span>
                    )}
                    <ToolIcon name={tab.icon} className="w-3.5 h-3.5 text-n1-tools shrink-0" />
                    <span className="max-w-[140px] truncate">{tab.title}</span>
                    {tab.dirty && (
                      <span
                        title="Session edits preserved"
                        className="w-1.5 h-1.5 rounded-full bg-n1-accent"
                        aria-hidden="true"
                      />
                    )}
                    {prog && (prog.activeCount > 0 || prog.queuedCount > 0) && (
                      <span className="text-[10px] font-mono text-n1-accent-text">
                        {prog.progressPct !== null ? `${prog.progressPct}%` : '…'}
                      </span>
                    )}
                    {effectiveDesktopSplit && (isLeft || isRight) && (
                      <span className="text-[9px] font-mono px-1 rounded bg-n1-surface border border-n1-border-subtle text-n1-text-muted">
                        {isLeft ? 'L' : 'R'}
                      </span>
                    )}
                  </button>

                  {/* Overflow Tab Actions Menu & Close Control */}
                  <div className="relative flex items-center pr-1 gap-0.5">
                    <button
                      type="button"
                      onClick={() =>
                        setOpenTabActionsId(prev => (prev === tab.tabId ? null : tab.tabId))
                      }
                      aria-label={`Actions for ${tab.title}`}
                      aria-expanded={openTabActionsId === tab.tabId}
                      aria-haspopup="menu"
                      title="Tab actions"
                      className="min-w-[28px] min-h-[28px] px-1.5 rounded-lg text-[11px] font-medium text-n1-text-secondary hover:text-n1-text-primary hover:bg-n1-surface-elevated focus-ring cursor-pointer"
                    >
                      ⋯
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setOpenTabActionsId(null);
                        handleRequestCloseTab(tab);
                      }}
                      aria-label={`Close ${tab.title}`}
                      title="Close tab"
                      className="min-w-[28px] min-h-[28px] rounded-lg text-xs text-n1-text-muted hover:text-n1-danger-text hover:bg-n1-danger-soft inline-flex items-center justify-center focus-ring cursor-pointer"
                    >
                      ✕
                    </button>

                    {openTabActionsId === tab.tabId && (
                      <>
                        <div
                          className="fixed inset-0 z-dropdown"
                          onClick={() => setOpenTabActionsId(null)}
                          aria-hidden="true"
                        />
                        <div
                          role="menu"
                          aria-label={`Tab actions for ${tab.title}`}
                          className="absolute right-0 top-full mt-1.5 w-52 rounded-xl border border-n1-border bg-n1-surface-elevated p-1 shadow-lg z-popover text-xs space-y-0.5"
                        >
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setOpenTabActionsId(null);
                              const dup = workspaceStore.duplicateTab(tab.tabId);
                              if (!dup.ok && dup.message) {
                                toast({
                                  variant: 'warning',
                                  title: 'Instance limit',
                                  description: dup.message,
                                });
                              }
                            }}
                            aria-label={
                              getRegisteredTool(tab.slug)?.supportsStateDuplication !== false
                                ? `Duplicate ${tab.title}`
                                : `Open another ${tab.title} instance`
                            }
                            className="w-full min-h-[36px] px-2.5 py-1.5 rounded-lg text-left text-n1-text-primary hover:bg-n1-surface-raised focus-ring cursor-pointer"
                          >
                            {getRegisteredTool(tab.slug)?.supportsStateDuplication !== false
                              ? `Duplicate ${tab.title}`
                              : `Open another ${tab.title} instance`}
                          </button>

                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setOpenTabActionsId(null);
                              workspaceStore.moveTabToPane(tab.tabId, 'right');
                            }}
                            aria-label={`Move ${tab.title} to split right pane`}
                            className="w-full min-h-[36px] px-2.5 py-1.5 rounded-lg text-left text-n1-text-primary hover:bg-n1-surface-raised focus-ring cursor-pointer"
                          >
                            Move to split right pane
                          </button>

                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setOpenTabActionsId(null);
                              workspaceStore.togglePinTab(tab.tabId);
                            }}
                            aria-label={tab.pinned ? `Unpin ${tab.title}` : `Pin ${tab.title}`}
                            className="w-full min-h-[36px] px-2.5 py-1.5 rounded-lg text-left text-n1-text-primary hover:bg-n1-surface-raised focus-ring cursor-pointer"
                          >
                            {tab.pinned ? 'Unpin tab' : 'Pin tab'}
                          </button>

                          <div className="my-0.5 border-t border-n1-border-subtle" />

                          <button
                            type="button"
                            role="menuitem"
                            disabled={index === 0}
                            onClick={() => {
                              setOpenTabActionsId(null);
                              workspaceStore.reorderTab(tab.tabId, 'left');
                            }}
                            aria-label={`Move ${tab.title} left`}
                            className="w-full min-h-[36px] px-2.5 py-1.5 rounded-lg text-left text-n1-text-secondary hover:bg-n1-surface-raised disabled:opacity-40 focus-ring cursor-pointer"
                          >
                            Move tab left
                          </button>

                          <button
                            type="button"
                            role="menuitem"
                            disabled={index === ws.tabs.length - 1}
                            onClick={() => {
                              setOpenTabActionsId(null);
                              workspaceStore.reorderTab(tab.tabId, 'right');
                            }}
                            aria-label={`Move ${tab.title} right`}
                            className="w-full min-h-[36px] px-2.5 py-1.5 rounded-lg text-left text-n1-text-secondary hover:bg-n1-surface-raised disabled:opacity-40 focus-ring cursor-pointer"
                          >
                            Move tab right
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Confirmation Prompts */}
      {confirmCloseTab && (() => {
        const detachInfo = workspaceStore.getTabJobDetachability(confirmCloseTab.instanceId);
        return (
          <div
            role="alertdialog"
            aria-label="Active job confirmation"
            className="p-4 rounded-2xl border border-n1-warning-border bg-n1-warning-soft/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="text-xs text-n1-text-primary">
              <strong className="font-bold">{confirmCloseTab.title}</strong> still has active background processing jobs. Choose whether to continue in N1 Activity or cancel them cleanly.
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Button variant="secondary" size="sm" onClick={() => setConfirmCloseTab(null)}>
                Keep Open
              </Button>
              {detachInfo.allDetachable && (
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => {
                    workspaceStore.closeTab(confirmCloseTab.tabId, { detachActiveJobs: true });
                    setConfirmCloseTab(null);
                    toast({
                      variant: 'info',
                      title: 'Continuing in N1 Activity',
                      description: 'Tab closed cleanly; retrieve output inside N1 Activity.',
                    });
                  }}
                >
                  Continue in Background &amp; Close
                </Button>
              )}
              <Button
                variant="danger"
                size="sm"
                onClick={() => {
                  workspaceStore.closeTab(confirmCloseTab.tabId, { forceCancelActiveJobs: true });
                  setConfirmCloseTab(null);
                }}
              >
                Cancel Jobs &amp; Close
              </Button>
            </div>
          </div>
        );
      })()}

      {confirmClearAll && (
        <div
          role="alertdialog"
          aria-label="Confirm clearing workspace"
          className="p-4 rounded-2xl border border-n1-danger-border bg-n1-danger-soft/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="text-xs text-n1-text-primary">
            Close all <strong>{ws.tabs.length}</strong> workspace tabs and release temporary session state?
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button variant="secondary" size="sm" onClick={() => setConfirmClearAll(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                workspaceStore.clearWorkspace(true);
                setConfirmClearAll(false);
              }}
            >
              Clear Workspace
            </Button>
          </div>
        </div>
      )}

      {/* Workspace Body: Empty Starter vs Single/Split Panes + Preserved Warm/Running Hidden Layers */}
      {ws.tabs.length === 0 ? (
        <div className="space-y-4">
          {recoverableSession && (
            <div
              data-testid="workspace-recovery-card"
              className="p-5 rounded-2xl border border-n1-accent-border bg-n1-accent-soft/60 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div className="space-y-1">
                <div className="text-sm font-bold text-n1-text-primary">
                  Recoverable session from{' '}
                  {new Date(recoverableSession.snapshot.savedAt).toLocaleString()}
                </div>
                <p className="text-xs text-n1-text-secondary">
                  {recoverableSession.snapshot.workspace.tabs.length} saved tool tab(s)
                  {recoverableSession.snapshot.includesPrivateDrafts
                    ? ' (with opted-in non-secret drafts)'
                    : ' (layout only; opt into draft persistence in Privacy Center)'}
                  .
                  {recoverableSession.missingAssets.length > 0 && (
                    <span className="text-n1-warning-text">
                      {' '}
                      {recoverableSession.missingAssets.length} temporary local file(s) need re-selection.
                    </span>
                  )}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <Button
                  variant="primary"
                  size="sm"
                  onClick={handleRestoreRecoveredSession}
                  data-testid="workspace-restore-session-btn"
                >
                  Restore Session
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={handleLaterRecoveredSession}
                  data-testid="workspace-later-session-btn"
                >
                  Later
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => void handleDiscardRecoveredSession()}
                  data-testid="workspace-start-fresh-btn"
                >
                  Discard saved session
                </Button>
              </div>
            </div>
          )}

          <div className="p-6 sm:p-10 rounded-2xl border border-n1-border bg-n1-surface space-y-6">
          <div className="max-w-2xl space-y-2">
            <span className="text-[11px] font-mono uppercase tracking-wider text-n1-accent-text">
              Session Multi-Tool Environment
            </span>
            <h2 className="text-xl sm:text-2xl font-bold text-n1-text-primary">
              Launch multiple utilities without losing session state
            </h2>
            <p className="text-sm text-n1-text-secondary">
              Open independent instances of developer formatters, regex testers, PDF builders, or batch image converters side by side cleanly on desktop or via rapid mobile tab switching. All inputs remain strictly in session memory unless exported.
            </p>
            <div className="flex flex-wrap gap-2.5 pt-2">
              <Button
                variant="primary"
                onClick={() => {
                  setLauncherTarget('new-tab');
                  setLauncherOpen(true);
                }}
              >
                + Open First Tool
              </Button>
              <Button
                variant="secondary"
                onClick={() => window.dispatchEvent(new CustomEvent('n1:open-command-palette'))}
              >
                Search Command Center ({shortcutKeycap})
              </Button>
              <Link href="/dashboard">
                <Button variant="secondary">Open Personal Dashboard</Button>
              </Link>
              <Link href="/inspect">
                <Button variant="secondary">Inspect Files (N1 Lens)</Button>
              </Link>
            </div>
          </div>

          <div className="space-y-2.5">
            <div className="text-xs font-mono uppercase tracking-wider text-n1-text-muted">
              Quick Start Utilities
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {quickStartSlugs.map(slug => {
                const tool = getRegisteredTool(slug)!;
                return (
                  <button
                    key={slug}
                    type="button"
                    onClick={() => handleOpenTool(slug, 'new-tab')}
                    className="p-3.5 rounded-xl border border-n1-border bg-n1-surface-raised hover:border-n1-accent-border text-left flex items-center gap-3 transition-colors focus-ring cursor-pointer"
                  >
                    <div className="w-9 h-9 rounded-lg bg-n1-tools-soft border border-n1-tools-border text-n1-tools flex items-center justify-center shrink-0">
                      <ToolIcon name={tool.icon} className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-n1-text-primary truncate">
                        {tool.title}
                      </div>
                      <div className="text-[11px] text-n1-text-muted truncate">
                        {tool.shortDescription}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {collections.length > 0 && (
            <div className="space-y-2.5">
              <div className="text-xs font-mono uppercase tracking-wider text-n1-text-muted">
                Launch Personal Collections
              </div>
              <div className="flex flex-wrap gap-2">
                {collections.map(col => (
                  <button
                    key={col.id}
                    type="button"
                    onClick={() => handleOpenCollection(col.toolSlugs)}
                    className="min-h-[40px] px-3.5 py-2 rounded-xl border border-n1-border bg-n1-surface-raised hover:border-n1-accent-border text-xs font-semibold text-n1-text-primary focus-ring cursor-pointer"
                  >
                    {col.name} ({col.toolSlugs.length})
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
        </div>
      ) : (
        <div
          ref={splitContainerRef}
          className={cn(
            'relative flex gap-0 min-h-[540px]',
            effectiveDesktopSplit && ws.layout === 'split-horizontal'
              ? 'flex-row items-stretch'
              : effectiveDesktopSplit && ws.layout === 'split-vertical'
                ? 'flex-col items-stretch'
                : 'flex-col'
          )}
        >
          {/* Visible Pane(s) + Clean Warm/Active Background Host */}
          {(() => {
            const visiblePrimary = effectiveDesktopSplit
              ? leftTab
              : ws.maximizedPane === 'right' && rightTab
                ? rightTab
                : activeMobileTab;
            const visibleSecondary = effectiveDesktopSplit ? rightTab : null;

            const renderMountedInstance = (tab: WorkspaceTab, visibleInPane?: WorkspacePaneSide) => {
              const hiddenBg = !visibleInPane;
              return (
                <section
                  key={tab.instanceId}
                  aria-hidden={hiddenBg ? 'true' : undefined}
                  onClick={() => {
                    if (visibleInPane) workspaceStore.setActivePane(visibleInPane);
                  }}
                  style={
                    effectiveDesktopSplit && visibleInPane === 'left'
                      ? { flexBasis: `${ws.splitRatio * 100}%` }
                      : effectiveDesktopSplit && visibleInPane === 'right'
                        ? { flexBasis: `${(1 - ws.splitRatio) * 100}%` }
                        : undefined
                  }
                  className={cn(
                    hiddenBg
                      ? 'hidden'
                      : 'min-w-0 min-h-[480px] rounded-2xl border bg-n1-surface shadow-n1-sm overflow-hidden flex flex-col flex-1',
                    !hiddenBg && effectiveDesktopSplit && ws.activePane === visibleInPane
                      ? 'border-n1-accent-border'
                      : 'border-n1-border'
                  )}
                >
                  {!hiddenBg && visibleInPane && renderPaneChrome(tab, visibleInPane)}
                  <div className="p-4 sm:p-5 flex-1 min-w-0 overflow-x-clip">
                    <WorkspaceInstanceProvider
                      instanceId={tab.instanceId}
                      slug={tab.slug}
                      isNarrowPane={effectiveDesktopSplit && ws.layout === 'split-horizontal'}
                    >
                      <ToolRunner slug={tab.slug} />
                    </WorkspaceInstanceProvider>
                  </div>
                </section>
              );
            };

            return (
              <>
                {visiblePrimary && renderMountedInstance(visiblePrimary, effectiveDesktopSplit ? 'left' : 'left')}

                {effectiveDesktopSplit && (
                  <div
                    role="separator"
                    aria-orientation={ws.layout === 'split-horizontal' ? 'vertical' : 'horizontal'}
                    aria-label="Resize workspace split panes"
                    aria-valuemin={28}
                    aria-valuemax={72}
                    aria-valuenow={Math.round(ws.splitRatio * 100)}
                    tabIndex={0}
                    onKeyDown={handleDividerKeyDown}
                    onPointerDown={() => {
                      resizingRef.current = true;
                    }}
                    className={cn(
                      'shrink-0 flex items-center justify-center bg-transparent hover:bg-n1-accent-soft transition-colors focus-ring select-none',
                      ws.layout === 'split-horizontal'
                        ? 'w-3 cursor-col-resize my-2'
                        : 'h-3 cursor-row-resize mx-2'
                    )}
                  >
                    <span
                      className={cn(
                        'rounded-full bg-n1-border-strong',
                        ws.layout === 'split-horizontal' ? 'w-1 h-10' : 'h-1 w-10'
                      )}
                      aria-hidden="true"
                    />
                  </div>
                )}

                {effectiveDesktopSplit &&
                  (visibleSecondary ? (
                    renderMountedInstance(visibleSecondary, 'right')
                  ) : (
                    <section
                      style={{ flexBasis: `${(1 - ws.splitRatio) * 100}%` }}
                      className="min-w-0 min-h-[480px] rounded-2xl border border-dashed border-n1-border-strong bg-n1-surface-recessed/50 p-6 flex flex-col items-center justify-center text-center gap-3 flex-1"
                    >
                      <p className="text-sm font-semibold text-n1-text-primary">
                        Right Split Pane Empty
                      </p>
                      <p className="text-xs text-n1-text-muted max-w-xs">
                        Pick a tool to inspect side by side or switch an existing tab into this pane.
                      </p>
                      <div className="flex flex-wrap justify-center gap-2">
                        <Button
                          variant="primary"
                          size="sm"
                          onClick={() => {
                            setLauncherTarget('split-pane');
                            setLauncherOpen(true);
                          }}
                        >
                          + Open Tool in Split Pane
                        </Button>
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => workspaceStore.closePane('right')}
                        >
                          Close Split Pane
                        </Button>
                      </div>
                    </section>
                  ))}

                {/* Hidden warm lightweight / active-job instances */}
                {ws.tabs
                  .filter(
                    t =>
                      mountedTabIds.has(t.tabId) &&
                      t.tabId !== visiblePrimary?.tabId &&
                      t.tabId !== visibleSecondary?.tabId
                  )
                  .map(t => renderMountedInstance(t, undefined))}
              </>
            );
          })()}
        </div>
      )}

      {/* Mobile Tab Switcher Bottom Sheet (< lg) */}
      {mobileSwitcherOpen && (
        <div
          className="fixed inset-0 z-modal lg:hidden flex items-end bg-[var(--n1-backdrop)] backdrop-blur-xs"
          onClick={() => setMobileSwitcherOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Mobile workspace tabs"
          data-testid="mobile-workspace-switcher"
        >
          <div
            className="w-full rounded-t-2xl bg-n1-surface-raised border-t border-n1-border max-h-[82dvh] flex flex-col pb-[env(safe-area-inset-bottom,0px)]"
            onClick={e => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-n1-border-subtle flex items-center justify-between">
              <span className="text-sm font-bold text-n1-text-primary">
                Open Tabs ({ws.tabs.length})
              </span>
              <button
                type="button"
                onClick={() => setMobileSwitcherOpen(false)}
                className="min-w-[40px] min-h-[40px] rounded-lg border border-n1-border-subtle text-n1-text-secondary inline-flex items-center justify-center focus-ring"
              >
                ✕
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-2">
              {ws.tabs.map(tab => {
                const isActive = activeMobileTab?.tabId === tab.tabId;
                const prog = ownerProgressMap[tab.instanceId];
                return (
                  <div
                    key={tab.tabId}
                    className={cn(
                      'p-2.5 rounded-xl border flex items-center justify-between gap-2',
                      isActive
                        ? 'bg-n1-accent-soft border-n1-accent-border'
                        : 'bg-n1-surface border-n1-border-subtle'
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        workspaceStore.activateTab(tab.tabId, 'left');
                        setMobileSwitcherOpen(false);
                      }}
                      className="flex-1 min-w-0 min-h-[44px] flex items-center gap-2.5 text-left focus-ring"
                    >
                      <ToolIcon name={tab.icon} className="w-4 h-4 text-n1-tools shrink-0" />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-n1-text-primary truncate">
                          {tab.pinned ? '📌 ' : ''}
                          {tab.title}
                        </div>
                        <div className="text-[11px] text-n1-text-muted">
                          {prog && (prog.activeCount > 0 || prog.queuedCount > 0)
                            ? `Running ${prog.progressPct ?? 0}%`
                            : tab.dirty
                              ? 'Session state preserved'
                              : 'Ready'}
                        </div>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => workspaceStore.togglePinTab(tab.tabId)}
                      aria-label={tab.pinned ? 'Unpin tab' : 'Pin tab'}
                      className="min-w-[40px] min-h-[40px] rounded-lg border border-n1-border-subtle text-xs text-n1-text-secondary"
                    >
                      {tab.pinned ? '★' : '☆'}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        const dup = workspaceStore.duplicateTab(tab.tabId);
                        if (!dup.ok && dup.message) {
                          toast({ variant: 'warning', title: 'Instance limit', description: dup.message });
                        }
                      }}
                      aria-label={
                        getRegisteredTool(tab.slug)?.supportsStateDuplication !== false
                          ? `Duplicate ${tab.title}`
                          : `Open another ${tab.title} instance`
                      }
                      className="min-w-[40px] min-h-[40px] rounded-lg border border-n1-border-subtle text-xs text-n1-accent-text"
                    >
                      {getRegisteredTool(tab.slug)?.supportsStateDuplication !== false ? '⧉' : '+'}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        handleRequestCloseTab(tab);
                        if (ws.tabs.length <= 1) setMobileSwitcherOpen(false);
                      }}
                      aria-label={`Close ${tab.title}`}
                      className="min-w-[40px] min-h-[40px] rounded-lg border border-n1-border-subtle text-xs text-n1-danger-text"
                    >
                      ✕
                    </button>
                  </div>
                );
              })}

              <div className="pt-2 grid grid-cols-2 gap-2">
                <Button
                  variant="primary"
                  onClick={() => {
                    setMobileSwitcherOpen(false);
                    setLauncherTarget('new-tab');
                    setLauncherOpen(true);
                  }}
                >
                  + Add Tool
                </Button>
                <Link href="/tools" className="w-full">
                  <Button variant="secondary" className="w-full">
                    Browse Catalog
                  </Button>
                </Link>
              </div>
            </div>
          </div>
        </div>
      )}

      <WorkspaceToolLauncherModal
        open={launcherOpen}
        defaultTarget={launcherTarget}
        onClose={() => setLauncherOpen(false)}
        onSelectTool={handleOpenTool}
        onOpenCollection={handleOpenCollection}
      />
    </WorkspaceContainer>
  );
}
