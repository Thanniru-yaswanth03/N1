'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useTheme } from '../theme-provider';
import { useGraphicsQuality } from '../../hooks/useGraphicsQuality';
import { useToast } from '../../hooks/use-toast';
import { useShell } from '../shell/ShellProvider';
import { getStoredAdminToken } from '../../lib/admin-client';
import { processingEngine } from '../../lib/processing/engine';
import {
  clearRecentTools,
  recordRecentCommand,
  recordRecentTool,
  useActivityPreferences,
} from '../../lib/preferences/activity-store';
import { resetDashboardPreferences } from '../../lib/preferences/dashboard-store';
import { workspaceStore, useWorkspaceState } from '../../lib/workspace/workspace-store';
import { clipboardStore, openClipboardDrawer } from '../../lib/clipboard/clipboard-store';
import { openActivityDrawer } from '../../lib/activity/activity-manager';
import { TERMINAL_JOB_STATES } from '../../lib/processing/types';
import { commandRegistry } from '../../lib/commands/registry';
import { rankCommands } from '../../lib/commands/search';
import type {
  CommandCategory,
  CommandContext,
  CommandDefinition,
  CommandExecutionTarget,
  CommandHandlers,
  CommandResult,
  RankedCommandResult,
} from '../../lib/commands/types';
import { useOfflinePwaState } from '../../lib/pwa/offline-manager';
import { cn } from '../../lib/utils';

type CategoryFilter = 'all' | 'tool' | 'workspace' | 'dashboard' | 'pillar' | 'appearance' | 'settings';

const CATEGORY_PILLS: Array<{ id: CategoryFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'tool', label: 'Tools' },
  { id: 'workspace', label: 'Workspace' },
  { id: 'dashboard', label: 'Dashboard' },
  { id: 'pillar', label: 'Pillars' },
  { id: 'appearance', label: 'Theme & 3D' },
  { id: 'settings', label: 'Settings' },
];

function CategoryIcon({ category }: { category: CommandCategory }) {
  switch (category) {
    case 'tool':
      return (
        <svg className="w-4 h-4 text-n1-tools shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4" />
        </svg>
      );
    case 'workspace':
      return (
        <svg className="w-4 h-4 text-n1-accent-text shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 5a1 1 0 011-1h14a1 1 0 011 1v14a1 1 0 01-1 1H5a1 1 0 01-1-1V5zm8 0v15" />
        </svg>
      );
    case 'dashboard':
      return (
        <svg className="w-4 h-4 text-n1-board shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 5a1 1 0 011-1h4a1 1 0 011 1v5a1 1 0 01-1 1H5a1 1 0 01-1-1V5zm10 0a1 1 0 011-1h4a1 1 0 011 1v3a1 1 0 01-1 1h-4a1 1 0 01-1-1V5zM4 15a1 1 0 011-1h4a1 1 0 011 1v4a1 1 0 01-1 1H5a1 1 0 01-1-1v-4zm10-3a1 1 0 011-1h4a1 1 0 011 1v7a1 1 0 01-1 1h-4a1 1 0 01-1-1v-7z" />
        </svg>
      );
    case 'appearance':
    case 'graphics':
      return (
        <svg className="w-4 h-4 text-n1-warning-text shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 3v1m0 16v1m9-9h-1M4 9h-1m15.364 6.364l-.707-.707M6.343 6.343l-.707-.707m12.728 0l-.707.707M6.343 17.657l-.707.707M16 12a4 4 0 11-8 0 4 4 0 018 0z" />
        </svg>
      );
    case 'admin':
      return (
        <svg className="w-4 h-4 text-n1-danger-text shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
        </svg>
      );
    case 'settings':
      return (
        <svg className="w-4 h-4 text-n1-text-secondary shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
        </svg>
      );
    default:
      return (
        <svg className="w-4 h-4 text-n1-drop shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zm10 0a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zm10 0a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z" />
        </svg>
      );
  }
}

export function CommandCenterDialog({
  onClose,
}: {
  onClose: () => void;
}) {
  const router = useRouter();
  const pathname = usePathname() || '/';
  const { resolvedTheme, setTheme, toggleTheme } = useTheme();
  const {
    preference: graphicsMode,
    effectiveLevel: effectiveTier,
    setPreference: setGraphicsMode,
  } = useGraphicsQuality();
  const { mode: shellMode } = useShell();
  const { toast } = useToast();
  const pwa = useOfflinePwaState();
  const activity = useActivityPreferences();
  const wsState = useWorkspaceState();

  const [query, setQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [pendingConfirm, setPendingConfirm] = useState<{
    command: CommandDefinition;
    target: CommandExecutionTarget;
  } | null>(null);
  const [hasAdminSession, setHasAdminSession] = useState(false);

  const inputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    setHasAdminSession(Boolean(getStoredAdminToken()));
  }, []);

  // Capture focus on open, focus search input immediately, lock background scroll, and restore focus cleanly on close
  useEffect(() => {
    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const t = window.setTimeout(() => inputRef.current?.focus(), 20);
    return () => {
      window.clearTimeout(t);
      document.body.style.overflow = prevOverflow;
      previousFocusRef.current?.focus();
    };
  }, []);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query, categoryFilter]);

  // Keep focus trapped cleanly inside Command Center dialog
  useEffect(() => {
    const handleFocusTrap = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (pendingConfirm) {
          setPendingConfirm(null);
        } else {
          onClose();
        }
        return;
      }
      if (e.key !== 'Tab' || !dialogRef.current) return;
      const focusable = Array.from(
        dialogRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )
      ).filter(el => el.offsetParent !== null);
      if (focusable.length === 0) return;
      const first = focusable[0]!;
      const last = focusable[focusable.length - 1]!;
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', handleFocusTrap);
    return () => window.removeEventListener('keydown', handleFocusTrap);
  }, [onClose, pendingConfirm]);

  const ctx = useMemo<CommandContext>(
    () => ({
      pathname,
      shellMode,
      resolvedTheme,
      graphicsMode,
      effectiveGraphicsTier: effectiveTier,
      hasAdminSession,
      openWorkspaceTabs: wsState.tabs.length,
      favoriteSlugs: activity.favorites,
      recentSlugs: activity.recentTools,
      recentCommandIds: activity.recentCommands,
      lowMemoryMode: processingEngine.getPreferences().lowMemoryMode,
      isOnline: pwa.isOnline,
    }),
    [
      pathname,
      shellMode,
      resolvedTheme,
      graphicsMode,
      effectiveTier,
      hasAdminSession,
      wsState.tabs.length,
      activity,
      pwa.isOnline,
    ]
  );

  const rankedResults = useMemo(() => {
    const clean = query.trim();
    const all = commandRegistry.getAll();
    const filteredByCat =
      categoryFilter === 'all'
        ? all
        : all.filter(cmd => {
            if (categoryFilter === 'appearance') {
              return cmd.category === 'appearance' || cmd.category === 'graphics';
            }
            if (categoryFilter === 'settings') {
              return cmd.category === 'settings' || cmd.category === 'admin' || cmd.category === 'navigation';
            }
            return cmd.category === categoryFilter;
          });

    const ranked = rankCommands(filteredByCat, clean, ctx);

    // Optional live 6-char Drop code quick jump
    if (/^[a-zA-Z0-9]{6}$/.test(clean) && (categoryFilter === 'all' || categoryFilter === 'pillar')) {
      const code = clean.toUpperCase();
      const dropCmd: RankedCommandResult = {
        command: {
          id: `drop-code:${code}`,
          title: `Open Drop: ${code}`,
          description: `Jump directly to drop recipient page /d/${code}`,
          category: 'pillar',
          aliases: [code],
          keywords: ['drop', 'code'],
          href: `/d/${code}`,
          isNetworkDependent: true,
          execute(_c, handlers) {
            handlers.navigate(`/d/${code}`);
            return { ok: true, navigatedTo: `/d/${code}` };
          },
        },
        availability: 'available',
        score: 999,
        isFavorite: false,
        isRecent: false,
      };
      return [dropCmd, ...ranked];
    }

    return ranked;
  }, [query, categoryFilter, ctx]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [rankedResults.length, categoryFilter, query]);

  const handlers = useMemo<CommandHandlers>(
    () => ({
      navigate: href => {
        router.push(href);
      },
      openToolInWorkspace: (slug, target): CommandResult => {
        const res = workspaceStore.openTool(slug, target);
        if (!res.ok) {
          toast({ variant: 'warning', title: 'Workspace limit', description: res.message });
          return {
            ok: false,
            error: { code: 'EXECUTION_FAILED', message: res.message || 'Could not open tool' },
          };
        }
        if (!pathname.startsWith('/workspace')) {
          router.push('/workspace');
        }
        toast({
          variant: 'success',
          title:
            target === 'split-pane'
              ? `Opened ${res.tab?.title} in split pane`
              : `Opened ${res.tab?.title} in workspace tab`,
        });
        return { ok: true, navigatedTo: '/workspace' };
      },
      setWorkspaceLayout: (layout): CommandResult => {
        if (workspaceStore.getSnapshot().tabs.length === 0) {
          workspaceStore.openTool('json-formatter', 'new-tab');
          workspaceStore.openTool('word-counter', 'split-pane');
        }
        workspaceStore.setLayout(layout);
        if (!pathname.startsWith('/workspace')) {
          router.push('/workspace');
        }
        return { ok: true, message: `Workspace layout updated` };
      },
      reopenClosedTab: (): CommandResult => {
        const res = workspaceStore.reopenLastClosedTab();
        if (!res.ok) {
          toast({ variant: 'info', title: 'Nothing to restore', description: res.message });
          return {
            ok: false,
            error: { code: 'EXECUTION_FAILED', message: res.message || 'Nothing to restore' },
          };
        }
        if (!pathname.startsWith('/workspace')) {
          router.push('/workspace');
        }
        toast({ variant: 'success', title: `Restored ${res.tab?.title}` });
        return { ok: true };
      },
      clearWorkspaceTabs: (): CommandResult => {
        workspaceStore.clearWorkspace(true);
        toast({ variant: 'info', title: 'Workspace tabs cleared' });
        return { ok: true, message: 'Workspace cleared' };
      },
      resetDashboard: (): CommandResult => {
        resetDashboardPreferences();
        toast({ variant: 'success', title: 'Dashboard reset to defaults' });
        return { ok: true, message: 'Dashboard reset' };
      },
      setTheme: t => {
        setTheme(t);
        toast({ variant: 'info', title: `Theme set to ${t}` });
      },
      toggleTheme: () => toggleTheme(),
      setGraphicsMode: m => {
        setGraphicsMode(m);
        toast({ variant: 'info', title: `Graphics preset set to ${m}` });
      },
      toggleLowMemoryMode: () => {
        const cur = processingEngine.getPreferences().lowMemoryMode;
        const updated = processingEngine.setPreferences({ lowMemoryMode: !cur });
        toast({
          variant: 'info',
          title: updated.lowMemoryMode ? 'Low-Memory Mode enabled' : 'Low-Memory Mode disabled',
        });
        return updated.lowMemoryMode;
      },
      clearRecentHistory: () => {
        clearRecentTools();
        toast({ variant: 'info', title: 'Cleared recent local activity' });
      },
      clearTemporaryAssets: async () => {
        const cleared = await processingEngine.clearInactiveTemporaryAssets();
        toast({
          variant: 'success',
          title: `Cleared ${cleared} inactive temporary file(s)`,
        });
        return cleared;
      },
      openClipboard: () => openClipboardDrawer(),
      pasteToClipboard: async (): Promise<CommandResult> => {
        const res = await clipboardStore.importFromSystemClipboard();
        if (!res.ok) {
          openClipboardDrawer();
          toast({
            variant: 'warning',
            title: 'Manual paste required',
            description: res.message,
          });
          return {
            ok: false,
            error: { code: 'EXECUTION_FAILED', message: res.message },
          };
        }
        toast({ variant: 'success', title: `Imported ${res.addedCount} item(s) to N1 Clipboard` });
        return { ok: true };
      },
      clearClipboard: () => {
        const count = clipboardStore.clearAll();
        toast({ variant: 'info', title: `Cleared ${count} N1 Clipboard item(s)` });
        return count;
      },
      openActivity: (filter = 'all') => openActivityDrawer(filter),
      cancelAllActiveJobs: () => {
        const jobs = processingEngine.jobStore.getAllJobs().filter(j => !TERMINAL_JOB_STATES.has(j.state));
        let cancelled = 0;
        for (const j of jobs) {
          if (processingEngine.cancelJob(j.id, 'Cancelled from Command Center')) {
            cancelled += 1;
          }
        }
        toast({ variant: 'warning', title: `Cancelled ${cancelled} processing job(s)` });
        return cancelled;
      },
    }),
    [router, pathname, toast, setTheme, toggleTheme, setGraphicsMode]
  );

  const runCommand = useCallback(
    async (
      entry: RankedCommandResult,
      target: CommandExecutionTarget = 'default',
      confirmed = false
    ) => {
      if (entry.availability !== 'available') {
        toast({
          variant: 'warning',
          title: 'Command unavailable',
          description: entry.unavailableReason || 'Action unavailable in current context.',
        });
        return;
      }

      if (entry.command.requiresConfirmation && !confirmed) {
        setPendingConfirm({ command: entry.command, target });
        return;
      }

      setPendingConfirm(null);
      onClose();
      recordRecentCommand(entry.command.id);
      if (entry.command.toolSlug && target === 'standalone') {
        recordRecentTool(entry.command.toolSlug);
      }

      const result = await entry.command.execute(ctx, handlers, target);
      if (!result.ok && result.error) {
        toast({ variant: 'warning', title: 'Command error', description: result.error.message });
      }
    },
    [ctx, handlers, onClose, toast]
  );

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (pendingConfirm) {
      if (e.key === 'Enter') {
        e.preventDefault();
        const found = rankedResults.find(r => r.command.id === pendingConfirm.command.id);
        if (found) void runCommand(found, pendingConfirm.target, true);
      }
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex(prev => (prev + 1) % Math.max(1, rankedResults.length));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex(prev => (prev - 1 + Math.max(1, rankedResults.length)) % Math.max(1, rankedResults.length));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const item = rankedResults[selectedIndex];
      if (!item) return;
      const target: CommandExecutionTarget =
        item.command.supportsWorkspaceTargets && (e.metaKey || e.ctrlKey)
          ? 'new-tab'
          : item.command.supportsWorkspaceTargets && e.shiftKey
            ? 'split-pane'
            : 'default';
      void runCommand(item, target);
    }
  };

  const activeItem = rankedResults[selectedIndex];

  return (
    <div
      className="fixed inset-0 z-[1200] flex items-end sm:items-start justify-center pt-0 sm:pt-16 px-0 sm:px-4 bg-[var(--n1-backdrop)] backdrop-blur-xs"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Global Command Palette"
      data-testid="n1-command-center"
    >
      <div
        ref={dialogRef}
        className="w-full sm:max-w-2xl rounded-t-2xl sm:rounded-xl bg-n1-surface-raised border border-n1-border shadow-lg overflow-hidden flex flex-col max-h-[88dvh] sm:max-h-[78dvh] pb-[env(safe-area-inset-bottom,0px)]"
        onClick={e => e.stopPropagation()}
      >
        {/* Top Search Bar */}
        <div className="shrink-0 flex items-center px-4 py-3 border-b border-n1-border-subtle bg-n1-surface gap-2">
          <svg
            className="w-5 h-5 text-n1-accent-text shrink-0"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            aria-hidden="true"
          >
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
          </svg>
          <input
            ref={inputRef}
            type="text"
            role="combobox"
            aria-expanded="true"
            aria-controls="n1-command-listbox"
            aria-activedescendant={activeItem ? `cmd-opt-${activeItem.command.id}` : undefined}
            aria-label="Search commands, tools, settings, or 6-character Drop code"
            value={query}
            onChange={e => setQuery(e.target.value)}
            onKeyDown={handleInputKeyDown}
            placeholder="Search tools, actions, themes, or 6-char Drop code..."
            className="w-full min-h-[40px] bg-transparent text-base sm:text-sm text-n1-text-primary placeholder:text-n1-text-muted focus:outline-none"
            autoComplete="off"
            spellCheck="false"
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                inputRef.current?.focus();
              }}
              className="min-h-[36px] px-2.5 text-xs font-medium text-n1-text-secondary hover:text-n1-text-primary rounded-lg hover:bg-n1-surface-raised focus-ring cursor-pointer"
            >
              Clear
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Command Center"
            className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-lg text-xs font-mono text-n1-text-muted hover:text-n1-text-primary bg-n1-surface-recessed border border-n1-border-subtle focus-ring cursor-pointer shrink-0"
          >
            <span className="hidden sm:inline">ESC</span>
            <span className="sm:hidden" aria-hidden="true">✕</span>
          </button>
        </div>

        {/* Category Filter Strip (locked height so results scroll cleanly below without squishing tabs) */}
        <div
          data-testid="command-center-filter-strip"
          className="shrink-0 min-h-[56px] flex items-center gap-2 px-3 py-2 border-b border-n1-border-subtle bg-n1-surface-recessed/60 overflow-x-auto overflow-y-hidden"
          role="tablist"
          aria-label="Filter commands by category"
        >
          {CATEGORY_PILLS.map(cat => {
            const active = categoryFilter === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setCategoryFilter(cat.id)}
                className={cn(
                  'shrink-0 min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors focus-ring cursor-pointer inline-flex items-center',
                  active
                    ? 'bg-n1-accent-soft text-n1-accent-text border border-n1-accent-border font-semibold'
                    : 'text-n1-text-secondary hover:text-n1-text-primary border border-transparent hover:bg-n1-surface'
                )}
              >
                {cat.label}
              </button>
            );
          })}
        </div>

        {/* Inline Confirmation Prompt for Destructive Actions */}
        {pendingConfirm && (
          <div
            role="alertdialog"
            aria-label="Confirm destructive action"
            className="shrink-0 mx-3 mt-2 p-3 rounded-xl border border-n1-warning-border bg-n1-warning-soft/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="text-xs text-n1-text-primary">
              <div className="font-semibold">{pendingConfirm.command.title}</div>
              <div className="text-n1-text-secondary mt-0.5">
                {pendingConfirm.command.confirmationPrompt || 'Are you sure you want to proceed?'}
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setPendingConfirm(null)}
                className="min-h-[38px] px-3 rounded-lg border border-n1-border bg-n1-surface text-xs font-medium text-n1-text-secondary hover:text-n1-text-primary focus-ring cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const found = rankedResults.find(r => r.command.id === pendingConfirm.command.id);
                  if (found) void runCommand(found, pendingConfirm.target, true);
                }}
                className="min-h-[38px] px-3 rounded-lg bg-n1-danger text-white text-xs font-semibold hover:opacity-90 focus-ring cursor-pointer"
              >
                Confirm
              </button>
            </div>
          </div>
        )}

        {/* Results List (scrolls only results vertically) */}
        <div
          id="n1-command-listbox"
          role="listbox"
          aria-label="Command Center results"
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2 space-y-1"
        >
          {rankedResults.length === 0 ? (
            <div className="p-8 text-center">
              <p className="text-sm font-semibold text-n1-text-secondary">No matching commands found</p>
              <p className="text-xs text-n1-text-muted mt-1">
                Try &quot;convert HEIC&quot;, &quot;test pattern&quot;, &quot;images to document&quot;, &quot;split screen&quot;, or &quot;low graphics&quot;.
              </p>
            </div>
          ) : (
            rankedResults.map((entry, idx) => {
              const isSelected = idx === selectedIndex;
              const disabled = entry.availability === 'disabled';
              const { command } = entry;
              return (
                <div
                  key={command.id}
                  id={`cmd-opt-${command.id}`}
                  role="option"
                  aria-selected={isSelected}
                  aria-disabled={disabled}
                  onMouseEnter={() => setSelectedIndex(idx)}
                  className={cn(
                    'flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3 py-2.5 rounded-xl border transition-colors',
                    disabled
                      ? 'opacity-65 bg-n1-surface-recessed/40 border-n1-border-subtle'
                      : isSelected
                        ? 'bg-n1-accent-soft border-n1-accent-border'
                        : 'border-transparent hover:bg-n1-surface'
                  )}
                >
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => void runCommand(entry, 'default')}
                    className="flex-1 min-w-0 flex items-center gap-3 text-left focus-ring rounded-lg cursor-pointer disabled:cursor-not-allowed"
                  >
                    <div className="w-9 h-9 rounded-lg bg-n1-surface-recessed border border-n1-border-subtle flex items-center justify-center shrink-0">
                      <CategoryIcon category={command.category} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-sm font-semibold text-n1-text-primary truncate">
                          {command.title}
                        </span>
                        <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-n1-surface-recessed border border-n1-border-subtle text-n1-text-muted">
                          {command.category}
                        </span>
                        {entry.isFavorite && (
                          <span className="text-[10px] font-mono text-n1-warning-text">★ Favorite</span>
                        )}
                        {!entry.isFavorite && entry.isRecent && (
                          <span className="text-[10px] font-mono text-n1-accent-text">Recent</span>
                        )}
                        {command.requiresConfirmation && (
                          <span className="text-[10px] font-mono text-n1-danger-text">Confirm</span>
                        )}
                      </div>
                      <p className="text-xs text-n1-text-muted truncate mt-0.5">
                        {disabled && entry.unavailableReason
                          ? entry.unavailableReason
                          : command.description}
                      </p>
                    </div>
                  </button>

                  {/* Contextual Execution Target Actions for Registered Tools */}
                  {command.supportsWorkspaceTargets && !disabled && (
                    <div className="flex items-center gap-1.5 pl-12 sm:pl-0 shrink-0">
                      <button
                        type="button"
                        onClick={() => void runCommand(entry, 'new-tab')}
                        title="Open inside a new Multi-Tool Workspace tab"
                        className="min-h-[34px] px-2.5 rounded-lg border border-n1-border bg-n1-surface hover:bg-n1-surface-elevated text-[11px] font-semibold text-n1-text-secondary hover:text-n1-text-primary focus-ring cursor-pointer"
                      >
                        + Tab
                      </button>
                      <button
                        type="button"
                        onClick={() => void runCommand(entry, 'split-pane')}
                        title="Open side by side in Workspace split pane"
                        className="min-h-[34px] px-2.5 rounded-lg border border-n1-border bg-n1-surface hover:bg-n1-surface-elevated text-[11px] font-semibold text-n1-text-secondary hover:text-n1-text-primary focus-ring cursor-pointer"
                      >
                        Split
                      </button>
                      <button
                        type="button"
                        onClick={() => void runCommand(entry, 'standalone')}
                        title="Open direct standalone tool route"
                        className="min-h-[34px] px-2.5 rounded-lg border border-n1-accent-border bg-n1-accent-soft text-[11px] font-semibold text-n1-accent-text hover:opacity-90 focus-ring cursor-pointer"
                      >
                        Open
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Footer Shortcut Bar */}
        <div className="shrink-0 px-4 py-2 bg-n1-surface-recessed border-t border-n1-border-subtle flex flex-wrap items-center justify-between gap-2 text-[11px] text-n1-text-muted">
          <div className="hidden sm:flex items-center gap-3">
            <span>
              <kbd className="font-mono bg-n1-surface px-1 py-0.5 rounded border border-n1-border-subtle">↑↓</kbd> navigate
            </span>
            <span>
              <kbd className="font-mono bg-n1-surface px-1 py-0.5 rounded border border-n1-border-subtle">↵</kbd> run
            </span>
            <span>
              <kbd className="font-mono bg-n1-surface px-1 py-0.5 rounded border border-n1-border-subtle">Ctrl+↵</kbd> workspace tab
            </span>
            <span>
              <kbd className="font-mono bg-n1-surface px-1 py-0.5 rounded border border-n1-border-subtle">Shift+↵</kbd> split
            </span>
          </div>
          <span className="font-mono text-[10px] text-n1-success-text flex items-center gap-1 ml-auto">
            <span className="w-1.5 h-1.5 rounded-full bg-n1-success" aria-hidden="true" />
            Local Search • Zero Upload
          </span>
        </div>
      </div>
    </div>
  );
}
