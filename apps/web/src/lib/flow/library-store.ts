'use client';

import { useEffect, useState } from 'react';
import { commandRegistry } from '../commands/registry';
import {
  sanitizeConfigForPersistence,
  sanitizeGraphForPersistence,
} from './library-sanitizer';
import { BUILTIN_OPERATION_PRESETS } from './presets-catalog';
import {
  FLOW_STORAGE_LIMITS,
  PRESET_LIBRARY_SCHEMA_VERSION,
  WORKFLOW_LIBRARY_SCHEMA_VERSION,
  type OperationPresetCategory,
  type OperationPresetRecord,
  type SavedWorkflowRecord,
  type WorkflowQueryOptions,
} from './presets-types';
import type { FlowGraphDefinition, FlowNodeDefinition } from './types';
import { validateFlowGraph } from './validator';

export const WORKFLOW_LIBRARY_STORAGE_KEY = 'n1_flow_workflows_v1';
export const PRESET_LIBRARY_STORAGE_KEY = 'n1_flow_presets_v1';

interface StoredWorkflowEnvelope {
  schemaVersion: string;
  workflows: SavedWorkflowRecord[];
}

interface StoredPresetEnvelope {
  schemaVersion: string;
  presets: OperationPresetRecord[];
}

function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

class N1WorkflowLibraryStore {
  private workflows: SavedWorkflowRecord[] = [];
  private presets: OperationPresetRecord[] = [];
  private loaded = false;
  private listeners = new Set<() => void>();
  private registeredCmdUnsubs: Array<() => void> = [];

  private ensureLoaded(): void {
    if (this.loaded) return;
    this.loaded = true;

    if (typeof window === 'undefined') {
      this.presets = BUILTIN_OPERATION_PRESETS.map(p => ({ ...p, config: { ...p.config } }));
      return;
    }

    // Load saved workflows safely (migrate v0 if present, recover cleanly on corrupt data)
    try {
      const rawWf = window.localStorage.getItem(WORKFLOW_LIBRARY_STORAGE_KEY);
      if (rawWf) {
        const parsed = JSON.parse(rawWf) as Partial<StoredWorkflowEnvelope> & { version?: number };
        const arr = Array.isArray(parsed?.workflows) ? parsed.workflows : [];
        const clean: SavedWorkflowRecord[] = [];
        for (const item of arr.slice(0, FLOW_STORAGE_LIMITS.maxSavedWorkflows)) {
          if (!item?.graph || typeof item.id !== 'string' || typeof item.name !== 'string') continue;
          const sanitizedGraph = sanitizeGraphForPersistence(item.graph);
          if (!validateFlowGraph(sanitizedGraph).valid) continue;
          clean.push({
            id: item.id,
            schemaVersion: WORKFLOW_LIBRARY_SCHEMA_VERSION,
            name: item.name,
            description: String(item.description ?? ''),
            tags: Array.isArray(item.tags) ? item.tags.map(String) : [],
            collection: String(item.collection || 'General'),
            favorite: Boolean(item.favorite),
            graph: sanitizedGraph,
            createdAt: typeof item.createdAt === 'number' ? item.createdAt : Date.now(),
            updatedAt: typeof item.updatedAt === 'number' ? item.updatedAt : Date.now(),
            lastExecutedAt:
              typeof item.lastExecutedAt === 'number' ? item.lastExecutedAt : undefined,
            executionCount:
              typeof item.executionCount === 'number' ? item.executionCount : 0,
          });
        }
        this.workflows = clean;
      }
    } catch {
      this.workflows = [];
    }

    // Load presets safely and ensure built-ins exist
    try {
      const rawPr = window.localStorage.getItem(PRESET_LIBRARY_STORAGE_KEY);
      if (rawPr) {
        const parsed = JSON.parse(rawPr) as Partial<StoredPresetEnvelope>;
        const arr = Array.isArray(parsed?.presets) ? parsed.presets : [];
        const cleanPresets: OperationPresetRecord[] = [];
        for (const item of arr.slice(0, FLOW_STORAGE_LIMITS.maxSavedPresets)) {
          if (!item || typeof item.id !== 'string' || typeof item.targetNodeTypeId !== 'string') continue;
          cleanPresets.push({
            id: item.id,
            schemaVersion: PRESET_LIBRARY_SCHEMA_VERSION,
            category: item.category || 'image',
            targetNodeTypeId: item.targetNodeTypeId,
            name: String(item.name || 'Preset'),
            description: String(item.description ?? ''),
            favorite: Boolean(item.favorite),
            isBuiltin: Boolean(item.isBuiltin),
            config: sanitizeConfigForPersistence(item.config),
            createdAt: typeof item.createdAt === 'number' ? item.createdAt : Date.now(),
            updatedAt: typeof item.updatedAt === 'number' ? item.updatedAt : Date.now(),
          });
        }
        this.presets =
          cleanPresets.length > 0
            ? cleanPresets
            : BUILTIN_OPERATION_PRESETS.map(p => ({ ...p, config: { ...p.config } }));
      } else {
        this.presets = BUILTIN_OPERATION_PRESETS.map(p => ({ ...p, config: { ...p.config } }));
      }
    } catch {
      this.presets = BUILTIN_OPERATION_PRESETS.map(p => ({ ...p, config: { ...p.config } }));
    }

    this.syncCommandRegistry();
  }

  private persist(): void {
    if (typeof window !== 'undefined') {
      try {
        const wfEnvelope: StoredWorkflowEnvelope = {
          schemaVersion: WORKFLOW_LIBRARY_SCHEMA_VERSION,
          workflows: this.workflows,
        };
        window.localStorage.setItem(WORKFLOW_LIBRARY_STORAGE_KEY, JSON.stringify(wfEnvelope));

        const prEnvelope: StoredPresetEnvelope = {
          schemaVersion: PRESET_LIBRARY_SCHEMA_VERSION,
          presets: this.presets,
        };
        window.localStorage.setItem(PRESET_LIBRARY_STORAGE_KEY, JSON.stringify(prEnvelope));
      } catch {
        // Ignore quota exceeded gracefully cleanly in memory
      }
    }
    this.syncCommandRegistry();
    this.notify();
  }

  private syncCommandRegistry(): void {
    for (const unsub of this.registeredCmdUnsubs) unsub();
    this.registeredCmdUnsubs = [];

    for (const wf of this.workflows) {
      const unsub = commandRegistry.register({
        id: `workflow.saved.${wf.id}`,
        title: `Workflow: ${wf.name}`,
        description: wf.description || `Open saved workflow (${wf.collection}) in N1 Flow`,
        category: 'workspace',
        aliases: [...wf.tags, wf.collection.toLowerCase()],
        keywords: ['workflow', 'flow', wf.collection, ...wf.tags],
        href: `/flow?workflow=${encodeURIComponent(wf.id)}`,
        isNetworkDependent: false,
        execute(_ctx, handlers) {
          const url = `/flow?workflow=${encodeURIComponent(wf.id)}`;
          handlers.navigate(url);
          return { ok: true, navigatedTo: url };
        },
      });
      this.registeredCmdUnsubs.push(unsub);
    }
  }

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
    this.ensureLoaded();
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  getWorkflows(): SavedWorkflowRecord[] {
    this.ensureLoaded();
    return [...this.workflows];
  }

  getWorkflowById(id: string): SavedWorkflowRecord | undefined {
    this.ensureLoaded();
    return this.workflows.find(w => w.id === id);
  }

  queryWorkflows(opts: WorkflowQueryOptions = {}): SavedWorkflowRecord[] {
    this.ensureLoaded();
    const q = (opts.search ?? '').trim().toLowerCase();
    const col = (opts.collection ?? '').trim();
    const filtered = this.workflows.filter(w => {
      if (opts.favoriteOnly && !w.favorite) return false;
      if (col && col !== 'All' && w.collection !== col) return false;
      if (!q) return true;
      return (
        w.name.toLowerCase().includes(q) ||
        w.description.toLowerCase().includes(q) ||
        w.collection.toLowerCase().includes(q) ||
        w.tags.some(t => t.toLowerCase().includes(q))
      );
    });

    const sortBy = opts.sortBy ?? 'updated';
    return [...filtered].sort((a, b) => {
      if (sortBy === 'name') return a.name.localeCompare(b.name);
      if (sortBy === 'recent') return (b.lastExecutedAt ?? 0) - (a.lastExecutedAt ?? 0);
      if (sortBy === 'favorites') {
        if (a.favorite !== b.favorite) return a.favorite ? -1 : 1;
      }
      return b.updatedAt - a.updatedAt;
    });
  }

  saveWorkflow(params: {
    existingId?: string;
    name: string;
    description?: string;
    tags?: string[];
    collection?: string;
    favorite?: boolean;
    graph: FlowGraphDefinition;
  }): { ok: boolean; record?: SavedWorkflowRecord; error?: string } {
    this.ensureLoaded();
    const sanitizedGraph = sanitizeGraphForPersistence({
      ...params.graph,
      name: params.name.trim() || params.graph.name,
    });
    const check = validateFlowGraph(sanitizedGraph);
    if (!check.valid) {
      return { ok: false, error: check.errors[0] || 'Invalid workflow graph.' };
    }

    const now = Date.now();
    const existingIdx = params.existingId
      ? this.workflows.findIndex(w => w.id === params.existingId)
      : -1;

    if (existingIdx >= 0) {
      const prev = this.workflows[existingIdx]!;
      const updated: SavedWorkflowRecord = {
        ...prev,
        name: params.name.trim() || prev.name,
        description: params.description !== undefined ? params.description.trim() : prev.description,
        tags: params.tags ? params.tags.filter(Boolean) : prev.tags,
        collection: params.collection?.trim() || prev.collection,
        favorite: params.favorite ?? prev.favorite,
        graph: sanitizedGraph,
        updatedAt: now,
      };
      this.workflows[existingIdx] = updated;
      this.persist();
      return { ok: true, record: updated };
    }

    if (this.workflows.length >= FLOW_STORAGE_LIMITS.maxSavedWorkflows) {
      return {
        ok: false,
        error: `Saved workflow limit (${FLOW_STORAGE_LIMITS.maxSavedWorkflows}) reached. Delete an unused workflow first.`,
      };
    }

    const record: SavedWorkflowRecord = {
      id: makeId('wf'),
      schemaVersion: WORKFLOW_LIBRARY_SCHEMA_VERSION,
      name: params.name.trim() || 'Untitled Workflow',
      description: (params.description ?? '').trim(),
      tags: (params.tags ?? []).map(t => t.trim()).filter(Boolean),
      collection: params.collection?.trim() || 'General',
      favorite: Boolean(params.favorite),
      graph: sanitizedGraph,
      createdAt: now,
      updatedAt: now,
      executionCount: 0,
    };
    this.workflows = [record, ...this.workflows];
    this.persist();
    return { ok: true, record };
  }

  renameWorkflow(id: string, nextName: string): boolean {
    this.ensureLoaded();
    const trimmed = nextName.trim();
    if (!trimmed) return false;
    const idx = this.workflows.findIndex(w => w.id === id);
    if (idx < 0) return false;
    const cur = this.workflows[idx]!;
    this.workflows[idx] = {
      ...cur,
      name: trimmed,
      graph: { ...cur.graph, name: trimmed },
      updatedAt: Date.now(),
    };
    this.persist();
    return true;
  }

  duplicateWorkflow(id: string): SavedWorkflowRecord | null {
    this.ensureLoaded();
    const src = this.workflows.find(w => w.id === id);
    if (!src || this.workflows.length >= FLOW_STORAGE_LIMITS.maxSavedWorkflows) return null;
    const now = Date.now();
    const copyName = `${src.name} (Copy)`;
    const dup: SavedWorkflowRecord = {
      ...src,
      id: makeId('wf'),
      name: copyName,
      favorite: false,
      graph: sanitizeGraphForPersistence({ ...src.graph, id: makeId('flow'), name: copyName }),
      createdAt: now,
      updatedAt: now,
      lastExecutedAt: undefined,
      executionCount: 0,
    };
    this.workflows = [dup, ...this.workflows];
    this.persist();
    return dup;
  }

  toggleWorkflowFavorite(id: string): void {
    this.ensureLoaded();
    this.workflows = this.workflows.map(w =>
      w.id === id ? { ...w, favorite: !w.favorite, updatedAt: Date.now() } : w
    );
    this.persist();
  }

  deleteWorkflow(id: string): void {
    this.ensureLoaded();
    this.workflows = this.workflows.filter(w => w.id !== id);
    this.persist();
  }

  recordWorkflowExecution(id: string): void {
    this.ensureLoaded();
    const now = Date.now();
    this.workflows = this.workflows.map(w =>
      w.id === id
        ? { ...w, lastExecutedAt: now, executionCount: w.executionCount + 1 }
        : w
    );
    this.persist();
  }

  // ── Operation Presets ─────────────────────────────────────────────────────
  getPresets(category?: OperationPresetCategory): OperationPresetRecord[] {
    this.ensureLoaded();
    const list = category
      ? this.presets.filter(p => p.category === category)
      : this.presets;
    return [...list].sort((a, b) => {
      if (a.favorite !== b.favorite) return a.favorite ? -1 : 1;
      return b.updatedAt - a.updatedAt;
    });
  }

  savePreset(params: {
    category: OperationPresetCategory;
    targetNodeTypeId: string;
    name: string;
    description?: string;
    favorite?: boolean;
    config: Record<string, unknown>;
  }): { ok: boolean; preset?: OperationPresetRecord; error?: string } {
    this.ensureLoaded();
    if (this.presets.length >= FLOW_STORAGE_LIMITS.maxSavedPresets) {
      return {
        ok: false,
        error: `Preset limit (${FLOW_STORAGE_LIMITS.maxSavedPresets}) reached. Delete a preset first.`,
      };
    }
    const now = Date.now();
    const preset: OperationPresetRecord = {
      id: makeId('preset'),
      schemaVersion: PRESET_LIBRARY_SCHEMA_VERSION,
      category: params.category,
      targetNodeTypeId: params.targetNodeTypeId,
      name: params.name.trim() || 'Custom Preset',
      description: (params.description ?? '').trim(),
      favorite: Boolean(params.favorite),
      isBuiltin: false,
      config: sanitizeConfigForPersistence(params.config),
      createdAt: now,
      updatedAt: now,
    };
    this.presets = [preset, ...this.presets];
    this.persist();
    return { ok: true, preset };
  }

  renamePreset(id: string, nextName: string): boolean {
    this.ensureLoaded();
    const trimmed = nextName.trim();
    if (!trimmed) return false;
    this.presets = this.presets.map(p =>
      p.id === id ? { ...p, name: trimmed, updatedAt: Date.now() } : p
    );
    this.persist();
    return true;
  }

  duplicatePreset(id: string): OperationPresetRecord | null {
    this.ensureLoaded();
    const src = this.presets.find(p => p.id === id);
    if (!src || this.presets.length >= FLOW_STORAGE_LIMITS.maxSavedPresets) return null;
    const now = Date.now();
    const dup: OperationPresetRecord = {
      ...src,
      id: makeId('preset'),
      name: `${src.name} (Copy)`,
      isBuiltin: false,
      favorite: false,
      config: sanitizeConfigForPersistence(src.config),
      createdAt: now,
      updatedAt: now,
    };
    this.presets = [dup, ...this.presets];
    this.persist();
    return dup;
  }

  togglePresetFavorite(id: string): void {
    this.ensureLoaded();
    this.presets = this.presets.map(p =>
      p.id === id ? { ...p, favorite: !p.favorite, updatedAt: Date.now() } : p
    );
    this.persist();
  }

  deletePreset(id: string): void {
    this.ensureLoaded();
    this.presets = this.presets.filter(p => p.id !== id);
    this.persist();
  }

  resetBuiltinPresets(): void {
    this.ensureLoaded();
    const custom = this.presets.filter(p => !p.isBuiltin);
    this.presets = [
      ...BUILTIN_OPERATION_PRESETS.map(p => ({ ...p, config: { ...p.config } })),
      ...custom,
    ].slice(0, FLOW_STORAGE_LIMITS.maxSavedPresets);
    this.persist();
  }

  applyPresetToNode(
    presetId: string,
    targetNode: FlowNodeDefinition
  ): { ok: boolean; config?: Record<string, unknown>; error?: string } {
    this.ensureLoaded();
    const preset = this.presets.find(p => p.id === presetId);
    if (!preset) {
      return { ok: false, error: 'Preset not found.' };
    }
    if (preset.targetNodeTypeId !== targetNode.typeId) {
      return {
        ok: false,
        error: `Incompatible preset: "${preset.name}" applies to ${preset.targetNodeTypeId}, not ${targetNode.typeId}.`,
      };
    }
    return {
      ok: true,
      config: {
        ...targetNode.config,
        ...sanitizeConfigForPersistence(preset.config),
      },
    };
  }

  resetAllForTests(): void {
    this.workflows = [];
    this.presets = BUILTIN_OPERATION_PRESETS.map(p => ({ ...p, config: { ...p.config } }));
    this.loaded = true;
    this.persist();
  }
}

export const workflowLibraryStore = new N1WorkflowLibraryStore();

export function useWorkflowLibrary(): {
  workflows: SavedWorkflowRecord[];
  presets: OperationPresetRecord[];
} {
  const [workflows, setWorkflows] = useState<SavedWorkflowRecord[]>([]);
  const [presets, setPresets] = useState<OperationPresetRecord[]>(() =>
    BUILTIN_OPERATION_PRESETS.map(p => ({ ...p, config: { ...p.config } }))
  );

  useEffect(() => {
    setWorkflows(workflowLibraryStore.getWorkflows());
    setPresets(workflowLibraryStore.getPresets());
    return workflowLibraryStore.subscribe(() => {
      setWorkflows(workflowLibraryStore.getWorkflows());
      setPresets(workflowLibraryStore.getPresets());
    });
  }, []);

  return { workflows, presets };
}
