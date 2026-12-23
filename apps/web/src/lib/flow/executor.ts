import { processingEngine } from '../processing/engine';
import { executeFlowNode } from './node-executors';
import {
  FLOW_MAX_CONCURRENCY,
  type FlowArtifact,
  type FlowExecutionReport,
  type FlowGraphDefinition,
  type FlowNodeDefinition,
  type FlowNodeRunState,
} from './types';
import { getFlowInputReadiness, validateFlowGraph } from './validator';

export interface FlowRunInput {
  graph: FlowGraphDefinition;
  stagedInputFiles: FlowArtifact[];
  ownerId: string;
  createdAssetIds: string[];
  onStateChange?: (report: FlowExecutionReport) => void;
}

function collectDescendants(
  startNodeId: string,
  adjacency: Map<string, string[]>
): Set<string> {
  const visited = new Set<string>();
  const queue = [...(adjacency.get(startNodeId) ?? [])];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    if (visited.has(cur)) continue;
    visited.add(cur);
    for (const nxt of adjacency.get(cur) ?? []) {
      if (!visited.has(nxt)) queue.push(nxt);
    }
  }
  return visited;
}

export async function runFlowWorkflowDag(params: {
  runId: string;
  graph: FlowGraphDefinition;
  stagedInputFiles: FlowArtifact[];
  ownerId: string;
  createdAssetIds: string[];
  lowMemoryMode?: boolean;
  signal: AbortSignal;
  onProgress?: (progress: number, message: string) => void;
  onStateChange?: (report: FlowExecutionReport) => void;
}): Promise<FlowExecutionReport> {
  const {
    runId,
    graph,
    stagedInputFiles,
    ownerId,
    createdAssetIds,
    lowMemoryMode = false,
    signal,
    onProgress,
    onStateChange,
  } = params;

  const startedAt = Date.now();
  const validation = validateFlowGraph(graph);
  const readiness = getFlowInputReadiness(graph, stagedInputFiles.length);

  const nodeStates: Record<string, FlowNodeRunState> = {};
  for (const node of graph.nodes) {
    nodeStates[node.id] = {
      nodeId: node.id,
      status: validation.valid && readiness.ready ? 'queued' : 'failed',
      progress: 0,
      message: !readiness.ready ? readiness.message ?? 'No input files provided.' : undefined,
      outputs: {},
    };
  }

  const makeSnapshot = (
    status: FlowExecutionReport['status'],
    completedAt?: number
  ): FlowExecutionReport => {
    const finalOutputs: FlowArtifact[] = [];
    for (const node of graph.nodes) {
      if (node.typeId === 'flow.output.collect') {
        finalOutputs.push(...(nodeStates[node.id]?.outputs.items ?? []));
      }
    }
    return {
      runId,
      workflowId: graph.id,
      status,
      failurePolicy: graph.failurePolicy,
      startedAt,
      completedAt,
      nodeStates: { ...nodeStates },
      finalOutputs,
      validationErrors: validation.errors,
    };
  };

  if (!validation.valid) {
    const failedReport: FlowExecutionReport = {
      ...makeSnapshot('failed', Date.now()),
      validationErrors: validation.errors,
    };
    onStateChange?.(failedReport);
    throw new Error(validation.errors[0] || 'Workflow graph validation failed.');
  }

  if (!readiness.ready) {
    const errMsg = readiness.message || 'Choose at least one file to start.';
    const failedReport: FlowExecutionReport = {
      ...makeSnapshot('failed', Date.now()),
      validationErrors: [errMsg],
    };
    onStateChange?.(failedReport);
    throw new Error(errMsg);
  }

  const nodeMap = new Map<string, FlowNodeDefinition>(graph.nodes.map(n => [n.id, n]));
  const inEdges = new Map<string, typeof graph.edges>();
  const outAdjacency = new Map<string, string[]>();
  const pendingParents = new Map<string, number>();

  for (const n of graph.nodes) {
    inEdges.set(n.id, []);
    outAdjacency.set(n.id, []);
    pendingParents.set(n.id, 0);
  }
  for (const edge of graph.edges) {
    inEdges.get(edge.target)!.push(edge);
    outAdjacency.get(edge.source)!.push(edge.target);
    pendingParents.set(edge.target, (pendingParents.get(edge.target) ?? 0) + 1);
  }

  const maxConc = lowMemoryMode
    ? 1
    : Math.max(1, Math.min(FLOW_MAX_CONCURRENCY, graph.maxConcurrency || 2));

  const readyQueue: string[] = [];
  for (const [id, count] of pendingParents.entries()) {
    if (count === 0) readyQueue.push(id);
  }

  let finishedCount = 0;
  let failureCount = 0;
  let hardAbort = false;
  const skippedIds = new Set<string>();
  const settledIds = new Set<string>();

  const emitProgress = (msg: string) => {
    const ratio = graph.nodes.length > 0 ? finishedCount / graph.nodes.length : 1;
    onProgress?.(ratio, msg);
    onStateChange?.(makeSnapshot(failureCount > 0 ? 'partial' : 'completed'));
  };

  const runNextBatch = async (): Promise<void> => {
    const activePromises = new Set<Promise<void>>();

    const launchNode = (nodeId: string) => {
      const node = nodeMap.get(nodeId)!;
      const incoming = inEdges.get(nodeId) ?? [];

      // Check conditional empty-branch short-circuiting cleanly:
      // If all incoming edges exist AND at least one comes from a branch node AND ALL incoming edges carry 0 artifacts -> skip node!
      const inputsByPort: Record<string, FlowArtifact[]> = {};
      let totalIncomingArtifacts = 0;
      let hasControlBranchUpstream = false;

      for (const edge of incoming) {
        const upNode = nodeMap.get(edge.source);
        if (upNode?.typeId === 'flow.control.branch') {
          hasControlBranchUpstream = true;
        }
        const upArtifacts = nodeStates[edge.source]?.outputs[edge.sourceHandle] ?? [];
        if (!inputsByPort[edge.targetHandle]) inputsByPort[edge.targetHandle] = [];
        inputsByPort[edge.targetHandle]!.push(...upArtifacts);
        totalIncomingArtifacts += upArtifacts.length;
      }

      if (skippedIds.has(nodeId) || (incoming.length > 0 && hasControlBranchUpstream && totalIncomingArtifacts === 0)) {
        nodeStates[nodeId] = {
          nodeId,
          status: 'skipped',
          progress: 1,
          message: skippedIds.has(nodeId)
            ? 'Skipped due to upstream branch error.'
            : 'Skipped (unmatched conditional branch).',
          outputs: {},
        };
        settledIds.add(nodeId);
        finishedCount += 1;
        for (const nxt of outAdjacency.get(nodeId) ?? []) {
          const left = (pendingParents.get(nxt) ?? 0) - 1;
          pendingParents.set(nxt, left);
          if (left === 0 && !settledIds.has(nxt)) readyQueue.push(nxt);
        }
        emitProgress(`Skipped ${node.label}`);
        return;
      }

      nodeStates[nodeId] = {
        nodeId,
        status: 'running',
        progress: 0.05,
        startedAt: Date.now(),
        outputs: {},
      };
      onStateChange?.(makeSnapshot('partial'));

      const p = (async () => {
        try {
          const outputs = await executeFlowNode({
            node,
            inputsByPort,
            stagedInputFiles,
            ownerId,
            runId,
            createdAssetIds,
            lowMemoryMode,
            signal,
            onProgress: (ratio, message) => {
              if (signal.aborted || hardAbort) return;
              nodeStates[nodeId] = {
                ...nodeStates[nodeId]!,
                progress: ratio,
                message,
              };
              onStateChange?.(makeSnapshot('partial'));
            },
          });

          nodeStates[nodeId] = {
            ...nodeStates[nodeId]!,
            status: 'completed',
            progress: 1,
            completedAt: Date.now(),
            outputs,
          };
        } catch (err) {
          const isCancel =
            signal.aborted ||
            hardAbort ||
            (err instanceof DOMException && err.name === 'AbortError') ||
            /cancel|abort/i.test(err instanceof Error ? err.message : '');
          const message = err instanceof Error ? err.message : String(err);

          nodeStates[nodeId] = {
            ...nodeStates[nodeId]!,
            status: isCancel ? 'cancelled' : 'failed',
            error: message,
            completedAt: Date.now(),
            outputs: {},
          };

          if (!isCancel) {
            failureCount += 1;
            if (graph.failurePolicy === 'stop-on-error') {
              hardAbort = true;
            } else {
              // skip-failed-branches: mark descendants skipped without stopping independent branches
              for (const desc of collectDescendants(nodeId, outAdjacency)) {
                skippedIds.add(desc);
              }
            }
          }
        } finally {
          settledIds.add(nodeId);
          finishedCount += 1;
          if (!hardAbort && !signal.aborted) {
            for (const nxt of outAdjacency.get(nodeId) ?? []) {
              const left = (pendingParents.get(nxt) ?? 0) - 1;
              pendingParents.set(nxt, left);
              if (left === 0 && !settledIds.has(nxt)) {
                readyQueue.push(nxt);
              }
            }
          }
          emitProgress(`Finished ${node.label}`);
        }
      })();

      activePromises.add(p);
      void p.finally(() => activePromises.delete(p));
    };

    while ((readyQueue.length > 0 || activePromises.size > 0) && !signal.aborted && !hardAbort) {
      while (readyQueue.length > 0 && activePromises.size < maxConc && !signal.aborted && !hardAbort) {
        const nextId = readyQueue.shift()!;
        if (!settledIds.has(nextId)) {
          launchNode(nextId);
        }
      }
      if (activePromises.size > 0) {
        await Promise.race(activePromises);
      }
    }

    if (activePromises.size > 0) {
      await Promise.allSettled(activePromises);
    }
  };

  await runNextBatch();

  if (signal.aborted || hardAbort) {
    for (const node of graph.nodes) {
      if (nodeStates[node.id]?.status === 'queued' || nodeStates[node.id]?.status === 'running') {
        nodeStates[node.id] = {
          ...nodeStates[node.id]!,
          status: 'cancelled',
          completedAt: Date.now(),
        };
      }
    }
  }

  const finalStatus: FlowExecutionReport['status'] = signal.aborted
    ? 'cancelled'
    : hardAbort
      ? 'failed'
      : failureCount > 0
        ? 'partial'
        : 'completed';

  const finalReport = makeSnapshot(finalStatus, Date.now());
  onProgress?.(1, finalStatus === 'completed' ? 'Workflow complete' : `Workflow ${finalStatus}`);
  onStateChange?.(finalReport);

  if (finalStatus === 'failed') {
    const firstErr = Object.values(nodeStates).find(s => s.status === 'failed')?.error;
    throw new Error(firstErr || 'Workflow execution failed.');
  }
  if (finalStatus === 'cancelled') {
    throw new DOMException('Workflow cancelled cleanly.', 'AbortError');
  }

  return finalReport;
}

let flowRegistered = false;

export function ensureFlowOperationsRegistered(): void {
  if (flowRegistered) return;
  processingEngine.registerAdapter<Record<string, never>, FlowRunInput & { runId: string }, FlowExecutionReport>({
    operation: {
      id: 'studio.flow.execute',
      toolSlug: 'flow',
      version: '2.0.0',
      title: 'Execute Visual Automation DAG',
      resourceClass: 'memory-intensive',
      cancellable: true,
      supportsBatch: false,
      supportsRetry: true,
      supportsDetach: false,
    },
    async run(input, _cfg, ctx) {
      return runFlowWorkflowDag({
        runId: input.runId,
        graph: input.graph,
        stagedInputFiles: input.stagedInputFiles,
        ownerId: input.ownerId,
        createdAssetIds: input.createdAssetIds,
        lowMemoryMode: ctx.lowMemoryMode,
        signal: ctx.signal,
        onProgress: ctx.onProgress,
        onStateChange: input.onStateChange,
      });
    },
  });
  flowRegistered = true;
}
