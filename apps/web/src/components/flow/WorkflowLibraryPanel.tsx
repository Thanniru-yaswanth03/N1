'use client';

import React, { useMemo, useRef, useState } from 'react';
import { Button } from '../ui/Button';
import { Badge } from '../ui/Badge';
import { useToast } from '../../hooks/use-toast';
import { getFlowOperationDescriptor } from '../../lib/flow/node-catalog';
import { BUILTIN_WORKFLOW_TEMPLATES } from '../../lib/flow/starter-graphs';
import {
  exportOperationPresetJson,
  exportSavedWorkflowJson,
  importOperationPresetFromJson,
  importSavedWorkflowFromJson,
} from '../../lib/flow/library-sanitizer';
import { useWorkflowLibrary, workflowLibraryStore } from '../../lib/flow/library-store';
import type {
  OperationPresetCategory,
  OperationPresetRecord,
  SavedWorkflowRecord,
  WorkflowSortMode,
} from '../../lib/flow/presets-types';
import type { FlowGraphDefinition, FlowNodeDefinition } from '../../lib/flow/types';

export interface WorkflowLibraryPanelProps {
  initialTab?: 'templates' | 'saved' | 'presets';
  currentGraph: FlowGraphDefinition;
  activeSavedWorkflowId: string | null;
  selectedNode: FlowNodeDefinition | null;
  stagedInputCount: number;
  onLoadGraph: (
    graph: FlowGraphDefinition,
    savedWorkflowId: string | null,
    options?: { keepOpen?: boolean }
  ) => void;
  onQuickRunWorkflow: (record: SavedWorkflowRecord) => void;
  onApplyPresetToNode: (nodeId: string, config: Record<string, unknown>, presetName: string) => void;
  onClose: () => void;
}

function triggerJsonDownload(text: string, filename: string) {
  const blob = new Blob([text], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

const PRESET_CATEGORIES: Array<{ id: 'all' | OperationPresetCategory; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'image', label: 'Image' },
  { id: 'pdf', label: 'PDF' },
  { id: 'file', label: 'File' },
  { id: 'ocr', label: 'OCR' },
  { id: 'media', label: 'Media' },
];

export function WorkflowLibraryPanel({
  initialTab = 'templates',
  currentGraph,
  activeSavedWorkflowId,
  selectedNode,
  stagedInputCount,
  onLoadGraph,
  onQuickRunWorkflow,
  onApplyPresetToNode,
  onClose,
}: WorkflowLibraryPanelProps) {
  const { toast } = useToast();
  const { workflows, presets } = useWorkflowLibrary();

  const importWfRef = useRef<HTMLInputElement | null>(null);
  const importPrRef = useRef<HTMLInputElement | null>(null);

  const [tab, setTab] = useState<'templates' | 'saved' | 'presets'>(initialTab);
  const [search, setSearch] = useState('');
  const [collectionFilter, setCollectionFilter] = useState('All');
  const [sortBy, setSortBy] = useState<WorkflowSortMode>('updated');
  const [favoriteOnly, setFavoriteOnly] = useState(false);

  const [saveName, setSaveName] = useState(currentGraph.name || 'My Workflow');
  const [saveCollection, setSaveCollection] = useState('General');
  const [saveTags, setSaveTags] = useState('');
  const [saveDescription, setSaveDescription] = useState('');
  const [editingWfId, setEditingWfId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');

  const [presetCatFilter, setPresetCatFilter] = useState<'all' | OperationPresetCategory>('all');
  const [editingPresetId, setEditingPresetId] = useState<string | null>(null);
  const [presetRenameDraft, setPresetRenameDraft] = useState('');
  const [quickRunConfirmRecord, setQuickRunConfirmRecord] = useState<SavedWorkflowRecord | null>(null);

  const collections = useMemo(() => {
    const set = new Set<string>(['All', 'General']);
    workflows.forEach(w => set.add(w.collection));
    return Array.from(set);
  }, [workflows]);

  const filteredSaved = useMemo(
    () =>
      workflowLibraryStore.queryWorkflows({
        search,
        collection: collectionFilter,
        favoriteOnly,
        sortBy,
      }),
    [workflows, search, collectionFilter, favoriteOnly, sortBy]
  );

  const filteredPresets = useMemo(
    () =>
      presets.filter(p => {
        if (presetCatFilter !== 'all' && p.category !== presetCatFilter) return false;
        if (!search.trim()) return true;
        const q = search.trim().toLowerCase();
        return (
          p.name.toLowerCase().includes(q) ||
          p.description.toLowerCase().includes(q) ||
          p.targetNodeTypeId.toLowerCase().includes(q)
        );
      }),
    [presets, presetCatFilter, search]
  );

  const handleSaveCurrent = (asNewCopy: boolean) => {
    const tags = saveTags
      .split(',')
      .map(s => s.trim())
      .filter(Boolean);
    const res = workflowLibraryStore.saveWorkflow({
      existingId: !asNewCopy && activeSavedWorkflowId ? activeSavedWorkflowId : undefined,
      name: saveName,
      description: saveDescription,
      tags,
      collection: saveCollection,
      graph: currentGraph,
    });
    if (!res.ok || !res.record) {
      toast({ variant: 'error', title: 'Save blocked', description: res.error });
      return;
    }
    onLoadGraph(res.record.graph, res.record.id, { keepOpen: true });
    toast({
      variant: 'success',
      title: asNewCopy || !activeSavedWorkflowId ? 'Workflow saved to library' : 'Workflow updated',
      description: `${res.record.name} (${res.record.collection})`,
    });
    setTab('saved');
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Workflow Library and Presets"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3"
    >
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col rounded-2xl border border-n1-border bg-n1-surface shadow-2xl overflow-hidden">
        {/* Modal Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-n1-border px-4 py-3 bg-n1-surface-elevated/70">
          <div>
            <h2 className="text-sm font-semibold text-n1-text">
              Reusable Workflows, Templates &amp; Operation Presets
            </h2>
            <p className="text-[11px] text-n1-text-muted">
              Configs stored locally without private files, credentials, or auto-execution.
            </p>
          </div>
          <Button type="button" size="sm" variant="secondary" onClick={onClose}>
            Close
          </Button>
        </div>

        {/* Mode Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-n1-border px-4 py-2 bg-n1-bg/40">
          <div className="flex gap-1.5">
            {(
              [
                { id: 'templates', label: `Templates (${BUILTIN_WORKFLOW_TEMPLATES.length})` },
                { id: 'saved', label: `Saved Workflows (${workflows.length})` },
                { id: 'presets', label: `Operation Presets (${presets.length})` },
              ] as const
            ).map(t => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`min-h-[36px] rounded-lg px-3 py-1 text-xs font-medium cursor-pointer ${
                  tab === t.id
                    ? 'bg-n1-accent text-n1-accent-fg'
                    : 'text-n1-text-muted hover:text-n1-text bg-n1-surface border border-n1-border'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <input
            type="search"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Filter workflows, tags, presets..."
            aria-label="Filter library items"
            className="w-full sm:w-56 rounded-lg border border-n1-border bg-n1-surface px-2.5 py-1.5 text-xs text-n1-text"
          />
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
          {tab === 'templates' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {BUILTIN_WORKFLOW_TEMPLATES.filter(t => {
                if (!search.trim()) return true;
                const q = search.trim().toLowerCase();
                return (
                  t.name.toLowerCase().includes(q) ||
                  t.description.toLowerCase().includes(q) ||
                  t.tags.some(tag => tag.includes(q))
                );
              }).map(tpl => (
                <div
                  key={tpl.id}
                  className="rounded-xl border border-n1-border bg-n1-bg/50 p-3 flex flex-col justify-between gap-2.5"
                >
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-n1-text">{tpl.name}</span>
                      <Badge variant="muted">{tpl.collection}</Badge>
                    </div>
                    <p className="text-[11px] text-n1-text-muted">{tpl.description}</p>
                    <div className="text-[10px] font-mono text-n1-text-muted">
                      {tpl.graph.nodes.length} nodes · {tpl.tags.join(', ')}
                    </div>
                  </div>
                  <div className="flex justify-end">
                    <Button
                      type="button"
                      size="sm"
                      variant="primary"
                      onClick={() => {
                        onLoadGraph(tpl.graph, null);
                        toast({
                          variant: 'info',
                          title: `Loaded "${tpl.name}"`,
                          description: 'Review steps or stage files before clicking Run Workflow.',
                        });
                        onClose();
                      }}
                    >
                      Open in Editor
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {tab === 'saved' && (
            <div className="space-y-4">
              {/* Save Current Graph Bar */}
              <div className="rounded-xl border border-n1-border bg-n1-bg/50 p-3 space-y-2">
                <div className="font-semibold text-n1-text">Save Current Canvas to Library</div>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                  <input
                    type="text"
                    value={saveName}
                    onChange={e => setSaveName(e.target.value)}
                    placeholder="Workflow name"
                    aria-label="Save workflow name"
                    className="rounded-lg border border-n1-border bg-n1-surface px-2.5 py-1.5 text-xs text-n1-text"
                  />
                  <input
                    type="text"
                    value={saveCollection}
                    onChange={e => setSaveCollection(e.target.value)}
                    placeholder="Collection (e.g. Docs)"
                    aria-label="Workflow collection"
                    className="rounded-lg border border-n1-border bg-n1-surface px-2.5 py-1.5 text-xs text-n1-text"
                  />
                  <input
                    type="text"
                    value={saveTags}
                    onChange={e => setSaveTags(e.target.value)}
                    placeholder="Tags (comma separated)"
                    aria-label="Workflow tags"
                    className="rounded-lg border border-n1-border bg-n1-surface px-2.5 py-1.5 text-xs text-n1-text"
                  />
                  <div className="flex gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      variant="primary"
                      onClick={() => handleSaveCurrent(false)}
                    >
                      {activeSavedWorkflowId ? 'Update' : 'Save New'}
                    </Button>
                    {activeSavedWorkflowId && (
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() => handleSaveCurrent(true)}
                      >
                        Save Copy
                      </Button>
                    )}
                  </div>
                </div>
                <input
                  type="text"
                  value={saveDescription}
                  onChange={e => setSaveDescription(e.target.value)}
                  placeholder="Optional description..."
                  aria-label="Workflow description"
                  className="w-full rounded-lg border border-n1-border bg-n1-surface px-2.5 py-1.5 text-xs text-n1-text"
                />
              </div>

              {/* Filter / Sort / Import Row */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={collectionFilter}
                    onChange={e => setCollectionFilter(e.target.value)}
                    aria-label="Filter by collection"
                    className="rounded-lg border border-n1-border bg-n1-surface px-2 py-1 text-xs text-n1-text"
                  >
                    {collections.map(c => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                  <select
                    value={sortBy}
                    onChange={e => setSortBy(e.target.value as WorkflowSortMode)}
                    aria-label="Sort workflows"
                    className="rounded-lg border border-n1-border bg-n1-surface px-2 py-1 text-xs text-n1-text"
                  >
                    <option value="updated">Sort: Recently Updated</option>
                    <option value="recent">Sort: Recently Run</option>
                    <option value="favorites">Sort: Favorites First</option>
                    <option value="name">Sort: Name A–Z</option>
                  </select>
                  <label className="flex items-center gap-1.5 text-xs text-n1-text-muted">
                    <input
                      type="checkbox"
                      checked={favoriteOnly}
                      onChange={e => setFavoriteOnly(e.target.checked)}
                    />
                    Favorites only
                  </label>
                </div>

                <div>
                  <input
                    ref={importWfRef}
                    type="file"
                    accept="application/json,.json"
                    className="hidden"
                    onChange={async e => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      if (!f) return;
                      const res = importSavedWorkflowFromJson(await f.text());
                      if (!res.ok || !res.record) {
                        toast({
                          variant: 'error',
                          title: 'Workflow import rejected',
                          description: res.errors[0],
                        });
                        return;
                      }
                      const saved = workflowLibraryStore.saveWorkflow(res.record);
                      if (!saved.ok) {
                        toast({ variant: 'error', title: 'Library full', description: saved.error });
                        return;
                      }
                      toast({
                        variant: 'success',
                        title: 'Imported to library',
                        description: `${saved.record!.name} (stored without auto-running).`,
                      });
                    }}
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => importWfRef.current?.click()}
                  >
                    + Import Library JSON
                  </Button>
                </div>
              </div>

              {filteredSaved.length === 0 ? (
                <div className="rounded-xl border border-dashed border-n1-border p-6 text-center text-n1-text-muted">
                  No saved workflows match this filter yet. Save the current graph above or import a workflow JSON.
                </div>
              ) : (
                <div className="space-y-2">
                  {filteredSaved.map(wf => (
                    <div
                      key={wf.id}
                      className="rounded-xl border border-n1-border bg-n1-bg/40 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => workflowLibraryStore.toggleWorkflowFavorite(wf.id)}
                            aria-label={`Favorite ${wf.name}`}
                            className="text-sm"
                          >
                            {wf.favorite ? '★' : '☆'}
                          </button>
                          {editingWfId === wf.id ? (
                            <div className="flex items-center gap-1">
                              <input
                                type="text"
                                value={renameDraft}
                                onChange={e => setRenameDraft(e.target.value)}
                                aria-label="Rename saved workflow"
                                className="rounded border border-n1-border bg-n1-surface px-2 py-0.5 text-xs text-n1-text"
                              />
                              <button
                                type="button"
                                className="text-n1-accent font-medium"
                                onClick={() => {
                                  workflowLibraryStore.renameWorkflow(wf.id, renameDraft);
                                  setEditingWfId(null);
                                }}
                              >
                                Save
                              </button>
                            </div>
                          ) : (
                            <span className="font-semibold text-n1-text truncate">{wf.name}</span>
                          )}
                          <Badge variant="muted">{wf.collection}</Badge>
                          {wf.executionCount > 0 && (
                            <Badge variant="success">Run ×{wf.executionCount}</Badge>
                          )}
                        </div>
                        {wf.description && (
                          <p className="text-[11px] text-n1-text-muted truncate">{wf.description}</p>
                        )}
                      </div>

                      <div className="flex flex-wrap gap-1.5 shrink-0">
                        <Button
                          type="button"
                          size="sm"
                          variant="primary"
                          onClick={() => {
                            onLoadGraph(wf.graph, wf.id);
                            onClose();
                          }}
                        >
                          Open
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          onClick={() => setQuickRunConfirmRecord(wf)}
                        >
                          Quick Run
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            setEditingWfId(wf.id);
                            setRenameDraft(wf.name);
                          }}
                        >
                          Rename
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => workflowLibraryStore.duplicateWorkflow(wf.id)}
                        >
                          Duplicate
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() =>
                            triggerJsonDownload(exportSavedWorkflowJson(wf), `${wf.name}.flow.json`)
                          }
                        >
                          Export
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="danger"
                          onClick={() => workflowLibraryStore.deleteWorkflow(wf.id)}
                        >
                          Delete
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'presets' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1">
                  {PRESET_CATEGORIES.map(cat => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setPresetCatFilter(cat.id)}
                      className={`rounded-lg px-2.5 py-1 text-xs ${
                        presetCatFilter === cat.id
                          ? 'bg-n1-accent text-n1-accent-fg'
                          : 'border border-n1-border bg-n1-surface text-n1-text-muted'
                      }`}
                    >
                      {cat.label}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap gap-1.5">
                  <input
                    ref={importPrRef}
                    type="file"
                    accept="application/json,.json"
                    className="hidden"
                    onChange={async e => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      if (!f) return;
                      const res = importOperationPresetFromJson(await f.text());
                      if (!res.ok || !res.preset) {
                        toast({
                          variant: 'error',
                          title: 'Preset import rejected',
                          description: res.errors[0],
                        });
                        return;
                      }
                      const saved = workflowLibraryStore.savePreset(res.preset);
                      if (saved.ok) {
                        toast({ variant: 'success', title: `Imported preset "${saved.preset!.name}"` });
                      }
                    }}
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => importPrRef.current?.click()}
                  >
                    + Import Preset
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      workflowLibraryStore.resetBuiltinPresets();
                      toast({ variant: 'info', title: 'Built-in presets restored' });
                    }}
                  >
                    Reset Defaults
                  </Button>
                </div>
              </div>

              <div className="space-y-2">
                {filteredPresets.map((preset: OperationPresetRecord) => {
                  const compatible =
                    Boolean(selectedNode) && selectedNode?.typeId === preset.targetNodeTypeId;
                  const targetDesc = getFlowOperationDescriptor(preset.targetNodeTypeId);
                  return (
                    <div
                      key={preset.id}
                      className="rounded-xl border border-n1-border bg-n1-bg/40 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => workflowLibraryStore.togglePresetFavorite(preset.id)}
                          >
                            {preset.favorite ? '★' : '☆'}
                          </button>
                          {editingPresetId === preset.id ? (
                            <div className="flex items-center gap-1">
                              <input
                                type="text"
                                value={presetRenameDraft}
                                onChange={e => setPresetRenameDraft(e.target.value)}
                                className="rounded border border-n1-border bg-n1-surface px-2 py-0.5 text-xs"
                              />
                              <button
                                type="button"
                                className="text-n1-accent font-medium"
                                onClick={() => {
                                  workflowLibraryStore.renamePreset(preset.id, presetRenameDraft);
                                  setEditingPresetId(null);
                                }}
                              >
                                Save
                              </button>
                            </div>
                          ) : (
                            <span className="font-semibold text-n1-text">{preset.name}</span>
                          )}
                          <Badge variant="muted">{preset.category}</Badge>
                        </div>
                        <p className="text-[11px] text-n1-text-muted">
                          {preset.description} · Target: <span className="font-mono">{targetDesc?.title ?? preset.targetNodeTypeId}</span>
                        </p>
                      </div>

                      <div className="flex flex-wrap gap-1.5 shrink-0">
                        <Button
                          type="button"
                          size="sm"
                          variant={compatible ? 'primary' : 'secondary'}
                          disabled={!selectedNode}
                          onClick={() => {
                            if (!selectedNode) return;
                            const applied = workflowLibraryStore.applyPresetToNode(preset.id, selectedNode);
                            if (!applied.ok || !applied.config) {
                              toast({
                                variant: 'warning',
                                title: 'Incompatible target node',
                                description: applied.error,
                              });
                              return;
                            }
                            onApplyPresetToNode(selectedNode.id, applied.config, preset.name);
                            onClose();
                          }}
                        >
                          {compatible ? 'Apply to Selected' : 'Apply'}
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            setEditingPresetId(preset.id);
                            setPresetRenameDraft(preset.name);
                          }}
                        >
                          Rename
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => workflowLibraryStore.duplicatePreset(preset.id)}
                        >
                          Duplicate
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() =>
                            triggerJsonDownload(
                              exportOperationPresetJson(preset),
                              `${preset.name}.preset.json`
                            )
                          }
                        >
                          Export
                        </Button>
                        {!preset.isBuiltin && (
                          <Button
                            type="button"
                            size="sm"
                            variant="danger"
                            onClick={() => workflowLibraryStore.deletePreset(preset.id)}
                          >
                            Delete
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Quick Run Explicit Confirmation Banner */}
        {quickRunConfirmRecord && (
          <div className="border-t border-n1-accent/50 bg-n1-accent/10 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div>
              <span className="font-semibold text-n1-text">
                Confirm Quick Run: &quot;{quickRunConfirmRecord.name}&quot;
              </span>
              <span className="text-n1-text-muted ml-2">
                Staged local input files: {stagedInputCount}. Runs locally in N1 Activity.
              </span>
            </div>
            <div className="flex gap-2">
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setQuickRunConfirmRecord(null)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                size="sm"
                variant="primary"
                onClick={() => {
                  const rec = quickRunConfirmRecord;
                  setQuickRunConfirmRecord(null);
                  onQuickRunWorkflow(rec);
                  onClose();
                }}
              >
                Confirm &amp; Execute
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
