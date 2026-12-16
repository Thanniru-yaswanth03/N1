'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { WorkspaceContainer } from '../shell/WorkspacePrimitives';
import { Button } from '../ui/Button';
import { Switch } from '../ui/Switch';
import { ToolIcon } from '../tools/ToolIcons';
import { useTheme, Theme } from '../theme-provider';
import { useGraphicsQuality } from '../../hooks/useGraphicsQuality';
import type { GraphicsPreference } from '../../lib/graphics/types';
import { useToast } from '../../hooks/use-toast';
import { processingEngine } from '../../lib/processing/engine';
import type { ProcessingDiagnosticsSnapshot } from '../../lib/processing/types';
import { getRegisteredTool, TOOL_REGISTRY } from '../../lib/tools/registry';
import { workspaceStore, useWorkspaceState } from '../../lib/workspace/workspace-store';
import { openClipboardDrawer, useClipboardItems } from '../../lib/clipboard/clipboard-store';
import { openActivityDrawer } from '../../lib/activity/activity-manager';
import { useLensItems } from '../../lib/inspection/lens-store';
import { useWorkflowLibrary } from '../../lib/flow/library-store';
import {
  clearRecentTools,
  moveFavoriteTool,
  setRecentHistoryEnabled,
  toggleFavoriteTool,
  useActivityPreferences,
} from '../../lib/preferences/activity-store';
import {
  addStarterPresetCollection,
  addToolToCollection,
  createCollection,
  deleteCollection,
  removeToolFromCollection,
  renameCollection,
  reorderCollectionTool,
  STARTER_COLLECTION_PRESETS,
  togglePinCollection,
  updateCollectionAppearance,
  useCollections,
  type CollectionColorToken,
  type CollectionIconToken,
} from '../../lib/preferences/collections-store';
import {
  moveDashboardWidget,
  reorderDashboardWidgetTo,
  resetDashboardPreferences,
  setDashboardDensity,
  setDashboardWidgetSize,
  toggleDashboardWidgetPin,
  toggleDashboardWidgetVisibility,
  useDashboardPreferences,
  type DashboardWidgetConfig,
  type DashboardWidgetId,
} from '../../lib/preferences/dashboard-store';
import { cn } from '../../lib/utils';

const COLOR_BADGES: Record<CollectionColorToken, string> = {
  accent: 'bg-n1-accent-soft text-n1-accent-text border-n1-accent-border',
  drop: 'bg-n1-drop-soft text-n1-drop border-n1-drop-border',
  board: 'bg-n1-board-soft text-n1-board border-n1-board-border',
  duel: 'bg-n1-duel-soft text-n1-duel border-n1-duel-border',
  tools: 'bg-n1-tools-soft text-n1-tools border-n1-tools-border',
};

export function DashboardShell() {
  const router = useRouter();
  const { toast } = useToast();
  const { theme, setTheme } = useTheme();
  const {
    preference: graphicsMode,
    effectiveLevel: effectiveTier,
    setPreference: setGraphicsMode,
  } = useGraphicsQuality();

  const dashPrefs = useDashboardPreferences();
  const activity = useActivityPreferences();
  const collectionsState = useCollections();
  const ws = useWorkspaceState();
  const { stats: clipStats } = useClipboardItems();
  const { items: lensItems } = useLensItems();
  const { workflows: savedWorkflows } = useWorkflowLibrary();

  const [editMode, setEditMode] = useState(false);
  const [confirmResetDash, setConfirmResetDash] = useState(false);
  const [dragWidgetId, setDragWidgetId] = useState<DashboardWidgetId | null>(null);
  const [diagnostics, setDiagnostics] = useState<ProcessingDiagnosticsSnapshot>(() =>
    processingEngine.getDiagnosticsSnapshot()
  );

  // Collections composer & editor state
  const [newColName, setNewColName] = useState('');
  const [newColColor, setNewColColor] = useState<CollectionColorToken>('accent');
  const [newColIcon, setNewColIcon] = useState<CollectionIconToken>('layers');
  const [editingColId, setEditingColId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [addToolSelect, setAddToolSelect] = useState<Record<string, string>>({});

  useEffect(() => {
    return processingEngine.subscribeDiagnostics(snap => setDiagnostics(snap));
  }, []);

  const handleOpenToolInWorkspace = (slug: string, split = false) => {
    const res = workspaceStore.openTool(slug, split ? 'split-pane' : 'new-tab');
    if (!res.ok) {
      toast({ variant: 'warning', title: 'Workspace notice', description: res.message });
      return;
    }
    router.push('/workspace');
  };

  const handleOpenCollection = (slugs: string[]) => {
    if (slugs.length === 0) {
      toast({ variant: 'info', title: 'Collection is empty', description: 'Add at least one tool first.' });
      return;
    }
    const summary = workspaceStore.openCollection(slugs);
    if (summary.opened === 0) {
      toast({ variant: 'warning', title: 'Workspace limits reached', description: 'Close existing tabs first.' });
      return;
    }
    if (summary.skippedHeavy > 0 || summary.skippedLimit > 0) {
      toast({
        variant: 'info',
        title: `Opened ${summary.opened} tool(s)`,
        description: `Skipped ${summary.skippedHeavy + summary.skippedLimit} to stay within safe tab/media limits.`,
      });
    }
    router.push('/workspace');
  };

  const handleCreateCollection = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newColName.trim();
    if (!trimmed) return;
    createCollection({
      name: trimmed,
      color: newColColor,
      icon: newColIcon,
    });
    setNewColName('');
    toast({ variant: 'success', title: `Created collection "${trimmed}"` });
  };

  const visibleWidgets = dashPrefs.widgets.filter(w => w.visible);
  const hiddenWidgets = dashPrefs.widgets.filter(w => !w.visible);
  const compact = dashPrefs.density === 'compact';

  const renderWidgetBody = (widgetId: DashboardWidgetId) => {
    switch (widgetId) {
      case 'quick-launch':
        return (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-2">
              <Button
                variant="primary"
                size="sm"
                onClick={() => router.push('/workspace')}
              >
                Open Workspace ({ws.tabs.length})
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  workspaceStore.openTool('json-formatter', 'new-tab');
                  workspaceStore.openTool('regex-tester', 'split-pane');
                  router.push('/workspace');
                }}
              >
                Start Split Session
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => window.dispatchEvent(new CustomEvent('n1:open-command-palette'))}
              >
                Command Center (⌘K)
              </Button>
              <Link href="/studio/image">
                <Button variant="secondary" size="sm">
                  Image Studio
                </Button>
              </Link>
              <Link href="/studio/pdf">
                <Button variant="secondary" size="sm">
                  PDF Studio
                </Button>
              </Link>
              <Link href="/studio/developer">
                <Button variant="secondary" size="sm">
                  Developer Studio
                </Button>
              </Link>
              <Link href="/studio/file">
                <Button variant="secondary" size="sm">
                  File Studio
                </Button>
              </Link>
              <Link href="/studio/ocr">
                <Button variant="secondary" size="sm">
                  OCR Studio
                </Button>
              </Link>
              <Link href="/studio/media">
                <Button variant="secondary" size="sm">
                  Media Studio
                </Button>
              </Link>
              <Link href="/flow">
                <Button variant="secondary" size="sm">
                  N1 Flow
                </Button>
              </Link>
              <Link href="/flow?tab=presets">
                <Button variant="secondary" size="sm">
                  Flow Presets
                </Button>
              </Link>
              <Link href="/inspect">
                <Button variant="secondary" size="sm">
                  N1 Lens ({lensItems.length})
                </Button>
              </Link>
              <Link href="/pair">
                <Button variant="secondary" size="sm">
                  Pair Device
                </Button>
              </Link>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => openClipboardDrawer()}
              >
                N1 Clipboard ({clipStats.count})
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => openActivityDrawer()}
              >
                N1 Activity ({diagnostics.activeJobs})
              </Button>
              <Link href="/drop">
                <Button variant="secondary" size="sm">Create Drop</Button>
              </Link>
              <Link href="/board">
                <Button variant="secondary" size="sm">Study Board</Button>
              </Link>
              <Link href="/duel">
                <Button variant="secondary" size="sm">Quably Duel</Button>
              </Link>
              <Link href="/privacy">
                <Button variant="secondary" size="sm">Privacy Center</Button>
              </Link>
            </div>
            {savedWorkflows.length > 0 && (
              <div className="mt-3 border-t border-n1-border/70 pt-2.5 space-y-1.5">
                <div className="flex items-center justify-between text-[11px] text-n1-text-muted">
                  <span className="font-semibold text-n1-text">
                    Saved Workflows ({savedWorkflows.length})
                  </span>
                  <Link href="/flow?tab=saved" className="text-n1-accent hover:underline">
                    Open Library
                  </Link>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {savedWorkflows.slice(0, 4).map(wf => (
                    <Link
                      key={wf.id}
                      href={`/flow?workflow=${encodeURIComponent(wf.id)}`}
                      className="inline-flex items-center gap-1 rounded-lg border border-n1-border bg-n1-bg/50 px-2 py-1 text-[11px] text-n1-text hover:border-n1-accent transition-colors"
                    >
                      {wf.favorite ? '★ ' : ''}
                      <span className="truncate max-w-[160px]">{wf.name}</span>
                    </Link>
                  ))}
                </div>
              </div>
            )}
          </div>
        );

      case 'open-workspace':
        return ws.tabs.length === 0 ? (
          <div className="text-xs text-n1-text-muted space-y-2">
            <p>No workspace tool tabs open in this session yet.</p>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => handleOpenToolInWorkspace('json-formatter')}
            >
              Launch First Tool Tab
            </Button>
          </div>
        ) : (
          <div className="space-y-2">
            {ws.tabs.map(tab => {
              const job = processingEngine.getOwnerJobState(tab.instanceId);
              return (
                <div
                  key={tab.tabId}
                  className="p-2.5 rounded-xl border border-n1-border-subtle bg-n1-surface-raised flex items-center justify-between gap-2"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <ToolIcon name={tab.icon} className="w-4 h-4 text-n1-tools shrink-0" />
                    <span className="text-xs font-semibold text-n1-text-primary truncate">
                      {tab.pinned ? '📌 ' : ''}
                      {tab.title}
                    </span>
                    {job.activeCount > 0 && (
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-n1-accent-soft text-n1-accent-text">
                        {job.progressPct ?? 0}%
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      workspaceStore.activateTab(tab.tabId);
                      router.push('/workspace');
                    }}
                    className="min-h-[34px] px-2.5 rounded-lg border border-n1-border-subtle bg-n1-surface text-[11px] font-semibold text-n1-text-primary hover:border-n1-accent-border focus-ring cursor-pointer"
                  >
                    Resume
                  </button>
                </div>
              );
            })}
          </div>
        );

      case 'favorites':
        return activity.favorites.length === 0 ? (
          <div className="text-xs text-n1-text-muted space-y-2">
            <p>
              No favorite tools pinned yet. Star any utility in the{' '}
              <Link href="/tools" className="text-n1-accent-text underline">
                Tools Catalog
              </Link>{' '}
              or Command Center to pin it here.
            </p>
          </div>
        ) : (
          <div className="space-y-1.5">
            {activity.favorites.map((slug, idx) => {
              const tool = getRegisteredTool(slug);
              if (!tool) return null;
              return (
                <div
                  key={slug}
                  className="p-2 rounded-xl border border-n1-border-subtle bg-n1-surface-raised flex items-center justify-between gap-2"
                >
                  <Link
                    href={`/tools/${tool.slug}`}
                    className="flex items-center gap-2 min-w-0 flex-1 text-xs font-semibold text-n1-text-primary hover:text-n1-accent-text truncate focus-ring rounded"
                  >
                    <ToolIcon name={tool.icon} className="w-4 h-4 text-n1-tools shrink-0" />
                    <span className="truncate">{tool.title}</span>
                  </Link>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => moveFavoriteTool(slug, 'up')}
                      aria-label={`Move favorite ${tool.title} up`}
                      className="min-w-[28px] min-h-[28px] rounded border border-n1-border-subtle text-[10px] text-n1-text-muted hover:text-n1-text-primary disabled:opacity-30 focus-ring cursor-pointer"
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      disabled={idx === activity.favorites.length - 1}
                      onClick={() => moveFavoriteTool(slug, 'down')}
                      aria-label={`Move favorite ${tool.title} down`}
                      className="min-w-[28px] min-h-[28px] rounded border border-n1-border-subtle text-[10px] text-n1-text-muted hover:text-n1-text-primary disabled:opacity-30 focus-ring cursor-pointer"
                    >
                      ↓
                    </button>
                    <button
                      type="button"
                      onClick={() => handleOpenToolInWorkspace(slug)}
                      className="min-h-[28px] px-2 rounded border border-n1-border-subtle bg-n1-surface text-[11px] font-medium text-n1-text-secondary hover:text-n1-text-primary focus-ring cursor-pointer"
                    >
                      + Tab
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleFavoriteTool(slug)}
                      aria-label={`Remove ${tool.title} from favorites`}
                      className="min-w-[28px] min-h-[28px] rounded border border-n1-border-subtle text-xs text-n1-warning-text focus-ring cursor-pointer"
                    >
                      ★
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        );

      case 'collections':
        return (
          <div className="space-y-4">
            {/* Create Collection Composer */}
            <form onSubmit={handleCreateCollection} className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={newColName}
                onChange={e => setNewColName(e.target.value)}
                aria-label="New collection name"
                placeholder="New collection name (e.g. API Debugging)..."
                maxLength={40}
                className="flex-1 min-w-[180px] min-h-[40px] px-3 rounded-xl border border-n1-border bg-n1-surface-raised text-base sm:text-xs text-n1-text-primary placeholder:text-n1-text-muted focus-ring"
              />
              <select
                aria-label="Collection accent color"
                value={newColColor}
                onChange={e => setNewColColor(e.target.value as CollectionColorToken)}
                className="min-h-[40px] px-2.5 rounded-xl border border-n1-border bg-n1-surface-raised text-xs text-n1-text-primary focus-ring"
              >
                <option value="accent">Indigo Accent</option>
                <option value="tools">Tools Mint</option>
                <option value="board">Board Sky</option>
                <option value="drop">Drop Emerald</option>
                <option value="duel">Duel Amber</option>
              </select>
              <select
                aria-label="Collection icon"
                value={newColIcon}
                onChange={e => setNewColIcon(e.target.value as CollectionIconToken)}
                className="min-h-[40px] px-2.5 rounded-xl border border-n1-border bg-n1-surface-raised text-xs text-n1-text-primary focus-ring"
              >
                <option value="layers">Layers</option>
                <option value="code">Code</option>
                <option value="image">Image</option>
                <option value="text">Text</option>
                <option value="calc">Calc</option>
              </select>
              <Button type="submit" variant="primary" size="sm" disabled={!newColName.trim()}>
                + Create Collection
              </Button>
            </form>

            {/* Optional Starter Presets (explicit 1-click user action; never auto-faked) */}
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="text-n1-text-muted font-mono mr-1">Optional presets:</span>
              {STARTER_COLLECTION_PRESETS.map(preset => (
                <button
                  key={preset.key}
                  type="button"
                  onClick={() => {
                    addStarterPresetCollection(preset.key);
                    toast({ variant: 'success', title: `Added "${preset.name}" preset` });
                  }}
                  className="min-h-[30px] px-2.5 rounded-lg border border-n1-border-subtle bg-n1-surface-raised text-n1-text-secondary hover:text-n1-text-primary focus-ring cursor-pointer"
                >
                  + {preset.name}
                </button>
              ))}
            </div>

            {/* Saved User Collections */}
            {collectionsState.collections.length === 0 ? (
              <p className="text-xs text-n1-text-muted">
                No personal collections saved yet. Create a custom group above or add an optional starter preset.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {collectionsState.collections.map(col => {
                  const selectedAdd = addToolSelect[col.id] || TOOL_REGISTRY[0]!.slug;
                  return (
                    <div
                      key={col.id}
                      className="p-3.5 rounded-xl border border-n1-border bg-n1-surface-raised space-y-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          {editingColId === col.id ? (
                            <div className="flex items-center gap-1.5">
                              <input
                                type="text"
                                value={renameDraft}
                                onChange={e => setRenameDraft(e.target.value)}
                                aria-label="Rename collection input"
                                className="flex-1 min-h-[34px] px-2 rounded-lg border border-n1-border bg-n1-surface text-xs text-n1-text-primary"
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  renameCollection(col.id, renameDraft);
                                  setEditingColId(null);
                                }}
                                className="min-h-[34px] px-2 rounded-lg bg-n1-accent text-n1-accent-fg text-xs font-semibold cursor-pointer"
                              >
                                Save
                              </button>
                            </div>
                          ) : (
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={cn(
                                  'text-[10px] font-mono uppercase px-1.5 py-0.5 rounded border',
                                  COLOR_BADGES[col.color]
                                )}
                              >
                                {col.icon}
                              </span>
                              <span className="text-xs font-bold text-n1-text-primary truncate">
                                {col.pinned ? '📌 ' : ''}
                                {col.name}
                              </span>
                            </div>
                          )}
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingColId(col.id);
                              setRenameDraft(col.name);
                            }}
                            aria-label={`Rename ${col.name}`}
                            className="min-h-[30px] px-2 rounded border border-n1-border-subtle text-[11px] text-n1-text-secondary hover:text-n1-text-primary focus-ring cursor-pointer"
                          >
                            Rename
                          </button>
                          <button
                            type="button"
                            onClick={() => togglePinCollection(col.id)}
                            aria-label={col.pinned ? `Unpin ${col.name}` : `Pin ${col.name}`}
                            className="min-w-[30px] min-h-[30px] rounded border border-n1-border-subtle text-xs text-n1-warning-text focus-ring cursor-pointer"
                          >
                            {col.pinned ? '★' : '☆'}
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteCollection(col.id)}
                            aria-label={`Delete collection ${col.name}`}
                            className="min-w-[30px] min-h-[30px] rounded border border-n1-border-subtle text-xs text-n1-danger-text focus-ring cursor-pointer"
                          >
                            ✕
                          </button>
                        </div>
                      </div>

                      {/* Collection Tool Chips */}
                      <div className="space-y-1.5">
                        {col.toolSlugs.length === 0 ? (
                          <div className="text-[11px] text-n1-text-muted italic">
                            Empty collection — add tools below.
                          </div>
                        ) : (
                          col.toolSlugs.map((slug, idx) => {
                            const t = getRegisteredTool(slug);
                            if (!t) return null;
                            return (
                              <div
                                key={slug}
                                className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg bg-n1-surface border border-n1-border-subtle text-xs"
                              >
                                <span className="truncate text-n1-text-primary">{t.title}</span>
                                <div className="flex items-center gap-1 shrink-0">
                                  <button
                                    type="button"
                                    disabled={idx === 0}
                                    onClick={() => reorderCollectionTool(col.id, slug, 'up')}
                                    aria-label={`Move ${t.title} up inside ${col.name}`}
                                    className="px-1 text-[10px] text-n1-text-muted disabled:opacity-30 cursor-pointer"
                                  >
                                    ↑
                                  </button>
                                  <button
                                    type="button"
                                    disabled={idx === col.toolSlugs.length - 1}
                                    onClick={() => reorderCollectionTool(col.id, slug, 'down')}
                                    aria-label={`Move ${t.title} down inside ${col.name}`}
                                    className="px-1 text-[10px] text-n1-text-muted disabled:opacity-30 cursor-pointer"
                                  >
                                    ↓
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => removeToolFromCollection(col.id, slug)}
                                    aria-label={`Remove ${t.title} from ${col.name}`}
                                    className="px-1 text-[10px] text-n1-danger-text cursor-pointer"
                                  >
                                    ✕
                                  </button>
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>

                      {/* Add Tool + Appearance + Launch */}
                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        <select
                          aria-label={`Select tool to add to ${col.name}`}
                          value={selectedAdd}
                          onChange={e =>
                            setAddToolSelect(prev => ({ ...prev, [col.id]: e.target.value }))
                          }
                          className="flex-1 min-w-[140px] min-h-[34px] px-2 rounded-lg border border-n1-border-subtle bg-n1-surface text-xs text-n1-text-primary"
                        >
                          {TOOL_REGISTRY.map(t => (
                            <option key={t.slug} value={t.slug}>
                              {t.title}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => addToolToCollection(col.id, selectedAdd)}
                          className="min-h-[34px] px-2.5 rounded-lg border border-n1-border bg-n1-surface text-xs font-medium text-n1-text-primary hover:border-n1-accent-border cursor-pointer"
                        >
                          + Add Tool
                        </button>
                        <select
                          aria-label={`Change accent color of ${col.name}`}
                          value={col.color}
                          onChange={e =>
                            updateCollectionAppearance(col.id, {
                              color: e.target.value as CollectionColorToken,
                            })
                          }
                          className="min-h-[34px] px-2 rounded-lg border border-n1-border-subtle bg-n1-surface text-[11px] text-n1-text-secondary"
                        >
                          <option value="accent">Indigo</option>
                          <option value="tools">Mint</option>
                          <option value="board">Sky</option>
                          <option value="drop">Emerald</option>
                          <option value="duel">Amber</option>
                        </select>
                        <Button
                          variant="primary"
                          size="sm"
                          disabled={col.toolSlugs.length === 0}
                          onClick={() => handleOpenCollection(col.toolSlugs)}
                        >
                          Open Tabs ({col.toolSlugs.length})
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );

      case 'recent-activity':
        return (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-n1-border-subtle">
              <Switch
                checked={activity.recentHistoryEnabled}
                onCheckedChange={checked => setRecentHistoryEnabled(checked)}
                label="Record Local History"
                description="Stores non-sensitive tool slugs locally"
                aria-label="Toggle local recent tool history"
              />
            </div>

            {activity.recentTools.length === 0 ? (
              <p className="text-xs text-n1-text-muted">
                {activity.recentHistoryEnabled
                  ? 'No recently opened utilities recorded in this browser yet.'
                  : 'Recent activity tracking is disabled cleanly.'}
              </p>
            ) : (
              <div className="space-y-1.5">
                {activity.recentTools.slice(0, 6).map(slug => {
                  const t = getRegisteredTool(slug);
                  if (!t) return null;
                  return (
                    <div
                      key={slug}
                      className="p-2 rounded-xl border border-n1-border-subtle bg-n1-surface-raised flex items-center justify-between gap-2"
                    >
                      <Link
                        href={`/tools/${t.slug}`}
                        className="flex items-center gap-2 min-w-0 text-xs font-medium text-n1-text-primary hover:text-n1-accent-text truncate"
                      >
                        <ToolIcon name={t.icon} className="w-3.5 h-3.5 text-n1-tools shrink-0" />
                        <span className="truncate">{t.title}</span>
                      </Link>
                      <button
                        type="button"
                        onClick={() => handleOpenToolInWorkspace(slug)}
                        className="min-h-[28px] px-2 rounded border border-n1-border-subtle bg-n1-surface text-[11px] text-n1-text-secondary hover:text-n1-text-primary cursor-pointer"
                      >
                        + Tab
                      </button>
                    </div>
                  );
                })}
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      clearRecentTools();
                      toast({ variant: 'info', title: 'Recent history cleared' });
                    }}
                    className="min-h-[34px] px-3 rounded-lg border border-n1-border-subtle text-xs text-n1-danger-text hover:bg-n1-danger-soft cursor-pointer"
                  >
                    Clear Recent History
                  </button>
                </div>
              </div>
            )}
          </div>
        );

      case 'session-processing':
        return (
          <div className="space-y-3">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center font-mono">
              {[
                { label: 'Active Workers', val: diagnostics.activeWorkers },
                { label: 'Active Jobs', val: diagnostics.activeJobs },
                { label: 'Completed Jobs', val: diagnostics.completedJobs },
                { label: 'Active URLs', val: diagnostics.lifecycle.activeUrls },
              ].map(m => (
                <div
                  key={m.label}
                  className="p-2.5 rounded-lg bg-n1-surface-raised border border-n1-border-subtle"
                >
                  <div className="text-[10px] uppercase text-n1-text-muted">{m.label}</div>
                  <div className="text-base font-bold text-n1-text-primary">{m.val}</div>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-n1-text-muted">
              <span>Live session processing telemetry only (zero uploads).</span>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => openActivityDrawer()}
                  className="text-n1-accent-text underline font-semibold cursor-pointer"
                >
                  Open Task Manager →
                </button>
                <Link href="/design-system" className="text-n1-text-secondary underline">
                  Diagnostics →
                </Link>
              </div>
            </div>
          </div>
        );

      case 'preferences':
        return (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="p-3 rounded-xl border border-n1-border-subtle bg-n1-surface-raised space-y-2">
              <div className="text-xs font-semibold text-n1-text-primary">Theme</div>
              <div className="flex flex-wrap gap-1.5">
                {(['dark', 'light', 'system'] as Theme[]).map(opt => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => setTheme(opt)}
                    className={cn(
                      'min-h-[32px] px-2.5 rounded-lg border text-xs capitalize cursor-pointer',
                      theme === opt
                        ? 'bg-n1-accent-soft border-n1-accent-border text-n1-accent-text font-semibold'
                        : 'bg-n1-surface border-n1-border-subtle text-n1-text-secondary'
                    )}
                  >
                    {opt}
                  </button>
                ))}
              </div>
            </div>

            <div className="p-3 rounded-xl border border-n1-border-subtle bg-n1-surface-raised space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-n1-text-primary">3D &amp; Graphics</span>
                <span className="font-mono text-[11px] text-n1-text-muted">
                  Effective: {effectiveTier}
                </span>
              </div>
              <select
                aria-label="Adaptive graphics preset"
                value={graphicsMode}
                onChange={e => setGraphicsMode(e.target.value as GraphicsPreference)}
                className="w-full min-h-[36px] px-2.5 rounded-lg border border-n1-border-subtle bg-n1-surface text-xs text-n1-text-primary"
              >
                <option value="auto">Auto</option>
                <option value="ultra">Ultra</option>
                <option value="high">High</option>
                <option value="balanced">Balanced</option>
                <option value="low">Low (CSS / SVG)</option>
                <option value="reduced-motion">Reduced Motion</option>
              </select>
            </div>

            <div className="p-3 rounded-xl border border-n1-border-subtle bg-n1-surface-raised flex items-center">
              <Switch
                checked={diagnostics.preferences.lowMemoryMode}
                onCheckedChange={checked => processingEngine.setPreferences({ lowMemoryMode: checked })}
                label="Low-Memory Mode"
                description="Caps batch workers to 1"
                aria-label="Low-Memory Mode preference"
              />
            </div>
          </div>
        );
    }
  };

  const renderWidgetCard = (w: DashboardWidgetConfig, idx: number, total: number) => (
    <section
      key={w.id}
      draggable={editMode}
      onDragStart={() => setDragWidgetId(w.id)}
      onDragOver={e => {
        if (editMode) e.preventDefault();
      }}
      onDrop={() => {
        if (editMode && dragWidgetId && dragWidgetId !== w.id) {
          reorderDashboardWidgetTo(dragWidgetId, w.id);
        }
        setDragWidgetId(null);
      }}
      data-testid={`dashboard-widget-${w.id}`}
      className={cn(
        'rounded-2xl border bg-n1-surface shadow-n1-sm transition-colors flex flex-col',
        w.size === 'wide' ? 'lg:col-span-2' : 'lg:col-span-1',
        w.pinned ? 'border-n1-accent-border/70' : 'border-n1-border',
        editMode && 'ring-1 ring-n1-accent-border/50'
      )}
    >
      <div
        className={cn(
          'border-b border-n1-border-subtle flex flex-wrap items-center justify-between gap-2 bg-n1-surface-raised/60 rounded-t-2xl',
          compact ? 'px-3.5 py-2.5' : 'px-5 py-3.5'
        )}
      >
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-bold text-n1-text-primary">{w.title}</h2>
            {w.pinned && (
              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-n1-accent-soft text-n1-accent-text">
                Pinned
              </span>
            )}
          </div>
          {!compact && <p className="text-[11px] text-n1-text-muted mt-0.5">{w.description}</p>}
        </div>

        {editMode && (
          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              disabled={idx === 0}
              onClick={() => moveDashboardWidget(w.id, 'up')}
              aria-label={`Move ${w.title} earlier`}
              className="min-h-[32px] px-2 rounded-lg border border-n1-border-subtle bg-n1-surface text-xs text-n1-text-secondary hover:text-n1-text-primary disabled:opacity-30 focus-ring cursor-pointer"
            >
              ↑
            </button>
            <button
              type="button"
              disabled={idx === total - 1}
              onClick={() => moveDashboardWidget(w.id, 'down')}
              aria-label={`Move ${w.title} later`}
              className="min-h-[32px] px-2 rounded-lg border border-n1-border-subtle bg-n1-surface text-xs text-n1-text-secondary hover:text-n1-text-primary disabled:opacity-30 focus-ring cursor-pointer"
            >
              ↓
            </button>
            <button
              type="button"
              onClick={() => toggleDashboardWidgetPin(w.id)}
              aria-label={w.pinned ? `Unpin ${w.title}` : `Pin ${w.title}`}
              className="min-h-[32px] px-2 rounded-lg border border-n1-border-subtle bg-n1-surface text-xs text-n1-warning-text focus-ring cursor-pointer"
            >
              {w.pinned ? 'Unpin' : 'Pin'}
            </button>
            <button
              type="button"
              onClick={() =>
                setDashboardWidgetSize(w.id, w.size === 'wide' ? 'standard' : 'wide')
              }
              aria-label={`Resize ${w.title}`}
              className="min-h-[32px] px-2 rounded-lg border border-n1-border-subtle bg-n1-surface text-xs text-n1-text-secondary focus-ring cursor-pointer"
            >
              {w.size === 'wide' ? '1-Col' : 'Wide'}
            </button>
            <button
              type="button"
              onClick={() => toggleDashboardWidgetVisibility(w.id)}
              aria-label={`Hide ${w.title}`}
              className="min-h-[32px] px-2 rounded-lg border border-n1-border-subtle bg-n1-surface text-xs text-n1-danger-text focus-ring cursor-pointer"
            >
              Hide
            </button>
          </div>
        )}
      </div>

      <div className={cn(compact ? 'p-3.5' : 'p-5', 'flex-1')}>{renderWidgetBody(w.id)}</div>
    </section>
  );

  return (
    <WorkspaceContainer size="wide" className="py-6 sm:py-8 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-n1-border-subtle">
        <div>
          <span className="text-[11px] font-mono uppercase tracking-wider text-n1-accent-text">
            Customizable Local Workspace
          </span>
          <h1 className="text-2xl sm:text-3xl font-bold text-n1-text-primary mt-1">
            Personal Dashboard
          </h1>
          <p className="text-sm text-n1-text-secondary mt-1">
            Reorder modules, organize personal tool collections, manage synced favorites, and control local history preferences.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {editMode && (
            <>
              <button
                type="button"
                onClick={() =>
                  setDashboardDensity(compact ? 'comfortable' : 'compact')
                }
                className="min-h-[40px] px-3 rounded-xl border border-n1-border bg-n1-surface text-xs font-semibold text-n1-text-primary focus-ring cursor-pointer"
              >
                Density: {compact ? 'Compact' : 'Comfortable'}
              </button>
              <button
                type="button"
                onClick={() => setConfirmResetDash(true)}
                className="min-h-[40px] px-3 rounded-xl border border-n1-border bg-n1-surface text-xs font-semibold text-n1-danger-text hover:bg-n1-danger-soft focus-ring cursor-pointer"
              >
                Reset Layout
              </button>
            </>
          )}
          <Button
            variant={editMode ? 'primary' : 'secondary'}
            size="sm"
            onClick={() => {
              setEditMode(v => !v);
              setConfirmResetDash(false);
            }}
          >
            {editMode ? 'Done Customizing' : 'Customize Dashboard'}
          </Button>
        </div>
      </div>

      {dashPrefs.recoveredFromCorruption && (
        <div
          role="status"
          className="p-3 rounded-xl border border-n1-warning-border bg-n1-warning-soft/50 text-xs text-n1-text-primary"
        >
          Corrupt or unrecognized dashboard preferences were safely reset to defaults.
        </div>
      )}

      {confirmResetDash && (
        <div
          role="alertdialog"
          aria-label="Confirm dashboard layout reset"
          className="p-4 rounded-2xl border border-n1-danger-border bg-n1-danger-soft/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <span className="text-xs text-n1-text-primary">
            Restore all dashboard modules, sizes, order, and density to factory defaults? (Favorites and Collections remain untouched.)
          </span>
          <div className="flex items-center gap-2 shrink-0">
            <Button variant="secondary" size="sm" onClick={() => setConfirmResetDash(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                resetDashboardPreferences();
                setConfirmResetDash(false);
                toast({ variant: 'success', title: 'Dashboard defaults restored' });
              }}
            >
              Confirm Reset
            </Button>
          </div>
        </div>
      )}

      {/* Hidden Widgets Drawer while Customizing */}
      {editMode && hiddenWidgets.length > 0 && (
        <div className="p-4 rounded-2xl border border-dashed border-n1-border-strong bg-n1-surface-recessed/60 space-y-2">
          <div className="text-xs font-semibold text-n1-text-primary">
            Hidden Modules ({hiddenWidgets.length})
          </div>
          <div className="flex flex-wrap gap-2">
            {hiddenWidgets.map(hw => (
              <button
                key={hw.id}
                type="button"
                onClick={() => toggleDashboardWidgetVisibility(hw.id)}
                className="min-h-[36px] px-3 rounded-xl border border-n1-border bg-n1-surface text-xs font-medium text-n1-text-primary hover:border-n1-accent-border focus-ring cursor-pointer"
              >
                + Show {hw.title}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Responsive Module Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
        {visibleWidgets.map((w, idx) => renderWidgetCard(w, idx, visibleWidgets.length))}
      </div>
    </WorkspaceContainer>
  );
}
