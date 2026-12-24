'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Background,
  Controls,
  ReactFlow,
  addEdge,
  type Connection,
  type Edge,
  type Node,
  type NodeTypes,
  type OnEdgesChange,
  type OnNodesChange,
  type ReactFlowInstance,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { Button } from '../ui/Button';
import { Badge } from '../ui/Badge';
import { useToast } from '../../hooks/use-toast';
import { formatBytes } from '../../lib/utils';
import { sharedAssetStore } from '../../lib/processing/asset-store';
import { processingEngine } from '../../lib/processing/engine';
import {
  clipboardStore,
  openClipboardDrawer,
} from '../../lib/clipboard/clipboard-store';
import { openActivityDrawer } from '../../lib/activity/activity-manager';
import {
  FLOW_TARGET,
  handoffStore,
  LENS_INSPECTOR_TARGET,
  useIncomingToolHandoff,
} from '../../lib/handoff/handoff-store';
import {
  dispatchFilesToDropStaging,
  dispatchToPairQueue,
  DROP_ALLOWED_EXTS,
} from '../../lib/handoff/cross-pillar';
import {
  FLOW_NODE_CATALOG,
  getFlowOperationDescriptor,
} from '../../lib/flow/node-catalog';
import {
  FLOW_SCHEMA_VERSION,
  arePortTypesCompatible,
  type FlowArtifact,
  type FlowExecutionReport,
  type FlowFailurePolicy,
  type FlowGraphDefinition,
  type FlowNodeDefinition,
} from '../../lib/flow/types';
import {
  getFlowInputReadiness,
  parseAndValidateImportedFlow,
  serializeFlowGraphJson,
  validateFlowGraph,
} from '../../lib/flow/validator';
import { ensureFlowOperationsRegistered, type FlowRunInput } from '../../lib/flow/executor';
import { BUILTIN_WORKFLOW_TEMPLATES, STARTER_WORKFLOWS } from '../../lib/flow/starter-graphs';
import { importSavedWorkflowFromJson } from '../../lib/flow/library-sanitizer';
import { workflowLibraryStore } from '../../lib/flow/library-store';
import { artifactToBlob } from '../../lib/flow/node-executors';
import { FlowOperationNode, type FlowVisualNodeData } from './FlowOperationNode';
import { FlowNodeInspector } from './FlowNodeInspector';
import { WorkflowLibraryPanel } from './WorkflowLibraryPanel';

const NODE_TYPES: NodeTypes = {
  flowOp: FlowOperationNode,
};

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function cloneGraph(graph: FlowGraphDefinition): FlowGraphDefinition {
  return {
    ...graph,
    nodes: graph.nodes.map(n => ({ ...n, position: { ...n.position }, config: { ...n.config } })),
    edges: graph.edges.map(e => ({ ...e })),
  };
}

export function FlowWorkbench({ instanceId }: { instanceId?: string }) {
  const ownerId = instanceId ?? 'studio-flow-main';
  const router = useRouter();
  const { toast } = useToast();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const importJsonRef = useRef<HTMLInputElement | null>(null);
  const createdAssetIdsRef = useRef<string[]>([]);
  const activeJobIdRef = useRef<string | null>(null);
  const activeRunIdRef = useRef<string | null>(null);

  const [graph, setGraph] = useState<FlowGraphDefinition>(() =>
    cloneGraph(STARTER_WORKFLOWS[0]!.graph)
  );
  const [undoStack, setUndoStack] = useState<FlowGraphDefinition[]>([]);
  const [redoStack, setRedoStack] = useState<FlowGraphDefinition[]>([]);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(
    STARTER_WORKFLOWS[0]!.graph.nodes[0]?.id ?? null
  );
  const [stagedInputs, setStagedInputs] = useState<FlowArtifact[]>([]);
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [runReport, setRunReport] = useState<FlowExecutionReport | null>(null);
  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [mobileTab, setMobileTab] = useState<'inputs' | 'steps' | 'inspector'>('steps');
  const [activeSavedWorkflowId, setActiveSavedWorkflowId] = useState<string | null>(null);
  const [libraryModalOpen, setLibraryModalOpen] = useState<boolean>(false);
  const [libraryInitialTab, setLibraryInitialTab] = useState<'templates' | 'saved' | 'presets'>(
    'templates'
  );
  const [nodeMeasures, setNodeMeasures] = useState<Record<string, { width: number; height: number }>>(
    {}
  );
  const [pendingDropArtifact, setPendingDropArtifact] = useState<FlowArtifact | null>(null);
  const rfInstanceRef = useRef<ReactFlowInstance<Node<FlowVisualNodeData>, Edge> | null>(null);
  const fitCanvasSoon = useCallback(() => {
    setTimeout(() => {
      try {
        void rfInstanceRef.current?.fitView({ padding: 0.18, duration: 120 });
      } catch {
        // Canvas may be unmounted or mobile-hidden
      }
    }, 60);
  }, []);

  const releaseAllOwnedAssets = useCallback(() => {
    for (const assetId of createdAssetIdsRef.current) {
      void sharedAssetStore.release(assetId);
    }
    createdAssetIdsRef.current = [];
  }, []);

  useEffect(() => {
    ensureFlowOperationsRegistered();
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const workflowId = params.get('workflow');
      const templateId = params.get('template');
      const tabParam = params.get('tab');

      if (workflowId) {
        const saved = workflowLibraryStore.getWorkflowById(workflowId);
        if (saved) {
          setGraph(cloneGraph(saved.graph));
          setActiveSavedWorkflowId(saved.id);
          setSelectedNodeId(saved.graph.nodes[0]?.id ?? null);
          setRunReport(null);
        }
      } else if (templateId) {
        const tpl = BUILTIN_WORKFLOW_TEMPLATES.find(
          item => item.id === templateId || item.graph.id === templateId
        );
        if (tpl) {
          setGraph(cloneGraph(tpl.graph));
          setActiveSavedWorkflowId(null);
          setSelectedNodeId(tpl.graph.nodes[0]?.id ?? null);
          setRunReport(null);
        }
      }

      if (tabParam === 'saved' || tabParam === 'presets' || tabParam === 'templates') {
        setLibraryInitialTab(tabParam);
        setLibraryModalOpen(true);
      }
    }
    return () => {
      if (activeJobIdRef.current) {
        processingEngine.cancelJob(activeJobIdRef.current, 'Flow Studio unmounted');
      }
      releaseAllOwnedAssets();
    };
  }, [releaseAllOwnedAssets]);

  const commitGraphChange = useCallback(
    (updater: (prev: FlowGraphDefinition) => FlowGraphDefinition) => {
      setGraph(prev => {
        const next = updater(prev);
        setUndoStack(u => [...u.slice(-24), cloneGraph(prev)]);
        setRedoStack([]);
        return next;
      });
    },
    []
  );

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1]!;
    setUndoStack(u => u.slice(0, -1));
    setRedoStack(r => [...r, cloneGraph(graph)]);
    setGraph(cloneGraph(prev));
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1]!;
    setRedoStack(r => r.slice(0, -1));
    setUndoStack(u => [...u, cloneGraph(graph)]);
    setGraph(cloneGraph(next));
  };

  const stageFilesRef = useRef<(files: File[]) => Promise<void>>(async () => {});
  stageFilesRef.current = async (files: File[]) => {
    if (files.length === 0) return;
    const nextArtifacts: FlowArtifact[] = [];
    for (const file of files) {
      if (!file || file.size === 0) {
        toast({
          variant: 'warning',
          title: 'Skipped empty file',
          description: `${file?.name || 'Unnamed'} is 0 bytes.`,
        });
        continue;
      }
      const ref = await sharedAssetStore.acquireFromBlob({
        blob: file,
        filename: file.name,
        mimeType: file.type || 'application/octet-stream',
        ownerId,
        sessionId: 'flow-inputs',
        retention: 'temporary',
      });
      createdAssetIdsRef.current.push(ref.id);
      const mime = (file.type || '').toLowerCase();
      nextArtifacts.push({
        id: `in_${ref.id}`,
        name: file.name,
        mimeType: ref.mimeType,
        size: file.size,
        assetRef: ref,
        previewKind: mime.startsWith('image/')
          ? 'image'
          : mime === 'application/pdf'
            ? 'pdf'
            : mime.includes('json')
              ? 'json'
              : mime.startsWith('text/')
                ? 'text'
                : mime.startsWith('audio/')
                  ? 'audio'
                  : mime.startsWith('video/')
                    ? 'video'
                    : 'binary',
      });
    }
    if (nextArtifacts.length > 0) {
      setStagedInputs(prev => [...prev, ...nextArtifacts]);
      toast({
        variant: 'success',
        title: 'Flow inputs staged',
        description: `${nextArtifacts.length} file(s) ready for execution.`,
      });
    }
  };

  useIncomingToolHandoff(FLOW_TARGET, async handoff => {
    const incoming: File[] = [];
    for (const ref of handoff.assetRefs) {
      const blob = await sharedAssetStore.readBlob(ref.id);
      if (blob) incoming.push(new File([blob], ref.filename, { type: ref.mimeType }));
    }
    if (incoming.length > 0) {
      await stageFilesRef.current(incoming);
    }
  });

  const validation = useMemo(() => validateFlowGraph(graph), [graph]);

  const filteredCatalog = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return FLOW_NODE_CATALOG;
    return FLOW_NODE_CATALOG.filter(
      item =>
        item.title.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q)
    );
  }, [searchTerm]);

  const addNodeToCanvas = (typeId: string) => {
    const desc = getFlowOperationDescriptor(typeId);
    if (!desc) return;
    const id = `node_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const count = graph.nodes.length;
    const nextNode: FlowNodeDefinition = {
      id,
      typeId,
      label: desc.title,
      position: { x: 80 + (count % 4) * 240, y: 100 + Math.floor(count / 4) * 170 },
      config: { ...desc.defaultConfig },
    };
    commitGraphChange(prev => ({
      ...prev,
      nodes: [...prev.nodes, nextNode],
    }));
    setSelectedNodeId(id);
  };

  const duplicateNode = (nodeId: string) => {
    const target = graph.nodes.find(n => n.id === nodeId);
    if (!target) return;
    const copyId = `node_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const copy: FlowNodeDefinition = {
      id: copyId,
      typeId: target.typeId,
      label: `${target.label} (Copy)`,
      position: { x: target.position.x + 36, y: target.position.y + 44 },
      config: { ...target.config },
    };
    commitGraphChange(prev => ({
      ...prev,
      nodes: [...prev.nodes, copy],
    }));
    setSelectedNodeId(copyId);
  };

  const removeNode = (nodeId: string) => {
    commitGraphChange(prev => ({
      ...prev,
      nodes: prev.nodes.filter(n => n.id !== nodeId),
      edges: prev.edges.filter(e => e.source !== nodeId && e.target !== nodeId),
    }));
    if (selectedNodeId === nodeId) {
      setSelectedNodeId(null);
    }
  };

  const updateNode = (nodeId: string, patch: Partial<FlowNodeDefinition>) => {
    commitGraphChange(prev => ({
      ...prev,
      nodes: prev.nodes.map(n => (n.id === nodeId ? { ...n, ...patch } : n)),
    }));
  };

  const rfNodes = useMemo<Node<FlowVisualNodeData>[]>(
    () =>
      graph.nodes.map(n => ({
        id: n.id,
        type: 'flowOp',
        position: n.position,
        selected: n.id === selectedNodeId,
        ...(nodeMeasures[n.id] ? { measured: nodeMeasures[n.id] } : {}),
        data: {
          definition: n,
          runState: runReport?.nodeStates[n.id],
          hasValidationError: validation.errors.some(err => err.includes(`"${n.label}"`)),
        },
      })),
    [graph.nodes, selectedNodeId, runReport, validation.errors, nodeMeasures]
  );

  const rfEdges = useMemo<Edge[]>(
    () =>
      graph.edges.map(e => ({
        id: e.id,
        source: e.source,
        sourceHandle: e.sourceHandle,
        target: e.target,
        targetHandle: e.targetHandle,
        animated: isRunning && runReport?.nodeStates[e.source]?.status === 'running',
      })),
    [graph.edges, isRunning, runReport]
  );

  const handleNodesChange: OnNodesChange<Node<FlowVisualNodeData>> = changes => {
    const nextNodes = changes.applyTo(rfNodes);
    const dimUpdates: Record<string, { width: number; height: number }> = {};
    for (const nn of nextNodes) {
      if (nn.measured?.width && nn.measured?.height) {
        const prevM = nodeMeasures[nn.id];
        if (!prevM || prevM.width !== nn.measured.width || prevM.height !== nn.measured.height) {
          dimUpdates[nn.id] = {
            width: nn.measured.width,
            height: nn.measured.height,
          };
        }
      }
    }
    if (Object.keys(dimUpdates).length > 0) {
      setNodeMeasures(prev => ({ ...prev, ...dimUpdates }));
    }

    const nextIds = new Set(nextNodes.map(n => n.id));
    const removed = nextNodes.length < rfNodes.length;
    const posById = new Map(nextNodes.map(n => [n.id, n.position]));
    if (removed) {
      commitGraphChange(prev => ({
        ...prev,
        nodes: prev.nodes
          .filter(n => nextIds.has(n.id))
          .map(n => ({ ...n, position: posById.get(n.id) ?? n.position })),
        edges: prev.edges.filter(e => nextIds.has(e.source) && nextIds.has(e.target)),
      }));
      return;
    }
    const positionChanged = graph.nodes.some(n => {
      const nextPos = posById.get(n.id);
      return nextPos && (nextPos.x !== n.position.x || nextPos.y !== n.position.y);
    });
    if (positionChanged) {
      setGraph(prev => ({
        ...prev,
        nodes: prev.nodes.map(n => ({ ...n, position: posById.get(n.id) ?? n.position })),
      }));
    }
  };

  const handleEdgesChange: OnEdgesChange<Edge> = changes => {
    const nextEdges = changes.applyTo(rfEdges);
    if (nextEdges.length !== rfEdges.length) {
      commitGraphChange(prev => ({
        ...prev,
        edges: nextEdges.map(e => ({
          id: e.id,
          source: e.source,
          sourceHandle: e.sourceHandle || 'files',
          target: e.target,
          targetHandle: e.targetHandle || 'files',
        })),
      }));
    }
  };

  const checkValidConnection = (conn: Connection | Edge): boolean => {
    if (!conn.source || !conn.target || conn.source === conn.target) return false;
    const srcNode = graph.nodes.find(n => n.id === conn.source);
    const tgtNode = graph.nodes.find(n => n.id === conn.target);
    if (!srcNode || !tgtNode) return false;
    const srcPort = getFlowOperationDescriptor(srcNode.typeId)?.outputs.find(
      p => p.id === (conn.sourceHandle ?? '')
    );
    const tgtPort = getFlowOperationDescriptor(tgtNode.typeId)?.inputs.find(
      p => p.id === (conn.targetHandle ?? '')
    );
    if (!srcPort || !tgtPort) return false;
    return arePortTypesCompatible(srcPort.type, tgtPort.type);
  };

  const handleConnect = (conn: Connection) => {
    if (!checkValidConnection(conn)) {
      toast({
        variant: 'warning',
        title: 'Incompatible connection',
        description: 'Connect matching typed output and input ports without creating a cycle.',
      });
      return;
    }
    commitGraphChange(prev => {
      const nextRf = addEdge(conn, rfEdges);
      return {
        ...prev,
        edges: nextRf.map(e => ({
          id: e.id,
          source: e.source,
          sourceHandle: e.sourceHandle || '',
          target: e.target,
          targetHandle: e.targetHandle || '',
        })),
      };
    });
  };

  const handleRunWorkflow = async (
    overrideGraph?: FlowGraphDefinition,
    overrideSavedId?: string | null
  ) => {
    if (isRunning) return;
    const targetGraph = overrideGraph ?? graph;
    const targetValidation = overrideGraph ? validateFlowGraph(overrideGraph) : validation;
    if (!targetValidation.valid) {
      toast({
        variant: 'error',
        title: 'Fix workflow validation errors',
        description: targetValidation.errors[0],
      });
      return;
    }

    const runReadiness = getFlowInputReadiness(targetGraph, stagedInputs.length);
    if (!runReadiness.ready) {
      toast({
        variant: 'warning',
        title: runReadiness.message || 'Choose at least one file to start.',
      });
      return;
    }

    const runId = `flowrun_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    activeRunIdRef.current = runId;
    setIsRunning(true);
    setRunReport(null);

    const { job, promise } = processingEngine.submitJob<
      Record<string, never>,
      FlowRunInput & { runId: string },
      FlowExecutionReport
    >({
      ownerId,
      operationId: 'studio.flow.execute',
      labelSafe: `Flow: ${targetGraph.name}`,
      input: {
        runId,
        graph: cloneGraph(targetGraph),
        stagedInputFiles: stagedInputs,
        ownerId,
        createdAssetIds: createdAssetIdsRef.current,
        onStateChange: rep => {
          if (activeRunIdRef.current === runId) {
            setRunReport(rep);
          }
        },
      },
      config: {},
    });

    activeJobIdRef.current = job.id;
    const executedSavedId =
      overrideSavedId !== undefined ? overrideSavedId : activeSavedWorkflowId;
    try {
      const finalRep = await promise;
      if (activeRunIdRef.current === runId) {
        setRunReport(finalRep);
      }
      if (finalRep.status !== 'failed' && executedSavedId) {
        workflowLibraryStore.recordWorkflowExecution(executedSavedId);
      }
      if (finalRep.status === 'partial') {
        toast({
          variant: 'warning',
          title: 'Workflow finished with skipped branches',
          description: `${finalRep.finalOutputs.length} output(s) produced on healthy branches.`,
        });
      }
    } catch (err) {
      toast({
        variant: 'error',
        title: 'Workflow stopped',
        description: err instanceof Error ? err.message : 'Execution halted.',
      });
    } finally {
      activeJobIdRef.current = null;
      setIsRunning(false);
    }
  };

  const handleDownloadArtifact = async (art: FlowArtifact) => {
    try {
      const blob = await artifactToBlob(art);
      triggerBlobDownload(blob, art.name);
    } catch (err) {
      toast({
        variant: 'error',
        title: 'Artifact unavailable',
        description: err instanceof Error ? err.message : 'Missing output buffer.',
      });
    }
  };

  const selectedNode = useMemo(
    () => graph.nodes.find(n => n.id === selectedNodeId) ?? null,
    [graph.nodes, selectedNodeId]
  );

  const finalOutputs = runReport?.finalOutputs ?? [];
  const inputReadiness = useMemo(
    () => getFlowInputReadiness(graph, stagedInputs.length),
    [graph, stagedInputs.length]
  );

  return (
    <div className="space-y-4">
      {/* Top Toolbar */}
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-n1-border bg-n1-surface px-4 py-3">
        <div className="min-w-0 space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-display text-lg sm:text-xl font-bold tracking-tight text-n1-text">
              N1 Flow Visual Automation
            </h1>
            <Badge
              variant={
                !validation.valid
                  ? 'error'
                  : !inputReadiness.ready
                    ? 'warning'
                    : 'success'
              }
            >
              {!validation.valid
                ? `${validation.errors.length} issue(s)`
                : !inputReadiness.ready
                  ? 'Steps connected · Add files'
                  : graph.edges.length > 0
                    ? 'Ready to run'
                    : 'Ready to add steps'}
            </Badge>
          </div>
          <p className="text-xs text-n1-text-muted">
            {!inputReadiness.ready && validation.valid
              ? inputReadiness.message
              : 'Connect steps to process files on this device. Imported workflows wait until you run them.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <input
            ref={fileInputRef}
            type="file"
            multiple
            className="hidden"
            onChange={e => {
              const list = Array.from(e.target.files ?? []);
              e.target.value = '';
              void stageFilesRef.current(list);
            }}
          />
          <input
            ref={importJsonRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={async e => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (!f) return;
              const rawText = await f.text();
              const importedLib = importSavedWorkflowFromJson(rawText);
              const imported =
                importedLib.ok && importedLib.record
                  ? { ok: true, graph: importedLib.record.graph, errors: [] as string[] }
                  : parseAndValidateImportedFlow(rawText);
              if (!imported.ok || !imported.graph) {
                toast({
                  variant: 'error',
                  title: 'Rejected invalid workflow JSON',
                  description: imported.errors[0] || importedLib.errors[0] || 'Malformed JSON.',
                });
                return;
              }
              commitGraphChange(() => cloneGraph(imported.graph!));
              setActiveSavedWorkflowId(null);
              setSelectedNodeId(imported.graph!.nodes[0]?.id ?? null);
              setRunReport(null);
              toast({
                variant: 'success',
                title: 'Imported validated workflow',
                description: 'Review nodes and click Run Workflow manually.',
              });
            }}
          />

          <Button type="button" size="sm" variant="secondary" onClick={() => fileInputRef.current?.click()}>
            + Input Files ({stagedInputs.length})
          </Button>
          {!isRunning ? (
            <Button
              type="button"
              size="sm"
              variant="primary"
              disabled={!validation.valid || !inputReadiness.ready}
              title={!inputReadiness.ready ? inputReadiness.message ?? undefined : undefined}
              onClick={() => void handleRunWorkflow()}
            >
              Run Workflow
            </Button>
          ) : (
            <Button
              type="button"
              size="sm"
              variant="danger"
              onClick={() => {
                if (activeJobIdRef.current) {
                  processingEngine.cancelJob(activeJobIdRef.current, 'Workflow cancelled by user');
                }
              }}
            >
              Cancel Run
            </Button>
          )}
          <Button type="button" size="sm" variant="ghost" disabled={undoStack.length === 0} onClick={handleUndo}>
            Undo
          </Button>
          <Button type="button" size="sm" variant="ghost" disabled={redoStack.length === 0} onClick={handleRedo}>
            Redo
          </Button>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={() => {
              setLibraryInitialTab('saved');
              setLibraryModalOpen(true);
            }}
          >
            Library &amp; Save
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => {
              setLibraryInitialTab('presets');
              setLibraryModalOpen(true);
            }}
          >
            Presets
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => importJsonRef.current?.click()}>
            Import JSON
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => {
              triggerBlobDownload(
                new Blob([serializeFlowGraphJson(graph)], { type: 'application/json;charset=utf-8' }),
                `${graph.id || 'n1-workflow'}.flow.json`
              );
            }}
          >
            Export JSON
          </Button>
          <Button type="button" size="sm" variant="ghost" className="lg:hidden" onClick={() => openClipboardDrawer()}>
            Clipboard
          </Button>
          <Button type="button" size="sm" variant="ghost" className="lg:hidden" onClick={() => openActivityDrawer()}>
            Activity
          </Button>
        </div>
      </header>

      {/* Mobile Tab Bar (< lg) */}
      <div className="flex lg:hidden rounded-xl border border-n1-border bg-n1-surface p-1 gap-1">
        {(
          [
            { id: 'inputs', label: 'Library & Inputs' },
            { id: 'steps', label: `Steps (${graph.nodes.length})` },
            { id: 'inspector', label: `Inspect (${finalOutputs.length})` },
          ] as const
        ).map(t => (
          <button
            key={t.id}
            type="button"
            onClick={() => setMobileTab(t.id)}
            className={`flex-1 min-h-[40px] rounded-lg px-2 py-1.5 text-xs font-medium ${
              mobileTab === t.id ? 'bg-n1-accent text-n1-accent-fg' : 'text-n1-text-muted'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Main Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-[270px_minmax(0,1fr)_340px] gap-4 items-start">
        {/* Left: Templates, Inputs & Searchable Operation Node Palette */}
        <aside
          className={`${
            mobileTab === 'inputs' ? 'block' : 'hidden'
          } lg:block rounded-2xl border border-n1-border bg-n1-surface p-3 space-y-3 text-xs`}
        >
          <div className="space-y-1.5">
            <label className="font-semibold text-n1-text block">Load Example Graph</label>
            <div className="flex flex-wrap gap-1">
              {STARTER_WORKFLOWS.map(sw => (
                <button
                  key={sw.id}
                  type="button"
                  onClick={() => {
                    commitGraphChange(() => cloneGraph(sw.graph));
                    setActiveSavedWorkflowId(null);
                    setSelectedNodeId(sw.graph.nodes[0]?.id ?? null);
                    setRunReport(null);
                    fitCanvasSoon();
                  }}
                  className="rounded-lg border border-n1-border bg-n1-bg/50 px-2 py-1 text-[11px] text-n1-text hover:border-n1-accent text-left"
                >
                  {sw.name}
                </button>
              ))}
              <button
                type="button"
                onClick={() => {
                  commitGraphChange(() => ({
                    schemaVersion: FLOW_SCHEMA_VERSION,
                    id: `flow-${Date.now()}`,
                    name: 'Blank Workflow',
                    failurePolicy: 'stop-on-error',
                    maxConcurrency: 2,
                    nodes: [
                      {
                        id: 'n_in',
                        typeId: 'flow.input.files',
                        label: 'Input Files',
                        position: { x: 80, y: 140 },
                        config: {},
                      },
                      {
                        id: 'n_out',
                        typeId: 'flow.output.collect',
                        label: 'Final Output',
                        position: { x: 420, y: 140 },
                        config: { label: 'Final Output' },
                      },
                    ],
                    edges: [],
                  }));
                  setRunReport(null);
                }}
                className="rounded-lg border border-n1-border bg-n1-bg/50 px-2 py-1 text-[11px] text-n1-text-muted hover:text-n1-text"
              >
                New Blank
              </button>
            </div>
          </div>

          <div className="space-y-1.5 border-t border-n1-border pt-2.5">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-n1-text">Available steps</span>
              <span className="font-mono text-[11px] text-n1-text-muted">
                {filteredCatalog.length} steps
              </span>
            </div>
            <input
              type="search"
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              placeholder="Search image, pdf, json, ocr, zip..."
              aria-label="Search operation nodes"
              className="w-full rounded-lg border border-n1-border bg-n1-bg px-2.5 py-1.5 text-xs text-n1-text"
            />
            <ul className="space-y-1 max-h-[340px] overflow-auto pr-0.5">
              {filteredCatalog.map(desc => (
                <li
                  key={desc.typeId}
                  className="flex items-center justify-between gap-2 rounded-lg border border-n1-border bg-n1-bg/40 px-2.5 py-1.5"
                >
                  <div className="min-w-0">
                    <div className="truncate font-medium text-n1-text">{desc.title}</div>
                    <div className="text-[10px] font-mono text-n1-text-muted">
                      {desc.category} · {desc.inputs[0]?.type ?? 'source'} → {desc.outputs[0]?.type ?? 'sink'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => addNodeToCanvas(desc.typeId)}
                    className="shrink-0 rounded-md border border-n1-border bg-n1-surface px-2 py-1 text-[11px] font-medium text-n1-accent hover:border-n1-accent"
                  >
                    + Add
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </aside>

        {/* Center: Desktop React Flow Canvas + Mobile Step Editor */}
        <section
          aria-label="Visual Workflow Canvas"
          className={`${
            mobileTab === 'steps' ? 'block' : 'hidden'
          } lg:block min-w-0 space-y-3`}
        >
          {/* Desktop React Flow Spatial Graph */}
          <div className="hidden lg:block h-[560px] w-full rounded-2xl border border-n1-border bg-n1-bg/60 overflow-hidden">
            <ReactFlow
              nodes={rfNodes}
              edges={rfEdges}
              nodeTypes={NODE_TYPES}
              onNodesChange={handleNodesChange}
              onEdgesChange={handleEdgesChange}
              onConnect={handleConnect}
              isValidConnection={checkValidConnection}
              onInit={inst => {
                rfInstanceRef.current = inst;
              }}
              onNodeClick={(_ev, n) => setSelectedNodeId(n.id)}
              fitView
            >
              <Background gap={18} size={1} />
              <Controls />
            </ReactFlow>
          </div>

          {/* Mobile Accessible Step-Based Pipeline View (< lg) */}
          <div className="lg:hidden space-y-2 rounded-2xl border border-n1-border bg-n1-surface p-3">
            <div className="text-xs font-semibold text-n1-text">
              Pipeline Steps ({graph.nodes.length} nodes · {graph.edges.length} connections)
            </div>
            {graph.nodes.map((n, idx) => {
              const st = runReport?.nodeStates[n.id]?.status ?? 'idle';
              const incomingCount = graph.edges.filter(e => e.target === n.id).length;
              return (
                <div
                  key={n.id}
                  onClick={() => {
                    setSelectedNodeId(n.id);
                    setMobileTab('inspector');
                  }}
                  className={`rounded-xl border p-3 space-y-1 cursor-pointer ${
                    selectedNodeId === n.id
                      ? 'border-n1-accent bg-n1-accent/10'
                      : 'border-n1-border bg-n1-bg/50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-n1-text">
                      {idx + 1}. {n.label}
                    </span>
                    <Badge variant="muted">{st}</Badge>
                  </div>
                  <div className="text-[11px] font-mono text-n1-text-muted">
                    {n.typeId} · {incomingCount} input edge(s)
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Right: Failure Policy, Validation, Selected Node Inspector & Outputs */}
        <aside
          className={`${
            mobileTab === 'inspector' ? 'block' : 'hidden'
          } lg:block space-y-3`}
        >
          <div className="rounded-2xl border border-n1-border bg-n1-surface p-3 space-y-2 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-n1-text">Failure Policy</span>
              <select
                value={graph.failurePolicy}
                onChange={e =>
                  commitGraphChange(prev => ({
                    ...prev,
                    failurePolicy: e.target.value as FlowFailurePolicy,
                  }))
                }
                aria-label="Workflow failure policy"
                className="rounded-lg border border-n1-border bg-n1-bg px-2 py-1 text-xs text-n1-text"
              >
                <option value="stop-on-error">Stop workflow on error</option>
                <option value="skip-failed-branches">Skip failed branches cleanly</option>
              </select>
            </div>

            {!validation.valid && (
              <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-2.5 text-[11px] text-rose-500 space-y-0.5">
                {validation.errors.map((err, i) => (
                  <p key={i}>{err}</p>
                ))}
              </div>
            )}
          </div>

          <FlowNodeInspector
            node={selectedNode}
            runState={selectedNode ? runReport?.nodeStates[selectedNode.id] : undefined}
            onUpdateNode={updateNode}
            onDuplicateNode={duplicateNode}
            onRemoveNode={removeNode}
            onDownloadArtifact={art => void handleDownloadArtifact(art)}
          />

          {/* Final Collected Deliverables / Honest Empty Result State */}
          {runReport && finalOutputs.length === 0 && !isRunning && (
            <section
              aria-label="Workflow Result"
              className="rounded-2xl border border-n1-warning-border bg-n1-warning-soft/40 p-4 space-y-1.5 text-xs"
            >
              <div className="font-semibold text-n1-warning-text">No files processed</div>
              <p className="text-[11px] text-n1-text-secondary">
                {runReport.validationErrors?.[0] ||
                  'This run produced no output files. Check your input files and step settings, then try again.'}
              </p>
            </section>
          )}
          {finalOutputs.length > 0 && (
            <section
              aria-label="Workflow Final Deliverables"
              className="rounded-2xl border border-n1-success-border bg-n1-surface p-4 space-y-2 text-xs"
            >
              <div className="flex items-center justify-between">
                <h3 className="font-semibold text-n1-text">
                  Final Outputs ({finalOutputs.length})
                </h3>
                <Badge variant="success">{runReport?.status ?? 'done'}</Badge>
              </div>
              <ul className="space-y-1.5">
                {finalOutputs.map(art => (
                  <li
                    key={art.id}
                    className="rounded-xl border border-n1-border bg-n1-bg/50 p-2.5 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-medium text-n1-text">{art.name}</span>
                      <span className="shrink-0 font-mono text-[10px] text-n1-text-muted">
                        {formatBytes(art.size)}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <Button
                        type="button"
                        size="sm"
                        variant="primary"
                        onClick={() => void handleDownloadArtifact(art)}
                      >
                        Download
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          if (art.assetRef) {
                            void handoffStore
                              .dispatchToTool({
                                sourceOwner: ownerId,
                                targetSlug: LENS_INSPECTOR_TARGET,
                                kind: 'file',
                                title: art.name,
                                assetRefs: [art.assetRef],
                                mode: 'standalone',
                              })
                              .then(res => {
                                if (res.ok) router.push('/inspect');
                              });
                          }
                        }}
                      >
                        Lens
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={async () => {
                          const blob = await artifactToBlob(art);
                          const res = await clipboardStore.addAssetItem({
                            blob,
                            filename: art.name,
                            mimeType: art.mimeType,
                            title: art.name,
                            source: 'tool-output',
                            sourceLabel: 'N1 Flow',
                          });
                          if (res.ok) openClipboardDrawer();
                        }}
                      >
                        Clipboard
                      </Button>
                      {(() => {
                        const ext = art.name.split('.').pop()?.toLowerCase() ?? '';
                        const dropSupported = DROP_ALLOWED_EXTS.has(ext);
                        return (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              disabled={!dropSupported}
                              title={
                                dropSupported
                                  ? 'Stage this output for N1 Drop'
                                  : `".${ext || 'file'}" files are not accepted by Drop. ZIP in File Studio or use Pair.`
                              }
                              onClick={() => setPendingDropArtifact(art)}
                            >
                              {dropSupported ? 'Drop' : 'Drop N/A'}
                            </Button>
                            {!dropSupported && (
                              <span className="text-[11px] text-n1-text-muted">
                                Drop doesn&apos;t accept .{ext || 'file'} — use Pair or ZIP
                              </span>
                            )}
                          </div>
                        );
                      })()}
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={async () => {
                          const blob = await artifactToBlob(art);
                          const file = new File([blob], art.name, {
                            type: art.mimeType || 'application/octet-stream',
                          });
                          const res = await dispatchToPairQueue({
                            sourceOwner: ownerId,
                            files: [file],
                            title: art.name,
                            router,
                          });
                          if (!res.ok) {
                            toast({ variant: 'warning', title: res.message || 'Pair handoff failed' });
                          }
                        }}
                      >
                        Pair
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {pendingDropArtifact && (
            <div
              role="dialog"
              aria-label="Confirm Flow Output to Drop"
              className="rounded-xl border border-n1-drop-border bg-n1-surface-raised p-3 space-y-2 text-xs min-w-0 overflow-hidden"
            >
              <div className="font-semibold text-n1-text-primary break-words [overflow-wrap:anywhere] min-w-0">
                Stage &quot;{pendingDropArtifact.name}&quot; to N1 Drop?
              </div>
              <p className="text-[11px] text-n1-text-muted break-words">
                Local output stays on your device until you explicitly submit the Drop upload form on /drop.
              </p>
              <div className="flex flex-wrap gap-2 justify-end">
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => setPendingDropArtifact(null)}
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="primary"
                  onClick={async () => {
                    const art = pendingDropArtifact;
                    setPendingDropArtifact(null);
                    const blob = await artifactToBlob(art);
                    const file = new File([blob], art.name, {
                      type: art.mimeType || 'application/octet-stream',
                    });
                    const res = await dispatchFilesToDropStaging({
                      sourceOwner: ownerId,
                      files: [file],
                      title: `Flow: ${art.name}`,
                      router,
                    });
                    if (!res.ok) {
                      toast({ variant: 'error', title: 'Drop staging blocked', description: res.message });
                    }
                  }}
                >
                  Confirm &amp; Stage
                </Button>
              </div>
            </div>
          )}
        </aside>
      </div>

      {libraryModalOpen && (
        <WorkflowLibraryPanel
          initialTab={libraryInitialTab}
          currentGraph={graph}
          activeSavedWorkflowId={activeSavedWorkflowId}
          selectedNode={selectedNode}
          stagedInputCount={stagedInputs.length}
          onLoadGraph={(nextGraph, savedId, options) => {
            commitGraphChange(() => cloneGraph(nextGraph));
            setActiveSavedWorkflowId(savedId);
            setSelectedNodeId(nextGraph.nodes[0]?.id ?? null);
            setRunReport(null);
            if (!options?.keepOpen) {
              setLibraryModalOpen(false);
              fitCanvasSoon();
              toast({
                variant: 'success',
                title: savedId ? 'Opened saved workflow' : 'Loaded workflow template',
                description: `${nextGraph.name} ready for inspection — click Run Workflow when ready.`,
              });
            }
          }}
          onQuickRunWorkflow={record => {
            const loaded = cloneGraph(record.graph);
            commitGraphChange(() => loaded);
            setActiveSavedWorkflowId(record.id);
            setSelectedNodeId(loaded.nodes[0]?.id ?? null);
            setLibraryModalOpen(false);
            void handleRunWorkflow(loaded, record.id);
          }}
          onApplyPresetToNode={(nodeId, config, presetName) => {
            updateNode(nodeId, { config });
            toast({
              variant: 'success',
              title: 'Preset applied',
              description: `Applied "${presetName}" configuration to selected node.`,
            });
          }}
          onClose={() => setLibraryModalOpen(false)}
        />
      )}
    </div>
  );
}
